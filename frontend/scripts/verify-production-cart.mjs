import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";

const baseUrl = (process.env.PRODUCTION_URL || "https://shopflow-silk.vercel.app").replace(/\/+$/, "");
const apiBase = "https://shopflow-api-15fd.onrender.com/api";
const outputPath = path.resolve(process.env.OUTPUT_PATH || "performance/production-cart-smoke.json");
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const debugPort = 10100 + (process.pid % 500);
const chrome = spawn(chromePath, [
  "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=/tmp/shopflow-cart-${process.pid}`,
  "--disable-background-networking", "--disable-extensions", "--disable-sync", "about:blank",
], { stdio: "ignore" });
const debugBase = `http://127.0.0.1:${debugPort}`;
for (let attempt = 0; attempt < 80; attempt++) {
  try { await (await fetch(`${debugBase}/json/version`)).json(); break; }
  catch { await pause(100); }
}
if (chrome.exitCode !== null) throw new Error(`Chrome exited with code ${chrome.exitCode}.`);

function connect(url) {
  const ws = new WebSocket(url);
  const pending = new Map();
  const listeners = new Map();
  let nextId = 0;
  ws.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.method) for (const listener of listeners.get(message.method) || []) listener(message.params);
    if (!message.id || !pending.has(message.id)) return;
    const waiter = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message)); else waiter.resolve(message.result);
  });
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  return {
    ws,
    ready,
    on(method, listener) {
      const current = listeners.get(method) || [];
      current.push(listener);
      listeners.set(method, current);
    },
    call(method, params = {}) {
      const id = ++nextId;
      const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      ws.send(JSON.stringify({ id, method, params }));
      return result;
    },
  };
}

async function evaluate(cdp, expression) {
  const result = await cdp.call("Runtime.evaluate", { expression, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Browser evaluation failed.");
  return result.result.value;
}

async function waitFor(cdp, expression, description, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await evaluate(cdp, expression);
    if (value) return value;
    await pause(100);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

let targetId = null;
let cdp = null;
const requests = [];
const failures = [];
const abortedRequests = [];
const requestUrls = new Map();
try {
  const targetResponse = await fetch(`${debugBase}/json/new?about:blank`, { method: "PUT" });
  if (!targetResponse.ok) throw new Error(`Could not create Chrome tab (HTTP ${targetResponse.status}).`);
  const target = await targetResponse.json();
  targetId = target.id;
  cdp = connect(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.call("Page.enable");
  await cdp.call("Runtime.enable");
  await cdp.call("Network.enable");
  cdp.on("Network.requestWillBeSent", event => {
    requestUrls.set(event.requestId, event.request.url);
    requests.push({ requestId: event.requestId, url: event.request.url, method: event.request.method });
  });
  cdp.on("Network.loadingFailed", event => {
    const failure = { url: requestUrls.get(event.requestId) || event.requestId, error: event.errorText, requestId: event.requestId };
    if (event.errorText === "net::ERR_ABORTED") abortedRequests.push(failure);
    else failures.push(failure);
  });
  await cdp.call("Network.clearBrowserCache");
  await cdp.call("Storage.clearDataForOrigin", { origin: baseUrl, storageTypes: "all" });
  await cdp.call("Storage.clearDataForOrigin", { origin: apiBase, storageTypes: "all" });

  await cdp.call("Page.navigate", { url: `${baseUrl}/shop` });
  await waitFor(cdp, "document.querySelectorAll('.product').length === 20 && document.querySelector('.product .add-button') && !document.querySelector('.product .add-button').disabled", "live products and enabled cart button");
  const before = await evaluate(cdp, `(() => ({
    cards: document.querySelectorAll('.product').length,
    productName: document.querySelector('.product h3')?.textContent.trim(),
    unitPrice: document.querySelector('.product-purchase-row strong')?.textContent.trim(),
    cartLabel: document.querySelector('.cart-link')?.getAttribute('aria-label'),
  }))()`);
  await evaluate(cdp, "document.querySelector('.product .add-button').click(); true");
  const added = await waitFor(cdp, "document.querySelector('.cart-link')?.getAttribute('aria-label') === 'Cart, 1 item'", "one item added to the local cart");
  const afterAdd = await evaluate(cdp, `(() => ({
    cartLabel: document.querySelector('.cart-link')?.getAttribute('aria-label'),
    storedCart: localStorage.getItem('shopflow-cart'),
  }))()`);

  await evaluate(cdp, "document.querySelector('.product-quantity-button[aria-label^=\"Add one\"]')?.click(); true");
  await waitFor(cdp, "document.querySelector('.product-quantity-count')?.textContent.trim() === '2'", "quantity increased to two");
  const afterPlus = await evaluate(cdp, `(() => ({
    quantity: document.querySelector('.product-quantity-count')?.textContent.trim(),
    storedCart: localStorage.getItem('shopflow-cart'),
  }))()`);

  await cdp.call("Page.reload");
  await waitFor(cdp, "document.querySelector('.product-quantity-count')?.textContent.trim() === '2'", "cart quantity restored after refresh");
  const afterRefresh = await evaluate(cdp, `(() => ({
    quantity: document.querySelector('.product-quantity-count')?.textContent.trim(),
    cartLabel: document.querySelector('.cart-link')?.getAttribute('aria-label'),
  }))()`);

  await cdp.call("Page.navigate", { url: `${baseUrl}/cart` });
  await waitFor(cdp, "Boolean(document.querySelector('.cart-subtotal strong') && document.querySelector('.cart-row'))", "cart page and current price");
  const cart = await evaluate(cdp, `(() => ({
    name: document.querySelector('.cart-product strong')?.textContent.trim(),
    quantity: document.querySelector('.quantity-control span')?.textContent.trim(),
    rowTotal: document.querySelector('.cart-row .cart-product + div > strong')?.textContent.trim(),
    subtotal: document.querySelector('.cart-subtotal strong')?.textContent.trim(),
    checkoutControl: document.querySelector('.checkout-button')?.textContent.trim(),
  }))()`);
  await evaluate(cdp, "document.querySelector('.quantity-control button[aria-label^=\"Remove one\"]')?.click(); true");
  await waitFor(cdp, "document.querySelector('.quantity-control span')?.textContent.trim() === '1'", "quantity decreased to one");
  const afterMinus = await evaluate(cdp, `(() => ({
    quantity: document.querySelector('.quantity-control span')?.textContent.trim(),
    subtotal: document.querySelector('.cart-subtotal strong')?.textContent.trim(),
  }))()`);
  await evaluate(cdp, "document.querySelector('.cart-remove')?.click(); true");
  await waitFor(cdp, "!document.querySelector('.cart-row')", "item removed from cart");
  const afterRemove = await evaluate(cdp, `(() => ({
    storedCart: localStorage.getItem('shopflow-cart'),
    emptyState: document.querySelector('.cart-empty')?.textContent.trim() || null,
    cartLabel: document.querySelector('.cart-link')?.getAttribute('aria-label'),
  }))()`);

  const homeNavigation = [];
  for (const route of ["/shop", "/new", "/popular", "/about"]) {
    await cdp.call("Page.navigate", { url: `${baseUrl}${route}` });
    await waitFor(cdp, "Boolean(document.querySelector('.topbar nav a'))", `header on ${route}`);
    const homeHref = await evaluate(cdp, "[...document.querySelectorAll('.topbar nav a')].find(a => a.textContent.trim() === 'Home')?.getAttribute('href')");
    await evaluate(cdp, "[...document.querySelectorAll('.topbar nav a')].find(a => a.textContent.trim() === 'Home')?.click(); true");
    await waitFor(cdp, "location.pathname === '/'", `Home link from ${route}`);
    homeNavigation.push({ route, homeHref, returnedToHome: await evaluate(cdp, "location.pathname === '/'" ) });
  }
  await cdp.call("Page.navigate", { url: `${baseUrl}/shop` });
  await waitFor(cdp, "Boolean(document.querySelector('.brand[aria-label=\"ShopFlow home\"]'))", "brand link");
  await evaluate(cdp, "document.querySelector('.brand[aria-label=\"ShopFlow home\"]').click(); true");
  await waitFor(cdp, "location.pathname === '/'", "logo navigation to Home");

  const amount = value => Number(String(value).replace(/[^0-9.]/g, ""));
  const unitPrice = amount(before.unitPrice);
  if (cart.quantity !== "2" || amount(cart.subtotal) !== unitPrice * 2) throw new Error("Cart subtotal did not equal the current unit price times the quantity.");
  if (afterMinus.quantity !== "1" || amount(afterMinus.subtotal) !== unitPrice) throw new Error("Cart subtotal did not update after decreasing quantity.");
  if (afterRemove.cartLabel !== "Cart, 0 items") throw new Error("Removing the product did not clear the cart count.");
  if (homeNavigation.some(test => !test.returnedToHome || test.homeHref !== "/")) throw new Error("Home navigation failed from a tested page.");

  const report = {
    createdAt: new Date().toISOString(),
    baseUrl,
    scope: "read-only live API requests; cart changes stayed in browser localStorage; checkout was not submitted",
    tests: { before, afterAdd, afterPlus, afterRefresh, cart, afterMinus, afterRemove, homeNavigation, logoReturnedToHome: true },
    apiRequests: requests.filter(request => request.url.startsWith(apiBase)),
    noOrderRequest: !requests.some(request => request.url.startsWith(`${apiBase}/orders/`) && request.method !== "GET"),
    failedRequests: failures,
    abortedRequests,
  };
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + "\n");
  if (!report.noOrderRequest || failures.length) {
    console.error(JSON.stringify({ noOrderRequest: report.noOrderRequest, failedRequests: failures, abortedRequests }));
    throw new Error("Production cart smoke found an unexpected write or browser request failure.");
  }
  console.log(JSON.stringify({
    product: before.productName,
    unitPrice: before.unitPrice,
    afterAdd: afterAdd.cartLabel,
    afterPlus: afterPlus.quantity,
    afterRefresh: afterRefresh.cartLabel,
    cartName: cart.name,
    subtotal: cart.subtotal,
    afterMinus: afterMinus.quantity,
    afterRemove: afterRemove.cartLabel,
    homeNavigationPasses: homeNavigation.filter(test => test.returnedToHome && test.homeHref === "/").length,
    logoReturnedToHome: true,
    apiRequests: requests.filter(request => request.url.startsWith(apiBase)).length,
    noOrderRequest: report.noOrderRequest,
  }));
  console.log(`Saved production cart smoke to ${outputPath}.`);
} finally {
  cdp?.ws.close();
  if (targetId) await fetch(`${debugBase}/json/close/${targetId}`).catch(() => {});
  chrome.kill("SIGTERM");
}

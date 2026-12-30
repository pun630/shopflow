import { spawn, spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";

const baseUrl = process.env.BASE_URL || "http://127.0.0.1:3011";
const apiBase = process.env.API_BASE_URL || "http://127.0.0.1:8012/api";
const qaEmail = process.env.QA_EMAIL || `luna-qa-${Date.now()}@example.test`;
const qaPassword = process.env.QA_PASSWORD;
const staffEmail = "staff-qa@example.test";
const staffPassword = process.env.QA_STAFF_PASSWORD;
const root = path.resolve(process.env.REPO_ROOT || "..");
const outputPath = path.resolve(process.env.OUTPUT_PATH || "performance/django-e2e-final.json");
const screenshotDir = path.resolve(process.env.SCREENSHOT_DIR || "performance/screenshots/django-e2e");
const python = process.env.QA_PYTHON || "/tmp/shopflow-acceptance-venv/bin/python";
const djangoSettings = process.env.QA_DJANGO_SETTINGS_MODULE || "shopflow_luna_desktop_qa_settings";
const debugPort = 9500 + (process.pid % 1000);
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!qaPassword || !staffPassword) throw new Error("Set temporary QA_PASSWORD and QA_STAFF_PASSWORD values for the isolated test database.");

const safeEnv = {
  ...process.env,
  PYTHONPATH: `${root}/backend:/tmp`,
  DJANGO_SETTINGS_MODULE: djangoSettings,
  DATABASE_URL: "",
  DB_HOST: "",
  DB_NAME: "",
  DB_USER: "",
  DB_PASSWORD: "",
};
const staffSeed = spawnSync(python, [path.join(root, "backend/manage.py"), "shell", "-c", `
import os
from django.contrib.auth import get_user_model
User = get_user_model()
user, created = User.objects.get_or_create(username="${staffEmail}", defaults={"email": "${staffEmail}", "is_staff": True, "is_superuser": True})
if created:
    user.set_password(os.environ["LUNA_QA_STAFF_PASSWORD"])
    user.save()
print("staff_fixture_ready")
`], { cwd: root, env: { ...safeEnv, LUNA_QA_STAFF_PASSWORD: staffPassword }, encoding: "utf8" });
if (staffSeed.status !== 0) throw new Error(`Could not create the staff fixture in the isolated DB: ${staffSeed.stderr}`);

const chrome = spawn(chromePath, [
  "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=/tmp/shopflow-django-e2e-${process.pid}`,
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
    ws, ready,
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

const target = await (await fetch(`${debugBase}/json/new?about:blank`, { method: "PUT" })).json();
const cdp = connect(target.webSocketDebuggerUrl);
await cdp.ready;
await cdp.call("Page.enable");
await cdp.call("Runtime.enable");
await cdp.call("Network.enable");
await cdp.call("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });

const writeRequests = [];
const blockedExternalWrites = [];
const apiResponses = [];
const pageErrors = [];
let injectRace = false;
let raceInjected = false;
let responseWaiters = [];
cdp.on("Fetch.requestPaused", event => {
  void (async () => {
    const method = event.request.method.toUpperCase();
    const url = event.request.url;
    const isWrite = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
    if (isWrite && !url.startsWith(`${apiBase}/`)) {
      blockedExternalWrites.push({ method, origin: new URL(url).origin });
      await cdp.call("Fetch.failRequest", { requestId: event.requestId, errorReason: "BlockedByClient" });
      return;
    }
    if (isWrite) {
      const pathName = new URL(url).pathname;
      const payload = event.request.postData ? JSON.parse(event.request.postData) : null;
      const idempotencyKey = Object.entries(event.request.headers || {})
        .find(([name]) => name.toLowerCase() === "idempotency-key")?.[1] ?? null;
      writeRequests.push({ method, path: pathName, payload, idempotencyKey });
      if (injectRace && !raceInjected && method === "POST" && pathName === "/api/orders/") {
        const update = spawnSync(python, [path.join(root, "backend/manage.py"), "shell", "-c", "from shop.models import Product; Product.objects.filter(name=\"Arc Table Lamp\").update(price=\"13.75\"); print(\"price_race_injected\")"], { cwd: root, env: safeEnv, encoding: "utf8" });
        if (update.status !== 0) throw new Error(`Could not inject the isolated price race: ${update.stderr}`);
        raceInjected = true;
      }
    }
    await cdp.call("Fetch.continueRequest", { requestId: event.requestId });
  })().catch(error => pageErrors.push(`request interception: ${error.message}`));
});
cdp.on("Network.responseReceived", event => {
  if (event.response.url.startsWith(`${apiBase}/`)) {
    apiResponses.push({ url: new URL(event.response.url).pathname, status: event.response.status });
    const waiters = responseWaiters;
    responseWaiters = [];
    for (const resolve of waiters) resolve();
  }
});
cdp.on("Runtime.exceptionThrown", event => pageErrors.push(event.exceptionDetails?.text || "runtime exception"));

const evaluate = async (expression, awaitPromise = false) => {
  const result = await cdp.call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Browser evaluation failed.");
  return result.result.value;
};
const waitFor = async (expression, description, timeout = 20000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return true;
    await pause(80);
  }
  throw new Error(`Timed out waiting for ${description}.`);
};
const navigate = async route => {
  await cdp.call("Page.navigate", { url: `${baseUrl}${route}` });
  await waitFor("document.readyState === 'complete'", `${route} document`);
  await pause(180);
};
const click = async expression => {
  const clicked = await evaluate(`(() => { const el = ${expression}; if (!el || el.disabled) return false; el.click(); return true; })()`);
  if (!clicked) throw new Error(`Could not click: ${expression}`);
};
const fill = async (selector, value) => {
  const changed = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  if (!changed) throw new Error(`Could not fill ${selector}.`);
  await pause(40);
};
const waitForApi = async (pathname, count = 1) => waitFor(`performance.getEntriesByType('resource').filter(item => new URL(item.name).pathname === ${JSON.stringify(pathname)}).length >= ${count}`, `${pathname} request`);
const setViewport = async (width, height, scale) => cdp.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: width <= 900 });

const checks = [];
const check = (name, passed, details = {}) => {
  checks.push({ name, status: passed ? "PASS" : "FAIL", ...details });
  if (!passed) throw new Error(`E2E check failed: ${name}`);
};

try {
  await setViewport(1440, 900, 1);
  await navigate("/");
  await waitFor(`document.querySelector('.product-grid') && [...document.querySelectorAll('.product h3')].some(node => node.textContent.includes('Arc Table Lamp'))`, "live catalog from isolated Django");
  await waitForApi("/api/products/");
  await waitForApi("/api/products/popular/");
  const endpointOkay = await evaluate(`performance.getEntriesByType('resource').filter(item => item.name.startsWith(${JSON.stringify(apiBase)})).every(item => item.responseEnd > 0)`);
  check("production build uses the isolated Django API and both catalog requests return", endpointOkay, { apiOrigin: new URL(apiBase).origin });

  await navigate("/shop");
  const productRules = await evaluate(`(() => ({ inactiveHidden: ![...document.querySelectorAll('.product h3')].some(node => node.textContent.includes('Hidden QA Lamp')),
    soldOutDisabled: [...document.querySelectorAll('.product')].some(card => card.querySelector('h3')?.textContent.includes('Sculpted Bud Vase') && card.querySelector('.add-button')?.disabled) }))()`);
  check("active filtering and sold-out add control", productRules.inactiveHidden && productRules.soldOutDisabled, productRules);
  await click(`[...document.querySelectorAll('.category-filter')].find(button => button.textContent.includes('Lighting'))`);
  const filtered = await evaluate(`[...document.querySelectorAll('.product h3')].map(node => node.textContent.trim())`);
  check("category filter applies in the browser", filtered.length === 1 && filtered[0] === "Arc Table Lamp", { products: filtered });
  await click(`[...document.querySelectorAll('.category-filter')].find(button => button.textContent.trim().startsWith('All'))`);
  await click(`document.querySelector('[aria-label="Add Arc Table Lamp to cart"]')`);
  await waitFor(`document.querySelector('[data-product-quantity="1"]') && document.querySelector('.cart-count')?.textContent === '1'`, "cart count update");
  await navigate("/cart");
  const subtotalBefore = await evaluate("document.querySelector('.cart-subtotal strong')?.textContent.trim()");
  check("cart starts with one unit at the live price", subtotalBefore === "$12.50", { subtotalBefore });

  await navigate("/sign-in");
  await click(`[...document.querySelectorAll('.auth-head button')].find(button => button.textContent.trim() === 'Sign up')`);
  await waitFor("document.querySelector('h1')?.textContent === 'Create an account'", "registration form");
  await fill('input[type="email"]', qaEmail);
  await fill('input[type="password"]', qaPassword);
  const signupValidity = await evaluate(`(() => ({valid: document.querySelector('.authform')?.checkValidity(), email: document.querySelector('input[type="email"]')?.value.length, passwordLength: document.querySelector('input[type="password"]')?.value.length}))()`);
  if (!signupValidity.valid) throw new Error(`Signup form did not validate: ${JSON.stringify(signupValidity)}`);
  await click(`document.querySelector('.authform > button')`);
  await waitFor(`document.querySelector('.header-actions a')?.textContent.trim() === 'Account' && Boolean(document.querySelector('.auth-profile'))`, "new account registration and login");
  check("customer can register and profile is returned", true, { registration: "201 expected; browser followed with login and /auth/me/" });
  const accountLabel = await evaluate("document.querySelector('.auth-identity')?.innerText.includes('example.test')");
  check("customer profile email displayed", accountLabel);

  await click(`document.querySelector('.auth-profile button')`);
  await waitFor("Boolean(document.querySelector('.authform')) && document.querySelector('.header-actions a')?.textContent.trim() === 'Sign in'", "sign out");
  await click(`[...document.querySelectorAll('.auth-head button')].find(button => button.textContent.trim() === 'Sign in')`);
  await waitFor("Boolean(document.querySelector('input[type=\"text\"]'))", "login form after registration");
  await fill('input[type="text"]', qaEmail);
  await fill('input[type="password"]', qaPassword);
  await click(`document.querySelector('.authform > button')`);
  await waitFor(`document.querySelector('.header-actions a')?.textContent.trim() === 'Account'`, "sign back in");
  await cdp.call("Page.reload");
  await waitFor(`document.querySelector('.header-actions a')?.textContent.trim() === 'Account' && !document.querySelector('.authbox[role="status"]')`, "session after reload");
  check("sign out, sign in, and persistent session after reload", true);

  await navigate("/cart");
  const beforeCheckoutState = spawnSync(python, [path.join(root, "backend/manage.py"), "shell", "-c", `
from shop.models import Product, Order
product = Product.objects.get(name="Arc Table Lamp")
product.price = "13.25"
product.save(update_fields=["price"])
print(f"orders={Order.objects.filter(user__username='${qaEmail}').count()} stock={product.stock} price={product.price}")
`], { cwd: root, env: safeEnv, encoding: "utf8" });
  if (beforeCheckoutState.status !== 0) throw new Error(`Could not change the isolated test price before checkout: ${beforeCheckoutState.stderr}`);
  await click(`document.querySelector('.checkout-button')`);
  await waitFor(`document.body.innerText.includes('A product price changed. Review the updated total before placing your order.')`, "changed price confirmation before POST");
  const afterPreflight = await evaluate(`({ subtotal: document.querySelector('.cart-subtotal strong')?.textContent.trim(), orderPosts: ${JSON.stringify(writeRequests.filter(request => request.path === "/api/orders/").length)} })`);
  const preflightState = spawnSync(python, [path.join(root, "backend/manage.py"), "shell", "-c", `
from shop.models import Product, Order
product = Product.objects.get(name="Arc Table Lamp")
print(f"orders={Order.objects.filter(user__username='${qaEmail}').count()} stock={product.stock} price={product.price}")
`], { cwd: root, env: safeEnv, encoding: "utf8" });
  if (preflightState.status !== 0) throw new Error(`Could not inspect isolated checkout preflight state: ${preflightState.stderr}`);
  const preflightMatch = preflightState.stdout.match(/orders=(\d+) stock=(\d+) price=([\d.]+)/);
  check("changed price is shown for confirmation before any order POST", afterPreflight.subtotal === "$13.25" && afterPreflight.orderPosts === 0 &&
    preflightMatch?.[1] === "0" && preflightMatch?.[2] === "5" && preflightMatch?.[3] === "13.25", {
      currentSubtotal: afterPreflight.subtotal,
      orderPostsBeforeConfirmation: afterPreflight.orderPosts,
      isolatedDb: preflightMatch ? { orders: Number(preflightMatch[1]), stock: Number(preflightMatch[2]), price: preflightMatch[3] } : "unavailable",
    });

  injectRace = true;
  await click(`document.querySelector('.checkout-button')`);
  await waitFor(`document.body.innerText.includes('A product price changed. Review the updated total before placing your order.')`, "stale price race refusal");
  const staleRejected = writeRequests.filter(request => request.path === "/api/orders/").length === 1 &&
    apiResponses.some(response => response.url === "/api/orders/" && response.status === 400) && raceInjected;
  const afterRace = await evaluate("document.querySelector('.cart-subtotal strong')?.textContent.trim()");
  check("Django rejects the race-time stale price without accepting an order", staleRejected && afterRace === "$13.75", { rejectedOrderPosts: 1, currentSubtotal: afterRace, injectedAtPostBoundary: raceInjected });

  await click(`document.querySelector('.checkout-button')`);
  const duplicateAttemptDisabled = await evaluate(`(() => {
    const button = document.querySelector('.checkout-button');
    const wasDisabled = Boolean(button?.disabled);
    button?.click();
    return wasDisabled;
  })()`);
  await waitFor("document.body.innerText.includes('placed.') && Boolean(document.querySelector('.cart-empty'))", "successful single test order");
  const orderRequests = writeRequests.filter(request => request.path === "/api/orders/");
  const orderResponseStatuses = apiResponses.filter(response => response.url === "/api/orders/").map(response => response.status);
  const idempotencyKeySent = typeof orderRequests[1]?.idempotencyKey === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderRequests[1].idempotencyKey);
  check("duplicate click is disabled and one valid order is created after price confirmation", orderRequests.length === 2 && orderResponseStatuses.filter(status => status === 201).length === 1 && duplicateAttemptDisabled && idempotencyKeySent,
    { totalCheckoutPosts: orderRequests.length, responseStatuses: orderResponseStatuses, successfulOrderPosts: orderResponseStatuses.filter(status => status === 201).length, duplicateAttemptDisabled, idempotencyKeySent });
  const dbState = spawnSync(python, [path.join(root, "backend/manage.py"), "shell", "-c", `
from shop.models import Product, Order
product = Product.objects.get(name="Arc Table Lamp")
order = Order.objects.get(user__username="${qaEmail}")
print(f"orders={Order.objects.filter(user__username='${qaEmail}').count()} stock={product.stock} total={order.total}")
`], { cwd: root, env: safeEnv, encoding: "utf8" });
  if (dbState.status !== 0) throw new Error(`Could not inspect the isolated test DB: ${dbState.stderr}`);
  const stateMatch = dbState.stdout.match(/orders=(\d+) stock=(\d+) total=([\d.]+)/);
  check("isolated DB has exactly one order and decremented stock once", Boolean(stateMatch && stateMatch[1] === "1" && stateMatch[2] === "4" && stateMatch[3] === "13.75"), { dbState: stateMatch ? { orders: Number(stateMatch[1]), stock: Number(stateMatch[2]), total: stateMatch[3] } : "unavailable" });

  await navigate("/orders");
  await waitFor("document.body.innerText.includes('Order #')", "customer order history");
  check("customer can see their test order", true);

  await navigate("/sign-in");
  await click(`document.querySelector('.auth-profile button')`);
  await waitFor("Boolean(document.querySelector('.authform'))", "customer sign out before staff login");
  await fill('input[type="text"]', staffEmail);
  await fill('input[type="password"]', staffPassword);
  await click(`document.querySelector('.authform > button')`);
  await waitFor(`document.querySelector('.header-actions a')?.textContent.trim() === 'Account'`, "staff login");
  await navigate("/manage");
  await waitFor("document.querySelector('h1')?.textContent.includes('Manage products')", "staff product management page");
  const staffDetails = await evaluate(`({ hasHiddenProduct: document.body.innerText.includes('Hidden QA Lamp'), ordersLink: Boolean(document.querySelector('a[href="/orders"]')) })`);
  check("staff login can open product management and see inactive fixture", staffDetails.hasHiddenProduct, staffDetails);
  await navigate("/orders");
  await waitFor(`Boolean(document.querySelector('select[aria-label^="Update order "]'))`, "staff order controls");
  check("staff can inspect order controls", true);

  const routeChecks = [];
  for (const width of [1440, 390]) {
    await setViewport(width, width === 390 ? 844 : 900, width === 390 ? 2 : 1);
    for (const route of ["/shop", "/new", "/popular", "/help", "/orders", "/cart", "/sign-in", "/manage"]) {
      await navigate(route);
      const beforeClick = await evaluate("Boolean(document.querySelector('.topbar nav a[href=" + JSON.stringify("/") + "]'))");
      if (!beforeClick) throw new Error(`Home link missing on ${route} at width ${width}.`);
      await click(`document.querySelector('.topbar nav a[href="/"]')`);
      await waitFor("location.pathname === '/'", `Home navigation from ${route} at ${width}px`);
      routeChecks.push({ width, from: route, to: "/" });
    }
  }
  check("Home link works from all requested routes on mobile and desktop", routeChecks.length === 16, { routeChecks: routeChecks.length });

  const final = {
    capturedAt: new Date().toISOString(),
    classification: "LOCAL_FRONTEND_BUILD_TO_ISOLATED_DJANGO_SQLITE_TEST_DATABASE",
    frontendOrigin: new URL(baseUrl).origin,
    apiOrigin: new URL(apiBase).origin,
    database: "/tmp/shopflow-luna-desktop-qa.sqlite3",
    realOrderCreated: false,
    testDatabaseOrdersCreated: 1,
    // Keep the evidence useful without persisting synthetic account credentials
    // or customer/order payloads to the report artifact.
    writeRequests: writeRequests.map(({ method, path: requestPath }) => ({ method, path: requestPath })),
    blockedExternalWrites,
    apiResponses,
    raceInjected,
    checks,
    homeRouteChecks: routeChecks,
    pageErrors,
  };
  if (blockedExternalWrites.length) throw new Error("An external write was blocked by the browser guard; inspect the artifact.");
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(final, null, 2)}\n`);
  console.log(JSON.stringify({ outputPath, passed: checks.length, blockedExternalWrites: blockedExternalWrites.length, accountDataRedacted: true, realOrderCreated: false, testDatabaseOrdersCreated: 1 }));
} finally {
  cdp.ws.close();
  chrome.kill("SIGTERM");
}

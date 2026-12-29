import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";

const baseUrl = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");
const apiBase = (process.env.API_BASE_URL || "http://127.0.0.1:8012/api").replace(/\/+$/, "");
const stage = process.env.HEADER_STAGE || "after";
const outputPath = path.resolve(process.env.OUTPUT_PATH || `performance/header-${stage}.json`);
const screenshotDir = path.resolve(process.env.SCREENSHOT_DIR || `performance/screenshots/header-${stage}`);
const widths = [320, 390, 768, 900, 901, 980, 981, 1024, 1200, 1201, 1280, 1366, 1440, 1536, 1920];
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const debugPort = 9400 + (process.pid % 1000);
const chrome = spawn(chromePath, [
  "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=/tmp/shopflow-header-${process.pid}`,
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
await cdp.call("Page.navigate", { url: `${baseUrl}/` });
const evaluate = async (expression, awaitPromise = false) => {
  const result = await cdp.call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Page evaluation failed.");
  return result.result.value;
};
const deadline = Date.now() + 30000;
while (Date.now() < deadline) {
  if (await evaluate("document.readyState === 'interactive' || document.readyState === 'complete'")) break;
  await pause(40);
}

await mkdir(screenshotDir, { recursive: true });
const measurements = [];
const accountCartMetrics = [];
const screenshotWidths = new Set([390, 1440, 1920]);
for (const width of widths) {
  const mobile = width <= 900;
  const height = width === 390 ? 844 : width >= 1440 ? 900 : 900;
  const dpr = width === 390 ? 2 : 1;
  await cdp.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile });
  await pause(50);
  const metric = await evaluate(`(() => {
    const rect = node => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: Number(r.x.toFixed(2)), y: Number(r.y.toFixed(2)), right: Number(r.right.toFixed(2)), bottom: Number(r.bottom.toFixed(2)), width: Number(r.width.toFixed(2)), height: Number(r.height.toFixed(2)) };
    };
    const header = document.querySelector('.topbar');
    const nav = header?.querySelector('nav');
    const actions = header?.querySelector('.header-actions');
    const links = [...(nav?.querySelectorAll('a') || [])];
    const brand = header?.querySelector('.brand');
    const cartIcon = header?.querySelector('.cart-icon');
    const navStyle = nav ? getComputedStyle(nav) : null;
    const actionStyle = actions ? getComputedStyle(actions) : null;
    const dmSansFamily = (navStyle?.fontFamily.split(',')[0] || '').trim().replace(/^["']|["']$/g, '');
    return {
      viewport: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      mobileBreakpoint: matchMedia('(max-width: 900px)').matches,
      documentFontStatus: document.fonts.status,
      dmSansFamily,
      dmSansLoaded: document.fonts.check('500 16px "' + dmSansFamily + '"'),
      header: rect(header), brand: rect(brand), nav: rect(nav), actions: rect(actions), cartIcon: rect(cartIcon),
      navFontPx: navStyle ? parseFloat(navStyle.fontSize) : null,
      navGapPx: navStyle ? parseFloat(navStyle.columnGap) : null,
      actionFontPx: actionStyle ? parseFloat(actionStyle.fontSize) : null,
      actionGapPx: actionStyle ? parseFloat(actionStyle.gap) : null,
      navItems: links.map(link => ({ text: link.textContent.trim(), ...rect(link) })),
    };
  })()`);
  measurements.push({ phase: "before-font-ready", ...metric });
  await evaluate("document.fonts.ready", true);
  await pause(100);
  const loadedMetric = await evaluate(`(() => {
    const header = document.querySelector('.topbar');
    const nav = header?.querySelector('nav');
    const actions = header?.querySelector('.header-actions');
    const rect = node => { const r = node.getBoundingClientRect(); return { x: +r.x.toFixed(2), y: +r.y.toFixed(2), right: +r.right.toFixed(2), bottom: +r.bottom.toFixed(2), width: +r.width.toFixed(2), height: +r.height.toFixed(2) }; };
    const navStyle = getComputedStyle(nav); const actionStyle = getComputedStyle(actions);
    const dmSansFamily = (navStyle.fontFamily.split(',')[0] || '').trim().replace(/^['"]|['"]$/g, '');
    return { viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth,
      mobileBreakpoint: matchMedia('(max-width: 900px)').matches, documentFontStatus: document.fonts.status,
      dmSansFamily, dmSansLoaded: document.fonts.check('500 16px "' + dmSansFamily + '"'), header: rect(header), brand: rect(header.querySelector('.brand')),
      nav: rect(nav), actions: rect(actions), cartIcon: rect(header.querySelector('.cart-icon')),
      navFontPx: +parseFloat(navStyle.fontSize).toFixed(2), navGapPx: +parseFloat(navStyle.columnGap).toFixed(2),
      actionFontPx: +parseFloat(actionStyle.fontSize).toFixed(2), actionGapPx: +parseFloat(actionStyle.gap).toFixed(2),
      navItems: [...nav.querySelectorAll('a')].map(link => { const r = link.getBoundingClientRect(); return { text: link.textContent.trim(), x: +r.x.toFixed(2), y: +r.y.toFixed(2), right: +r.right.toFixed(2), bottom: +r.bottom.toFixed(2), width: +r.width.toFixed(2), height: +r.height.toFixed(2) }; }),
    };
  })()`);
  measurements.push({ phase: "after-font-ready", ...loadedMetric });
  if (screenshotWidths.has(width)) {
    const screenshot = await cdp.call("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: true });
    const fs = await import("node:fs/promises");
    await fs.writeFile(path.join(screenshotDir, `${width}px-${dpr}x.png`), Buffer.from(screenshot.data, "base64"));
  }
}

const accountOrigin = new URL(baseUrl).origin;
const accountResponseBody = Buffer.from(JSON.stringify({ id: 901, username: "header-layout-qa@example.test", email: "header-layout-qa@example.test", is_staff: false })).toString("base64");
cdp.on("Fetch.requestPaused", event => {
  void (async () => {
    const url = new URL(event.request.url);
    if (url.pathname === new URL(`${apiBase}/auth/me/`).pathname) {
      const responseHeaders = [
        { name: "Access-Control-Allow-Origin", value: accountOrigin },
        { name: "Access-Control-Allow-Headers", value: "Authorization, Content-Type" },
        { name: "Access-Control-Allow-Methods", value: "GET, OPTIONS" },
        { name: "Content-Type", value: "application/json" },
      ];
      if (event.request.method === "OPTIONS") {
        await cdp.call("Fetch.fulfillRequest", { requestId: event.requestId, responseCode: 200, responseHeaders, body: "" });
      } else {
        await cdp.call("Fetch.fulfillRequest", { requestId: event.requestId, responseCode: 200, responseHeaders, body: accountResponseBody });
      }
      return;
    }
    await cdp.call("Fetch.continueRequest", { requestId: event.requestId });
  })().catch(error => { throw error; });
});
await cdp.call("Fetch.enable", { patterns: [{ urlPattern: `${apiBase}/auth/me/*`, requestStage: "Request" }] });
await evaluate(`(() => {
  localStorage.setItem('shopflow-token', 'header-layout-fixture-token');
  localStorage.setItem('shopflow-cart', JSON.stringify({ 1: 10 }));
  localStorage.setItem('shopflow-cart-product-names', JSON.stringify({ 1: 'Arc Table Lamp' }));
})()`);
await cdp.call("Page.navigate", { url: `${baseUrl}/` });
const waitForAccountCart = async () => {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await evaluate(`document.querySelector('.header-actions a')?.textContent.trim() === 'Account' && document.querySelector('.cart-count')?.textContent.trim() === '10'`)) return;
    await pause(50);
  }
  throw new Error("Account/cart fixture did not appear in the header.");
};
await waitForAccountCart();
await evaluate("document.fonts.ready", true);
for (const width of widths.filter(value => value > 900)) {
  await cdp.call("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await pause(50);
  const metrics = await evaluate(`(() => {
    const header = document.querySelector('.topbar');
    const nav = header.querySelector('nav');
    const links = [...nav.querySelectorAll('a')].map(link => { const r = link.getBoundingClientRect(); return { text: link.textContent.trim(), x: +r.x.toFixed(2), y: +r.y.toFixed(2), right: +r.right.toFixed(2), bottom: +r.bottom.toFixed(2) }; });
    const brand = header.querySelector('.brand').getBoundingClientRect();
    const actions = header.querySelector('.header-actions').getBoundingClientRect();
    return {
      viewport: innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      overflow: document.documentElement.scrollWidth > innerWidth,
      headerHeight: +header.getBoundingClientRect().height.toFixed(2),
      brand: { x: +brand.x.toFixed(2), right: +brand.right.toFixed(2) },
      actions: { x: +actions.x.toFixed(2), right: +actions.right.toFixed(2) },
      accountLabel: document.querySelector('.header-actions a')?.textContent.trim(),
      cartCount: document.querySelector('.cart-count')?.textContent.trim(),
      navItems: links,
      navSingleRow: new Set(links.map(link => link.y)).size === 1,
    };
  })()`);
  accountCartMetrics.push(metrics);
  if (width === 1440 || width === 1920) {
    const screenshot = await cdp.call("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: true });
    const fs = await import("node:fs/promises");
    await fs.writeFile(path.join(screenshotDir, `${width}px-account-cart-10-1x.png`), Buffer.from(screenshot.data, "base64"));
  }
}

const artifact = { capturedAt: new Date().toISOString(), stage, baseUrl, viewportChecks: widths, screenshots: [...screenshotWidths], measurements, accountCartFixture: "mocked /auth/me response; localStorage cart quantity 10", accountCartMetrics };

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
cdp.ws.close();
chrome.kill("SIGTERM");
process.stdout.write(JSON.stringify({ outputPath, screenshotDir, counts: measurements.length, stage }));

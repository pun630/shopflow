import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";

const baseUrl = (process.env.PRODUCTION_URL || "https://shopflow-silk.vercel.app").replace(/\/+$/, "");
const apiBase = (process.env.API_BASE_URL || "https://shopflow-api-15fd.onrender.com/api").replace(/\/+$/, "");
const cacheMode = process.env.CACHE_MODE || "cold";
const runs = Number(process.env.RUNS || 3);
const apiDelayMs = Number(process.env.API_DELAY_MS || 0);
const outputPath = path.resolve(process.env.OUTPUT_PATH || `performance/production-${cacheMode}${apiDelayMs ? `-api-${apiDelayMs}` : ""}.json`);
const screenshotDir = path.resolve(process.env.SCREENSHOT_DIR || "performance/screenshots");
const routes = (process.env.ROUTES || "/,/shop,/new,/popular").split(",");
const allDevices = [
  { name: "mobile", width: 390, height: 844, scale: 2, mobile: true },
  { name: "desktop", width: 1440, height: 900, scale: 1, mobile: false },
];
const requestedDevices = (process.env.DEVICES || "mobile,desktop").split(",");
const devices = allDevices.filter(device => requestedDevices.includes(device.name));
const widths = [320, 390, 565, 566, 768, 980, 981, 1440];
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const debugPort = 9300 + (process.pid % 1000);
const chromeArgs = [
  "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=/tmp/shopflow-production-${process.pid}`,
  "--disable-background-networking", "--disable-extensions", "--disable-sync",
];
if (process.env.BROWSER_INCOGNITO === "1") chromeArgs.push("--incognito");
chromeArgs.push("about:blank");

const chrome = spawn(chromePath, chromeArgs, { stdio: "ignore" });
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
      return () => {
        const active = listeners.get(method);
        const index = active?.indexOf(listener) ?? -1;
        if (index >= 0) active.splice(index, 1);
      };
    },
    call(method, params = {}) {
      const id = ++nextId;
      const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      ws.send(JSON.stringify({ id, method, params }));
      return result;
    },
  };
}

async function evaluate(cdp, expression, awaitPromise = false) {
  const result = await cdp.call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Browser evaluation failed.");
  return result.result.value;
}

async function waitFor(cdp, expression, description, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const value = await evaluate(cdp, expression);
      if (value) return value;
    } catch {}
    await pause(50);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

const pageScript = `(() => {
  window.__shopflowProductionPerf = { firstVisibleProductImage: null, lcp: null, lcpInfo: null, cls: 0, shifts: [] };
  try {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        window.__shopflowProductionPerf.lcp = entry.renderTime || entry.loadTime || entry.startTime;
        window.__shopflowProductionPerf.lcpInfo = {
          url: entry.url, size: entry.size,
          element: entry.element?.outerHTML?.slice(0, 240) || null,
        };
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) {
        window.__shopflowProductionPerf.cls += entry.value;
        window.__shopflowProductionPerf.shifts.push({
          value: entry.value, startTime: entry.startTime,
          sources: (entry.sources || []).map(source => ({
            node: source.node?.outerHTML?.slice(0, 180) || null,
            previousRect: { x: source.previousRect.x, y: source.previousRect.y, width: source.previousRect.width, height: source.previousRect.height },
            currentRect: { x: source.currentRect.x, y: source.currentRect.y, width: source.currentRect.width, height: source.currentRect.height },
          })),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {}
  const check = () => {
    if (window.__shopflowProductionPerf.firstVisibleProductImage !== null) return;
    const image = [...document.querySelectorAll('.product-image')].find(node => {
      const rect = node.getBoundingClientRect();
      return node.complete && node.naturalWidth > 0 && rect.bottom > 0 && rect.top < innerHeight;
    });
    if (image) window.__shopflowProductionPerf.firstVisibleProductImage = performance.now();
  };
  new MutationObserver(check).observe(document, { childList: true, subtree: true, attributes: true });
  document.addEventListener('load', check, true);
  window.addEventListener('DOMContentLoaded', check, { once: true });
})();`;

const results = [];
let targetId = null;
let cdp = null;

async function createPage() {
  const response = await fetch(`${debugBase}/json/new?about:blank`, { method: "PUT" });
  if (!response.ok) throw new Error(`Could not create Chrome tab (HTTP ${response.status}).`);
  const target = await response.json();
  targetId = target.id;
  cdp = connect(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.call("Page.enable");
  await cdp.call("Runtime.enable");
  await cdp.call("Network.enable");
  await cdp.call("Log.enable");
  await cdp.call("Page.addScriptToEvaluateOnNewDocument", { source: pageScript });
  return cdp;
}

async function clearSiteData() {
  await cdp.call("Network.clearBrowserCache");
  for (const origin of [baseUrl, apiBase]) {
    try { await cdp.call("Storage.clearDataForOrigin", { origin, storageTypes: "all" }); } catch {}
  }
}

async function configureDevice(device, throttled) {
  await cdp.call("Emulation.setDeviceMetricsOverride", {
    width: device.width, height: device.height, deviceScaleFactor: device.scale, mobile: device.mobile,
  });
  await cdp.call("Network.emulateNetworkConditions", throttled
    ? { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750, connectionType: "cellular4g" }
    : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1, connectionType: "wifi" });
}

async function warmRoute(route, device) {
  await configureDevice(device, false);
  await cdp.call("Page.navigate", { url: `${baseUrl}${route}` });
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    const ready = await evaluate(cdp, `(() => {
      const entries = performance.getEntriesByType('resource').filter(item => item.name.startsWith('${apiBase}/products'));
      return entries.length >= 2 && entries.every(item => item.responseEnd > 0);
    })()`);
    if (ready) break;
    await pause(100);
  }
  const imageResult = await evaluate(cdp, `Promise.all([...document.querySelectorAll('.product-image')].map(image => {
    image.loading = 'eager';
    return image.complete && image.naturalWidth ? Promise.resolve(true) : new Promise(resolve => {
      image.addEventListener('load', () => resolve(true), { once: true });
      image.addEventListener('error', () => resolve(false), { once: true });
      setTimeout(() => resolve(false), 15000);
    });
  }))`, true);
  return { cachedCatalog: await evaluate(cdp, "Boolean(localStorage.getItem('shopflow-public-products-v1') && localStorage.getItem('shopflow-public-popular-v1'))"), loadedImages: imageResult.filter(Boolean).length, imageCount: imageResult.length };
}

async function runOne(route, device, run) {
  const errors = [];
  const failedRequests = [];
  const abortedRequests = [];
  const allRequests = new Map();
  const apiRequests = new Map();
  const completedApi = new Set();
  const cachedResponses = [];
  const cacheServedRequestIds = new Set();
  const pendingDelays = new Set();
  const removeListeners = [];
  let warmup = null;
  const onRequest = event => {
    allRequests.set(event.requestId, { url: event.request.url, method: event.request.method });
    if (event.request.url.startsWith(`${apiBase}/products`)) apiRequests.set(event.requestId, event.request.url);
  };
  const onFinished = event => {
    if (apiRequests.has(event.requestId)) completedApi.add(event.requestId);
  };
  const onFailed = event => {
    if (apiRequests.has(event.requestId)) completedApi.add(event.requestId);
    const failure = { url: allRequests.get(event.requestId)?.url || apiRequests.get(event.requestId) || event.requestId, error: event.errorText, type: event.type };
    if (event.errorText === "net::ERR_ABORTED") abortedRequests.push(failure);
    else failedRequests.push(failure);
  };
  const onResponse = event => {
    if (apiRequests.has(event.requestId) || cacheServedRequestIds.has(event.requestId) || event.response.fromDiskCache || event.response.fromServiceWorker) {
      cachedResponses.push({ url: event.response.url, fromDiskCache: event.response.fromDiskCache, fromServiceWorker: event.response.fromServiceWorker, requestServedFromCache: cacheServedRequestIds.has(event.requestId), status: event.response.status });
    }
  };
  removeListeners.push(cdp.on("Network.requestWillBeSent", onRequest));
  removeListeners.push(cdp.on("Network.loadingFinished", onFinished));
  removeListeners.push(cdp.on("Network.loadingFailed", onFailed));
  removeListeners.push(cdp.on("Network.requestServedFromCache", event => cacheServedRequestIds.add(event.requestId)));
  removeListeners.push(cdp.on("Network.responseReceived", onResponse));
  removeListeners.push(cdp.on("Runtime.exceptionThrown", event => errors.push(event.exceptionDetails?.text || "Runtime exception")));
  removeListeners.push(cdp.on("Log.entryAdded", event => { if (event.entry.level === "error") errors.push(event.entry.text); }));

  if (cacheMode === "cold") await clearSiteData();
  if (cacheMode === "warm") {
    warmup = await warmRoute(route, device);
    if (warmup.imageCount && warmup.loadedImages !== warmup.imageCount) throw new Error(`Warmup image load incomplete on ${route} (${device.name}).`);
  }
  await configureDevice(device, true);
  if (apiDelayMs > 0) {
    removeListeners.push(cdp.on("Fetch.requestPaused", event => {
      const continuation = pause(apiDelayMs).then(() => cdp.call("Fetch.continueRequest", { requestId: event.requestId })).catch(() => {});
      pendingDelays.add(continuation);
      void continuation.finally(() => pendingDelays.delete(continuation));
    }));
    await cdp.call("Fetch.enable", { patterns: [{ urlPattern: `${apiBase}/products*`, requestStage: "Request" }] });
  }

  const pageUrl = `${baseUrl}${route}`;
  await cdp.call("Page.navigate", { url: pageUrl });
  const navigationTimeOrigin = await waitFor(cdp, `location.href === ${JSON.stringify(pageUrl)} && performance.timeOrigin`, `navigation to ${route}`);
  const at2500 = await evaluate(cdp, `new Promise(resolve => setTimeout(() => resolve((() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const visible = [...document.querySelectorAll('.product-image')].filter(image => {
      const rect = image.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < innerHeight;
    });
    const loaded = visible.filter(image => image.complete && image.naturalWidth > 0);
    return {
      captureElapsedMs: performance.now(),
      title: document.title,
      cards: document.querySelectorAll('.product').length,
      productImagesInHTML: document.querySelectorAll('.product-image').length,
      visibleProductImages: visible.length,
      loadedVisibleProductImages: loaded.length,
      visibleImageDetails: visible.map(image => ({ src: image.getAttribute('src'), currentSrc: image.currentSrc, loading: image.loading, complete: image.complete, naturalWidth: image.naturalWidth, fetchPriority: image.fetchPriority })),
      firstVisibleProductImage: window.__shopflowProductionPerf?.firstVisibleProductImage ?? null,
      lcp: window.__shopflowProductionPerf?.lcp ?? null,
      lcpInfo: window.__shopflowProductionPerf?.lcpInfo ?? null,
      cls: window.__shopflowProductionPerf?.cls ?? 0,
      layoutShifts: window.__shopflowProductionPerf?.shifts ?? [],
      heroLoaded: Boolean(document.querySelector('.hero-image')?.complete && document.querySelector('.hero-image')?.naturalWidth),
      homeHref: [...document.querySelectorAll('.topbar nav a')].find(link => link.textContent.trim() === 'Home')?.getAttribute('href') ?? null,
      homeCurrent: [...document.querySelectorAll('.topbar nav a')].find(link => link.textContent.trim() === 'Home')?.getAttribute('aria-current') ?? null,
      logoLinks: [...document.querySelectorAll('a')].filter(link => link.querySelector('img,svg') && (link.getAttribute('href') === '/' || link.getAttribute('aria-label')?.toLowerCase().includes('home'))).length,
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      responseStart: nav?.responseStart ?? null,
      domContentLoaded: nav?.domContentLoadedEventEnd ?? null,
      productRequestCount: performance.getEntriesByType('resource').filter(item => item.name.startsWith('${apiBase}/products')).length,
    };
  })()), Math.max(0, 2500 - performance.now())))`, true);
  let screenshot = null;
  if (route === "/" && run === 1) {
    await mkdir(screenshotDir, { recursive: true });
    screenshot = path.join(screenshotDir, `production-${cacheMode}${apiDelayMs ? `-api-${apiDelayMs}` : ""}-${device.name}.png`);
    const image = await cdp.call("Page.captureScreenshot", { format: "png", fromSurface: true });
    await writeFile(screenshot, Buffer.from(image.data, "base64"));
  }

  const settleDeadline = Date.now() + (apiDelayMs + 105000);
  while (Date.now() < settleDeadline) {
    const ids = [...apiRequests.keys()];
    if (ids.length >= 2 && ids.every(id => completedApi.has(id))) break;
    await pause(100);
  }
  if (apiDelayMs > 0) await Promise.all([...pendingDelays]);
  await pause(300);
  const afterApi = await evaluate(cdp, `(() => ({
    cards: document.querySelectorAll('.product').length,
    loadedProductImages: [...document.querySelectorAll('.product-image')].filter(image => image.complete && image.naturalWidth > 0).length,
    cls: window.__shopflowProductionPerf?.cls ?? 0,
    layoutShifts: window.__shopflowProductionPerf?.shifts ?? [],
    uiStableAtMs: performance.now(),
    lcp: window.__shopflowProductionPerf?.lcp ?? null,
    lcpInfo: window.__shopflowProductionPerf?.lcpInfo ?? null,
    localCatalogCached: Boolean(localStorage.getItem('shopflow-public-products-v1') && localStorage.getItem('shopflow-public-popular-v1')),
  }))()`);
  const widthChecks = [];
  if (route === "/" && run === 1) {
    for (const width of widths) {
      await cdp.call("Emulation.setDeviceMetricsOverride", {
        width, height: 900, deviceScaleFactor: 1, mobile: width < 768,
      });
      widthChecks.push(await evaluate(cdp, `(() => {
        const nav = document.querySelector('.topbar nav');
        const links = [...(nav?.querySelectorAll('a') || [])].map(link => link.getBoundingClientRect());
        const overlap = links.some((a, i) => links.slice(i + 1).some(b => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top));
        const home = [...(nav?.querySelectorAll('a') || [])].find(link => link.textContent.trim() === 'Home');
        const logo = document.querySelector('.topbar a[href="/"]');
        return {
          width: innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
          homeVisible: Boolean(home && getComputedStyle(home).display !== 'none'),
          logoVisible: Boolean(logo && getComputedStyle(logo).display !== 'none'),
          navOverlap: overlap,
        };
      })()`));
    }
  }

  const result = {
    route, device: device.name, run, cacheMode, apiDelayMs,
    navigationStartedAt: new Date(navigationTimeOrigin).toISOString(),
    elapsedTo2500CaptureMs: at2500.captureElapsedMs,
    at2500, api: { requests: apiRequests.size, completed: completedApi.size, responsesWithCacheEvidence: cachedResponses },
    warmup, afterApi, widthChecks, failedRequests, abortedRequests, consoleErrors: errors, screenshot,
  };
  for (const remove of removeListeners) remove();
  results.push(result);
  return result;
}

try {
  await createPage();
  await cdp.call("Network.setCacheDisabled", { cacheDisabled: false });
  for (const route of routes) for (const device of devices) for (let run = 1; run <= runs; run++) {
    const result = await runOne(route, device, run);
    console.log(JSON.stringify({ route, device: device.name, run, lcp: result.at2500.lcp, firstImage: result.at2500.firstVisibleProductImage, visible: `${result.at2500.loadedVisibleProductImages}/${result.at2500.visibleProductImages}`, api: `${result.api.completed}/${result.api.requests}`, errors: result.consoleErrors.length }));
  }
  const report = {
    createdAt: new Date().toISOString(), baseUrl, apiBase, cacheMode,
    browserIncognito: process.env.BROWSER_INCOGNITO === "1", runs, apiDelayMs,
    network: "4G emulation: 150 ms latency, 200000 B/s download, 93750 B/s upload",
    routes, devices: devices.map(({ name, width, height, scale }) => ({ name, width, height, scale })),
    viewportWidths: widths, tests: results,
  };
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + "\n");
  console.log(`Saved ${results.length} production checks to ${outputPath}.`);
} finally {
  cdp?.ws.close();
  if (targetId) await fetch(`${debugBase}/json/close/${targetId}`).catch(() => {});
  chrome.kill("SIGTERM");
}

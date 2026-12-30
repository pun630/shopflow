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
  { name: "mobileDpr3", width: 390, height: 844, scale: 3, mobile: true },
  { name: "mobile450Dpr3", width: 450, height: 844, scale: 3, mobile: true },
  { name: "mobile451Dpr3", width: 451, height: 844, scale: 3, mobile: true },
  { name: "desktop", width: 1440, height: 900, scale: 1, mobile: false },
];
const requestedDevices = (process.env.DEVICES || "mobile,desktop").split(",");
const devices = allDevices.filter(device => requestedDevices.includes(device.name));
const widths = [320, 390, 565, 566, 768, 980, 981, 1440];
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const debugPort = Number(process.env.DEBUG_PORT || 9300 + (process.pid % 1000));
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
  if (result.exceptionDetails) throw new Error(`${result.exceptionDetails.text || "Browser evaluation failed."} ${result.exceptionDetails.exception?.description || ""}`.trim());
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
  window.__shopflowProductionPerf = { firstVisibleProductImage: null, heroLoadedAtMs: null, heroErrorAtMs: null, lcp: null, lcpInfo: null, cls: 0, shifts: [] };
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
    const hero = document.querySelector('.hero-image');
    if (hero && !hero.dataset.perfObserved) {
      hero.dataset.perfObserved = 'yes';
      const loaded = () => {
        if (hero.naturalWidth > 0) window.__shopflowProductionPerf.heroLoadedAtMs ??= performance.now();
      };
      hero.addEventListener('load', loaded, { once: true });
      hero.addEventListener('error', () => { window.__shopflowProductionPerf.heroErrorAtMs ??= performance.now(); }, { once: true });
      if (hero.complete) loaded();
    }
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
  let apiReady = false;
  while (Date.now() < deadline) {
    apiReady = await evaluate(cdp, `(() => {
      const entries = performance.getEntriesByType('resource').filter(item => item.name.startsWith('${apiBase}/products'));
      const paths = new Set(entries.filter(item => item.responseEnd > 0).map(item => new URL(item.name).pathname));
      return paths.has('/api/products/') && paths.has('/api/products/popular/');
    })()`);
    if (apiReady) break;
    await pause(100);
  }
  if (!apiReady) throw new Error(`Warmup APIs did not both finish on ${route} (${device.name}).`);
  const imageResult = await evaluate(cdp, `Promise.all([...document.querySelectorAll('.product-image')].map(image => {
    image.loading = 'eager';
    return image.complete && image.naturalWidth ? Promise.resolve(true) : new Promise(resolve => {
      image.addEventListener('load', () => resolve(true), { once: true });
      image.addEventListener('error', () => resolve(false), { once: true });
      setTimeout(() => resolve(false), 15000);
    });
  }))`, true);
  const cache = await evaluate(cdp, `(() => {
    const products = JSON.parse(localStorage.getItem('shopflow-public-products-v1') || 'null');
    const popular = JSON.parse(localStorage.getItem('shopflow-public-popular-v1') || 'null');
    return {
      products: Array.isArray(products?.products) ? products.products.length : 0,
      popular: Array.isArray(popular?.products) ? popular.products.length : 0,
      savedAtProducts: products?.savedAt ?? null,
      savedAtPopular: popular?.savedAt ?? null,
    };
  })()`);
  if (!imageResult.length || imageResult.some(loaded => !loaded)) {
    throw new Error(`Warmup product images were not all verified on ${route} (${device.name}): ${imageResult.filter(Boolean).length}/${imageResult.length}.`);
  }
  if (!cache.products || !cache.popular) {
    throw new Error(`Warmup browser catalog cache was not populated on ${route} (${device.name}).`);
  }
  return { cachedCatalog: cache.products > 0 && cache.popular > 0, cache, loadedImages: imageResult.filter(Boolean).length, imageCount: imageResult.length };
}

const featuredNames = ["Olive Stoneware Vase", "Arc Table Lamp", "Everyday Linen Throw", "Maple Desk Tray", "Ridge Glass Set", "Field Notes Journal"];
function expectedCollection(products, popularProducts, route) {
  const mode = route === "/" ? "home" : route === "/new" ? "new" : route === "/popular" ? "popular" : "all";
  const popularity = new Map(popularProducts.map(product => [product.id, product.sales_count ?? 0]));
  const merged = products.map(product => ({ ...product, sales_count: popularity.get(product.id) ?? product.sales_count ?? 0 })).filter(product => product.active);
  const rank = product => {
    const index = featuredNames.indexOf(product.name);
    return index < 0 ? featuredNames.length : index;
  };
  if (mode === "new") return merged.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.name.localeCompare(b.name)).slice(0, 10);
  if (mode === "home" || mode === "popular") {
    const mostOrdered = merged.filter(product => product.sales_count > 0)
      .sort((a, b) => b.sales_count - a.sales_count || rank(a) - rank(b));
    const orderedIds = new Set(mostOrdered.map(product => product.id));
    const rest = merged.filter(product => !orderedIds.has(product.id)).sort((a, b) => rank(a) - rank(b));
    const ordered = mostOrdered.length ? [...mostOrdered, ...rest] : [...merged].sort((a, b) => rank(a) - rank(b));
    return ordered.slice(0, mode === "home" ? 6 : 5);
  }
  return merged.sort((a, b) => rank(a) - rank(b));
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

async function runOne(route, device, run) {
  const errors = [];
  const failedRequests = [];
  const abortedRequests = [];
  const allRequests = new Map();
  const apiRequests = new Map();
  const apiResponseStatuses = [];
  const completedApi = new Set();
  const cachedResponses = [];
  const cacheServedRequestIds = new Set();
  const heroNetwork = new Map();
  const productImageNetwork = new Map();
  const pendingDelays = new Set();
  const removeListeners = [];
  let warmup = null;
  const onRequest = event => {
    allRequests.set(event.requestId, { url: event.request.url, method: event.request.method });
    if (/shopflow-hero-market(?:-(?:\d+|mobile(?:-\d+)?|highdpr(?:-\d+)?))?\.(?:webp|avif|jpe?g)(?:\?|$)/i.test(event.request.url)) heroNetwork.set(event.requestId, { requestId: event.requestId, url: event.request.url, method: event.request.method, loaderId: event.loaderId, requestStartedAt: event.timestamp, initiator: event.initiator, finished: false });
    if (new URL(event.request.url).origin === new URL(baseUrl).origin && /\/products\/.+\.(?:webp|jpe?g|png)(?:\?|$)/i.test(event.request.url)) {
      productImageNetwork.set(event.requestId, { url: event.request.url, method: event.request.method, requestStartedAt: event.timestamp });
    }
    if (event.request.url.startsWith(`${apiBase}/products`)) apiRequests.set(event.requestId, event.request.url);
  };
  const onFinished = event => {
    if (apiRequests.has(event.requestId)) completedApi.add(event.requestId);
    if (heroNetwork.has(event.requestId)) {
      heroNetwork.get(event.requestId).encodedDataLength = event.encodedDataLength;
      heroNetwork.get(event.requestId).finished = true;
    }
    if (productImageNetwork.has(event.requestId)) productImageNetwork.get(event.requestId).encodedDataLength = event.encodedDataLength;
  };
  const onFailed = event => {
    if (apiRequests.has(event.requestId)) completedApi.add(event.requestId);
    if (heroNetwork.has(event.requestId)) {
      heroNetwork.get(event.requestId).failure = { error: event.errorText, canceled: event.canceled, blockedReason: event.blockedReason };
      heroNetwork.get(event.requestId).finished = true;
    }
    const failure = { url: allRequests.get(event.requestId)?.url || apiRequests.get(event.requestId) || event.requestId, error: event.errorText, type: event.type };
    if (event.errorText === "net::ERR_ABORTED") abortedRequests.push(failure);
    else failedRequests.push(failure);
  };
  const onResponse = event => {
    if (heroNetwork.has(event.requestId)) {
      const headers = event.response.headers || {};
      heroNetwork.get(event.requestId).response = {
        status: event.response.status,
        mimeType: event.response.mimeType,
        fromDiskCache: event.response.fromDiskCache,
        fromServiceWorker: event.response.fromServiceWorker,
        headers: Object.fromEntries(Object.entries(headers).filter(([key]) => ['x-vercel-cache', 'age', 'cache-control', 'content-length', 'content-type', 'etag'].includes(key.toLowerCase()))),
      };
    }
    if (productImageNetwork.has(event.requestId)) {
      const headers = event.response.headers || {};
      productImageNetwork.get(event.requestId).response = {
        status: event.response.status,
        mimeType: event.response.mimeType,
        fromDiskCache: event.response.fromDiskCache,
        fromServiceWorker: event.response.fromServiceWorker,
        headers: Object.fromEntries(Object.entries(headers).filter(([key]) => ['x-vercel-cache', 'age', 'cache-control', 'content-length', 'content-type', 'etag'].includes(key.toLowerCase()))),
      };
    }
    if (apiRequests.has(event.requestId) || cacheServedRequestIds.has(event.requestId) || event.response.fromDiskCache || event.response.fromServiceWorker) {
      cachedResponses.push({ url: event.response.url, fromDiskCache: event.response.fromDiskCache, fromServiceWorker: event.response.fromServiceWorker, requestServedFromCache: cacheServedRequestIds.has(event.requestId), status: event.response.status });
    }
    if (apiRequests.has(event.requestId)) apiResponseStatuses.push({ url: event.response.url, status: event.response.status });
  };
  removeListeners.push(cdp.on("Network.requestWillBeSent", onRequest));
  removeListeners.push(cdp.on("Network.loadingFinished", onFinished));
  removeListeners.push(cdp.on("Network.loadingFailed", onFailed));
  removeListeners.push(cdp.on("Network.responseReceived", onResponse));
  removeListeners.push(cdp.on("Network.requestServedFromCache", event => cacheServedRequestIds.add(event.requestId)));
  removeListeners.push(cdp.on("Runtime.exceptionThrown", event => errors.push(event.exceptionDetails?.text || "Runtime exception")));
  removeListeners.push(cdp.on("Log.entryAdded", event => { if (event.entry.level === "error") errors.push(event.entry.text); }));

  if (cacheMode === "cold") await clearSiteData();
  if (cacheMode === "warm") {
    warmup = await warmRoute(route, device);
    if (warmup.imageCount && warmup.loadedImages !== warmup.imageCount) throw new Error(`Warmup image load incomplete on ${route} (${device.name}).`);
    // Warmup network activity is stored separately from the navigation being measured.
    allRequests.clear();
    apiRequests.clear();
    apiResponseStatuses.length = 0;
    completedApi.clear();
    cachedResponses.length = 0;
    cacheServedRequestIds.clear();
    heroNetwork.clear();
    productImageNetwork.clear();
  }
  await configureDevice(device, true);
  // Changing the viewport can request a different responsive image on the previous document.
  // Clear those events so every capture measures only the navigation started below.
  allRequests.clear();
  apiRequests.clear();
  apiResponseStatuses.length = 0;
  completedApi.clear();
  cachedResponses.length = 0;
  cacheServedRequestIds.clear();
  heroNetwork.clear();
  productImageNetwork.clear();
  failedRequests.length = 0;
  abortedRequests.length = 0;
  errors.length = 0;
  if (apiDelayMs > 0) {
    removeListeners.push(cdp.on("Fetch.requestPaused", event => {
      const continuation = pause(apiDelayMs).then(() => cdp.call("Fetch.continueRequest", { requestId: event.requestId })).catch(() => {});
      pendingDelays.add(continuation);
      void continuation.finally(() => pendingDelays.delete(continuation));
    }));
    await cdp.call("Fetch.enable", { patterns: [{ urlPattern: `${apiBase}/products*`, requestStage: "Request" }] });
  }

  const pageUrl = `${baseUrl}${route}`;
  const navigation = await cdp.call("Page.navigate", { url: pageUrl });
  const measuredLoaderId = navigation.loaderId || null;
  const navigationTimeOrigin = await waitFor(cdp, `location.href === ${JSON.stringify(pageUrl)} && performance.timeOrigin`, `navigation to ${route}`);
  const at2500 = await evaluate(cdp, `new Promise(resolve => setTimeout(() => resolve((() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const visible = [...document.querySelectorAll('.product-image')].filter(image => {
      const rect = image.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < innerHeight;
    });
    const loaded = visible.filter(image => image.complete && image.naturalWidth > 0);
    const visibleImageDetails = visible.map(image => {
      const resource = performance.getEntriesByType('resource').filter(item => item.name === image.currentSrc).at(-1);
      return {
        name: image.alt,
        src: image.getAttribute('src'), currentSrc: image.currentSrc,
        loading: image.loading, complete: image.complete, naturalWidth: image.naturalWidth,
        fetchPriority: image.fetchPriority,
        resource: resource ? {
          startTime: resource.startTime, responseStart: resource.responseStart, responseEnd: resource.responseEnd,
          transferSize: resource.transferSize, encodedBodySize: resource.encodedBodySize, decodedBodySize: resource.decodedBodySize,
        } : null,
      };
    });
    const slowestVisibleImage = visibleImageDetails.filter(image => image.resource)
      .sort((left, right) => right.resource.responseEnd - left.resource.responseEnd)[0] || null;
    return {
      captureElapsedMs: performance.now(),
      title: document.title,
      cards: document.querySelectorAll('.product').length,
      productImagesInHTML: document.querySelectorAll('.product-image').length,
      uiProductNames: [...document.querySelectorAll('.product h3')].map(node => node.textContent.trim()),
      productImageRects: [...document.querySelectorAll('.product-image')].map(image => {
        const rect = image.getBoundingClientRect();
        return { name: image.alt, top: rect.top, bottom: rect.bottom, complete: image.complete, naturalWidth: image.naturalWidth };
      }),
      visibleProductImages: visible.length,
      loadedVisibleProductImages: loaded.length,
      visibleImageDetails,
      slowestVisibleImage,
      firstVisibleProductImage: window.__shopflowProductionPerf?.firstVisibleProductImage ?? null,
      lcp: window.__shopflowProductionPerf?.lcp ?? null,
      lcpInfo: window.__shopflowProductionPerf?.lcpInfo ?? null,
      cls: window.__shopflowProductionPerf?.cls ?? 0,
      layoutShifts: window.__shopflowProductionPerf?.shifts ?? [],
      heroLoaded: Boolean(document.querySelector('.hero-image')?.complete && document.querySelector('.hero-image')?.naturalWidth),
      hero: (() => {
        const image = document.querySelector('.hero-image');
        const src = image?.currentSrc || '';
        const resource = performance.getEntriesByType('resource').find(item => item.name === src);
        return image ? {
          src: image.getAttribute('src'), currentSrc: src, loading: image.loading,
          naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
          loadedAtMs: window.__shopflowProductionPerf?.heroLoadedAtMs ?? null,
          errorAtMs: window.__shopflowProductionPerf?.heroErrorAtMs ?? null,
          resource: resource ? { startTime: resource.startTime, responseStart: resource.responseStart, responseEnd: resource.responseEnd, transferSize: resource.transferSize, encodedBodySize: resource.encodedBodySize, decodedBodySize: resource.decodedBodySize } : null,
        } : null;
      })(),
      devicePixelRatio,
      heroPreloads: [...document.querySelectorAll('link[rel="preload"][as="image"]')].map(link => ({
        href: link.href,
        media: link.media || null,
        matches: !link.media || matchMedia(link.media).matches,
        imageSrcSet: link.imageSrcSet || null,
      })),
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
  at2500.apiResponsesAtCapture = [...apiResponseStatuses];
  let screenshot = null;
  if ((route === "/" || route === "/shop") && run === 1) {
    await mkdir(screenshotDir, { recursive: true });
    screenshot = path.join(screenshotDir, `production-${cacheMode}${apiDelayMs ? `-api-${apiDelayMs}` : ""}-${route === "/" ? "home" : route.slice(1)}-${device.name}.png`);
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
  let stableSnapshot = null;
  let stableSamples = 0;
  let stableSince = null;
  let stableElapsedMs = 0;
  const stabilityStartedAt = Date.now();
  while (Date.now() - stabilityStartedAt < 5000) {
    const snapshot = await evaluate(cdp, `JSON.stringify({
      cards: document.querySelectorAll('.product').length,
      names: [...document.querySelectorAll('.product h3')].map(node => node.textContent.trim()),
      productRows: [...document.querySelectorAll('.product')].map(card => ({
        name: card.querySelector('h3')?.textContent.trim() ?? null,
        price: card.querySelector('.product-purchase-row strong')?.textContent.trim() ?? null,
        category: card.querySelector('.product-category')?.textContent.trim() ?? null,
        soldOut: Boolean(card.querySelector('.product-unavailable')),
        addDisabled: card.querySelector('.add-button')?.disabled ?? false,
      })),
      selectedFilter: document.querySelector('.category-filter[aria-pressed="true"]')?.textContent.trim() || null,
      statusText: [...document.querySelectorAll('[role="status"],[role="alert"]')].map(node => node.textContent.trim()).filter(Boolean),
      imageState: [...document.querySelectorAll('.product-image')].filter(image => { const rect=image.getBoundingClientRect(); return rect.bottom > 0 && rect.top < innerHeight; }).map(image => ({src:image.currentSrc,complete:image.complete,naturalWidth:image.naturalWidth})),
    })`);
    if (snapshot === stableSnapshot) {
      stableSamples += 1;
      stableElapsedMs = Date.now() - stableSince;
    } else {
      stableSnapshot = snapshot;
      stableSamples = 1;
      stableSince = Date.now();
      stableElapsedMs = 0;
    }
    if (stableSamples >= 4 && stableElapsedMs >= 300) break;
    await pause(100);
  }
  const uiStable = stableSamples >= 4 && stableElapsedMs >= 300;
  const stableUI = stableSnapshot ? JSON.parse(stableSnapshot) : null;
  let latestApis = [];
  let latestApiProducts = null;
  let latestApiPopular = null;
  async function fetchLatestCatalog(url) {
    let result = { url, status: 0, products: null, attempts: 0, error: null };
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      result.attempts = attempt;
      try {
        const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12000) });
        result = {
          url: response.url || url,
          status: response.status,
          products: response.ok ? await response.json() : null,
          attempts: attempt,
          error: null,
        };
        if (response.ok && Array.isArray(result.products)) return result;
        result.error = response.ok ? "Response was not a product array." : `HTTP ${response.status}`;
      } catch (error) {
        result.error = error instanceof Error ? error.message : String(error);
      }
      if (attempt < 3) await pause(500 * attempt);
    }
    return result;
  }
  latestApis = await Promise.all([
    fetchLatestCatalog(`${apiBase}/products/`),
    fetchLatestCatalog(`${apiBase}/products/popular/`),
  ]);
  latestApiProducts = latestApis[0]?.products ?? null;
  latestApiPopular = latestApis[1]?.products ?? null;
  const afterApi = await evaluate(cdp, `(() => ({
    cards: document.querySelectorAll('.product').length,
    uiProductNames: [...document.querySelectorAll('.product h3')].map(node => node.textContent.trim()),
    productRows: [...document.querySelectorAll('.product')].map(card => ({
      name: card.querySelector('h3')?.textContent.trim() ?? null,
      price: card.querySelector('.product-purchase-row strong')?.textContent.trim() ?? null,
      category: card.querySelector('.product-category')?.textContent.trim() ?? null,
      soldOut: Boolean(card.querySelector('.product-unavailable')),
      addDisabled: card.querySelector('.add-button')?.disabled ?? false,
    })),
    selectedFilter: document.querySelector('.category-filter[aria-pressed="true"]')?.textContent.trim() || null,
    loadedProductImages: [...document.querySelectorAll('.product-image')].filter(image => image.complete && image.naturalWidth > 0).length,
    cls: window.__shopflowProductionPerf?.cls ?? 0,
    layoutShifts: window.__shopflowProductionPerf?.shifts ?? [],
    uiStableAtMs: performance.now(),
    lcp: window.__shopflowProductionPerf?.lcp ?? null,
    lcpInfo: window.__shopflowProductionPerf?.lcpInfo ?? null,
    hero: (() => { const image = document.querySelector('.hero-image'); const src = image?.currentSrc || ''; const resource = performance.getEntriesByType('resource').find(item => item.name === src); return image ? { src: image.getAttribute('src'), currentSrc: src, loading: image.loading, complete: image.complete, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight, loadedAtMs: window.__shopflowProductionPerf?.heroLoadedAtMs ?? null, errorAtMs: window.__shopflowProductionPerf?.heroErrorAtMs ?? null, resource: resource ? { startTime: resource.startTime, responseStart: resource.responseStart, responseEnd: resource.responseEnd, transferSize: resource.transferSize, encodedBodySize: resource.encodedBodySize, decodedBodySize: resource.decodedBodySize } : null } : null; })(),
    cache: (() => {
      try {
        const products = JSON.parse(localStorage.getItem('shopflow-public-products-v1') || 'null');
        const popular = JSON.parse(localStorage.getItem('shopflow-public-popular-v1') || 'null');
        return { products: products?.products ?? null, popular: popular?.products ?? null, savedAtProducts: products?.savedAt ?? null, savedAtPopular: popular?.savedAt ?? null };
      } catch { return null; }
    })(),
  }))()`);
  const expectedProducts = Array.isArray(latestApiProducts) && Array.isArray(latestApiPopular)
    ? expectedCollection(latestApiProducts, latestApiPopular, route)
    : [];
  const expectedRows = expectedProducts.map(product => ({
    name: product.name,
    price: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(product.price)),
    category: route === "/shop" ? product.category : null,
    soldOut: product.stock === 0,
    addDisabled: product.stock === 0,
  }));
  const cacheMatchesLatestApi = Boolean(afterApi.cache &&
    stableJson(afterApi.cache.products) === stableJson(latestApiProducts) &&
    stableJson(afterApi.cache.popular) === stableJson(latestApiPopular));
  const uiMatchesLatestApi = stableJson(afterApi.productRows) === stableJson(expectedRows);
  const latestDataMatchesUi = latestApis.length === 2 && latestApis.every(api => api.status >= 200 && api.status < 300) &&
    Boolean(afterApi.productRows?.length) && uiMatchesLatestApi && cacheMatchesLatestApi;
  Object.assign(afterApi, {
    uiStable,
    stableSnapshot: stableUI,
    stableSamples,
    stableElapsedMs,
    latestApis: latestApis.map(({ url, status, products, attempts, error }) => ({ url, status, productCount: Array.isArray(products) ? products.length : null, attempts, error })),
    latestActiveApiProductCount: latestApiProducts?.filter(product => product.active).length ?? null,
    expectedRows,
    cacheMatchesLatestApi,
    uiMatchesLatestApi,
    latestDataMatchesUi,
  });
  let heroReadyScreenshot = null;
  if (route === "/" && run === 1) {
    await waitFor(cdp, "Boolean(document.querySelector('.hero-image')?.complete && document.querySelector('.hero-image')?.naturalWidth)", "Hero image load", 30000);
    await pause(100);
    heroReadyScreenshot = path.join(screenshotDir, `production-${cacheMode}${apiDelayMs ? `-api-${apiDelayMs}` : ""}-${device.name}-hero-ready.png`);
    const image = await cdp.call("Page.captureScreenshot", { format: "png", fromSurface: true });
    await writeFile(heroReadyScreenshot, Buffer.from(image.data, "base64"));
  }

  let heroNetworkSettled = true;
  if (route === "/") {
    const heroDeadline = Date.now() + 10000;
    while (Date.now() < heroDeadline && [...heroNetwork.values()].some(request => !request.finished)) await pause(50);
    heroNetworkSettled = [...heroNetwork.values()].every(request => request.finished);
  }
  // Snapshot the measured viewport before width checks trigger responsive image changes.
  const measuredHeroNetwork = [...heroNetwork.values()].filter(request => request.loaderId === measuredLoaderId);
  const completedHeroRequests = measuredHeroNetwork.filter(request => request.finished && !request.failure && request.response?.status >= 200 && request.response.status < 400);
  const heroOneCompletedTransfer = route !== "/" || (
    completedHeroRequests.length === 1 &&
    completedHeroRequests[0].url === at2500.hero?.currentSrc
  );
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
    at2500, api: { requests: apiRequests.size, completed: completedApi.size, successfulResponses: apiResponseStatuses.filter(response => response.status >= 200 && response.status < 300).length, responseStatuses: apiResponseStatuses, responsesWithCacheEvidence: cachedResponses },
    heroNetwork: measuredHeroNetwork, heroReadyScreenshot,
    warmup, afterApi, widthChecks, failedRequests, abortedRequests, consoleErrors: errors, screenshot,
    productImageNetwork: [...productImageNetwork.values()],
    validation: {
      uiStable,
      twoCatalogApisSucceeded: latestApis.length === 2 && latestApis.every(api => api.status >= 200 && api.status < 300),
      cacheMatchesLatestApi,
      uiMatchesLatestApi,
      latestDataMatchesUi,
      visibleImagesAt2500: at2500.loadedVisibleProductImages === at2500.visibleProductImages && at2500.visibleProductImages > 0,
      heroAt2500: route === "/" ? at2500.heroLoaded : null,
      heroOneCompletedTransfer,
      heroNetworkSettled,
      heroRequestCount: measuredHeroNetwork.length,
      completedHeroRequestCount: completedHeroRequests.length,
      unsettledHeroRequestCount: measuredHeroNetwork.filter(request => !request.finished).length,
      measuredLoaderId,
      noConsoleErrors: errors.length === 0,
      noFailedRequests: failedRequests.length === 0,
    },
  };
  for (const remove of removeListeners) remove();
  if (apiDelayMs > 0) await cdp.call("Fetch.disable").catch(() => {});
  results.push(result);
  return result;
}

try {
  await createPage();
  await cdp.call("Network.setCacheDisabled", { cacheDisabled: false });
  for (const route of routes) for (const device of devices) for (let run = 1; run <= runs; run++) {
    const result = await runOne(route, device, run);
    console.log(JSON.stringify({ route, device: device.name, run, lcp: result.at2500.lcp, firstImage: result.at2500.firstVisibleProductImage, visible: `${result.at2500.loadedVisibleProductImages}/${result.at2500.visibleProductImages}`, heroRequests: result.heroNetwork.length, heroCompleted: result.validation.completedHeroRequestCount, api: `${result.api.completed}/${result.api.requests}`, errors: result.consoleErrors.length }));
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
  const invalid = results.filter(result => !result.validation.uiStable || !result.validation.twoCatalogApisSucceeded ||
    !result.validation.cacheMatchesLatestApi || !result.validation.uiMatchesLatestApi || !result.validation.latestDataMatchesUi ||
    !result.validation.visibleImagesAt2500 || result.validation.heroAt2500 === false || !result.validation.noConsoleErrors || !result.validation.noFailedRequests ||
    !result.validation.heroOneCompletedTransfer ||
    (result.cacheMode === "warm" && (!result.warmup?.cachedCatalog || result.warmup?.loadedImages !== result.warmup?.imageCount)));
  if (invalid.length) throw new Error(`${invalid.length}/${results.length} production checks failed acceptance; inspect ${outputPath}.`);
} finally {
  cdp?.ws.close();
  if (targetId) await fetch(`${debugBase}/json/close/${targetId}`).catch(() => {});
  chrome.kill("SIGTERM");
}

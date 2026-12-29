import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import path from 'node:path';

const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const debugPort = 9223;
const apiDelayMs = Number(process.env.API_DELAY_MS || 15000);
const productDelayMs = Number(process.env.PRODUCT_DELAY_MS || apiDelayMs);
const popularDelayMs = Number(process.env.POPULAR_DELAY_MS || apiDelayMs);
const imageWaitMs = Number(process.env.IMAGE_WAIT_MS || 2700);
const apiStartTimeoutMs = Number(process.env.API_START_TIMEOUT_MS || 6000);
const scrollWaitMs = Number(process.env.SCROLL_WAIT_MS || 1000);
const routes = (process.env.ROUTES || '/,/shop,/new,/popular').split(',');
const runs = Number(process.env.RUNS || 3);
const cacheMode = process.env.CACHE_MODE || 'cold';
const outputPath = process.env.OUTPUT_PATH || path.resolve('performance/storefront-cold.json');
const screenshotDir = process.env.SCREENSHOT_DIR || path.resolve('performance/screenshots');
const apiRequests = [];
const catalog = JSON.parse(await readFile(path.resolve('lib/catalog-preview.json'), 'utf8'));
let isWarmupRequest = cacheMode === 'warm';
const pageMetricsScript = `(() => {
  window.__shopflowPerf = { firstVisibleProductImage: null, lcp: null, cls: 0 };
  try {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) window.__shopflowPerf.lcp = entry.renderTime || entry.loadTime || entry.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__shopflowPerf.cls += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {}
  const check = () => {
    if (window.__shopflowPerf.firstVisibleProductImage !== null) return;
    const image = [...document.querySelectorAll('.product-image')].find(node => {
      const rect = node.getBoundingClientRect();
      return node.complete && node.naturalWidth > 0 && rect.bottom > 0 && rect.top < innerHeight;
    });
    if (image) window.__shopflowPerf.firstVisibleProductImage = performance.now();
  };
  new MutationObserver(check).observe(document, { childList: true, subtree: true, attributes: true });
  document.addEventListener('load', check, true);
  window.addEventListener('DOMContentLoaded', check, { once: true });
})();`;

const apiServer = createServer((req, res) => {
  const popularRequest = req.url?.includes('/products/popular/');
  const configuredDelayMs = popularRequest ? popularDelayMs : productDelayMs;
  const entry = {
    path: req.url,
    method: req.method,
    hasAuthorization: Boolean(req.headers.authorization),
    receivedAt: Date.now(),
    delayMs: isWarmupRequest ? 20 : configuredDelayMs,
    completedAt: null,
    abortedAt: null,
  };
  apiRequests.push(entry);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const routeDelayMs = isWarmupRequest ? 20 : configuredDelayMs;
  const timer = setTimeout(() => {
    if (process.env.MAIN_API_FAIL === '1' && req.url === '/api/products/') {
      res.writeHead(503);
      res.end(JSON.stringify({ detail: 'Unavailable' }));
      entry.completedAt = Date.now();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(popularRequest ? catalog.popularProducts : catalog.products));
    entry.completedAt = Date.now();
  }, routeDelayMs);
  res.on('close', () => {
    if (entry.completedAt === null) {
      entry.abortedAt = Date.now();
      clearTimeout(timer);
    }
  });
});
await new Promise(resolve => apiServer.listen(8000, '0.0.0.0', resolve));
const chrome = spawn(chromePath, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=' + debugPort, '--user-data-dir=/tmp/shopflow-perf-chrome-' + process.pid,
  '--disable-background-networking', '--disable-extensions', '--disable-sync', 'about:blank',
], { stdio: 'ignore' });
const base = `http://127.0.0.1:${debugPort}`;
let version;
for (let attempt = 0; attempt < 50; attempt++) {
  try { version = await (await fetch(`${base}/json/version`)).json(); break; }
  catch { await pause(100); }
}
if (!version) throw new Error('Chrome remote debugging failed to start');

function connect(url) {
  const ws = new WebSocket(url);
  const waiting = new Map();
  const events = [];
  let nextId = 0;
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method?.startsWith('Network.')) events.push(message);
    if (message.id && waiting.has(message.id)) {
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    }
  });
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  return { ws, ready, events, call(method, params = {}) {
    const id = ++nextId;
    const result = new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
    ws.send(JSON.stringify({ id, method, params }));
    return result;
  } };
}

async function evaluate(cdp, expression) {
  return (await cdp.call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
}

const results = [];
let warmup = null;
try {
  if (cacheMode === 'warm') {
    const target = await (await fetch(`${base}/json/new?about:blank`, { method: 'PUT' })).json();
    const cdp = connect(target.webSocketDebuggerUrl);
    await cdp.ready;
    await cdp.call('Page.enable');
    await cdp.call('Runtime.enable');
    await cdp.call('Network.enable');
    await cdp.call('Network.setCacheDisabled', { cacheDisabled: false });
    await cdp.call('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1, connectionType: 'wifi' });
    const warmupStart = Date.now();
    const warmupDevices = [];
    for (const device of [{ name: 'desktop', width: 1440, height: 900, scale: 1, mobile: false }, { name: 'mobile', width: 390, height: 844, scale: 2, mobile: true }]) {
      await cdp.call('Emulation.setDeviceMetricsOverride', { width: device.width, height: device.height, deviceScaleFactor: device.scale, mobile: device.mobile });
      const warmupRequestIndex = apiRequests.length;
      await cdp.call('Page.navigate', { url: 'http://127.0.0.1:3000/shop' });
      const warmupDeadline = Date.now() + 10000;
      let warmupGets = [];
      while (Date.now() < warmupDeadline) {
        warmupGets = apiRequests.slice(warmupRequestIndex).filter(item => item.method === 'GET' && ['/api/products/', '/api/products/popular/'].includes(item.path));
        if (warmupGets.length >= 2 && warmupGets.every(item => item.completedAt !== null)) break;
        await pause(50);
      }
      if (warmupGets.length < 2 || warmupGets.some(item => item.completedAt === null)) throw new Error(`${device.name} warmup did not receive both catalog API responses.`);
      await evaluate(cdp, 'document.documentElement.scrollHeight');
      const renderDeadline = Date.now() + 5000;
      while (Date.now() < renderDeadline && await evaluate(cdp, "document.querySelectorAll('.product-image').length < 20")) await pause(50);
      if (await evaluate(cdp, "document.querySelectorAll('.product-image').length !== 20")) throw new Error(`${device.name} warmup did not render the full product grid.`);
      const pageHeight = await evaluate(cdp, 'document.documentElement.scrollHeight');
      for (let position = 0; position < pageHeight; position += 700) {
        await evaluate(cdp, `window.scrollTo(0, ${position}); true`);
        await pause(150);
      }
      const imageDeadline = Date.now() + 5000;
      let imageState = null;
      while (Date.now() < imageDeadline) {
        imageState = await evaluate(cdp, "(() => { const images = [...document.querySelectorAll('.product-image')]; return { count: images.length, loaded: images.filter(image => image.complete && image.naturalWidth > 0).length, urls: [...new Set(images.filter(image => image.complete && image.naturalWidth > 0).map(image => image.currentSrc))] }; })()");
        if (imageState.loaded === 20) break;
        await pause(100);
      }
      if (imageState?.loaded !== 20) throw new Error(`${device.name} warmup loaded ${imageState?.loaded ?? 0} of 20 product images.`);
      warmupDevices.push({ device: device.name, completedCatalogRequests: warmupGets.length, ...imageState });
    }
    warmup = {
      elapsedMs: Date.now() - warmupStart,
      completedCatalogRequests: warmupDevices.reduce((count, device) => count + device.completedCatalogRequests, 0),
      localCatalogCached: await evaluate(cdp, "Boolean(localStorage.getItem('shopflow-public-products-v1') && localStorage.getItem('shopflow-public-popular-v1'))"),
      preparationNetwork: 'unthrottled',
      devices: warmupDevices,
      allProductImagesWarmedForBothViewports: warmupDevices.length === 2 && warmupDevices.every(device => device.loaded === device.count && device.count === 20),
    };
    if (!warmup.allProductImagesWarmedForBothViewports) throw new Error('Warmup did not cache every product image variant for both viewports.');
    cdp.ws.close();
    await fetch(`${base}/json/close/${target.id}`);
    isWarmupRequest = false;
  }
  for (const device of [{ name: 'mobile', width: 390, height: 844, scale: 2, mobile: true }, { name: 'desktop', width: 1440, height: 900, scale: 1, mobile: false }]) {
    for (const route of routes) {
      for (let run = 1; run <= runs; run++) {
        const target = await (await fetch(`${base}/json/new?about:blank`, { method: 'PUT' })).json();
        const cdp = connect(target.webSocketDebuggerUrl);
        await cdp.ready;
        await cdp.call('Page.enable');
        await cdp.call('Runtime.enable');
        await cdp.call('Network.enable');
        await cdp.call('Network.setCacheDisabled', { cacheDisabled: false });
        await cdp.call('Network.setBypassServiceWorker', { bypass: true });
        await cdp.call('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750, connectionType: 'cellular4g' });
        await cdp.call('Emulation.setDeviceMetricsOverride', { width: device.width, height: device.height, deviceScaleFactor: device.scale, mobile: device.mobile });
        await cdp.call('Page.addScriptToEvaluateOnNewDocument', { source: pageMetricsScript });
        if (cacheMode === 'cold') {
          await cdp.call('Network.clearBrowserCache');
          await cdp.call('Storage.clearDataForOrigin', { origin: 'http://127.0.0.1:3000', storageTypes: 'all' });
        }
        const apiRequestStartIndex = apiRequests.length;
        const navigatedAt = Date.now();
        await cdp.call('Page.navigate', { url: `http://127.0.0.1:3000${route}` });
        await pause(imageWaitMs);
        const evaluation = await cdp.call('Runtime.evaluate', { expression: `(() => {
          const nav = performance.getEntriesByType('navigation')[0];
          return {
            cards: document.querySelectorAll('.product').length,
            firstProductButtonDisabled: document.querySelector('.product .add-button')?.disabled ?? null,
            errorBanner: Boolean(document.querySelector('[role=alert]')) ,
            productImagesInHTML: document.querySelectorAll('.product-image').length,
            loadedProductImages: [...document.querySelectorAll('.product-image')].filter(image => image.complete && image.naturalWidth > 0).length,
            visibleProductImageCount: [...document.querySelectorAll('.product-image')].filter(image => image.getBoundingClientRect().bottom > 0 && image.getBoundingClientRect().top < innerHeight).length,
            loadedVisibleProductImages: [...document.querySelectorAll('.product-image')].filter(image => image.complete && image.naturalWidth > 0 && image.getBoundingClientRect().bottom > 0 && image.getBoundingClientRect().top < innerHeight).length,
            eagerImageCount: [...document.querySelectorAll('.product-image')].filter(image => image.loading === 'eager').length,
            lazyImageCount: [...document.querySelectorAll('.product-image')].filter(image => image.loading === 'lazy').length,
            belowFoldImageIndexes: [...document.querySelectorAll('.product-image')].map((image, index) => ({ image, index })).filter(item => item.image.getBoundingClientRect().top >= innerHeight).map(item => item.index),
            firstVisibleProductImage: window.__shopflowPerf?.firstVisibleProductImage ?? null,
            lcp: window.__shopflowPerf?.lcp ?? null,
            cls: window.__shopflowPerf?.cls ?? 0,
            heroCurrentSrc: document.querySelector('.hero-image')?.currentSrc ?? null,
            homeLink: [...document.querySelectorAll('.topbar nav a')].find(link => link.textContent.trim() === 'Home')?.getAttribute('href') ?? null,
            homeLinkCurrent: [...document.querySelectorAll('.topbar nav a')].find(link => link.textContent.trim() === 'Home')?.getAttribute('aria-current') ?? null,
            documentWidth: document.documentElement.scrollWidth,
            viewportWidth: document.documentElement.clientWidth,
            responseStart: nav?.responseStart ?? null,
            domContentLoaded: nav?.domContentLoadedEventEnd ?? null,
            productRequests: performance.getEntriesByType('resource').filter(entry => entry.name.includes('/api/products/')).length,
            authRequests: performance.getEntriesByType('resource').filter(entry => entry.name.includes('/api/auth/me/')).length,
            debugResources: performance.getEntriesByType('resource').map(entry => entry.name).filter(name => name.includes('/api/') || name.includes('/_next/static')).slice(0, 18),
            readyState: document.readyState,
            documentScripts: document.scripts.length
          };
        })()`, returnByValue: true });
        const value = evaluation.result.value;
        const pageGetRequests = () => apiRequests.slice(apiRequestStartIndex).filter(entry => entry.method === 'GET');
        const apiStartDeadline = Date.now() + apiStartTimeoutMs;
        const expectedPaths = ['/api/products/', '/api/products/popular/'];
        while (Date.now() < apiStartDeadline && !expectedPaths.every(apiPath => pageGetRequests().some(entry => entry.path === apiPath))) {
          await pause(100);
        }
        const afterApiStart = await cdp.call('Runtime.evaluate', { expression: `(() => ({
          cards: document.querySelectorAll('.product').length,
          productImagesInHTML: document.querySelectorAll('.product-image').length,
          loadedVisibleProductImages: [...document.querySelectorAll('.product-image')].filter(image => image.complete && image.naturalWidth > 0 && image.getBoundingClientRect().bottom > 0 && image.getBoundingClientRect().top < innerHeight).length,
          firstProductButtonDisabled: document.querySelector('.product .add-button')?.disabled ?? null,
          homeLink: [...document.querySelectorAll('.topbar nav a')].find(link => link.textContent.trim() === 'Home')?.getAttribute('href') ?? null,
          homeLinkCurrent: [...document.querySelectorAll('.topbar nav a')].find(link => link.textContent.trim() === 'Home')?.getAttribute('aria-current') ?? null,
          lcp: window.__shopflowPerf?.lcp ?? null,
          cls: window.__shopflowPerf?.cls ?? 0,
        }))()`, returnByValue: true });
        let screenshot = null;
        if (route === '/' && run === 1) {
          await mkdir(screenshotDir, { recursive: true });
          const screenshotResult = await cdp.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, fromSurface: true });
          screenshot = path.join(screenshotDir, 'storefront-' + device.name + '-home.png');
          await writeFile(screenshot, Buffer.from(screenshotResult.data, 'base64'));
        }
        const completionDeadline = Date.now() + apiDelayMs + 5000;
        let requestsForPage = apiRequests.slice(apiRequestStartIndex);
        while (Date.now() < completionDeadline) {
          const catalogGets = requestsForPage.filter(entry => entry.method === 'GET' && expectedPaths.includes(entry.path));
          if (catalogGets.length === expectedPaths.length && catalogGets.every(entry => entry.completedAt !== null)) break;
          await pause(100);
          requestsForPage = apiRequests.slice(apiRequestStartIndex);
        }
        const completedCatalogGets = requestsForPage.filter(entry => entry.method === 'GET' && expectedPaths.includes(entry.path));
        if (completedCatalogGets.length !== expectedPaths.length || completedCatalogGets.some(entry => entry.completedAt === null)) {
          throw new Error(`The catalog API did not finish during ${cacheMode} ${device.name} ${route} run ${run}.`);
        }
        const uiUpdateDeadline = Date.now() + 5000;
        let enabledAddButtons = 0;
        while (Date.now() < uiUpdateDeadline) {
          enabledAddButtons = await evaluate(cdp, "[...document.querySelectorAll('.product .add-button')].filter(button => !button.disabled).length");
          if (enabledAddButtons > 0) break;
          await pause(50);
        }
        if (enabledAddButtons === 0) throw new Error(`Live catalog did not enable a product action during ${cacheMode} ${device.name} ${route} run ${run}.`);
        const afterApiResponse = await cdp.call('Runtime.evaluate', { expression: `(() => ({
          cards: document.querySelectorAll('.product').length,
          productImagesInHTML: document.querySelectorAll('.product-image').length,
          loadedVisibleProductImages: [...document.querySelectorAll('.product-image')].filter(image => image.complete && image.naturalWidth > 0 && image.getBoundingClientRect().bottom > 0 && image.getBoundingClientRect().top < innerHeight).length,
          enabledAddButtons: [...document.querySelectorAll('.product .add-button')].filter(button => !button.disabled).length,
          firstPrice: document.querySelector('.product .product-purchase-row strong')?.textContent ?? null,
          firstVisibleProductImage: window.__shopflowPerf?.firstVisibleProductImage ?? null,
          lcp: window.__shopflowPerf?.lcp ?? null,
          cls: window.__shopflowPerf?.cls ?? 0,
          errorBanner: Boolean(document.querySelector('[role=alert]')),
        }))()`, returnByValue: true });
        const uiUpdateWaitMs = Date.now() - Math.max(...completedCatalogGets.map(entry => entry.completedAt));
        const networkCacheHits = cdp.events.filter(event => event.method === 'Network.requestServedFromCache').length;
        const networkProgress = cdp.events.filter(event => ['Network.requestWillBeSent', 'Network.loadingFinished', 'Network.loadingFailed', 'Network.requestServedFromCache'].includes(event.method)).map(event => ({ event: event.method.replace('Network.', ''), url: event.params.request?.url || event.params.requestId, error: event.params.errorText }));
        let lazySweep = null;
        if (process.env.SCROLL_SWEEP === '1') {
          const images = [];
          for (const index of value.belowFoldImageIndexes) {
            const startedAt = Date.now();
            await evaluate(cdp, `(() => { const image = document.querySelectorAll('.product-image')[${index}]; image?.scrollIntoView({ block: 'center' }); return Boolean(image); })()`);
            const imageDeadline = Date.now() + 5000;
            let loaded = false;
            while (Date.now() < imageDeadline) {
              loaded = await evaluate(cdp, `(() => { const image = document.querySelectorAll('.product-image')[${index}]; return Boolean(image?.complete && image.naturalWidth > 0); })()`);
              if (loaded) break;
              await pause(100);
            }
            images.push({ index, loaded, waitMs: Date.now() - startedAt });
          }
          lazySweep = {
            initialLoadedImages: value.loadedProductImages,
            belowFoldImageIndexes: value.belowFoldImageIndexes,
            images,
            loadedAtEnd: await evaluate(cdp, "[...document.querySelectorAll('.product-image')].filter(image => image.complete && image.naturalWidth > 0).length"),
          };
          if (images.some(image => !image.loaded)) throw new Error(`A below-fold product image failed to load during scroll sweep on ${device.name} ${route} run ${run}.`);
        }
        await evaluate(cdp, 'window.scrollTo(0, document.body.scrollHeight); true');
        await pause(scrollWaitMs);
        const lazyLoadAfterScroll = await evaluate(cdp, '(() => { const images = [...document.querySelectorAll(\'.product-image\')]; return images.filter((image, index) => window.__shopflowPerf && image.complete && image.naturalWidth > 0 && ' + JSON.stringify(value.belowFoldImageIndexes) + '.includes(index)).length; })()');
        results.push({ device: device.name, route, run, cacheMode, measuredAtMs: imageWaitMs, scrollWaitMs, lazyLoadAfterScroll, lazySweep, requestsForPage, apiStartWaitMs: Date.now() - navigatedAt - imageWaitMs, afterApiStart: afterApiStart.result.value, apiResponseElapsedMs: Math.max(...completedCatalogGets.map(entry => entry.completedAt - entry.receivedAt)), uiUpdateWaitMs, afterApiResponse: afterApiResponse.result.value, networkCacheHits, screenshot, ...value, networkProgress });
        cdp.ws.close();
        await fetch(`${base}/json/close/${target.id}`);
      }
    }
  }
} finally {
  apiServer.close();
  chrome.kill('SIGTERM');
}
const report = {
  cacheMode,
  warmup,
  apiDelayMs,
  productDelayMs,
  popularDelayMs,
  mainApiFail: process.env.MAIN_API_FAIL === '1',
  imageWaitMs,
  runs,
  measuredApiRequests: results.reduce((count, result) => count + result.requestsForPage.filter(request => request.method === 'GET').length, 0),
  completedApiRequests: apiRequests.filter(request => request.completedAt !== null).length,
  abortedApiRequests: apiRequests.filter(request => request.abortedAt !== null).length,
  apiRequests,
  results,
};
await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({
  outputPath,
  screenshotDir,
  cacheMode,
  warmup,
  apiDelayMs,
  imageWaitMs,
  apiStartTimeoutMs,
  scrollWaitMs,
  runs,
  apiRequestCount: apiRequests.length,
  completedApiRequests: apiRequests.filter(entry => entry.completedAt !== null).length,
  abortedApiRequests: apiRequests.filter(entry => entry.abortedAt !== null).length,
  results: results.map(({ device, route, run, cacheMode, cards, visibleProductImageCount, loadedVisibleProductImages, firstVisibleProductImage, lazyImageCount, belowFoldImageIndexes, lazyLoadAfterScroll, lazySweep, lcp, cls, firstProductButtonDisabled, homeLink, homeLinkCurrent, documentWidth, viewportWidth, requestsForPage, screenshot, afterApiResponse, apiResponseElapsedMs, uiUpdateWaitMs, networkCacheHits }) => ({
    device, route, run, cacheMode, cards, visibleProductImageCount, loadedVisibleProductImages, firstVisibleProductImage, lazyImageCount, belowFoldImageIndexes, lazyLoadAfterScroll, lazySweep, lcp, cls, firstProductButtonDisabled, homeLink, homeLinkCurrent, documentWidth, viewportWidth,
    afterApiResponse, apiResponseElapsedMs, uiUpdateWaitMs, networkCacheHits,
    requests: requestsForPage.map(({ path, method, hasAuthorization, delayMs, completedAt, abortedAt }) => ({ path, method, hasAuthorization, delayMs, completedAt, abortedAt })),
    screenshot,
  })),
}, null, 2));

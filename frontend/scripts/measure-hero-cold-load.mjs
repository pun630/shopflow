import { mkdir, readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";

const baseUrl = (process.env.BASE_URL || "http://127.0.0.1:3004").replace(/\/+$/, "");
const outputPath = path.resolve(process.env.OUTPUT_PATH || "performance/hero-toast-after-final/cold-3-runs.json");
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const chromeProfile = "/tmp/shopflow-toast-cold-" + process.pid;
const chrome = spawn(chromePath, [
  "--headless=new", "--no-first-run", "--no-default-browser-check",
  "--disable-background-networking", "--disable-extensions", "--disable-sync",
  "--remote-debugging-port=0", "--user-data-dir=" + chromeProfile, "about:blank",
], { stdio: "ignore" });

for (let attempt = 0; attempt < 100; attempt++) {
  try { await readFile(chromeProfile + "/DevToolsActivePort", "utf8"); break; }
  catch { await pause(80); }
}

let ws;
try {
  const port = Number((await readFile(chromeProfile + "/DevToolsActivePort", "utf8")).split("\n")[0]);
  const debugBase = "http://127.0.0.1:" + port;
  const target = await (await fetch(debugBase + "/json/new?about:blank", { method: "PUT" })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  let nextId = 0;
  const waiting = new Map();
  ws.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (!message.id || !waiting.has(message.id)) return;
    const waiter = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message));
    else waiter.resolve(message.result);
  });
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    waiting.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };

  await call("Page.enable");
  await call("Runtime.enable");
  await call("Network.enable");
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `
    (() => {
      window.__heroColdAudit = { lcp: null, lcpElement: null, cls: 0, heroLoadedAtMs: null };
      try {
        new PerformanceObserver(list => { for (const entry of list.getEntries()) { window.__heroColdAudit.lcp = entry.renderTime || entry.loadTime || entry.startTime; window.__heroColdAudit.lcpElement = entry.element?.tagName ?? null; } })
          .observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__heroColdAudit.cls += entry.value; })
          .observe({ type: "layout-shift", buffered: true });
      } catch {}
      document.addEventListener("load", event => {
        if (event.target?.matches?.(".hero-image")) window.__heroColdAudit.heroLoadedAtMs = performance.now();
      }, true);
    })();
  ` });

  const trials = [];
  for (const device of [
    { name: "desktop-1440x900-dpr1", width: 1440, height: 900, dpr: 1, mobile: false },
    { name: "mobile-390x844-dpr3", width: 390, height: 844, dpr: 3, mobile: true },
  ]) {
    for (let run = 1; run <= 3; run++) {
      await call("Network.clearBrowserCache");
      await call("Storage.clearDataForOrigin", { origin: baseUrl, storageTypes: "all" });
      await call("Network.setCacheDisabled", { cacheDisabled: true });
      await call("Network.setBypassServiceWorker", { bypass: true });
      await call("Network.emulateNetworkConditions", {
        offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750, connectionType: "cellular4g",
      });
      await call("Emulation.setDeviceMetricsOverride", {
        width: device.width, height: device.height, deviceScaleFactor: device.dpr, mobile: device.mobile,
      });
      await call("Page.navigate", { url: baseUrl + "/" });
      await evaluate("new Promise(resolve => { const check = () => performance.now() >= 2500 ? resolve(true) : setTimeout(check, 5); check(); })");
      const metrics = await evaluate(`(() => {
        const hero = document.querySelector('.hero-image');
        const visible = [...document.querySelectorAll('.product-image')].filter(image => {
          const rect = image.getBoundingClientRect(); return rect.bottom > 0 && rect.top < innerHeight;
        });
        const loaded = visible.filter(image => image.complete && image.naturalWidth > 0);
        const resourceFor = url => { const entry = performance.getEntriesByType('resource').find(item => item.name === url); return entry ? {startTime: entry.startTime, requestStart: entry.requestStart, responseStart: entry.responseStart, responseEnd: entry.responseEnd, transferSize: entry.transferSize, encodedBodySize: entry.encodedBodySize} : null; };
        const heroUrl = hero?.currentSrc ?? null;
        return {
          measurementAtMs: performance.now(),
          dpr: devicePixelRatio,
          viewportWidth: innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          lcpMs: window.__heroColdAudit?.lcp ?? null,
          lcpElement: window.__heroColdAudit?.lcpElement ?? null,
          cls: window.__heroColdAudit?.cls ?? 0,
          heroLoaded: Boolean(hero?.complete && hero.naturalWidth > 0),
          heroLoadEventMs: window.__heroColdAudit?.heroLoadedAtMs ?? null,
          heroResource: resourceFor(heroUrl),
          heroUrl,
          visibleProductCount: visible.length,
          loadedVisibleProductCount: loaded.length,
          visibleProductImageEndsMs: visible.map(image => ({ name: image.alt, loaded: image.complete && image.naturalWidth > 0, naturalWidth: image.naturalWidth, loading: image.loading, fetchPriority: image.fetchPriority, resource: resourceFor(image.currentSrc) })),
          firstCanvasFrameMs: performance.getEntriesByName('shopflow-hero-toast:first-frame')[0]?.startTime ?? null,
        };
      })()`);
      const environment = new URL(baseUrl).hostname === "127.0.0.1" || new URL(baseUrl).hostname === "localhost" ? "Local Production Build" : "Production " + new URL(baseUrl).origin;
      trials.push({ device: device.name, run, conditions: "Cold browser cache; " + environment + "; 4G 150 ms / 200 kB/s; no screenshot during measurement.", ...metrics });
      console.log(JSON.stringify(trials.at(-1)));
    }
  }

  const report = { baseUrl, measuredAt: new Date().toISOString(), trials };
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + "\n");
  console.log("Saved " + outputPath);
} finally {
  ws?.close();
  chrome.kill("SIGTERM");
}

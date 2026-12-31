import { mkdir, readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";

const baseUrl = (process.env.BASE_URL || "http://127.0.0.1:3004").replace(/\/+$/, "");
const outputPath = path.resolve(process.env.OUTPUT_PATH || "performance/hero-toast-after-final/frame-pacing.json");
const baseHost = new URL(baseUrl).hostname;
const environment = baseHost === "127.0.0.1" || baseHost === "localhost" ? "Local Production Build" : "Production " + new URL(baseUrl).origin;
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const chromeProfile = "/tmp/shopflow-toast-fps-" + process.pid;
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
      window.__shopflowRafTimes = [];
      window.__shopflowCanvasTimes = [];
      let lastCanvasVersion = -1;
      const sample = timestamp => {
        window.__shopflowRafTimes.push(timestamp);
        if (window.__shopflowRafTimes.length > 1800) window.__shopflowRafTimes.shift();
        const canvas = document.querySelector('.hero-toast-actor');
        const version = canvas?.__heroToastFrameVersion ?? -1;
        if (version !== lastCanvasVersion && version >= 0) {
          window.__shopflowCanvasTimes.push(timestamp);
          lastCanvasVersion = version;
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    })();
  ` });

  const results = [];
  for (const device of [
    { name: "desktop-1440x900-dpr1", width: 1440, height: 900, dpr: 1, mobile: false },
    { name: "mobile-390x844-dpr3", width: 390, height: 844, dpr: 3, mobile: true },
  ]) {
    await call("Network.clearBrowserCache");
    await call("Network.setCacheDisabled", { cacheDisabled: true });
    await call("Network.emulateNetworkConditions", {
      offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 93750, connectionType: "cellular4g",
    });
    await call("Emulation.setDeviceMetricsOverride", {
      width: device.width, height: device.height, deviceScaleFactor: device.dpr, mobile: device.mobile,
    });
    await call("Page.navigate", { url: baseUrl + "/" });

    let firstFrame = null;
    const readyDeadline = Date.now() + 12000;
    while (Date.now() < readyDeadline) {
      firstFrame = await evaluate("performance.getEntriesByName('shopflow-hero-toast:first-frame')[0]?.startTime ?? null");
      if (firstFrame !== null) break;
      await pause(50);
    }
    if (firstFrame === null) throw new Error(device.name + ": first canvas frame timed out");

    await evaluate(`new Promise(resolve => setTimeout(resolve, 3850))`);
    const measurement = await evaluate(`(() => {
      const start = ${Number(firstFrame)};
      const end = start + 2900;
      const rafTimes = window.__shopflowRafTimes.filter(time => time >= start && time <= end);
      const rafIntervals = rafTimes.slice(1).map((time, index) => time - rafTimes[index]);
      const times = window.__shopflowCanvasTimes.filter(time => time >= start && time <= end);
      const intervals = times.slice(1).map((time, index) => time - times[index]);
      const sorted = [...intervals].sort((a, b) => a - b);
      const p95Index = Math.max(0, Math.ceil(sorted.length * .95) - 1);
      const beforeFrames = document.querySelector('.hero-toast-actor')?.__heroToastFrameVersion ?? 0;
      const sampleStart = performance.now();
      return new Promise(resolve => setTimeout(() => {
        const canvas = document.querySelector('.hero-toast-actor');
        const afterFrames = canvas?.__heroToastFrameVersion ?? beforeFrames;
        const actualMs = performance.now() - sampleStart;
        resolve({
          sampledRafCallbacks: rafTimes.length,
          averageRafFps: rafIntervals.length / ((rafTimes.at(-1) - rafTimes[0]) / 1000),
          canvasDrawSamples: times.length,
          canvasDrawIntervalCount: intervals.length,
          canvasDrawFpsDuringGreeting: intervals.length / ((times.at(-1) - times[0]) / 1000),
          p95FrameTimeMs: sorted[p95Index] ?? null,
          framesOver33_3ms: intervals.filter(delta => delta > 33.3).length,
          maxCanvasFrameGapMs: Math.max(...intervals),
          canvasDrawFpsDuringTail: (afterFrames - beforeFrames) / (actualMs / 1000),
          canvasFrameCountDuringTail: afterFrames - beforeFrames,
          canvasTailSampleMs: actualMs,
          firstCanvasFrameMs: start,
          greetingWindowMs: 2900,
        });
      }, 1200));
    })()`);
    results.push({ device, conditions: environment + "; cold browser cache; 4G 150 ms / 200 kB/s; no screenshots during pacing sample.", ...measurement });
  }

  await mkdir(path.dirname(outputPath), { recursive: true });
  const report = { baseUrl, measuredAt: new Date().toISOString(), results };
  await writeFile(outputPath, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
} finally {
  ws?.close();
  chrome.kill("SIGTERM");
}

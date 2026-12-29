import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";

const baseUrl = (process.env.BASE_URL || "http://127.0.0.1:3013").replace(/\/+$/, "");
const outputPath = process.env.OUTPUT_PATH || "performance/header-keyboard.json";
const debugPort = 9800 + (process.pid % 700);
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=/tmp/shopflow-keyboard-${process.pid}`,
  "--disable-background-networking", "--disable-extensions", "--disable-sync", "about:blank",
], { stdio: "ignore" });
const debugBase = `http://127.0.0.1:${debugPort}`;
for (let attempt = 0; attempt < 80; attempt++) {
  try { await (await fetch(`${debugBase}/json/version`)).json(); break; }
  catch { await pause(100); }
}

const target = await (await fetch(`${debugBase}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});
let id = 0;
const pending = new Map();
ws.addEventListener("message", event => {
  const message = JSON.parse(event.data);
  if (!message.id || !pending.has(message.id)) return;
  const waiter = pending.get(message.id);
  pending.delete(message.id);
  if (message.error) waiter.reject(new Error(message.error.message)); else waiter.resolve(message.result);
});
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const requestId = ++id;
  pending.set(requestId, { resolve, reject });
  ws.send(JSON.stringify({ id: requestId, method, params }));
});
const evaluate = async expression => {
  const result = await call("Runtime.evaluate", { expression, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || "Keyboard check failed.");
  return result.result.value;
};
await call("Page.enable");
await call("Runtime.enable");
await call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await call("Page.navigate", { url: `${baseUrl}/about` });
const routeDeadline = Date.now() + 15000;
while (Date.now() < routeDeadline) {
  if (await evaluate("location.pathname === '/about' && document.readyState === 'complete'")) break;
  await pause(50);
}
await evaluate("document.activeElement?.blur(); document.body.focus()");
const pressKey = async (key, code, virtualKeyCode) => {
  await call("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: virtualKeyCode, nativeVirtualKeyCode: virtualKeyCode });
  await call("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: virtualKeyCode, nativeVirtualKeyCode: virtualKeyCode });
};
await pressKey("Tab", "Tab", 9);
const brandFocused = await evaluate("document.activeElement?.matches('.topbar .brand') === true");
await pressKey("Tab", "Tab", 9);
const homeFocused = await evaluate("document.activeElement?.matches('.topbar nav a[href=\"/\"]') === true");
await pressKey("Enter", "Enter", 13);
const homeDeadline = Date.now() + 5000;
while (Date.now() < homeDeadline) {
  if (await evaluate("location.pathname === '/'")) break;
  await pause(50);
}
const artifact = {
  capturedAt: new Date().toISOString(),
  baseUrl,
  routeBefore: "/about",
  viewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
  brandFocusedAfterFirstTab: brandFocused,
  homeFocusedAfterSecondTab: homeFocused,
  enterNavigatedHome: await evaluate("location.pathname === '/'") ,
};
await writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
ws.close();
chrome.kill("SIGTERM");
process.stdout.write(JSON.stringify(artifact));
if (!artifact.brandFocusedAfterFirstTab || !artifact.homeFocusedAfterSecondTab || !artifact.enterNavigatedHome) process.exitCode = 1;

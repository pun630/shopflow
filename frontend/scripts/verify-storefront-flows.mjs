import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

const root = process.cwd();
const baseUrl = (process.env.FLOW_BASE_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");
const catalog = JSON.parse(await readFile(path.join(root, 'lib/catalog-preview.json'), 'utf8'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=9224', '--user-data-dir=/tmp/shopflow-flow-chrome-' + process.pid,
  '--disable-background-networking', '--disable-extensions', '--disable-sync', 'about:blank',
], { stdio: 'ignore' });
const requests = [];
const results = [];
let config = {};
const reportPath = process.env.FLOW_REPORT || path.resolve('performance/storefront-flows.json');
const screenshotDir = path.resolve(process.env.FLOW_SCREENSHOT_DIR || 'performance/motion-delivery');
const apiPort = Number(process.env.FLOW_API_PORT || 8000);

function reply(res, status, value, entry) {
  entry.status = status;
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(value));
}

const api = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  const entry = { path: req.url, method: req.method, authorization: req.headers.authorization ?? null, idempotencyKey: req.headers['idempotency-key'] ?? null, receivedAt: Date.now(), body: '', completedAt: null, status: null };
  requests.push(entry);
  req.setEncoding('utf8');
  req.on('data', chunk => { entry.body += chunk; });
  req.on('end', () => {
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); entry.completedAt = Date.now(); return; }
    let body = {};
    try { body = entry.body ? JSON.parse(entry.body) : {}; } catch {}
    if (req.url?.startsWith('/api/auth/')) entry.body = '[redacted]';
    const isStaff = entry.authorization === 'Token flow-test-token' && config.staff;
    const isMain = req.url === '/api/products/';
    const isPopular = req.url === '/api/products/popular/';
    let delayMs = isMain ? config.mainDelayMs : isPopular ? config.popularDelayMs : req.url === '/api/auth/me/' ? config.authDelayMs : 10;
    if (req.method === 'PATCH') delayMs = config.mutationDelayMs ?? 10;
    if (req.method === 'POST') delayMs = config.orderDelayMs ?? 10;
    setTimeout(() => {
      if (req.url === '/api/auth/register/' && req.method === 'POST') {
        if (config.accounts.some(account => account.username === body.username)) reply(res, 400, { username: ['A user with that username already exists.'] }, entry);
        else {
          const account = { id: 8, username: body.username, email: body.email, password: body.password, is_staff: false };
          config.accounts.push(account);
          reply(res, 201, { id: account.id, username: account.username, email: account.email }, entry);
        }
      } else if (req.url === '/api/auth/login/' && req.method === 'POST') {
        const account = config.accounts.find(item => item.username === body.username && item.password === body.password);
        if (!account) reply(res, 400, { non_field_errors: ['Invalid credentials.'] }, entry);
        else {
          config.authenticatedAccount = account;
          reply(res, 200, { token: 'flow-auth-token' }, entry);
        }
      } else if (req.url === '/api/auth/me/') {
        const account = entry.authorization === 'Token flow-auth-token' ? config.authenticatedAccount : null;
        reply(res, 200, account
          ? { id: account.id, username: account.username, email: account.email, is_staff: account.is_staff }
          : { id: 7, username: 'flow-test', email: 'flow@example.test', is_staff: Boolean(config.staff) }, entry);
      } else if (req.method === 'GET' && isMain) {
        if (config.mainFail) reply(res, 503, { detail: 'Unavailable' }, entry);
        else reply(res, 200, config.empty ? [] : isStaff ? config.staffProducts : config.products, entry);
      } else if (req.method === 'GET' && isPopular) {
        if (config.popularFail) reply(res, 503, { detail: 'Unavailable' }, entry);
        else reply(res, 200, config.empty ? [] : isStaff ? config.staffPopular : config.popular, entry);
      } else if (req.method === 'PATCH' && /^\/api\/products\/\d+\/$/.test(req.url ?? '')) {
        const id = Number(req.url?.split('/')[3]);
        config.staffProducts = config.staffProducts.map(product => product.id === id ? { ...product, ...body } : product);
        reply(res, 200, config.staffProducts.find(product => product.id === id), entry);
      } else if (req.method === 'POST' && req.url === '/api/orders/') {
        if (config.racePriceOnce) {
          config.racePriceOnce = false;
          const productId = body.items?.[0]?.product_id;
          const product = config.products.find(item => item.id === productId);
          if (product) config.products = config.products.map(item => item.id === productId ? { ...item, price: '88.88' } : item);
          reply(res, 400, { detail: `Price changed for ${product?.name ?? 'product'}. Review the new total before placing your order.` }, entry);
        } else if (entry.idempotencyKey && config.orderIntents.has(entry.idempotencyKey)) {
          reply(res, 200, config.orderIntents.get(entry.idempotencyKey), entry);
        } else {
          config.orders.push(body);
          const order = { id: 456, customer: 'flow-test', status: 'placed', total: '999.99', created_at: new Date().toISOString(), items: [] };
          if (entry.idempotencyKey) config.orderIntents.set(entry.idempotencyKey, order);
          if (config.returnRetryableOrderErrorOnce) {
            config.returnRetryableOrderErrorOnce = false;
            reply(res, 503, { detail: 'Temporary response failure after the order was accepted; retry with the same key.' }, entry);
          } else {
            reply(res, 201, order, entry);
          }
        }
      } else {
        reply(res, 404, { detail: 'Not found' }, entry);
      }
      entry.completedAt = Date.now();
    }, delayMs);
  });
});

await new Promise(resolve => api.listen(apiPort, resolve));
const debugBase = 'http://127.0.0.1:9224';
for (let attempt = 0; attempt < 60; attempt++) {
  try { await (await fetch(debugBase + '/json/version')).json(); break; }
  catch { await pause(100); }
}

function connect(url) {
  const ws = new WebSocket(url);
  const pending = new Map();
  let id = 0;
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const waiter = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message)); else waiter.resolve(message.result);
  });
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  return { ws, ready, call(method, params = {}) {
    const callId = ++id;
    const result = new Promise((resolve, reject) => pending.set(callId, { resolve, reject }));
    ws.send(JSON.stringify({ id: callId, method, params }));
    return result;
  } };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function openPage(route, { token = false, cachedProducts, cachedPopular } = {}) {
  const target = await (await fetch(debugBase + '/json/new?about:blank', { method: 'PUT' })).json();
  const cdp = connect(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.call('Page.enable');
  await cdp.call('Runtime.enable');
  await cdp.call('Network.enable');
  await cdp.call('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  const seed = [
    "if (!sessionStorage.getItem('shopflow-flow-seeded')) {",
    'localStorage.clear();',
    token ? "localStorage.setItem('shopflow-token', 'flow-test-token');" : '',
    cachedProducts ? "localStorage.setItem('shopflow-public-products-v1', " + JSON.stringify(JSON.stringify({ savedAt: Date.now(), products: cachedProducts })) + ');' : '',
    cachedPopular ? "localStorage.setItem('shopflow-public-popular-v1', " + JSON.stringify(JSON.stringify({ savedAt: Date.now(), products: cachedPopular })) + ');' : '',
    "sessionStorage.setItem('shopflow-flow-seeded', 'yes');",
    '}',
  ].join('\n');
  await cdp.call('Page.addScriptToEvaluateOnNewDocument', { source: seed });
  await cdp.call('Page.navigate', { url: baseUrl + route });
  await waitFor(cdp, "document.readyState === 'complete' && Boolean(document.querySelector('.topbar nav'))", 12000);
  return { cdp, target };
}

async function captureScreenshot(page, name) {
  const shot = await page.cdp.call('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(screenshotDir, name), Buffer.from(shot.data, 'base64'));
}

async function evaluate(cdp, expression) {
  try {
    const response = await cdp.call('Runtime.evaluate', { expression, returnByValue: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.text || 'Browser expression threw an exception.');
    return response.result.value;
  } catch (error) {
    throw new Error(`Browser evaluation failed for ${expression.slice(0, 120)}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function waitFor(cdp, expression, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evaluate(cdp, expression)) return true;
    await pause(100);
  }
  throw new Error('Timed out waiting for browser condition: ' + expression);
}

async function waitForApiRequest(predicate, timeoutMs = 7000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const match = requests.find(predicate);
    if (match) return match;
    await pause(100);
  }
  throw new Error('Timed out waiting for the expected API request.');
}

async function closePage(page) {
  page.cdp.ws.close();
  await fetch(debugBase + '/json/close/' + page.target.id);
}

async function fillInput(cdp, selector, value) {
  await cdp.call('Runtime.evaluate', { returnByValue: true, expression: `(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(node, ${JSON.stringify(value)});
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  })()` });
}

function resetConfig(options = {}) {
  config = {
    mainDelayMs: 100,
    popularDelayMs: 100,
    authDelayMs: 100,
    mutationDelayMs: 10,
    orderDelayMs: 10,
    products: catalog.products,
    popular: catalog.popularProducts,
    staff: false,
    staffProducts: catalog.products,
    staffPopular: catalog.popularProducts,
    mainFail: false,
    popularFail: false,
    empty: false,
    racePriceOnce: false,
    orders: [],
    orderIntents: new Map(),
    returnRetryableOrderErrorOnce: false,
    accounts: [],
    authenticatedAccount: null,
    ...options,
  };
}

async function runTests() {
  await mkdir(screenshotDir, { recursive: true });
  resetConfig();
  const accountRequestStart = requests.length;
  let accountPage = await openPage('/sign-in');
  await evaluate(accountPage.cdp, "[...document.querySelectorAll('.auth-head button')].find(button => button.textContent.trim() === 'Sign up')?.click()");
  await waitFor(accountPage.cdp, "Boolean(document.querySelector('.authform input[type=email]'))", 3000);
  await fillInput(accountPage.cdp, '.authform input[type=email]', 'local-shopper@example.test');
  await fillInput(accountPage.cdp, '.authform input[type=password]', 'local-test-pass-1');
  await evaluate(accountPage.cdp, "document.querySelector('.authform .button-dark')?.click()");
  await waitFor(accountPage.cdp, "document.querySelector('.auth-profile b')?.textContent === 'local-shopper@example.test'", 7000);
  const accountAfterSignup = await evaluate(accountPage.cdp, "(() => ({ username: document.querySelector('.auth-profile b')?.textContent, tokenStored: Boolean(localStorage.getItem('shopflow-token')), links: [...document.querySelectorAll('.account-links a')].map(link => link.getAttribute('href')) }))()");
  assert(accountAfterSignup.username === 'local-shopper@example.test' && accountAfterSignup.tokenStored, 'Signup did not establish the local mock session.');
  const accountRequests = requests.slice(accountRequestStart).filter(item => ['/api/auth/register/', '/api/auth/login/', '/api/auth/me/'].includes(item.path));
  assert(accountRequests.some(item => item.path === '/api/auth/register/' && item.method === 'POST' && item.status === 201 && item.body === '[redacted]'), 'Signup did not POST through the form or its request body was not redacted.');
  assert(accountRequests.some(item => item.path === '/api/auth/login/' && item.method === 'POST' && item.status === 200 && item.body === '[redacted]'), 'Signup did not establish a session through login.');
  assert(accountRequests.some(item => item.path === '/api/auth/me/' && item.authorization === 'Token flow-auth-token' && item.status === 200), 'Signup did not verify the authenticated profile.');

  const accountHomeRoutes = [];
  for (const device of [{ name: 'mobile', width: 390, height: 844, scale: 2, mobile: true }, { name: 'desktop', width: 1440, height: 900, scale: 1, mobile: false }]) {
    await accountPage.cdp.call('Emulation.setDeviceMetricsOverride', { width: device.width, height: device.height, deviceScaleFactor: device.scale, mobile: device.mobile });
    for (const route of ['/help', '/orders', '/cart', '/sign-in']) {
      await accountPage.cdp.call('Page.navigate', { url: baseUrl + route });
      await waitFor(accountPage.cdp, "Boolean(document.querySelector('.topbar nav a[href=\"/\"]'))", 5000);
      const opened = await evaluate(accountPage.cdp, 'location.pathname');
      const homeVisible = await evaluate(accountPage.cdp, "(() => { const link = document.querySelector('.topbar nav a[href=\"/\"]'); const rect = link?.getBoundingClientRect(); return Boolean(link && getComputedStyle(link).display !== 'none' && rect.left >= 0 && rect.right <= innerWidth); })()");
      assert(homeVisible, `Home was hidden or clipped on ${device.name} from ${route}.`);
      await evaluate(accountPage.cdp, "document.querySelector('.topbar nav a[href=\"/\"]')?.click()");
      await waitFor(accountPage.cdp, "location.pathname === '/'", 5000);
      accountHomeRoutes.push({ device: device.name, requested: route, opened, homeVisible, homeReturned: true });
    }
  }
  await accountPage.cdp.call('Page.navigate', { url: baseUrl + '/sign-in' });
  await waitFor(accountPage.cdp, "document.querySelector('.auth-profile b')?.textContent === 'local-shopper@example.test'", 5000);
  await evaluate(accountPage.cdp, "[...document.querySelectorAll('.auth-profile button')].find(button => button.textContent.trim() === 'Sign out')?.click()");
  await waitFor(accountPage.cdp, "localStorage.getItem('shopflow-token') === null && Boolean(document.querySelector('.authform'))", 3000);
  await evaluate(accountPage.cdp, "[...document.querySelectorAll('.auth-head button')].find(button => button.textContent.trim() === 'Sign in')?.click()");
  await fillInput(accountPage.cdp, '.authform input', 'local-shopper@example.test');
  await fillInput(accountPage.cdp, '.authform input[type=password]', 'local-test-pass-1');
  await evaluate(accountPage.cdp, "document.querySelector('.authform .button-dark')?.click()");
  await waitFor(accountPage.cdp, "document.querySelector('.auth-profile b')?.textContent === 'local-shopper@example.test'", 5000);
  await accountPage.cdp.call('Page.navigate', { url: baseUrl + '/sign-in' });
  await waitFor(accountPage.cdp, "document.querySelector('.auth-profile b')?.textContent === 'local-shopper@example.test'", 5000);
  const accountRefresh = await evaluate(accountPage.cdp, "(() => ({ profile: document.querySelector('.auth-profile b')?.textContent, tokenStored: localStorage.getItem('shopflow-token') !== null }))()");
  assert(accountRefresh.profile === 'local-shopper@example.test' && accountRefresh.tokenStored, 'The local mock session did not survive a refresh.');
  results.push({ test: 'signup, sign out, sign in again, refresh, and Home navigation from Help/Orders/Cart/Sign in', accountAfterSignup, accountRefresh, accountHomeRoutes, authRequests: accountRequests.map(item => ({ path: item.path, method: item.method, status: item.status, hasAuthorization: Boolean(item.authorization), body: item.body })) });
  await closePage(accountPage);

  resetConfig({ mainDelayMs: 15000, popularDelayMs: 15000, authDelayMs: 15000 });
  const slowRequestStartIndex = requests.length;
  let page = await openPage('/shop', { token: true });
  await pause(5000);
  const slowBefore = await evaluate(page.cdp, "(() => ({ cards: document.querySelectorAll('.product').length, addDisabled: document.querySelector('.product .add-button')?.disabled ?? null, requestCount: performance.getEntriesByType('resource').filter(entry => entry.name.includes('/api/')).length, cart: document.querySelector('.cart-link')?.getAttribute('aria-label') }))()");
  assert(slowBefore.cards === 20, 'Slow API: server HTML did not render 20 shop cards before API response.');
  assert(slowBefore.addDisabled === true, 'Slow API: preview inventory unexpectedly allowed a cart add: ' + JSON.stringify(slowBefore));
  const initialSlowGets = requests.slice(slowRequestStartIndex).filter(item => item.method === 'GET');
  assert(['/api/auth/me/', '/api/products/', '/api/products/popular/'].every(path => initialSlowGets.some(item => item.path === path)), 'The 15 second delay case did not issue auth, products, and popular API GET requests before sampling.');
  assert(!initialSlowGets.some(item => item.completedAt), 'A delayed GET completed before its configured 15 second response time.');
  await page.cdp.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await evaluate(page.cdp, "(() => { const button = [...document.querySelectorAll('.category-filter')].find(node => node.textContent.trim().startsWith('Lighting')); window.__shopflowFilterStart = performance.now(); button?.click(); return Boolean(button); })()");
  await waitFor(page.cdp, "[...document.querySelectorAll('.category-filter')].find(node => node.textContent.trim().startsWith('Lighting'))?.getAttribute('aria-pressed') === 'true'", 1500);
  const filterInteractionMs = await evaluate(page.cdp, "performance.now() - window.__shopflowFilterStart");
  await pause(80);
  await captureScreenshot(page, 'mobile-filter-80ms.png');
  await pause(180);
  await captureScreenshot(page, 'mobile-filter-settled.png');
  const lightingBefore = true;
  assert(lightingBefore, 'The Lighting filter was not selectable while the API was pending.');
  const slowRequestStart = Date.now();
  await waitFor(page.cdp, "document.querySelector('.product .add-button') && !document.querySelector('.product .add-button').disabled", 22000);
  const slowAfter = await evaluate(page.cdp, "(() => ({ cards: document.querySelectorAll('.product').length, selected: [...document.querySelectorAll('.category-filter')].find(node => node.textContent.trim().startsWith('Lighting'))?.getAttribute('aria-pressed'), categories: [...document.querySelectorAll('.product-category')].map(node => node.textContent.trim()), names: [...document.querySelectorAll('.product h3')].map(node => node.textContent.trim()), apiUrl: document.querySelector('.product-image')?.currentSrc ?? null }))()");
  assert(slowAfter.cards > 0 && slowAfter.categories.every(category => category === 'Lighting'), 'The category filter was not preserved after live product data arrived.');
  const slowTimeline = requests.slice(slowRequestStartIndex).filter(item => item.method === 'GET' && ['/api/auth/me/', '/api/products/', '/api/products/popular/'].includes(item.path)).map(item => ({ path: item.path, method: item.method, hasAuthorization: Boolean(item.authorization), delayMs: 15000, elapsedMs: item.completedAt ? item.completedAt - item.receivedAt : null }));
  assert(slowTimeline.some(item => item.path === '/api/auth/me/' && item.hasAuthorization), 'The delayed authenticated /auth/me request was missing.');
  assert(slowTimeline.some(item => item.path === '/api/products/' && !item.hasAuthorization), 'The public products request inherited the session token.');
  assert(slowTimeline.some(item => item.path === '/api/products/popular/' && !item.hasAuthorization), 'The public popular request inherited the session token.');
  assert(slowTimeline.every(item => item.elapsedMs !== null && item.elapsedMs >= 15000), 'An API in the 15 second delay case returned early or was still pending when sampled.');
  await evaluate(page.cdp, "document.querySelector('.product .add-button')?.click()");
  await waitFor(page.cdp, "document.querySelector('.cart-link')?.getAttribute('aria-label') === 'Cart, 1 item'", 3000);
  await pause(80);
  await captureScreenshot(page, 'mobile-cart-add-80ms.png');
  await pause(220);
  await captureScreenshot(page, 'mobile-cart-add-settled.png');
  const preservedCart = await evaluate(page.cdp, "document.querySelector('.cart-link')?.getAttribute('aria-label')");
  await evaluate(page.cdp, "(() => { window.__shopflowHomeNavStart = performance.now(); document.querySelector('.topbar nav a[href=\"/\"]')?.click(); })()");
  await waitFor(page.cdp, "location.pathname === '/' && document.querySelector('.topbar nav a[href=\"/\"]')?.getAttribute('aria-current') === 'page'", 5000);
  const navHome = await evaluate(page.cdp, "(() => ({ path: location.pathname, cart: document.querySelector('.cart-link')?.getAttribute('aria-label'), homeCurrent: document.querySelector('.topbar nav a[href=\"/\"]')?.getAttribute('aria-current') }))()");
  const homeNavigationMs = await evaluate(page.cdp, "performance.now() - window.__shopflowHomeNavStart");
  assert(navHome.cart === 'Cart, 1 item', 'The cart did not persist after using the Home link.');
  await evaluate(page.cdp, "window.__shopflowAboutNavStart = performance.now(); document.querySelector('.topbar nav a[href=\"/about\"]')?.click()");
  await waitFor(page.cdp, "location.pathname === '/about'", 5000);
  const aboutNavigationMs = await evaluate(page.cdp, "performance.now() - window.__shopflowAboutNavStart");
  await evaluate(page.cdp, "document.querySelector('.topbar nav a[href=\"/\"]')?.click()");
  await waitFor(page.cdp, "location.pathname === '/'", 5000);
  const viewportWidths = [];
  for (const width of [320, 390, 565, 566, 600, 720, 721, 768, 980, 981, 1440]) {
    await page.cdp.call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: width < 600 ? 2 : 1, mobile: width < 600 });
    await pause(150);
    viewportWidths.push(await evaluate(page.cdp, "(() => { const home = document.querySelector('.topbar nav a[href=\"/\"]')?.getBoundingClientRect(); const expectedColumns = innerWidth <= 565 ? 2 : innerWidth <= 980 ? 3 : 6; const expectedSrcsets = new Set([...document.querySelectorAll('.product picture source')].slice(0, expectedColumns).map(source => source.srcset)); const activePreloads = new Set([...document.querySelectorAll('link[rel=\"preload\"][as=\"image\"]')].filter(link => (!link.media || matchMedia(link.media).matches) && expectedSrcsets.has(link.imageSrcset || link.getAttribute('imagesrcset'))).map(link => link.imageSrcset || link.getAttribute('imagesrcset'))).size; const sizes = document.querySelector('.product picture source')?.sizes ?? null; const expectedSizes = '(max-width: 565px) 41vw, (max-width: 980px) 30vw, (max-width: 1560px) 17vw, 260px'; return { viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, nav: document.querySelector('.topbar nav')?.getBoundingClientRect().width, homeVisible: Boolean(home && home.left >= 0 && home.right <= document.documentElement.clientWidth), activePreloads, expectedColumns, sizes, expectedSizes }; })()"));
  }
  assert(viewportWidths.every(item => item.document <= item.viewport && item.homeVisible && item.activePreloads === item.expectedColumns && item.sizes === item.expectedSizes), 'A tested viewport has horizontal overflow, clipped Home, or incorrect image-size/preload breakpoints: ' + JSON.stringify(viewportWidths));
  await evaluate(page.cdp, "document.querySelector('.cart-link')?.click()");
  await waitFor(page.cdp, "location.pathname === '/cart'", 5000);
  await waitFor(page.cdp, "Boolean(document.querySelector('.cart-product strong') && document.querySelector('.checkout-button'))", 5000);
  const navFromCart = await evaluate(page.cdp, "(() => { const home = document.querySelector('.topbar nav a[href=\"/\"]'); return { exists: Boolean(home), current: home?.getAttribute('aria-current') ?? null }; })()");
  assert(navFromCart.exists && navFromCart.current !== 'page', 'The Home link was missing or marked current on the cart page.');
  const selectedProductName = await evaluate(page.cdp, "document.querySelector('.cart-product strong')?.textContent");
  await evaluate(page.cdp, "(() => { window.__shopflowCartHomeStart = performance.now(); document.querySelector('.topbar nav a[href=\"/\"]')?.click(); })()");
  await waitFor(page.cdp, "location.pathname === '/' && document.querySelector('.topbar nav a[href=\"/\"]')?.getAttribute('aria-current') === 'page'", 5000);
  const cartHome = await evaluate(page.cdp, "(() => ({ cart: document.querySelector('.cart-link')?.getAttribute('aria-label'), current: document.querySelector('.topbar nav a[href=\"/\"]')?.getAttribute('aria-current') }))()");
  const homeFromCartMs = await evaluate(page.cdp, "performance.now() - window.__shopflowCartHomeStart");
  assert(cartHome.cart === 'Cart, 1 item' && cartHome.current === 'page', 'Returning Home from the cart lost its item or current-page state.');
  const cartStorageBeforeReload = await evaluate(page.cdp, "({ cart: localStorage.getItem('shopflow-cart'), names: localStorage.getItem('shopflow-cart-product-names') })");
  config.mainDelayMs = 10;
  config.popularDelayMs = 10;
  config.authDelayMs = 10;
  await page.cdp.call('Page.navigate', { url: baseUrl + '/cart' });
  await pause(6000);
  const cartAfterReload = await evaluate(page.cdp, "(() => ({ count: document.querySelector('.cart-link')?.getAttribute('aria-label'), product: document.querySelector('.cart-product strong')?.textContent ?? null, price: document.querySelector('.cart-product .muted')?.textContent ?? null, body: document.body.innerText.slice(0, 260), cart: localStorage.getItem('shopflow-cart') }))()");
  assert(cartStorageBeforeReload.cart?.includes('1') && cartAfterReload.count === 'Cart, 1 item' && cartAfterReload.product === selectedProductName, 'Cart refresh state was not retained: ' + JSON.stringify({ cartStorageBeforeReload, cartAfterReload }));
  const cartProduct = config.products.find(product => product.name === selectedProductName);
  assert(cartProduct, 'Could not map the selected cart product to live fixture data.');
  config.products = config.products.map(product => product.id === cartProduct.id ? { ...product, price: '99.99' } : product);
  config.mainDelayMs = 10;
  await waitFor(page.cdp, "document.querySelector('.checkout-button')?.tagName === 'BUTTON' && !document.querySelector('.checkout-button').disabled", 3000);
  await evaluate(page.cdp, "document.querySelector('.checkout-button')?.click()");
  await waitFor(page.cdp, "[role=status] && document.body.innerText.includes('price changed')", 3000);
  const changedPrice = await evaluate(page.cdp, "(() => ({ notice: [...document.querySelectorAll('[role=status]')].map(node => node.textContent).join(' '), total: document.querySelector('.cart-subtotal strong')?.textContent, postCount: document.querySelectorAll('.order-panel').length }))()");
  assert(config.orders.length === 0, 'An order was submitted before the changed price was reviewed.');
  config.racePriceOnce = true;
  await waitFor(page.cdp, "document.querySelector('.checkout-button') && !document.querySelector('.checkout-button').disabled", 5000);
  await evaluate(page.cdp, "document.querySelector('.checkout-button')?.click()");
  await waitFor(page.cdp, "[role=status] && document.body.innerText.includes('price changed')", 3000);
  await waitFor(page.cdp, "document.querySelector('.cart-subtotal strong')?.textContent === '$88.88'", 3000);
  const priceChangedDuringPost = await evaluate(page.cdp, "(() => ({ notice: [...document.querySelectorAll('[role=status]')].map(node => node.textContent).join(' '), total: document.querySelector('.cart-subtotal strong')?.textContent, orders: document.querySelectorAll('.order-panel').length }))()");
  assert(config.orders.length === 0 && priceChangedDuringPost.total === '$88.88', 'A price race during the order request placed an order or failed to update the cart total.');
  await waitFor(page.cdp, "document.querySelector('.checkout-button') && !document.querySelector('.checkout-button').disabled", 5000);
  const finalOrderRequestStartIndex = requests.length;
  config.returnRetryableOrderErrorOnce = true;
  await evaluate(page.cdp, "(() => { const button = document.querySelector('.checkout-button'); button?.click(); button?.click(); return true; })()");
  await waitFor(page.cdp, "document.querySelector('[role=alert]') && document.querySelector('.checkout-button') && !document.querySelector('.checkout-button').disabled", 5000);
  const firstOrderRequest = requests.slice(finalOrderRequestStartIndex).find(item => item.method === 'POST' && item.path === '/api/orders/');
  assert(config.orders.length === 1 && firstOrderRequest?.status === 503 && firstOrderRequest.idempotencyKey, 'The first accepted order response did not return a retryable error or lacked an idempotency key.');
  const rapidClickPostCount = requests.slice(finalOrderRequestStartIndex).filter(item => item.method === 'POST' && item.path === '/api/orders/').length;
  assert(rapidClickPostCount === 1, 'Two rapid checkout clicks were not collapsed to one request.');
  await evaluate(page.cdp, "document.querySelector('.checkout-button')?.click()");
  await waitFor(page.cdp, "document.body.innerText.includes('Order #456 placed.')", 4000);
  const finalOrderRequests = requests.slice(finalOrderRequestStartIndex).filter(item => item.method === 'POST' && item.path === '/api/orders/');
  const finalOrderPostCount = finalOrderRequests.length;
  assert(config.orders.length === 1 && finalOrderPostCount === 2 && finalOrderRequests[0].idempotencyKey === finalOrderRequests[1].idempotencyKey && config.orders[0].items?.[0]?.expected_unit_price === '88.88', 'A retry after a transient error following order acceptance did not replay the same idempotent order.');
  await pause(300);
  const cachedPriceBeforeReturn = await evaluate(page.cdp, "JSON.parse(localStorage.getItem('shopflow-public-products-v1') || '{\"products\":[]}').products.find(product => product.name === " + JSON.stringify(selectedProductName) + ")?.price ?? null");
  config.mainDelayMs = 15000;
  config.popularDelayMs = 15000;
  const returnStartIndex = requests.length;
  await page.cdp.call('Page.navigate', { url: baseUrl + '/shop' });
  await pause(5000);
  const warmReturn = await evaluate(page.cdp, "(() => { const card = [...document.querySelectorAll('.product')].find(node => node.querySelector('h3')?.textContent.trim() === " + JSON.stringify(selectedProductName) + "); return { cards: document.querySelectorAll('.product').length, price: card?.querySelector('.product-purchase-row strong')?.textContent, addDisabled: card?.querySelector('.add-button')?.disabled ?? null, cart: document.querySelector('.cart-link')?.getAttribute('aria-label') }; })()");
  assert(cachedPriceBeforeReturn === '88.88' && warmReturn.cards === 20 && warmReturn.price === '$88.88' && warmReturn.addDisabled, 'A warm return did not show the latest cached product while waiting for fresh API data.');
  assert(!requests.slice(returnStartIndex).some(item => item.method === 'GET' && ['/api/products/', '/api/products/popular/'].includes(item.path) && item.completedAt), 'A warm return received its delayed catalog response before the five second sample.');
  results.push({ test: '15 second API and auth delay, mobile filter retention, Home navigation, cart persistence, price review and price race, retry after order acceptance followed by a 503', interactionViewport: { name: 'mobile', width: 390, height: 844, scale: 2 }, beforeResponse: slowBefore, afterFirstResponseError: { status: firstOrderRequest.status, acceptedOrders: config.orders.length, rapidClickPostCount }, replayPostCount: finalOrderPostCount, idempotencyKeyReused: finalOrderRequests[0].idempotencyKey === finalOrderRequests[1].idempotencyKey, filterAfterResponse: slowAfter, apiTimeline: slowTimeline, interactionMs: { lightingFilter: filterInteractionMs, homeFromShop: homeNavigationMs, aboutFromHome: aboutNavigationMs, homeFromCart: homeFromCartMs }, cartPreserved: preservedCart, navHome, navFromCart, cartHome, viewportWidths, changedPrice, priceChangedDuringPost, orderQuote: config.orders[0].items[0].expected_unit_price, elapsedMs: Date.now() - slowRequestStart });
  results.push({ test: 'return visit with cached current catalog while API refresh is delayed', cachedPriceBeforeReturn, view: warmReturn, pendingApiGets: requests.slice(returnStartIndex).filter(item => item.method === 'GET').map(item => ({ path: item.path, completed: item.completedAt !== null })) });
  await closePage(page);

  resetConfig({ mainDelayMs: 100, popularDelayMs: 15000, authDelayMs: 15000 });
  const popularRequestStartIndex = requests.length;
  page = await openPage('/popular', { token: true });
  await pause(5000);
  const popularSlow = await evaluate(page.cdp, "(() => ({ cards: document.querySelectorAll('.product').length, enabled: [...document.querySelectorAll('.product .add-button')].filter(button => !button.disabled).length, firstPrice: document.querySelector('.product .product-purchase-row strong')?.textContent }))()");
  assert(popularSlow.cards === 5 && popularSlow.enabled > 0, 'A slow popular endpoint blocked the fresh main product catalog.');
  const popularTimeline = requests.slice(popularRequestStartIndex).filter(item => item.method === 'GET').map(item => ({ path: item.path, hasAuthorization: Boolean(item.authorization), completed: item.completedAt !== null }));
  assert(popularTimeline.some(item => item.path === '/api/products/' && item.completed && !item.hasAuthorization), 'The main public catalog did not complete independently of popular data.');
  assert(popularTimeline.some(item => item.path === '/api/products/popular/' && !item.completed && !item.hasAuthorization), 'The popular request did not remain independently delayed.');
  assert(popularTimeline.some(item => item.path === '/api/auth/me/' && !item.completed && item.hasAuthorization), 'The auth request did not remain independent of the product catalog.');
  results.push({ test: 'popular API delayed 15 seconds while main products and auth request independently', view: popularSlow, requestTimeline: popularTimeline });
  await closePage(page);

  resetConfig({ mainFail: true });
  page = await openPage('/shop');
  await pause(3000);
  const mainFailure = await evaluate(page.cdp, "(() => ({ cards: document.querySelectorAll('.product').length, enabled: [...document.querySelectorAll('.product .add-button')].filter(button => !button.disabled).length, alert: document.querySelector('[role=alert]')?.textContent ?? null }))()");
  assert(mainFailure.cards === 20 && mainFailure.enabled > 0 && !mainFailure.alert, 'Fresh popular data did not keep the store usable when the main API failed.');
  results.push({ test: 'main products API returns 503 while popular API succeeds', view: mainFailure });
  await closePage(page);

  resetConfig({ mainFail: true, popularFail: true });
  const retryStartIndex = requests.length;
  page = await openPage('/shop');
  await waitFor(page.cdp, "document.querySelector('[role=alert]') && [...document.querySelectorAll('button.text-button')].some(button => button.textContent.trim() === 'Try again')", 7000);
  const failedCatalog = await evaluate(page.cdp, "(() => ({ alert: Boolean(document.querySelector('[role=alert]')), retry: [...document.querySelectorAll('button.text-button')].some(button => button.textContent.trim() === 'Try again'), addDisabled: document.querySelector('.product .add-button')?.disabled ?? null }))()");
  assert(failedCatalog.alert && failedCatalog.retry && failedCatalog.addDisabled, 'Two failed catalog APIs did not expose a retry while keeping snapshot products read-only.');
  config.mainFail = false;
  config.popularFail = false;
  await evaluate(page.cdp, "(() => { window.__shopflowRetryStart = performance.now(); [...document.querySelectorAll('button.text-button')].find(button => button.textContent.trim() === 'Try again')?.click(); })()");
  await waitFor(page.cdp, "document.querySelector('.product .add-button') && !document.querySelector('.product .add-button').disabled", 5000);
  const retryElapsedMs = await evaluate(page.cdp, "performance.now() - window.__shopflowRetryStart");
  const retryRequests = requests.slice(retryStartIndex).filter(item => item.method === 'GET' && ['/api/products/', '/api/products/popular/'].includes(item.path));
  assert(retryRequests.filter(item => item.status === 503).length === 2 && retryRequests.filter(item => item.status === 200).length === 2, 'Try again did not issue a fresh successful request for both failed catalogs.');
  results.push({ test: 'both catalog APIs return 503, then Try again succeeds', failedCatalog, retryElapsedMs, retryRequests: retryRequests.map(item => ({ path: item.path, status: item.status, elapsedMs: item.completedAt - item.receivedAt })) });
  await closePage(page);

  resetConfig({ empty: true });
  page = await openPage('/shop');
  await pause(3000);
  const emptyCatalog = await evaluate(page.cdp, "(() => ({ cards: document.querySelectorAll('.product').length, loading: document.body.innerText.includes('Loading the collection'), empty: document.body.innerText.includes('No products available yet.'), alert: document.querySelector('[role=alert]')?.textContent ?? null }))()");
  assert(emptyCatalog.cards === 0 && emptyCatalog.empty && !emptyCatalog.loading && !emptyCatalog.alert, 'An empty successful API response was confused with loading or failure.');
  results.push({ test: 'both public APIs return an empty catalog', view: emptyCatalog });
  await closePage(page);

  const changed = { ...catalog.products[0], price: '77.77', stock: 0, active: true };
  const hidden = { ...catalog.products[1], active: false };
  const fresh = catalog.products.map(product => product.id === changed.id ? changed : product.id === hidden.id ? hidden : product);
  const stale = catalog.products.map(product => product.id === changed.id ? { ...product, price: '48.00', stock: 12 } : product);
  const stalePopular = catalog.popularProducts.map(product => product.id === changed.id ? { ...product, price: '48.00', stock: 12, sales_count: 999 } : product);
  resetConfig({ products: fresh, popular: catalog.popularProducts, popularDelayMs: 15000 });
  page = await openPage('/popular', { cachedProducts: stale, cachedPopular: stalePopular });
  await pause(3000);
  const staleCacheUpdate = await evaluate(page.cdp, "(() => { const card = [...document.querySelectorAll('.product')].find(node => node.querySelector('h3')?.textContent.trim() === " + JSON.stringify(changed.name) + "); return { cards: document.querySelectorAll('.product').length, updatedPrice: card?.querySelector('.product-purchase-row strong')?.textContent, soldOut: Boolean(card?.querySelector('.product-unavailable')), addDisabled: card?.querySelector('.add-button')?.disabled ?? null, hiddenInactiveShown: [...document.querySelectorAll('.product h3')].some(node => node.textContent.trim() === " + JSON.stringify(hidden.name) + "), oldPrice: card?.querySelector('.product-purchase-row strong')?.textContent === '$48.00' }; })()");
  assert(staleCacheUpdate.cards === 5 && staleCacheUpdate.updatedPrice === '$77.77' && staleCacheUpdate.soldOut && staleCacheUpdate.addDisabled && !staleCacheUpdate.hiddenInactiveShown && !staleCacheUpdate.oldPrice, 'Stale popular cache overrode current price, stock, or active status.');
  results.push({ test: 'current product feed overrides stale popular cache and protects sold out or inactive products', view: staleCacheUpdate });
  await closePage(page);

  resetConfig({ staff: true, staffProducts: catalog.products.concat([{ ...catalog.products[0], id: 9001, name: 'Staff-only inactive sample', active: false, stock: 0 }]), staffPopular: catalog.popularProducts.concat([{ ...catalog.popularProducts[0], id: 9001, name: 'Staff-only inactive sample', active: false, stock: 0 }]) });
  page = await openPage('/manage', { token: true });
  await waitFor(page.cdp, "[...document.querySelectorAll('select[name=product] option')].some(option => option.textContent.includes('Staff-only inactive sample'))", 7000);
  const staffInitial = await evaluate(page.cdp, "(() => ({ inactiveVisible: [...document.querySelectorAll('select[name=product] option')].some(option => option.textContent.includes('Staff-only inactive sample')), publicCacheHasInactive: JSON.parse(localStorage.getItem('shopflow-public-products-v1') || '{\"products\":[]}').products.some(product => product.id === 9001) }))()");
  const staffHomeNav = [];
  for (const device of [{ name: 'mobile', width: 390, height: 844, scale: 2, mobile: true }, { name: 'desktop', width: 1440, height: 900, scale: 1, mobile: false }]) {
    await page.cdp.call('Emulation.setDeviceMetricsOverride', { width: device.width, height: device.height, deviceScaleFactor: device.scale, mobile: device.mobile });
    await page.cdp.call('Page.navigate', { url: baseUrl + '/manage' });
    await waitFor(page.cdp, "[...document.querySelectorAll('select[name=product] option')].some(option => option.textContent.includes('Staff-only inactive sample'))", 7000);
    const homeVisible = await evaluate(page.cdp, "(() => { const link = document.querySelector('.topbar nav a[href=\"/\"]'); const rect = link?.getBoundingClientRect(); return Boolean(link && getComputedStyle(link).display !== 'none' && rect.left >= 0 && rect.right <= innerWidth); })()");
    assert(homeVisible, `Home was hidden or clipped on ${device.name} from Manage.`);
    await evaluate(page.cdp, "document.querySelector('.topbar nav a[href=\"/\"]')?.click()");
    await waitFor(page.cdp, "location.pathname === '/'", 5000);
    staffHomeNav.push({ device: device.name, homeVisible, homeReturned: true });
  }
  await page.cdp.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.cdp.call('Page.navigate', { url: baseUrl + '/manage' });
  await waitFor(page.cdp, "[...document.querySelectorAll('select[name=product] option')].some(option => option.textContent.includes('Staff-only inactive sample'))", 7000);
  const staffSelectId = 9001;
  await evaluate(page.cdp, "(() => { const form = document.querySelectorAll('.staff-form')[1]; const select = form.querySelector('select[name=product]'); const stock = form.querySelector('input[name=stock]'); select.value = '" + staffSelectId + "'; stock.value = '7'; form.requestSubmit(); return true; })()");
  await waitFor(page.cdp, "document.body.innerText.includes('Stock updated.')", 5000);
  const staffRequests = requests.filter(item => item.path === '/api/products/' && item.authorization === 'Token flow-test-token');
  const staffUpdated = { inactiveListed: staffInitial.inactiveVisible, leakedToPublicCache: staffInitial.publicCacheHasInactive, updatedStock: config.staffProducts.find(product => product.id === 9001)?.stock, staffAuthorizedProductGets: staffRequests.length };
  assert(staffUpdated.inactiveListed && !staffUpdated.leakedToPublicCache && staffUpdated.updatedStock === 7 && staffUpdated.staffAuthorizedProductGets >= 2, 'Staff reload or update lost access to inactive products or wrote staff data into the public cache.');
  results.push({ test: 'staff catalog shows inactive products and preserves staff scope after product update; Home returns from Manage', view: staffUpdated, homeFromManage: staffHomeNav });

  config.mainDelayMs = 15000;
  config.popularDelayMs = 15000;
  const staffRequestStartIndex = requests.length;
  await page.cdp.call('Page.navigate', { url: baseUrl + '/manage' });
  await waitForApiRequest(item => requests.indexOf(item) >= staffRequestStartIndex && item.method === 'GET' && item.path === '/api/products/' && item.authorization === 'Token flow-test-token' && item.completedAt === null, 8000);
  await evaluate(page.cdp, "document.querySelector('.topbar .header-actions a[href=\"/sign-in\"]')?.click()");
  await waitFor(page.cdp, "location.pathname === '/sign-in' && document.querySelector('button.text-button')?.textContent.trim() === 'Sign out'", 5000);
  const staffFetchInFlight = requests.slice(staffRequestStartIndex).some(item => item.method === 'GET' && item.authorization === 'Token flow-test-token' && item.path === '/api/products/');
  assert(staffFetchInFlight, 'The logout race test did not start a staff-scoped catalog request.');
  config.mainDelayMs = 100;
  config.popularDelayMs = 100;
  await evaluate(page.cdp, "[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Sign out')?.click()");
  await waitFor(page.cdp, "localStorage.getItem('shopflow-token') === null", 2000);
  await pause(15500);
  const logoutRace = await evaluate(page.cdp, "(() => ({ token: localStorage.getItem('shopflow-token'), publicCacheHasStaffItem: JSON.parse(localStorage.getItem('shopflow-public-products-v1') || '{\"products\":[]}').products.some(product => product.id === 9001) }))()");
  const postLogoutGets = requests.slice(staffRequestStartIndex).filter(item => item.method === 'GET' && item.path === '/api/products/' && item.authorization === null);
  assert(logoutRace.token === null && !logoutRace.publicCacheHasStaffItem && postLogoutGets.length > 0, 'A staff response racing logout leaked into the public catalog or cache.');
  results.push({ test: 'staff catalog request racing logout is ignored and does not enter public cache', view: logoutRace, publicGetsAfterLogout: postLogoutGets.length });
  await closePage(page);

  const report = { createdAt: new Date().toISOString(), baseUrl, apiBase: `http://127.0.0.1:${apiPort}/api`, tests: results, requestCount: requests.length,
    requests: requests.map(({ authorization, ...request }) => ({ ...request, hasAuthorization: Boolean(authorization) })) };
  await mkdir(path.dirname(reportPath), { recursive: true });
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ reportPath, tests: results }, null, 2));
}

try {
  await runTests();
} catch (error) {
  console.error(JSON.stringify({ failure: error instanceof Error ? error.message : String(error), requestCount: requests.length }));
  throw error;
} finally {
  api.close();
  chrome.kill('SIGTERM');
}

#!/usr/bin/env node
/**
 * live-check.mjs — the spacing laws and the page checks of joins.js, on every page the store shows, at four widths.
 *
 *   node scripts/live-check.mjs <site-url> <api-key> [--out <folder>] [--widths 390,768,1024,1440]
 *                               [--only <url>[,<url>…]] [--thankyou <url of a thank-you page>] [--no-strips]
 *
 * What it does, the way a shopper meets the store:
 *   - reads through the api the store's Spacing designs (its steps), the blueprint's `spacing` (T, the reading line),
 *     and the pages: every published page, home, a category, the all-products page, a product of each kind (one that
 *     sells, one with options, one sold out, one sold through partners' links), track order, account, search, a
 *     missing page (404), then cart and checkout with a product in the cart — and the thank-you page when you pass one
 *     (it needs an order);
 *   - opens each in Chrome at 390 (a phone: its user agent and touch — the store prints other HTML for phones, and
 *     rules for touch screens apply only there), 768, 1024 and 1440, at those exact widths;
 *   - runs joins.js with every collapsible closed and then open, again with each overlay a shopper opens — the cart
 *     drawer and the checkout pop-up (from a product), a quick view and a card's options panel (from a listing), the
 *     search panel and, on a phone, the menu (from home), a listing's filter (one dropdown, or the drawer on a phone)
 *     — and forces :hover and :focus on one control of each kind (a control keeps its size in every state, L4). A
 *     consent banner is declined first, as a shopper would. Adding to cart takes the first value of each required
 *     choice and reads the cart's count after; a product sold through partners' links opens the drawer from one that
 *     sells; a store whose cart is a page (its cart mode) has no drawer to open. An overlay that does not open is named
 *     NOT MEASURED in the summary, and so is a page the server answered with its error page (tried twice);
 *   - saves each result as JSON and, for each, its annotated strips (the page window by window, every ink, gap and
 *     ruler drawn, findings in red). OPEN EVERY STRIP.
 * Then: node scripts/handover.mjs <site-url> <api-key> --joins <that folder>.
 *
 * Needs Chrome (or Chromium / Edge) installed: set CHROME=<path> when it is not where browsers usually are. A page
 * behind a host's bot check cannot be opened headless: it is named, and is measured by hand (joins.js pasted into
 * the page — references/spacing.md → "The check"). Exit 0: every page was measured; 1: something was not (named).
 * Findings are not failures here: handover.mjs judges them. No dependencies (Node 22+, its own WebSocket).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBrowser } from './browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name, fallback = null) => (argv.indexOf(name) > -1 ? argv[argv.indexOf(name) + 1] : fallback);
const [siteArg, key] = argv;
if (!siteArg || !key || siteArg.startsWith('--') || key.startsWith('--')) {
  console.log('usage: node scripts/live-check.mjs <site-url> <api-key> [--out <folder>] [--widths 390,768,1024,1440] [--only <url,…>] [--thankyou <url>] [--no-strips]');
  process.exit(1);
}
if (typeof WebSocket === 'undefined') { console.log('Node 22 or newer is needed (it has WebSocket built in).'); process.exit(1); }
const SITE = siteArg.replace(/\/+$/, '');
const API = `${SITE}/wp-json/cl-api/v1`;
const today = new Date().toISOString().slice(0, 10);
const OUT = opt('--out', join(process.cwd(), `live-check-${new URL(SITE).hostname}-${today}`));
const WIDTHS = String(opt('--widths', '390,768,1024,1440')).split(',').map(Number).filter((n) => n > 0);
const ONLY = opt('--only') ? String(opt('--only')).split(',').map((u) => u.trim().replace(/\/+$/, '')).filter(Boolean) : null;
const STRIPS = !argv.includes('--no-strips');
const PHONE_BELOW = 768;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (s) => console.log(s);
const hide = (s) => String(s).split(key).join('<key>');

// ── the api ───────────────────────────────────────────────────────────────────────────────────
async function call(path) {
  await sleep(350);
  try {
    const r = await fetch(`${API}/${path.replace(/^\/+/, '')}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } });
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, body, headers: r.headers };
  } catch (e) { return { status: 0, body: null, error: hide(e.message) }; }
}
const rowsOf = (b) => (Array.isArray(b) ? b : Array.isArray(b?.data) ? b.data : null);
async function walk(path) {
  const rows = [];
  const sep = path.includes('?') ? '&' : '?';
  for (let page = 1; page <= 50; page++) {
    const r = await call(`${path}${sep}per_page=100&page=${page}`);
    if (r.status !== 200) return page === 1 ? { error: `HTTP ${r.status}` } : { rows };
    const batch = rowsOf(r.body) || [];
    rows.push(...batch);
    const total = Number(r.headers?.get?.('x-wp-totalpages'));
    if (Number.isFinite(total) && total > 0 ? page >= total : batch.length < 100) break;
  }
  return { rows };
}
const px = (css) => { const m = String(css || '').match(/(?:gap|margin[a-z-]*|padding[a-z-]*)\s*:\s*(-?\d+(?:\.\d+)?)px/); return m ? Number(m[1]) : null; };

const me = await call('me');
if (me.status !== 200) { say(`The api did not answer (${me.status || me.error}): check the site address and the key.`); process.exit(1); }
const pluginVersion = me.body?.plugin_version ?? me.body?.data?.plugin_version ?? null;
const presets = await walk('design_controls/presets?type=spacing');
const designs = (presets.rows || []).map((d) => ({ id: d.id, title: d.title, category: d.category, computer: px(d.css_default), phone: px(d.css_mobile) ?? px(d.css_default) }))
  .filter((d) => d.computer !== null);
if (!designs.length) { say('This store has no Spacing designs (design_controls/presets?type=spacing): its plugin is older than this skill. Stop and say so.'); process.exit(1); }
// The blueprint's `spacing`: the applied blueprint, else the newest draft (as handover.mjs reads it).
let spacingRec = null;
{
  const applied = await walk('store_blueprint?status=applied');
  let row = (applied.rows || [])[0];
  if (!row) row = ((await walk('store_blueprint?status=draft')).rows || []).sort((a, b) => Number(b.version) - Number(a.version))[0];
  if (row) {
    const one = await call(`store_blueprint/${row.id}`);
    spacingRec = (one.body?.blueprint ?? one.body?.data?.blueprint)?.decisions?.spacing?.value ?? null;
  }
}
const CL_SPACING = { source: "the store's Spacing designs (design_controls/presets?type=spacing)", phone_below: PHONE_BELOW, designs,
  ...(spacingRec && Number(spacingRec.T) > 1 ? { T: Number(spacingRec.T) } : {}), ...(spacingRec && Number(spacingRec.line_length) > 0 ? { line_length: Number(spacingRec.line_length) } : {}),
  ...(spacingRec && Array.isArray(spacingRec.rulers) && spacingRec.rulers.length ? { rulers: spacingRec.rulers } : {}) };

// ── the pages a shopper meets ─────────────────────────────────────────────────────────────────
const targets = [];
// `--only`: exactly those addresses (a page you just changed), typed by what the store says they are when it says.
const addTarget = (url, type) => {
  if (!url) return;
  const u = String(url).replace(/\/+$/, '') || SITE;
  // By the page's path: "/thankyou/?id=…" is the page "/thankyou" (measured: an order's thank-you page was dropped).
  if (ONLY && !ONLY.some((o) => pathKey(o) === pathKey(u))) return;
  if (targets.some((t) => t.url === u)) { targets.find((t) => t.url === u).type ||= type; return; }
  targets.push({ url: u, type });
};
const notMeasured = [];
const pathKey = (u) => String(u).split(/[?#]/)[0].replace(/\/+$/, '');
addTarget(SITE, 'home');
const storeRes = await call('stores/1');
const store = rowsOf(storeRes.body)?.[0] ?? storeRes.body?.data ?? storeRes.body;
const pages = await walk('pages');
const pageUrl = (id) => (pages.rows || []).find((p) => Number(p.id) === Number(id))?.url;
const FUNNEL = { cart_page_id: 'cart', checkout_page_id: 'checkout', order_tracking_page_id: 'track order', my_account_page_id: 'account', reviews_page_id: 'reviews' };
for (const [k, type] of Object.entries(FUNNEL)) addTarget(pageUrl(store?.[k]), type);
if (store?.search_page_id && pageUrl(store.search_page_id)) addTarget(`${pageUrl(store.search_page_id).replace(/\/+$/, '')}/?cl_search=a`, 'search');
for (const p of pages.rows || []) {
  if (p.status !== 'publish' || Number(p.id) === Number(store?.thankyou_page_id)) continue;
  // The page the store keeps its content pages under, only a list of them: made by the store, linked from nowhere.
  if (new RegExp(`^\\s*<!-- wp:page-list \\{"parentPageID":${Number(p.id)}\\} /-->\\s*$`).test(p.content ?? '')) continue;
  addTarget(p.url, 'page');
}
if (opt('--thankyou')) addTarget(opt('--thankyou'), 'thank-you'); else notMeasured.push('the thank-you page — it needs an order: pass --thankyou <its address after a test order>');
const cats = await walk('categories');
addTarget((cats.rows || []).find((c) => c.url)?.url, 'category');
// Published ones only: a draft has no address, and one first in the list left the product page unmeasured.
const products = ((await walk('products')).rows || []).filter((p) => p.url && String(p.status ?? 'publish') === 'publish');
// The word before a product's link is the store's own choice (store_settings → `links`); the page at the word alone lists
// every product. A store that does not say: as one of its products' links has it.
const links = await call('store_settings');
const productWord = encodeURI((links.body?.links ?? links.body?.data?.links)?.product_link_word || '')
  || (products[0] && new URL(products[0].url).pathname.split('/').filter(Boolean).at(-2)) || 'product';
addTarget(`${SITE}/${productWord}`, 'all products');
const soldOut = (p) => p.stock_mode && p.stock_mode !== 'off' && Number(p.stock_qty) <= 0 && p.allow_backorders !== 'yes';
const hasOptions = (p) => (Array.isArray(p.variations) ? p.variations.length : Number(p.variations) || 0) > 0;
// A product sold through partners' links has no add-to-cart: it is measured as itself, never the one that sells.
// Measured on one store: its first product linked out, so the cart drawer was never opened and the cart was empty.
const linksOut = new Set();
const aff = await call('affiliate/settings');
if (aff.status === 200 && String((rowsOf(aff.body)?.[0] ?? aff.body)?.is_active ?? '') === 'yes') {
  for (const p of products.slice(0, 40)) {
    const r = await call(`product/affiliate?product_id=${encodeURIComponent(p.id)}`);
    const row = rowsOf(r.body)?.[0] ?? r.body;
    if (String(row?.is_active ?? '') === 'yes' && (row?.links || []).some((l) => l?.usable === true)) linksOut.add(String(p.id));
  }
}
const sells = (p) => !soldOut(p) && !linksOut.has(String(p.id));
addTarget(products.find((p) => sells(p) && !hasOptions(p))?.url, 'product');
addTarget(products.find((p) => sells(p) && hasOptions(p))?.url, 'product with options');
addTarget(products.find(soldOut)?.url, 'product sold out');
addTarget(products.find((p) => linksOut.has(String(p.id)))?.url, 'product sold through links');
addTarget(`${SITE}/live-check-missing-page-${Date.now()}`, '404');
for (const u of ONLY || []) if (!targets.some((t) => pathKey(t.url) === pathKey(u))) targets.push({ url: u, type: pathKey(u).split('/').at(-2) === productWord ? 'product' : 'page' });
// The cart and the checkout as a shopper meets them: with a product in the cart (an empty cart shows no lines, no coupon,
// no summary to judge). They are measured last, after a product is added.
const LAST = ['cart', 'checkout'];
targets.sort((a, b) => Number(LAST.includes(a.type)) - Number(LAST.includes(b.type)));
// The products that can fill the cart, those with nothing to choose first.
const toCart = [...products.filter((p) => sells(p) && !hasOptions(p)), ...products.filter((p) => sells(p) && hasOptions(p))].map((p) => p.url).filter(Boolean).slice(0, 3);
// How the store's cart opens: a drawer (from the left or the right), its own page, the checkout straight away, or on the
// product page (express). Only a drawer is looked for. Measured on one store: a cart page, read as "no panel opened" 36 times.
const CART_MODE = String(store?.cart_mode ?? '');
const DRAWER = !CART_MODE || /^modal_(left|right)$/.test(CART_MODE);

// ── Chrome ────────────────────────────────────────────────────────────────────────────────────
const CANDIDATES = [process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  `${process.env.LOCALAPPDATA || ''}/Google/Chrome/Application/chrome.exe`, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'].filter(Boolean);
const chrome = CANDIDATES.find((p) => existsSync(p));
if (!chrome) { say('No Chrome found: install Google Chrome, or set CHROME to its path.'); process.exit(1); }
const { profile, close } = startBrowser('live-check', chrome, ['--headless=new', '--remote-debugging-port=0', '--no-first-run',
  '--no-default-browser-check', '--hide-scrollbars', '--window-size=1440,900', 'about:blank']);
let port = null;
for (let i = 0; i < 100 && !port; i++) {
  await sleep(150);
  try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch { /* not yet */ }
}
let pageTarget = null;
for (let i = 0; i < 50 && port && !pageTarget; i++) {
  try { pageTarget = (await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json())).find((t) => t.type === 'page'); } catch { await sleep(200); }
}
if (!pageTarget) { say(`Chrome did not start (${chrome}).`); process.exit(1); }
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
const events = [];
// The page's own last answer (not a frame's in it): whether Cloudflare sent its challenge page instead of the store. It says
// so in a header, on every kind of challenge page and in every language (Cloudflare's docs, "Detect a Challenge Page response").
let challenged = false;
ws.addEventListener('message', (m) => {
  const msg = JSON.parse(m.data);
  if (msg.method === 'Network.responseReceived' && msg.params.type === 'Document' && msg.params.frameId === pageTarget.id) {
    challenged = Object.entries(msg.params.response.headers || {}).some(([k, v]) => k.toLowerCase() === 'cf-mitigated' && /challenge/i.test(v));
  }
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.method) events.push(msg.method);
});
const send = (method, params = {}) => new Promise((res) => { const i = ++seq; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r.result?.result?.value ?? (r.result?.exceptionDetails ? { error: r.result.exceptionDetails.exception?.description || 'script error' } : null);
};
const desktopUA = String((await send('Browser.getVersion')).result?.userAgent || '').replace('HeadlessChrome', 'Chrome');
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
await send('Page.enable');
await send('Network.enable');
await send('DOM.enable');
await send('CSS.enable');
const JOINS = readFileSync(join(here, 'joins.js'), 'utf8');

const ERROR_PAGE = `(() => {
  // The browser's own page: the connection failed, nothing of the store came.
  if (location.protocol === 'chrome-error:') return 'the page did not open' + ((document.body ? document.body.innerText : '').match(/ERR_[A-Z_]+/) || ['']).map((m) => m && ', ' + m)[0];
  const nav = performance.getEntriesByType('navigation')[0]; const s = nav && nav.responseStatus;
  const m = (document.title + ' ' + (document.body ? document.body.innerText.slice(0, 400) : '')).match(/error establishing a database connection|there has been a critical error on this website|briefly unavailable for scheduled maintenance/i);
  return s >= 500 ? 'the server answered its error page, HTTP ' + s + (m ? ', "' + m[0] + '"' : '') : m ? 'the server answered its error page, "' + m[0] + '"' : null; })()`;
async function open(url, width) {
  const phone = width < PHONE_BELOW;
  // A fresh device each time: switching a tab from 1440 to a phone kept the earlier zoom (a "390" page drawn 601 wide).
  await send('Emulation.clearDeviceMetricsOverride');
  await send('Emulation.setDeviceMetricsOverride', { width, height: phone ? 844 : 900, deviceScaleFactor: 1, mobile: phone, screenWidth: width, screenHeight: phone ? 844 : 900 });
  await send('Emulation.setUserAgentOverride', { userAgent: phone ? PHONE_UA : desktopUA });
  await send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: phone ? 5 : 1 });
  // Touch emulation alone leaves (pointer: coarse) on once set: say what each width is, a finger or a mouse.
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: phone ? 'coarse' : 'fine' }, { name: 'any-pointer', value: phone ? 'coarse' : 'fine' },
    { name: 'hover', value: phone ? 'none' : 'hover' }, { name: 'any-hover', value: phone ? 'none' : 'hover' }] });
  const go = async () => { events.length = 0; await send('Page.navigate', { url }); for (let i = 0; i < 150 && !events.includes('Page.loadEventFired'); i++) await sleep(200); await sleep(2500); };
  await go();
  // The server's error page is not the page (a database that did not answer, a fatal error, maintenance), nor is the
  // browser's own when the connection failed (measured on one store: its home page judged on it): tried once more
  // after a pause, then named. Measured on one store: "Error establishing a database connection" measured as its About page.
  let error = await evaluate(ERROR_PAGE);
  if (error) { await sleep(8000); await go(); error = await evaluate(ERROR_PAGE); }
  if (error) return { phone, challenge: false, error };
  // Wait until the page has finished laying itself out: fonts in, a menu that measures itself done (the plugin marks it
  // ready), the header's parts still for 300ms. Measured on one store: the header's ruler read 205px on 4 loads of 10 —
  // its links were still being moved into "More".
  await evaluate(`(async () => { const t0 = Date.now(); try { await document.fonts.ready; } catch (e) {}
    const shot = () => Array.from(document.querySelectorAll('header *, .cl-header-container *')).slice(0, 200).map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.width); }).join(';');
    let last = shot();
    while (Date.now() - t0 < 4000) { await new Promise((r) => setTimeout(r, 300)); const now = shot(); if (now === last && !document.querySelector('.cl_flexnav:not(.cl-nav-ready)')) break; last = now; }
    return 1; })()`);
  await send('Emulation.resetPageScaleFactor');
  // Through the page and back, so lazy photos load.
  await evaluate('(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 250)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 600)); return 1; })()');
  // A slide or a message moving past the screen's edge while we scrolled can leave a phone zoomed out (a 390px phone laid
  // out 392 wide): put the zoom back, as a shopper's next tap would.
  await send('Emulation.resetPageScaleFactor');
  await sleep(300);
  // A consent banner: declined, the choice a shopper makes that keeps the least (it would cover the page's end).
  await evaluate("(() => { const b = Array.from(document.querySelectorAll('button, a')).find((x) => /^(refuser|tout refuser|reject|reject all|decline|deny|رفض)$/i.test((x.innerText || '').trim()) && x.getBoundingClientRect().width > 0); if (b) b.click(); return !!b; })()");
  await sleep(400);
  // The host's bot check, not the store's own: a store with Turnstile on its order form holds fields whose ids start the same
  // (cf-chl-widget-…). Measured on one store: its selling product pages and its checkout skipped as "the host's bot check".
  const challenge = challenged || await evaluate("/just a moment|verify you are human|checking your browser|attention required/i.test(document.title + ' ' + (document.body ? document.body.innerText.slice(0, 400) : '')) || !!document.querySelector('#challenge-form, .cf-challenge, [id^=cf-chl]:not([id^=cf-chl-widget])')");
  return { phone, challenge };
}
const slug = (t) => `${(t.type || 'page').replace(/[^a-z0-9]+/gi, '-')}-${new URL(t.url).pathname.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'root'}`.toLowerCase().slice(0, 80);

async function measure(t, width, label, overlay) {
  const prelude = `window.CL_SPACING = ${JSON.stringify({ ...CL_SPACING, draw: STRIPS })};\nwindow.CL_JOINS_PAGE = ${JSON.stringify(t.type || 'page')};\n`
    + (overlay ? `window.CL_JOINS_OPEN = ${JSON.stringify(overlay)};\n` : 'window.CL_JOINS_OPEN = undefined;\n');
  const result = await evaluate(prelude + JOINS);
  if (!result || result.error) return { error: result?.error || 'joins.js returned nothing' };
  result.runner = { tool: 'live-check.mjs', page: t.url, page_type: t.type, width, state: label || null, overlay: overlay || null, plugin_version: pluginVersion };
  const name = `${slug(t)}-${width}${label ? `-${label}` : ''}${overlay ? `-${overlay.replace(/\s+/g, '-')}` : ''}`;
  if (!overlay && !label?.includes('open')) result.findings.push(...await states());
  const strips = [];
  if (STRIPS) {
    const h = await evaluate('[innerHeight, document.documentElement.scrollHeight]');
    const [vh, total] = Array.isArray(h) ? h : [900, 900];
    const count = overlay ? 1 : Math.min(20, Math.ceil(total / vh));
    for (let i = 0; i < count; i++) {
      if (!overlay) await evaluate(`scrollTo(0, ${i * vh}); 1`);
      await sleep(250);
      const shot = await send('Page.captureScreenshot', { format: 'webp', quality: 85 });
      if (shot.result?.data) { const f = `${name}-strip-${String(i + 1).padStart(2, '0')}.webp`; writeFileSync(join(OUT, f), Buffer.from(shot.result.data, 'base64')); strips.push(f); }
    }
    await evaluate("document.querySelectorAll('[data-cl-joins-draw]').forEach((n) => n.parentNode.removeChild(n)); scrollTo(0, 0); 1");
  }
  result.runner.strips = strips;
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(result, null, 2));
  return { name, findings: result.findings.length, strips: strips.length };
}

// L4 across states: one control of each kind, :hover and :focus forced, its box measured before and after.
async function states() {
  const doc = await send('DOM.getDocument', { depth: 0 });
  const root = doc.result?.root?.nodeId;
  if (!root) return [];
  const q = await send('DOM.querySelectorAll', { nodeId: root, selector: 'a[href], button, [role="button"], summary, label[for], input:not([type="hidden"]), select' });
  const seen = new Set();
  const out = [];
  for (const nodeId of (q.result?.nodeIds || []).slice(0, 400)) {
    if (seen.size >= 30) break;
    const d = await send('DOM.describeNode', { nodeId });
    const n = d.result?.node;
    if (!n) continue;
    const attrs = {};
    for (let i = 0; i < (n.attributes || []).length; i += 2) attrs[n.attributes[i]] = n.attributes[i + 1];
    const kind = `${n.nodeName}.${String(attrs.class || '').split(/\s+/).filter((c) => c && !/\d/.test(c)).sort().join('.')}`;
    if (seen.has(kind)) continue;
    const before = await send('DOM.getBoxModel', { nodeId });
    const b = before.result?.model;
    // Under 4px it is not seen at rest: a skip link appearing on focus is how it is meant to work.
    if (!b || b.width < 4 || b.height < 4) continue;
    seen.add(kind);
    for (const st of ['hover', 'focus']) {
      await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [st] });
      const after = (await send('DOM.getBoxModel', { nodeId })).result?.model;
      await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
      if (after && (Math.abs(after.width - b.width) > 0.5 || Math.abs(after.height - b.height) > 0.5)) {
        out.push({ check: 'L4', law: 'L4', family: 'spacing', law_name: 'same job, same spacing', rule: 'states', where: kind.toLowerCase(),
          detail: `grows from ${Math.round(b.width)} × ${Math.round(b.height)} to ${Math.round(after.width)} × ${Math.round(after.height)}px when ${st === 'hover' ? 'hovered' : 'focused'} — a control keeps its size in every state: move the change into colour or an outline`,
          measured: { before: [Math.round(b.width), Math.round(b.height)], after: [Math.round(after.width), Math.round(after.height)] } });
        break;
      }
    }
  }
  return out;
}

// The overlays a shopper opens: the cart drawer (adding a product), the checkout pop-up (from the drawer), a quick view.
const OPEN_PANEL = `(() => { const W = innerWidth; return Array.from(document.querySelectorAll('body *')).some((el) => { const cs = getComputedStyle(el); if (cs.position !== 'fixed' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false; const r = el.getBoundingClientRect(); return r.width >= 200 && r.height >= 200 && r.left < W && r.right > 0 && r.top < innerHeight && r.bottom > 0 && /[\\p{L}\\p{N}]/u.test(el.innerText || ''); }); })()`;
const clickFirst = (selectors, textRe) => `(() => { const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  for (const s of ${JSON.stringify(selectors)}) { const el = Array.from(document.querySelectorAll(s)).find(vis); if (el) { el.click(); return s; } }
  ${textRe ? `const t = Array.from(document.querySelectorAll('a, button')).find((el) => vis(el) && ${textRe}.test((el.innerText || el.getAttribute('aria-label') || '').trim())); if (t) { t.click(); return 'text'; }` : ''}
  return null; })()`;
// The add-to-cart button itself, first: not the quantity "−" / "+" beside it in the same block, and not a "pay on
// delivery" button that only scrolls to the order form (measured on three stores) — and never the copy in a sticky bar.
const ADD = ['#cl-addtocart-button:not([class*="sticky"] *)', 'button.cl-addtocart-button:not([class*="sticky"] *)', '.cl-addtocart-button:not([class*="sticky"] *)',
  '#cl_addtocart_button button:not(.cl-qty-minus):not(.cl-qty-add)', 'form.cart button[type="submit"]', 'button[name="add-to-cart"]'];
// A required choice first (a size, a colour): the first value a shopper can take, unless one is chosen — the add-to-cart
// refuses without it. Measured on one store: "Choose a pouch size", nothing added, the checkout measured empty.
const CHOOSE = `(() => { const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; }; let n = 0;
  for (const g of document.querySelectorAll('.cl-vr-parent')) { if (!vis(g) || g.closest('[class*="sticky"]')) continue;
    const sel = g.querySelector('select'); if (sel) { const i = Array.from(sel.options).findIndex((o) => o.value && !o.disabled); if (i > -1 && sel.selectedIndex !== i) { sel.selectedIndex = i; sel.dispatchEvent(new Event('change', { bubbles: true })); n++; } continue; }
    const chosen = g.querySelector('.selected-value'); if (chosen && chosen.textContent.trim()) continue;
    const v = Array.from(g.querySelectorAll('[v_index]')).find((x) => vis(x) && !/sold|disabled/i.test(x.className)); if (v) { v.click(); n++; } }
  return n; })()`;
// What the cart holds, by the header's count (null: the store shows no count).
const COUNT = "(() => { const n = Array.from(document.querySelectorAll('.cl_count_products')).map((e) => parseInt(e.textContent, 10)).filter((x) => x >= 0); return n.length ? Math.max(...n) : null; })()";
// Choose, add, and say whether the cart holds something now (the click alone proves nothing).
async function addToCart() {
  await evaluate(CHOOSE);
  await sleep(400);
  const hit = await evaluate(clickFirst(ADD, null));
  await sleep(4500);
  const n = hit ? await evaluate(COUNT) : null;
  return { hit: !!hit, added: !!hit && (n === null || n > 0) };
}
// What a listing card opens: its quick view, and — for a product with options — its options panel (the card's add
// button). Home opens the search panel and, on a phone, the menu.
const LISTING = ['home', 'category', 'all products'];
const OVERLAYS = [
  { name: 'quick view', on: LISTING, click: ['.cl_product .cl-quickview-bt:not(.add-to-cart-bt-button)', '.cl-quickview-bt:not(.add-to-cart-bt-button)', '[data-quickview]', '.quick-view'] },
  { name: 'options panel', on: LISTING, click: ['.cl_product .add-to-cart-bt-button.cl-quickview-bt', '.add-to-cart-bt-button.cl-quickview-bt'] },
  { name: 'search panel', on: ['home'], click: ['.cl-search-floating-button', '.cl-header-container [class*="search"] button', '.cl-header-container a[class*="search"]', '[class*="search-toggle"]', 'button[aria-label*="earch" i]', 'button[aria-label*="echerch" i]'] },
  { name: 'menu', on: ['home'], phone: true, click: ['.cl_more_flexnav button', '[class*="burger"]', '[class*="menu-toggle"]', 'button[aria-label*="enu" i]', '[class*="mobile-menu-bt"]'] },
  { name: 'filter dropdown', on: ['category', 'all products'], wide: true, optional: true, minHeight: 40, click: ['.is_dropdowns_container .cl_toggle_header'] },
  { name: 'filter', on: ['category', 'all products'], phone: true, optional: true, click: ['.open-filtre-modal', 'button[class*="filter"][class*="open"]'] },
];
// What a click opened: the outermost box placed over the page (fixed or absolute, at least 150 × 60, on screen) that
// was not shown before the click and holds text or a field — marked [data-cl-open] so joins.js judges it alone. A menu
// that drops down under the header, or a search panel that holds only its field, is found this way.
// A filter's dropdown can be short (two choices, 55px): its overlay entry lowers the height (minHeight).
const PANEL_TEST = `const isPanel = (el) => { const cs = getComputedStyle(el); if (!/^(fixed|absolute)$/.test(cs.position) || cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.05) return false; const r = el.getBoundingClientRect(); return r.width >= 150 && r.height >= (window.__clMinH || 60) && r.left < innerWidth && r.right > 0 && r.top < innerHeight && r.bottom > 0; };`;
const BEFORE = `(() => { ${PANEL_TEST} document.querySelectorAll('[data-cl-open]').forEach((e) => e.removeAttribute('data-cl-open')); window.__clBefore = new Set(Array.from(document.querySelectorAll('body *')).filter(isPanel)); return 1; })()`;
const MARK = (name) => `(() => { ${PANEL_TEST} const before = window.__clBefore || new Set(); const fresh = Array.from(document.querySelectorAll('body *')).filter((el) => isPanel(el) && !before.has(el));
  const top = fresh.filter((el) => !fresh.some((o) => o !== el && o.contains(el)) && (/[\\p{L}\\p{N}]/u.test(el.innerText || '') || el.querySelector('input:not([type="hidden"]), select, textarea')));
  const pick = top.sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return rb.width * rb.height - ra.width * ra.height; })[0];
  if (!pick) return false; pick.setAttribute('data-cl-open', ${JSON.stringify(name)}); return true; })()`;
// An order form drawn on the product page itself (express checkout): there is no panel to open.
const ORDER_FORM_ON_PAGE = `!!Array.from(document.querySelectorAll('.form-entry-field, #cl_shipping_rates')).find((e) => e.getBoundingClientRect().height > 0)`;
// Which panel adding to cart opened: a checkout pop-up holds the order form; a cart drawer holds the lines.
const PANEL_KIND = `(() => { const W = innerWidth; const open = Array.from(document.querySelectorAll('body *')).filter((el) => { const cs = getComputedStyle(el); if (cs.position !== 'fixed' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false; const r = el.getBoundingClientRect(); return r.width >= 200 && r.height >= 200 && r.left < W && r.right > 0 && r.top < innerHeight && r.bottom > 0; });
  return open.some((p) => p.querySelector('.form-entry-field, #cl_shipping_rates, [cl-block="shipping_rates"], input[type="tel"], .cl_checkout_modal') || p.classList.contains('cl_checkout_modal')) ? 'checkout popup' : open.length ? 'cart drawer' : null; })()`;
const CHECKOUT = /^(checkout|check out|commander|passer (la|à la) commande|finaliser|الدفع|إتمام الطلب|order now)/i;

mkdirSync(OUT, { recursive: true });
const index = { tool: 'live-check.mjs', site: SITE, plugin_version: pluginVersion, measured_at: new Date().toISOString(), widths: WIDTHS,
  steps_from: CL_SPACING.source, designs, T: CL_SPACING.T ?? 1.05, pages: [], not_measured: notMeasured };
let failed = 0;
say(`live-check: ${targets.length} page(s) × ${WIDTHS.length} width(s) — ${SITE} (plugin ${pluginVersion ?? '?'}), into ${OUT}`);
let carted = false;
for (const t of targets) {
  const entry = { url: t.url, type: t.type, runs: [], overlays: {}, errors: [] };
  if (LAST.includes(t.type) && !carted && toCart.length) {
    for (const u of toCart) {
      if ((await open(u, 1440)).error) continue;
      carted = (await addToCart()).added;
      if (carted) break;
    }
    if (!carted) entry.errors.push('no product could be added to the cart first: measured with an empty cart');
  }
  for (const width of WIDTHS) {
    const o = await open(t.url, width);
    if (o.challenge) { entry.errors.push(`${width}: the host's bot check answered — measure this page by hand`); failed++; break; }
    if (o.error) { entry.errors.push(`${width}: ${o.error} — not measured: measure this page again`); failed++; continue; }
    const hasToggles = await evaluate("document.querySelectorAll('details, [is_open]').length");
    // Open: every collapsible that opens in the page's flow. A dropdown (a filter's choices dropping over the cards) is
    // an overlay a shopper opens one at a time — measured alone below; opening them all at once laid each over the next.
    const set = (open) => evaluate(`document.querySelectorAll('details').forEach((d) => { d.open = ${open}; }); document.querySelectorAll('[is_open]').forEach((d) => d.setAttribute('is_open', '${open ? 'yes' : 'no'}')); document.querySelectorAll('.is_dropdowns_container [is_open]').forEach((d) => d.setAttribute('is_open', 'no')); new Promise((r) => setTimeout(() => r(1), 400))`);
    for (const label of hasToggles ? ['closed', 'open'] : [null]) {
      if (label) await set(label === 'open');
      const m = await measure(t, width, label, null);
      if (m.error) { entry.errors.push(`${width}${label ? ` ${label}` : ''}: ${m.error}`); failed++; } else entry.runs.push(m);
    }
    // Overlays, on the pages a shopper opens them from.
    const opened = (name) => { entry.overlays[name] = (Array.isArray(entry.overlays[name]) ? entry.overlays[name] : []).concat(width); };
    const missed = (name, why) => { if (!Array.isArray(entry.overlays[name])) entry.overlays[name] = why; };
    for (const ov of OVERLAYS) {
      if (!ov.on.includes(t.type) || (ov.phone && width >= PHONE_BELOW) || (ov.wide && width < PHONE_BELOW)) continue;
      const again = await open(t.url, width);
      if (again.error) { missed(ov.name, `not measured: ${again.error}`); continue; }
      await evaluate(`window.__clMinH = ${Number(ov.minHeight) || 60}; 1`);
      await evaluate(BEFORE);
      const hit = await evaluate(clickFirst(ov.click, null));
      await sleep(3500);
      if (hit && await evaluate(MARK(ov.name))) { const m = await measure(t, width, null, ov.name); opened(ov.name); if (!m.error) entry.runs.push(m); }
      else if (hit || !ov.optional) missed(ov.name, hit ? 'clicked, nothing opened' : 'no such control on this page');
    }
    // Adding a product, on each product that sells (its options chosen first). A product with no add-to-cart (sold through
    // partners' links) opens the drawer from one that sells.
    if (/^product( with options)?$/.test(t.type)) {
      let from = t;
      const again = await open(t.url, width);
      if (again.error) { missed('cart drawer', `not measured: ${again.error}`); continue; }
      let add = await addToCart();
      const formHere = !add.hit && await evaluate(ORDER_FORM_ON_PAGE);
      const other = toCart.find((u) => pathKey(u) !== pathKey(t.url));
      if (!add.hit && !formHere && other && !(await open(other, width)).error) { from = { url: other.replace(/\/+$/, ''), type: 'product' }; add = await addToCart(); }
      if (add.added) carted = true;
      const kind = add.hit ? await evaluate(PANEL_KIND) : null;
      if (kind === 'checkout popup') {
        // Adding to cart opened the order form itself: the store has no drawer step.
        const c = await measure(from, width, null, 'checkout popup'); opened('checkout popup'); if (!c.error) entry.runs.push(c);
        missed('cart drawer', 'none: adding to cart opens the checkout pop-up');
      } else if (kind === 'cart drawer') {
        const m = await measure(from, width, null, 'cart drawer'); opened('cart drawer'); if (!m.error) entry.runs.push(m);
        const go = await evaluate(clickFirst(['.cl-cart-checkout-bt', 'a[href*="checkout"]'], CHECKOUT));
        await sleep(4500);
        if (go && await evaluate(PANEL_KIND) === 'checkout popup') { const c = await measure(from, width, null, 'checkout popup'); opened('checkout popup'); if (!c.error) entry.runs.push(c); }
        else missed('checkout popup', 'not a pop-up on this store (or not opened)');
      } else if (formHere) {
        // The order form is on the product page itself (express checkout): measured with the page, no panel to open.
        missed('cart drawer', 'none: the order form is on the product page');
      } else if (add.added && !DRAWER) {
        missed('cart drawer', `none: this store's cart is not a drawer (cart mode ${CART_MODE}) — the cart and checkout are measured with the product in them`);
      } else missed('cart drawer', add.added ? 'added to cart, no panel opened (it may open a page)' : add.hit ? 'clicked add to cart, the cart stayed empty (a choice it could not make?)' : 'no add-to-cart button found');
    }
  }
  index.pages.push(entry);
  const n = entry.runs.reduce((s, r) => s + r.findings, 0);
  say(`  ${t.type.padEnd(28)} ${t.url}  — ${entry.runs.length} run(s), ${n} finding(s)${entry.errors.length ? `; NOT MEASURED: ${entry.errors.join('; ')}` : ''}`);
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 2));
const strips = index.pages.reduce((s, p) => s + p.runs.reduce((a, r) => a + r.strips, 0), 0);
say(`\n${strips} strip(s) saved in ${OUT} — open every one. Then: node scripts/handover.mjs ${SITE} <api-key> --joins "${OUT}"`);
for (const n of notMeasured) say(`  not measured: ${n}`);
// Every overlay that did not open, said out loud: a silent skip reads as a pass.
for (const p of index.pages) for (const [name, v] of Object.entries(p.overlays)) if (!Array.isArray(v)) say(`  NOT MEASURED: ${name} on ${p.type} (${p.url}) — ${v}`);
ws.close();
await close();
process.exit(failed ? 1 : 0);

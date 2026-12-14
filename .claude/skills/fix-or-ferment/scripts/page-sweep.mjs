/* V5 — load every served page, every asset it references, and every module under app/js/.
 *
 *   NN_PORT=<port> node scripts/page-sweep.mjs
 *
 * Normally driven by page-sweep.sh, which starts and stops the server around it.
 *
 * Pages are ENUMERATED FROM DISK, never from a list written here: a typed list is how a
 * change to 22 pages gets "verified" by loading four of them.
 *
 * Exit code 0 only when all three failure counts are 0.
 *
 * WHAT THIS PROVES: a page is served, complete, and loadable, and a module evaluates.
 * WHAT IT DOES NOT: execute page JavaScript against a real DOM. It cannot show that a grid
 * renders, a click works or a canvas draws, and a throw inside an init() registered on
 * DOMContentLoaded will not surface. Say which of the two you did.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.env.NN_ROOT
  || execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
const PORT = process.env.NN_PORT;
if (!PORT) { console.error('RED: set NN_PORT (or run page-sweep.sh)'); process.exit(2); }
const BASE = `http://127.0.0.1:${PORT}`;

const appDir = join(ROOT, 'app');
const pages = ['index.html', ...readdirSync(join(appDir, 'pages'))
  .filter((f) => f.endsWith('.html') && !f.startsWith('obs_')).map((f) => `pages/${f}`)];

const fail = { page: [], asset: [], module: [] };
const rows = [];
const assets = new Map();                       // resolved URL -> first page that references it

/* ---- 1. every page, and its head contract ---------------------------------------- */
for (const rel of pages) {
  const u = `${BASE}/${rel === 'index.html' ? '' : rel}`;
  let r, body = '';
  try { r = await fetch(u); body = await r.text(); }
  catch (e) { fail.page.push(`${rel}: fetch threw ${e.message}`); continue; }

  const ct = (r.headers.get('content-type') || '').split(';')[0];
  const bad = [];
  if (r.status !== 200) bad.push(`status ${r.status}`);
  if (ct !== 'text/html') bad.push(`content-type ${ct}`);
  if (body.length < 500) bad.push(`body only ${body.length} bytes`);

  if (!/<head>[\s\S]*?<\/head>/.test(body)) bad.push('no <head>');
  else {
    const b = body.indexOf('<base ');
    const firstUrlEl = body.search(/<(link|script|img)\b/);
    if (b < 0) bad.push('no <base>');
    else if (b > firstUrlEl) bad.push('<base> after first link/script');
    const t = (body.match(/<title>([^<]*)<\/title>/) || [])[1];
    if (!t || !t.trim()) bad.push('empty <title>');
    if (!/<link rel="icon" href="favicon\.ico"/.test(body)) bad.push('no favicon link');
  }
  if (bad.length) fail.page.push(`${rel}: ${bad.join('; ')}`);
  rows.push([rel, r.status, ct, body.length, bad.length ? 'FAIL' : 'ok']);

  /* assets, resolved against THIS page's own <base> — ./ at the root, ../ in pages/ */
  const pageBase = new URL((body.match(/<base\s+href="([^"]+)"/) || [])[1] || './', u);
  for (const m of body.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    const p = m[1];
    if (/^(https?:)?\/\//.test(p) || p.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(p)) continue;
    if (p === './' || p === '../') continue;
    const r2 = new URL(p, pageBase).href;
    if (!assets.has(r2)) assets.set(r2, rel);
  }
}

/* ---- 2. every referenced asset must actually be served --------------------------- */
for (const [u, from] of assets) {
  try {
    const r = await fetch(u);
    if (r.status !== 200) fail.asset.push(`${u.replace(BASE, '')} (from ${from}): ${r.status}`);
  } catch (e) { fail.asset.push(`${u.replace(BASE, '')} (from ${from}): ${e.message}`); }
}

/* ---- 3. every module under app/js/ must at least LOAD ---------------------------- */
/* A missing named export is a load-time SyntaxError: the module never evaluates, no
   DOMContentLoaded handler is registered, and the page renders blank while the suite stays
   green. import() catches that across every page module at once. Page modules wrap their
   logic in a DOMContentLoaded closure, so importing evaluates only the top level and the
   import graph — a stub DOM is enough. */
const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} },
  appendChild() {}, setAttribute() {}, addEventListener() {}, removeEventListener() {},
  getContext: () => null, innerHTML: '', textContent: '', dataset: {}, children: [],
  querySelector: () => null, querySelectorAll: () => [], focus() {}, click() {} });
globalThis.document = { addEventListener() {}, removeEventListener() {}, readyState: 'loading',
  getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  createElement: el, createTextNode: () => ({}), body: el(), head: el(), documentElement: el() };
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.location = new URL('http://127.0.0.1/pages/topics.html?grade=5');
// navigator is a GETTER-ONLY global on Node >=20; assigning to it throws TypeError.
try { Object.defineProperty(globalThis, 'navigator',
  { value: { userAgent: 'node' }, configurable: true }); } catch { /* already defined */ }

const mods = readdirSync(join(appDir, 'js')).filter((f) => f.endsWith('.js')).sort();
let loaded = 0; const cdn = [];
for (const f of mods) {
  try { await import(pathToFileURL(resolve(appDir, 'js', f)).href); loaded++; }
  catch (e) {
    const msg = String(e && e.message);
    /* Modules that import the Firebase SDK by https:// URL cannot be loaded by Node and are an
       EXPECTED skip. Match the WORDING, not ERR_UNSUPPORTED_ESM_URL_SCHEME: Node phrases it
       "Only URLs with a scheme in: file and data are supported ... Received protocol 'https:'",
       and matching the code name reports every expected skip as a real failure. */
    if (/Received protocol 'https:'|ERR_UNSUPPORTED_ESM_URL_SCHEME|gstatic\.com/.test(msg)) {
      cdn.push(f); continue;
    }
    fail.module.push(`${f}: ${e.constructor.name}: ${msg.split('\n')[0]}`);
  }
}

/* ---- report ---------------------------------------------------------------------- */
console.log('PAGE'.padEnd(30) + 'STATUS  TYPE'.padEnd(18) + 'BYTES'.padStart(8) + '  RESULT');
for (const [rel, st, ct, len, res] of rows) {
  console.log(rel.padEnd(30) + String(st).padEnd(8) + ct.padEnd(10) + String(len).padStart(8) + '  ' + res);
}
console.log(`\npages swept    ${rows.length}   failures ${fail.page.length}`);
console.log(`assets swept   ${assets.size}   failures ${fail.asset.length}`);
console.log(`modules seen   ${mods.length}   loaded ${loaded}  cdn-skipped ${cdn.length}  failures ${fail.module.length}`);
if (cdn.length) console.log(`  cdn-skipped (import the Firebase SDK by https:// URL): ${cdn.join(' ')}`);
for (const k of ['page', 'asset', 'module']) {
  if (fail[k].length) console.log(`\n--- ${k.toUpperCase()} FAILURES ---\n${fail[k].join('\n')}`);
}
process.exitCode = (fail.page.length + fail.asset.length + fail.module.length) ? 1 : 0;

/* Search-engine discoverability (2026-12-14).

   The owner reported two things: the homepage carried none of the tags search engines and
   link previews read, and a Google search for the brand returned nothing of ours. Both were
   true. The served tree had NO description, canonical, robots directive or structured data
   on any of its 22 pages, and no robots.txt or sitemap.xml at all. A live `site:ninjanerd.ai`
   search returned exactly one URL -- the LOGIN page -- which is what a crawler settles on when
   nothing tells it what a site is or which pages matter.

   What these tests do NOT claim: that the site will rank for the bare word "ninjanerd".
   ninjanerd.org is an unrelated medical-lecture brand with ~4.4M YouTube subscribers, and no
   tag out-ranks that. What is testable is that every page is deliberately classified, that
   the sitemap and the pages agree, and that the whole thing does not quietly contradict
   itself -- which is the failure mode that put a login form in the index.

   THE CLASSIFICATION TABLE BELOW IS THE SOURCE OF TRUTH, and it is deliberately exhaustive:
   a new page under app/pages/ fails the suite until someone decides whether it belongs in
   search. Defaulting is how pages/login.html became the site's public face. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const appDir = join(repoRoot, 'app');
const read = (rel) => readFileSync(join(appDir, rel), 'utf8');

const ORIGIN = 'https://ninjanerd.ai';

/* Indexable iff the page renders something on arrival at a URL we are willing to publish.
   `canonical: null` means the page is reached as ?grade=N, so ONE static canonical would
   declare N distinct pages to be the same one -- and would name a bare URL that bounces. */
const INDEXABLE = {
  'index.html': { canonical: `${ORIGIN}/` },
  'pages/privacy.html': { canonical: `${ORIGIN}/pages/privacy.html` },
  'pages/terms.html': { canonical: `${ORIGIN}/pages/terms.html` },
  'pages/contact_us.html': { canonical: `${ORIGIN}/pages/contact_us.html` },
  'pages/topics.html': { canonical: null },
  'pages/games.html': { canonical: null },
  'pages/quest.html': { canonical: null },
  'pages/control-logic.html': { canonical: null },
  'pages/electrical-design.html': { canonical: null },
  'pages/programming.html': { canonical: null },
};

/* Sign-in forms, gated activities, and players that render nothing without their
   parameters. `follow` keeps crawling flowing through them. */
const NOINDEX = [
  'pages/account.html', 'pages/audit.html', 'pages/explore.html', 'pages/game.html',
  'pages/learn.html', 'pages/lesson.html', 'pages/login.html', 'pages/practice.html',
  'pages/quest-play.html', 'pages/signup.html', 'pages/statistics.html',
  'pages/subtopics.html',
];

const servedPages = () => [
  'index.html',
  ...readdirSync(join(appDir, 'pages'))
    .filter((f) => f.endsWith('.html') && !f.startsWith('obs_'))
    .map((f) => `pages/${f}`),
];

const head = (html) => (html.match(/<head>([\s\S]*?)<\/head>/) || ['', ''])[1];
const metaContent = (html, name) =>
  (head(html).match(new RegExp(`<meta\\s+name="${name}"\\s+content="([^"]*)"`)) || [])[1];
const canonicalOf = (html) =>
  (head(html).match(/<link\s+rel="canonical"\s+href="([^"]*)"/) || [])[1];

/* ------------------------------------------------------------------ classification ---- */

test('every served page is classified as indexable or noindex, and never both', () => {
  const classified = new Set([...Object.keys(INDEXABLE), ...NOINDEX]);
  const served = servedPages();

  const unclassified = served.filter((p) => !classified.has(p));
  assert.deepEqual(unclassified, [],
    'a served page is in neither table — decide whether it belongs in search results. '
    + 'Defaulting is how pages/login.html became the only indexed URL on the domain');

  const stale = [...classified].filter((p) => !served.includes(p));
  assert.deepEqual(stale, [], 'a classified page no longer exists');

  const both = Object.keys(INDEXABLE).filter((p) => NOINDEX.includes(p));
  assert.deepEqual(both, [], 'a page cannot be both indexable and noindex');
});

test('noindex pages carry the directive; indexable pages carry none', () => {
  for (const rel of NOINDEX) {
    assert.equal(metaContent(read(rel), 'robots'), 'noindex,follow',
      `${rel} must carry <meta name="robots" content="noindex,follow"> in its <head>`);
  }
  for (const rel of Object.keys(INDEXABLE)) {
    assert.equal(metaContent(read(rel), 'robots'), undefined,
      `${rel} is meant to be found; a robots directive here would hide it`);
  }
});

/* ------------------------------------------------------------------- descriptions ----- */

test('every indexable page has a description Google can actually print', () => {
  for (const rel of Object.keys(INDEXABLE)) {
    const desc = metaContent(read(rel), 'description');
    assert.ok(desc, `${rel} has no <meta name="description"> — Google invents a snippet instead`);
    assert.ok(desc.length >= 50, `${rel}: description is only ${desc.length} chars`);
    // Google truncates around 155-160; past that the tail is written for nobody.
    assert.ok(desc.length <= 160, `${rel}: description is ${desc.length} chars, over 160`);
    assert.ok(!/^\s|\s$/.test(desc), `${rel}: description has leading/trailing whitespace`);
  }
});

test('no two pages share a description', () => {
  /* Duplicate descriptions are a real defect, not an aesthetic one: Search Console reports
     them, and Google drops the snippet rather than printing the same sentence twice. */
  const seen = new Map();
  for (const rel of Object.keys(INDEXABLE)) {
    const desc = metaContent(read(rel), 'description');
    assert.ok(!seen.has(desc), `${rel} and ${seen.get(desc)} share a description`);
    seen.set(desc, rel);
  }
});

test('noindex pages carry no description or canonical', () => {
  // Not cosmetic: a canonical on a noindexed page asks Google to consolidate signals into a
  // URL it has been told to drop, which is a contradiction rather than a preference.
  for (const rel of NOINDEX) {
    assert.equal(metaContent(read(rel), 'description'), undefined,
      `${rel} is noindex; a description here is written for nobody`);
    assert.equal(canonicalOf(read(rel)), undefined,
      `${rel} is noindex; a canonical here contradicts the directive`);
  }
});

/* --------------------------------------------------------------------- canonicals ----- */

test('each canonical is absolute, on the live origin, and names its own page', () => {
  for (const [rel, { canonical }] of Object.entries(INDEXABLE)) {
    const found = canonicalOf(read(rel));
    if (canonical === null) {
      /* Grade-driven list pages. topics.js:29, games.js:29, control-logic.js:36,
         electrical-design.js:41 and programming.js:42 all call location.replace('index.html')
         without a valid ?grade=, so the bare URL is a redirect and cannot be anyone's
         canonical — and one static tag cannot name seven different ?grade= URLs. */
      assert.equal(found, undefined,
        `${rel} is reached as ?grade=N; a single canonical would collapse those URLs into one`);
      continue;
    }
    assert.equal(found, canonical, `${rel}: wrong canonical`);
    assert.ok(found.startsWith(`${ORIGIN}/`), `${rel}: canonical must be absolute on ${ORIGIN}`);
    // A canonical copy-pasted from another page silently de-indexes this one.
    const expectedPath = rel === 'index.html' ? '/' : `/${rel}`;
    assert.equal(new URL(found).pathname, expectedPath,
      `${rel}: canonical points at ${new URL(found).pathname}, not at this page`);
  }
});

/* ------------------------------------------------------------------------ robots.txt --- */

test('robots.txt invites crawling and points at the sitemap', () => {
  assert.ok(existsSync(join(appDir, 'robots.txt')), 'app/robots.txt should exist');
  const txt = read('robots.txt');
  assert.match(txt, /^User-agent:\s*\*$/m, 'robots.txt needs a User-agent: * group');
  assert.match(txt, new RegExp(`^Sitemap:\\s*${ORIGIN}/sitemap\\.xml$`, 'm'),
    'robots.txt must point at the sitemap by absolute URL');
});

test('robots.txt Disallows nothing that relies on a noindex tag', () => {
  /* THE TRAP THIS EXISTS FOR. A path blocked by Disallow is never fetched, so its noindex
     is never read and a URL already in the index stays there. Blocking pages/login.html
     here would have preserved the exact search result this change removes. */
  const directives = read('robots.txt')
    .split('\n')
    .filter((l) => !l.trim().startsWith('#'))
    .map((l) => l.match(/^Disallow:\s*(\S+)/))
    .filter(Boolean)
    .map((m) => m[1]);
  const blocked = directives.filter((p) => p !== '');
  assert.deepEqual(blocked, [],
    `robots.txt blocks ${blocked.join(', ')} — a blocked URL is never fetched, so its `
    + 'noindex is never read. Use noindex OR Disallow, never both on the same page');
});

/* -------------------------------------------------------------------------- sitemap --- */

const sitemapLocs = () =>
  [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

test('sitemap is well formed and every URL is on the live origin', () => {
  assert.ok(existsSync(join(appDir, 'sitemap.xml')), 'app/sitemap.xml should exist');
  const xml = read('sitemap.xml');
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/, 'needs an XML declaration');
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  // A bare & inside <loc> makes the document not-well-formed and Google rejects the file.
  assert.ok(!/&(?!amp;|lt;|gt;|quot;|apos;|#)/.test(xml), 'unescaped & in the sitemap');

  const locs = sitemapLocs();
  assert.ok(locs.length > 0, 'the sitemap lists no URLs');
  for (const loc of locs) {
    assert.ok(loc.startsWith(`${ORIGIN}/`), `${loc} is not on ${ORIGIN}`);
  }
  assert.equal(new Set(locs).size, locs.length, 'the sitemap repeats a URL');
});

test('every sitemap URL resolves to a file that exists and is indexable', () => {
  /* The self-contradiction that Search Console reports as an error: a sitemap says "please
     index this" while the page itself says "do not". */
  for (const loc of sitemapLocs()) {
    const path = new URL(loc).pathname;
    const rel = path === '/' ? 'index.html' : path.slice(1);
    assert.ok(existsSync(join(appDir, rel)), `${loc} -> app/${rel} does not exist`);
    assert.ok(!NOINDEX.includes(rel), `${loc} is in the sitemap but the page is noindex`);
    assert.ok(rel in INDEXABLE, `${loc} -> ${rel} is not classified indexable`);
  }
});

test('the sitemap lists topics once per grade, derived from flow.js', async () => {
  /* Pinned to the real bounds, like every other grade-range test in this repo. Adding a
     grade fails here until the sitemap gains its URL — the same reason test_landing and
     test_data pin the range rather than trusting a literal. */
  const { MIN_GRADE, MAX_GRADE } = await import('../app/js/flow.js');
  const locs = sitemapLocs();
  for (let g = MIN_GRADE; g <= MAX_GRADE; g++) {
    assert.ok(locs.includes(`${ORIGIN}/pages/topics.html?grade=${g}`),
      `the sitemap is missing topics.html?grade=${g}`);
  }
  const topicUrls = locs.filter((l) => l.includes('topics.html'));
  assert.equal(topicUrls.length, MAX_GRADE - MIN_GRADE + 1,
    'the sitemap has a topics URL for a grade the site does not serve');
  // A bare topics.html bounces to index.html (topics.js:29), so it must not be listed.
  assert.ok(!locs.includes(`${ORIGIN}/pages/topics.html`),
    'bare topics.html redirects to the home page; listing it asks Google to index a redirect');
});

/* ---------------------------------------------------------------------- structured ----- */

test('the homepage JSON-LD parses, and agrees with the page it sits on', () => {
  const html = read('index.html');
  const block = head(html).match(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(block, 'index.html has no JSON-LD block in its <head>');

  let data;
  assert.doesNotThrow(() => { data = JSON.parse(block[1]); },
    'the JSON-LD does not parse — Google discards an invalid block silently');

  assert.equal(data['@context'], 'https://schema.org');
  /* WebSite and nothing more. An EducationalOrganization would assert that an organisation
     of this name exists; the Terms say the operator is "the owner of the domain ninjanerd.ai
     and of the public source repository named NinjaNerd" precisely because it does not. */
  assert.equal(data['@type'], 'WebSite');
  assert.equal(data.url, canonicalOf(html), 'JSON-LD url must match the page canonical');
  assert.equal(data.description, metaContent(html, 'description'),
    'JSON-LD description must match the meta description');
  assert.equal(data.inLanguage, 'en');
  assert.ok(data.name && data.alternateName, 'JSON-LD must name the site');
  /* The spellings are not re-listed here on purpose: test_legal.test.js already walks every
     served .html and fails on any form of the name outside its five, so a sixth spelling
     introduced in this block is caught there rather than duplicated into two tables. */
});

test('no page claims an organisation or a rating that does not exist', () => {
  // Over-claiming in structured data is the schema equivalent of the Privacy Policy listing
  // data we never collect, and it is the one that gets a site penalised.
  for (const rel of servedPages()) {
    const html = read(rel);
    for (const bogus of ['EducationalOrganization', 'AggregateRating', 'Review', 'Offer']) {
      assert.ok(!html.includes(`"${bogus}"`),
        `${rel} declares schema.org ${bogus}, which asserts something the site cannot support`);
    }
  }
});

/* ------------------------------------------------------------------------ placement ---- */

test('every tag added sits inside <head>, after <base>', () => {
  /* test_base_path.test.js owns the <base>-before-<link> rule; this is the half specific to
     these tags — a canonical or JSON-LD dropped into <body> is ignored by every crawler. */
  for (const rel of servedPages()) {
    const html = read(rel);
    const h = head(html);
    const baseAt = html.indexOf('<base ');
    for (const needle of ['name="description"', 'rel="canonical"', 'name="robots"',
                          'application/ld+json']) {
      if (!html.includes(needle)) continue;
      assert.ok(h.includes(needle), `${rel}: ${needle} is outside <head>`);
      assert.ok(baseAt < html.indexOf(needle),
        `${rel}: ${needle} precedes <base>, so any relative URL in it resolves wrongly`);
    }
  }
});

test('the dev server knows how to serve the sitemap', () => {
  /* tools/serve.mjs is dev-time only and never shipped, but it is what the owner's manual
     V&V looks at. app/sitemap.xml is the first .xml under app/, and without a type-map entry
     it was served as application/octet-stream -- a browser offers that as a download rather
     than rendering it, so a perfectly good sitemap would have looked broken. */
  const serve = readFileSync(join(repoRoot, 'tools/serve.mjs'), 'utf8');
  assert.match(serve, /'\.xml':\s*'application\/xml/,
    'tools/serve.mjs must map .xml, or app/sitemap.xml is served as a binary download');
});

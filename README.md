# NinjaNerd 🥷📚

An educational practice platform for **grades 1–7** — English, Math and Science — plus browser
games and three Learn-only topics taught by animation. Students browse freely and sign in only
when they start practising.

Delivered as a **static site on GitHub Pages** at **[ninjanerd.ai](https://ninjanerd.ai)**.

## Overview

- **4,175 questions** across 3 subjects × 7 grades, covering all 145 subtopics — every one at or above the 25-question floor.
- Every bucket is also checked for **variety**, not just count: at least 75% distinct question shapes, and no single shape above a quarter of the bucket. Practice serves the whole bucket, so a set of near-identical items would read as one question repeated.
- **Learn and Practice** are two modes over the same material; every grade has both.
- Questions are authored offline and compiled to JSON at **dev time**. The browser loads the
  JSON, shuffles question and option order, and marks answers **client-side** — there is no
  runtime LLM and no server.
- **Firebase** provides the only backend: Auth (email/password) for sign-in, and Firestore for
  each student's progress, statistics and history. Access is governed by Firestore Security
  Rules; the web config is public by design and grants nothing on its own.
- **EmailJS** sends the contact form. There are no payments.
- Four canvas games ship alongside the practice content.
- Three **Learn-only** topics teach through animation rather than questions:
  **Control Logic** (grade 5 up) covers signals, logic gates and truth tables; **Electrical
  Design** (grade 7) covers the components — resistors, capacitors, inductors, diodes, LEDs,
  transistors, LDRs and thermistors — then puts them into a real circuit whose microcontroller
  the student programs by dragging command blocks; **Programming** (grade 6 up) covers
  variables, conditionals, combining tests with and/or/not, and loops in language-neutral
  pseudocode the student runs one line at a time and then builds themselves, and finishes with
  the real toolchain that turns source code into a running program. None of them records anything, so none can be failed.

## Folder structure

```
app/                  # the published site — the ONLY folder served
├── index.html        #   landing page (public)
├── pages/            #   login, topics, subtopics, learn, practice, statistics, …
├── js/               #   page logic (ES modules)
├── assets/           #   css, img, shared js
├── content/          #   compiled question JSON + manifest
├── static/           #   games/ · control-logic/ · electrical-design/ · programming/
├── robots.txt        #   crawler directives + the sitemap pointer
└── sitemap.xml       #   the 11 URLs that render content on arrival

dbmgr/                # Firestore security rules + indexes
tools/                # dev-time content build scripts
test/                 # node:test suites
.github/workflows/    # pages.yml (deploy) · rules.yml (rules tests in CI)
firebase.json         # must stay at the repo root — the CLI searches upward
```

Every page carries a `<base>` tag and writes same-origin paths **without a leading slash**, so
the same files work from a GitHub Pages sub-path and from the domain root alike.

`robots.txt` and `sitemap.xml` are the two files served for crawlers rather than for the
browser. Each page is classified as either indexable (a `description`, plus a `canonical` where
one URL is the whole page) or `noindex,follow` — sign-in forms, gated activities, and players
that render nothing without their URL parameters. `test/test_seo.test.js` holds both lists and
fails if a served page appears in neither, so adding a page forces the decision.

## Getting started

Requires **Node.js 18+** (uses the built-in test runner).

```bash
npm ci                   # install (use ci, not install — it catches peer conflicts)
npm test                 # run the test suite
npm run build:content    # recompile question JSON from the authored source
```

To preview the site locally:

```bash
npm run serve            # http://127.0.0.1:8000
npm run serve -- 8010    # or any other port
```

`tools/serve.mjs` sends `Cache-Control: no-store` and no `Last-Modified`. That matters: lesson
scripts are injected with `createElement('script')`, and a browser will serve those from cache
even on a hard reload — so a plain static server can show you code that is no longer on disk.

### Testing

`npm test` runs every suite under `test/`. No test touches the network — OpenAI and EmailJS
calls are mocked.

Two corpus audits also run as commands, and both exit non-zero on a finding:

```bash
npm run check:content      # structure/rendering audit over every compiled item
npm run check:arithmetic   # recomputes every arithmetic chain stated in an explanation
```

`check:arithmetic` is also gated by `npm test` (`test/test_arithmetic.test.js`), so a wrong sum
in an explanation fails the suite rather than waiting for someone to run the command.

Firestore rules are verified against the Firebase emulator, which runs **in CI only**
(`.github/workflows/rules.yml`). Those cases skip locally so `npm test` stays green without a
Java install:

```bash
npm run emulator      # start the auth + firestore emulators
npm run test:rules    # run the rules tests against them
```

## Dependencies

No runtime npm dependencies — the browser loads everything from a CDN, pinned by version:

| | |
|---|---|
| Firebase Web SDK 12.18.0 | Auth + Firestore |
| Bootstrap 5.3.3 | layout and components |
| Font Awesome 6.5.2 | icons |
| KaTeX 0.16.22 | maths rendering |
| EmailJS 4.4.1 | contact form |

Dev-only (`devDependencies`): `firebase`, `firebase-tools`, `@firebase/rules-unit-testing`.

## Deploying

Pushing to the `ninjanerd-static` branch triggers `.github/workflows/pages.yml`, which
publishes `app/`. It is the only branch permitted to deploy.

The site is live at **[ninjanerd.ai](https://ninjanerd.ai)**. DNS is at Porkbun — four `A`
records on the apex pointing at GitHub Pages, and `www` as a `CNAME` to `prai-git.github.io`,
which redirects to the apex. `app/CNAME` is what tells Pages the domain.

## Author

**Praveen Rai**

## License

**All rights reserved** — see [LICENSE](LICENSE). This repository is public so the site can
be served from GitHub Pages; publication is not a licence. You are welcome to read the code;
please ask before using any of it.

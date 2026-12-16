# CLAUDE.md — NinjaNerd design document

Guidance for Claude Code (claude.ai/code) working in this repository, and the **detailed
design record** for the implementation as it actually stands.

---

## 1. What this is

NinjaNerd is an educational practice platform for **grades 1–7** in **English, Math and
Science**, plus browser games, three Learn-only topics — **Control Logic**,
**Electrical Design** and **Programming** — and **Quest**, where a child writes code to move
a ninja through a dojo (§5e) — delivered as a
**static site on GitHub Pages** at **ninjanerd.ai**.

It was rebuilt from a Flask monolith. The defining constraint of that rebuild: **there is no
server.** Everything the old backend did at runtime either moved to build time, moved into the
browser, or moved to Firebase.

| Old (Flask) | Now (static) |
|---|---|
| LLM generates questions per request | Questions authored offline, compiled to JSON at dev time |
| SQLite + JSON store | Firestore, one document tree per user |
| Flask sessions (Redis/filesystem) | Firebase Auth + a `localStorage` activity stamp |
| Server-side option shuffling | `app/js/quiz.js`, in the browser |
| Gmail SMTP gateway | EmailJS (contact) + Firebase Auth mail (verification/reset) |
| PayPal gateway | **Dropped** — no payments |
| Flask-Limiter rate limits | Firestore Security Rules + the Spark plan's hard quota |
| Jinja templates | Static HTML + a shared shell injected by `layout.js` |

**Scope decisions, all deliberate:** English only (French/Hindi dropped 2026-08-29; the `en`
path segment stays so a language could be added without moving content) · no payments ·
no runtime LLM · **no collaboration/chat** (dropped 2026-09-01 — child-to-child messaging
carries the heaviest COPPA obligation and nothing depended on it; the Firestore rules for
`invites`/`chat_sessions`/`messages` were *deleted* rather than left dormant, so those
collections are default-deny).

**Live state (2026-09-02):** repo public · branch `ninjanerd-static` deploys to
**`https://ninjanerd.ai/`** (custom domain live since 2026-09-01; the Let's Encrypt
certificate covers the apex and `www`, which redirects to the apex) · Firebase project
**`ninjanerd-32030`** with Email/Password auth and Firestore (Standard edition, Production
mode, `nam7`) · **grades 1–7** · 4,175 questions across all 145 subtopics ·
`npm test` → **609 pass, 0 fail, 0 todo**. The per-subtopic question floor — **25 uniform**
since 2026-09-03 — is **met by every one of the 145 buckets** as of 2026-09-04, so its test is
no longer `todo` and a regression now fails the build.

Rules **deployed and verified** — grade 7's `d.grade <= 7` and the 21-key roll-up cap went
live on 2026-09-02. A grade addition always needs this deploy: until it lands, every answer at
the new grade is rejected `permission-denied` and the roll-up refuses the extra keys.

---

## 2. Architecture

```
                    Browser (the only runtime)
  ┌──────────────────────────────────────────────────────────┐
  │  static HTML + ES modules      ←── GitHub Pages (app/)    │
  │       │                                                   │
  │       ├── question JSON  ──── fetched, shuffled, marked    │
  │       │                       client-side                  │
  │       ├── Firebase Auth  ──── email/password, verification │
  │       ├── Firestore      ──── profile · history · stats    │
  │       └── EmailJS        ──── contact form                 │
  └──────────────────────────────────────────────────────────┘

  Dev-time only (never served, never run at runtime):
    doc/questionnaire/*.md  ──[ tools/build-content.mjs ]──▶  app/content/**.json
```

**Runtime dependencies** are all CDN-pinned; there are no runtime npm packages:
Firebase Web SDK 12.18.0 (gstatic) · Bootstrap 5.3.3 · Font Awesome 6.5.2 · KaTeX 0.16.22 ·
EmailJS 4.4.1.

Firebase modules are imported directly from `https://www.gstatic.com/firebasejs/12.18.0/…`.
**Node cannot `import()` an https:// URL**, so any logic that needs real unit tests is
extracted into an **import-free sibling module** — that is why `stats-calc.js`, `idle-core.js`,
`quiz.js` and `content-loader.js` exist separately from the files that wire them up. Modules
that import the SDK can only be checked as text.

---

## 3. Repository layout

- **`app/`** — the **published site root**, served at `https://ninjanerd.ai/` with no `/app`
  URL prefix.
  - `index.html` — the public About landing page
  - `pages/` — login, signup, topics, subtopics, explore, learn, practice, statistics,
    account, audit, contact_us, games, game, control-logic, electrical-design, programming,
    lesson, quest, quest-play, privacy, terms
  - `js/` — per-page ES modules (see §4)
  - `assets/{css,js,img}/` — site CSS, the three classic scripts, logo
  - `content/questions/en/<grade>/<subject>/<subtopic_id>.json` + `manifest.json`
  - `static/games/` — `geodash`, `mmh`, `tank_attack`, `tejas_thrust`
  - `static/control-logic/` — `common/draw.js` plus one folder per lesson (§5b)
  - `static/electrical-design/` — `common/{draw,parts}.js` plus one folder per lesson (§5c)
  - `static/programming/` — `common/draw.js` plus one folder per lesson (§5d)
  - `static/quest/draw.js` — the isometric renderer; an **ES module**, unlike the lesson
    scripts, because Quest's player resolves no class by name (§5e)
  - `favicon.ico`, `.nojekyll`
  - **`robots.txt`** and **`sitemap.xml`** — the only two files here that exist for crawlers
    rather than for the browser (§10a). Both ship in `app/`, so Pages serves them at the
    domain root, which is the ONLY place a crawler looks for either.
  - **`CNAME`** — ships here since the domain went live (2026-09-01). It was staged at the
    repo root as `CNAME.pending` for the whole migration, because Pages reads `app/CNAME` on
    deploy and redirects the `.github.io` URL to the custom domain; doing that before DNS
    resolved would have broken pre-launch verification. `test_smoke.test.js` enforces that
    exactly **one** of the two exists, so a reappearing `CNAME.pending` fails the build.
- **`dbmgr/`** — `firestore.rules` + `firestore.indexes.json`. **Never served.** `firebase.json`
  and `.firebaserc` stay at the **repo root** (the CLI searches upward, so it would never find
  them in a subfolder).
- **`tools/`** — dev-time Node scripts: `build-content.mjs`, `check-content.mjs`, and
  `lib/{parse,mcq,llm,mathnorm,subtopic-map}.mjs`. **Never served, never run at runtime.**
- **`test/`** — `node:test` suites (`*.test.js`) plus `fixtures/`. **Not served.**
- **`.github/workflows/`** — `pages.yml` (deploy) and `rules.yml` (emulator rules tests).
- **`data/`** — `privacy_policy.txt`, `terms_and_conditions.txt`: the content source for the
  static legal pages. **`test_legal.test.js` now checks the sources against the pages** — grade
  range, "no payments", and a shared `Last updated` date. Before that nothing did, and the terms
  source still described a $15.10 monthly PayPal subscription a year after payments were
  dropped. A stale source is worse than none: it is what someone reaches for when rewriting the
  page.

  **The Privacy Policy described a different app than the one that shipped (fixed 2026-09-04).**
  A correctness review against the code found six statements that were simply untrue, three of
  them **over-claiming collection** — the worst kind of error on a COPPA-facing site, because it
  tells a parent we take more from their child than we do:
  - it listed a **"username"** nobody is ever asked for, and omitted the **school name** that
    signup *does* collect (`auth.js` `signup()`; `validProfile()` in `firestore.rules` allows
    exactly `email · school_name · is_admin · created_at · updated_at`);
  - it claimed **device information** and **approximate location**. There is no analytics, no
    fingerprinting and no geolocation call anywhere under `app/js/`;
  - its cookie section described **analytics cookies**. The site sets no cookies of its own; what
    it uses is `localStorage` — Firebase Auth's session record plus `nn_last_activity` /
    `nn_idle_logout` for the idle timeout;
  - **EmailJS was not named** in either the sharing or the third-party section, though every
    contact message and the sender's account email pass through it (`contact.js`);
  - it offered a **deletion right with no route**, when there is no in-app delete control and the
    contact form is the only path.

  Terms §2 also still described only "practice questions, learning content, and educational
  games", four days after two animation-taught topics shipped.

  **Naming and licensing (owner decisions, 2026-09-04).** Five spellings of the name are in live
  use — `NinjaNerd`, `NinjaNerd.ai`, `NINJANERD`, `NINJANERD.AI` and `ninjanerd.ai` — and before
  this only ONE was a defined term, so the all-caps Limitation of Liability clause named
  something neither document defined. A **naming clause** in both documents now declares all
  five one service, together with the domain and the repository, and covers unlisted forms with
  "in any capitalisation, spacing or styling". The two-word `Ninja Nerd` was drafted in and then
  **deliberately removed** (owner): it appears nowhere on the site, and listing it would have
  put a never-used spelling on a live page — *spacing* in the catch-all already covers it. The
  operator is **"the owner of the domain ninjanerd.ai and of the public source repository named
  NinjaNerd"** rather than the bare brand: that identifies one person, and `LICENSE` names them,
  so the chain is public without the site carrying it.

  **The repository is ALL RIGHTS RESERVED (2026-09-04); it was MIT until then.** The compiled
  questions live in the repo, so MIT covered all 4,175 of them while Terms §7 said "may not
  copy" — and between two published documents the contradiction favours the copier. A
  code/content split was drafted first and **rejected by the owner**, for a reason specific to
  this repo: the Control Logic and Electrical Design lessons are **code by location and teaching
  material by purpose**, so any boundary between them needs redrawing every time a topic is
  added. Reserving everything removes the boundary instead of maintaining it. `LICENSE` now says
  publication is not a licence, and states plainly that the earlier MIT grant **cannot be
  withdrawn from copies already made** — the change binds future copies only.

  Five tests in `test_legal.test.js` hold it: every form listed in all four legal files, a walk
  of every served file that **fails on a sixth spelling** (Firebase ids and the contact mailbox
  are excluded — they are identifiers, not ways the service presents itself), the operator line,
  LICENSE-versus-Terms agreement including that no file still advertises MIT, and the nav brand
  carrying `&trade;` rather than the `&copy;` it wrongly had (a name is not a copyrightable
  work; the footer's `&copy;` covers the page content and is correct). No `®` anywhere: no
  registration exists, and claiming one would be a false statement.

  **That symbol test was first written against `layout.js` alone, and it was wrong to be.** It
  passed while `index.html` still read *"Welcome to NINJANERD.AI&copy;"* — the owner found it by
  eye, four commits later. It now walks **every served `.html`/`.js`** and rejects the name
  followed by any symbol, while still permitting the footer's `&copy; <year> NINJANERD.AI`,
  where the symbol opens a copyright notice and the name follows it as the owner. **A guard
  narrower than the mistake it guards against is worth very little** — the same lesson §12a
  records about unit-testing `normaliseMath` in isolation.
- **`doc/`** — **entirely git-ignored; nothing under it is tracked.** The plan, the `NN_*`
  prompts, `changelog.md`, `firebase-setup.md`, and `doc/questionnaire/` (the authored
  question source). These are working documents, not reference material — **anything the repo
  needs long-term must live in a tracked file instead.** The Firestore schema, for example, is
  documented in the header of `dbmgr/firestore.rules`, which is committed because it is a
  deployed artifact. **Back `doc/` up outside the repo:** it is the only place the authored
  `.md`/`.html` and the ~74 non-MCQ items (griddables, free-response) exist.

---

## 4. Page flow and module map

```
index.html (public)  ── grade ─▶  topics.html?grade=N
                                     │
              ┌──────────────────────┼──────────────────────┐
              ▼                      ▼                      ▼
 subtopics.html?grade&subject   games.html?grade   control-logic.html?grade
                              quest.html?grade     electrical-design.html?grade
                                                    programming.html?grade
              │                      │                (grade >= its own MIN_GRADE)
              ▼                      ▼                      ▼
 explore.html?grade&subject     game.html?slug      lesson.html?lesson&grade
   &subtopic                   quest-play.html
                                 ?level&grade
              │
   ┌──────────┴──────────┐   ◀── LOGIN GATE (requireLogin)
   ▼                     ▼
learn.html          practice.html
```

**Control Logic is Learn-only and copies the Games flow, two steps not four.** `explore.html`
is skipped because it exists only to ask "Learn or Practice?", and there is no Practice here.

**Quest copies the Games flow too, and has its own player.** `quest-play.html` is not
`lesson.html`: the child types into a `<textarea>`, and the lesson player is canvas-only.

**Browsing is public; the gate is at the activity — and Quest is never behind it.** `explore.js` calls `flow.requireLogin()`,
which redirects to `login.html?next=<target>` so the student returns to the activity they
chose. This is deliberate — an IXL-style "look before you sign up" flow.

| Module | Role |
|---|---|
| `flow.js` | The shared spine: `SUBJECTS`, URL `param()`, `requireLogin()`, `renderInline()`, `renderBlocks()`, `emitAttempt()` |
| `content-loader.js` | Pure, injectable-fetch JSON loading (testable without a network) |
| `quiz.js` | Pure shuffling of question order **and** option order, preserving the correct-answer mapping |
| `practice.js` / `learn.js` | The two modes over the same items |
| `data.js` | All Firestore writes (see §7) |
| `stats-calc.js` | Pure statistics computation, extracted for unit testing |
| `auth.js` | Signup, login, logout, reset, verification |
| `idle-core.js` / `idle-timeout.js` | Policy / wiring split for the idle timeout (§8) |
| `subtopics-data.js` | The taxonomy (§5) |
| `games-data.js` | Game slugs, names, icons, colours |
| `control-logic-data.js` | The five lessons + `MIN_GRADE`, and the lesson-class contract |
| `electrical-design-data.js` | The two lessons + its own `MIN_GRADE = 7` (§5c) |
| `programming-data.js` | The five lessons + its own `MIN_GRADE = 6` (§5d) |
| `quest-data.js` | The ten Quest levels + its own `MIN_GRADE = 6` (§5e) |
| `quest-lang.js` | **Pure**: Quest's tokenizer, parser and diagnostics (testable without a DOM) |
| `quest-vm.js` | **Pure**: Quest's world, stepping interpreter and goal check |
| `quest.js` / `quest-play.js` | Quest's level list and its player (its own, not `lesson.js`) |
| `control-logic.js` / `electrical-design.js` / `programming.js` | The three lesson lists (mirror `games.js`) |
| `lesson.js` | ONE generic player for all three topics, routed by `?topic=` (mirrors `game.js`) |
| `assets/js/layout.js` | Injects one nav + footer string into every page — **a classic script** |
| `assets/js/auth-state.js` | Display-only cache so the nav paints before Firebase resolves |
| `assets/js/toast.js` | Replaces Flask flash messages |

---

## 5. The subtopic taxonomy

The subtopic list students see is a **fixed curated taxonomy inherited from the legacy app's
`SUBTOPICS` table**, never derived from the authored content. It lives in
`app/js/subtopics-data.js`, **generated by AST parse rather than retyped**, so names,
descriptions, Font Awesome icons and Bootstrap colours cannot drift. Grade routing mirrors the
legacy route: **grade ≤ 5** gets the base list of 5 per subject, **grade ≥ 6** the extended
list of 10. Grade 7 therefore needed no taxonomy change at all — `subtopicsForGrade` already
routed it, which is why adding the grade was a bounds-and-rules change, not a content model one.

Authored questions are **mapped** onto it by `tools/lib/subtopic-map.mjs`. Each compiled item
keeps `sourceSubtopic` — the heading it was authored under — so a remap is a table edit, not a
content rebuild.

**Per-subtopic question floor: 25, uniform (owner, 2026-09-03).** A LOWER limit, not a target —
buckets above it are fine and better. It replaced a 50/30 grade split once the earlier numbers
were measured against the app: `practice.js` serves the ENTIRE remaining bucket with no session
cap, so bucket size *is* the quiz length and the counter reads "Question 1 of N". A 50 floor
would have promised "Question 1 of 50" to a nine-year-old in every bucket, and cost 3,983 more
questions. 25 was the corpus median and left a reachable 781, all since authored. Full reasoning, including the
uncapped-session finding, is in `test_subtopic_map.test.js`.

> **Never rename, merge or re-route a subtopic to close a gap.** Author the missing questions
> instead. Subtopics with no questions render greyed out and unclickable; **all 145 are now
> filled, every one at or above the 25 floor**, and two tests — *"no subtopic is empty at any
> grade"* and *"every subtopic meets its grade's question minimum"* — make a regression a build
> failure.

**Filling a bucket is not the same as filling it with different questions.** Because
`practice.js` serves the whole bucket, twenty-five near-identical items read as one question
asked twenty-five times. `test_question_variety.test.js` therefore enforces a second floor
alongside the count: at least **75% distinct question shapes** per bucket, and no single shape
above **25%** of it, measured with digits normalised away. See §12b for the failure that
prompted it.

Grades 1–5 math carries two owner-approved additions beyond the legacy set
(`algebraic_concepts`, `financial_literacy`) — a deliberate, recorded divergence.

---

## 5b. Control Logic — a Learn-only, animation-taught topic

A fifth tile beside English, Math, Science and Games, teaching digital electronics bottom-up in
five lessons that build on each other: **Control System → Digital Signals → Logic Gates →
Truth Tables → Digital Components**. Added 2026-09-03 (prompt 20).

**It reuses the GAMES packaging and none of the gameplay.** Same manifest shape, same classic
scripts, same data-driven player — but no start overlay, no pause, no game-over, no score, no
timer. *Nothing is recorded, so nothing can be failed.* The controls a lesson has instead are
**Reset**, **Step**, and the **inputs the child toggles**: for gates and truth tables, the
poking IS the learning.

**It writes nothing.** No Firestore, no progress, no schema or rules change — this topic sits
entirely outside `d.topic in ['math','english','science']` and the 21-key roll-up cap.
`test_control_logic.test.js` asserts that by scanning the sources (with comments stripped,
since they *document* the promise and would otherwise match it).

**The taxonomy is untouched.** These five are not legacy `SUBTOPICS` entries and are never
added to `subtopics-data.js` — the standing rule against bending that table applies here too.

**`MIN_GRADE = 5`**, one constant in `control-logic-data.js`. The content is not grade-scaled —
a logic gate is a logic gate — so there is one set of five lessons, not per-grade variants.
`topics.js` reads the constant rather than hardcoding a number, so the tile picks up any grade
added above it. `control-logic.js` refuses a hand-typed URL below the floor.

**Traps this shares with the games, and one of its own:**
- Lesson scripts are **CLASSIC, not ES modules**. `lesson.js` resolves each class off the
  global lexical binding a top-level `class X {}` creates; an `export` breaks it *silently*.
  Both `globalCtor` implementations exist for this reason — `window[name]` is always undefined.
- Every asset path omits the leading slash, or it 404s under the Pages sub-path only.
- **Canvas code fails quietly.** Pass `NaN` as a coordinate and the call succeeds while nothing
  is drawn. The test suite therefore runs each lesson against a *recording* context that
  rejects non-finite arguments and fails a lesson issuing too few draw calls to be non-blank.
- The two lessons asserting arithmetic (gate outputs, half/full adders) are checked **against
  the arithmetic**, not a copied table. A confidently-taught wrong truth table is the worst
  outcome this topic could have.

---

## 5c. Electrical Design — components, then a circuit the child programs

A sixth tile, grade 7, added 2026-09-04 (prompt 21). Two lessons: **Components** (resistor,
capacitor, inductor, diode, LED, transistor, LDR, thermistor, and the voltage divider the last
two rely on) and **Design** (one complete circuit plus a drag-and-drop program).

**It is Control Logic's sibling, not its extension.** Control Logic teaches the digital
abstraction — signals, gates, truth tables. This teaches the analogue parts underneath it and
the wiring rules that go with them, which is why it is its own tile rather than three more
lessons in that one. Same promises: **Learn-only, writes nothing**, no Firestore, no schema or
rules change, `subtopics-data.js` untouched, `MIN_GRADE` as one exported constant that
`topics.js` reads. `test_electrical_design.test.js` asserts all of that the way
`test_control_logic.test.js` does.

**The circuit has to be wireable in real life** — that was the owner's requirement, and it is
what every design decision in the Design lesson answers to:

| Part on the page | Why it is there |
|---|---|
| Each sensor in a **voltage divider** with a fixed 10 kΩ | A resistance is not a voltage. A bare thermistor on a pin is the commonest beginner error, so the divider is drawn in full, both times |
| A **220 Ω series resistor** on the LED | An LED does not limit its own current |
| An **NPN transistor** for the fan | A GPIO pin sources ~20 mA; a fan wants ten times that |
| A **flyback diode** across the motor, cathode to +5 V | A motor is an inductor (lesson 1). It is reverse biased and does nothing until the transistor switches off |

**One shared physics module, `common/parts.js`, and both lessons import it.** The NTC Beta
equation, the LDR curve, the divider and the LED current live there once. Two copies would let
one be corrected and the other left wrong, and a child would be taught two different physics in
two clicks. Both sensors are wired the same way round in both lessons — sensor on the supply
side — so "hotter" and "brighter" both mean "higher voltage" everywhere.

**The program is drag-and-drop, drawn on the lesson's own canvas.** Nine command blocks
(`read`, two `if`s, four output writes, `wait`) drop into five slots; the MCU runs them top to
bottom and loops. `DesignLesson.run()` is a pure interpreter with no canvas, and both the live
animation and the goal check go through it, so what the child sees and what the lesson says
about it cannot disagree. An `if` guards **exactly one** line, and a sensor that was never read
is *no reading*, not a reading of zero — a program that tests A0 without reading it does
nothing, which is the honest answer.

**Nothing is scored.** The status line describes what the circuit is doing and says so when the
behaviour matches the goal; there is no failure counterpart, no timer and no attempt count.

**Three things the player needed, all data-driven rather than topic-aware:**
- a **`topic` URL parameter**. Prompt 21 asked for `lesson.js` to be reused *unchanged*; it
  could not be, because the manifest and the Back link were named inside it. A registry of two
  topics was the alternative to forking a near-identical second player. A missing or unknown
  `topic` still resolves to Control Logic, so every link written before prompt 21 still works.
- **`canvasHeight`**, because a full schematic plus a block editor does not fit in the 500 px
  the Control Logic lessons use (Design asks for 690).
- an input **`type: 'range'`**. A thermistor and an LDR are analogue: the teaching is that the
  reading *slides*, and a toggle would say the opposite.

**Traps, on top of everything §5b lists:** `ED.npn()` puts its collector and emitter terminals
at `x + 28`, so the device is drawn 28 px to the LEFT of the branch it switches — line it up
any other way and the collector wire stops short of the transistor, a gap that still renders
perfectly. And two nets that touch on screen are one net to a child, so the LDR's tap is routed
round the outside of the board rather than straight across the thermistor's.

**Verified by rendering, not only by assertion.** The canvas was replayed into SVG and looked
at, which is what caught the disconnected transistor, a "switch OPEN" label beside an unbroken
wire, and three labels sitting on top of wires. `npm test` proves the code runs and the
electronics are right; only a picture proves the picture is right.

## 5d. Programming — pseudocode a child runs, then builds

A seventh tile, **grades 6 and up**, added 2026-10-30. **Five lessons** since 2026-12-14:
**Variables**, **Conditional Statements**, **Combining Tests**, **Loops**, and **How Code Is
Built**.

**Combining Tests arrived with prompt 23, and it is a NEW LESSON rather than a third shape
inside Conditional Statements — owner decision, asked and answered:** *"that way we do not muck
conditional statement lesson"*. The structural reason behind that instinct is real: Conditionals
is built on ONE reading (`get reading()` returns `temp` or `level`), and a combined test needs
two. A third shape would have had to thread a second reading through nine members of a working
lesson; a new lesson picks its own inputs, and `conditionals/lesson.js` was never opened.

It sits at **position 3**, between Conditional Statements and Loops, because the order is
content: a child must write one test before combining two, and a loop condition is very often a
combined test.

**It is NOT called "Combinatorial Logic"** (the owner's first suggestion). Control Logic (§5b)
already teaches Logic Gates and Truth Tables — that is combinational logic in the electronics
sense, and pointing two topics at the same words for different things would blur a distinction
worth keeping. The overlap itself is deliberate and good: the child meets `AND`/`OR`/`NOT` as
**gates** in Control Logic and as **operators** here, and the lesson's own copy says so.

**What it is built to show, beyond a truth table:** that a joined test **stops as soon as it
knows**. A false `AND` never asks its second question, and nor does a true `OR`. The panel
reports that second test as *"not asked"* rather than printing `false`, because that is the
fact — answering it would be a lie about what the program did. `trace()` is pure and records
`asked` per test, so the panel, the console and the build check all read one evaluation.

**The build goal is judged by BEHAVIOUR, not by spelling.** The dropped operator and the one the
goal asks for are compared over all four combinations of (hot, humid); they pass only if they
agree everywhere — `DesignLesson.meets()`'s rule (§5c) and Quest's (§5e) applied again. That is
also where B8's fairness comes from: `NOT`, `AND` and `OR` disagree on at least one corner
each, so exactly one ever satisfies a given goal, by construction rather than by a rule.

**A DELIBERATE DIVERGENCE from the sibling lessons, flagged rather than taken quietly.**
Conditionals and Loops give each shape its OWN palette, because a block dropped for one shape is
meaningless in the other. Here the palette is the same three operators for every shape, because
all three ARE meaningful — the child's job is to choose which one answers the stated goal.
Switching shape still clears the pick: a choice that was right for `AND` is wrong for `OR`, and
leaving it would show a stale tick.

**The invariant this lesson forced into existence.** A mutation that stripped `AND`/`OR`/`NOT`
from `PG.tokens` **survived** a suite asserting the lesson's behaviour eleven other ways, because
nothing connected the two files. §5e claims every Quest control keyword lives in `PG.tokens`;
that claim is now a test, written as the RELATIONSHIP — every word Quest's grammar accepts, minus
its world verbs, must colour as a keyword here — rather than as a list of three words. A
one-off assertion would have closed that hole and left the next one open.

**Frames: 144 / 288 / 432 / 96 / 64 = 1,024** (was 592). `conditionals` staying at exactly **288**
is the evidence the fifth lesson was added beside it rather than inside it, and the per-lesson
figures are asserted for that reason, not just the total.

**Third sibling, not an extension.** Control Logic teaches the digital abstraction, Electrical
Design the analogue parts under it; this teaches the **software that runs on them**. Same
promises as both: **Learn-only, writes nothing**, no Firestore, no schema or rules change,
`subtopics-data.js` untouched, `MIN_GRADE` as one exported constant that `topics.js` reads.
`test_programming.test.js` asserts all of that the way its two siblings do.

**`MIN_GRADE = 6`**, written as a FLOOR like both siblings, so it picks up any grade added
above it. Grade 7 is the top grade today, so the floor and the owner's "6th and 7th" are the
same set today. Adding the topic needed **no player change beyond one registry entry** — which
is exactly what the `?topic=` parameter was introduced for in prompt 21.

### Two owner decisions, both against the obvious

**1. The code on screen is language-neutral PSEUDOCODE** (owner, shown C / Python /
pseudocode). The cost is real and is paid deliberately: `switch`/`case` and `do`/`while` are C
keywords and pseudocode has neither, yet the owner asked for both concepts **by name**. They
are taught as **shapes** — `CHOOSE … WHEN … OTHERWISE` and `REPEAT … UNTIL` — with
`PG.realName` printing the real keyword beside each (`→ switch / case`). Dropping that pairing
would quietly drop half the ask.

**2. Every concept lesson has TWO modes: watch, then build.** The child runs a finished program
line by line watching memory change, then switches to Build and assembles the key statement
from dragged blocks. Watch is Control Logic's idiom; Build is Electrical Design's Design
lesson. Both were asked for, so `mode` is an *input* on lessons 1-3 rather than two separate
lessons each.

### What each lesson is actually built to show

| Lesson | The thing that is hard to say in words |
|---|---|
| Variables | Assignment **replaces**. The old value is struck through above the new one, and `SHOW` proves reading does not empty the box. The sliders re-run the same code with different numbers — the code never changes, the values do |
| Conditionals | Tests run **in order** and the first true one wins; branches below it are never evaluated. Tried-and-failed branches are dimmed. `ELSE` has no condition because it is not a test |
| Loops | Counting checks **before** the body, so it can run **zero** times; repeat-until checks **after**, so it always runs **at least once**. That one-pass difference is the whole lesson |
| How Code Is Built | The thing being carried **changes shape** at every arrow: `.c` → expanded `.i` → `.o` with holes → linked executable → output |

**The build lesson's fault control is the sharpest thing in the topic.** A missing `#include`
dies in the preprocessor, a typo in the compiler, and a function declared-but-never-written
gets all the way to the **linker** before anything complains. That last one is why *"it
compiled"* and *"it built"* are different sentences. Nothing is scored — the child picks which
fault to watch.

### A DELIBERATE DIVERGENCE, flagged rather than hidden

**Lesson 4 shows real C, not pseudocode.** `#include` *is* the preprocessor's input, an object
file *is* what a compiler emits, and an unresolved symbol *is* what a linker complains about.
Pseudocode has no preprocessor, no object files and no linker, so a pseudocode toolchain would
be **invented rather than taught** — the opposite of the point. The owner's own subtopic named
"programming language → pre-processor → compiler → linker → machine code", which is the C build
verbatim. The screen says *"This is C — one real language"* so the child is not left thinking
pseudocode compiles, and the test pins both halves: that the sentence is there, and that
lessons 1-3 have **not** drifted into C syntax.

### Traps, on top of everything §5b and §5c list

- **A manifest input key can collide with the lesson contract.** The Variables slider was
  keyed `start`, the lesson stored it as `this.start`, and that **shadowed the contract's
  `start()` method** — `lesson.start()` threw and the lesson never animated. The test caught
  it; the browser would have shown a still frame and no error anyone would look for. The key is
  `startScore` now, renamed in the manifest too so nobody re-creates the collision.
- **`vm` arrays are cross-realm.** `assert.deepStrictEqual` fails on an array built inside the
  vm even when the contents match, because its `Array.prototype` differs. Spread it first
  (`[...vmArray]`) — the same idiom `test_electrical_design.test.js` already uses.
- **A source-text assertion can match the comment that documents the promise.** A mutation
  deleting `&topic=programming` from the link **passed**, because the regex matched the header
  comment explaining the parameter. `stripComments` first — the same reason the writes-nothing
  scan does it.
- **Canvas text neither clips nor complains.** A one-line caption centred in a 560 px box ran
  **off the left edge of the canvas** and across the OUTPUT panel once the sentence reached 71
  characters, and two keyword badges on one row overlapped by 35 px. `PG.caption` wraps and
  `PG.realName` is compact for exactly these reasons.

**Verified by replaying the geometry, not only by assertion** — §5c's lesson applied again. The
draw calls are replayed with real coordinates across 18 lesson states and audited for
out-of-bounds drawing, overlapping labels and **overlapping panels**; `npm test` proved the code
runs and the semantics are right, and said nothing about the picture.

### Four more defects the owner found by looking, and a guard that was wrong first

The first round of layout work shipped three defects that all 21 tests passed through, because
every one of them was about what the child SEES:

- **The OUTPUT console was painted over.** It sat at `y=344 h=120`, ending at 464, while the
  panel below starts at 424 and is drawn *after* it — so 54px of the console was covered and
  `SHOW name` sat 6px from the covering edge. Relaid out to `y=318 h=98`.
- **`SHOW` printed nowhere in Conditionals.** The listing says `SHOW "fan on"` on every branch
  and there was no console on screen at all. A lesson whose code claims to output something and
  visibly does not teaches the child to distrust the listing. Only the branch that was *taken*
  prints, which restates the lesson.
- **The build faults were invisible in the source.** Choosing *Typo* showed clean source and
  then a compiler error out of nowhere; choosing *Function never written* reported `undefined
  reference to bonus_points` when nothing on screen mentioned `bonus_points`. The artefacts are
  fault-aware now: the typo is a real missing semicolon that **survives the preprocessor**
  (which moves text without reading it), and the missing function is declared, called, and
  named in the object code's hole.
- **Watch mode could never finish.** Line 4 was `needsPick`, and `pick` is null outside Build
  mode, so the program halted at line 3 for ever while the caption asked for a block from a
  palette that watch mode does not show. `effectivePick` defaults it to `score + bonus` —
  "watch it run" means watching a *finished* program.

### Round three: three more defects, and the reason the suite kept missing them

The owner then found, on Conditionals and on Loops alike: the **`BUILD IT YOURSELF` panel title
crowding the Goal line** beneath it; **CHOOSE / WHEN showing `IF … THEN fan on`** in its build
slot; and **no discernible difference between Watch and Build** at all.

All three were real, and the third was the root of the other two. Build mode had been built as a
*widget under the same program* rather than as a different program: the four-branch chain was
drawn in both modes, the slot below it was wired to nothing the listing showed, and Loops applied
a dropped block in watch mode too. **Build mode now replaces the listing with a shorter program
that has a visible hole in it** — the pattern Variables already used for its line 4 — and both
shapes of both lessons have their own palette and their own goal. Switching shape clears a pick
belonging to the other palette, and `REPEAT … UNTIL` builds the UNTIL condition rather than
telling the child to switch back.

**Why 27 tests saw none of it, stated plainly, because the pattern is the lesson:**

| What the suite asserted | What it could not see |
|---|---|
| `mode.choices === ['watch','build']` | whether the two modes *draw* differently |
| the interpreters, against the semantics | whether the control wired to them does anything |
| ≥60 draw calls, no `NaN` coordinate | a completely wrong picture satisfies both |
| one frame, in isolation | a defect that **is** a difference between two frames |
| a fresh instance per test | "drop a block, then switch mode" — the whole bug |
| text overlap on a shared baseline | a title 9px above the line it crowds |

Four guards now close those: **every declared value of every control must render a distinct
frame** (scoped by `activeInputs()`, or a control is probed where it correctly does nothing);
**watch and build must differ**, and build must announce the hole; **watch must render
identically whether or not something was built** — a stateful sequence a fresh instance cannot
express; and the overlap rule intersects **full bounding boxes in both axes**. `/fix-or-ferment`
§4 carries the general form of all seven rules.

**And the guard written for the first of those was wrong.** A "is the text's centre covered by a
later fill" rule did not catch it: the panel edge lands just below the name's centre, so only
the glyph's lower half is lost. Re-introducing the bug **passed**. What distinguishes a correct
layout is that the **panels** do not overlap, so that is what is asserted — large fills only,
with the canvas background excluded because it legitimately contains everything. *A guard
narrower than the mistake it guards against is worth very little* (§3), demonstrated for the
third time in this repo.

---

## 5e. Quest — the child writes the program

An **eighth tile**, grades 6 and up, added 2026-11-21. **Ten levels** since 2026-12-14; the
first three are **The Long Hall**,
**Five Scrolls** and **The Shifting Dojo**. A ninja stands in an isometric dojo and the child
writes a program to send it after a scroll.

**This is the APPLIED end of Programming (§5d), not a fourth sibling of it.** Control Logic
teaches the digital abstraction, Electrical Design the analogue parts under it, Programming the
software that runs on them — all three by watching and poking. Quest is where the child
*writes*. The ladder is explicit and is the thing that makes it stand out: Swift Playgrounds,
CodeCombat and Blockly Games all drop a child straight into puzzles with no concept lessons
behind them.

| Rung | Where | What the child does |
|---|---|---|
| Watch | Programming, watch mode | runs a finished program line by line |
| Build | Programming, build mode | assembles one statement from blocks |
| **Write** | **Quest** | **writes the whole program from nothing** |

**Owner decisions, each asked and answered — do not revisit:** NO Firebase change of any kind ·
NO login (ungated exactly like Games and the three animation topics) · **NO storage at all**,
not Firestore and not `localStorage`, so nothing is persisted, every level is always open and
there is no progress, tick mark or resume · nothing scored, timed or failed ·
`subtopics-data.js` untouched · strict grammar · three levels to start (seven more arrived
with prompt 23 — see "The seven that followed" below).
Because there is no storage there is **no privacy-policy change owed** — there is no new key to
disclose, which is the one obligation `localStorage` would have carried (§3).

### `MOVE` takes no argument, and that is what makes the difficulty real

The language is the pseudocode Programming already teaches — every control keyword is in
`PG.tokens` (`app/static/programming/common/draw.js:352`) — plus three world verbs (`MOVE`,
`TURN LEFT/RIGHT`, `COLLECT`) and four sensors (`IS WALL AHEAD` / `LEFT` / `RIGHT`,
`IS SCROLL HERE`).

**`IS WALL LEFT` and `IS WALL RIGHT` arrived with prompt 23 (step 1), and they exist to buy a
nesting level.** With only the forward sensor, a right-hand-rule wall follower needs four levels
of nesting (`REPEAT` → `IF` → `IF` → `IF`) because the ninja must turn to probe and turn back;
the owner capped nesting at three. The two side sensors bring it to three, which is what makes a
branching maze — junctions and dead ends — a level a child can actually write.

All three wall sensors are ONE helper at a different quarter-turn (`wallAt` in `quest-vm.js`),
not three near-copies, and the turns are the SAME arithmetic `TURN RIGHT`/`TURN LEFT` use
(`+1` / `+3`). Sharing that convention is load-bearing: if "right" meant one thing to the sensor
and another to `TURN`, the child would be taught a lie that no single-sensor test would catch,
so a test turns the ninja and asserts the wall moves from `IS WALL RIGHT` to `IS WALL AHEAD`.

**No "behind" sensor**: no level needs it, and an unused sensor is a word the child must read
past. And every diagnostic that lists the tests now DERIVES that list from `SENSORS` — a
hardcoded pair is how a newly added sensor stays invisible to the child who needs it. `IS WALL`
on its own is answered with all three completions, because naming only the first would be true
and misleading.

**`MOVE` moves exactly one tile.** If `MOVE 12` were legal, a twelve-tile corridor would need
no loop at all; Swift Playgrounds' `moveForward()` takes no argument for the same reason. Each
level then declares a **`lineLimit`, shown in the goal**, which makes a loop the only option
rather than merely the tidy one. It is a stated constraint, not a score.

**One divergence from §5d, flagged rather than chosen quietly.** The Programming topic spells
its counting loop `REPEAT WHILE <condition>` (`loops/lesson.js:274`); Quest spells it
`REPEAT n TIMES`. `TIMES` is in the taught keyword set, but the *shape* is Quest's own — because
`REPEAT WHILE i <= 12` needs a counter variable, and Quest's first level teaches a loop
**before** variables. A child arriving with the topic's spelling is redirected by a diagnostic,
not met with a parse error. The repeat-until shape is carried over verbatim, including `UNTIL`
sitting at the same indent as its `REPEAT`, and so is indentation-based blocking with no `END`.

**Indentation is RELATIVE, not absolute**, measured against the enclosing header rather than
column zero. That is what lets two promises hold at once: `  MOVE` alone is an ordinary
top-level statement (whitespace-tolerant), while `  MOVE` under `REPEAT 3 TIMES` is that loop's
body (structure-bearing). Top level is simply "deeper than -1", so one assembler handles every
depth and a shape cannot work at top level and misbehave one level in.

### The seven that followed (prompt 23, 2026-12-14)

Ten levels in total. The brief was *"challenging quests that can be solved in more than one
ways, with little bit more elaborate mazes"*, *"I do not want too much nesting of commands"*,
and *"do ensure the difficulty level is as high or more compared to current quest 3"*.

| # | Level | Introduces | Solution | Refuses |
|---|---|---|---|---|
| 4 | **The Switchback** | a corridor with corners both ways; **three valid programs** | 10 lines | a one-way turn rule |
| 5 | **Left or Right** | `IS WALL LEFT` / `IS WALL RIGHT` | 10 lines | level 3's rule — it runs out of fuel |
| 6 | **Neither Way** | **`NOT`**, junctions and dead ends | 8 lines | a forward-only probe |
| 7 | **The Right Hand Rule** | the wall-following algorithm | 8 lines | counting across a junction |
| 8 | **Scrolls in the Maze** | `IS SCROLL HERE` inside the follower | 8 lines | blind `COLLECT` — 122 actions against 60 |
| 9 | **The Shifting Maze** | four different mazes, one program | 8 lines | counting, and a follower that is not general |
| 10 | **The Unknown Dojo** | five dojos, nine lines | 8 lines | anything longer, every hardcode, and a near-miss follower |

**DEPTH IS CAPPED AT 3**, which is what the two side sensors bought: a right-hand-rule follower
needs four levels of nesting with only `IS WALL AHEAD` and three with the side ones. Every new
solution is 8–10 lines at depth 2 or 3, against level 3's 7 lines at depth 2 — at or above the
floor the owner set.

**"More than one way" is enforced, not hoped for.** The Switchback's 21-line limit is generous on
purpose and admits three genuinely different programs — sensing at 10 lines, patterned at 14,
counting at 21 — all three asserted. The capstone's limit is 9 and admits both spellings of the
follower, `NOT` at 8 lines and `IF/ELSE` at 9. Tighten either limit and a test fails rather than
the level quietly becoming a narrower lesson.

**THREE CLASSES OF DEFECT WERE FOUND BY RUNNING THE BOARDS, and every one looked correct on the
page.** They are now invariants rather than anecdotes:

| Defect | What it looked like | The invariant now |
|---|---|---|
| A corridor that **overshot its own opening** | a reasonable serpentine; the ninja sailed past the gap | breadth-first walk from the start |
| An **isolated region** — floor the ninja can see and never reach | a plausible maze; 19 tiles sealed behind a wall | *every maze is one connected space* |
| A scroll **off the wall-follower's path** | 3 of 4 collected, however many passes were written | *every scroll sits on the path a wall follower walks* |

The third is the subtlest and the reason scroll placement is **derived** from the follower rather
than chosen: a follower only traverses the wall-connected component it starts against, so a
scroll can be reachable in the breadth-first sense and still be unreachable by the program the
level is teaching. **Four of the ten boards needed a wall opened** once these ran.

**The watch-time cap moved from 15s to 35s** (owner: *"we do not care about timing etc."*). It was
set when the longest level was The Long Hall at 8.2s; a wall follower emits about 4.5 events per
tile, so Scrolls in the Maze measures 31.7s. Raised deliberately rather than quietly, and still a
real cap. The **wrong**-program half of that guard was re-pointed from seconds to **events**: a
wrong program is bounded by `ANIM_EVENTS`, and what those events cost depends on which ones they
are — 200 moves is 52s, 200 collects would be 68s — so a seconds cap there pinned a number the
budget does not control. `ANIM_EVENTS` itself stays at **200** (owner): the worst reference
solution is 180.

### Round two of the V&V: a program that looked like the follower and was not

The owner typed a nine-line program and reported that it solved five levels:

```
repeat
 if not is wall right then
  turn right
 else
  if not is wall left then
   turn left
 move
until is scroll here
collect
```

It solved **six**, including The Switchback. **The engine was right every time** — `meets()` ran
it, it reached the scroll, so it is a solution; that is the contract (§5e) and what the owner
asked for in *"solved in more than one ways"*. The bug was not that one program solves many
mazes. **A wall follower solving any maze is the entire lesson of levels 7, 9 and 10.**

**What was actually wrong: it is not a wall follower.** It never tests `IS WALL AHEAD`. Where the
real rule carries straight on with the wall still on its right, this abandons the wall and turns
left. Run against boards the game does not contain, it circles until the fuel runs out where the
real follower walks straight through. So the two levels whose whole claim is *"only a general
program survives several shapes"* were certifying a program that is not general.

**Fixed by adding one board, not by banning anything.** A corridor that opens to the LEFT after a
right-hand leg is exactly where the two rules part company: the follower solves it, the near-miss
circles. It is now the fourth maze of level 9 and the fifth dojo of level 10. Level 3's one-way
rule and a counting program both fail it too, so adding it narrowed nothing else.

**The boundary, not a ban.** The near-miss still solves levels 4, 5, 6 and 7 — they make no
generality claim, and punishing a child for finding a different working answer is the opposite of
this topic's design. It is refused only by the levels that promise generality. `NEAR_MISS_FOLLOWER`
lives in the fixtures, named, with a test asserting exactly that split.

**And a label that was not true.** Level 6 advertised *"NOT and AND inside a wall follower"* and
did not require `AND` — the owner's program solved it without one. `AND` can never be FORCED,
because nesting an `IF` inside an `IF` always says the same thing, so **the label was corrected
rather than the level reshaped**. A new test pins the general rule: a level's `teaches` line may
only name an operator its reference solution actually uses. It is matched **case-sensitively**,
because Quest's operators are upper case and English prose is not — the first version flagged
three honest levels for containing the word "and".

**Why the existing ladder test missed it.** It asserted that level 3's one-way rule and
try-and-recover both fail from levels 5 and 6 on, and both do. It never considered a third
wrong-but-plausible algorithm. That is the failure this repo keeps recording in a new costume: a
guard aimed only at the mistakes its author thought of.

**And one test defect this exposed.** `actorOpsNear` in `test_quest.test.js` filtered actor
drawing-ops by **x only**, so whenever a ninja and a scroll shared a column it attributed one
actor's ops to the other's tile — reported as the ninja "leaving its square by 216px", which is
six rows. The original three levels never shared a column; all seven new ones do. It filters on
both axes now. *A guard narrower than the mistake it guards against is worth very little* (§3),
for the sixth time in this repo.

### The diagnostics are a deliverable, not error handling

Strict grammar means the parser's messages are the *only* feedback a child gets on a typo, so
every one names the word it did not understand and says what to do instead:

> `MOVE 3 STEPS` → *"I understood `MOVE`, but not `3` or `STEPS`. `MOVE` goes one tile and
> takes nothing after it. To go three tiles, use `REPEAT 3 TIMES` with `MOVE` indented under
> it."*

Tolerant of case and whitespace; intolerant of filler words, with no synonym table ("step
forward thrice" has no end to it). Three things learned while building it, each from a test
that failed:

- **Transposition needs Damerau, not Levenshtein.** `TRUN` → `TURN` scores 2 under plain
  Levenshtein — outside any threshold tight enough to stop nonsense on four-letter words — and
  transposition is the commonest typo a child makes. Widening the threshold would have passed
  the test and started offering `HERE` for `MOVE`.
- **A condition is bounded by its closing keyword.** Scanning to end-of-line made `IF IS THEN`
  reply *"Did you mean `THEN`?"* to a child who had typed exactly that.
- **Distance 0 is not a typo.** A known keyword in the wrong place gets its own message —
  *"`TIMES` cannot start a line on its own"* — rather than the false *"I do not know the word"*.

### The first three levels, and what each one is built to refuse

| # | Level | Limit | Forces | And refuses |
|---|---|---|---|---|
| 1 | The Long Hall | 6 lines | a counting loop | 18 `MOVE` lines + a turn + a collect is 20 lines |
| 2 | Five Scrolls | 6 lines, **25 actions** | `IF` inside a loop | `COLLECT` on every tile: 32 actions |
| 3 | The Shifting Dojo | 7 lines, **3 variants** | sensing + `IF/ELSE` + `REPEAT…UNTIL` | any program that counts tiles |

**`actionLimit` exists on level 2 only, and it is what makes that level's lesson true rather
than merely preferred.** `REPEAT 16 TIMES / COLLECT / MOVE` is three lines, fits the line limit,
and collects every scroll — so without an action budget the `IF` the level exists to teach would
be optional. Counting `MOVE`/`TURN`/`COLLECT` and never the tests separates the two programs:
21 actions against 32.

**Level 3's three dojos are the point of level 3.** Different leg lengths, so a tile-counting
program fits at most one of them; the only thing that solves all three is feeling for the wall
and repeating until the scroll is underfoot. Authored and fixed, never random, so a level stays
reproducible and testable. **Every corner is a RIGHT turn** — with only `IS WALL AHEAD` to go
on, a left-hand corner cannot be told apart from the way the ninja came, and teaching a child a
rule that silently fails on some corners would be worse than teaching none.

**Success is judged by RUNNING the program against every variant**, never by matching expected
text. That is `DesignLesson.meets()`'s rule (§5c, `design/lesson.js:113`) applied again: there
is more than one right answer and a child who finds a different one is not wrong. A test asserts
`quest-vm.js` contains no command keyword at all, so a stored answer cannot creep in.

**A blocked `MOVE` and a `COLLECT` on bare floor are not errors.** The ninja does not move, or
picks nothing up, and the status says so. Punishing *"what happens if I walk into a wall?"*
would punish the experiment that teaches what `IS WALL AHEAD` is for.

**The fuel budget is mandatory.** A wrong `UNTIL` is the likeliest first bug a child writes, and
it must stop with *"The program never stopped. Is the UNTIL condition ever true?"* rather than
freeze the tab.

### The hint lightbulb has no bottom-out level

Three presses: a **question**, then **which concept and why**, then **the shape with the
specifics blanked**. There is deliberately no fourth. Research on hint systems names the
"bottom-out hint" — the one that hands over the answer — as a specific failure mode, so a test
asserts that no hint parses into a program that solves its own level. Hints are authored data in
the manifest; there is no runtime LLM (§2). The first press reflects what actually went wrong
when the machine knows (too long, too many actions, never stopped).

### Architecture, and the one trap Quest is exempt from

`quest-lang.js` (tokenizer, parser, diagnostics) and `quest-vm.js` (world, stepping
interpreter, goal check) are **import-free siblings** so Node can unit-test them for real — the
`stats-calc.js` / `idle-core.js` / `quiz.js` precedent in §2. All the hard logic lives there;
`quest-play.js` only wires them to the DOM. **Reference solutions live in `test/fixtures/`,
never under `app/`** — everything under `app/` is served and a child can open devtools.

**`app/static/quest/draw.js` is an ES MODULE, unlike every lesson script.** Those must be
classic scripts because `lesson.js` resolves a class off its global lexical binding and an
`export` breaks that silently (§5b). Quest has its own player with no dynamic class resolution,
so it imports properly. **Do not copy `globalCtor` into it.**

**The canvas draws no text except a three-word banner.** Every label, goal, status line and
diagnostic is DOM. That removes §5d's entire class of canvas-text defects — a caption running
off the left edge, two badges overlapping by 35px — rather than testing for them.

### Traps, and two guards that were wrong first

- **Isometric sizing must reserve space the character occupies above its tile.** The ninja is
  drawn ~0.8 tiles above its tile centre, more mid-hop. The first `projW` formula also
  over-estimated board width by one tile.
- **`fit()`'s `HEADROOM` is a composition choice, not a clipping guard, and was documented as
  one until a mutation proved otherwise.** On a 660×420 canvas the tile size is width-capped for
  every board shape, so removing `HEADROOM` entirely still leaves the worst of 552 swept shapes
  7px inside the canvas. What actually guards against a clipped ninja is the **board-size
  sweep**, which generates boards rather than using the three authored ones — every authored
  board has vertical slack that hid the defect. *A guard narrower than the mistake it guards
  against is worth very little* (§3), for the fourth time in this repo.
- **"On the canvas" is not "interpolated".** A renderer rounding the ninja's position to the
  nearest tile — teleporting, the exact thing the owner asked not to see — passed the whole
  geometry battery, because every frame was still on the board. The easing test now asserts each
  mid-step sample is strictly between its neighbours and distinct from both endpoints. This is
  the harness's B1 in Quest's terms: an interpolation that does not interpolate is a bug.
- **A test asserting a promise can be defeated by the comment documenting it, in both
  directions.** §5d records a mutation passing because the regex matched a header comment; here
  the inverse happened — `quest-data.js` names `subtopics-data.js` in the comment recording that
  it never touches it, so the raw-text scan failed on the documentation of the thing it
  verified. `stripComments` first, always.
- **`quest` is a substring of `questions`.** A `/quest/i` scan of `subtopics-data.js` fails on a
  file full of the word. Match on level slugs and module names.
- **The collect burst legitimately paints a scroll in the scroll colour**, so a frame taken at
  the moment of collection has one on screen by design. Counting those as "still on the board"
  measures the wrong thing.

### The owner's first V&V, and what four invariant batteries could not see

The first build shipped an **isometric** dojo and the owner rejected it on sight, in three
sentences that were all accurate and none of which any of the 119 tests could express:

| Reported | Cause, in the code | Fix |
|---|---|---|
| *"a black cuboid"* | every `#` was drawn. Grids are authored as data for the VM, where `IS WALL AHEAD` only needs "is this tile solid" — so The Long Hall drew all **72** of its wall tiles, **79%** of the board, in one flat fill with no separating stroke | walls **culled to the edge of the floor**: 72 → 17, the Shifting Dojo 46 → 26. The grid data is untouched, so the VM answers exactly as before |
| *"a chequered walkway"* | the floor was literally `(x + y) % 2` between two greys | **tatami**: one mat colour, heri binding, and the **grain direction** alternating. A chequerboard alternates fill; a floor alternates weave |
| *"the view should be top and front, not from sideways"* | a 2:1 isometric camera sits over a **corner**, so every corridor ran diagonally and every block showed its left and right faces — there was no front | **three-quarter top-down**, which is defined as the view where both the top and the front of an object are seen at once. East is right, south is down |
| *"works in all three dojos — what three? I am not understanding"* | the goal named three dojos and the page drew **one**. The other two were declared, judged by `meets()`, and invisible | a **dojo strip**: all three drawn by the same renderer, any one can be put on the stage, and each takes a pass/fail mark after a run |

**The research was done for the language and not for the look, and that is the whole story of
round one.** Swift Playgrounds' argument-less `moveForward()`, CodeCombat's missing concept
ladder and the bottom-out-hint literature all shaped §5e above. Prompt 22 §2 got one paragraph
— "isometric, eased, no sprite assets" — which was executed literally and thinly. The second
round is grounded instead: three-quarter view is a named projection with a definition that
matches the owner's words; tatami is a 2:1 mat of igusa rush bound with **heri** in dark green,
laid so at most three corners meet; shoji is a translucent panel on a **wooden lattice**. None
of that was invented, which is why it reads as a dojo rather than as "nicer blocks".

**One piece of the new geometry is load-bearing rather than decorative.** A wall rises UP the
screen, so a wall standing between the camera and the floor covers the tiles the child is
watching. Walls north of the corridor are full-height shoji; walls **south** of it are drawn as
a low timber rail. `WALL_LOW` is therefore a correctness constraint, and `D3b` asserts it
geometrically for every wall of every board rather than trusting the constant.

**Two things were tried and rejected on the picture, not in argument.** A complete perimeter
ring (instead of culling the ring by the same rule as the interior) framed The Long Hall's thin
L-shaped floor with a closed rectangle around a large dark middle — it read as a picture frame
around a hole. And `WALL_TALL` at 1.05 made a back wall, with its own top rail, stand about
twice the height of the one-tile corridor in front of it. Both were found by rendering the
frame and looking at it; both are now numbers with a recorded reason.

**The four guards that close it** are `D1`–`D4` in `test_quest.test.js`, each mutated back to
the owner's exact reported behaviour and each confirmed to fail on it: stop culling → D1;
restore the two-grey chequerboard → D2; restore the isometric `project()` → D3 **and** D3b;
make `judgeAll` repeat dojo 1's result three times → D4. `D1` checks culling in **both**
directions, because culling too much springs a hole in the dojo and that is the uglier failure.

### Round two of the V&V: two more, and both had a measurable cause

| Reported | Cause | Fix |
|---|---|---|
| *"for five scrolls the character and scroll are relatively smaller in size compared to other two"* | the actors were sized from the **tile**, and tile size is set by the widest board that must fit. 17 wide → 33px tiles → a **10.3px** ninja; 8 wide → 59px tiles → **18.4px**. The same character at two sizes, decided by a board's aspect ratio | `view.unit`, an actor scale **decoupled from the tile**, floored from the canvas and capped. 13.7 / 13.7 / 16.2px across the three levels |
| *"I am not liking the purple and black background"* | the stage was a violet-to-near-black slab with a purple room light — inside a white card, on a violet page | a **raked stone garden** (karesansui): light, cool grey-green, with rake lines. Cool against the warm straw floor, so it still throws the tatami forward, which is what the dark slab had been bought for |

**The actor floor is derived from the canvas, not absolute.** An absolute floor would put a
ninja bigger than the dojo on a 264×168 variant thumbnail; `D5` asserts the thumbnail scales
down as well as asserting the levels agree.

**One fix made an existing guard useless and it had to be re-aimed.** The headroom assertion
measured the ninja as `0.52 * view.tw`, which stopped being the ninja's size the moment the
actors were decoupled from the tile — it still passed, while measuring nothing. *A guard
narrower than the mistake it guards against is worth very little* (§3); a guard pointed at the
wrong quantity is worth less. It reads `view.unit` now.

**And a third thing was tried and removed on the picture:** a drop shadow under the whole board.
The dojo does not fill its bounding box — the walls are culled to the floor's edge — so the
rectangle showed through the gaps as a grey slab with the dojo sitting crookedly on it.

### Round three: a program that never stops, and a stage that never grew

**The defect the owner hit is the one §5e says must not happen.** They wrote, reasonably:

```
Repeat
  if is wall ahead then
    turn right
until is scroll here
collect
```

Nothing MOVEs, so `IS SCROLL HERE` is never true. **The VM was right** — one loop event, 1000
tests, `halted === 'fuel'`, `meets` returning `OUTCOME.FUEL`. The *player* then animated all
1001 of them at the per-event durations: **2 minutes 20 seconds** of a motionless ninja under
the word "Running...". §5e promises this case "must stop with *The program never stopped…*
rather than freeze the tab"; the VM kept that promise in microseconds and the player broke it
in minutes.

**How 127 tests missed it, and the shape of the miss is the lesson:**

| What was asserted | What nothing asserted |
|---|---|
| the fuel path — two authored wrong-program fixtures halt on fuel | how **long** those 1001 events take to watch |
| every step's effect, through the VM, where 1001 steps is microseconds | that a step has a **duration** at all |
| that `meets` reports `FUEL` | that the **child** is told so before the tab looks dead |

The duration table lived in `quest-play.js` — a page module Node cannot load (§2) — so the one
number that turns 1001 steps into 140 seconds sat in the one file the suite cannot execute.
**The fix for the miss is that `EVENT_MS` now lives in `quest-vm.js`** and the player imports
it, so the cost of watching a program is something a test can assert in seconds. `D7d` fails if
the player grows a private table again.

**The budget is derived, not chosen.** Across every fixture program on all five boards, a
legitimate run emits at most **38 events** and goes at most **7** without the world changing.
`ANIM_EVENTS` is ~5× the first, `PREVIEW_EVENTS` ~3× the second.

**And the obvious implementation would have been wrong.** "Stop when nothing has happened for a
while" fixes the reported program and misses `REPEAT / TURN LEFT / UNTIL …`, which changes the
facing on every step and so never looks stuck. `animationPlan` **runs the program headlessly
first** — the same `run` the goal check already uses, costing microseconds — so every shape of
spin is caught rather than the one that was reported. `D7c` is that distinction as a test.

### The level-list badge names the position, not the concept

The three cards carried `teaches` — "A counting loop", "IF inside a loop", "Sensing, IF / ELSE
and REPEAT … UNTIL". They read **"Quest 1 of 10"**, "2 of 10" and so on since 2026-11-22
(owner) — three of three until prompt 23 added the other seven.

**Derived from the index and `LEVELS.length`, never stored.** A manifest field spelling
"Quest 1 of 3" would leave three cards each insisting there are three the moment a fourth is
added — and "three levels to start" says plainly that adding one is expected. `teaches` is kept
and still records what each level is for; it is simply no longer rendered.

`D15` is the first test in this repo to **boot `quest.js`** rather than regex it. That module
imports only `quest-data.js` and `flow.js`, both CDN-free, so Node can run it — the same
realisation that produced `D12` after the blank pane, applied one module further. Before it,
every assertion about the level list was a source regex and the badge text had no coverage at
all. The shared `stubDom` gained `createElement`, `appendChild` and a memoised `querySelector`
so a built card can be read back; it does not parse HTML, because the behaviour under test is
what the page **assigns** to each selector.

### The scroll, and a number that was written twice

"Make the scroll for all the quests a tad bit smaller" (owner, 2026-11-21): `SCROLL_R`
0.17 → **0.15**, taking the drawn scroll from 22.2px to 19.6px on every level. Tile, `TILT` and
the ninja are untouched.

**The radius was written at both of its use sites** — `drawScroll` and the collect burst — so
changing one would have left the scroll *popping at a different size than it sat at*. In a
still frame that is invisible; in motion it reads as the scroll jumping at the moment of
collection. It is one named constant now, and `D14` asserts the two agree **from the recorded
draw calls**, so a second copy reintroduced anywhere still fails.

`D8b`'s scroll floor reads `SCROLL_R` rather than a copied `0.17` — the same copied-number
mistake that had it reporting a 20px ninja for a 24px one.

### A layout change for one pane breaking a different one

Widening the stage to `col-lg-8` narrowed the editor to `col-lg-4`, and the command reference
began **wrapping its commands** — `REPEAT 5 TIMES` across two lines reads as two commands, and
that table is the only place a child can look up what the language is.

The commands are pinned (`white-space: nowrap` on both the cell and the `<code>`), and the
table carries **its own horizontal scroll** rather than letting the page scroll sideways (§9).
`D13b` adds the half that `nowrap` alone does not give: a width budget, measured with the
harness's own text metric at the declared font size, so a command long enough to force the
column open fails instead of silently widening it. `D13c` asserts the two column classes
**together**, because changing one without the other is what produced the defect.

### The blank pane, and the excuse that was not true

`quest-play.js` imported **`uniformTile`** from `draw.js`. The round before had renamed that
export to `gameTile` and updated `draw.js` and the test file — but not the player. A missing
named export is a **load-time `SyntaxError`**: the module never evaluates, no
`DOMContentLoaded` handler is registered, nothing is ever drawn. The owner saw an empty
right-hand pane. **The suite was 555 green while the page was dead.**

The excuse available was §2 — a page module Node cannot load. **It was not true, and had not
been for some time.** Everything Quest's player imports (`quest-lang`, `quest-data`,
`quest-vm`, `draw.js`, `flow.js`) is free of the CDN. The player was never actually unloadable;
it was merely never loaded. Every assertion about it was a **source-text regex**, which is the
exact failure §4's test rule describes: *"a behaviour covered only that way is not covered at
all."*

`D12` **boots it** — a stub DOM, a stub canvas backed by the shared recorder, and the
`DOMContentLoaded` handler fired by hand — then asserts the canvas was sized, the first frame
drew a floor and a ninja, and the goal text is not blank. It catches a renamed export, a syntax
error, a throw inside `init()`, a canvas never sized, and a frame that paints nothing. Both
mutations confirm it: restoring the `uniformTile` import fails `D12` **and** `D12b`; a throw
inside `sizeStage()` fails `D12`. `D12b` additionally resolves every named import against its
target module, so a broken import reports one line instead of a stack trace.

**The general lesson, and it applies beyond Quest:** "the harness cannot load it" is a claim
with an expiry date. It was true when `lesson.js` resolved classes off the global binding; it
stopped being true for this module and nobody re-checked. Twelve of the other page modules
under `app/js/` are CDN-free today and are still asserted only as text.

### Telling the child their program has no MOVE

The owner's program was *correct about the ninja not moving* — it contains no `MOVE`. The
defect was that Quest never said so. It answered **"Is the UNTIL condition ever true?"**, which
points at the `UNTIL` — and the `UNTIL` was fine. Making that answer arrive in 3.4s instead of
140s (round four) fixed the symptom and left the child sent the wrong way.

`stallReason()` now says **why** a program never stopped, derived from **what actually ran**:

| Reason | When | What it says |
|---|---|---|
| `noAction` | nothing the ninja can do ever executed | *"the ninja never moved, turned or collected anything … Does the loop need a `MOVE` inside it?"* |
| `noMove` | it turned or tried, but never travelled | *"`IS SCROLL HERE` is asked about the same square every time."* |
| `untilNeverTrue` | it did travel and still never ended | the original question, which is the right one **for that program** |

**Derived from running it, never from reading the text for a `MOVE` keyword** — a program can
contain `MOVE` on a line that never executes, and telling that child "you have no MOVE" would
be a second wrong answer. The hint's first press splits the same way, or the one feature a
stuck child reaches for repeats the wrong direction.

### The actors, and the stage they stand in

Asked for twice. First *"for five scrolls the character and scroll are relatively smaller in
size compared to other two"* — the actors were sized from the **tile**, and tile size is set by
the widest board that must fit: 17 wide gave 33px tiles and a **10.3px** ninja, 8 wide gave 59px
and **18.4px**. Then *"increase the size of player and scroll for all of the quest (you will
have to adjust the surroundings too)"*, and the parenthesis is the important half.

| | Before | After |
|---|---|---|
| what decides what | board → tile → character | **character → tile → canvas** |
| tile | **33 / 42 / 64px**, one per board | **43px, solved from a 24px ninja** |
| ninja body | 10.3 / 13.1 / 18.4px | **24.5px on every level** |
| ninja height vs its square | 1.9 tiles — the hood stood 24.3px clear | **35.1px in a 37px square** |
| stage | fixed 660×420 | the canvas each board needs, in a `col-lg-8` column |

**FOUR ATTEMPTS AT THIS WERE WORKAROUNDS, and the owner said so each time — "why are you
doing workarounds instead of proper fixes".** They all shared one mistake: **the tile came
first and the character was made to suit it.**

| Attempt | What it did | What the owner saw |
|---|---|---|
| actors sized **from** a per-board tile | the original | 10.3px ninja on Five Scrolls, 18.4px on the Shifting Dojo |
| actors sized **independently** of the tile | round three | a 35.5px shadow in a 33px tile — "crossing square boxes" |
| one uniform tile, actors a fraction of it | round five | nothing crossed sideways; the hood still stood **24.3px above a 25.8px-deep square** |
| | | *"the character and scroll still do not fit in the square box"* |

**THE DEPENDENCY IS NOW INVERTED, which is what was actually asked for.** `ACTOR_BODY_PX = 24`
is the one chosen number; `tileForActor()` solves the tile that seats a ninja that size, and
the canvas follows from the board at that tile. A dojo square is big enough for the character
standing on it **by construction**, not by a bound rechecked every time a number moves. Ask for
a bigger ninja and the squares grow; `D10b` asserts exactly that.

**The binding dimension is the tile's screen DEPTH, never its width** — the figure is 1.79
body-units tall and 1.25 wide, so depth runs out first in any foreshortened view. That is also
why `TILT` went to **0.86**: a shallower tile is a smaller box to stand in. The view stays a
view because the walls have height and a front face; the depth never came from squashing the
floor. And the figure's **bounding box is centred on the tile** — it is taller above the centre
than below, so drawing it on the centre put 2px of hood outside the square even once the total
height fitted.

The ninja is redrawn stockier to match: the same visual mass in a shape wider than it is tall,
which is what a character seen from above and in front looks like anyway. `NINJA` holds the
proportions, the tile is solved from those same numbers, and `D8b` asserts the size through
them rather than through a formula copied out of the drawing — the previous version carried
`1.04` after the body became `1.25` and would have gone on reporting a 20px ninja for a 24px
one.

The stage column went `col-lg-7` → **`col-lg-8`**: 17 columns at a 43px tile need 837px, and
that was never coming out of a 660px canvas.

**TWO ATTEMPTS AT THIS WERE WORKAROUNDS, and the owner said so: "why are you doing
workarounds instead of proper fixes."** Both were, and they had one cause between them — **the
tile size was derived per level**, from whatever fitted that board into a fixed canvas. 17, 13
and 8 columns wide gave 33, 42 and 64px tiles, and every size defect in Quest fell out of that:

| Attempt | What it did | What it broke |
|---|---|---|
| actors sized **from** the tile | the original | 10.3px ninja on Five Scrolls, 18.4px on the Shifting Dojo |
| actors sized **independently** of the tile | round three | equal everywhere, and a 35.5px shadow and 33.5px scroll **inside a 33px tile** — "crossing square boxes" |

While the tile varied, every actor size was a forced choice between *same everywhere* and *fits
the tile*, and each attempt picked one. **The tile is uniform across the whole game now**, taken
from the widest board the manifest declares (`widestBoard(LEVELS)` → 17 → 38px), and each board
gets the canvas it needs at that tile rather than being squeezed into a shared one. Both
properties hold together and `D9b` asserts they cannot come apart again.

`ACTOR_TILES = 1.9` is bounded by the **widest thing drawn**, which is the ground shadow at
`2 × 0.78 × 0.3 = 0.468` of the actor unit — 0.89 of a tile. The body (0.59) and the scroll
(0.84) follow.

**A bigger sprite could not have done it alone.** The tile is bound by WIDTH on all five
boards, so on a fixed 420px stage Five Scrolls' three rows sat in ~290px of empty garden that
nothing could grow into. `stageHeight()` sizes the canvas to the board and the player calls it
whenever the stage changes dojo; `D8` asserts the dojo occupies at least 62% of its stage.

**And `D9` was wrong on its first writing, in the way this repo keeps re-learning.** It
recomputed each actor part's width from the drawing arithmetic — *including the cap on the
scroll glow* — so deleting that cap from the renderer left the test computing the capped figure
and passing. A guard that mirrors the implementation cannot see the implementation change. It
measures the **recorded draw calls** now, and `D9a` additionally asserts that the two
deliberately-adjacent scrolls on Five Scrolls stay two scrolls. *A guard narrower than the
mistake it guards against is worth very little* (§3) — this is the fifth time.

**Two guards had to be re-aimed rather than added**, which is the recurring cost of changing a
quantity a test was pointed at:
- the headroom assertion measured the ninja as `0.52 * view.tw`. Once actors stopped being
  tile-sized it still passed while measuring nothing. It reads `view.unit` now, and `fit()`
  reserves the actor's headroom explicitly instead of assuming the ring wall is always taller.
- `D5` compared `unit` to `tw` and failed the moment the actors grew — while the ninja still
  occupied barely half a tile. `unit` is a scale factor, not a width. It measures the **drawn
  footprint** now, which is the quantity it was defending all along.

**The shared harness gained `strokeRect` and the two gradient factories** (V0: extend it, never
build a second recorder). This was not cosmetic — a context missing `strokeRect` **throws**, so
the sweep would have reported a crash where a layout problem was the thing being looked for.

**The geometry is verified by replaying real coordinates**, not only by assertion — §5c's lesson
applied again. The sweep is derived from the level manifests and the solution fixtures (every
level × every variant × every fixture program × 15 step counts × 2 interpolation points, ~780
frames) and run through the shared harness's six layout invariants. `test/helpers/lesson-harness.js`
gained an exported `recorder` plus `roundRect`/`ellipse` for this; **extending it was required
rather than optional** (V0), because two recording contexts would mean the invariants judged two
different approximations of a canvas.

---

## 6. Content pipeline (dev time only)

`doc/questionnaire/*.md` (question file + answer file pairs) → `npm run build:content` →
`app/content/questions/en/**.json`.

Stages, in `tools/`:
1. **`parse.mjs`** (875 lines — the heaviest) splits headings, pairs questions with answers,
   and strips authoring artefacts: document footers, and **standards annotations**
   (TEKS/STAAR/MAP/NWEA lines) that must never reach a child. It also decides **which reading
   text each question is served** (see below) — the subtlest thing it does.
2. **`mcq.mjs`** detects multiple-choice items and converts what it can; `splitMultiPart`
   separates compound questions.
3. **`llm.mjs`** — *optional* OpenAI adapter that generates distractors for free-response
   items. **Dev time only, mocked in tests, never shipped.** Without `OPENAI_API_KEY` those
   items are flagged `needsReview` rather than converted.
4. **`mathnorm.mjs`** normalises maths delimiters — and distinguishes maths from currency,
   which is why `$12.50` does not become a KaTeX block. **This is the single most defect-prone
   stage**, because `$` means two things and `throwOnError: false` turns a mistake into red
   source text in front of a child rather than a crash. Three separate faults were found and
   fixed on 2026-09-04, each caught by a corpus-wide scan rather than by a unit test:
   - **A bare `$` inside a maths span.** The authored form of a price inside maths is the
     LaTeX-correct `$\$4.8 \times 10^{8}$`. The escape was protected, the span rewritten to
     `\(…\)`, and the escape then restored as a **plain** `$` — inside maths, where KaTeX
     errors. 152 spans across 12 files rendered red. The restore is now per region: `\$` inside
     a span, `$` outside.
   - **Two prices in one sentence paired as a span.** `looksLikeMath` passes a span with fewer
     than three long words, so "Ravi earns $12 and spends $7" typeset `12 and spends ` as maths
     — 84 items, grades 1–6. A closing `$` followed directly by a **digit** is the next price's
     opening `$`, never a delimiter; a lookahead now rejects that pairing. A second rule rejects
     any span crossing a sentence boundary (`. ` plus a capital), which caught 5 more.
   - **Eaten escapes in the authored source.** Four `2026-08-29_23-09` source files had `\t`
     and `\f` interpreted when they were written, so `\times` became a literal TAB plus
     `imes` — 131 occurrences, 27 items rendering as raw LaTeX. Repaired in the sources.

   Two more were found by the correctness sweep that followed (§12a), both in the same module:
   - **The placeholder polluted the classifier.** `looksLikeMath` counts words of three or more
     letters, and the protect-and-restore placeholder `NNDOLLAR` is word-shaped. Three escaped
     dollars in one span — `$\$4+\$6=\$10$`, perfectly good LaTeX — pushed the count to 3, the
     span was ruled prose, and its placeholders became bare `$`. The span is now classified with
     the escape restored, so the placeholder cannot vote.
   - **A question heading's tail was pushed into the stem.** Not `mathnorm`, but the same class
     of leak: `## Question 15 — Multi-Step Equation with Unknown [R] (TEKS 5.4B)` left
     `— Multi-Step Equation with Unknown [R]` as the question's first line. 66 items opened with
     a section label and 48 carried a bare `[R]`. Checked across every practice file first: 229
     headings carry a tail and all 229 are labels or difficulty markers, never question text.

   `check-content.mjs` gained `bare-dollar-in-math`, `bare-percent-in-math`, `latex-outside-math`,
   `control-character` and four `artefact-*` findings; `test_mathnorm.test.js` and
   `test_block_render.test.js` scan the whole compiled corpus. **A unit test on `normaliseMath`
   alone would have caught none of them** — every one needed the real authored text.
5. **`subtopic-map.mjs`** maps the authored heading onto a legacy subtopic id.

**Compiled item shape** (each file is a plain JSON **array**):

```json
{ "id": "math_g5_2026-03-26_10-15_q7", "grade": 5, "subject": "math",
  "sourceSubtopic": "Income and Expense Word Problems", "subtopic": "financial_literacy",
  "passage": null, "passageTitle": null,
  "question": "…", "options": ["…"], "correctIndex": 3,
  "explanation": "…", "source": "authored", "needsReview": false }
```

`manifest.json` holds `{ generatedAt, grades: { "<grade>": { "<subject>": [{subtopic, slug,
count}] } } }` — the browser reads it to know what exists without fetching every file.

`tools/check-content.mjs` audits the compiled corpus (currently 4,175 items, no findings).

**Paired passages (2026-09-02).** An item has ONE `passage` field, but a STAAR paired set puts
two texts in front of the child. Passages are indexed by label (`passageKey`) and a question is
served every text it names — in its **options** as well as its stem, because grade 1 asks
*"Which source would best answer…?"* with the labels only in the choices. A question naming one
half of a **letter-suffixed pair** (`Passage A`/`Passage B`, `6A`/`6B`) gets both, joined under
their own headings; a question naming nothing is left on positional scoping.

Two faults had combined to ship **19 unanswerable questions** across grades 1, 3, 4, 5 and 6:
`passageKey` required a leading digit, so `Passage A` and every `Source A/B` was never indexed
and those sets fell back to positional scoping, which keeps only the LAST passage seen. Grade 3
asked *"Which sentence best paraphrases Passage A?"* while showing Passage B, with all four
options quoting text the child could not see.

**Only a letter-suffixed family counts as a pair.** Grade 4 declares Passages 1–5, 6A and 6B
back-to-back before any question, so "consecutive" cannot mean "paired" — merging all seven
would be worse than the bug. `check-content.mjs` now reports `unshown-source` when a question
names a label its passage does not carry, and `test_parse.test.js` enforces the same rule on
shipped content.

**Known gap, flagged not scheduled:** 200 items (6.4%) have no `explanation`, from sets whose
answers arrived only as a summary key table. Both views guard on the field, so no empty card
renders.

---

## 7. Data model and security rules

The document model mirrors the legacy SQLite schema column-for-column, so Audit, Statistics
and progress tracking behave as they did. **The authoritative copy of this schema is the
header of `dbmgr/firestore.rules`** — it is a deployed artifact and cannot drift out of the
repo.

```
users/{uid}                      email · school_name · is_admin · created_at · updated_at
users/{uid}/history/{autoId}     question · user_answer · correct · topic · subtopic ·
                                 grade · timestamp
users/{uid}/statistics/summary   last_login · questions_attempted · topics_covered[] ·
                                 attempts_by{} · correct_by{} · updated_at
```

**Rules design:**
- `isOwner(uid)` for everything; `isAdmin()` (reading `is_admin` off the requester's own
  profile) additionally grants **cross-user read**, which exists solely for the Audit page.
- `is_admin` is **immutable from the client** — granted by hand in the console. There is
  deliberately no in-app path.
- History is **append-only**: `allow update, delete: if false`.
- `timestamp == request.time` — the server pins it; a client cannot backdate.
- Everything else is default-deny via `match /{document=**} { allow read, write: if false; }`.
- Validation is shape-exact (`hasOnly` + `hasAll`) with size caps: email ≤ 254, school_name
  ≤ 200, question ≤ 4000, user_answer ≤ 1000, subtopic ≤ 100, roll-up maps ≤ 21 keys
  (7 grades × 3 topics — **this cap must rise with the grade range**, or the top grade's
  statistics write is refused once a child has worked across every grade).

**A `list` query needs `list` permission, not `get`** — `isOwner(uid)` cannot satisfy a
collection query because the wildcard is unbound. This is why the Audit lookup by email works
only for admins.

**The statistics roll-up is a cost decision.** `attempts_by`/`correct_by` are maps keyed
`g<1-7>_<topic>`, incremented with `increment()` nested inside `set(…, {merge:true})` in the
**same batch** as the history write. Before this, rendering Statistics read up to 1,000 history
documents; now it reads **one**. `notTooFast()` enforces a one-second floor between summary
updates.

**Write resilience:** `data.js` `commitWithOneRetry()` retries a failed batch **exactly once**,
after 1200 ms plus jitter, on `permission-denied` / `unavailable` / `deadline-exceeded` /
`aborted`. One retry with jitter — not a loop — so a Firestore blip doesn't lose a child's
answer and a thundering herd cannot form.

---

## 8. Sessions and idle timeout

Firebase Auth persists sessions indefinitely, so the timeout is ours. **30 minutes, rolling**
— sourced from the legacy app, not chosen (legacy set `SESSION_TIMEOUT_MINUTES = 30` with
`session.permanent = True`, which Flask refreshes per request).

- `idle-core.js` is the **pure policy**, import-free and genuinely unit-tested:
  `IDLE_LIMIT_MS` = 30 min, `WARN_BEFORE_MS` = 2 min **carved out of** the 30 (not added, or
  the real timeout would silently become 32), `evaluate()`, `formatCountdown()`.
- `idle-timeout.js` is the **wiring**: activity listeners, the countdown modal, sign-out, and
  cross-tab coordination through `localStorage` (`nn_last_activity`, `nn_idle_logout`),
  flushed at most every 15 s.
- A restored session that is *already* stale expires immediately on `setSignedIn()`.

---

## 9. Rendering

`flow.js` renders authored content in two layers:
- **`renderInline()`** — inline markdown within a line.
- **`renderBlocks()`** — fenced code → `<pre>`; **pipe tables → Bootstrap
  `table-responsive`** (a delimiter row is required, and alignment maps to Bootstrap 5's
  `text-start`/`text-end`/`text-center`); everything else falls through to inline.

Two traps worth remembering: Bootstrap 5 dropped `text-left`/`text-right` and **fails
silently** if you use them; and a question is rendered in `<div class="h5">`, never `<h5>`,
because a heading element cannot legally contain a `<table>`.

`math-render.js` applies KaTeX after content is in the DOM.

---

## 10. Paths inside `app/` — never root-absolute

The site is served from **two mount points**: `https://ninjanerd.ai/` (live, at the root) and
`https://prai-git.github.io/NinjaNerd/` (a SUB-PATH, which now 301-redirects to the domain).
A path beginning with `/` resolves from the host root, so it works only on the first and 404s
silently on the second. **The rule stays enforced** — the sub-path is still how the site is
verified before a domain change, and a root-absolute path would break it again.

Therefore every served page carries a **`<base>` tag** — `./` in `app/index.html`, `../` in
`app/pages/*.html`, placed right after `<meta charset>` and **before any `<link>`/`<script>`**
— and **every same-origin path omits the leading slash**. This includes JS: `fetch()`,
`location.href` and dynamically-created `src`/`href` all resolve against `document.baseURI`.

`app/assets/js/layout.js` is *why* a `<base>` is needed rather than plain relative paths: it
injects one fixed nav/footer string into pages at two different depths.

`test/test_base_path.test.js` **fails the build** on any reintroduced `href="/`, `src="/`, or
quoted `'/pages/...'`-style path under `app/`.

---

## 10a. Search-engine discoverability (2026-12-14)

The owner reported two things: the homepage carried none of the tags search engines and link
previews read, and a Google search for the brand returned nothing of ours. **Both were
accurate.** No served page had a `description`, `canonical`, robots directive or any
structured data, and there was no `robots.txt` and no `sitemap.xml` anywhere in the repo.

**A live `site:ninjanerd.ai` search returned exactly one URL: the LOGIN page.** That is the
shape of the defect, not an incidental detail. A crawler with no sitemap, no descriptions and
no directives indexes whatever it stumbles into, and what it stumbled into was the gate.

### The one rule the whole change hangs on

**A page is indexable if and only if it renders content on arrival at a URL we are willing to
publish.** Everything else gets `noindex,follow`. That rule is forced by the code, not chosen:
`topics.js:29`, `games.js:29`, `control-logic.js:36`, `electrical-design.js:41` and
`programming.js:42` all call `location.replace('index.html')` without a valid `?grade=`, the
players need `?lesson=`/`?level=`/`?game=`, and the activities sit behind `requireLogin()`.
**Only four pages in the whole site show anything with no URL parameter at all** —
`index.html`, `privacy.html`, `terms.html`, `contact_us.html` — which is the real reason there
was so little in the index to begin with.

| | Pages | What they carry |
|---|---|---|
| Indexable | 10 | `description`; `canonical` on the 4 that have a single URL |
| `noindex,follow` | 12 | the directive only — no description, no canonical |

`test_seo.test.js` holds **both** tables and asserts they cover every served page exactly once,
so a new page under `app/pages/` **fails the suite until somebody classifies it**. Defaulting
is how the login form became the site's public face; the guard removes the default.

### Five decisions, each against a plausible alternative

- **`noindex` in the page, never `Disallow` in `robots.txt`.** These look interchangeable and
  are opposites. A path blocked by `Disallow` is never *fetched*, so its `noindex` is never
  read and a URL already in the index **stays there** — blocking `pages/login.html` would have
  preserved the exact result this change removes. `robots.txt` therefore blocks nothing, and a
  test asserts it never will.
- **JSON-LD is a `WebSite` and nothing more.** `EducationalOrganization` was the obvious richer
  choice and would have been a false statement: §3 records that no entity of this name exists,
  which is why the Terms identify the operator as *"the owner of the domain ninjanerd.ai and of
  the public source repository named NinjaNerd"*. Over-claiming in structured data is the schema
  equivalent of the Privacy Policy listing data we never collect, and it is the half that gets a
  site penalised. A test rejects `EducationalOrganization`, `AggregateRating`, `Review` and
  `Offer` anywhere in the served tree.
- **No `canonical` on the six grade-driven list pages.** They are reached as `?grade=N`, so one
  static tag would declare up to seven distinct pages to be the same one — and would name a bare
  URL that bounces to the home page. Omitting it lets each `?grade=N` be its own canonical,
  which is what it actually is. The four single-URL pages do carry one, and the test asserts
  each names **its own** path: a canonical copy-pasted from a neighbour silently de-indexes the
  page it sits on, and that mutation is in the ledger below.
- **No `lastmod`, `changefreq` or `priority` in the sitemap.** There is no build step that would
  keep a date honest, and Google discounts a whole sitemap once it catches one stale stamp. The
  seven `topics.html?grade=N` entries are instead pinned to `MIN_GRADE`/`MAX_GRADE` in
  `flow.js:21-22`, so adding grade 8 fails the suite until the sitemap gains its URL — the same
  bounds-pinning every other grade-range test in this repo uses.
- **No Open Graph or Twitter cards (owner, 2026-12-14).** Asked and declined: there are no
  social accounts to point them at. The distinction was put to the owner explicitly — OG tags
  govern how a pasted link renders in WhatsApp, Slack and iMessage regardless of who owns an
  account — and declined on that understanding. **`app/assets/img/logo.png` was left alone on
  the owner's instruction**, which also settles `og:image`: that file is 1500×2462 **JPEG bytes
  behind a `.png` name**, so it is both the wrong aspect ratio for a preview card and unable to
  honestly declare `og:image:type`. Recorded here as a known property, not scheduled.

### What this cannot do, stated plainly

**It will not rank the site for the bare word "ninjanerd".** [ninjanerd.org](https://www.ninjanerd.org/)
is an unrelated medical-lecture brand with roughly 4.4M YouTube subscribers and 332M+ views; no
meta tag out-ranks that, and saying otherwise would be a promise the work cannot keep. What is
achievable: the site becomes indexable and correctly described, the **home page** replaces the
login form as the result when someone does find it, and it is reachable for `ninjanerd.ai` and
for what it actually does.

**The decisive step is owner-run and no tag substitutes for it:** Google Search Console —
verify the domain, submit `sitemap.xml`, request indexing on the home page. Tags are passive;
they describe the site once a crawler looks. Search Console is how the crawler is told to look.

### The guard, and the mutation that proved the harness wrong before it proved the tests right

`test_seo.test.js` is 15 tests, and **16 mutations were reverted against it — all 16 caught, by
the specific test that should catch each.** Source-regex assertions are the right tool here, not
the wrong one: §4's test rule reserves them for *static facts*, and a meta tag is exactly that.
What makes them worth something is that they assert **agreement between artefacts** — sitemap
against pages, canonical against its own path, JSON-LD against the meta description it duplicates
— rather than merely that a tag exists.

**The first mutation run was invalid and its results were discarded.** The harness restored each
file with `git checkout -- <file>`, and the work under test was uncommitted — so every "restore"
reverted to `HEAD` and **deleted the change being verified**. Five files lost their tags, and
mutations 2–12 ran against a corrupted tree, every one reporting the same two generic failures
instead of the specific guard. The tell was that uniformity; the proof was `git status` showing
`index.html` clean when it should have been modified. **The rerun snapshots file bytes in memory
inside a scratchpad copy of the repo and never invokes git** — which is what `/fix-or-ferment` §4
already prescribes for a mutation that cannot be reverted cleanly. *Checking `git diff` after the
revert is not ceremony; it is the only thing that catches this.*


---

## 11. Abuse and cost controls

App Check is **off by owner decision (2026-09-01)**, not by oversight: reCAPTCHA v3 was
deprecated in App Check, and its replacement requires a Google Cloud **billing account** even
for the free tier. Attaching one would move the project off the **Spark plan, whose free quota
is a HARD cap** — Firestore stops serving rather than billing. That ceiling was judged worth
more than App Check for launch. `firebase-init.js` keeps the scaffolding, disabled, and logs
why.

What carries the load instead: the Security Rules (shape validation, size caps, server-pinned
timestamps, the one-second write floor), the roll-up that cut read amplification, and the plan
quota itself. **Revisit if the project ever moves to Blaze** — at that point the hard cap is
gone and App Check becomes the missing control.

The contact form adds a honeypot, and **the EmailJS recipient is pinned in the template, never
sent from the browser** — the public key is public by design, so a client-supplied recipient
would be an open relay on the owner's Gmail.

---

## 12. Testing

```bash
npm test          # node --test — runs test/*.test.js
```

**609 pass, 0 fail, 0 todo** across 29 test files. (Two of those 609 are `test/helpers/`
and `test/fixtures/` modules: `node --test` treats every `.js` under `test/` as a test file and
counts a data-only module as one trivially passing case. Pre-existing — `lesson-harness.js` has
always been counted this way.) Every prompt/task ships with a unit or mock test
as part of its done-criteria. **No test touches the network** — OpenAI and EmailJS are mocked.

**Firestore rules are tested against the emulator in CI only** (`.github/workflows/rules.yml`,
13 cases). **The emulator does not work on the owner's Mac** — REST hangs, gRPC resets; two
emulator jars, two JDKs, the sandbox, `demo-` ids and proxy config were all ruled out. Do not
retry it locally.

Those tests **skip** locally so `npm test` stays green without Java — right for a laptop,
dangerous in CI, where a non-starting emulator would skip all 13 and report success. Two guards
prevent that: `NN_REQUIRE_EMULATOR=1` turns a skip into a non-zero exit, and the workflow parses
the TAP counts. Use `--test-reporter=tap` when parsing — the default reporter prints
`ℹ pass N`, not `# pass N`.

Verify dependency changes with a clean **`npm ci`**, not `npm ls` — `npm ls` reads an
already-populated `node_modules` and misses peer conflicts that break CI.

---

## 12a. Content correctness sweep (2026-09-04)

Run before publishing the corpus, after the owner asked for confirmation that every question
renders correctly and every answer is accurate. Three tools, and an honest boundary.

**Rendering — provably clean.** `flow.js` is import-free, so the REAL `renderInline`/`renderBlocks`
run over all 4,175 items in the test suite. Maths is verified by enumeration instead of by
installing KaTeX: the corpus uses exactly **33 distinct LaTeX commands and every one is
KaTeX-supported**, so the test asserts that set and fails on anything new. Also checked per item:
balanced delimiters, no bare `$` (a parse error → red source) or bare `%` (a comment → silently
truncated span), brace and `\left`/`\right` balance, no LaTeX outside a span, no control
characters, no unclosed bold, no Bootstrap-4 alignment class, no heading element inside content,
and every pipe table actually becoming a `<table>`.

**Answers — 1,035 numeric keys machine-checked, zero wrong.** A key is checkable when the correct
option is a single value and the explanation states it; that covers 1,035 of 4,175. Separately
`tools/check-arithmetic.mjs` evaluates the arithmetic statements in explanations. It found
**one real error** — a grade 2 item asserting `14+9+5=30`, whose scenario was also inconsistent
(a frog at 23 cm cannot be 5 cm short of 30); fixed at source to `14+9+7=30`. Every other flag in
both tools was read by hand and confirmed correct.

**`check-arithmetic.mjs` became a GATE on 2026-10-30, and that is a change of kind.** It was
written **reporting-only** — it printed its findings and never set an exit code — because 31 of
the statements it flagged were correct and a non-zero exit would have been permanently red. Its
header rejected the obvious fix, "whitelisting sixteen strings, which rots", and was right to;
by the time anyone looked again the count had drifted **16 → 31**, proving the point.

What changed is the **classifier, not a whitelist.** Every one of the 31 was a case where the
extracted substring was not the author's expression, in five structural classes — a `\frac`
whose parts carry an operator (`\frac{15-3}{6-2}` linearised to `15 - 3/6 - 2`), an exponent
that is itself an expression or negative (`10^{4+3}`, `3^{-2}`), a macro that *transforms* its
argument being stripped by the blanket `\[a-zA-Z]+` rule (`\sqrt{6^2+8^2}` compared 36+64 to
10), and fragments where the expression continues past a variable or paren to the left
(`s − 15 + 28 = 67`) or into a mixed number to the right (`6÷4=1\frac12`). The first three are
marked unevaluable in `prep`; the last two are caught by `FRAG_BEFORE`/`FRAG_AFTER`. Net:
**1,083 → 1,030 statements still checked, and `WRONG` now means wrong**, so the one missing line
— `process.exitCode = wrong.length ? 1 : 0` — is finally safe to add.

**Markdown is not arithmetic, and that cost 188 sound statements on the first attempt.** Keying
the fragment test on bare operator characters treated the trailing `**` of `**Step:**` as a
product and the leading `- ` of a list item as a minus, skipping a fifth of the corpus. The
guards therefore key on *an operand followed by an operator*, never on an operator alone, and
`test_arithmetic.test.js` asserts a wrong sum is still caught **inside bold and inside a
bullet** for exactly this reason.

The tool is now importable (`checkArithmetic`, `collectItems`, `CORPUS`), with its CLI behind a
direct-invocation guard and an optional corpus-path argument so the test can drive the real
exit-1 path against a fixture rather than grep the source for `? 1 : 0`.

**What is NOT machine-verified, stated plainly:** the semantics of the other 3,140 items — whether
a grade 4 reading inference or a science explanation is *pedagogically* right — cannot be checked
by a script and was not. Structure, rendering and stated arithmetic are verified; meaning is not.

**Known and accepted:** one grade 5 science explanation reads "...the classic STAAR example".
`parse.mjs` documents this as deliberately protected teaching prose, so the standards-annotation
rules are written not to eat it. Two grade 6 maths buckets each hold a genuine duplicate pair
(GCF of 24 and 36; `5/6 - 1/4`) — identical question, options and key, from two different source
files. Both buckets sit well above the floor (34 and 43), so one of each can go; left in place
pending the owner's word, since removing a question is deleting content.

**A parser change was reverted during this sweep.** Stripping the inline standards label inside
`stripStandardsAnnotation` removed the bold label but left its value, which then no longer matched
the deliberately-narrow explanation cleanup — leaking `TEKS 6.8C / 6.8D` into 40 grade 6
explanations. Found by diffing against the committed build. The 5 affected questions were fixed in
their source file instead. **That rule is carefully scoped; do not widen it without diffing the
whole corpus before and after.**

## 12b. Grade 7 rebuilt — templated content, and the difficulty gap (2026-09-04)

The owner reported that grade 7 maths served five near-identical questions in a row. The cause
was specific and measurable: **the grade-7 maths source file had been generated from numeric
templates, not authored.** `practice_questions_math_staar_2026-09-01_20-31-g7.md` held 250
questions across ten sections, and each section was **20 copies of one template plus 5 of a
second**, with only the numbers cycling:

```
geometry_spatial_concepts   x20  A scale drawing uses # cm for # m. A rectangular garden is
                                 # cm wide on the drawing. What is its actual width?
                            x 5  A plane slices a {prism|cylinder|pyramid|cube|cone} ...
```

**250 items, ~21 distinct question forms.** A corpus scan isolated it exactly: grades 1–6
averaged **0.98** distinct stems per item and grade 7 english and science **0.99–1.00**, while
all ten grade-7 maths buckets ran **0.08–0.24**. Nothing else in the corpus was affected.

**The fix, on the owner's decision (both points asked and answered before any content moved):**
1. Keep one instance of each of the 28 distinct forms — they were correct, only repeated — delete
   the numeric clones, and author the rest at accelerated STAAR/MAP difficulty.
2. Rewrite grade 7 **english and science** to honors level in the same pass. Both were
   structurally varied, but their distractors were throwaway ("Trees have leaves.", "Music
   exists.", "Quiet is a word."), so items could be answered by elimination without reading, and
   science leaned on single-fact recall.

All three grade-7 source pairs were **rewritten in place at their original stamps**, so no file
was deleted and item ids stayed in the same namespace. Result: **750 grade-7 items, 30 buckets,
25 distinct stems in every one**, no `needsReview`, no item without an explanation, and keys
spread evenly across the four positions (186/186/189/189).

**The guard that makes this permanent** is `test/test_question_variety.test.js`, described in §5.
Run against the pre-fix corpus it fails exactly the ten grade-7 maths buckets and nothing else,
which is the check that the thresholds are set where the evidence puts them.

**A deviation worth knowing about: grade-7 science TEKS codes are labelled at the STRAND level**
(`7.6`, `7.7`, `7.10`, …) rather than with sub-letters. The generated file had stamped exactly one
sub-code per section — 25× `7.6A`, 25× `7.6B`, and so on — which is a mechanical label, not an
alignment. Verified sub-letters for §112.27 were not to hand, and a guessed letter would be an
invented standard in front of a child. A strand code is a real TEKS reference; the letters can be
added later against the published standards.

**Two known limits, stated plainly.** The 28 kept maths forms sit at the easy end of the new set
(a jacket discounted 15% from $100 is not an accelerated item) — they were kept because the owner
chose to keep them, and the 222 new items carry the rigour. And as in §12a, the *semantics* of the
new english and science items — whether an inference item is pedagogically right — is not
machine-verifiable and was not machine-verified; structure, rendering, key placement and stated
arithmetic were.

## 13. Deploy

Push to `ninjanerd-static` → `pages.yml` uploads `app/` and deploys to Pages. (The native
branch-folder setting only allows `/` or `/docs`, so a custom `app/` folder needs Actions.)
Only `app/` is reachable; `doc/`, `tools/`, `test/`, `dbmgr/` return 404.

Rules deploy separately: `firebase deploy --only firestore:rules`.

**Live at `https://ninjanerd.ai/`** since 2026-09-01. The `github-pages` environment permits
**only** `ninjanerd-static` to deploy. DNS is at Porkbun: four `A` records on the apex pointing
at GitHub's Pages addresses, and `www` as a `CNAME` to `prai-git.github.io`. The domain is
attached to this *project* repo, and `https://prai-git.github.io/NinjaNerd/` now 301-redirects
to it.

---

## 14. Working rules for editing

- **Branch discipline — `ninjanerd-static` only. Two hard rules, no exceptions:**
  1. **No change of any kind is made outside the current branch.** Every commit and every file
     edit belongs to `ninjanerd-static`. Do not create branches, check out or commit to another
     branch, cherry-pick, or push anywhere else.
  2. **Nothing is ever merged to `main`.** No merge, rebase, fast-forward, pull request, or
     direct push. `main` holds the legacy Flask app and stays frozen until the owner personally
     decides otherwise.
  - Git prints `Create a pull request for '<branch>'` after pushing a new branch. That is a
    hint, not an action — never act on it. After any push, state which branch was pushed and
    confirm `main` is untouched.
- **Every outward action needs its own explicit approval, asked for immediately before it**:
  commits, pushes, deploys, and GitHub settings changes (environments, branch policies,
  visibility, Pages config). An approval given earlier, or a step written into an approved
  prompt, is **not** consent to perform it now — "execute the prompt" authorises the code work,
  not the publishing at the end of it.
- **Commands that touch the owner's accounts — `firebase deploy`, GitHub settings — are for
  the owner to run.** Provide the steps, one at a time; do not run them.
- **Mirror the legacy behaviour; do not invent.** Where a static site forces a divergence,
  flag it explicitly in a comment rather than quietly choosing something.
- **Never delete files without confirmation.**
- Keep secrets out of the public repo. Firebase web config and the EmailJS public IDs are
  **public by design**; security is enforced by Auth + Security Rules. `run_app.sh` is
  git-ignored and holds real secrets — never commit or copy it.
- Pause-and-show after each task with highlighted changes + test output; log deviations in
  `doc/changelog.md` and update the affected prompt + plan.

---

## 15. The legacy Flask app (deleted 2026-09-01)

During the migration nothing was deleted; superseded files were retired by prepending `obs_`
via `git mv`. **That tree is now gone** — all 164 files removed once nothing referenced them:
the ~3,000-line `obs_app.py` (~49 routes), the packages `obs_ai/`, `obs_core/`, `obs_gw/`,
`obs_logging_system/`, `obs_session_storage/`, `obs_templates/`, `obs_static/`, the SQLite
layer under `dbmgr/`, the LLM prompt texts, 57 Python tests, and `app/pages/obs_dashboard.html`
(the only one ever served).

**To read any of it: `git show 104c466:<path>`** — the last commit that contained the tree.
List it with `git ls-tree -r 104c466`.

**Its behaviour remains authoritative history**, which is why ~40 comments across `app/js/` and
`test/` cite it by file and line. Those citations are the evidence that a constant or a
behaviour was *sourced rather than invented* — the core working rule of this migration.
**Do not strip them because the files are gone; that is when they start earning their keep.**

Where a test used to *read* a legacy file to prove a match, the relevant lines are now **quoted
verbatim in the test itself** with the `git show` reference beside them —
`test_contact.test.js`, `test_idle_timeout.test.js`, `test_account_audit.test.js`. The legacy
source is frozen and cannot drift, so the only half of those assertions that could still fail —
our code drifting away from it — is still checked.

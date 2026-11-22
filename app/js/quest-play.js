/* Quest player. Prompt 22, step 5.

   Wires the two import-free modules (quest-lang parsing, quest-vm executing) to the DOM and
   the isometric canvas. Deliberately thin: everything worth unit-testing lives in those two
   modules, because a page module cannot be loaded by Node at all (CLAUDE.md §2) — the same
   reason stats-calc.js and idle-core.js exist apart from the files that wire them up.

   PUBLIC, no login, exactly like games.js and lesson.js — there is no requireLogin call here
   and there must not be one (owner, 2026-11-21). Quest writes nothing: no Firestore, no
   localStorage, no progress. Reloading the page starts the level over, which is the whole
   extent of its state.

   WHY THE MOTION MATTERS ENOUGH TO LIVE HERE. The owner asked for a high-end feel and not an
   "old, mechanical" one. Eased movement between tiles is the single largest contributor:
   the same board with the ninja teleporting reads as a spreadsheet, and with ~260ms of
   ease-in-out it reads as a character walking. */
import { parse, KNOWN_WORDS } from './quest-lang.js';
import {
  levelBySlug, MIN_GRADE, OUTCOME_TEXT, OUTCOME_NUDGE, STALL_TEXT, STALL_NUDGE,
} from './quest-data.js';
import {
  createMachine, step as vmStep, worldsFor, meets, judgeAll, allCollected, OUTCOME,
  EVENT_MS, animationPlan, stallReason,
} from './quest-vm.js';
import {
  fit, drawFrame, facingVec, layout, gameTile,
} from '../static/quest/draw.js';
import { param, isValidGrade } from './flow.js';

/* How long each kind of event is shown, and how many of them are worth showing. BOTH come
   from quest-vm, which is the module Node can execute — see the long comment there. The
   table used to live here, where nothing could test it, and that is how a program with no
   MOVE in it came to animate for two minutes and twenty seconds while the ninja stood still
   and the status read "Running...". */
const DUR = EVENT_MS;

const el = (id) => document.getElementById(id);

let level = null;
let grade = null;
let world = null;
let view = null;
let worlds = [];         // every dojo the level is judged in; one entry for a level with no variants
let variant = 0;         // which of them is on the stage
let machine = null;
let parsed = null;

let cur = null;          // the event being animated
let curT = 0;            // 0..1 through it
let autoRun = false;
let bursts = [];
let phase = 0;
let banner = 0;
let hintsShown = 0;
let lastOutcome = null;
let lastStall = null;    // WHY a non-terminating program never stopped (quest-vm stallReason)
let finished = false;
let animated = 0;        // events shown in this run
let budget = 0;          // how many this program is worth showing (animationPlan)

/* ---- drawing --------------------------------------------------------------------------- */

const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);

function scene() {
  let gx = machine ? machine.x : world.start.x;
  let gy = machine ? machine.y : world.start.y;
  let vec = facingVec(view, machine ? machine.facing : world.start.facing);
  let hop = 0;

  if (cur) {
    const e = easeInOut(Math.min(1, curT));
    gx = cur.from.x + (cur.to.x - cur.from.x) * e;
    gy = cur.from.y + (cur.to.y - cur.from.y) * e;

    // A turn rotates rather than snapping: lerp the two screen-space pointers. Turns are
    // only ever +-90 degrees, so a straight vector lerp never passes through zero.
    const a = facingVec(view, cur.facingFrom);
    const b = facingVec(view, cur.facingTo);
    vec = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };

    if (cur.action === 'collect') hop = Math.min(1, curT);
    if (cur.action === 'bump') {
      // A visible nudge into the wall and back, so "it did not move" is something you SEE.
      const k = Math.sin(Math.min(1, curT) * Math.PI) * 0.18;
      gx = cur.from.x + (cur.to.x === cur.from.x ? 0 : 0) + k * [1, 0, -1, 0][cur.facingFrom];
      gy = cur.from.y + k * [0, 1, 0, -1][cur.facingFrom];
    }
  }

  return {
    gx, gy, vec, hop, phase, bursts,
    collected: machine ? machine.collected : [],
    solvedBanner: banner,
  };
}

function draw() {
  const ctx = el('questCanvas').getContext('2d');
  drawFrame(ctx, world, view, scene());
}

/* ONE tile size for the whole game, and a canvas sized to whichever board is on the stage.

   The tile comes from the WIDEST board any level declares, so every dojo is drawn at the same
   scale and the ninja is the same ninja everywhere. The canvas then takes the size that board
   needs at that tile, rather than every board being squeezed into one fixed canvas — which is
   what used to make the tile 33px on one level and 64px on another, and every actor-size
   problem in Quest followed from that. See the long comment in draw.js.

   The three dojos of one level can be different shapes, so this runs again whenever the stage
   changes dojo. */
const GAME_TILE = gameTile();

function sizeStage() {
  const canvas = el('questCanvas');
  view = layout(GAME_TILE, world.w, world.h);
  canvas.width = view.canvasW;
  canvas.height = view.canvasH;
}

/* ---- the dojo strip --------------------------------------------------------------------

   Only rendered for a level that declares more than one dojo, which today is The Shifting
   Dojo. It exists because of the owner's V&V: the goal read "one program that works in all
   three dojos" on a page that showed ONE, and the other two were invisible — declared in the
   manifest, run by meets(), and never drawn. A sentence about something the child cannot see
   is not a goal, it is a riddle.

   The thumbnails are drawn by THE SAME renderer as the stage, at a smaller tile size, so a
   thumbnail cannot flatter or misdescribe a dojo the child is about to open. That is why
   fit() takes a minTile. */
function dojoThumb(canvas, w) {
  const ctx = canvas.getContext('2d');
  const v = fit(canvas.width, canvas.height, w.w, w.h, 4, 5);
  drawFrame(ctx, w, v, {
    gx: w.start.x, gy: w.start.y, vec: facingVec(v, w.start.facing),
    hop: 0, phase: 0, bursts: [], collected: [], solvedBanner: 0,
  });
}

function renderDojos() {
  const box = el('nn-dojos');
  if (!box) return;
  if (worlds.length < 2) { box.classList.add('d-none'); return; }
  box.classList.remove('d-none');
  box.innerHTML = worlds.map((w, i) => `
    <button type="button" class="nn-dojo${i === variant ? ' on' : ''}" data-dojo="${i}"
            title="Watch your program run in this dojo">
      <canvas width="264" height="168"></canvas>
      <span class="cap"><span>Dojo ${i + 1}</span><i class="pip fas fa-circle-dot" data-pip="${i}"></i></span>
    </button>`).join('');

  [...box.querySelectorAll('.nn-dojo')].forEach((btn, i) => {
    dojoThumb(btn.querySelector('canvas'), worlds[i]);
    btn.addEventListener('click', () => selectVariant(i));
  });
}

/* Put one dojo on the stage. Switching is a Reset: the ninja starts where that dojo starts,
   and a half-run machine from another dojo would be meaningless here. */
function selectVariant(i) {
  if (i === variant || i < 0 || i >= worlds.length) return;
  variant = i;
  world = worlds[i];
  sizeStage();
  resetWorld();
  renderDojos();
  setStatus(`Dojo ${i + 1}. Press Run to watch your program here.`, 'muted');
}

/* After a run, every dojo carries the result of running THIS program in it — so "works in
   all three" stops being a claim and becomes three marks the child can read. Judged by
   judgeAll, which runs the program; nothing here compares text to a stored answer. */
function markDojos() {
  const box = el('nn-dojos');
  if (!box || worlds.length < 2) return;
  const all = judgeAll(level, parsed);
  all.results.forEach((r, i) => {
    const pip = box.querySelector(`[data-pip="${i}"]`);
    if (!pip) return;
    pip.className = `pip fas ${r.ok ? 'fa-circle-check ok' : 'fa-circle-xmark no'}`;
    pip.setAttribute('title', r.ok ? 'Solved this dojo' : 'Did not solve this dojo');
  });
}

function clearDojoMarks() {
  const box = el('nn-dojos');
  if (!box) return;
  for (const pip of box.querySelectorAll('.pip')) {
    pip.className = 'pip fas fa-circle-dot';
    pip.removeAttribute('title');
  }
}

/* ---- the listing ----------------------------------------------------------------------- */

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// Colour a line using the SAME word list the parser accepts (see quest-lang KNOWN_WORDS).
function colour(text) {
  return esc(text).replace(/[A-Za-z]+|\d+/g, (tok) => {
    if (KNOWN_WORDS.includes(tok.toUpperCase())) return `<span class="kw">${tok}</span>`;
    if (/^\d+$/.test(tok)) return `<span class="num">${tok}</span>`;
    return tok;
  });
}

function renderListing(activeLine) {
  const box = el('nn-listing');
  const src = el('nn-code').value;
  if (!parsed || !parsed.ok || src.trim() === '') { box.classList.add('d-none'); return; }
  box.classList.remove('d-none');
  box.innerHTML = src.split(/\r?\n/).map((text, i) => {
    const n = i + 1;
    const on = n === activeLine ? ' on' : '';
    return `<div class="ln${on}"><span class="no">${n}</span><span>${colour(text) || ' '}</span></div>`;
  }).join('');
  const hot = box.querySelector('.ln.on');
  if (hot && hot.scrollIntoView) hot.scrollIntoView({ block: 'nearest' });
}

/* ---- messages -------------------------------------------------------------------------- */

// `code` spans in the authored messages become real <code>; everything else is escaped first.
const ticks = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

function showDiagnostics(errs) {
  el('nn-messages').innerHTML = errs.map((e) => `
    <div class="nn-diag">
      <div class="at">LINE ${e.line}</div>
      <div class="msg">${ticks(e.message)}</div>
    </div>`).join('');
}

function clearMessages() { el('nn-messages').innerHTML = ''; }

function setStatus(text, kind = 'muted') {
  const s = el('nn-status');
  s.className = `nn-status text-${kind}`;
  s.textContent = text;
}

/* ---- hints ----------------------------------------------------------------------------- */

/* Three presses, and there is NO fourth that hands over the answer. Research on hint systems
   identifies the "bottom-out hint" as the specific failure: a child clicks through to the
   solution and learns less than with no hints at all. So the third press is the SHAPE with
   the specifics blanked, which is as far as this goes.

   The first press reflects what actually went wrong when the machine knows (too long, too
   many actions, never stopped) and otherwise opens with the level's own question. */
function showHint() {
  const nudge = hintsShown === 0
    && ((lastStall && STALL_NUDGE[lastStall]) || (lastOutcome && OUTCOME_NUDGE[lastOutcome]));
  const text = nudge || level.hints[Math.min(hintsShown, level.hints.length - 1)];
  if (!nudge) hintsShown = Math.min(hintsShown + 1, level.hints.length);
  else hintsShown = 1;

  const isShape = !nudge && text.includes('\n');
  const body = isShape
    ? `<pre>${esc(text)}</pre>`
    : `<div>${ticks(text)}</div>`;

  const left = level.hints.length - hintsShown;
  const foot = left > 0
    ? `<div class="text-muted small mt-2">${left} more hint${left === 1 ? '' : 's'} if you need it.</div>`
    : '<div class="text-muted small mt-2">That is the last hint &mdash; the rest is yours.</div>';

  const old = el('nn-messages').querySelector('.nn-hint');
  if (old) old.remove();
  el('nn-messages').insertAdjacentHTML('beforeend',
    `<div class="nn-hint"><strong><i class="fas fa-lightbulb me-1"></i>Hint ${hintsShown}</strong>${body}${foot}</div>`);

  el('nn-hint-label').textContent = left > 0 ? 'Another hint' : 'Hint';
}

/* ---- running --------------------------------------------------------------------------- */

function resetWorld() {
  machine = null;
  cur = null;
  curT = 0;
  autoRun = false;
  bursts = [];
  banner = 0;
  finished = false;
  renderListing(0);
  draw();
}

// Parse the editor. Returns true when the program is runnable; shows diagnostics when not.
function prepare() {
  parsed = parse(el('nn-code').value);
  if (!parsed.ok) {
    showDiagnostics(parsed.errors);
    setStatus('The ninja could not read the program.', 'danger');
    el('nn-listing').classList.add('d-none');
    return false;
  }
  clearMessages();
  if (parsed.lineCount === 0) {
    setStatus(OUTCOME_TEXT[OUTCOME.EMPTY], 'muted');
    return false;
  }
  return true;
}

// Pull the next event out of the machine and start animating it. False when there are none.
function advance() {
  /* The budget is what stops a non-terminating program from holding the stage. The VM halts
     it correctly after 1000 events; animating those 1000 events is what the child
     experiences as a freeze, so the player stops early and lets finish() — which RUNS the
     program — say what actually happened. */
  if (animated >= budget) { cur = null; return false; }
  const ev = vmStep(machine);
  if (ev === null) { cur = null; return false; }
  animated += 1;
  cur = ev;
  curT = 0;
  if (ev.action === 'collect') bursts.push({ x: ev.to.x, y: ev.to.y, t: 0 });
  renderListing(ev.line);
  return true;
}

/* What the run amounted to. Judged by meets(), which RUNS the program against every variant
   the level declares — never by comparing it to a stored answer (quest-vm header). */
function finish() {
  finished = true;
  const verdict = meets(level, parsed);
  markDojos();
  lastOutcome = verdict.ok ? null : verdict.outcome;

  if (verdict.ok) {
    banner = 0.001;
    const many = (verdict.variants || 1) > 1;
    setStatus(many
      ? `${OUTCOME_TEXT[OUTCOME.SOLVED]} It solved all ${verdict.variants} dojos — see the marks above.`
      : OUTCOME_TEXT[OUTCOME.SOLVED], 'success');
    return;
  }

  /* A program that never stopped is told WHY it never stopped. "Is the UNTIL condition ever
     true?" is the right question only for a program that is actually travelling; for one
     with no MOVE in it, it sends the child to check something already correct. */
  lastStall = verdict.outcome === OUTCOME.FUEL ? stallReason(parsed, world) : null;
  let text = (lastStall && STALL_TEXT[lastStall])
    || OUTCOME_TEXT[verdict.outcome] || 'That did not get there.';
  if (verdict.outcome === OUTCOME.TOO_MANY_LINES) {
    text += ` Yours is ${verdict.lines} lines; the limit is ${level.lineLimit}.`;
  }
  /* A level with variants has to say WHICH dojo failed, or "it worked when I ran it" is an
     unanswerable complaint — the child watched variant 0 succeed on screen. */
  if (verdict.variant >= 0 && worlds.length > 1) {
    text += ` Dojo ${verdict.variant + 1} is the one it did not solve — click it to watch.`;
  }
  setStatus(text, 'danger');
}

function onRun() {
  if (!prepare()) return;
  machine = createMachine(parsed.ast, world);
  bursts = [];
  banner = 0;
  finished = false;
  autoRun = true;
  animated = 0;
  budget = animationPlan(parsed, world).budget;
  setStatus('Running...', 'primary');
  if (!advance()) finish();
}

function onStep() {
  if (!machine || finished) {
    if (!prepare()) return;
    machine = createMachine(parsed.ast, world);
    bursts = [];
    banner = 0;
    finished = false;
    animated = 0;
  }
  /* Step has no budget: the child is pressing the button, so nobody is being made to wait.
     The budget exists to stop an UNATTENDED run, not to limit what can be examined by hand. */
  budget = Infinity;
  autoRun = false;
  if (!advance()) finish();
  else setStatus(`Line ${cur.line}${describe(cur)}`, 'primary');
}

// A short plain-language gloss of the event, so Step teaches rather than just moving.
function describe(ev) {
  switch (ev.action) {
    case 'move': return ' — walked one tile.';
    case 'bump': return ' — a wall. The ninja did not move.';
    case 'turn': return ` — now facing ${['east', 'south', 'west', 'north'][ev.facingTo]}.`;
    case 'collect': return ' — scroll collected.';
    case 'collectNothing': return ' — nothing here to collect.';
    case 'test': return ev.taken ? ' — the test was true.' : ' — the test was false.';
    case 'loop': return ' — the loop starts here.';
    default: return '';
  }
}

/* ---- the frame loop -------------------------------------------------------------------- */

let last = 0;
function frame(now) {
  const dt = last ? Math.min(60, now - last) : 16;
  last = now;
  phase += dt / 1000;

  if (banner > 0 && banner < 1) banner = Math.min(1, banner + dt / 400);

  for (const b of bursts) b.t += dt / 420;
  bursts = bursts.filter((b) => b.t < 1);

  if (cur) {
    curT += dt / (DUR[cur.action] || 200);
    if (curT >= 1) {
      curT = 0;
      const wasBump = cur.action === 'bump';
      cur = null;
      if (autoRun) {
        if (!advance()) { autoRun = false; finish(); }
      } else if (wasBump) {
        draw();
      }
    }
  }

  draw();
  requestAnimationFrame(frame);
}

/* ---- init ------------------------------------------------------------------------------ */

function init() {
  grade = Number(param('grade'));
  if (!isValidGrade(grade)) { location.replace('index.html'); return; }
  // Same floor guard as quest.js: the tile is not offered below MIN_GRADE.
  if (grade < MIN_GRADE) { location.replace(`pages/topics.html?grade=${grade}`); return; }

  level = levelBySlug(param('level'));
  if (!level) { location.replace(`pages/quest.html?grade=${grade}`); return; }

  el('nn-level-name').textContent = level.name;
  el('nn-level-icon').className = `fas ${level.icon} me-2`;
  el('nn-back-quest').href = `pages/quest.html?grade=${grade}`;
  el('nn-goal').textContent = level.goal;

  const limits = [`at most ${level.lineLimit} lines of code`];
  if (level.actionLimit) limits.push(`at most ${level.actionLimit} moves, turns and collects`);
  el('nn-limits').textContent = `Solve it in ${limits.join(', and ')}. Nothing is scored.`;

  el('nn-code').placeholder = 'One command per line.\nIndent what belongs inside a REPEAT or an IF.';

  /* Every dojo the level declares. The one on the stage starts as the first, and for a level
     with variants the child can put any of them up — which is what makes the goal's "all
     three dojos" a thing on screen rather than an assertion. */
  worlds = worldsFor(level);
  variant = 0;
  world = worlds[0];
  sizeStage();
  renderDojos();

  el('nn-run').addEventListener('click', onRun);
  el('nn-step').addEventListener('click', onStep);
  el('nn-reset').addEventListener('click', () => {
    resetWorld();
    clearMessages();
    clearDojoMarks();
    hintsShown = 0;
    lastOutcome = null;
    lastStall = null;
    el('nn-hint-label').textContent = 'Hint';
    setStatus('Back to the start.', 'muted');
  });
  el('nn-hint').addEventListener('click', showHint);

  // Editing invalidates a finished run, so the board goes back to the start rather than
  // leaving a stale "solved" banner over a program that no longer says that.
  el('nn-code').addEventListener('input', () => {
    if (machine || banner > 0) { resetWorld(); setStatus('', 'muted'); }
    clearDojoMarks();
  });

  resetWorld();
  setStatus('Write a program, then press Run.', 'muted');
  requestAnimationFrame(frame);
}

document.addEventListener('DOMContentLoaded', () => {
  if (el('nn-quest-play')) init();
});

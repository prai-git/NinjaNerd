/* Quest virtual machine — world state, a stepping interpreter, and the goal check.
   Prompt 22, step 2.

   NO IMPORTS, for the same reason as quest-lang.js: Node cannot `import()` an https:// URL,
   so anything that needs real unit tests lives in an import-free sibling (CLAUDE.md §2).
   There is no `eval` here and no canvas — the player wires this to the screen.

   WHY A STEPPING INTERPRETER RATHER THAN A RECURSIVE WALK. Three reasons, all load-bearing:
     - the teaching is watching ONE line run at a time, so execution has to be suspendable;
     - a wrong `UNTIL` condition is the likeliest first bug a child writes, and it must stop
       with an explanation rather than hang the tab — hence the fuel budget;
     - the same machine drives the animation AND the goal check, so what the child sees and
       what the lesson says about it cannot disagree.

   THE LAST POINT IS THE REPO'S OWN RULE, not a new one. DesignLesson.meets()
   (app/static/electrical-design/design/lesson.js:113) says it exactly:

       "Checked by RUNNING it against the electronics ... never by comparing it to a stored
        'right answer', because there is more than one right answer and a child who finds a
        different one is not wrong."

   So `meets()` below runs the child's program against the world. There is no expected
   program text anywhere in this module. */

/* Facing is an index into DX/DY so a turn is arithmetic rather than a lookup table:
   0 = east, 1 = south, 2 = west, 3 = north. Right is +1, left is -1, both mod 4. */
export const FACINGS = ['east', 'south', 'west', 'north'];
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

/* The fuel budget. A program that never satisfies its UNTIL must stop and SAY SO; without
   this the browser tab freezes and the child learns nothing except that the page is broken.
   2000 is far above any real solution — the longest reference solution runs about 40 steps. */
export const MAX_STEPS = 2000;

/* ---- the world ------------------------------------------------------------------------- */

/* Grid characters. Kept as one table so the level data and the renderer agree about what a
   cell means without either one hardcoding a letter. */
export const CELL = { FLOOR: '.', WALL: '#', SCROLL: 'S', START: 'N' };

/* Build a world from an array of equal-length strings. `N` is where the ninja starts (and is
   floor underneath), `S` is a scroll (also floor). Anything not recognised is treated as wall,
   which fails loudly in the tests rather than silently letting a typo become walkable. */
export function createWorld(rows, startFacing = 0) {
  const h = rows.length;
  const w = h > 0 ? rows[0].length : 0;
  let start = null;
  const scrolls = [];
  const walls = [];

  for (let y = 0; y < h; y++) {
    if (rows[y].length !== w) {
      throw new Error(`row ${y} is ${rows[y].length} wide, expected ${w}`);
    }
    for (let x = 0; x < w; x++) {
      const c = rows[y][x];
      if (c === CELL.START) start = { x, y };
      else if (c === CELL.SCROLL) scrolls.push({ x, y });
      else if (c !== CELL.FLOOR) walls.push({ x, y });
    }
  }
  if (!start) throw new Error('world has no start cell (N)');
  if (scrolls.length === 0) throw new Error('world has no scroll (S)');

  const wallSet = new Set(walls.map((p) => `${p.x},${p.y}`));
  return {
    w, h, rows: [...rows], start: { ...start, facing: startFacing },
    scrolls, isWall: (x, y) => x < 0 || y < 0 || x >= w || y >= h || wallSet.has(`${x},${y}`),
  };
}

/* ---- the machine ----------------------------------------------------------------------- */

/* Execution state. `stack` holds one frame per block being executed, which is what makes the
   interpreter suspendable: step() does a bounded amount of work and returns.

   Frame kinds:
     block        — a plain list of statements (an IF branch, or the program itself)
     repeatTimes  — the same list, `remaining` more passes to go
     repeatUntil  — the same list, re-tested AFTER each pass (see step()) */
export function createMachine(ast, world) {
  return {
    world,
    x: world.start.x,
    y: world.start.y,
    facing: world.start.facing,
    collected: [],
    stack: [{ kind: 'block', body: (ast && ast.body) || [], i: 0 }],
    steps: 0,       // lines executed — what the fuel budget counts
    actions: 0,     // MOVE / TURN / COLLECT only — what a level's actionLimit counts
    bumps: 0,
    halted: null,   // null | 'fuel'
    done: false,
  };
}

// Is there a scroll under the ninja that has not been picked up?
function scrollHere(m) {
  return m.world.scrolls.some((s) => s.x === m.x && s.y === m.y)
    && !m.collected.some((s) => s.x === m.x && s.y === m.y);
}

/* The wall sensors. All three are the same lookup at a different quarter-turn from the
   facing, so they are one helper rather than three near-copies: a copy is how two of them
   end up disagreeing after a later edit.

   `turns` is clockwise quarter-turns from the way the ninja faces — 0 ahead, 1 right,
   3 left — matching the TURN RIGHT / TURN LEFT arithmetic in `step()` below, which is
   `(facing + 1) % 4` and `(facing + 3) % 4`. Sharing the convention is deliberate: if
   "right" ever means something different here than it does to TURN, the child is taught a
   lie that no amount of testing elsewhere would catch. */
function wallAt(m, turns) {
  const f = (m.facing + turns) % 4;
  return m.world.isWall(m.x + DX[f], m.y + DY[f]);
}

const wallAhead = (m) => wallAt(m, 0);
const wallRight = (m) => wallAt(m, 1);
const wallLeft = (m) => wallAt(m, 3);

/* Evaluate a condition. Exported because both the machine and the tests need it, and because
   a sensor that disagreed with the renderer would be the worst defect this topic could ship. */
export function evaluate(cond, m) {
  if (!cond) return false;
  /* NOT / AND / OR arrived with prompt 23 step 2, so a condition is a TREE, not one sensor.
     Operators first: a node carries `op`, a leaf carries `type`, and the two never overlap.

     AND and OR short-circuit because `&&` and `||` do. Here that is invisible — a sensor only
     reads the board and changes nothing — but it is what Python does, and the Programming
     topic teaches it as a visible fact (§5d "Combining Tests"). Writing it the other way would
     make this file disagree with the lesson that explains it. */
  if (cond.op === 'not') return !evaluate(cond.operand, m);
  if (cond.op === 'and') return evaluate(cond.left, m) && evaluate(cond.right, m);
  if (cond.op === 'or') return evaluate(cond.left, m) || evaluate(cond.right, m);
  if (cond.type === 'wallAhead') return wallAhead(m);
  if (cond.type === 'wallLeft') return wallLeft(m);
  if (cond.type === 'wallRight') return wallRight(m);
  if (cond.type === 'scrollHere') return scrollHere(m);
  return false;
}

export function allCollected(m) {
  return m.collected.length === m.world.scrolls.length;
}

/* Run exactly one statement, or one loop/branch decision, and return what happened.

   Returns null when the program has finished or halted. Otherwise an event the player can
   animate: the line that ran, what it did, and where the ninja was before and after. The
   before/after pair is what lets the renderer ease between tiles instead of teleporting. */
export function step(m) {
  if (m.done || m.halted) return null;

  if (m.steps >= MAX_STEPS) {
    m.halted = 'fuel';
    return null;
  }

  // Unwind any finished frames first, re-testing loops as we go.
  for (;;) {
    if (m.stack.length === 0) { m.done = true; return null; }
    const top = m.stack[m.stack.length - 1];
    if (top.i < top.body.length) break;

    if (top.kind === 'repeatTimes') {
      top.remaining -= 1;
      if (top.remaining > 0) { top.i = 0; continue; }
      m.stack.pop();
      continue;
    }
    if (top.kind === 'repeatUntil') {
      /* The test runs AFTER the body, which is the whole difference the Programming topic's
         loops lesson teaches: a repeat-until always runs at least once. Counting it as a step
         matters too, or a loop whose condition never comes true would spin without spending
         fuel and still hang the tab. */
      m.steps += 1;
      if (m.steps >= MAX_STEPS) { m.halted = 'fuel'; return null; }
      if (evaluate(top.cond, m)) { m.stack.pop(); continue; }
      top.i = 0;
      continue;
    }
    m.stack.pop();
  }

  const frame = m.stack[m.stack.length - 1];
  const stmt = frame.body[frame.i];
  frame.i += 1;
  m.steps += 1;

  const from = { x: m.x, y: m.y };
  const facingFrom = m.facing;

  switch (stmt.type) {
    case 'move': {
      m.actions += 1;
      const nx = m.x + DX[m.facing];
      const ny = m.y + DY[m.facing];
      if (m.world.isWall(nx, ny)) {
        /* A blocked move is NOT an error and NOT a failure — nothing in Quest is failed. The
           ninja simply does not move, and the player says so. Reporting it as a crash would
           punish the exact experiment ("what happens if I walk into a wall?") that teaches
           a child what IS WALL AHEAD is for. */
        m.bumps += 1;
        return { line: stmt.line, action: 'bump', from, to: from, facingFrom, facingTo: m.facing };
      }
      m.x = nx;
      m.y = ny;
      return { line: stmt.line, action: 'move', from, to: { x: nx, y: ny }, facingFrom, facingTo: m.facing };
    }

    case 'turn': {
      m.actions += 1;
      m.facing = (m.facing + (stmt.dir === 'right' ? 1 : 3)) % 4;
      return { line: stmt.line, action: 'turn', from, to: from, facingFrom, facingTo: m.facing };
    }

    case 'collect': {
      m.actions += 1;
      if (!scrollHere(m)) {
        // Honest again: collecting nothing is not an error, it just achieves nothing.
        return { line: stmt.line, action: 'collectNothing', from, to: from, facingFrom, facingTo: m.facing };
      }
      m.collected.push({ x: m.x, y: m.y });
      return { line: stmt.line, action: 'collect', from, to: from, facingFrom, facingTo: m.facing };
    }

    case 'repeatTimes': {
      /* Zero times means the body never runs — the case the loops lesson exists to show. The
         frame is simply not pushed, so there is nothing to unwind. */
      if (stmt.count > 0) {
        m.stack.push({ kind: 'repeatTimes', body: stmt.body, i: 0, remaining: stmt.count });
      }
      return { line: stmt.line, action: 'loop', from, to: from, facingFrom, facingTo: m.facing };
    }

    case 'repeatUntil':
      m.stack.push({ kind: 'repeatUntil', body: stmt.body, i: 0, cond: stmt.cond });
      return { line: stmt.line, action: 'loop', from, to: from, facingFrom, facingTo: m.facing };

    case 'if': {
      const taken = evaluate(stmt.cond, m);
      const branch = taken ? stmt.body : stmt.orelse;
      if (branch && branch.length > 0) {
        m.stack.push({ kind: 'block', body: branch, i: 0 });
      }
      return {
        line: stmt.line, action: 'test', taken,
        from, to: from, facingFrom, facingTo: m.facing,
      };
    }

    default:
      return { line: stmt.line, action: 'nothing', from, to: from, facingFrom, facingTo: m.facing };
  }
}

/* Run a program to completion with no animation. Both the goal check and the tests use this,
   so neither can drift from what the child watches happen. */
export function run(ast, world, maxSteps = MAX_STEPS) {
  const m = createMachine(ast, world);
  let guard = 0;
  while (!m.done && !m.halted && guard <= maxSteps + 10) {
    if (step(m) === null) break;
    guard += 1;
  }
  return m;
}

/* ---- WHY a program never stopped -------------------------------------------------------

   The owner wrote this, which is an honest first attempt at The Shifting Dojo:

       Repeat
         if is wall ahead then
           turn right
       until is scroll here
       collect

   and reported "it seems like something is crashing, the character does not move". The
   character not moving was CORRECT — the program contains no MOVE. The defect is that Quest
   never said so. It answered "The program never stopped. Is the UNTIL condition ever true?",
   which points at the UNTIL — and the UNTIL was fine. The loop body was the problem, and a
   child sent to check a condition that is already correct has been sent the wrong way.

   The reason is derived from WHAT ACTUALLY RAN, never from reading the text for a MOVE
   keyword: a program can contain MOVE on a line that never executes, and telling such a child
   "you have no MOVE" would be a second wrong answer. Running it is also what §5e requires of
   the goal check, for the same reason — there is more than one right program. */
export const STALL = {
  NO_ACTION: 'noAction',   // nothing the ninja can do ever ran
  NO_MOVE: 'noMove',       // it turned or tried, but never actually travelled
  UNTIL: 'untilNeverTrue', // it did move, and the condition still never came true
};

export function stallReason(parsed, world) {
  if (!parsed || !parsed.ok) return null;
  const m = createMachine(parsed.ast, world);
  let moved = 0;
  let acted = 0;
  let guard = 0;
  while (guard <= MAX_STEPS + 10) {
    const ev = step(m);
    if (ev === null) break;
    guard += 1;
    if (ev.action === 'move') moved += 1;
    if (ev.action === 'move' || ev.action === 'turn' || ev.action === 'collect') acted += 1;
  }
  if (m.halted !== 'fuel') return null;
  if (acted === 0) return STALL.NO_ACTION;
  if (moved === 0) return STALL.NO_MOVE;
  return STALL.UNTIL;
}

/* ---- how long the player will animate a program ----------------------------------------

   THIS LIVES HERE, in the pure module, BECAUSE OF A DEFECT THAT LIVED IN THE OTHER ONE.

   The owner wrote a program with no MOVE in it:

       Repeat
         if is wall ahead then
           turn right
       until is scroll here
       collect

   It is an honest first attempt and it never terminates — nothing moves, so IS SCROLL HERE is
   never true. The VM handles that correctly: it emits one loop event and 1000 tests, halts on
   fuel, and `meets` reports OUTCOME.FUEL. What the owner saw was the ninja standing still with
   the status reading "Running..." — because the PLAYER animates every event the VM emits, and
   1001 events at the durations below is TWO MINUTES AND TWENTY SECONDS. CLAUDE.md §5e promises
   this case "must stop with 'The program never stopped...' rather than freeze the tab"; the VM
   kept that promise in microseconds and the player broke it in minutes.

   The durations were in quest-play.js, which is a page module Node cannot load (CLAUDE.md §2)
   — so the single number that turns 1001 steps into 140 seconds sat in the one file the suite
   cannot execute. Moving the table here is the fix for the MISS, not just for the bug: the
   cost of watching a program is now something a test can assert in seconds.

   Both budgets are measured, not chosen. Across every program in test/fixtures — the three
   reference solutions on all five boards, plus every authored wrong program:
     - the longest a legitimate run goes WITHOUT the world changing is 7 events (eighteen bare
       MOVEs on The Long Hall, which bumps the end wall six times and then collects nothing);
     - the most events a legitimate run emits is 38 (Five Scrolls, 8.2 seconds).
   PREVIEW_EVENTS is ~3x the first and ANIM_EVENTS ~5x the second. */
export const EVENT_MS = {
  move: 260, turn: 200, collect: 340, bump: 240, test: 140, loop: 140,
  collectNothing: 200, nothing: 100, default: 200,
};

// How much of a program that never stops the child is shown before being told so.
export const PREVIEW_EVENTS = 24;

// A backstop for everything else, so no program can hold the stage indefinitely.
export const ANIM_EVENTS = 200;

/* Decide, BEFORE animating a single frame, how much of this program is worth watching.

   Running it headlessly first costs microseconds and is the same `run` the goal check already
   uses, so the player never has to discover mid-animation that it is watching an infinite
   loop. A program that spins by TURNING changes the world on every step, so no amount of
   watching for "nothing happened" would catch it — asking the VM is what works for every
   shape of spin rather than for the common one. */
export function animationPlan(parsed, world) {
  if (!parsed || !parsed.ok) return { nonTerminating: false, budget: ANIM_EVENTS };
  const m = run(parsed.ast, world);
  const nonTerminating = m.halted === 'fuel';
  return { nonTerminating, budget: nonTerminating ? PREVIEW_EVENTS : ANIM_EVENTS };
}

/* What watching this program actually costs, in events and in milliseconds. The player paces
   itself by the same plan, so this is the child's experience and not a model of it. */
export function animationCost(parsed, world) {
  const plan = animationPlan(parsed, world);
  if (!parsed || !parsed.ok) return { events: 0, ms: 0, nonTerminating: false };
  const m = createMachine(parsed.ast, world);
  let events = 0;
  let ms = 0;
  while (events < plan.budget) {
    const ev = step(m);
    if (ev === null) break;
    events += 1;
    ms += EVENT_MS[ev.action] === undefined ? EVENT_MS.default : EVENT_MS[ev.action];
  }
  return { events, ms, nonTerminating: plan.nonTerminating };
}

/* ---- the goal -------------------------------------------------------------------------- */

/* Why a program did not solve a level. One place, so the status line, the tests and the
   first hint all describe the same outcome in the same words. */
export const OUTCOME = {
  SOLVED: 'solved',
  EMPTY: 'empty',
  TOO_MANY_LINES: 'tooManyLines',
  TOO_MANY_ACTIONS: 'tooManyActions',
  FUEL: 'fuel',
  NOT_ALL_SCROLLS: 'notAllScrolls',
};

/* Judge one world. Separated from meets() so a level with variants reuses it unchanged. */
export function judge(ast, world, level) {
  const m = run(ast, world);
  if (m.halted === 'fuel') return { outcome: OUTCOME.FUEL, machine: m };
  if (level && level.actionLimit && m.actions > level.actionLimit) {
    return { outcome: OUTCOME.TOO_MANY_ACTIONS, machine: m };
  }
  if (!allCollected(m)) return { outcome: OUTCOME.NOT_ALL_SCROLLS, machine: m };
  return { outcome: OUTCOME.SOLVED, machine: m };
}

/* Does this program solve this level?

   `parsed` is quest-lang's result, passed in rather than imported — keeping this module
   import-free is what makes it unit-testable (see the header).

   EVERY VARIANT MUST SOLVE. A level that declares three dojos is asking for a program that
   works without knowing the shape, which is the whole reason variants exist: it is what stops
   a child counting tiles and hardcoding `REPEAT 5 TIMES / MOVE`. */
export function meets(level, parsed) {
  if (!parsed || !parsed.ok) return { ok: false, outcome: OUTCOME.EMPTY, variant: -1 };
  if (parsed.lineCount === 0) return { ok: false, outcome: OUTCOME.EMPTY, variant: -1 };
  if (parsed.lineCount > level.lineLimit) {
    return { ok: false, outcome: OUTCOME.TOO_MANY_LINES, variant: -1, lines: parsed.lineCount };
  }

  const grids = worldsFor(level);
  for (let v = 0; v < grids.length; v++) {
    const res = judge(parsed.ast, grids[v], level);
    if (res.outcome !== OUTCOME.SOLVED) {
      return { ok: false, outcome: res.outcome, variant: v, machine: res.machine };
    }
  }
  return { ok: true, outcome: OUTCOME.SOLVED, variant: -1, variants: grids.length };
}

/* The same judgement, but reported PER VARIANT rather than stopping at the first failure.

   Added 2026-11-21 because the owner read "one program that works in all three dojos" on a
   screen showing ONE dojo and asked, reasonably, "what three?". `meets` is a verdict; the
   player needs a row of three results it can show, so the sentence stops being a claim and
   becomes something the child watched happen.

   Purely additive — `meets` is untouched and still short-circuits, because a verdict wants
   the FIRST reason it failed and this wants all of them. */
export function judgeAll(level, parsed) {
  const worlds = worldsFor(level);
  const blank = (outcome) => ({
    ok: false, outcome, lines: parsed && parsed.ok ? parsed.lineCount : 0,
    results: worlds.map(() => ({ ok: false, outcome })),
  });

  if (!parsed || !parsed.ok || parsed.lineCount === 0) return blank(OUTCOME.EMPTY);
  if (parsed.lineCount > level.lineLimit) return blank(OUTCOME.TOO_MANY_LINES);

  const results = worlds.map((w) => {
    const r = judge(parsed.ast, w, level);
    return { ok: r.outcome === OUTCOME.SOLVED, outcome: r.outcome };
  });
  const bad = results.find((r) => !r.ok);
  return {
    ok: !bad,
    outcome: bad ? bad.outcome : OUTCOME.SOLVED,
    lines: parsed.lineCount,
    results,
  };
}

/* The widest board the game declares, across every level and every variant.

   The renderer needs it to pick ONE tile size for the whole game (draw.js `uniformTile`), and
   it has to come from the manifest rather than a number typed into the renderer — otherwise a
   level added with a wider board silently makes its own tiles smaller than everything else,
   which is the defect the uniform tile exists to remove. */
export function widestBoard(levels) {
  let widest = 1;
  for (const level of levels) {
    for (const world of worldsFor(level)) widest = Math.max(widest, world.w);
  }
  return widest;
}

/* Every world a level is judged against. A level without `variants` is judged on its one
   grid; the shape is the same either way so nothing downstream needs to know which it is. */
export function worldsFor(level) {
  const grids = level.variants && level.variants.length > 0 ? level.variants : [level.grid];
  return grids.map((rows) => createWorld(rows, level.startFacing || 0));
}

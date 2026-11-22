/* Quest — step 1: the language (tokenizer, parser, diagnostics).

   Every test here EXECUTES app/js/quest-lang.js. The 2026-10-30 audit recorded in
   .claude/skills/fix-or-ferment/reference/baseline.md is why: 46% of this suite's assertions
   are `assert.match` against file text, and mutation testing showed that inverting
   practice.js scoring so every correct answer is marked wrong passed all 357 tests. Source
   regexes are used below for exactly two things, both genuine static facts — that the module
   has no imports, and that it contains no `eval`.

   THE DIAGNOSTICS ARE A DELIVERABLE, NOT ERROR HANDLING (prompt 22 §3). A quest whose typo
   says "parse error at line 3" is worse than no quest, so the strict-grammar tests assert the
   offending word is actually named, not merely that parsing failed. `found` carries it as the
   child spelled it, which is what makes that assertable. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  lexLine, lexProgram, countLines, suggest, parse,
} from '../app/js/quest-lang.js';

const SRC = readFileSync(new URL('../app/js/quest-lang.js', import.meta.url), 'utf8');

// Parse and assert success, returning the body — most tests care about the AST, not the wrapper.
function body(source) {
  const res = parse(source);
  assert.equal(res.ok, true, `expected a clean parse, got: ${JSON.stringify(res.errors)}`);
  return res.ast.body;
}

// Parse and assert failure, returning the errors.
function errors(source) {
  const res = parse(source);
  assert.equal(res.ok, false, 'expected this to be rejected, but it parsed');
  return res.errors;
}

/* Did any diagnostic name this word? The prompt's requirement is that the parser names what
   it did not understand, so this is the assertion that actually tests the requirement. */
function names(errs, word) {
  return errs.some((e) => e.found === word || (e.message && e.message.includes(`\`${word}\``)));
}

/* ---- the module's structural promises ------------------------------------------------- */

test('quest-lang.js is import-free so Node can unit-test it', () => {
  // CLAUDE.md §2: Node cannot import() an https:// URL, so testable logic lives in a sibling
  // that imports nothing. A single import here would make this whole file unloadable.
  assert.equal(/^\s*import\s/m.test(SRC), false, 'quest-lang.js must not import anything');
});

test('quest-lang.js contains no eval and no Function constructor', () => {
  // prompt 22 §3: a stepping interpreter, never eval. This module only produces an AST.
  assert.equal(/\beval\s*\(/.test(SRC), false);
  assert.equal(/\bnew\s+Function\b/.test(SRC), false);
});

/* ---- lexing ---------------------------------------------------------------------------- */

test('lexLine measures indent, splits words, and keeps the original spelling', () => {
  const { indent, words } = lexLine('   turn Left');
  assert.equal(indent, 3);
  assert.deepEqual(words.map((w) => w.text), ['turn', 'Left']);
  assert.deepEqual(words.map((w) => w.up), ['TURN', 'LEFT']);
});

test('lexLine expands a tab rather than rejecting it', () => {
  // A child who presses Tab has not made a mistake worth a diagnostic.
  assert.equal(lexLine('\tMOVE').indent, 2);
  assert.equal(lexLine('\t\tMOVE').indent, 4);
});

test('lexLine drops a trailing comment but keeps the code before it', () => {
  const { words } = lexLine('MOVE # walk one tile');
  assert.deepEqual(words.map((w) => w.up), ['MOVE']);
});

test('lexProgram drops blank and comment-only lines and numbers the rest from source', () => {
  const entries = lexProgram('\n# a note\nMOVE\n\n  COLLECT\n');
  assert.deepEqual(entries.map((e) => e.line), [3, 5]);
  assert.deepEqual(entries.map((e) => e.indent), [0, 2]);
});

test('countLines counts code lines only — blanks and comments are free', () => {
  assert.equal(countLines('MOVE\n\n# thinking\nCOLLECT\n'), 2);
  assert.equal(countLines(''), 0);
  assert.equal(countLines('REPEAT 3 TIMES\n  MOVE\nCOLLECT'), 3);
});

/* ---- the canonical forms --------------------------------------------------------------- */

test('the four commands parse to their statements', () => {
  assert.deepEqual(body('MOVE'), [{ type: 'move', line: 1 }]);
  assert.deepEqual(body('COLLECT'), [{ type: 'collect', line: 1 }]);
  assert.deepEqual(body('TURN LEFT'), [{ type: 'turn', dir: 'left', line: 1 }]);
  assert.deepEqual(body('TURN RIGHT'), [{ type: 'turn', dir: 'right', line: 1 }]);
});

test('an empty program is valid and produces no statements', () => {
  // The VM reports "nothing to run"; refusing to parse it would be the wrong layer.
  const res = parse('');
  assert.equal(res.ok, true);
  assert.deepEqual(res.ast.body, []);
  assert.equal(res.lineCount, 0);
});

test('a program of only blank lines and comments is valid and empty', () => {
  const res = parse('\n\n# nothing yet\n\n');
  assert.equal(res.ok, true);
  assert.deepEqual(res.ast.body, []);
});

test('case is irrelevant — lower, upper and mixed all parse the same', () => {
  const expect = [{ type: 'turn', dir: 'left', line: 1 }];
  assert.deepEqual(body('turn left'), expect);
  assert.deepEqual(body('TURN LEFT'), expect);
  assert.deepEqual(body('Turn Left'), expect);
});

test('leading whitespace on a lone statement is tolerated, not structural', () => {
  // prompt 22 §3 promises `  MOVE` parses. Indentation only means something RELATIVE to an
  // enclosing header, which is what lets both promises hold at once.
  assert.deepEqual(body('   MOVE'), [{ type: 'move', line: 1 }]);
  assert.deepEqual(body('  MOVE\n  COLLECT').length, 2);
});

test('extra spaces between words are tolerated', () => {
  assert.deepEqual(body('TURN     RIGHT'), [{ type: 'turn', dir: 'right', line: 1 }]);
});

test('REPEAT n TIMES parses with its body nested under it', () => {
  const ast = body('REPEAT 5 TIMES\n  MOVE\n  COLLECT');
  assert.equal(ast.length, 1);
  assert.equal(ast[0].type, 'repeatTimes');
  assert.equal(ast[0].count, 5);
  assert.deepEqual(ast[0].body.map((s) => s.type), ['move', 'collect']);
});

test('REPEAT 0 TIMES is legal — a counting loop may run zero times', () => {
  // The zero-iteration case is the whole point of the Programming topic's loops lesson, so
  // the grammar must not quietly forbid it.
  const ast = body('REPEAT 0 TIMES\n  MOVE');
  assert.equal(ast[0].count, 0);
});

test('REPEAT ... UNTIL parses with UNTIL lined up with its REPEAT', () => {
  // Shape taken verbatim from app/static/programming/loops/lesson.js:280-283.
  const ast = body('REPEAT\n  MOVE\nUNTIL IS SCROLL HERE');
  assert.equal(ast.length, 1);
  assert.equal(ast[0].type, 'repeatUntil');
  assert.deepEqual(ast[0].cond, { type: 'scrollHere' });
  assert.deepEqual(ast[0].body.map((s) => s.type), ['move']);
  assert.equal(ast[0].untilLine, 3);
});

test('IF ... THEN parses with no ELSE', () => {
  const ast = body('IF IS WALL AHEAD THEN\n  TURN RIGHT');
  assert.equal(ast[0].type, 'if');
  assert.deepEqual(ast[0].cond, { type: 'wallAhead' });
  assert.deepEqual(ast[0].body.map((s) => s.type), ['turn']);
  assert.equal(ast[0].orelse, null);
});

test('IF ... THEN / ELSE parses both branches', () => {
  const ast = body('IF IS WALL AHEAD THEN\n  TURN RIGHT\nELSE\n  MOVE');
  assert.equal(ast[0].type, 'if');
  assert.deepEqual(ast[0].body.map((s) => s.type), ['turn']);
  assert.deepEqual(ast[0].orelse.map((s) => s.type), ['move']);
});

test('both sensors parse in both places they can appear', () => {
  assert.deepEqual(body('IF IS SCROLL HERE THEN\n  COLLECT')[0].cond, { type: 'scrollHere' });
  assert.deepEqual(body('REPEAT\n  MOVE\nUNTIL IS WALL AHEAD')[0].cond, { type: 'wallAhead' });
});

test('the level 3 wall-follower parses — nesting works at depth, not just at top level', () => {
  /* This is the program level 3 is designed to need, and it exercises every shape at once:
     an IF/ELSE nested inside a REPEAT...UNTIL. A grammar that works at top level and
     misbehaves one level in would pass every test above and fail the actual quest. */
  const ast = body([
    'REPEAT',
    '  IF IS WALL AHEAD THEN',
    '    TURN RIGHT',
    '  ELSE',
    '    MOVE',
    'UNTIL IS SCROLL HERE',
    'COLLECT',
  ].join('\n'));

  assert.equal(ast.length, 2);
  assert.equal(ast[0].type, 'repeatUntil');
  assert.deepEqual(ast[0].cond, { type: 'scrollHere' });
  const inner = ast[0].body;
  assert.equal(inner.length, 1);
  assert.equal(inner[0].type, 'if');
  assert.deepEqual(inner[0].body.map((s) => s.type), ['turn']);
  assert.deepEqual(inner[0].orelse.map((s) => s.type), ['move']);
  assert.equal(ast[1].type, 'collect');
});

test('a loop nested inside a loop keeps both bodies', () => {
  const ast = body('REPEAT 3 TIMES\n  REPEAT 2 TIMES\n    MOVE\n  TURN LEFT');
  assert.equal(ast[0].count, 3);
  assert.equal(ast[0].body[0].type, 'repeatTimes');
  assert.equal(ast[0].body[0].count, 2);
  assert.deepEqual(ast[0].body[0].body.map((s) => s.type), ['move']);
  assert.equal(ast[0].body[1].type, 'turn');
});

test('lineCount on a valid program counts the UNTIL line too', () => {
  // "Solve it in 6 lines" has to mean the same thing to the child and to the checker.
  const res = parse('REPEAT\n  MOVE\nUNTIL IS SCROLL HERE\nCOLLECT');
  assert.equal(res.ok, true);
  assert.equal(res.lineCount, 4);
});

/* ---- strict grammar: the diagnostics must NAME the offending word --------------------- */

test('MOVE 3 is rejected and points at REPEAT 3 TIMES', () => {
  const errs = errors('MOVE 3');
  assert.equal(errs.length, 1);
  assert.equal(errs[0].found, '3');
  assert.equal(errs[0].line, 1);
  assert.match(errs[0].message, /REPEAT 3 TIMES/);
  assert.match(errs[0].message, /one tile/);
});

test('MOVE 3 STEPS names both words it did not understand', () => {
  const errs = errors('MOVE 3 STEPS');
  assert.equal(errs.length, 1);
  assert.match(errs[0].message, /`3`/);
  assert.match(errs[0].message, /`STEPS`/);
});

test('a filler word is diagnosed, never silently accepted', () => {
  // Owner decision: no synonym table, no filler-word tolerance.
  const errs = errors('move forward');
  assert.equal(errs.length, 1);
  assert.equal(errs[0].found, 'forward');
  assert.match(errs[0].message, /`forward`/);
});

test('COLLECT and TURN also reject trailing words, naming them', () => {
  assert.equal(errors('COLLECT the scroll')[0].found, 'the');
  assert(names(errors('TURN LEFT NOW'), 'NOW'));
});

test('a misspelled command suggests the real one', () => {
  assert.match(errors('MOVEE')[0].message, /Did you mean `MOVE`\?/);
  assert.match(errors('COLECT')[0].message, /Did you mean `COLLECT`\?/);
  assert.match(errors('REPET 3 TIMES')[0].message, /Did you mean `REPEAT`\?/);
});

test('a word that is not a near-miss is reported without a bogus suggestion', () => {
  const errs = errors('JUMP');
  assert.equal(errs[0].found, 'JUMP');
  assert.match(errs[0].message, /I do not know the word `JUMP`/);
  assert.equal(/Did you mean/.test(errs[0].message), false);
});

test('suggest() only fires for genuine near-misses', () => {
  assert.equal(suggest('MOVEE'), 'MOVE');
  assert.equal(suggest('TRUN'), 'TURN');
  assert.equal(suggest('JUMP'), null);
  assert.equal(suggest('BANANA'), null);
});

test('TURN with no direction says which directions exist', () => {
  const errs = errors('TURN');
  assert.equal(errs[0].found, 'TURN');
  assert.match(errs[0].message, /TURN LEFT/);
  assert.match(errs[0].message, /TURN RIGHT/);
});

test('TURN with a direction that is not left or right names it', () => {
  const errs = errors('TURN UP');
  assert.equal(errs[0].found, 'UP');
  assert.match(errs[0].message, /not a direction/);
});

/* ---- strict grammar: the loop shapes --------------------------------------------------- */

test('REPEAT WHILE is pointed at the Quest spellings rather than accepted', () => {
  /* The Programming topic spells its counting loop `REPEAT WHILE <cond>`
     (loops/lesson.js:274). Quest spells it `REPEAT n TIMES` — a flagged divergence, so a
     child arriving with the topic's spelling must be told where to go, not told "parse error". */
  const errs = errors('REPEAT WHILE IS WALL AHEAD\n  MOVE');
  assert(names(errs, 'WHILE'));
  assert(errs.some((e) => /REPEAT 5 TIMES/.test(e.message) && /UNTIL/.test(e.message)));
});

test('REPEAT without TIMES says what is missing', () => {
  const errs = errors('REPEAT 5\n  MOVE');
  assert(errs.some((e) => /needs `TIMES`/.test(e.message) || /REPEAT 5 TIMES/.test(e.message)));
});

test('REPEAT with a non-number names the word', () => {
  const errs = errors('REPEAT lots TIMES\n  MOVE');
  assert(names(errs, 'lots'));
});

test('REPEAT with the wrong tail word names it', () => {
  const errs = errors('REPEAT 5 TURNS\n  MOVE');
  assert(names(errs, 'TURNS'));
});

test('a negative repeat count is refused', () => {
  const errs = errors('REPEAT -1 TIMES\n  MOVE');
  assert(errs.some((e) => /negative/.test(e.message)));
});

test('REPEAT with no UNTIL is told it needs one', () => {
  const errs = errors('REPEAT\n  MOVE');
  assert(errs.some((e) => /UNTIL/.test(e.message) && /when to stop/.test(e.message)));
});

test('UNTIL indented inside the block is corrected rather than silently accepted', () => {
  const errs = errors('REPEAT\n  MOVE\n  UNTIL IS SCROLL HERE');
  assert(errs.some((e) => /lined up/.test(e.message)));
});

test('a bare UNTIL with no REPEAT is diagnosed', () => {
  const errs = errors('UNTIL IS SCROLL HERE');
  assert(errs.some((e) => /UNTIL/.test(e.message)));
});

/* ---- strict grammar: conditions -------------------------------------------------------- */

test('a condition missing its IS is shown the full sensor', () => {
  const errs = errors('IF WALL AHEAD THEN\n  MOVE');
  assert(names(errs, 'WALL'));
  assert(errs.some((e) => /IS WALL AHEAD/.test(e.message)));
});

test('a truncated sensor is completed rather than rejected generically', () => {
  const errs = errors('IF IS WALL THEN\n  MOVE');
  assert(names(errs, 'WALL'));
  assert(errs.some((e) => /not finished/.test(e.message) && /IS WALL AHEAD/.test(e.message)));
});

test('an unknown sensor names the thing that cannot be tested', () => {
  const errs = errors('IF IS DOOR HERE THEN\n  MOVE');
  assert(names(errs, 'DOOR'));
  assert(errs.some((e) => /wall or a scroll/.test(e.message)));
});

test('IS on its own is diagnosed, and THEN is not blamed for it', () => {
  /* REGRESSION. parseCondition used to scan to the end of the line, so on `IF IS THEN` it
     read `THEN` as a failed sensor word and emitted "Did you mean `THEN`?" to a child who
     had typed exactly that. A condition is bounded by its closing keyword. */
  const errs = errors('IF IS THEN\n  MOVE');
  assert(errs.some((e) => /`IS` on its own/.test(e.message)));
  assert(errs.some((e) => /IS WALL AHEAD/.test(e.message) && /IS SCROLL HERE/.test(e.message)));
  for (const e of errs) {
    assert.equal(/Did you mean `THEN`/.test(e.message), false, 'must not suggest the word just typed');
  }
});

test('no diagnostic ever suggests the word the child actually typed', () => {
  /* A word at distance 0 is a keyword in the wrong place, not a typo. Suggesting it back
     makes the parser look broken, which is the opposite of what these messages are for. */
  for (const known of ['THEN', 'TIMES', 'ELSE', 'UNTIL', 'LEFT', 'HERE', 'WALL']) {
    assert.equal(suggest(known), null, `${known} is a known word and must not be suggested`);
  }
});

test('a transposed typo is suggested — plain Levenshtein missed these', () => {
  /* REGRESSION. `TRUN` -> `TURN` is a transposition, which plain Levenshtein scores as 2
     edits and the four-letter threshold then rejected. Damerau counts it as 1. Fixing the
     metric was the right move; widening the threshold would have offered `HERE` for `MOVE`. */
  assert.equal(suggest('TRUN'), 'TURN');
  assert.equal(suggest('MVOE'), 'MOVE');
  assert.equal(suggest('TEHN'), 'THEN');
  assert.match(errors('TRUN LEFT')[0].message, /Did you mean `TURN`\?/);
});

test('a keyword used as a statement is told it cannot start a line, not that it is unknown', () => {
  // `TIMES` is a word the grammar knows perfectly well; calling it unknown would be false.
  const errs = errors('TIMES');
  assert.equal(errs[0].found, 'TIMES');
  assert.match(errs[0].message, /cannot start a line/);
  assert.equal(/I do not know the word/.test(errs[0].message), false);
  assert.match(errs[0].message, /MOVE/);
});

test('IF with no condition at all says what a test looks like', () => {
  const errs = errors('IF THEN\n  MOVE');
  assert(errs.some((e) => /IS WALL AHEAD|IS SCROLL HERE/.test(e.message)));
});

test('IF without THEN is told THEN is missing, not that its test is bad', () => {
  /* Order matters here: reading the condition first and the THEN second would report a
     perfectly good `IS WALL AHEAD` as the problem. */
  const errs = errors('IF IS WALL AHEAD\n  MOVE');
  assert(errs.some((e) => /needs `THEN`/.test(e.message)));
});

test('a statement crammed after THEN is moved to the next line, not accepted', () => {
  const errs = errors('IF IS WALL AHEAD THEN MOVE');
  assert(names(errs, 'MOVE'));
  assert(errs.some((e) => /next line/.test(e.message)));
});

test('ELSE with anything after it is diagnosed', () => {
  const errs = errors('IF IS WALL AHEAD THEN\n  TURN LEFT\nELSE MOVE');
  assert(names(errs, 'MOVE'));
  assert(errs.some((e) => /no test of its own/.test(e.message)));
});

test('ELSE with no IF above it is diagnosed', () => {
  const errs = errors('MOVE\nELSE\n  COLLECT');
  assert(errs.some((e) => /after an `IF`/.test(e.message)));
});

/* ---- strict grammar: block structure --------------------------------------------------- */

test('a block header with nothing under it is diagnosed, per shape', () => {
  assert(errors('REPEAT 3 TIMES').some((e) => /no lines under it/.test(e.message)));
  assert(errors('IF IS WALL AHEAD THEN').some((e) => /no lines under it/.test(e.message)));
  assert(errors('IF IS WALL AHEAD THEN\n  MOVE\nELSE')
    .some((e) => /`ELSE` has no lines under it/.test(e.message)));
});

test('a line indented out of step with its block is named', () => {
  const errs = errors('REPEAT 2 TIMES\n  MOVE\n   COLLECT');
  assert(errs.some((e) => e.line === 3 && /indented differently/.test(e.message)));
});

/* ---- reporting behaviour --------------------------------------------------------------- */

test('every error is reported, not just the first, and in source order', () => {
  // A program with two typos should not need two runs to find them.
  const errs = errors('MOVEE\nTURN UP\nJUMP');
  assert(errs.length >= 3);
  assert.deepEqual(errs.map((e) => e.line), [...errs.map((e) => e.line)].sort((a, b) => a - b));
  assert(names(errs, 'MOVEE'));
  assert(names(errs, 'UP'));
  assert(names(errs, 'JUMP'));
});

test('a rejected program still reports its line count', () => {
  const res = parse('MOVEE\nMOVE');
  assert.equal(res.ok, false);
  assert.equal(res.lineCount, 2);
});

test('every diagnostic carries a usable line number and a non-empty message', () => {
  /* A diagnostic with no line cannot be shown next to the offending line, and the whole
     design of this module rests on the child being able to see where to look. */
  const samples = [
    'MOVE 3', 'move forward', 'JUMP', 'TURN', 'TURN UP', 'REPEAT 5\n  MOVE',
    'REPEAT lots TIMES\n  MOVE', 'REPEAT\n  MOVE', 'UNTIL IS SCROLL HERE',
    'IF WALL AHEAD THEN\n  MOVE', 'IF IS WALL THEN\n  MOVE', 'IF IS DOOR HERE THEN\n  MOVE',
    'IF IS WALL AHEAD\n  MOVE', 'IF IS WALL AHEAD THEN MOVE', 'ELSE\n  MOVE',
    'REPEAT 3 TIMES', 'REPEAT 2 TIMES\n  MOVE\n   COLLECT', 'COLLECT now',
  ];
  for (const src of samples) {
    const errs = errors(src);
    for (const e of errs) {
      assert.equal(Number.isInteger(e.line), true, `no line number for: ${src}`);
      assert(e.line >= 1, `line number out of range for: ${src}`);
      assert.equal(typeof e.message, 'string');
      assert(e.message.length > 0, `empty message for: ${src}`);
    }
  }
});

test('no diagnostic is the bare word "error" — they explain, they do not label', () => {
  const samples = ['MOVE 3', 'JUMP', 'TURN UP', 'IF IS DOOR HERE THEN\n  MOVE'];
  for (const src of samples) {
    for (const e of errors(src)) {
      assert.equal(/^(parse )?error/i.test(e.message), false, `bare error label for: ${src}`);
      assert(e.message.length > 20, `message too terse to teach: ${e.message}`);
    }
  }
});

test('parse tolerates null and undefined rather than throwing', () => {
  // The player hands this whatever is in the textarea; an empty editor must not crash it.
  assert.equal(parse(null).ok, true);
  assert.equal(parse(undefined).ok, true);
});

/* ======================================================================================
   STEPS 2-6: the virtual machine, the levels, the renderer, the pages and the tile.

   Same rule as above — these execute the implementation. The geometry sweep at the end is
   the §4 §V battery from /fix-or-ferment, run over a state space DERIVED from the level
   manifests and the solution fixtures rather than a hand-written list of frames. CLAUDE.md
   §5d records what a hand-written list costs: eleven defects through suites of 21, 27 and
   33 tests, because the states under test covered about 3% of what the manifests declared.
   ====================================================================================== */

import {
  createWorld, createMachine, step as vmStep, run, evaluate, allCollected,
  judge, meets, worldsFor, OUTCOME, MAX_STEPS, FACINGS,
  judgeAll, animationPlan, animationCost, EVENT_MS, PREVIEW_EVENTS, ANIM_EVENTS, widestBoard,
  stallReason, STALL,
} from '../app/js/quest-vm.js';
import {
  LEVELS, MIN_GRADE, levelBySlug, OUTCOME_TEXT, OUTCOME_NUDGE, STALL_TEXT, STALL_NUDGE,
} from '../app/js/quest-data.js';
import {
  fit, project, facingVec, drawFrame, wallCells, layout, gameTile, tileForActor,
  boardsThatFit, actorUnit, NINJA, ACTOR_BODY_PX, ACTOR_FILL, HOP, SCROLL_R,
  STAGE_W, C as QC, TILT, WALL_LOW, WALL_TALL,
} from '../app/static/quest/draw.js';
import { recorder, LAYOUT_INVARIANTS } from './helpers/lesson-harness.js';
import { SOLUTIONS, DOJO_HARDCODED } from './fixtures/quest-solutions.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/* Strip comments before scanning source for a promise. CLAUDE.md §5d: a mutation deleting
   `&topic=programming` from a link PASSED, because the regex matched the header comment that
   explained the parameter. A comment documenting a promise must not be able to satisfy it. */
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/* ---- the world ------------------------------------------------------------------------- */

test('createWorld reads the start, the scrolls and the walls out of a grid', () => {
  const w = createWorld(['N.S', '###'], 0);
  assert.equal(w.w, 3);
  assert.equal(w.h, 2);
  assert.deepEqual(w.start, { x: 0, y: 0, facing: 0 });
  assert.deepEqual(w.scrolls, [{ x: 2, y: 0 }]);
  assert.equal(w.isWall(0, 1), true);
  assert.equal(w.isWall(1, 0), false);
});

test('out of bounds counts as wall in every direction', () => {
  const w = createWorld(['N.S'], 0);
  assert.equal(w.isWall(-1, 0), true);
  assert.equal(w.isWall(3, 0), true);
  assert.equal(w.isWall(0, -1), true);
  assert.equal(w.isWall(0, 1), true);
});

test('createWorld refuses a malformed grid instead of drawing nonsense', () => {
  // A ragged grid would make isWall() silently wrong for half the board.
  assert.throws(() => createWorld(['N..', '##'], 0), /wide/);
  assert.throws(() => createWorld(['...'], 0), /no start/);
  assert.throws(() => createWorld(['N..'], 0), /no scroll/);
});

/* ---- the commands ---------------------------------------------------------------------- */

const machineOn = (rows, src) => {
  const p = parse(src);
  assert.equal(p.ok, true, `fixture program failed to parse: ${JSON.stringify(p.errors)}`);
  return run(p.ast, createWorld(rows, 0));
};

test('MOVE walks one tile in the direction the ninja faces', () => {
  const m = machineOn(['N..S'], 'MOVE');
  assert.equal(m.x, 1);
  assert.equal(m.y, 0);
  assert.equal(m.bumps, 0);
});

test('MOVE into a wall does not move and is not an error', () => {
  /* Nothing in Quest is failed (owner, 2026-11-21), and punishing "what happens if I walk
     into a wall?" would punish the experiment that teaches what IS WALL AHEAD is for. */
  const m = machineOn(['NS'], 'MOVE\nMOVE\nMOVE');
  assert.equal(m.x, 1);
  assert.equal(m.bumps, 2);
  assert.equal(m.halted, null);
});

test('TURN RIGHT and TURN LEFT walk the facings in opposite directions', () => {
  assert.equal(FACINGS[machineOn(['NS'], 'TURN RIGHT').facing], 'south');
  assert.equal(FACINGS[machineOn(['NS'], 'TURN LEFT').facing], 'north');
  assert.equal(FACINGS[machineOn(['NS'], 'TURN RIGHT\nTURN RIGHT').facing], 'west');
  assert.equal(FACINGS[machineOn(['NS'], 'TURN LEFT\nTURN LEFT\nTURN LEFT\nTURN LEFT').facing], 'east');
});

test('a turn is four right turns back to where it started', () => {
  const m = machineOn(['NS'], 'TURN RIGHT\nTURN RIGHT\nTURN RIGHT\nTURN RIGHT');
  assert.equal(m.facing, 0);
});

test('COLLECT picks up the scroll underfoot, once', () => {
  const m = machineOn(['NS'], 'MOVE\nCOLLECT\nCOLLECT');
  assert.equal(m.collected.length, 1);
  assert.equal(allCollected(m), true);
});

test('COLLECT on an empty tile achieves nothing and is not an error', () => {
  const m = machineOn(['N.S'], 'COLLECT');
  assert.equal(m.collected.length, 0);
  assert.equal(m.halted, null);
});

/* ---- the sensors ----------------------------------------------------------------------- */

test('IS WALL AHEAD looks at the tile directly in front, not around the ninja', () => {
  const w = createWorld(['N.#', '...', '..S'], 0);
  const m = createMachine({ type: 'program', body: [] }, w);
  assert.equal(evaluate({ type: 'wallAhead' }, m), false);  // (1,0) is floor
  m.x = 1;
  assert.equal(evaluate({ type: 'wallAhead' }, m), true);   // (2,0) is wall
  m.facing = 1;
  assert.equal(evaluate({ type: 'wallAhead' }, m), false);  // (1,1) is floor
});

test('IS SCROLL HERE is false once the scroll has been collected', () => {
  const w = createWorld(['NS'], 0);
  const p = parse('MOVE');
  const m = run(p.ast, w);
  assert.equal(evaluate({ type: 'scrollHere' }, m), true);
  m.collected.push({ x: 1, y: 0 });
  assert.equal(evaluate({ type: 'scrollHere' }, m), false);
});

/* ---- loop and branch semantics --------------------------------------------------------- */

test('REPEAT n TIMES runs the body exactly n times', () => {
  assert.equal(machineOn(['N.........S'], 'REPEAT 4 TIMES\n  MOVE').x, 4);
  assert.equal(machineOn(['N.........S'], 'REPEAT 1 TIMES\n  MOVE').x, 1);
});

test('REPEAT 0 TIMES runs the body ZERO times — the whole point of a counting loop', () => {
  const m = machineOn(['N....S'], 'REPEAT 0 TIMES\n  MOVE');
  assert.equal(m.x, 0);
  assert.equal(m.actions, 0);
});

test('REPEAT ... UNTIL always runs at least once, because it tests AFTER the body', () => {
  /* The one-pass difference between the two loop shapes IS the Programming topic's loops
     lesson, so it has to be asserted with a condition that is ALREADY TRUE at entry —
     otherwise a loop that tested first would still run the body and the test would pass
     either way. That was the first version of this test (`IS SCROLL HERE` with the ninja
     standing next to the scroll rather than on it), and a mutation moving the test before
     the body passed it.

     A cell cannot be both `N` and `S`, so "already true at entry" has to come from the other
     sensor: a wall directly ahead of the start. */
  const m = machineOn(['N#S'], 'REPEAT\n  TURN LEFT\nUNTIL IS WALL AHEAD');
  assert.equal(m.actions, 1, 'the body must run exactly once before the first test');
});

test('REPEAT ... UNTIL stops as soon as the test becomes true', () => {
  const m = machineOn(['N..S..'], 'REPEAT\n  MOVE\nUNTIL IS SCROLL HERE');
  assert.equal(m.x, 3);
  assert.equal(m.halted, null);
});

test('IF runs its body only when the test holds, and ELSE only when it does not', () => {
  // Scroll underfoot: the IF branch runs and the ELSE does not.
  const a = machineOn(['SN..'], 'TURN RIGHT\nTURN RIGHT\nMOVE\nIF IS SCROLL HERE THEN\n  COLLECT\nELSE\n  MOVE');
  assert.equal(a.collected.length, 1);
  assert.equal(a.x, 0);

  // No scroll underfoot: the ELSE branch runs.
  const b = machineOn(['N..S'], 'IF IS SCROLL HERE THEN\n  COLLECT\nELSE\n  MOVE');
  assert.equal(b.collected.length, 0);
  assert.equal(b.x, 1);
});

test('an IF with no ELSE simply does nothing when the test is false', () => {
  const m = machineOn(['N..S'], 'IF IS SCROLL HERE THEN\n  COLLECT');
  assert.equal(m.collected.length, 0);
  assert.equal(m.actions, 0);
});

test('nesting works at depth — an IF inside a loop runs per iteration', () => {
  // Five scrolls in a row of gaps: only the IF makes this collect all of them.
  const m = machineOn(['N.S.S.S.S.S'], 'REPEAT 11 TIMES\n  IF IS SCROLL HERE THEN\n    COLLECT\n  MOVE');
  assert.equal(m.collected.length, 5);
});

/* ---- fuel ------------------------------------------------------------------------------ */

test('a loop whose condition never comes true halts on fuel instead of hanging', () => {
  /* The likeliest first bug a child writes. Without this the tab freezes and they learn
     only that the page is broken. */
  const m = machineOn(['N...S'], 'REPEAT\n  TURN LEFT\nUNTIL IS SCROLL HERE');
  assert.equal(m.halted, 'fuel');
  assert(m.steps >= MAX_STEPS - 2, `halted after only ${m.steps} steps`);
});

test('a loop that bumps a wall for ever also halts on fuel', () => {
  const m = machineOn(['N.#..S'], 'REPEAT\n  MOVE\nUNTIL IS SCROLL HERE');
  assert.equal(m.halted, 'fuel');
});

test('the repeat-until test itself spends fuel', () => {
  // A body that is empty of actions must still be bounded, or the guard has a hole in it.
  const m = machineOn(['N...S'], 'REPEAT\n  IF IS SCROLL HERE THEN\n    COLLECT\nUNTIL IS WALL AHEAD');
  assert(m.halted === 'fuel' || m.done, 'an actionless loop must terminate one way or another');
});

/* ---- action counting ------------------------------------------------------------------- */

test('actions count MOVE, TURN and COLLECT — never tests or loop headers', () => {
  /* This is what makes level 2's lesson real, so it has to count the right things. A test
     that counted the IF would make the thoughtful program look as wasteful as the blind one. */
  const m = machineOn(['N.S'], 'REPEAT 2 TIMES\n  IF IS SCROLL HERE THEN\n    COLLECT\n  MOVE');
  assert.equal(m.actions, 2, 'two MOVEs and no collect (no scroll on tiles 0 or 1)');
  assert(m.steps > m.actions, 'steps must also count the loop and the tests');
});

/* ---- every level is solvable, and discriminates ---------------------------------------- */

test('every level has the fields the player and the checker need', () => {
  for (const lv of LEVELS) {
    assert.equal(typeof lv.slug, 'string');
    assert.equal(typeof lv.name, 'string');
    assert.equal(typeof lv.goal, 'string');
    assert.equal(typeof lv.teaches, 'string');
    assert(Number.isInteger(lv.lineLimit) && lv.lineLimit > 0, `${lv.slug} lineLimit`);
    assert(Array.isArray(lv.grid) && lv.grid.length > 0, `${lv.slug} grid`);
    assert.equal(lv.hints.length, 3, `${lv.slug} must have exactly three hints`);
    assert.equal(levelBySlug(lv.slug), lv);
    // The grid must build — a typo in a wall row would otherwise surface as a 404-free blank.
    assert.doesNotThrow(() => worldsFor(lv), `${lv.slug} worlds`);
  }
});

test('EVERY level is solvable by its reference solution, in EVERY variant', () => {
  /* The defect this exists to prevent is shipping an unsolvable level — CLAUDE.md §6's "19
     unanswerable questions" in a new costume. A reference solution that is never executed
     is not a verified solution. */
  for (const lv of LEVELS) {
    const fixture = SOLUTIONS[lv.slug];
    assert(fixture, `no reference solution for ${lv.slug}`);
    const p = parse(fixture.solution);
    assert.equal(p.ok, true, `${lv.slug} solution does not parse: ${JSON.stringify(p.errors)}`);
    assert(p.lineCount <= lv.lineLimit,
      `${lv.slug} solution is ${p.lineCount} lines, over its own limit of ${lv.lineLimit}`);

    const worlds = worldsFor(lv);
    worlds.forEach((w, i) => {
      const res = judge(p.ast, w, lv);
      assert.equal(res.outcome, OUTCOME.SOLVED,
        `${lv.slug} variant ${i}: ${res.outcome} (collected ${res.machine.collected.length}/${w.scrolls.length})`);
    });

    const verdict = meets(lv, p);
    assert.equal(verdict.ok, true, `${lv.slug} meets() says ${verdict.outcome}`);
  }
});

test('every level REFUSES the wrong programs, for the stated reason', () => {
  // A level that accepts everything teaches nothing, so the refusals are asserted too.
  for (const lv of LEVELS) {
    for (const wrong of SOLUTIONS[lv.slug].wrong) {
      const p = parse(wrong.src);
      assert.equal(p.ok, true, `${lv.slug} fixture does not parse: ${wrong.src}`);
      const verdict = meets(lv, p);
      assert.equal(verdict.ok, false, `${lv.slug} accepted a wrong program: ${wrong.src}`);
      assert.equal(verdict.outcome, wrong.why,
        `${lv.slug}: expected ${wrong.why}, got ${verdict.outcome} for ${JSON.stringify(wrong.src)}`);
    }
  }
});

test('an empty program solves nothing', () => {
  for (const lv of LEVELS) {
    assert.equal(meets(lv, parse('')).ok, false);
    assert.equal(meets(lv, parse('')).outcome, OUTCOME.EMPTY);
    assert.equal(meets(lv, parse('# just thinking')).outcome, OUTCOME.EMPTY);
  }
});

test('a program that does not parse never counts as solved', () => {
  for (const lv of LEVELS) {
    assert.equal(meets(lv, parse('MOVE 3 STEPS')).ok, false);
  }
});

test('level 1 cannot be brute-forced one MOVE per line inside the limit', () => {
  /* This is the whole reason MOVE takes no argument and the level declares a line limit. If
     this assertion ever passes the other way, the level has stopped teaching loops. */
  const lv = levelBySlug('long-hall');
  const brute = [...Array(12).fill('MOVE'), 'TURN RIGHT', ...Array(6).fill('MOVE'), 'COLLECT'];
  const p = parse(brute.join('\n'));
  assert.equal(p.ok, true);
  // It WOULD reach the scroll...
  assert.equal(judge(p.ast, worldsFor(lv)[0], lv).outcome, OUTCOME.SOLVED);
  // ...but it does not fit, so the loop is the only way through.
  assert(p.lineCount > lv.lineLimit, `brute force is ${p.lineCount} lines`);
  assert.equal(meets(lv, p).outcome, OUTCOME.TOO_MANY_LINES);
});

test('level 2 cannot be solved by COLLECTing on every tile', () => {
  /* The action limit is what makes "the child must test IS SCROLL HERE" true rather than
     merely preferred. Without it this program is 3 lines, inside the line limit, and
     collects every scroll — so the IF the level teaches would be optional. */
  const lv = levelBySlug('five-scrolls');
  const blind = parse('REPEAT 16 TIMES\n  COLLECT\n  MOVE');
  assert.equal(blind.ok, true);
  assert(blind.lineCount <= lv.lineLimit, 'the blind program does fit the line limit');
  const w = worldsFor(lv)[0];
  const m = run(blind.ast, w);
  assert.equal(allCollected(m), true, 'and it does collect every scroll');
  assert(m.actions > lv.actionLimit, `but it costs ${m.actions} actions, over ${lv.actionLimit}`);
  assert.equal(meets(lv, blind).outcome, OUTCOME.TOO_MANY_ACTIONS);

  // The thoughtful program fits comfortably.
  const good = parse(SOLUTIONS['five-scrolls'].solution);
  assert(run(good.ast, w).actions <= lv.actionLimit);
});

test('level 3 variants defeat a hardcoded program — which is why they exist', () => {
  const lv = levelBySlug('shifting-dojo');
  const worlds = worldsFor(lv);
  assert(worlds.length >= 3, 'the shifting dojo must declare at least three dojos');

  const p = parse(DOJO_HARDCODED);
  assert.equal(p.ok, true);
  assert(p.lineCount <= lv.lineLimit, 'the hardcoded program fits the line limit');
  // It solves the one on screen...
  assert.equal(judge(p.ast, worlds[0], lv).outcome, OUTCOME.SOLVED);
  // ...and fails every other one, so meets() refuses it.
  const failures = worlds.slice(1)
    .filter((w) => judge(p.ast, w, lv).outcome !== OUTCOME.SOLVED);
  assert.equal(failures.length, worlds.length - 1,
    'a tile-counting program must fail every dojo except the one it was written for');
  assert.equal(meets(lv, p).ok, false);
});

test('level 3 variants are genuinely different shapes, not relabelled copies', () => {
  // Three identical dojos would pass every other test here and teach nothing.
  const lv = levelBySlug('shifting-dojo');
  const shapes = new Set(lv.variants.map((rows) => rows.join('|')));
  assert.equal(shapes.size, lv.variants.length, 'two dojo variants are identical');
  const dims = new Set(worldsFor(lv).map((w) => `${w.w}x${w.h}`));
  assert(dims.size >= 2, 'the dojos must differ in size, or counting steps would still work');
});

/* ---- hints ----------------------------------------------------------------------------- */

test('every hint is non-empty and the first is a question, not an instruction', () => {
  for (const lv of LEVELS) {
    for (const h of lv.hints) {
      assert.equal(typeof h, 'string');
      assert(h.trim().length > 25, `hint too terse on ${lv.slug}: ${h}`);
    }
    assert.match(lv.hints[0], /\?/, `${lv.slug}'s first hint should ask, not tell`);
  }
});

test('NO hint is a runnable solution — there is no bottom-out hint', () => {
  /* Research on hint systems names the "bottom-out hint" as the specific failure: a child
     clicks straight through to the answer and learns less than with no hints at all. So the
     deepest hint is the SHAPE with the specifics blanked, and it must not parse into a
     program that solves the level. */
  for (const lv of LEVELS) {
    for (const [i, h] of lv.hints.entries()) {
      const p = parse(h);
      if (p.ok) {
        assert.equal(meets(lv, p).ok, false,
          `${lv.slug} hint ${i + 1} is a working solution — that is a bottom-out hint`);
      }
      // The deepest hint carries blanks precisely so it cannot be pasted and run.
      if (i === lv.hints.length - 1) {
        assert.match(h, /_/, `${lv.slug}'s last hint should be a shape with blanks`);
      }
    }
  }
});

test('every outcome the VM can report has copy, and the nudges are a subset', () => {
  // A missing string would render the status line blank at exactly the wrong moment.
  for (const key of Object.values(OUTCOME)) {
    assert.equal(typeof OUTCOME_TEXT[key], 'string', `no OUTCOME_TEXT for ${key}`);
    assert(OUTCOME_TEXT[key].length > 10, `OUTCOME_TEXT.${key} is too terse`);
  }
  for (const key of Object.keys(OUTCOME_NUDGE)) {
    assert(Object.values(OUTCOME).includes(key), `OUTCOME_NUDGE has unknown key ${key}`);
  }
});

/* ---- the promises Quest shares with its sibling topics --------------------------------- */

const QUEST_SOURCES = [
  'app/js/quest-data.js', 'app/js/quest-lang.js', 'app/js/quest-vm.js',
  'app/js/quest.js', 'app/js/quest-play.js', 'app/static/quest/draw.js',
];

test('Quest writes NOTHING — no Firestore, no localStorage, no storage of any kind', () => {
  /* Owner decision, asked and answered twice (2026-11-21). Asserted the way
     test_programming.test.js asserts it, with comments stripped first so a comment
     DOCUMENTING the promise cannot satisfy it. */
  for (const path of QUEST_SOURCES) {
    const src = stripComments(read(path));
    for (const banned of [
      'localStorage', 'sessionStorage', 'indexedDB', 'document.cookie',
      'firestore', 'firebase', 'setDoc', 'addDoc', 'updateDoc', 'writeBatch',
      'collection(', 'doc(', 'increment(',
    ]) {
      assert.equal(src.includes(banned), false, `${path} must not reference ${banned}`);
    }
  }
});

test('Quest requires no login, like Games and the three animation topics', () => {
  for (const path of QUEST_SOURCES) {
    const src = stripComments(read(path));
    assert.equal(/requireLogin/.test(src), false, `${path} must not gate on login`);
  }
});

test('Quest does not touch the subtopic taxonomy', () => {
  /* Comments stripped first. quest-data.js names subtopics-data.js in the comment that
     RECORDS this very promise, so scanning the raw text fails on the documentation of the
     thing being verified — §5d's trap in reverse, and the same fix. */
  for (const path of QUEST_SOURCES) {
    assert.equal(/subtopics-data/.test(stripComments(read(path))), false,
      `${path} must not import the taxonomy`);
  }
  /* And the taxonomy itself must carry no Quest entry. Matched on the level slugs and the
     module name rather than on "quest", because `quest` is a substring of `questions` and
     that file is full of the word — the first version of this assertion failed for that
     reason alone, which would have been a false alarm standing in for a real guard. */
  const taxonomy = read('app/js/subtopics-data.js');
  for (const lv of LEVELS) {
    assert.equal(taxonomy.includes(lv.slug), false, `the taxonomy mentions ${lv.slug}`);
  }
  assert.equal(/quest-data|quest-vm|quest-lang/.test(taxonomy), false);
});

test('nothing in Quest is scored, timed or failed', () => {
  for (const path of QUEST_SOURCES) {
    const src = stripComments(read(path));
    assert.equal(/\bscore\b|\bsetInterval\b|\bgameOver\b/i.test(src), false,
      `${path} introduces scoring, a timer or a game-over`);
  }
});

test('MIN_GRADE is 6, is a floor, and topics.js reads the constant rather than a literal', () => {
  assert.equal(MIN_GRADE, 6);
  const topics = read('app/js/topics.js');
  assert.match(topics, /import \{ MIN_GRADE as QUEST_MIN_GRADE \} from '\.\/quest-data\.js'/);
  assert.match(stripComments(topics), /grade >= QUEST_MIN_GRADE/);
  // A hardcoded 6 would stop the tile appearing at any grade added above it.
  assert.equal(/grade >= 6\b/.test(stripComments(topics)), false);
});

test('the tile is offered from grade 6 up and never below', () => {
  /* topics.js exports nothing and wraps everything in a DOMContentLoaded closure, so this
     asserts the GUARD rather than the render — and the guards in quest.js and quest-play.js
     are what actually refuse a hand-typed URL. */
  for (const path of ['app/js/quest.js', 'app/js/quest-play.js']) {
    const src = stripComments(read(path));
    assert.match(src, /grade < MIN_GRADE/, `${path} must refuse a grade below the floor`);
    assert.match(src, /isValidGrade/, `${path} must validate the grade at all`);
  }
});

test('every Quest path is relative — no root-absolute path under app/', () => {
  // CLAUDE.md §10. test_base_path.test.js walks all of app/; this names Quest's files so a
  // failure points at the right place.
  for (const path of [...QUEST_SOURCES, 'app/pages/quest.html', 'app/pages/quest-play.html']) {
    const src = read(path);
    assert.equal(/(href|src)="\//.test(src), false, `${path} has a root-absolute attribute`);
    assert.equal(/['"]\/pages\//.test(src), false, `${path} has a root-absolute page path`);
  }
});

test('both Quest pages carry a <base> tag before any link or script', () => {
  for (const page of ['app/pages/quest.html', 'app/pages/quest-play.html']) {
    const src = read(page);
    const base = src.indexOf('<base href="../" />');
    assert(base > 0, `${page} has no <base> tag`);
    const firstLink = Math.min(
      ...[src.indexOf('<link'), src.indexOf('<script')].filter((i) => i > 0),
    );
    assert(base < firstLink, `${page} declares <base> after its first link/script`);
  }
});

test('the level list and the player reference each other and nothing stale', () => {
  assert.match(stripComments(read('app/js/quest.js')), /pages\/quest-play\.html\?level=/);
  assert.match(stripComments(read('app/js/quest-play.js')), /pages\/quest\.html\?grade=/);
  assert.match(stripComments(read('app/js/topics.js')), /pages\/quest\.html\?grade=/);
});

test('quest-vm.js is import-free and has no eval', () => {
  const src = read('app/js/quest-vm.js');
  assert.equal(/^\s*import\s/m.test(src), false);
  assert.equal(/\beval\s*\(/.test(src), false);
  assert.equal(/\bnew\s+Function\b/.test(src), false);
});

test('the goal is judged by RUNNING the program, never by matching expected text', () => {
  /* The rule DesignLesson.meets() states in app/static/electrical-design/design/lesson.js:113
     — there is more than one right answer. A stored answer string anywhere in the VM would
     mean a child who solved it differently was told they were wrong. */
  const src = stripComments(read('app/js/quest-vm.js'));
  for (const kw of ['MOVE', 'COLLECT', 'TURN', 'REPEAT', 'UNTIL']) {
    assert.equal(src.includes(`'${kw}`), false, `quest-vm.js contains the literal ${kw}`);
  }
  // And a different-but-correct program must be accepted.
  const lv = levelBySlug('long-hall');
  const alternative = parse('REPEAT 12 TIMES\n  MOVE\nTURN LEFT\nTURN LEFT\nTURN LEFT\nREPEAT 6 TIMES\n  MOVE\nCOLLECT');
  assert.equal(alternative.ok, true);
  // Three left turns equal one right turn: same path, more lines — refused on LENGTH only.
  assert.equal(meets(lv, alternative).outcome, OUTCOME.TOO_MANY_LINES);
  assert.equal(judge(alternative.ast, worldsFor(lv)[0], lv).outcome, OUTCOME.SOLVED);
});

/* ---- the renderer: geometry, swept ----------------------------------------------------- */

/* The stage is NOT a fixed canvas any more, and these tests must not pretend it is: ONE tile
   size serves the whole game and each board gets the canvas it needs at that tile, exactly as
   quest-play.js does it. A fixed figure here would be measuring a stage nobody renders — the
   mistake that let `0.52 * view.tw` keep passing while measuring nothing. */
const GAME_TILE = gameTile();
const stageOf = (gw, gh) => layout(GAME_TILE, gw, gh);

test('fit() keeps every level inside the canvas with headroom for the ninja', () => {
  /* The ninja is drawn about 0.8 tiles ABOVE its tile centre, and canvas clips in silence —
     a board sized to its tiles alone decapitates the character on row 0 with no error. */
  for (const lv of LEVELS) {
    for (const w of worldsFor(lv)) {
      const view = stageOf(w.w, w.h);
      assert(view.tw >= 16, `${lv.slug} tiles collapsed to ${view.tw}px`);

      // The four extreme tile centres, plus the space the drawing needs around them.
      const corners = [[0, 0], [w.w - 1, 0], [0, w.h - 1], [w.w - 1, w.h - 1]]
        .map(([x, y]) => project(view, x, y));
      /* The ninja stands about 0.52tw above its tile centre and hops another 0.7th; the ring
         of wall one tile outside the board rises wallTall above its own top rail. Whichever
         is taller is what has to clear the top edge. */
      const headroom = Math.max(0.52 * view.unit + 0.7 * view.th,
        1.5 * view.th + view.wallTall);
      for (const p of corners) {
        assert(p.x - 1.5 * view.tw >= 0, `${lv.slug}: ring left edge at ${p.x - 1.5 * view.tw}`);
        assert(p.x + 1.5 * view.tw <= view.canvasW, `${lv.slug}: ring right edge at ${p.x + 1.5 * view.tw}`);
        assert(p.y - headroom >= 0, `${lv.slug}: no headroom, ninja top at ${p.y - headroom}`);
        assert(p.y + 1.5 * view.th <= view.canvasH, `${lv.slug}: board bottom at ${p.y + 1.5 * view.th}`);
      }
    }
  }
});

/* Render one frame of one level. `t` interpolates the event mid-flight, which is where an
   eased position can leave the board — a settled-position-only sweep would never look. */
function questFrame(level, variant, src, steps, t = 0) {
  const world = worldsFor(level)[variant];
  const view = stageOf(world.w, world.h);
  const parsedSrc = parse(src);
  let m = null;
  let ev = null;
  if (parsedSrc.ok) {
    m = createMachine(parsedSrc.ast, world);
    for (let i = 0; i < steps; i++) {
      const next = vmStep(m);
      if (next === null) break;
      ev = next;
    }
  }
  const facing = m ? m.facing : world.start.facing;
  let gx = m ? m.x : world.start.x;
  let gy = m ? m.y : world.start.y;
  let vec = facingVec(view, facing);
  if (ev && t > 0) {
    gx = ev.from.x + (ev.to.x - ev.from.x) * t;
    gy = ev.from.y + (ev.to.y - ev.from.y) * t;
    const a = facingVec(view, ev.facingFrom);
    const b = facingVec(view, ev.facingTo);
    vec = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
  const { ctx, ops } = recorder(view.canvasW, view.canvasH);
  drawFrame(ctx, world, view, {
    gx, gy, vec, phase: steps * 0.37,
    hop: ev && ev.action === 'collect' ? t : 0,
    bursts: ev && ev.action === 'collect' ? [{ x: ev.to.x, y: ev.to.y, t }] : [],
    collected: m ? m.collected : [],
    solvedBanner: steps > 0 && m && allCollected(m) ? Math.min(1, t + 0.5) : 0,
  });
  return { ops, W: view.canvasW, H: view.canvasH, label: `${level.slug}/v${variant}/s${steps}/t${t}` };
}

/* The state space, DERIVED from the level manifests and the solution fixtures. A new level,
   a new variant or a new fixture enlarges this automatically — which is V0's rule, and the
   reason §5d's eleven defects got through a hand-written list of 18 states. */
function questStates() {
  const out = [];
  for (const lv of LEVELS) {
    const programs = [SOLUTIONS[lv.slug].solution, ...SOLUTIONS[lv.slug].wrong.map((w) => w.src), ''];
    worldsFor(lv).forEach((_, variant) => {
      for (const src of programs) {
        for (let steps = 0; steps <= 14; steps++) {
          out.push({ lv, variant, src, steps, t: 0 });
          out.push({ lv, variant, src, steps, t: 0.5 });
        }
      }
    });
  }
  return out;
}

test('the geometry sweep visits every state the levels and fixtures declare', () => {
  const states = questStates();
  // 3 levels, 5 variants in total, 5 programs each, 15 step counts, 2 interpolation points.
  assert(states.length >= 700, `only ${states.length} states enumerated`);
  const frames = states.map((s) => questFrame(s.lv, s.variant, s.src, s.steps, s.t));
  assert.equal(frames.length, states.length);
});

for (const invariant of LAYOUT_INVARIANTS) {
  test(`renderer: ${invariant.name}`, () => {
    /* One test per invariant so a failure NAMES the defect class, exactly as
       test_programming.test.js does. Widening a tolerance to make one of these pass is
       forbidden — the drawing is what gets fixed. */
    const failures = [];
    for (const s of questStates()) {
      const frame = questFrame(s.lv, s.variant, s.src, s.steps, s.t);
      const bad = invariant.check(frame);
      if (bad.length) failures.push(`${frame.label}: ${bad.slice(0, 2).join('; ')}`);
    }
    assert.deepEqual(failures.slice(0, 6), [], `${failures.length} frames failed ${invariant.name}`);
  });
}

test('the ninja and every scroll are actually drawn, in every level', () => {
  /* I6 only proves a frame is not blank. This proves the PIECES are there: a renderer that
     drew the board and forgot the character would satisfy every invariant above. */
  for (const lv of LEVELS) {
    worldsFor(lv).forEach((world, variant) => {
      const frame = questFrame(lv, variant, '', 0, 0);
      const fills = frame.ops.filter((o) => o.op === 'fill');
      // The sash is the ninja's own colour and nothing else uses it.
      assert(fills.some((o) => o.color === '#e67e22'),
        `${lv.slug}/v${variant}: no ninja drawn`);
      // Scroll bodies.
      assert(fills.filter((o) => o.color === '#f7e4b6').length >= world.scrolls.length,
        `${lv.slug}/v${variant}: expected ${world.scrolls.length} scrolls`);
      /* Walls have depth: in the three-quarter view that means a top rail seen from above
         AND a front face seen head on. Asserted through the palette rather than by name so
         a wall drawn as one flat slab — which is what "a black cuboid" looked like — cannot
         satisfy it. */
      assert(fills.some((o) => o.color === QC.timberDark || o.color === QC.rail),
        `${lv.slug}/v${variant}: no wall top rail`);
      assert(fills.some((o) => o.color === QC.paperHi || o.color === QC.rail),
        `${lv.slug}/v${variant}: walls have no front face`);
    });
  }
});

test('a collected scroll stops being drawn', () => {
  /* Otherwise the board says the scroll is still there while the status says it was taken.

     Asserted by driving drawFrame directly rather than through questFrame, because the
     collect BURST legitimately paints the popping scroll in the scroll colour — so a frame
     taken at the moment of collection has one on screen by design. Counting those as "still
     on the board" was the first version of this test, and it was measuring the wrong thing. */
  const lv = levelBySlug('long-hall');
  const world = worldsFor(lv)[0];
  const view = stageOf(world.w, world.h);
  const scrollsDrawn = (collected) => {
    const { ctx, ops } = recorder(view.canvasW, view.canvasH);
    drawFrame(ctx, world, view, {
      gx: world.start.x, gy: world.start.y, vec: facingVec(view, 0),
      hop: 0, phase: 0, bursts: [], collected, solvedBanner: 0,
    });
    return ops.filter((o) => o.op === 'fill' && o.color === '#f7e4b6').length;
  };
  assert(scrollsDrawn([]) >= world.scrolls.length, 'scrolls should be on the board at the start');
  assert.equal(scrollsDrawn([...world.scrolls]), 0, 'a collected scroll is still drawn');
});

test('the ninja moves on screen as the program runs', () => {
  /* A renderer wired to a constant would pass every invariant. This asserts the position
     actually changes — the Quest equivalent of B1, "a control that changes nothing is a bug". */
  const lv = levelBySlug('long-hall');
  const src = SOLUTIONS['long-hall'].solution;
  const sash = (f) => {
    const o = f.ops.find((p) => p.op === 'fill' && p.color === '#e67e22');
    return o ? `${Math.round(o.x)},${Math.round(o.y)}` : 'none';
  };
  const seen = new Set();
  for (let steps = 0; steps <= 14; steps++) seen.add(sash(questFrame(lv, 0, src, steps, 0)));
  assert(seen.size >= 6, `the ninja only occupied ${seen.size} distinct positions in 15 steps`);
  assert.equal(seen.has('none'), false, 'the ninja vanished from some frame');
});

test('an eased mid-step position is still on the board', () => {
  // The interpolated frame is the one a settled-position sweep never sees.
  const lv = levelBySlug('long-hall');
  for (let steps = 1; steps <= 14; steps++) {
    for (const t of [0.25, 0.5, 0.75]) {
      const f = questFrame(lv, 0, SOLUTIONS['long-hall'].solution, steps, t);
      const outside = f.ops.filter((o) => o.x < -1 || o.y < -1
        || o.x + o.w > f.W + 1 || o.y + o.h > f.H + 1);
      assert.deepEqual(outside.map((o) => o.op), [], `step ${steps} at t=${t} draws off-canvas`);
    }
  }
});

test('the facing pointer turns with the ninja', () => {
  // Without this a child cannot tell which way TURN turned, and "why did it go that way?"
  // becomes unanswerable.
  const view = stageOf(8, 7);
  const vs = [0, 1, 2, 3].map((f) => facingVec(view, f));
  const keys = new Set(vs.map((v) => `${Math.round(v.x)},${Math.round(v.y)}`));
  assert.equal(keys.size, 4, 'two facings produce the same pointer direction');
  for (const v of vs) assert(Number.isFinite(v.x) && Number.isFinite(v.y));
});

test('fit() and the renderer keep every piece on canvas across a SWEEP of board sizes', () => {
  /* EXTENDS I1 rather than adding a one-off, per V4. The previous version of this guard
     copied 0.85 as a literal and only saw the three authored boards, every one of which has
     vertical slack above it — so deleting the headroom from fit() entirely clipped nothing
     and the mutation SURVIVED. What makes the headroom necessary is a board tall enough to
     fill the canvas, which no authored level is yet.

     So the sweep generates boards instead, renders the ninja at every corner of each, and
     judges the ACTUAL draw calls. A future level of any shape is covered before it is
     written, and "a guard narrower than the mistake it guards against is worth very little"
     (CLAUDE.md §3) stops applying here. */
  const failures = [];
  for (let gw = 2; gw <= 20; gw += 2) {
    for (let gh = 1; gh <= 20; gh += 2) {
      // A synthetic board: all floor, ninja at one corner, scroll at the opposite one.
      const rows = [];
      for (let y = 0; y < gh; y++) {
        let row = '';
        for (let x = 0; x < gw; x++) {
          if (x === 0 && y === 0) row += 'N';
          else if (x === gw - 1 && y === gh - 1) row += 'S';
          else row += '.';
        }
        rows.push(row);
      }
      const world = createWorld(rows, 0);
      const view = stageOf(gw, gh);

      // Every corner, plus a mid-hop at the topmost one — the worst case for headroom.
      const spots = [[0, 0], [gw - 1, 0], [0, gh - 1], [gw - 1, gh - 1]];
      for (const [gx, gy] of spots) {
        for (const hop of [0, 1]) {
          const { ctx, ops } = recorder(view.canvasW, view.canvasH);
          drawFrame(ctx, world, view, {
            gx, gy, vec: facingVec(view, 0), hop, phase: 1.2,
            bursts: [], collected: [], solvedBanner: 0,
          });
          const outside = ops.filter((o) => o.x < -1 || o.y < -1
            || o.x + o.w > view.canvasW + 1 || o.y + o.h > view.canvasH + 1);
          if (outside.length) {
            failures.push(`${gw}x${gh} ninja@${gx},${gy} hop=${hop}: `
              + `${outside.length} ops outside, worst y=${Math.min(...outside.map((o) => o.y)).toFixed(0)}`);
          }
        }
      }
    }
  }
  assert.deepEqual(failures.slice(0, 6), [], `${failures.length} board/position combinations draw off-canvas`);
});

test('a board that fills the canvas still leaves room for the ninja above row 0', () => {
  /* The specific thing HEADROOM buys, asserted against the renderer's own arithmetic instead
     of a number copied into the test. A square board is the case where the vertical
     centring has the least slack to hide a missing headroom. */
  const view = stageOf(14, 14);
  const top = project(view, 0, 0);
  // 1.72 * 0.3 * tw for the hood, plus the breath, plus a full hop.
  const ninjaTop = top.y - (1.755 * 0.3 * view.tw) - (view.th * 0.55);
  assert(ninjaTop >= 0, `ninja head would be drawn at y=${ninjaTop.toFixed(1)}, off the canvas`);
});

test('the ninja is EASED between tiles, not teleported', () => {
  /* The owner's headline requirement is that this not feel "old, mechanical". Eased motion
     is the single biggest contributor, and it is invisible to every other test here: a
     renderer that rounded the position to the nearest tile passed the whole battery,
     including "an eased mid-step position is still on the board" — being on the board says
     nothing about being BETWEEN the endpoints.

     This is the Quest analogue of the harness's B1, "a control that changes nothing is a
     bug": an interpolation that does not interpolate is a bug in the interpolation. */
  const lv = levelBySlug('long-hall');
  const world = worldsFor(lv)[0];
  const view = stageOf(world.w, world.h);

  // Where the sash lands for a ninja drawn at a given fractional grid position.
  const sashAt = (gx, gy) => {
    const { ctx, ops } = recorder(view.canvasW, view.canvasH);
    drawFrame(ctx, world, view, {
      gx, gy, vec: facingVec(view, 0), hop: 0, phase: 0,
      bursts: [], collected: [], solvedBanner: 0,
    });
    const o = ops.find((p) => p.op === 'fill' && p.color === '#e67e22');
    assert(o, 'the ninja was not drawn at all');
    return o.x;
  };

  const start = sashAt(0, 0);
  const end = sashAt(1, 0);
  assert(Math.abs(end - start) > 4, 'two adjacent tiles must be visibly apart');

  // Each intermediate position must be strictly between its neighbours, and distinct from
  // both endpoints — which rounding to a tile cannot satisfy.
  let prev = start;
  for (const t of [0.2, 0.4, 0.6, 0.8]) {
    const mid = sashAt(t, 0);
    assert(Math.abs(mid - start) > 1, `t=${t} is still sitting on the start tile`);
    assert(Math.abs(mid - end) > 1, `t=${t} has already snapped to the end tile`);
    assert(Math.abs(mid - prev) > 0.5, `t=${t} did not advance from the previous sample`);
    prev = mid;
  }

  // And the turn pointer must interpolate too, or a turn snaps round in one frame.
  const a = facingVec(view, 0);
  const b = facingVec(view, 1);
  const half = { x: a.x + (b.x - a.x) * 0.5, y: a.y + (b.y - a.y) * 0.5 };
  assert(Math.abs(half.x - a.x) > 1 && Math.abs(half.x - b.x) > 1,
    'a half-completed turn must point somewhere between the two facings');
});

/* ============================================================================================
   THE OWNER'S FIRST V&V, 2026-11-21. Three defects, every one of them about what the child
   SEES, and all 119 tests above passed straight through every one:

     D1  "it shows a black cuboid"          — every '#' was drawn, so 79% of The Long Hall was
                                               one unbroken dark mass of 72 touching blocks
     D2  "and a chequered walkway"          — the floor was `(x + y) % 2` between two greys
     D3  "the view should be top and front, — a 2:1 isometric camera over a CORNER, so every
          not from sideways"                  corridor ran diagonally and no face was a front
     D4  "works in all three dojos — what   — the goal named three dojos and the page drew one;
          three? I am not understanding"      the other two were declared, judged, and invisible

   §5d records the same pattern on the Programming topic and names the cause: every invariant
   in the battery asks "is anything broken?" and not one asks "is this any good?" A guard that
   cannot tell a dojo from a cuboid is not a weak guard, it is a guard pointed elsewhere. The
   four below point at the defects.
   ============================================================================================ */

test('D1: interior wall mass is culled, and no wall bordering the floor is ever missing', () => {
  /* The cuboid, in one assertion each way. Culling too little rebuilds the mass; culling too
     much springs a hole in the dojo the child can see through — and the second failure is the
     uglier one, so both directions are checked rather than just the one that was reported. */
  let best = 0;
  for (const lv of LEVELS) {
    worldsFor(lv).forEach((world, v) => {
      const drawn = wallCells(world);
      const key = (c) => `${c.x},${c.y}`;
      const set = new Set(drawn.map(key));
      const floorAt = (x, y) => !world.isWall(x, y);

      let bordering = 0;
      for (let y = -1; y <= world.h; y++) {
        for (let x = -1; x <= world.w; x++) {
          if (floorAt(x, y)) continue;
          let touches = false;
          for (let dy = -1; dy <= 1 && !touches; dy++) {
            for (let dx = -1; dx <= 1 && !touches; dx++) {
              if ((dx || dy) && floorAt(x + dx, y + dy)) touches = true;
            }
          }
          if (!touches) continue;
          bordering += 1;
          assert(set.has(`${x},${y}`),
            `${lv.slug}/v${v}: wall (${x},${y}) borders floor and is not drawn — a hole in the dojo`);
        }
      }
      for (const c of drawn) {
        let touches = false;
        for (let dy = -1; dy <= 1 && !touches; dy++) {
          for (let dx = -1; dx <= 1 && !touches; dx++) {
            if ((dx || dy) && floorAt(c.x + dx, c.y + dy)) touches = true;
          }
        }
        assert(touches, `${lv.slug}/v${v}: wall (${c.x},${c.y}) touches no floor — interior mass`);
      }
      assert.equal(drawn.length, bordering);

      // And it has to BITE: count the grid's own walls against what survives.
      let solid = 0;
      for (let y = 0; y < world.h; y++) {
        for (let x = 0; x < world.w; x++) if (world.isWall(x, y)) solid += 1;
      }
      const inside = drawn.filter((c) => c.x >= 0 && c.y >= 0 && c.x < world.w && c.y < world.h);
      best = Math.max(best, 1 - inside.length / solid);
    });
  }
  /* It has to bite somewhere. The Long Hall drops 72 blocks to 17, so the best saving across
     the five boards must clear half — a renderer that quietly stopped culling would pass
     every other test in this file. Five Scrolls legitimately saves nothing: its walls are
     already a one-tile border, which is why this is a maximum and not a floor on every
     board. */
  assert(best > 0.5, `culling saves at most ${(best * 100).toFixed(0)}% on any board`);
});

test('D2: the floor carries a woven texture, and adjacent mats are not told apart by fill', () => {
  /* A chequerboard alternates FILL, which reads as a game board. Tatami alternates WEAVE —
     the mats are one colour and the grain turns. Both halves are asserted, because dropping
     the grain and keeping two fills is exactly the defect that was reported. */
  const world = worldsFor(LEVELS[1])[0];       // Five Scrolls: a long run of adjacent floor
  const view = stageOf(world.w, world.h);

  const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = channels(QC.mat);
  const b = channels(QC.matWarm);
  const delta = Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  assert(delta <= 10, `adjacent mats differ by ${delta} per channel — that is a chequerboard`);

  // The weave: each mat lays down grain, and neighbouring mats lay it in different directions.
  const grainOf = (gx, gy) => {
    const { ctx, ops } = recorder(view.canvasW, view.canvasH);
    const before = ops.length;
    drawFrame(ctx, world, view, {
      gx: world.start.x, gy: world.start.y, vec: facingVec(view, 0),
      hop: 0, phase: 0, bursts: [], collected: [], solvedBanner: 0,
    });
    const p = project(view, gx, gy);
    return ops.slice(before).filter((o) => o.op === 'stroke'
      && o.x >= p.x - view.tw / 2 - 1 && o.x + o.w <= p.x + view.tw / 2 + 1
      && o.y >= p.y - view.th / 2 - 1 && o.y + o.h <= p.y + view.th / 2 + 1);
  };
  const left = grainOf(3, 1);
  const right = grainOf(4, 1);
  assert(left.length >= 2, 'a mat lays down no grain at all — the floor has no texture');
  const wide = (g) => g.some((o) => o.w > o.h * 2);
  const tallish = (g) => g.some((o) => o.h > o.w * 0.9);
  assert(wide(left) !== wide(right) || tallish(left) !== tallish(right),
    'neighbouring mats lay their grain the same way — the weave does not alternate');
});

test('D3: the camera is square to the board — rows are level and columns are plumb', () => {
  /* "The view should be top and front, not from sideways." An isometric camera sits over a
     CORNER, so a row of tiles descends the screen diagonally and a column does too. This is
     that sentence as arithmetic: in a three-quarter view a row shares one y and a column
     shares one x, and the old projection fails both by half a tile per step. */
  const view = stageOf(9, 6);
  for (let y = 0; y < 6; y++) {
    const ys = [...Array(9).keys()].map((x) => project(view, x, y).y);
    assert(Math.max(...ys) - Math.min(...ys) < 1e-9, `row ${y} is not level — the camera is rotated`);
  }
  for (let x = 0; x < 9; x++) {
    const xs = [...Array(6).keys()].map((y) => project(view, x, y).x);
    assert(Math.max(...xs) - Math.min(...xs) < 1e-9, `column ${x} is not plumb — the camera is rotated`);
  }
  // East is right and south is down, or TURN RIGHT means nothing on screen.
  assert(project(view, 1, 0).x > project(view, 0, 0).x, 'east does not go right');
  assert(project(view, 0, 1).y > project(view, 0, 0).y, 'south does not go down');
  // And it is a VIEW, not a plan: the floor recedes, which is what gives walls a front face.
  /* Still a VIEW rather than a plan — the depth comes from the walls having height and a
     front face, not from squashing the floor. The upper bound was raised from 0.85 when the
     actors had to fit inside a tile: a shallower tile is a smaller box to stand in, and the
     ninja's hood was standing 24px above its own square. */
  assert(TILT > 0.4 && TILT < 0.95, `TILT ${TILT} is either a flat map or a wall of its own`);
  assert(Math.abs(view.th - view.tw * TILT) < 1e-9);
});

test('D3b: a camera-side wall never hides the corridor behind it', () => {
  /* The one piece of the new geometry that is load-bearing rather than decorative. A wall
     rises UP the screen, so a wall standing between the camera and the floor covers the very
     tiles the child is watching. Those are drawn LOW for that reason, and this is the reason
     written as a test rather than as a comment. */
  assert(WALL_LOW < WALL_TALL, 'a camera-side wall is not shorter than a back wall');
  for (const lv of LEVELS) {
    for (const world of worldsFor(lv)) {
      const view = stageOf(world.w, world.h);
      for (const c of wallCells(world)) {
        if (c.tall) continue;                       // nothing a child needs is behind it
        const floorNorth = project(view, c.x, c.y - 1);
        const wallTopEdge = project(view, c.x, c.y).y + view.th / 2 - view.th - view.wallLow;
        assert(wallTopEdge > floorNorth.y,
          `${lv.slug}: the rail at (${c.x},${c.y}) rises past the middle of the tile behind it`);
      }
    }
  }
});

test('D4: every dojo a level declares is judged, and the results can differ', () => {
  /* The goal said "one program that works in all three dojos" on a page showing one. judgeAll
     is what lets the player put a mark on each, so it has to report one result per dojo and
     those results have to be the dojo's own — not the first one's, repeated three times. */
  const dojo = levelBySlug('shifting-dojo');
  const worlds = worldsFor(dojo);
  assert.equal(worlds.length, 3, 'The Shifting Dojo no longer declares three dojos');

  const sense = parse([
    'REPEAT',
    '  IF IS WALL AHEAD THEN',
    '    TURN RIGHT',
    '  ELSE',
    '    MOVE',
    'UNTIL IS SCROLL HERE',
    'COLLECT',
  ].join('\n'));
  const all = judgeAll(dojo, sense);
  assert.equal(all.results.length, 3);
  assert.deepEqual(all.results.map((r) => r.ok), [true, true, true]);
  assert.equal(all.ok, true);

  /* The counted program is the whole reason the variants exist: it fits the line limit and
     solves the dojo on screen, and a player that judged only what is on screen would call it
     correct. Exactly one dojo may pass. */
  const counted = parse([
    'REPEAT 5 TIMES',
    '  MOVE',
    'TURN RIGHT',
    'REPEAT 4 TIMES',
    '  MOVE',
    'COLLECT',
  ].join('\n'));
  const hard = judgeAll(dojo, counted);
  assert.equal(hard.results.filter((r) => r.ok).length, 1,
    'a tile-counting program must solve exactly one of the three dojos');
  assert.equal(hard.results[0].ok, true, 'it should solve the one on screen');
  assert.equal(hard.ok, false);

  // A level with one dojo still reports one result, so the player needs no special case.
  const hall = judgeAll(levelBySlug('long-hall'), parse('MOVE'));
  assert.equal(hall.results.length, 1);
});

test('D4b: a dojo thumbnail is the same renderer, and nothing falls off it', () => {
  /* The thumbnails are what make "all three dojos" visible. They are drawn by drawFrame at a
     smaller tile size — deliberately, because a thumbnail drawn by something else can show a
     dojo the child would not recognise on opening it. At 264x168 the main stage's 14px floor
     would overflow, which is what fit()'s minTile is for; this proves it still fits. */
  const W = 264;
  const H = 168;
  for (const lv of LEVELS) {
    worldsFor(lv).forEach((world, v) => {
      const view = fit(W, H, world.w, world.h, 4, 5);
      const { ctx, ops } = recorder(W, H);
      drawFrame(ctx, world, view, {
        gx: world.start.x, gy: world.start.y, vec: facingVec(view, world.start.facing),
        hop: 0, phase: 0, bursts: [], collected: [], solvedBanner: 0,
      });
      assert(ops.length > 30, `${lv.slug}/v${v}: thumbnail is blank`);
      for (const o of ops) {
        assert(Number.isFinite(o.x) && Number.isFinite(o.y)
          && Number.isFinite(o.w) && Number.isFinite(o.h),
        `${lv.slug}/v${v}: non-finite coordinate in a thumbnail`);
        assert(o.x + o.w >= -1 && o.x <= W + 1 && o.y + o.h >= -1 && o.y <= H + 1,
          `${lv.slug}/v${v}: thumbnail draws at ${o.x.toFixed(0)},${o.y.toFixed(0)} outside ${W}x${H}`);
      }
    });
  }
});

/* ============================================================================================
   THE OWNER'S SECOND V&V, 2026-11-21.

     D5  "for five scrolls the character and scroll are relatively smaller in size compared to
          other two"   — the actors were sized from the TILE, and tile size is set by the
                         widest board that has to fit. 17 wide gave 33px tiles and a 10.3px
                         ninja; 8 wide gave 59px tiles and an 18.4px one. Same character, two
                         sizes, decided by a board's aspect ratio.
     D6  "I am not liking the purple and black background"  — the stage was a violet-to-near-
                         black slab with a purple room light, inside a white card on a violet
                         page.
   ============================================================================================ */

test('D5: the ninja is about the same size on every level, and still fits a thumbnail', () => {
  /* A character is not a floor marking. The tile may shrink to fit a long board; the ninja
     standing on it should not, or the same hero is a different creature per level. */
  const units = LEVELS.flatMap((lv) => worldsFor(lv)
    .map((w) => stageOf(w.w, w.h).unit));
  const spread = Math.max(...units) / Math.min(...units);
  assert(spread <= 1.25,
    `the ninja is ${spread.toFixed(2)}x bigger on one level than another (${units.join(', ')})`);

  /* It must still fit the dojo it stands in — but that is a claim about the ninja's DRAWN
     FOOTPRINT, not about `unit`, which is a scale factor and not a width. The first version
     of this assertion compared `unit` to `tw` and failed the moment the actors were made
     bigger, while the ninja was still occupying barely half a tile. A guard has to measure
     the quantity it is defending. */
  for (const lv of LEVELS) {
    for (const w of worldsFor(lv)) {
      const v = stageOf(w.w, w.h);
      const body = Math.max(8, v.unit * 0.3) * 1.04;      // drawNinja: 1.04 * s
      assert(body <= v.tw * 0.8,
        `${lv.slug}: the ninja's body is ${(body / v.tw).toFixed(2)} tiles wide — it spills into the next tile`);
      assert(body >= v.tw * 0.25, `${lv.slug}: the ninja is a speck on its own tile`);
      // A scroll must not bleed into its neighbour either: Five Scrolls puts two side by side.
      assert(Math.min(v.unit * SCROLL_R * 2.1, v.tw * 0.48) * 2 <= v.tw + 1,
        `${lv.slug}: the scroll glow is wider than a tile`);
    }
  }

  /* And the floor is derived from the CANVAS, not fixed: on a 264x168 thumbnail an absolute
     floor would put a ninja bigger than the dojo it is standing in. */
  const thumb = fit(264, 168, 17, 3, 4, 5);
  const stage = stageOf(17, 3);
  assert(thumb.unit < stage.unit * 0.6,
    `a thumbnail ninja at ${thumb.unit.toFixed(1)}px does not scale down with the thumbnail`);
});

test('D6: the stage is light ground, not a dark violet panel', () => {
  /* The dark slab was bought to make the dojo read as LIT, and it worked — but the site is
     white cards on a violet page and a near-black panel inside one fights both. Asserted on
     the palette rather than by eye: the ground has to be bright, and it must not be the
     page's own violet, or the complaint comes straight back. */
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (const name of ['gardenTop', 'gardenBottom']) {
    const [r, g, b] = rgb(QC[name]);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    assert(lum > 0.72, `C.${name} has luminance ${lum.toFixed(2)} — that is a dark background`);
    assert(b <= Math.max(r, g) + 6,
      `C.${name} is blue/violet-cast (r${r} g${g} b${b}) — the page gradient is already violet`);
  }
  // The tatami must still read against it, or the floor and the ground merge into one.
  const [mr, mg, mb] = rgb(QC.mat);
  const [gr, gg, gb] = rgb(QC.gardenTop);
  const sep = Math.abs(mr - gr) + Math.abs(mg - gg) + Math.abs(mb - gb);
  assert(sep > 24, `the tatami is only ${sep} away from the ground — the floor disappears`);
});

/* ============================================================================================
   THE OWNER'S THIRD V&V, 2026-11-21.

     D7  "It seems like something is crashing. the character does not move. debug window
          shows running"

   The program was this, and it is an honest first attempt:

       Repeat
         if is wall ahead then
           turn right
       until is scroll here
       collect

   It never terminates — nothing MOVEs, so IS SCROLL HERE is never true. THE VM WAS RIGHT:
   one loop event, 1000 tests, `halted === 'fuel'`, and `meets` returning OUTCOME.FUEL. The
   player then animated all 1001 of them at the per-event durations, which is 2 minutes 20
   seconds of a motionless ninja under the word "Running...".

   HOW 127 TESTS MISSED IT, stated plainly, because the shape of the miss is the lesson:

     - the fuel path WAS covered. Two of the authored wrong-program fixtures halt on fuel and
       are asserted to. They run through the VM, where 1001 steps take microseconds.
     - no test ever multiplied a step by its DURATION. The duration table lived in
       quest-play.js — a page module Node cannot load (CLAUDE.md §2) — so the one number that
       turns 1001 steps into 140 seconds sat in the one file the suite cannot execute.
     - §5e's promise is "must stop ... rather than freeze the tab", which is a claim about
       what the CHILD experiences. Every assertion was about what the VM computes.

   A test that measures the right quantity in the wrong unit is not a weak test; it is a test
   of something else. These measure seconds.
   ============================================================================================ */

const OWNERS_PROGRAM = [
  'Repeat',
  ' if is wall ahead then',
  '  turn right',
  'until is scroll here',
  'collect',
].join('\n');

test("D7: the owner's non-terminating program is parsed, run, and cut short in seconds", () => {
  const dojo = levelBySlug('shifting-dojo');
  const world = worldsFor(dojo)[0];

  // It is valid Quest. The diagnostics must not be what answers this — it is a LOGIC error.
  const p = parse(OWNERS_PROGRAM);
  assert.equal(p.ok, true, `the owner's program no longer parses: ${JSON.stringify(p.errors)}`);
  assert.equal(p.lineCount, 5);

  // The VM was always right about it.
  assert.equal(meets(dojo, p).outcome, OUTCOME.FUEL);

  // The player's side: what it costs to WATCH, which is the thing that was broken.
  const cost = animationCost(p, world);
  assert.equal(cost.nonTerminating, true, 'the plan does not recognise a program that never stops');
  assert(cost.ms <= 5000,
    `watching it takes ${(cost.ms / 1000).toFixed(1)}s — the child sees a frozen ninja, not an answer`);
  assert(cost.events >= 8,
    'cutting it off instantly tells the child nothing about what their program does');
});

test('D7b: no program can hold the stage, and every real solution still plays in full', () => {
  /* Both directions. A budget that is too tight truncates a correct answer mid-walk, which
     would be a worse defect than the one being fixed — so every reference solution has to
     reach its own end inside the budget, on every board. */
  for (const lv of LEVELS) {
    const sol = parse(SOLUTIONS[lv.slug].solution);
    worldsFor(lv).forEach((world, v) => {
      const cost = animationCost(sol, world);
      assert.equal(cost.nonTerminating, false, `${lv.slug}/v${v}: a solution judged non-terminating`);
      assert(cost.events < ANIM_EVENTS,
        `${lv.slug}/v${v}: the solution is truncated at ${cost.events} of ${ANIM_EVENTS} events`);
      assert(cost.ms <= 15000, `${lv.slug}/v${v}: the solution takes ${(cost.ms / 1000).toFixed(1)}s to watch`);

      // And every authored wrong program, which is where the spins live.
      for (const w of SOLUTIONS[lv.slug].wrong) {
        const bad = parse(w.src);
        if (!bad.ok) continue;
        const c = animationCost(bad, world);
        assert(c.ms <= 15000,
          `${lv.slug}/v${v} (${w.why}): watching it takes ${(c.ms / 1000).toFixed(1)}s`);
      }
    });
  }
});

test('D7c: a spin that KEEPS CHANGING the world is caught too', () => {
  /* The obvious implementation is "stop when nothing has happened for a while", and it would
     have fixed the reported program and missed this one: turning on the spot changes the
     facing on every single step, so nothing ever looks stuck. Asking the VM up front is what
     works for every shape of spin rather than for the one that was reported. */
  const world = worldsFor(levelBySlug('shifting-dojo'))[0];
  const turning = parse('REPEAT\n  TURN LEFT\nUNTIL IS SCROLL HERE');
  assert.equal(turning.ok, true);

  const plan = animationPlan(turning, world);
  assert.equal(plan.nonTerminating, true, 'a turn-only loop is not recognised as non-terminating');
  assert.equal(plan.budget, PREVIEW_EVENTS);
  assert(animationCost(turning, world).ms <= 5000);

  // A bumping spin — MOVE into a wall for ever — is the third shape, and also stops.
  const bumping = parse('REPEAT\n  MOVE\nUNTIL IS SCROLL HERE');
  assert.equal(animationPlan(bumping, worldsFor(levelBySlug('long-hall'))[0]).nonTerminating, true);
});

test('D7d: the player paces itself by the same table the test measures', () => {
  /* The defect was possible because the durations lived in the page module, where nothing
     could reach them. If quest-play.js grows its own table again, the measurements above go
     back to describing a player that no longer exists. */
  const play = stripComments(readFileSync(new URL('../app/js/quest-play.js', import.meta.url), 'utf8'));
  assert.match(play, /EVENT_MS/, 'the player no longer imports the shared duration table');
  assert.match(play, /animationPlan\s*\(/, 'the player no longer asks for an animation budget');
  assert.doesNotMatch(play, /const\s+DUR\s*=\s*\{/,
    'quest-play.js has grown a private duration table again — the tests would stop describing it');

  // Every action the VM can emit has a duration, or one of them silently falls back.
  for (const k of ['move', 'turn', 'collect', 'bump', 'test', 'loop', 'collectNothing', 'nothing']) {
    assert(typeof EVENT_MS[k] === 'number', `EVENT_MS has no duration for "${k}"`);
  }
});

test('D8: the stage is sized to the board, so the dojo fills it', () => {
  /* "Increase the size of player and scroll for all of the quest (you will have to adjust
     the surroundings too)." The second half is the part a bigger sprite cannot do. The tile
     is bound by WIDTH on all five boards, so with a fixed 660x420 stage Five Scrolls' three
     rows sat in roughly 290px of empty garden that nothing could grow into. The canvas
     height tracks the board now, and this asserts the dojo actually occupies it. */
  for (const lv of LEVELS) {
    worldsFor(lv).forEach((world, v) => {
      const view = stageOf(world.w, world.h);
      const H = view.canvasH;
      const top = project(view, 0, -1).y - view.th / 2 - view.wallTall;
      const bottom = project(view, 0, world.h).y + view.th / 2;
      const used = (bottom - top) / H;
      assert(used > 0.62,
        `${lv.slug}/v${v}: the dojo fills only ${(used * 100).toFixed(0)}% of a ${H}px stage`);
      assert(top >= -1 && bottom <= H + 1,
        `${lv.slug}/v${v}: the board runs off a stage sized for it`);
    });
  }

  /* The canvas tracks the board in BOTH axes now: a 3-row board gets a short stage, and a
     17-column board gets a wide one. Neither is squeezed into the other's canvas, which is
     what used to force the tile to differ per level. */
  assert(stageOf(17, 3).canvasH < stageOf(13, 7).canvasH, 'a 3-row board gets as tall a stage as a 7-row board');
  assert(stageOf(17, 3).canvasW > stageOf(8, 7).canvasW, 'a 17-column board gets no more width than an 8-column one');
  assert.equal(stageOf(17, 3).tw, stageOf(8, 7).tw, 'the tile size still differs between boards');
});

test('D8b: the ninja is drawn at the size it was designed for, on every board', () => {
  /* The owner asked for a bigger character twice. The floor is pinned so a later tidy-up
     cannot quietly undo it — 13.7px was the size that prompted the first request.

     Asserted through the drawing's OWN proportions (`NINJA.bodyW * s`), not a formula copied
     out of drawNinja: the body used to be 1.04 body-units wide and is 1.25 now, and a test
     carrying the old figure would have gone on reporting a 20px ninja for a 24px one. */
  for (const lv of LEVELS) {
    for (const world of worldsFor(lv)) {
      const v = stageOf(world.w, world.h);
      const s = v.unit * 0.3;
      const body = NINJA.bodyW * s;
      assert(body >= ACTOR_BODY_PX - 1,
        `${lv.slug}: the ninja's body is ${body.toFixed(1)}px, under the ${ACTOR_BODY_PX}px it is designed for`);
      /* The scroll has a floor of its own: it is the thing the child is going to get, and a
         dot is not a goal. 18px, below the 19.6 it is drawn at — the owner asked for it "a
         tad bit smaller" on 2026-11-21 and that is the headroom that request bought, not an
         invitation to keep shrinking it. Read from SCROLL_R rather than a copied 0.17, which
         is how D8b came to report a 20px ninja for a 24px one. */
      const scroll = v.unit * SCROLL_R * 2;
      assert(scroll >= 18, `${lv.slug}: the scroll is down to ${scroll.toFixed(1)}px`);
    }
  }
  /* A thumbnail is the one place the tile is NOT the game tile — it has a box to fill — and
     its actors must come down with it rather than bursting out of a 13px tile. */
  const thumb = fit(264, 168, 17, 3, 4, 5);
  assert(thumb.unit < stageOf(17, 3).unit * 0.6, 'a thumbnail keeps the full-size ninja');
  assert.equal(thumb.unit, actorUnit(thumb.th), 'a thumbnail actor is not solved from its own tile');
});

test('D9: nothing an actor draws is wider than the tile it stands on', () => {
  /* MEASURED FROM THE RECORDED DRAW CALLS, not from the drawing arithmetic copied into the
     test. The first version of this recomputed each part's width here — including the cap on
     the scroll glow — so deleting that cap from the renderer left the test computing the
     capped figure and passing. A guard that mirrors the implementation cannot see the
     implementation change; it has to measure the output.

     The ground shadow is the widest part and the thing that actually crossed. A body-only
     check passed while the owner was looking at the defect. */
  const ACTOR_COLOURS = new Set([
    QC.shadow, QC.scrollGlow, QC.scroll, QC.scrollEnd, QC.ninja, QC.ninjaHood, QC.sash,
  ]);
  for (const lv of LEVELS) {
    for (const world of worldsFor(lv)) {
      const view = stageOf(world.w, world.h);
      const { ctx, ops } = recorder(view.canvasW, view.canvasH);
      drawFrame(ctx, world, view, {
        gx: world.start.x, gy: world.start.y, vec: facingVec(view, world.start.facing),
        hop: 0, phase: 0.8, bursts: [], collected: [], solvedBanner: 0,
      });
      const actors = ops.filter((o) => ACTOR_COLOURS.has(o.color));
      assert(actors.length >= 6, `${lv.slug}: the ninja and scrolls barely drew anything`);
      for (const o of actors) {
        assert(o.w <= view.tw + 0.5,
          `${lv.slug}: an actor part in ${o.color} is ${o.w.toFixed(1)}px wide `
          + `in a ${view.tw}px tile — it crosses the box`);
      }
      // Vertically a character legitimately stands taller than one tile, but not endlessly.
      const tallest = Math.max(...actors.map((o) => o.h));
      assert(tallest <= view.th * 3,
        `${lv.slug}: an actor part is ${tallest.toFixed(1)}px tall, over three tiles`);
    }
  }
});

test('D9a: two scrolls on neighbouring tiles stay two scrolls', () => {
  /* Five Scrolls puts scrolls on x=5 and x=6 deliberately — "an evenly spaced row invites
     pattern-matching instead of a test" (quest-data). Anything drawn around one that reaches
     into the other smears them into a single blob, and the level stops asking its question. */
  const world = worldsFor(levelBySlug('five-scrolls'))[0];
  const view = stageOf(world.w, world.h);
  const { ctx, ops } = recorder(view.canvasW, view.canvasH);
  drawFrame(ctx, world, view, {
    gx: world.start.x, gy: world.start.y, vec: facingVec(view, 0),
    hop: 0, phase: 0, bursts: [], collected: [], solvedBanner: 0,
  });
  const glow = ops.filter((o) => o.color === QC.scrollGlow);
  assert.equal(glow.length, world.scrolls.length, 'one glow per scroll on the board');
  const spans = glow.map((o) => [o.x, o.x + o.w]).sort((p, q) => p[0] - q[0]);
  for (let i = 1; i < spans.length; i++) {
    assert(spans[i][0] >= spans[i - 1][1] - 0.5,
      `two scroll glows overlap between x=${spans[i - 1][1].toFixed(0)} and ${spans[i][0].toFixed(0)}`);
  }
});

test('D9b: one tile size serves the whole game, taken from the widest board', () => {
  /* The property that makes D9 and D5 hold at the same time. While the tile was per level,
     every actor size was a choice between "same everywhere" and "fits the tile" — and the
     last two rounds picked one each. */
  const tiles = new Set();
  for (const lv of LEVELS) for (const w of worldsFor(lv)) tiles.add(stageOf(w.w, w.h).tw);
  assert.equal(tiles.size, 1, `the tile differs per level again: ${[...tiles].join(', ')}`);

  const units = new Set();
  for (const lv of LEVELS) for (const w of worldsFor(lv)) units.add(stageOf(w.w, w.h).unit);
  assert.equal(units.size, 1, 'the ninja is a different size on different levels again');

  /* The tile is solved from the CHARACTER now, so it does not move when a level is added —
     what has to hold instead is that the stage is wide enough to seat the widest board at
     that tile. A wider level than the stage can seat is a real constraint and must fail here
     rather than silently shrink that level's dojo. */
  assert.equal(widestBoard(LEVELS), 17);
  assert(boardsThatFit() >= widestBoard(LEVELS),
    `the stage seats ${boardsThatFit()} columns at a ${GAME_TILE}px tile, but the widest board is ${widestBoard(LEVELS)}`);

  // And every board still fits the width it is laid out for.
  for (const lv of LEVELS) {
    for (const w of worldsFor(lv)) {
      assert(stageOf(w.w, w.h).canvasW <= STAGE_W,
        `${lv.slug} needs a ${stageOf(w.w, w.h).canvasW}px stage, wider than the ${STAGE_W}px laid out for`);
    }
  }
});

/* ============================================================================================
   D10 — "the character and scroll do not fit in the square box".

   D9 asserted actor WIDTHS against the tile and passed while the ninja's hood stood 24.3px
   above a 25.8px-deep square. A tile is shallower than it is wide in any view with
   foreshortening, so DEPTH is the dimension that runs out — and it was the one not checked.
   That is the third guard in this file to have been pointed at the wrong quantity. This one
   checks the whole bounding box, in both axes, at rest, across every level and every phase of
   the idle animation.
   ============================================================================================ */

const ACTOR_COLOURS = new Set([
  QC.shadow, QC.scrollGlow, QC.scroll, QC.scrollEnd, QC.ninja, QC.ninjaHood, QC.sash, QC.eye,
]);

function actorOpsNear(world, view, gx, gy, phase) {
  const { ctx, ops } = recorder(view.canvasW, view.canvasH);
  drawFrame(ctx, world, view, {
    gx: world.start.x, gy: world.start.y, vec: facingVec(view, world.start.facing),
    hop: 0, phase, bursts: [], collected: [], solvedBanner: 0,
  });
  const cx = view.ox + gx * view.tw;
  const cy = view.oy + gy * view.th;
  const box = {
    l: cx - view.tw / 2, r: cx + view.tw / 2, t: cy - view.th / 2, b: cy + view.th / 2,
  };
  return {
    box,
    parts: ops.filter((o) => ACTOR_COLOURS.has(o.color)
      && o.x + o.w > box.l + 1 && o.x < box.r - 1),
  };
}

test('D10: every actor sits INSIDE the square it stands on, in both axes', () => {
  for (const lv of LEVELS) {
    for (const world of worldsFor(lv)) {
      const view = stageOf(world.w, world.h);
      const spots = [[world.start.x, world.start.y, 'ninja'],
        ...world.scrolls.map((sc) => [sc.x, sc.y, 'scroll'])];
      // Several phases: the idle breath and the scroll's bob both move things vertically.
      for (const phase of [0, 0.7, 1.4, 2.1, 2.8]) {
        for (const [gx, gy, what] of spots) {
          const { box, parts } = actorOpsNear(world, view, gx, gy, phase);
          for (const o of parts) {
            const out = Math.max(box.t - o.y, o.y + o.h - box.b, box.l - o.x, o.x + o.w - box.r);
            assert(out <= 0.5,
              `${lv.slug}: the ${what}'s ${o.color} leaves its ${view.tw}x${view.th.toFixed(0)} `
              + `square by ${out.toFixed(1)}px at phase ${phase}`);
          }
        }
      }
    }
  }
});

test('D10b: the tile is SOLVED from the character, not the other way round', () => {
  /* The owner's first question: "did you fix the dojo size based on character and scroll
     size". Three attempts had it backwards — the tile came from the board, and the character
     was then squeezed, stretched or left inconsistent to suit. The dependency runs
     character -> tile now, so a dojo square is big enough by construction. */
  assert.equal(GAME_TILE, tileForActor(ACTOR_BODY_PX),
    'the game tile is no longer the one the character needs');

  // Ask for a bigger character and the tile must grow; a smaller one and it must shrink.
  assert(tileForActor(ACTOR_BODY_PX * 1.5) > GAME_TILE, 'a bigger ninja does not get a bigger square');
  assert(tileForActor(ACTOR_BODY_PX * 0.5) < GAME_TILE, 'a smaller ninja does not get a smaller square');

  // And the tile it returns genuinely seats that character, with the designed slack.
  for (const body of [16, 24, 32, 48]) {
    const v = layout(tileForActor(body), 6, 6);
    const s = v.unit * 0.3;
    assert(NINJA.bodyW * s >= body - 1,
      `a tile for a ${body}px ninja draws a ${(NINJA.bodyW * s).toFixed(1)}px one`);
    assert((NINJA.up + NINJA.down) * s <= v.th + 0.5,
      `a ${body}px ninja is ${((NINJA.up + NINJA.down) * s).toFixed(1)}px tall in a ${v.th.toFixed(1)}px square`);
  }

  // The hop is the one moment the ninja leaves its square, and it is deliberately small.
  assert(HOP <= 0.4, `a hop of ${HOP} tiles re-creates the defect it was drawn to avoid`);
  assert(ACTOR_FILL < 1, 'the character is allowed to fill its square exactly, leaving no slack');
});

/* ============================================================================================
   D11 — "my code was missing move, that is why character was not moving".

   The character not moving was CORRECT. The defect is that Quest never said so: it answered
   "Is the UNTIL condition ever true?", which points at the UNTIL — and the UNTIL was fine.
   D7 made that answer arrive in 3.4s instead of 140s, which is the symptom, not the cause.
   ============================================================================================ */

test('D11: a program that never stops is told WHY it never stopped', () => {
  const dojo = levelBySlug('shifting-dojo');
  const world = worldsFor(dojo)[0];

  // The owner's exact program: no MOVE anywhere, and the IF never even fires.
  const owners = parse(OWNERS_PROGRAM);
  assert.equal(owners.ok, true);
  assert.equal(stallReason(owners, world), STALL.NO_ACTION);
  assert.match(STALL_TEXT[STALL.NO_ACTION], /MOVE/,
    'the message for a program that does nothing does not mention MOVE');
  assert.notEqual(STALL_TEXT[STALL.NO_ACTION], OUTCOME_TEXT[OUTCOME.FUEL],
    'it still sends the child to check the UNTIL condition');

  // Turning on the spot: it ACTS, but never travels, so IS SCROLL HERE asks about one tile.
  assert.equal(stallReason(parse('REPEAT\n  TURN LEFT\nUNTIL IS SCROLL HERE'), world), STALL.NO_MOVE);
  assert.match(STALL_TEXT[STALL.NO_MOVE], /MOVE/);

  // A program that does travel and still never ends keeps the original question, which is
  // the right one for it.
  const travelling = parse('REPEAT\n  MOVE\n  TURN RIGHT\n  TURN LEFT\nUNTIL IS SCROLL HERE');
  if (travelling.ok && stallReason(travelling, worldsFor(levelBySlug('long-hall'))[0])) {
    assert.equal(stallReason(travelling, worldsFor(levelBySlug('long-hall'))[0]), STALL.UNTIL);
    assert.equal(STALL_TEXT[STALL.UNTIL], OUTCOME_TEXT[OUTCOME.FUEL]);
  }

  // A program that FINISHES has no stall reason at all — this must not fire on a good run.
  for (const lv of LEVELS) {
    for (const w of worldsFor(lv)) {
      assert.equal(stallReason(parse(SOLUTIONS[lv.slug].solution), w), null,
        `${lv.slug}: a working solution is reported as non-terminating`);
    }
  }
});

test('D11b: the hint does not send the child to a condition that was never the problem', () => {
  /* The lightbulb's first press reflects what went wrong. For a program with no MOVE, the
     fuel nudge asks about the UNTIL condition — the same wrong direction as the status line,
     repeated by the one feature a stuck child reaches for. */
  assert(STALL_NUDGE[STALL.NO_ACTION], 'no first-press nudge for a program that does nothing');
  assert(STALL_NUDGE[STALL.NO_MOVE], 'no first-press nudge for a ninja turning on the spot');
  assert.notEqual(STALL_NUDGE[STALL.NO_ACTION], OUTCOME_NUDGE.fuel);

  // And no nudge may hand over a runnable answer — §5e's rule, applied to the new copy too.
  for (const text of [...Object.values(STALL_NUDGE), ...Object.values(STALL_TEXT)]) {
    const p = parse(text);
    assert.equal(p.ok, false, `this copy parses as a program: ${text.slice(0, 50)}...`);
  }

  // The player must actually use them, or the messages above are decoration.
  const play = stripComments(readFileSync(new URL('../app/js/quest-play.js', import.meta.url), 'utf8'));
  assert.match(play, /stallReason\s*\(/, 'the player never asks why the program stalled');
  assert.match(play, /STALL_TEXT\[/, 'the player never shows the reason');
  assert.match(play, /STALL_NUDGE\[/, 'the hint never uses the reason');
});

/* ============================================================================================
   D12 — "no dojo, no character, nothing, it is just empty".

   quest-play.js imported `uniformTile` from draw.js. The previous round renamed that export to
   `gameTile` and updated draw.js and this file — but not the player. A missing named export is
   a LOAD-TIME SyntaxError: the module never evaluates, no listener is registered, nothing is
   ever drawn, and the right-hand pane is blank. The suite was 555 green while the page was
   dead.

   The excuse available was that quest-play.js is a page module Node cannot load (CLAUDE.md
   §2). It is not true here and has not been true for a while: every module Quest's player
   imports — quest-lang, quest-data, quest-vm, draw.js and flow.js — is import-free of the CDN.
   The player was never actually unloadable; it was merely never loaded.

   So this BOOTS IT. A stub DOM, a stub canvas backed by the shared recorder, and the
   DOMContentLoaded handler fired by hand. It catches a renamed export, a syntax error, a
   throw in init(), a canvas never sized, and a first frame that paints nothing — every one of
   which shows the owner an empty pane and none of which any other test in this file can see.
   ============================================================================================ */

function stubDom({ level = 'long-hall', grade = 6, frames = 2 } = {}) {
  const made = new Map();
  const painted = [];
  let rafLeft = frames;

  /* `querySelector` is memoised per selector and `appendChild` keeps the children, which is
     what lets a BUILT card be read back after init() has run. The stub does not parse the
     innerHTML it is handed — it does not need to: the behaviour under test is what the page
     ASSIGNS to each selector, and that is the real code computing it. Added 2026-11-22 for
     the level-list badge; the player's canvas path is untouched. */
  const elementFor = (id) => {
    const picked = new Map();
    const node = {
      id,
      textContent: '',
      innerHTML: '',
      className: '',
      href: '',
      placeholder: '',
      value: '',
      width: 0,
      height: 0,
      children: [],
      classList: { add() {}, remove() {}, contains: () => false },
      style: {},
      addEventListener() {},
      removeAttribute() {},
      setAttribute() {},
      scrollIntoView() {},
      insertAdjacentHTML() {},
      appendChild(child) { node.children.push(child); return child; },
      querySelector(sel) {
        if (!picked.has(sel)) picked.set(sel, elementFor(`${id}${sel}`));
        return picked.get(sel);
      },
      querySelectorAll: () => [],
      remove() {},
      getContext() {
        const rec = recorder(node.width || 1, node.height || 1);
        painted.push(rec);
        return rec.ctx;
      },
    };
    return node;
  };

  const saved = {
    document: globalThis.document,
    location: globalThis.location,
    raf: globalThis.requestAnimationFrame,
  };
  const handlers = {};
  let anon = 0;
  globalThis.document = {
    addEventListener(type, fn) { handlers[type] = fn; },
    getElementById(id) {
      if (!made.has(id)) made.set(id, elementFor(id));
      return made.get(id);
    },
    createElement(tag) {
      anon += 1;
      return elementFor(`${tag}#${anon}`);
    },
  };
  globalThis.location = {
    search: `?level=${level}&grade=${grade}`,
    href: '',
    replace(to) { throw new Error(`the player redirected away to ${to}`); },
  };
  let now = 0;
  globalThis.requestAnimationFrame = (fn) => {
    if (rafLeft-- <= 0) return 0;
    now += 16;
    fn(now);
    return 1;
  };

  return {
    handlers,
    el: (id) => made.get(id),
    painted,
    restore() {
      globalThis.document = saved.document;
      globalThis.location = saved.location;
      globalThis.requestAnimationFrame = saved.raf;
    },
  };
}

test('D12: the player LOADS and paints a first frame — the blank-pane guard', async () => {
  const dom = stubDom({ level: 'long-hall', grade: 6 });
  try {
    /* A missing export, a syntax error or a throw at module scope all fail HERE, which is
       exactly what the owner saw as an empty pane. */
    await import('../app/js/quest-play.js');
    assert(dom.handlers.DOMContentLoaded, 'the player registered no DOMContentLoaded handler');

    dom.handlers.DOMContentLoaded();

    const canvas = dom.el('questCanvas');
    assert(canvas, 'the player never looked up its canvas');
    const want = layout(GAME_TILE, ...[13, 7]);
    assert.equal(canvas.width, want.canvasW, 'the canvas was never sized to the board');
    assert.equal(canvas.height, want.canvasH, 'the canvas height was never set');

    assert(dom.painted.length > 0, 'the player never asked for a drawing context');
    const ops = dom.painted.flatMap((p) => p.ops);
    assert(ops.length > 60, `the first frame drew only ${ops.length} operations — a blank pane`);

    // It drew a dojo and a ninja, not just a background.
    assert(ops.some((o) => o.color === QC.mat || o.color === QC.matWarm), 'no floor was drawn');
    assert(ops.some((o) => o.color === QC.ninja), 'no ninja was drawn');

    // And the page text the child reads was filled in.
    assert(dom.el('nn-level-name').textContent.length > 0, 'the level name is blank');
    assert(dom.el('nn-goal').textContent.length > 0, 'the goal is blank');
  } finally {
    dom.restore();
  }
});

test('D12b: every named import in the player resolves to a real export', async () => {
  /* The specific failure, asserted directly and cheaply, so the reason a boot failed is one
     line instead of a stack trace. It also covers the modules D12 does not reach. */
  const src = readFileSync(new URL('../app/js/quest-play.js', import.meta.url), 'utf8');
  const re = /import\s*\{([^}]*)\}\s*from\s*'([^']+)'/g;
  const missing = [];
  let m = re.exec(src);
  let seen = 0;
  while (m) {
    const names = m[1].split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean);
    if (m[2].startsWith('.')) {
      const mod = await import(new URL(m[2], new URL('../app/js/', import.meta.url)).href);
      for (const name of names) {
        seen += 1;
        if (!(name in mod)) missing.push(`${name} <- ${m[2]}`);
      }
    }
    m = re.exec(src);
  }
  assert(seen > 15, `only ${seen} imports checked — the scan stopped finding them`);
  assert.deepEqual(missing, [], 'the player imports names its targets do not export');
});

/* ============================================================================================
   D13 — the command reference wrapped its commands.

   `REPEAT 5 TIMES` broken across two lines reads as two commands, and this table is the only
   place in Quest a child can look up what the language IS. It appeared when the editor column
   narrowed from col-lg-5 to col-lg-4 to make room for the dojo — a layout change made for one
   pane breaking a different one, which is the kind of thing nothing here was watching for.
   ============================================================================================ */

const PLAY_HTML = readFileSync(new URL('../app/pages/quest-play.html', import.meta.url), 'utf8');

test('D13: a command in the reference can never wrap', () => {
  // The rule itself. Both halves: the cell AND the <code> inside it, because either one
  // wrapping breaks the command.
  assert.match(PLAY_HTML, /\.nn-ref td:first-child\s*\{[^}]*white-space:\s*nowrap/,
    'the command column may wrap');
  assert.match(PLAY_HTML, /\.nn-ref code\s*\{[^}]*white-space:\s*nowrap/,
    'a command token may wrap inside its cell');

  /* And it must not be bought by making the PAGE scroll sideways — CLAUDE.md §9. The table
     carries its own horizontal scroll, the way renderBlocks wraps pipe tables. */
  assert.match(PLAY_HTML, /\.nn-ref-scroll\s*\{[^}]*overflow-x:\s*auto/,
    'the reference table has no scroll container of its own');
  assert.match(PLAY_HTML, /<div class="nn-ref-scroll[^"]*">\s*<table class="nn-ref/,
    'the table is not inside its scroll container');
});

test('D13b: no command is wide enough to force the column open', () => {
  /* `nowrap` without a width budget just moves the problem: a long enough command pushes the
     column instead of wrapping. Measured with the harness's own text metric at the declared
     font size, so the number tracks the stylesheet rather than being guessed.

     The budget is the share of a col-lg-4 card the command column may take. The widest today
     is `REPEAT 5 TIMES`; anything materially longer needs a different presentation, not a
     wider column. */
  const FONT_PX = 0.82 * 16;              // .nn-ref { font-size: .82rem }
  const PAD = 10 + 5 * 2;                 // td padding-right, plus code padding both sides
  const BUDGET = 170;                     // px, inside a ~390px col-lg-4 card interior

  const table = /<table class="nn-ref[\s\S]*?<\/table>/.exec(PLAY_HTML);
  assert(table, 'the command reference table is gone');

  const rows = [...table[0].matchAll(/<tr>\s*<td>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
  assert(rows.length >= 8, `only ${rows.length} commands listed — the reference shrank`);

  const { ctx } = recorder(10, 10);
  ctx.font = `${FONT_PX}px monospace`;
  for (const cell of rows) {
    /* A cell may hold two commands on purpose (TURN LEFT / TURN RIGHT split by <br>), so each
       line is measured on its own — that is a deliberate break, not a wrap. */
    for (const line of cell.split(/<br\s*\/?>/)) {
      const text = line.replace(/<[^>]+>/g, '').replace(/&hellip;/g, '...').trim();
      if (!text) continue;
      const width = ctx.measureText(text).width + PAD;
      assert(width <= BUDGET,
        `"${text}" needs ${width.toFixed(0)}px and the command column budget is ${BUDGET}px`);
    }
  }
});

test('D13c: the two panes still divide the row between them', () => {
  /* The wrapping was caused by widening the stage, so the two column classes are asserted
     together — changing one without the other is what produced the defect. */
  assert.match(PLAY_HTML, /<div class="col-lg-4">/, 'the editor column is not col-lg-4');
  assert.match(PLAY_HTML, /<div class="col-lg-8">/, 'the stage column is not col-lg-8');
  const editor = /col-lg-(\d+)">\s*<div class="card h-100">\s*<div class="card-header bg-primary/
    .exec(PLAY_HTML);
  const stage = /col-lg-(\d+)">\s*<div class="card h-100">\s*<div class="card-header bg-dark/
    .exec(PLAY_HTML);
  assert(editor && stage, 'the two panes are no longer recognisable');
  assert.equal(Number(editor[1]) + Number(stage[1]), 12,
    'the two columns no longer add up to a full row');
});

test('D14: the scroll and its collect burst are drawn at ONE size', () => {
  /* The radius was written at both of its use sites — drawScroll and drawBurst — so a change
     to one would have left the scroll popping at a different size than it sat at. Nobody
     would see that in a still frame; it would read as the scroll jumping at the moment of
     collection. Asserted from the recorded ops rather than from the source, so a second copy
     of the number reintroduced anywhere still fails. */
  const world = worldsFor(levelBySlug('five-scrolls'))[0];
  const view = stageOf(world.w, world.h);
  const target = world.scrolls[0];

  const widthOf = (bursts, collected) => {
    const { ctx, ops } = recorder(view.canvasW, view.canvasH);
    drawFrame(ctx, world, view, {
      gx: world.start.x, gy: world.start.y, vec: facingVec(view, 0),
      hop: 0, phase: 0, bursts, collected, solvedBanner: 0,
    });
    const cx = view.ox + target.x * view.tw;
    const body = ops.filter((o) => o.color === QC.scroll
      && o.x + o.w > cx - view.tw / 2 && o.x < cx + view.tw / 2);
    assert(body.length > 0, 'no scroll body drawn');
    return Math.max(...body.map((o) => o.w));
  };

  const atRest = widthOf([], []);
  // t = 0 is the first frame of the burst: the scroll has not expanded yet.
  const atPop = widthOf([{ x: target.x, y: target.y, t: 0 }], [target]);
  assert(Math.abs(atRest - atPop) <= 0.5,
    `the scroll is ${atRest.toFixed(1)}px at rest and ${atPop.toFixed(1)}px as it pops`);

  // And it is smaller than it was, which is what was asked for — without the ninja moving.
  assert(view.unit * SCROLL_R * 2 < view.unit * 0.17 * 2, 'the scroll did not get smaller');
  /* "do not change anything else" — the ninja is still the size the tile was solved for.
     Asserted against ACTOR_BODY_PX rather than a float copied out of a run, which would pin
     an arithmetic accident rather than the intent. */
  const body = NINJA.bodyW * view.unit * 0.3;
  assert(Math.abs(body - ACTOR_BODY_PX) <= 1,
    `the ninja is ${body.toFixed(1)}px, not the ${ACTOR_BODY_PX}px the tile was solved for`);
});

/* ============================================================================================
   D15 — the level-list badge reads the level's POSITION, not the concept it teaches.

   Owner, 2026-11-22: the three cards carried "A counting loop", "IF inside a loop" and
   "Sensing, IF / ELSE and REPEAT ... UNTIL"; they now read "Quest 1 of 3" and so on.

   BOOTED, not regex-matched. quest.js imports only quest-data.js and flow.js, both CDN-free,
   so Node can run it — the same realisation that produced D12 after the blank pane. Before
   this, every assertion about quest.js was a source regex (the two at the top of this file),
   which is why the badge text had no coverage at all.
   ============================================================================================ */

test('D15: each level card is badged with its position in the set', async () => {
  const dom = stubDom({ grade: 6 });
  try {
    await import('../app/js/quest.js');
    assert(dom.handlers.DOMContentLoaded, 'the level list registered no DOMContentLoaded handler');
    dom.handlers.DOMContentLoaded();

    const grid = dom.el('nn-quest').querySelector('#nn-quest-grid');
    assert.equal(grid.children.length, LEVELS.length,
      `${grid.children.length} cards rendered for ${LEVELS.length} levels`);

    const badges = grid.children.map((col) => col.querySelector('.badge').textContent);
    assert.deepEqual(badges, LEVELS.map((_, i) => `Quest ${i + 1} of ${LEVELS.length}`));

    // Spelled out, so the expectation is readable rather than derived from the same formula.
    assert.deepEqual(badges, ['Quest 1 of 3', 'Quest 2 of 3', 'Quest 3 of 3']);

    /* What the badge replaced must be GONE from it — a badge still carrying the concept is
       the exact defect being fixed, and comparing against the formula alone would not see it. */
    for (const lv of LEVELS) {
      assert(!badges.includes(lv.teaches), `a badge still reads "${lv.teaches}"`);
    }

    // And nothing else on the card moved: name, description and the link are untouched.
    assert.deepEqual(grid.children.map((c) => c.querySelector('.card-title').textContent),
      LEVELS.map((l) => l.name));
    assert.deepEqual(grid.children.map((c) => c.querySelector('.card-text').textContent),
      LEVELS.map((l) => l.description));
    assert.equal(dom.el('nn-quest-title').textContent, 'Grade 6 - Quest');
  } finally {
    dom.restore();
  }
});

test('D15b: the badge is DERIVED, so a fourth level would renumber all of them', () => {
  /* The reason it is not stored in the manifest. A hardcoded "Quest 1 of 3" leaves three
     cards each insisting there are three the moment a level is added — and adding a level is
     a thing this topic is explicitly expected to do ("three levels to start", §5e).

     Asserted against the real source rather than a copy of the template, because the formula
     living in two places is how "of 3" would come back. */
  const src = stripComments(read('app/js/quest.js'));
  assert.match(src, /LEVELS\.length/, 'the badge no longer counts the levels it has');
  assert.doesNotMatch(src, /of 3/, 'the badge hardcodes how many levels there are');
  assert.doesNotMatch(src, /\.teaches/, 'the card still renders the teaches string');

  // The field itself stays — it is where each level's purpose is written down.
  for (const lv of LEVELS) {
    assert.equal(typeof lv.teaches, 'string');
    assert(lv.teaches.length > 0, `${lv.slug} lost its recorded purpose`);
  }
});

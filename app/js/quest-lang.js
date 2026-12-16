/* Quest language — tokenizer, parser and diagnostics (prompt 22, step 1).

   NO IMPORTS, deliberately. Node cannot `import()` an https:// URL, so every module that
   pulls the Firebase SDK is only checkable as text (CLAUDE.md §2). All of Quest's hard logic
   therefore lives in two import-free siblings — this one and quest-vm.js — and the player
   only wires them to the DOM. Same reasoning that produced stats-calc.js, idle-core.js,
   quiz.js and content-loader.js.

   WHAT THIS MODULE DOES AND DOES NOT DO. It turns source text into an AST, or into a list of
   diagnostics. It does not execute anything, does not touch a canvas, and contains no `eval`.
   Running the AST is quest-vm.js's job (step 2).

   ---- the vocabulary is SOURCED, not invented -------------------------------------------

   Every control keyword here already appears in the Programming topic's keyword set,
   `PG.tokens` at app/static/programming/common/draw.js:352 —

       SET TO SHOW IF THEN ELSE CHOOSE WHEN OTHERWISE REPEAT UNTIL WITH FROM TIMES ADD

   so a child who worked through that topic has already seen the words. Quest adds only world
   verbs (MOVE, TURN, COLLECT) and four sensors (IS WALL AHEAD / LEFT / RIGHT, IS SCROLL HERE).

   ONE DELIBERATE DIVERGENCE, flagged here rather than chosen quietly. The Programming topic
   spells its counting loop `REPEAT WHILE <condition>` (loops/lesson.js:274), and its
   repeat-until as `REPEAT` / body / `UNTIL <condition>` (:280-283). Quest keeps the second
   shape verbatim but spells the first `REPEAT n TIMES`:
     - `TIMES` is in the taught keyword set above, so the word is not new to the child;
     - `REPEAT WHILE i <= 12` needs a counter variable, and Quest level 1 teaches a loop
       BEFORE it teaches variables. Requiring `SET`/`ADD` to walk a corridor would make the
       first level the hardest one.
   Recorded in doc/prompt/22_quest_prompt.md §3 and approved there.

   ---- strict grammar, and why the DIAGNOSTICS are the deliverable ------------------------

   Owner decision (2026-11-21): strict grammar, no filler-word tolerance. One canonical form
   per command. `MOVE 3 STEPS` is NOT accepted and is NOT met with "parse error at line 1" —
   the parser knows which words it recognised, so it names the ones it did not:

       "I understood MOVE, but not `3` or `STEPS`. MOVE goes one tile.
        To go three tiles, use REPEAT 3 TIMES."

   That is the difference between a closed grammar that teaches and a fuzzy matcher that
   guesses. A quest whose typo says "parse error" is worse than no quest, so every diagnostic
   carries the offending word in `found` as well as in the message, and the tests assert it.

   TOLERANT of case and of whitespace. INTOLERANT of extra words, synonyms and near-misses —
   those are diagnosed with a suggestion, never silently accepted. There is no synonym table;
   "step forward thrice" has no end to it.

   ---- indentation is RELATIVE, not absolute ----------------------------------------------

   Blocks are indentation-based with no END keyword, mirroring the Programming listings, which
   show a body one level in from its header and nothing closing it. Measuring indent against
   the ENCLOSING HEADER rather than against column zero is what lets both promises hold at
   once: `  MOVE` on its own is an ordinary top-level statement (whitespace-tolerant), while
   `  MOVE` under `REPEAT 3 TIMES` is that loop's body (structure-bearing). */

/* Tabs are expanded rather than rejected. A child who presses Tab has not made a mistake
   worth a diagnostic, and the width only has to be consistent for the relative comparison
   above to work. */
const TAB_WIDTH = 2;

/* The comment marker is a Quest affordance, NOT something the Programming topic teaches —
   none of its listings carry a comment. Flagged per the working rules. `#` is used rather
   than `//` because it does not look like code to a child who has only seen pseudocode. */
const COMMENT = '#';

/* Every word the grammar knows. Used for the "did you mean" suggestion, so a near-miss gets
   pointed at a real keyword instead of a generic failure — and exported so the player can
   colour the running listing from the SAME list. Two copies would let the editor highlight a
   word the parser does not accept, which is the most confusing disagreement possible. */
export const KNOWN_WORDS = [
  'MOVE', 'TURN', 'LEFT', 'RIGHT', 'COLLECT',
  'REPEAT', 'TIMES', 'UNTIL', 'IF', 'THEN', 'ELSE',
  'IS', 'WALL', 'AHEAD', 'SCROLL', 'HERE',
  /* APPENDED, NEVER INSERTED EARLIER — this ordering is load-bearing. `suggest()` scans this
     array and returns the FIRST minimum distance, with a threshold of 1 for words of four
     letters or fewer. `OR` sits at distance 1 from both `OS` and `OF`, which must keep
     resolving to `IS` and `IF`. Appending leaves those earlier entries winning the tie;
     inserting these three at the head silently flips both. A test pins both mappings. */
  'AND', 'OR', 'NOT',
];

/* The sensors, as word sequences. Kept as data so a diagnostic can LIST what IS can open —
   and every message below is now derived from this array rather than spelling the set out,
   because a hardcoded list is how a fifth sensor ends up invisible to the child who needs it.

   LEFT and RIGHT mean the same quarter-turns TURN means (quest-vm `wallAt`). No "behind"
   sensor: no level needs it, and an unused sensor is a word the child must read past. */
const SENSORS = [
  { words: ['IS', 'WALL', 'AHEAD'], type: 'wallAhead', label: 'IS WALL AHEAD' },
  { words: ['IS', 'WALL', 'LEFT'], type: 'wallLeft', label: 'IS WALL LEFT' },
  { words: ['IS', 'WALL', 'RIGHT'], type: 'wallRight', label: 'IS WALL RIGHT' },
  { words: ['IS', 'SCROLL', 'HERE'], type: 'scrollHere', label: 'IS SCROLL HERE' },
];

/* Render the sensors for a diagnostic: "`A`, `B`, `C` or `D`". `conj` so a sentence can say
   "or" where it offers a choice and "and" where it states the whole set. */
function sensorList(conj = 'or') {
  const q = SENSORS.map((s) => `\`${s.label}\``);
  return `${q.slice(0, -1).join(', ')} ${conj} ${q[q.length - 1]}`;
}

/* ---- lexing -------------------------------------------------------------------------- */

/* Split one physical line into its indent width and its words, dropping a trailing comment.
   The ORIGINAL spelling of each word is kept alongside the upper-cased form: matching is
   case-insensitive, but a diagnostic must quote back what the child actually typed. */
export function lexLine(raw) {
  const expanded = raw.replace(/\t/g, ' '.repeat(TAB_WIDTH));
  const hash = expanded.indexOf(COMMENT);
  const code = hash >= 0 ? expanded.slice(0, hash) : expanded;
  const indent = code.length - code.trimStart().length;
  const words = code.trim().split(/\s+/).filter(Boolean)
    .map((w) => ({ text: w, up: w.toUpperCase() }));
  return { indent, words };
}

/* Every non-blank, non-comment line, with its 1-based source line number. Blank and
   comment-only lines are dropped here, which is what makes them "ignored" everywhere else. */
export function lexProgram(source) {
  const out = [];
  const lines = String(source == null ? '' : source).split(/\r?\n/);
  lines.forEach((raw, i) => {
    const { indent, words } = lexLine(raw);
    if (words.length === 0) return;
    out.push({ line: i + 1, indent, words });
  });
  return out;
}

/* The figure a level's line limit is measured against: lines that actually carry code.
   Blank lines and comments do not count against a child, and a block header and its `UNTIL`
   each do — "solve it in 6 lines" means six lines of program. */
export function countLines(source) {
  return lexProgram(source).length;
}

/* ---- diagnostics --------------------------------------------------------------------- */

function err(line, message, found = null, extra = {}) {
  return { line, message, found, ...extra };
}

/* Damerau-Levenshtein, small and iterative. Only ever run over the 16 known words against
   one typo, so the O(n*m) table is irrelevant here.

   TRANSPOSITION IS COUNTED AS ONE EDIT, not two, and that is the whole reason this is
   Damerau rather than plain Levenshtein. `TRUN` for `TURN` is the commonest typo shape there
   is, and plain Levenshtein scores it 2 — outside any threshold tight enough to stop
   nonsense suggestions on four-letter words. Raising the threshold instead would offer
   `HERE` for `MOVE`; counting the transposition correctly is the honest fix. */
function distance(a, b) {
  const m = a.length;
  const n = b.length;
  // Three rows: two back is what a transposition needs to see.
  let prev2 = null;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const sub = prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, sub);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      }
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

/* The nearest known word, when it is near enough to be worth suggesting. The threshold grows
   with word length so `MOVEE` -> MOVE is offered while a genuinely different word is not
   dressed up as a typo.

   DISTANCE 0 RETURNS NULL. A word at distance 0 is not a typo — it is a keyword the grammar
   knows, used somewhere it does not belong, and "Did you mean `THEN`?" to a child who just
   typed `THEN` is noise that makes the parser look broken. Callers handle a known-word-in-
   the-wrong-place case explicitly instead. */
export function suggest(word) {
  const up = String(word).toUpperCase();
  let best = null;
  let bestD = Infinity;
  for (const known of KNOWN_WORDS) {
    const d = distance(up, known);
    if (d < bestD) { bestD = d; best = known; }
  }
  const limit = up.length <= 4 ? 1 : 2;
  return bestD > 0 && bestD <= limit ? best : null;
}

// The words that may legally open a line. Used when a known keyword turns up as a statement
// head — `TIMES` on its own is a different mistake from an unknown word, and says so.
const LINE_STARTERS = ['MOVE', 'TURN', 'COLLECT', 'REPEAT', 'UNTIL', 'IF', 'ELSE'];

// "`3` or `STEPS`" — the offending words, quoted back as the child spelled them.
function listWords(words) {
  const q = words.map((w) => `\`${w.text}\``);
  if (q.length === 1) return q[0];
  return `${q.slice(0, -1).join(', ')} or ${q[q.length - 1]}`;
}

/* A statement that takes no arguments but was given some. Named separately because MOVE's
   version carries the extra teaching: MOVE goes one tile, and a count is spelled REPEAT. */
function trailingWords(line, keyword, words) {
  if (keyword === 'MOVE') {
    const n = words.find((w) => /^\d+$/.test(w.text));
    const howTo = n
      ? ` To go ${n.text} tiles, use \`REPEAT ${n.text} TIMES\` with \`MOVE\` indented under it.`
      : '';
    return err(line, `I understood \`MOVE\`, but not ${listWords(words)}. \`MOVE\` goes one tile and takes nothing after it.${howTo}`, words[0].text);
  }
  return err(line, `I understood \`${keyword}\`, but not ${listWords(words)}. \`${keyword}\` takes nothing after it.`, words[0].text);
}

/* ---- conditions ---------------------------------------------------------------------- */

/* Read a sensor out of `words` between `i` and `end`. Returns the condition plus how many
   words it consumed, or a diagnostic that says which part went wrong — a missing `IS`, a
   truncated sensor, and an unknown sensor are three different mistakes and get three
   different messages.

   `end` MATTERS, and defaulting it to the line end was a bug: on `IF IS THEN` the scan ran
   past `THEN` and reported it as a failed sensor word, which produced "Did you mean `THEN`?"
   to a child who had typed exactly that. A condition is bounded by its closing keyword, so
   the caller passes where that is. */
function parseCondition(line, words, i, end = words.length) {
  const rest = words.slice(i, end);
  if (rest.length === 0) {
    return { error: err(line, `This needs something to test — ${sensorList()}.`) };
  }
  if (rest[0].up !== 'IS') {
    // `WALL AHEAD` without the IS is the commonest shape of this mistake, so say so directly.
    const asSensor = SENSORS.find((s) => s.words.slice(1).every((w, k) => rest[k] && rest[k].up === w));
    if (asSensor) {
      return { error: err(line, `A test starts with \`IS\`. Write \`${asSensor.label}\`.`, rest[0].text) };
    }
    const hint = suggest(rest[0].text);
    return {
      error: err(line,
        `I do not know \`${rest[0].text}\` as a test.${hint ? ` Did you mean \`${hint}\`?` : ''} The tests are ${sensorList('and')}.`,
        rest[0].text),
    };
  }
  for (const sensor of SENSORS) {
    if (sensor.words.every((w, k) => rest[k] && rest[k].up === w)) {
      return { cond: { type: sensor.type }, used: sensor.words.length };
    }
  }
  // It opened with IS but is not one of the two. Name the word that broke it.
  const bad = rest[1];
  if (!bad) {
    return { error: err(line, `\`IS\` on its own does not test anything. Write ${sensorList()}.`, 'IS') };
  }
  /* `IS WALL` is not finished — but with three WALL sensors there is no single completion,
     so offer them all. Naming only the first would be true and misleading: a child who meant
     LEFT would be told to write AHEAD. */
  const known = SENSORS.filter((s) => s.words[1] === bad.up);
  if (known.length) {
    const q = known.map((s) => `\`${s.label}\``);
    const offer = q.length === 1 ? q[0] : `${q.slice(0, -1).join(', ')} or ${q[q.length - 1]}`;
    return {
      error: err(line,
        `\`IS ${bad.text}\` is not finished. Write ${offer}.`,
        bad.text),
    };
  }
  const hint = suggest(bad.text);
  return {
    error: err(line,
      `I can test for a wall or a scroll, not \`${bad.text}\`.${hint ? ` Did you mean \`${hint}\`?` : ''}`,
      bad.text),
  };
}

/* ---- conditions as EXPRESSIONS ---------------------------------------------------------

   A condition used to be one sensor — a flat `{ type }`. With `NOT`, `AND` and `OR` it becomes
   a tree, and `parseCondition` above stays exactly what it was: the reader for ONE sensor, with
   the diagnostics that make a mistyped sensor explainable. This layer sits on top of it.

   Precedence is PYTHON'S, because the language is "close to Python" by owner decision: `NOT`
   binds tightest, then `AND`, then `OR`. So

       NOT IS WALL AHEAD AND IS SCROLL HERE  ==  (NOT IS WALL AHEAD) AND (IS SCROLL HERE)
       IS WALL LEFT OR IS WALL RIGHT AND x   ==  IS WALL LEFT OR (IS WALL RIGHT AND x)

   NO PARENTHESES. They are a second grammar to teach and no level needs them; adding them later
   is a decision, not a silent extension. The consequence is that those two groupings are the
   only ones available, which is why precedence has to be RIGHT rather than merely documented —
   a child has no way to override it.

   Shape: `{ op: 'not', operand }` and `{ op: 'and' | 'or', left, right }`, with sensor leaves
   unchanged so everything that already reads `{ type }` keeps working. */

/* NOT <factor>, or a bare sensor. `NOT NOT x` is accepted and means x: it is silly rather than
   wrong, and refusing it would need a rule the child cannot predict from anything else. */
function parseFactor(line, words, i, end) {
  const w = words[i];
  if (!w || i >= end) {
    return { error: err(line, `This needs something to test — ${sensorList()}.`) };
  }
  if (w.up === 'NOT') {
    if (i + 1 >= end) {
      // `NOT` with nothing after it is its own mistake, not a badly spelled sensor.
      return { error: err(line, `\`NOT\` has to say what it is reversing. Write \`NOT ${SENSORS[0].label}\`.`, w.text) };
    }
    const inner = parseFactor(line, words, i + 1, end);
    if (inner.error) return inner;
    return { cond: { op: 'not', operand: inner.cond }, used: 1 + inner.used };
  }
  if (w.up === 'AND' || w.up === 'OR') {
    // An operator where a test belongs: it has nothing on its left to join.
    return {
      error: err(line, `\`${w.text}\` joins two tests, so it cannot start one. Put a test before it.`, w.text),
    };
  }
  return parseCondition(line, words, i, end);
}

/* One precedence level, left-associative, which is what reading order implies. */
function parseBinary(line, words, i, end, word, nextLevel) {
  const first = nextLevel(line, words, i, end);
  if (first.error) return first;
  let cond = first.cond;
  let used = first.used;
  while (i + used < end && words[i + used].up === word) {
    const at = i + used;
    if (at + 1 >= end) {
      return {
        error: err(line, `\`${words[at].text}\` needs a test after it as well as before it.`, words[at].text),
      };
    }
    const rhs = nextLevel(line, words, at + 1, end);
    if (rhs.error) return rhs;
    cond = { op: word.toLowerCase(), left: cond, right: rhs.cond };
    used += 1 + rhs.used;
  }
  return { cond, used };
}

const parseTerm = (line, words, i, end) => parseBinary(line, words, i, end, 'AND', parseFactor);

/* The entry point `IF` and `UNTIL` both use. Returns the same `{ cond, used }` shape the single
   sensor returned, so neither caller had to learn anything new. */
function parseExpression(line, words, i, end = words.length) {
  const res = parseBinary(line, words, i, end, 'OR', parseTerm);
  if (res.error) return res;
  /* Two tests with no operator between them. The caller's generic "I understood the test, but
     not ..." is true and unhelpful here: the child's mistake is a MISSING word, not a surplus
     one, so say which word is missing. */
  const next = words[i + res.used];
  if (next && i + res.used < end && next.up === 'IS') {
    return {
      error: err(line, 'Two tests need `AND` or `OR` between them to say how they go together.', next.text),
    };
  }
  return res;
}

/* ---- one line -> one statement ------------------------------------------------------- */

/* Parse a single line in isolation. Block structure is NOT decided here — this returns the
   statement (or the block header) and the assembler below hangs bodies off it. */
function parseStatement(entry) {
  const { line, words } = entry;
  const head = words[0];

  switch (head.up) {
    case 'MOVE':
      if (words.length > 1) return { error: trailingWords(line, 'MOVE', words.slice(1)) };
      return { stmt: { type: 'move', line } };

    case 'COLLECT':
      if (words.length > 1) return { error: trailingWords(line, 'COLLECT', words.slice(1)) };
      return { stmt: { type: 'collect', line } };

    case 'TURN': {
      if (words.length === 1) {
        return { error: err(line, '`TURN` needs a direction — `TURN LEFT` or `TURN RIGHT`.', 'TURN') };
      }
      const dir = words[1].up;
      if (dir !== 'LEFT' && dir !== 'RIGHT') {
        const hint = suggest(words[1].text);
        return {
          error: err(line,
            `\`${words[1].text}\` is not a direction I know.${hint ? ` Did you mean \`${hint}\`?` : ''} Use \`TURN LEFT\` or \`TURN RIGHT\`.`,
            words[1].text),
        };
      }
      if (words.length > 2) {
        return { error: err(line, `I understood \`TURN ${dir}\`, but not ${listWords(words.slice(2))}.`, words[2].text) };
      }
      return { stmt: { type: 'turn', dir: dir.toLowerCase(), line } };
    }

    case 'REPEAT': {
      // Bare REPEAT opens the repeat-until shape; the UNTIL arrives as its own line.
      if (words.length === 1) return { header: { type: 'repeatUntil', line } };

      // `REPEAT WHILE ...` — the Programming topic's spelling. Point at Quest's, do not accept.
      if (words[1].up === 'WHILE') {
        return {
          error: err(line,
            'In Quest a counting loop is `REPEAT 5 TIMES`, and a loop that stops on a test is `REPEAT` with `UNTIL ...` on its own line at the end.',
            words[1].text),
        };
      }

      if (!/^-?\d+$/.test(words[1].text)) {
        const hint = suggest(words[1].text);
        return {
          error: err(line,
            `\`REPEAT\` needs a number of times, so \`${words[1].text}\` does not fit.${hint ? ` Did you mean \`${hint}\`?` : ''} Write \`REPEAT 5 TIMES\`, or \`REPEAT\` on its own with \`UNTIL ...\` at the end.`,
            words[1].text),
        };
      }
      const count = Number(words[1].text);
      if (count < 0) {
        return { error: err(line, 'A loop cannot run a negative number of times.', words[1].text) };
      }
      if (words.length === 2) {
        return { error: err(line, `\`REPEAT ${count}\` is not finished — it needs \`TIMES\`. Write \`REPEAT ${count} TIMES\`.`, words[1].text) };
      }
      if (words[2].up !== 'TIMES') {
        const hint = suggest(words[2].text);
        return {
          error: err(line,
            `I expected \`TIMES\` after \`REPEAT ${count}\`, not \`${words[2].text}\`.${hint ? ` Did you mean \`${hint}\`?` : ''}`,
            words[2].text),
        };
      }
      if (words.length > 3) {
        return { error: err(line, `I understood \`REPEAT ${count} TIMES\`, but not ${listWords(words.slice(3))}.`, words[3].text) };
      }
      return { header: { type: 'repeatTimes', count, line } };
    }

    case 'UNTIL': {
      const res = parseExpression(line, words, 1);
      if (res.error) return { error: res.error };
      if (1 + res.used < words.length) {
        return { error: err(line, `I understood the test, but not ${listWords(words.slice(1 + res.used))}.`, words[1 + res.used].text) };
      }
      return { until: { cond: res.cond, line } };
    }

    case 'IF': {
      // THEN closes the header, so find it first and read the condition in between. Doing it
      // this way lets a missing THEN be reported as a missing THEN rather than as a bad test.
      const thenAt = words.findIndex((w, k) => k > 0 && w.up === 'THEN');
      if (thenAt < 0) {
        const res = parseExpression(line, words, 1);
        if (res.error) return { error: res.error };
        return { error: err(line, '`IF` needs `THEN` at the end of the line — `IF IS WALL AHEAD THEN`.', 'IF') };
      }
      const res = parseExpression(line, words, 1, thenAt);
      if (res.error) return { error: res.error };
      if (1 + res.used !== thenAt) {
        return { error: err(line, `I understood the test, but not ${listWords(words.slice(1 + res.used, thenAt))} before \`THEN\`.`, words[1 + res.used].text) };
      }
      if (thenAt !== words.length - 1) {
        return {
          error: err(line,
            `Nothing goes after \`THEN\` on this line. Put ${listWords(words.slice(thenAt + 1))} on the next line, indented.`,
            words[thenAt + 1].text),
        };
      }
      return { header: { type: 'if', cond: res.cond, line } };
    }

    case 'ELSE':
      if (words.length > 1) {
        return {
          error: err(line,
            `\`ELSE\` has no test of its own, so nothing goes after it. Put ${listWords(words.slice(1))} on the next line, indented.`,
            words[1].text),
        };
      }
      return { header: { type: 'else', line } };

    default: {
      /* A keyword in the wrong place is a different mistake from an unknown word. `TIMES` on
         its own is a word the grammar knows perfectly well, so telling the child it is
         unknown would be false. */
      if (KNOWN_WORDS.includes(head.up)) {
        return {
          error: err(line,
            `\`${head.text}\` cannot start a line on its own. A line starts with ${LINE_STARTERS.join(', ')}.`,
            head.text),
        };
      }
      const hint = suggest(head.text);
      return {
        error: err(line,
          `I do not know the word \`${head.text}\`.${hint ? ` Did you mean \`${hint}\`?` : ''}`,
          head.text),
      };
    }
  }
}

/* ---- assembling blocks from indentation ---------------------------------------------- */

/* Build the statement list for one block: every entry indented deeper than `parentIndent`,
   starting at `start`. Returns the statements, the index after the block, and any errors.

   The first line of a block sets its body indent. A later line indented differently but still
   deeper is a mistake worth naming, because the child's intent is genuinely ambiguous. */
function parseBlock(entries, start, parentIndent, errors) {
  const body = [];
  let i = start;
  let bodyIndent = null;

  while (i < entries.length) {
    const entry = entries[i];
    if (entry.indent <= parentIndent) break;
    if (bodyIndent === null) bodyIndent = entry.indent;
    if (entry.indent !== bodyIndent) {
      errors.push(err(entry.line,
        `This line is indented differently from the rest of its block. Line up the lines that belong together.`,
        entry.words[0].text));
      // Treat it as part of this block anyway, so one stray space does not cascade.
    }

    const res = parseStatement(entry);

    if (res.error) { errors.push(res.error); i += 1; continue; }

    if (res.until) {
      errors.push(err(entry.line, '`UNTIL` belongs at the end of a `REPEAT`, lined up with it — not indented inside the block.', 'UNTIL'));
      i += 1;
      continue;
    }

    if (res.stmt) { body.push(res.stmt); i += 1; continue; }

    // A block header: recurse for its body, then handle its tail (UNTIL / ELSE).
    const consumed = parseHeader(entries, i, errors);
    body.push(...consumed.stmts);
    i = consumed.next;
  }

  return { body, next: i };
}

/* A header plus everything that belongs to it. Split out of parseBlock so the top level and
   a nested block go through identical code — the bug where a shape works at top level and
   silently misbehaves one level in is exactly what that avoids. */
function parseHeader(entries, index, errors) {
  const entry = entries[index];
  const res = parseStatement(entry);
  const header = res.header;
  const inner = parseBlock(entries, index + 1, entry.indent, errors);

  if (inner.body.length === 0) {
    const what = header.type === 'if' ? '`IF`'
      : header.type === 'else' ? '`ELSE`'
        : header.type === 'repeatTimes' ? '`REPEAT ... TIMES`' : '`REPEAT`';
    errors.push(err(entry.line,
      `${what} has no lines under it. Indent the lines you want it to control.`,
      entry.words[0].text));
  }

  let next = inner.next;

  if (header.type === 'repeatUntil') {
    // The UNTIL must be the next line at the header's own indent (loops/lesson.js:280-283).
    const tail = entries[next];
    const tailRes = tail && tail.indent === entry.indent ? parseStatement(tail) : null;
    if (!tailRes || !tailRes.until) {
      errors.push(err(entry.line,
        '`REPEAT` needs `UNTIL ...` on its own line at the end, lined up with the `REPEAT`, to say when to stop.',
        'REPEAT'));
      return { stmts: [{ type: 'repeatUntil', cond: null, body: inner.body, line: entry.line }], next };
    }
    return {
      stmts: [{ type: 'repeatUntil', cond: tailRes.until.cond, body: inner.body, line: entry.line, untilLine: tail.line }],
      next: next + 1,
    };
  }

  if (header.type === 'if') {
    // An ELSE at the same indent as the IF belongs to it.
    const tail = entries[next];
    if (tail && tail.indent === entry.indent && tail.words[0].up === 'ELSE') {
      const elseRes = parseStatement(tail);
      if (elseRes.error) {
        errors.push(elseRes.error);
        return { stmts: [{ type: 'if', cond: header.cond, body: inner.body, orelse: null, line: entry.line }], next: next + 1 };
      }
      const elseBody = parseBlock(entries, next + 1, tail.indent, errors);
      if (elseBody.body.length === 0) {
        errors.push(err(tail.line, '`ELSE` has no lines under it. Indent the lines you want it to control.', 'ELSE'));
      }
      return {
        stmts: [{
          type: 'if', cond: header.cond, body: inner.body,
          orelse: elseBody.body, line: entry.line, elseLine: tail.line,
        }],
        next: elseBody.next,
      };
    }
    return { stmts: [{ type: 'if', cond: header.cond, body: inner.body, orelse: null, line: entry.line }], next };
  }

  if (header.type === 'else') {
    // Reached only when ELSE did not follow an IF — parseBlock would otherwise have consumed it.
    errors.push(err(entry.line, '`ELSE` has to come after an `IF`, lined up with it.', 'ELSE'));
    return { stmts: [], next };
  }

  return { stmts: [{ type: 'repeatTimes', count: header.count, body: inner.body, line: entry.line }], next };
}

/* ---- the entry point ------------------------------------------------------------------ */

/* Parse a whole program.

   Returns `{ ok: true, ast, lineCount }` or `{ ok: false, errors, lineCount }`. Errors are
   ordered by source line, because a child reads them top to bottom. ALL errors are reported,
   not just the first — a program with two typos should not need two runs to find them. */
export function parse(source) {
  const entries = lexProgram(source);
  const errors = [];

  // Top level is "indented deeper than -1", which makes column zero an ordinary block and
  // lets the same assembler handle it. See the header note on relative indentation.
  const top = parseBlock(entries, 0, -1, errors);

  if (top.next < entries.length) {
    // parseBlock stops at a line that is not deeper than its parent; at top level with
    // parentIndent -1 that cannot happen, so this is a stray tail rather than a dedent.
    const stray = entries[top.next];
    errors.push(err(stray.line, `I could not fit \`${stray.words[0].text}\` into the program.`, stray.words[0].text));
  }

  errors.sort((a, b) => a.line - b.line);

  if (errors.length > 0) {
    return { ok: false, errors, lineCount: entries.length };
  }
  return { ok: true, ast: { type: 'program', body: top.body }, lineCount: entries.length };
}

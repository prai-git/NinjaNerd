/* Lesson 3 — Combining Tests. CLASSIC script; see common/draw.js.

   Teaching shape: one test answers one question. Real decisions need more than one, and the
   words that join them are `NOT`, `AND` and `OR`. Three things have to be visible:

     NOT reverses one test.
     AND needs BOTH to be true.
     OR  needs EITHER to be true.

   and the fourth, which is the one a listing alone never shows:

     A JOINED TEST CAN STOP EARLY. `AND` whose first test is false already knows the answer, so
     the second is never asked. `OR` whose first is true likewise. The right-hand panel says
     "not asked" rather than printing a verdict, because that is the fact — not a tidy-up.

   WHY THIS IS ITS OWN LESSON (owner, 2026-12-14). The obvious home was a third shape inside
   Conditional Statements, and it was rejected: *"that way we do not muck conditional statement
   lesson"*. It was the right call for a reason beyond tidiness — that lesson is built on one
   reading (`get reading()`), and a combined test needs two. A new lesson chooses its own
   inputs, so the question never arises.

   NOT "Combinatorial Logic": Control Logic (§5b) already teaches Logic Gates and Truth Tables,
   which is combinational logic in the electronics sense. Same words, different subject. The
   overlap is deliberate and good — gates in hardware, operators in software — so the badges
   below name the real Python keywords and the caption says where the child met these before.

   `trace()` is static and pure: it returns the whole evaluation as a list of tests, each one
   recording whether it was ASKED and what it answered. The animation, the panel and the build
   goal all read that one trace, so what is on screen and what the lesson claims cannot differ.

   A DELIBERATE DIVERGENCE FROM THE SIBLING LESSONS, flagged rather than taken quietly:
   Conditionals and Loops give each shape its OWN palette, because a block dropped for one
   shape is meaningless in the other. Here the palette is the same three operators for every
   shape, because all three ARE meaningful — the child's job is to choose which one answers the
   stated goal. Exactly one does, for every shape (see `goalMet`), so the fairness B8 asks for
   holds by construction rather than by keeping the palettes apart. Switching shape still
   clears the pick: a choice that was right for AND is wrong for OR, and leaving it would show
   a stale tick. */

class CombiningTestsLesson {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.raf = null;
    this.phase = 0;
    this.mode = 'watch';
    /* `and` is the default shape on purpose: it is the only one where BOTH readings are live,
       so the controls the child sees first are all doing something. */
    this.op = 'and';
    this.temp = 34;
    this.humidity = 70;
    this.pick = null;
    this.drag = null;
    this.reset();
    this.bindPointer();
  }

  /* The two tests being joined. Fixed thresholds, because the lesson is about the JOIN: a
     child changing what counts as hot would be learning something else. */
  static get THRESHOLDS() { return { temp: 30, humidity: 60 }; }

  /* One palette for every shape — see the divergence note at the top of the file. */
  static blocksFor() {
    return [
      { id: 'and', label: 'AND' },
      { id: 'or', label: 'OR' },
      { id: 'not', label: 'NOT' },
    ];
  }

  /* What each operator MEANS, as a function rather than a table. Everything that needs to know
     the truth of a join goes through this, so the panel, the console and the goal check cannot
     drift apart — and a wrong truth table is the worst thing this topic could teach (§5b). */
  static apply(op, a, b) {
    if (op === 'not') return !a;
    if (op === 'and') return a && b;
    if (op === 'or') return a || b;
    return false;
  }

  // `NOT` reads one test; `AND` and `OR` read two. Used for the listing and for activeInputs.
  static usesBoth(op) { return op === 'and' || op === 'or'; }

  static goalFor(op) {
    if (op === 'not') {
      return { text: 'Goal: say "comfortable" only when the temperature is NOT above 30.', correct: 'not' };
    }
    if (op === 'and') {
      return { text: 'Goal: say "muggy" only when it is hot AND humid — both at once.', correct: 'and' };
    }
    return { text: 'Goal: say "uncomfortable" when it is hot, humid, or both.', correct: 'or' };
  }

  // What the program prints on each branch, per shape.
  static outputsFor(op) {
    if (op === 'not') return { yes: 'comfortable', no: 'too hot' };
    if (op === 'and') return { yes: 'muggy', no: 'bearable' };
    return { yes: 'uncomfortable', no: 'pleasant' };
  }

  /* PURE. The whole evaluation: which tests were asked, what each answered, and what printed.

     `asked` is the teaching. A joined test stops as soon as it knows, so the second test of a
     false AND — or a true OR — is never evaluated. Reporting it as `false` would be a lie; the
     honest answer is that nobody looked. */
  static trace(op, temp, humidity, pick) {
    const t = CombiningTestsLesson.THRESHOLDS;
    const joiner = pick || op;
    const left = { label: `temperature > ${t.temp}`, value: temp > t.temp, asked: true };

    if (joiner === 'not') {
      const result = CombiningTestsLesson.apply('not', left.value, null);
      const out = CombiningTestsLesson.outputsFor(op);
      return { joiner, tests: [left], result, printed: result ? out.yes : out.no };
    }

    // AND already knows when the first is false; OR already knows when the first is true.
    const settled = joiner === 'and' ? !left.value : left.value;
    const right = {
      label: `humidity > ${t.humidity}`,
      value: humidity > t.humidity,
      asked: !settled,
    };
    const result = CombiningTestsLesson.apply(joiner, left.value, right.value);
    const out = CombiningTestsLesson.outputsFor(op);
    return { joiner, tests: [left, right], result, printed: result ? out.yes : out.no };
  }

  /* The listing, as token rows. In build mode the operator is a hole — the pattern Variables
     uses for its line 4 and the reason watch and build are visibly different programs. */
  static listing(op, temp, humidity, pick, build) {
    const t = CombiningTestsLesson.THRESHOLDS;
    const out = CombiningTestsLesson.outputsFor(op);
    const rows = [{ ind: 0, text: `SET temperature TO ${temp}` }];
    if (CombiningTestsLesson.usesBoth(op)) rows.push({ ind: 0, text: `SET humidity TO ${humidity}` });

    const join = build ? (pick ? pick.toUpperCase() : '___') : op.toUpperCase();
    const test = op === 'not'
      ? `IF ${join} temperature > ${t.temp} THEN`
      : `IF temperature > ${t.temp} ${join} humidity > ${t.humidity} THEN`;
    rows.push({ ind: 0, text: test });
    rows.push({ ind: 1, text: `SHOW "${out.yes}"` });
    rows.push({ ind: 0, text: 'ELSE' });
    rows.push({ ind: 1, text: `SHOW "${out.no}"` });
    return rows;
  }

  reset() {
    this.shown = 0;        // how many evaluation steps the child has walked through
    this.drag = null;
    this.draw();
  }

  /* WATCH MODE IGNORES THE DROPPED BLOCK. "Watch it run" means watching a finished program, so
     the operator is the written one; only BUILD mode leaves the hole. Without this the two
     modes render the same picture after a drop, which is the defect §5d records as B9. */
  get effectivePick() { return this.mode === 'build' ? this.pick : null; }

  get full() {
    return CombiningTestsLesson.trace(this.op, this.temp, this.humidity, this.effectivePick);
  }

  // Steps: one per test that could be asked, then one for the line that prints.
  get stepCount() { return this.full.tests.length + 1; }

  step() {
    this.shown = this.shown >= this.stepCount ? 0 : this.shown + 1;
    this.draw();
  }

  setInput(key, value) {
    if (key === 'mode') this.mode = value;
    else if (key === 'op') {
      this.op = value;
      // A choice that answers AND's goal is wrong for OR's, so it must not survive the switch.
      this.pick = null;
    } else if (key === 'temp') this.temp = Number(value);
    else if (key === 'humidity') this.humidity = Number(value);
    this.shown = 0;        // any change re-runs the evaluation from the top
    this.draw();
  }

  getInput(key) {
    if (key === 'mode') return this.mode;
    if (key === 'op') return this.op;
    if (key === 'temp') return this.temp;
    if (key === 'humidity') return this.humidity;
    return null;
  }

  /* NOT reads one test, so the humidity slider would be a control that does nothing — the
     sibling lessons hide exactly this rather than invite a child to move it (conditionals
     `activeInputs`). Both readings are still DRAWN in every shape: the variable is set either
     way, and showing it is honest about the difference between "not set" and "not tested". */
  activeInputs() {
    return CombiningTestsLesson.usesBoth(this.op)
      ? ['mode', 'op', 'temp', 'humidity']
      : ['mode', 'op', 'temp'];
  }

  // ---- drag and drop (build mode) ----------------------------------------------------------

  paletteLayout() {
    return CombiningTestsLesson.blocksFor().map((b, i) => (
      { ...b, x: 100 + i * 200, w: 150, h: 32, y: 556 }
    ));
  }

  slotRect() { return { x: 380, y: 500, w: 150, h: 32 }; }

  toCanvas(e) {
    const r = this.canvas.getBoundingClientRect ? this.canvas.getBoundingClientRect() : null;
    if (!r || !r.width) return { x: e.clientX || 0, y: e.clientY || 0 };
    return {
      x: (e.clientX - r.left) * (this.canvas.width / r.width),
      y: (e.clientY - r.top) * (this.canvas.height / r.height),
    };
  }

  bindPointer() {
    if (!this.canvas || typeof this.canvas.addEventListener !== 'function') return;
    this.canvas.addEventListener('pointerdown', (e) => this.onDown(this.toCanvas(e)));
    this.canvas.addEventListener('pointermove', (e) => this.onMove(this.toCanvas(e)));
    this.canvas.addEventListener('pointerup', (e) => this.onUp(this.toCanvas(e)));
    this.canvas.addEventListener('pointercancel', () => { this.drag = null; });
  }

  onDown({ x, y }) {
    // Only the mode gates dragging — every shape offers the same three blocks.
    if (this.mode !== 'build') return;
    for (const b of this.paletteLayout()) {
      if (PG.inside(b, x, y)) {
        this.drag = { id: b.id, label: b.label, w: b.w, h: b.h, x, y };
        this.draw();
        return;
      }
    }
  }

  onMove({ x, y }) {
    if (!this.drag) return;
    this.drag.x = x; this.drag.y = y;
    this.draw();
  }

  onUp({ x, y }) {
    if (!this.drag) return;
    const drag = this.drag;
    this.drag = null;
    if (PG.inside(this.slotRect(), x, y)) { this.pick = drag.id; this.shown = 0; }
    this.draw();
  }

  /* Judged by COMPARING BEHAVIOUR, never by matching the right word. The dropped operator and
     the one the goal asks for are run over all four combinations of (hot, humid); they pass
     only if they agree everywhere. That is the same rule `DesignLesson.meets()` uses and the
     same reason Quest judges a program by running it: there is more than one way to be wrong,
     and exactly one way to be right, and the difference is behaviour rather than spelling.

     It also gives B8 for free. NOT, AND and OR disagree with each other on at least one corner
     — NOT and AND differ at (false, false), AND and OR at (true, false) — so exactly one of the
     three ever satisfies a given goal. */
  get goalMet() {
    if (!this.pick) return false;
    const want = CombiningTestsLesson.goalFor(this.op).correct;
    for (const a of [false, true]) {
      for (const b of [false, true]) {
        if (CombiningTestsLesson.apply(this.pick, a, b) !== CombiningTestsLesson.apply(want, a, b)) {
          return false;
        }
      }
    }
    return true;
  }

  draw() {
    const ctx = this.ctx;
    PG.clear(ctx);
    const build = this.mode === 'build';
    const t = CombiningTestsLesson.THRESHOLDS;
    const run = this.full;
    const both = CombiningTestsLesson.usesBoth(this.op);

    // ---- the program -----------------------------------------------------------------------
    PG.panel(ctx, { x: 40, y: 80, w: 560, h: 230,
      title: build ? 'PROGRAM — one piece missing' : 'PROGRAM' });

    const rows = CombiningTestsLesson.listing(this.op, this.temp, this.humidity, this.effectivePick, build);
    // The IF line is the one the child is watching; it is the row after the SETs.
    const ifRow = both ? 2 : 1;
    rows.forEach((ln, i) => {
      let state = 'idle';
      if (this.shown > 0 && this.shown <= run.tests.length && i === ifRow) state = 'live';
      if (this.shown === this.stepCount) {
        const yes = run.result;
        if ((yes && i === ifRow + 1) || (!yes && i === rows.length - 1)) state = 'live';
      }
      PG.codeLine(ctx, {
        x: 52, y: 116 + i * 30, w: 536, n: i + 1, indent: ln.ind,
        tokens: PG.tokens(ln.text), state,
      });
    });

    // ---- what each test answered -------------------------------------------------------------
    PG.panel(ctx, { x: 620, y: 80, w: 300, h: 230, title: 'EACH TEST' });

    /* Both readings are drawn in every shape. In NOT the humidity box is dimmed, because the
       variable exists and simply is not part of the decision — that is a different thing from
       not existing, and the slider being inactive already says the rest. */
    PG.varBox(ctx, { x: 648, y: 112, w: 118, h: 52, name: 'temperature', value: this.temp, type: 'number' });
    PG.varBox(ctx, { x: 786, y: 112, w: 110, h: 52, name: 'humidity', value: this.humidity, type: 'number' });
    /* In NOT the humidity variable is set and simply is not part of the decision. Saying so
       beats hiding the box: "not set" and "not tested" are different facts, and the slider
       being inactive already covers the rest. `type` is left as the variable's real type,
       matching every sibling lesson — it is a corner label, not a place for a status. */
    if (!both) {
      PG.text(ctx, 'not part of this test', 841, 176,
        { size: 11, color: PG.COLORS.muted });
    }

    run.tests.forEach((test, i) => {
      const y = 190 + i * 46;
      const reached = this.shown > i;
      let answer = '';
      let color = PG.COLORS.muted;
      if (reached && !test.asked) {
        answer = 'not asked';
      } else if (reached) {
        answer = test.value ? 'true' : 'false';
        color = test.value ? PG.COLORS.live : PG.COLORS.danger;
      }
      PG.text(ctx, test.label, 648, y, { size: 13, mono: true, align: 'left',
        color: reached ? PG.COLORS.text : PG.COLORS.muted });
      PG.text(ctx, answer, 896, y, { size: 13, bold: true, align: 'right', color });
    });

    // ---- what it printed ----------------------------------------------------------------------
    const outLines = this.shown === this.stepCount ? [`SHOW "${run.printed}"`] : [];
    PG.console(ctx, { x: 620, y: 324, w: 300, h: 96, lines: outLines });

    // ---- the caption --------------------------------------------------------------------------
    let msg;
    let color = PG.COLORS.muted;
    if (this.shown === 0) {
      msg = build
        ? 'Drag a word into the hole, then press Step to watch it decide.'
        : 'Press Step to ask each test in turn.';
    } else if (this.shown <= run.tests.length) {
      const test = run.tests[this.shown - 1];
      if (!test.asked) {
        msg = `${run.joiner.toUpperCase()} already knows the answer, so "${test.label}" is never asked.`;
        color = PG.COLORS.accent;
      } else {
        msg = `${test.label} is ${test.value ? 'true' : 'false'}.`;
        color = test.value ? PG.COLORS.live : PG.COLORS.danger;
      }
    } else {
      msg = `${run.joiner.toUpperCase()} says ${run.result ? 'true' : 'false'}, so the program prints "${run.printed}".`;
      color = run.result ? PG.COLORS.live : PG.COLORS.text;
    }
    PG.caption(ctx, { x: 40, y: 324, w: 560, text: msg, color });

    // ---- build it, or the three words -----------------------------------------------------------
    if (build) {
      PG.panel(ctx, { x: 40, y: 442, w: 880, h: 168, title: 'BUILD IT YOURSELF' });
      const goal = CombiningTestsLesson.goalFor(this.op);
      // y=480 for the same reason the sibling lessons use it: the panel title sits at y+17=459,
      // and a 14px line centred lower than this crowds it (§5d, invariant I3).
      PG.text(ctx, goal.text, 56, 480, { size: 14, align: 'left' });

      PG.text(ctx, this.op === 'not' ? 'IF' : 'temperature > 30', 346, 516,
        { size: 13, mono: true, align: 'right', color: PG.COLORS.muted });
      const picked = CombiningTestsLesson.blocksFor().find((b) => b.id === this.pick);
      PG.slot(ctx, { ...this.slotRect(), label: picked ? picked.label : '', hot: !!this.drag });
      PG.text(ctx, this.op === 'not' ? 'temperature > 30 THEN' : 'humidity > 60 THEN', 548, 516,
        { size: 13, mono: true, align: 'left', color: PG.COLORS.muted });

      if (this.pick) {
        const why = this.goalMet
          ? 'That is the one — it agrees with the goal on every combination.'
          : 'Not that one: there is a temperature and humidity where it disagrees with the goal.';
        PG.text(ctx, why, 480, 540,
          { size: 13, color: this.goalMet ? PG.COLORS.live : PG.COLORS.danger });
      }

      for (const b of this.paletteLayout()) {
        PG.block(ctx, { ...b, label: b.label, ghost: this.drag && this.drag.id === b.id });
      }
      if (this.drag) {
        PG.block(ctx, { x: this.drag.x - this.drag.w / 2, y: this.drag.y - 16,
          w: this.drag.w, h: this.drag.h, label: this.drag.label });
      }
    } else {
      PG.panel(ctx, { x: 40, y: 442, w: 880, h: 168, title: 'THE THREE WORDS' });
      /* Three badges on one row. They fit where Conditionals' two long ones once overlapped by
         35px, because these labels are three letters — but the spacing is still measured, not
         guessed, and invariant I3 is what holds it. */
      PG.realName(ctx, { x: 60, y: 476, pseudo: 'NOT', real: 'not' });
      PG.realName(ctx, { x: 340, y: 476, pseudo: 'AND', real: 'and' });
      PG.realName(ctx, { x: 620, y: 476, pseudo: 'OR', real: 'or' });
      PG.text(ctx,
        'Python spells them the same way — words, not symbols. NOT binds tightest, then AND, then OR.',
        60, 512, { size: 12, align: 'left', color: PG.COLORS.muted });
      PG.text(ctx,
        'You met AND, OR and NOT as logic gates in Control Logic. These are the same ideas, written in code.',
        60, 536, { size: 12, align: 'left', color: PG.COLORS.muted });
      PG.text(ctx,
        `A joined test stops as soon as it knows: ${t.temp > 0 ? 'a false AND, or a true OR, never asks the second question.' : ''}`,
        60, 560, { size: 12, align: 'left', color: PG.COLORS.muted });
    }
  }

  start() {
    const tick = () => {
      this.phase += 1;
      this.draw();
      this.raf = requestAnimationFrame(tick);
    };
    if (!this.raf) this.raf = requestAnimationFrame(tick);
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
  }
}

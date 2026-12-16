/* Reference solutions for the Quest levels.

   THESE LIVE IN test/fixtures/ AND NEVER UNDER app/. Everything under app/ is served by
   GitHub Pages, and a child can open devtools — shipping the answers with the puzzle would
   be the one defect no amount of testing could undo.

   `solution` is a program that must solve every variant of its level within its limits.
   `wrong` programs are each paired with the OUTCOME they must produce, so the tests prove
   the level actually discriminates rather than merely that the solution works. */

export const SOLUTIONS = {
  'long-hall': {
    // 6 lines, the limit exactly.
    solution: [
      'REPEAT 12 TIMES',
      '  MOVE',
      'TURN RIGHT',
      'REPEAT 6 TIMES',
      '  MOVE',
      'COLLECT',
    ].join('\n'),
    wrong: [
      // The thing the line limit exists to refuse: walking it one line at a time.
      { why: 'tooManyLines', src: [...Array(18).fill('MOVE'), 'COLLECT'].join('\n') },
      // Walks the first leg but never turns the corner.
      { why: 'notAllScrolls', src: 'REPEAT 12 TIMES\n  MOVE\nCOLLECT' },
      // Right shape, wrong counts.
      { why: 'notAllScrolls', src: 'REPEAT 5 TIMES\n  MOVE\nTURN RIGHT\nREPEAT 4 TIMES\n  MOVE\nCOLLECT' },
    ],
  },

  'five-scrolls': {
    // 4 lines; 16 moves + 5 collects = 21 actions, under the 25 limit.
    solution: [
      'REPEAT 16 TIMES',
      '  IF IS SCROLL HERE THEN',
      '    COLLECT',
      '  MOVE',
    ].join('\n'),
    wrong: [
      /* THE ONE THAT MATTERS. Three lines, inside the line limit, and it collects every
         scroll — so without the action limit this level would not need the IF it exists to
         teach. 16 moves + 16 collects = 32 actions. */
      { why: 'tooManyActions', src: 'REPEAT 16 TIMES\n  COLLECT\n  MOVE' },
      // Collects only the one it happens to be standing on at the end.
      { why: 'notAllScrolls', src: 'REPEAT 16 TIMES\n  MOVE\nCOLLECT' },
      // Tests the wrong thing: a wall, not a scroll.
      { why: 'notAllScrolls', src: 'REPEAT 16 TIMES\n  IF IS WALL AHEAD THEN\n    COLLECT\n  MOVE' },
    ],
  },

  'shifting-dojo': {
    // 7 lines, the limit exactly. Feels for the wall, so it does not need the shape.
    solution: [
      'REPEAT',
      '  IF IS WALL AHEAD THEN',
      '    TURN RIGHT',
      '  ELSE',
      '    MOVE',
      'UNTIL IS SCROLL HERE',
      'COLLECT',
    ].join('\n'),
    wrong: [
      /* Hardcoded to the dojo on screen. Solves variant 0 and fails the other two, which is
         the entire reason this level declares variants. */
      { why: 'notAllScrolls', src: 'REPEAT 5 TIMES\n  MOVE\nTURN RIGHT\nREPEAT 4 TIMES\n  MOVE\nCOLLECT' },
      // A loop whose condition can never come true: the classic first bug.
      { why: 'fuel', src: 'REPEAT\n  TURN LEFT\nUNTIL IS SCROLL HERE\nCOLLECT' },
      // Never turns the corner, so it bumps the wall for ever until fuel runs out.
      { why: 'fuel', src: 'REPEAT\n  MOVE\nUNTIL IS SCROLL HERE\nCOLLECT' },
    ],
  },

  /* ---- levels 4-10, prompt 23 -----------------------------------------------------------

     Every solution below was verified by RUNNING it against its level, in every variant, before
     it was written down (prompt 23 §3a). The `wrong` programs are each paired with the OUTCOME
     they must produce, so the tests prove the level DISCRIMINATES rather than merely that the
     solution works.

     Three programs recur across the ladder, which is the ladder working — a child who writes the
     follower at level 6 can bring it to 7, 9 and 10:

       THE FOLLOWER   REPEAT / IF NOT IS WALL RIGHT -> TURN RIGHT / IF IS WALL AHEAD -> TURN LEFT
                      / MOVE / UNTIL IS SCROLL HERE / COLLECT        (8 lines, depth 2)
       ONE-WAY        level 3's rule. Solves a corridor whose corners all turn one way and
                      nothing else — it runs out of fuel from level 5 on.
       TRY-AND-RECOVER probe right, and if that is blocked too, turn back. Depth 2, and enough
                      for a corridor (level 5) but NOT for a tree (level 6). */

  switchback: {
    /* The sensing program, 10 lines. The level's generous 21-line limit also admits a 21-line
       counting program and a 14-line patterned one — all three were run and all three solve.
       This one is the reference because it is the shortest. */
    solution: [
      'REPEAT',
      '  IF IS WALL AHEAD THEN',
      '    TURN RIGHT',
      '    IF IS WALL AHEAD THEN',
      '      TURN LEFT',
      '      TURN LEFT',
      '  ELSE',
      '    MOVE',
      'UNTIL IS SCROLL HERE',
      'COLLECT',
    ].join('\n'),
    wrong: [
      // Right shape, wrong counts — walks into a wall and stops short.
      { why: 'notAllScrolls', src: 'REPEAT 5 TIMES\n  MOVE\nTURN RIGHT\nREPEAT 4 TIMES\n  MOVE\nCOLLECT' },
      // Turns on the spot for ever: the classic first bug, and the one stallReason explains.
      { why: 'fuel', src: 'REPEAT\n  TURN LEFT\nUNTIL IS SCROLL HERE\nCOLLECT' },
    ],
  },

  'left-or-right': {
    // Look before turning — the side sensors are what make this possible in one pass.
    solution: [
      'REPEAT',
      '  IF IS WALL AHEAD THEN',
      '    IF IS WALL LEFT THEN',
      '      TURN RIGHT',
      '    ELSE',
      '      TURN LEFT',
      '  ELSE',
      '    MOVE',
      'UNTIL IS SCROLL HERE',
      'COLLECT',
    ].join('\n'),
    wrong: [
      /* THE ONE THAT MATTERS. Level 3's rule turns the same way at every corner, so on a zigzag
         it pushes into a wall for ever. Without this the level would not need the new sensors. */
      { why: 'fuel', src: 'REPEAT\n  IF IS WALL AHEAD THEN\n    TURN RIGHT\n  ELSE\n    MOVE\nUNTIL IS SCROLL HERE\nCOLLECT' },
      { why: 'fuel', src: 'REPEAT\n  TURN LEFT\nUNTIL IS SCROLL HERE\nCOLLECT' },
    ],
  },

  'neither-way': {
    // The follower, written with NOT. Eight lines, depth 2.
    solution: [
      'REPEAT',
      '  IF NOT IS WALL RIGHT THEN',
      '    TURN RIGHT',
      '  IF IS WALL AHEAD THEN',
      '    TURN LEFT',
      '  MOVE',
      'UNTIL IS SCROLL HERE',
      'COLLECT',
    ].join('\n'),
    wrong: [
      /* THE ONE THAT MATTERS. Level 5's try-and-recover is enough for a corridor and wanders for
         ever in a TREE — this board has a junction and three dead ends. That is the whole reason
         the level exists, so the assertion is what stops it quietly becoming level 5 again. */
      { why: 'fuel', src: 'REPEAT\n  IF IS WALL AHEAD THEN\n    TURN RIGHT\n  IF IS WALL AHEAD THEN\n    TURN LEFT\n    TURN LEFT\n  MOVE\nUNTIL IS SCROLL HERE\nCOLLECT' },
      { why: 'fuel', src: 'REPEAT\n  IF IS WALL AHEAD THEN\n    TURN RIGHT\n  ELSE\n    MOVE\nUNTIL IS SCROLL HERE\nCOLLECT' },
    ],
  },

  'right-hand-rule': {
    solution: [
      'REPEAT',
      '  IF NOT IS WALL RIGHT THEN',
      '    TURN RIGHT',
      '  IF IS WALL AHEAD THEN',
      '    TURN LEFT',
      '  MOVE',
      'UNTIL IS SCROLL HERE',
      'COLLECT',
    ].join('\n'),
    wrong: [
      { why: 'fuel', src: 'REPEAT\n  IF IS WALL AHEAD THEN\n    TURN RIGHT\n  ELSE\n    MOVE\nUNTIL IS SCROLL HERE\nCOLLECT' },
      // Counting cannot cross a junction: it goes wherever the numbers say and stops there.
      { why: 'notAllScrolls', src: 'REPEAT 5 TIMES\n  MOVE\nTURN RIGHT\nREPEAT 4 TIMES\n  MOVE\nCOLLECT' },
    ],
  },

  'scrolls-in-the-maze': {
    /* A COUNTED loop, not repeat-until: there are four scrolls, so `UNTIL IS SCROLL HERE` would
       stop at the first. 40 passes cover the whole maze; measured at 60 actions. */
    solution: [
      'REPEAT 40 TIMES',
      '  IF IS SCROLL HERE THEN',
      '    COLLECT',
      '  IF NOT IS WALL RIGHT THEN',
      '    TURN RIGHT',
      '  IF IS WALL AHEAD THEN',
      '    TURN LEFT',
      '  MOVE',
    ].join('\n'),
    wrong: [
      /* THE ONE THE ACTION LIMIT EXISTS FOR. Collecting on every tile gets all four scrolls and
         fits the line limit, so without the budget the IS SCROLL HERE test would be optional:
         122 actions against 60. */
      { why: 'tooManyActions', src: 'REPEAT 50 TIMES\n  COLLECT\n  IF NOT IS WALL RIGHT THEN\n    TURN RIGHT\n  IF IS WALL AHEAD THEN\n    TURN LEFT\n  MOVE' },
      // Walks the whole maze and never reaches down.
      { why: 'notAllScrolls', src: 'REPEAT 40 TIMES\n  IF NOT IS WALL RIGHT THEN\n    TURN RIGHT\n  IF IS WALL AHEAD THEN\n    TURN LEFT\n  MOVE' },
    ],
  },

  'shifting-maze': {
    solution: [
      'REPEAT',
      '  IF NOT IS WALL RIGHT THEN',
      '    TURN RIGHT',
      '  IF IS WALL AHEAD THEN',
      '    TURN LEFT',
      '  MOVE',
      'UNTIL IS SCROLL HERE',
      'COLLECT',
    ].join('\n'),
    wrong: [
      // Hardcoded to one shape; the other two are different mazes entirely.
      { why: 'notAllScrolls', src: 'REPEAT 5 TIMES\n  MOVE\nTURN RIGHT\nREPEAT 4 TIMES\n  MOVE\nCOLLECT' },
      { why: 'fuel', src: 'REPEAT\n  IF IS WALL AHEAD THEN\n    TURN RIGHT\n  ELSE\n    MOVE\nUNTIL IS SCROLL HERE\nCOLLECT' },
    ],
  },

  'unknown-dojo': {
    /* Eight lines, against a limit of nine. The IF/ELSE spelling of the same rule is nine and
       also solves all four — verified — so the capstone still has more than one right answer
       while refusing anything longer. */
    solution: [
      'REPEAT',
      '  IF NOT IS WALL RIGHT THEN',
      '    TURN RIGHT',
      '  IF IS WALL AHEAD THEN',
      '    TURN LEFT',
      '  MOVE',
      'UNTIL IS SCROLL HERE',
      'COLLECT',
    ].join('\n'),
    wrong: [
      // Correct enough to solve, and eleven lines — refused by the capstone's own limit.
      { why: 'tooManyLines', src: 'REPEAT\n  IF NOT IS WALL RIGHT THEN\n    TURN RIGHT\n  IF IS WALL AHEAD THEN\n    TURN LEFT\n    MOVE\n  MOVE\n  IF IS SCROLL HERE THEN\n    COLLECT\nUNTIL IS SCROLL HERE\nCOLLECT' },
      { why: 'notAllScrolls', src: 'REPEAT 5 TIMES\n  MOVE\nTURN RIGHT\nREPEAT 4 TIMES\n  MOVE\nCOLLECT' },
    ],
  },
};

/* The IF/ELSE spelling of the follower: nine lines, and it solves every variant of the capstone
   too. Kept separate because the assertion about it is specific — a level whose limit is nine
   must accept BOTH spellings, or "more than one way" is not true at the top of the ladder. */
export const FOLLOWER_IF_ELSE = [
  'REPEAT',
  '  IF IS WALL RIGHT THEN',
  '    IF IS WALL AHEAD THEN',
  '      TURN LEFT',
  '  ELSE',
  '    TURN RIGHT',
  '  MOVE',
  'UNTIL IS SCROLL HERE',
  'COLLECT',
].join('\n');

/* THE NEAR-MISS FOLLOWER, found by the owner during V&V on 2026-12-14.

   Written exactly as they typed it, one-space indent and lower case, because both are legal and
   the point is that this is a program a child really writes:

   It looks like the right-hand rule and is not one — it never tests `IS WALL AHEAD`. Where the
   real rule carries straight on with the wall still on its right, this abandons the wall and
   turns left. On every board the levels had at the time it still reached the scroll, so levels 9
   and 10 — whose entire purpose is to prove that only a GENERAL program survives several shapes
   — were certifying a program that is not general.

   Kept here, named, and asserted against: the levels that promise generality must refuse it, and
   the levels that do not promise generality may accept it. A program that works is still a
   solution (§5e) — this is not a ban, it is a boundary. */
export const NEAR_MISS_FOLLOWER = [
  'repeat',
  ' if not is wall right then',
  '  turn right',
  ' else',
  '  if not is wall left then',
  '   turn left',
  ' move',
  'until is scroll here',
  'collect',
].join('\n');

/* A program that hardcodes variant 0 of the shifting dojo. Kept separate because the
   assertion about it is specific: it must solve variant 0 and fail at least one other. */
export const DOJO_HARDCODED = 'REPEAT 5 TIMES\n  MOVE\nTURN RIGHT\nREPEAT 4 TIMES\n  MOVE\nCOLLECT';

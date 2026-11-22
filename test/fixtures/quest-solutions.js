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
};

/* A program that hardcodes variant 0 of the shifting dojo. Kept separate because the
   assertion about it is specific: it must solve variant 0 and fail at least one other. */
export const DOJO_HARDCODED = 'REPEAT 5 TIMES\n  MOVE\nTURN RIGHT\nREPEAT 4 TIMES\n  MOVE\nCOLLECT';

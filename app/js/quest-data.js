/* Quest manifest — the three levels, prompt 22 steps 3.

   An EIGHTH tile on the topics page, and the applied end of the Programming topic: that one
   teaches variables, decisions and loops by watching and then building one statement; this is
   where a child writes a whole program. The ladder is watch -> build -> WRITE.

   OWNER DECISIONS, each asked and answered (2026-11-21) — do not revisit:
     - NO Firebase of any kind. No rules edit, no deploy, no collection. Quest never writes.
     - NO login. Quest is ungated exactly like Games, Control Logic, Electrical Design and
       Programming, none of which call requireLogin.
     - NO storage, not even localStorage. Nothing is persisted, every level is always open,
       and there is no progress, no tick mark and no resume. Consequently no privacy-policy
       change is owed: there is no new storage key to disclose.
     - Nothing is scored, nothing is failed, nothing is timed.
     - app/js/subtopics-data.js is NOT touched — these are not legacy SUBTOPICS entries.
     - Strict grammar, three levels to start.

   MIN_GRADE is a FLOOR, written as one exported constant like all three sibling topics, so it
   picks up any grade added above it rather than needing another edit. topics.js reads the
   constant; it never hardcodes a grade. */
export const MIN_GRADE = 6;

/* ---- how difficulty is actually enforced ----------------------------------------------

   `MOVE` takes no argument and moves one tile (see quest-lang.js). That is the decision
   everything else rests on: if `MOVE 12` were legal, a twelve-tile corridor would need no
   loop at all. Swift Playgrounds' `moveForward()` takes no argument for the same reason.

   `lineLimit` is shown to the child in the goal and makes a loop the only option rather than
   merely the tidy one. It is a STATED CONSTRAINT, not a score — there is no partial credit
   and no penalty, the program either fits or it does not.

   `actionLimit` exists on level 2 only, and it is what makes that level's lesson real.
   Prompt 22 §4a says "COLLECT on every tile wastes moves; the child must test IS SCROLL
   HERE" — and that sentence is only TRUE if wasted moves cost something. Without it,
   `REPEAT 16 TIMES / COLLECT / MOVE` is three lines, fits the line limit, and collects every
   scroll, so the IF the level exists to teach would be optional. Counting MOVE/TURN/COLLECT
   (never the tests, never the loop headers) is what distinguishes the two programs:
   21 actions for the thoughtful one, 32 for the blind one. */

/* ---- the levels ------------------------------------------------------------------------ */

export const LEVELS = [
  {
    slug: 'long-hall',
    name: 'The Long Hall',
    description: 'A straight hall, a corner, and a scroll at the end. Too far to walk one line at a time.',
    icon: 'fa-shoe-prints',
    color: 'primary',
    /* `teaches` records what the level is FOR. It is no longer the badge text — the card
       shows "Quest 1 of 3" and so on since 2026-11-22 (owner) — but it is still the one place
       each level's purpose is written down, and the tests read it. */
    teaches: 'A counting loop',
    /* Twelve tiles east, then six south. Eighteen MOVE lines plus a turn and a collect is
       twenty lines, so the six-line limit cannot be met without REPEAT. */
    grid: [
      'N............',
      '############.',
      '############.',
      '############.',
      '############.',
      '############.',
      '############S',
    ],
    startFacing: 0,          // east
    lineLimit: 6,
    goal: 'Collect the scroll.',
    hints: [
      'The ninja takes the same single step over and over. Is there a word that means "do this again"?',
      'A counting loop. `REPEAT 12 TIMES` runs the lines indented under it twelve times — and the hall has two legs of different lengths.',
      'REPEAT ___ TIMES\n  MOVE\nTURN ___\nREPEAT ___ TIMES\n  MOVE\n___',
    ],
  },

  {
    slug: 'five-scrolls',
    name: 'Five Scrolls',
    description: 'Five scrolls hidden along one hall — but not on every tile. Looking before you grab is the whole trick.',
    icon: 'fa-scroll',
    color: 'info',
    teaches: 'IF inside a loop',
    /* Scrolls at x = 2, 5, 6, 10, 14. Two are adjacent on purpose: an evenly spaced row
       invites "every third tile" pattern-matching instead of a test. */
    grid: [
      '#################',
      'N.S..SS...S...S..',
      '#################',
    ],
    startFacing: 0,
    lineLimit: 6,
    // 16 moves + 5 collects = 21 for the thoughtful program; 16 + 16 = 32 for the blind one.
    actionLimit: 25,
    goal: 'Collect all five scrolls.',
    hints: [
      'Most of these tiles are empty. What could the ninja check before it tries to pick something up?',
      '`IF IS SCROLL HERE THEN` tests the tile the ninja is standing on, and only the line indented under it runs when the test is true.',
      'REPEAT ___ TIMES\n  IF IS ______ HERE THEN\n    ___\n  MOVE',
    ],
  },

  {
    slug: 'shifting-dojo',
    name: 'The Shifting Dojo',
    description: 'Three dojos, all different shapes. Write one program that solves every one of them.',
    icon: 'fa-dungeon',
    color: 'warning',
    teaches: 'Sensing, IF / ELSE and REPEAT ... UNTIL',
    /* THE VARIANTS ARE THE POINT OF THIS LEVEL. Three halls of different leg lengths, so a
       program that counts tiles can fit at most one of them. The only thing that solves all
       three is feeling for the wall and repeating until the scroll is underfoot.
       Authored and fixed, never random, so the level stays reproducible and testable.
       Every corner is a RIGHT turn: with only IS WALL AHEAD to go on, a left-hand corner
       cannot be told apart from the way the ninja came, and teaching a child a rule that
       silently fails on some corners would be worse than not teaching one. */
    grid: [
      '########',
      '#N.....#',
      '######.#',
      '######.#',
      '######.#',
      '######S#',
      '########',
    ],
    variants: [
      // 5 east, 4 south — the one the child sees on screen.
      [
        '########',
        '#N.....#',
        '######.#',
        '######.#',
        '######.#',
        '######S#',
        '########',
      ],
      // 3 east, 7 south.
      [
        '######',
        '#N...#',
        '####.#',
        '####.#',
        '####.#',
        '####.#',
        '####.#',
        '####.#',
        '####S#',
        '######',
      ],
      // 7 east, 2 south.
      [
        '##########',
        '#N.......#',
        '########.#',
        '########S#',
        '##########',
      ],
    ],
    startFacing: 0,
    lineLimit: 7,
    /* The goal NAMES the three dojos, and quest-play.html now draws all three beside it with
       a pass/fail pip each (owner V&V, 2026-11-21: "shifting dojo says 'works in all three'
       — what three? I am not understanding that"). The sentence was true and the screen
       showed one dojo, so it referred to something invisible. Copy and UI were both wrong;
       both are fixed, because rewording alone would still leave the other two unseen. */
    goal: 'Collect the scroll. The same program has to solve all three dojos below.',
    hints: [
      'The three dojos are different lengths, so counting steps cannot work in all of them. What can the ninja feel without knowing the shape?',
      '`IS WALL AHEAD` tests the tile straight in front. `REPEAT ... UNTIL` keeps going until something becomes true, and it checks AFTER each pass — so it always runs at least once.',
      'REPEAT\n  IF IS ____ AHEAD THEN\n    TURN ___\n  ELSE\n    ___\nUNTIL IS ______ ____\n___',
    ],
  },

  /* ---- LEVELS 4-10, prompt 23 -------------------------------------------------------------

     Seven more, taking Quest from three levels to ten. Two things make them harder than level 3
     rather than merely longer:

       MORE THAN ONE CORRECT PROGRAM. `meets()` judges by RUNNING the program, so a level
       accepts anything that works. `lineLimit` and `variants` are the dials: a generous limit
       admits counting, patterned and sensing alike; variants of different shape kill every
       solution except the general one.

       DEPTH IS CAPPED AT 3 (owner: "I do not want too much nesting of commands"). That is what
       `IS WALL LEFT` / `IS WALL RIGHT` buy — a right-hand-rule follower needs four levels with
       only the forward sensor, and three with the side ones.

     EVERY GRID BELOW WAS VERIFIED BY RUNNING ITS SOLUTION, not by reading it. Three separate
     defects were caught that way and would all have shipped looking reasonable: a corridor that
     overshot its own opening, a maze with an ISOLATED REGION whose scroll could never be
     reached, and a scroll placed off the follower's path — a wall-follower only traverses the
     wall-connected component it starts against, so scroll placement is DERIVED from the path. */

  {
    slug: 'switchback',
    name: 'The Switchback',
    description: 'A corridor that doubles back on itself. There is more than one way to walk it — find any of them.',
    icon: 'fa-left-right',
    color: 'success',
    teaches: 'One maze, several valid programs',
    /* Serpentine: each leg ends exactly AT its opening, and the corners alternate left and
       right, so level 3's one-way turn rule cannot solve it. */
    grid: [
      '############',
      '#N.........#',
      '##########.#',
      '#..........#',
      '#.##########',
      '#..........#',
      '##########.#',
      '#S.........#',
      '############',
    ],
    startFacing: 0,
    /* GENEROUS ON PURPOSE — this is the level that demonstrates "more than one way". Measured:
       counting needs 21 lines, patterned 14, sensing 10. A limit of 21 admits all three; drop it
       to 14 and the level silently becomes a different, narrower lesson. */
    lineLimit: 21,
    goal: 'Collect the scroll. Several different programs solve this one — any of them counts.',
    hints: [
      'The hall turns back on itself again and again. Is every corner the same way round?',
      'Two ways in: count the tiles on each leg, or feel for the wall and let the ninja work the corners out. `IS WALL AHEAD` tests the tile in front; `REPEAT ... UNTIL` keeps going until something is true.',
      'REPEAT\n  IF IS ____ ____ THEN\n    TURN ____\n    IF IS ____ ____ THEN\n      TURN ____\n      TURN ____\n  ELSE\n    ____\nUNTIL IS ______ ____\n___',
    ],
  },

  {
    slug: 'left-or-right',
    name: 'Left or Right',
    description: 'The corners go both ways now. The ninja can feel what is beside it, not just ahead.',
    icon: 'fa-compass',
    color: 'info',
    teaches: 'IS WALL LEFT and IS WALL RIGHT',
    /* A zigzag whose corners alternate. Level 3's rule runs out of fuel here — asserted in the
       fixtures — which is what makes the side sensors worth having rather than merely available. */
    grid: [
      '##########',
      '#N...#...#',
      '####.#.#.#',
      '#....#.#.#',
      '#.####.#.#',
      '#......#.#',
      '########.#',
      '#S.......#',
      '##########',
    ],
    startFacing: 0,
    // Sensing is 10 lines, try-and-recover 9. Both fit; the one-way rule does not solve it at all.
    lineLimit: 11,
    goal: 'Collect the scroll. Some corners turn left and some turn right.',
    hints: [
      'Turning the same way at every corner walked into a wall. How could the ninja tell which way is open before it turns?',
      '`IS WALL LEFT` and `IS WALL RIGHT` test the tiles either side of the ninja, the same left and right that `TURN` uses. Look first, then turn.',
      'REPEAT\n  IF IS ____ ____ THEN\n    IF IS ____ ____ THEN\n      TURN _____\n    ELSE\n      TURN ____\n  ELSE\n    ____\nUNTIL IS ______ ____\n___',
    ],
  },

  {
    slug: 'neither-way',
    name: 'Neither Way',
    description: 'Dead ends. Sometimes the way ahead and the way beside are both blocked, and the ninja has to notice before it pushes on.',
    icon: 'fa-ban',
    color: 'danger',
    /* `AND` was claimed here and is NOT required: the reference solution uses `NOT` only, and
       nesting an IF inside an IF always substitutes for joining two tests, so no board can force
       `AND`. The owner found a program that solves this level without it. The hint still OFFERS
       `AND` as the shorter way to say "both blocked" — teaching it is honest, requiring it is
       not. Label corrected rather than the level reshaped (owner V&V, 2026-12-14). */
    teaches: 'NOT inside a wall follower, and surviving a dead end',
    /* One junction and three dead ends — a TREE, which a forward-only probe wanders for ever.
       The fixtures assert that: level 5's try-and-recover runs out of fuel here. */
    grid: [
      '###########',
      '#N........#',
      '###.##.##.#',
      '#...#..#..#',
      '#.#####.#.#',
      '#.....#.#.#',
      '#####.#.#.#',
      '#S....#...#',
      '###########',
    ],
    startFacing: 0,
    // The follower is 8 lines with NOT, 9 with IF/ELSE. Tight enough to refuse a long hardcode.
    lineLimit: 10,
    goal: 'Collect the scroll. This dojo has dead ends — paths that stop and go nowhere.',
    hints: [
      'The ninja walks into a pocket with no way on. What does it have to notice to back out instead of pushing forward?',
      '`NOT` reverses a test and `AND` joins two, so `NOT IS WALL RIGHT` means "the right is open" and `IS WALL AHEAD AND IS WALL RIGHT` means both are blocked. Keeping one hand on the wall gets you out of any dead end.',
      'REPEAT\n  IF ___ IS ____ _____ THEN\n    TURN _____\n  IF IS ____ ____ THEN\n    TURN ____\n  ____\nUNTIL IS ______ ____\n___',
    ],
  },

  {
    slug: 'right-hand-rule',
    name: 'The Right Hand Rule',
    description: 'A real maze with junctions. One old trick solves any of them: keep one hand on the wall and never let go.',
    icon: 'fa-hand-point-right',
    color: 'primary',
    teaches: 'The wall-following algorithm',
    /* Three junctions. Verified: the follower solves it in 18 actions; level 3's one-way rule
       runs out of fuel. */
    grid: [
      '#############',
      '#N..........#',
      '#.###.#####.#',
      '#.#...#...#.#',
      '#.#.###.#.#.#',
      '#...#...#...#',
      '###.#.#####.#',
      '#...#.....#.#',
      '#.#######.#.#',
      '#S........#.#',
      '#############',
    ],
    startFacing: 0,
    lineLimit: 10,
    goal: 'Collect the scroll. The maze branches — some turnings are the wrong way.',
    hints: [
      'A maze with junctions cannot be walked by counting. What rule works without knowing the shape at all?',
      'The right-hand rule: if the wall on your right falls away, turn right and follow it; if you are blocked ahead, turn left. Then take a step. That alone escapes any maze of this kind.',
      'REPEAT\n  IF ___ IS ____ _____ THEN\n    TURN _____\n  IF IS ____ ____ THEN\n    TURN ____\n  ____\nUNTIL IS ______ ____\n___',
    ],
  },

  {
    slug: 'scrolls-in-the-maze',
    name: 'Scrolls in the Maze',
    description: 'Four scrolls scattered through a maze. Follow the wall, and look down as you go.',
    icon: 'fa-scroll',
    color: 'warning',
    teaches: 'IS SCROLL HERE inside the follower',
    /* FOUR scrolls, so `UNTIL IS SCROLL HERE` cannot be the stop condition — it would stop at
       the first one. A counted loop is the only shape that works, which is why this level comes
       after the follower is understood.

       Every scroll sits ON THE FOLLOWER'S PATH, derived from it rather than guessed. An earlier
       board had one in a region the follower never enters, and no number of passes collected it. */
    grid: [
      '###########',
      '#N........#',
      '###.##.##.#',
      '#.S.#..#..#',
      '#.#####.#.#',
      '#..S..#.#.#',
      '#####.#.#.#',
      '#S..S.#...#',
      '###########',
    ],
    startFacing: 0,
    lineLimit: 10,
    /* Measured: testing before collecting costs 60 actions; collecting on every tile costs 122.
       A limit of 80 separates them, which is what makes the IS SCROLL HERE test necessary rather
       than merely tidy — the same lever level 2 uses. */
    actionLimit: 80,
    goal: 'Collect all four scrolls. Picking up on every tile wastes moves.',
    hints: [
      'Only four tiles hold a scroll. What could the ninja check before it reaches down?',
      '`IS SCROLL HERE` tests the tile underfoot. There is more than one scroll, so `UNTIL IS SCROLL HERE` would stop at the first — a counted loop runs the follower long enough to cover the whole maze.',
      'REPEAT __ TIMES\n  IF IS ______ ____ THEN\n    _______\n  IF ___ IS ____ _____ THEN\n    TURN _____\n  IF IS ____ ____ THEN\n    TURN ____\n  ____',
    ],
  },

  {
    slug: 'shifting-maze',
    name: 'The Shifting Maze',
    description: 'Four mazes, all different shapes. Write one program that gets through every one.',
    icon: 'fa-shuffle',
    color: 'info',
    teaches: 'Generality: counting cannot work',
    /* THREE DIFFERENT MAZES, the lever level 3 introduced, now at maze scale. Different sizes and
       different shapes, so a program that counts tiles fits at most one of them. Authored and
       fixed, never random, so the level stays reproducible and testable. */
    grid: [
      '#########',
      '#N..#...#',
      '#.#.#.#.#',
      '#.#...#.#',
      '#.#####.#',
      '#.....#.#',
      '#####.#.#',
      '#S....#.#',
      '#########',
    ],
    variants: [
      [
        '#########',
        '#N..#...#',
        '#.#.#.#.#',
        '#.#...#.#',
        '#.#####.#',
        '#.....#.#',
        '#####.#.#',
        '#S....#.#',
        '#########',
      ],
      [
        '###########',
        '#N..#.....#',
        '#.#.#.###.#',
        '#.#...#...#',
        '#.#####.#.#',
        '#.....#.#.#',
        '#####.#.#.#',
        '#S....#...#',
        '###########',
      ],
      [
        '#########',
        '#N......#',
        '#.#####.#',
        '#.#...#.#',
        '#.#.#.#.#',
        '#...#...#',
        '###.#####',
        '#...#...#',
        '#.#...#.#',
        '#S#####.#',
        '#########',
      ],
      [
        /* THE DISCRIMINATING BOARD (owner V&V, 2026-12-14). The owner wrote a nine-line program
           that solved six levels:

               REPEAT / IF NOT IS WALL RIGHT THEN TURN RIGHT / ELSE / IF NOT IS WALL LEFT THEN
               TURN LEFT / MOVE / UNTIL IS SCROLL HERE / COLLECT

           It never tests `IS WALL AHEAD`, so it is NOT a wall follower: where the real rule goes
           straight on with the wall still on its right, this one abandons the wall and turns
           left. On every board the level had, that still reached the scroll — so the levels
           whose whole purpose is to prove generality were certifying a program that is not
           general.

           This corridor opens to the LEFT after a right-hand leg, which is exactly where the two
           rules part company: the follower solves it, the near-miss circles until the fuel runs
           out. Level 3's one-way rule and a counting program both fail it too, so adding it
           narrows nothing else. */
        '#########',
        '#N......#',
        '#######.#',
        '#.......#',
        '#.#######',
        '#.......#',
        '#S#######',
        '#########',
      ],
    ],
    startFacing: 0,
    lineLimit: 10,
    goal: 'Collect the scroll. The same program has to solve all four mazes below.',
    hints: [
      'The mazes are different shapes, so no count of steps fits more than one. What did the right-hand rule need to know about the shape?',
      'Nothing — that is the point. A follower that only reads the walls beside and ahead of it works in a maze it has never seen.',
      'REPEAT\n  IF ___ IS ____ _____ THEN\n    TURN _____\n  IF IS ____ ____ THEN\n    TURN ____\n  ____\nUNTIL IS ______ ____\n___',
    ],
  },

  {
    slug: 'unknown-dojo',
    name: 'The Unknown Dojo',
    description: 'Five dojos you have not seen, of five different shapes. One program, nine lines, all five.',
    icon: 'fa-dice-d20',
    color: 'dark',
    teaches: 'Writing for a dojo you cannot see',
    /* THE CAPSTONE. Four variants of four different shapes AND a tight line limit, so neither
       counting nor a per-shape special case can survive. */
    grid: [
      '#########',
      '#N..#...#',
      '#.#.#.#.#',
      '#.#...#.#',
      '#.#####.#',
      '#.....#.#',
      '#####.#.#',
      '#S....#.#',
      '#########',
    ],
    variants: [
      [
        '#########',
        '#N..#...#',
        '#.#.#.#.#',
        '#.#...#.#',
        '#.#####.#',
        '#.....#.#',
        '#####.#.#',
        '#S....#.#',
        '#########',
      ],
      [
        '#############',
        '#N..#.......#',
        '#.#.#.#####.#',
        '#.#.......#.#',
        '#.#####.#.#.#',
        '#.....#.#.#.#',
        '#####.#.#.#.#',
        '#S....#...#.#',
        '#############',
      ],
      [
        '#########',
        '#N......#',
        '#.#####.#',
        '#.#...#.#',
        '#.#.#.#.#',
        '#...#...#',
        '###.#####',
        '#...#...#',
        '#.#...#.#',
        '#S#####.#',
        '#########',
      ],
      [
        '###########',
        '#N........#',
        '###.##.##.#',
        '#...#..#..#',
        '#.#####.#.#',
        '#.....#.#.#',
        '#####.#.#.#',
        '#S....#...#',
        '###########',
      ],
      [
        /* THE DISCRIMINATING BOARD (owner V&V, 2026-12-14). The owner wrote a nine-line program
           that solved six levels:

               REPEAT / IF NOT IS WALL RIGHT THEN TURN RIGHT / ELSE / IF NOT IS WALL LEFT THEN
               TURN LEFT / MOVE / UNTIL IS SCROLL HERE / COLLECT

           It never tests `IS WALL AHEAD`, so it is NOT a wall follower: where the real rule goes
           straight on with the wall still on its right, this one abandons the wall and turns
           left. On every board the level had, that still reached the scroll — so the levels
           whose whole purpose is to prove generality were certifying a program that is not
           general.

           This corridor opens to the LEFT after a right-hand leg, which is exactly where the two
           rules part company: the follower solves it, the near-miss circles until the fuel runs
           out. Level 3's one-way rule and a counting program both fail it too, so adding it
           narrows nothing else. */
        '#########',
        '#N......#',
        '#######.#',
        '#.......#',
        '#.#######',
        '#.......#',
        '#S#######',
        '#########',
      ],
    ],
    startFacing: 0,
    /* TIGHT. The follower written with NOT is 8 lines; written with IF/ELSE it is 9. Both fit,
       and nothing longer does — which is the whole point of the capstone. */
    lineLimit: 9,
    goal: 'Collect the scroll in all five dojos below, with one program of nine lines or fewer.',
    hints: [
      'You have written this program already. Which of your earlier ones never needed to know the shape of the dojo?',
      'The wall follower. It reads only what is beside and ahead of the ninja, so the shape of the maze never enters into it.',
      'REPEAT\n  IF ___ IS ____ _____ THEN\n    TURN _____\n  IF IS ____ ____ THEN\n    TURN ____\n  ____\nUNTIL IS ______ ____\n___',
    ],
  },
];

export function levelBySlug(slug) {
  return LEVELS.find((l) => l.slug === slug) || null;
}

/* ---- what the status line says --------------------------------------------------------

   One message per outcome, in one place, so the status line and the first hint describe the
   same run in the same words. Keyed by quest-vm's OUTCOME values; kept here rather than in
   the VM because this is copy, and the VM is logic. */
export const OUTCOME_TEXT = {
  solved: 'Solved. The scroll is yours.',
  empty: 'Nothing to run yet — write a program on the left.',
  tooManyLines: 'That works, but it is too long for this level.',
  tooManyActions: 'All the scrolls, but the ninja did far more than it needed to.',
  fuel: 'The program never stopped. Is the UNTIL condition ever true?',
  notAllScrolls: 'The program finished, but not every scroll was collected.',
};

/* What to say when a program never stopped, chosen by WHY it never stopped (quest-vm
   `stallReason`). One message per reason, here rather than in the VM, because this is copy.

   OUTCOME_TEXT.fuel asks about the UNTIL condition, and that is the right question only for a
   program that is actually travelling. For one that never moves, it sends the child to check
   something already correct — which is what happened (owner, 2026-11-21: "my code was missing
   move, that is why character was not moving"). The machine knew; it just never said. */
export const STALL_TEXT = {
  noAction: 'The program never stopped — and the ninja never moved, turned or collected '
    + 'anything. Nothing in it changes the world, so `IS SCROLL HERE` can never become true. '
    + 'Does the loop need a `MOVE` inside it?',
  noMove: 'The program never stopped. The ninja turned, but it never travelled to another '
    + 'tile — so `IS SCROLL HERE` is asked about the same square every time. Add a `MOVE` so '
    + 'it actually goes somewhere.',
  untilNeverTrue: 'The program never stopped. Is the UNTIL condition ever true?',
};

/* And the same split for the first hint press, so the lightbulb does not send the child back
   to the condition when the condition was never the problem. */
export const STALL_NUDGE = {
  noAction: 'Read your loop body and ask: after it runs once, what is different? If the answer '
    + 'is "nothing", the loop can never end. Which command makes the ninja go somewhere?',
  noMove: 'The ninja is turning on the spot. Turning changes which way it faces, not which '
    + 'tile it is on — and `IS SCROLL HERE` asks about the tile. What has to happen between '
    + 'the turns?',
};

/* The first hint press can reflect what actually went wrong instead of opening with the
   generic question — the machine already knows the outcome, so using it costs nothing.
   Falls through to the level's own first hint for a run that simply did not reach the goal. */
export const OUTCOME_NUDGE = {
  tooManyLines: 'Your program is right but too long. Which lines repeat? Those are the ones a loop can do for you.',
  tooManyActions: 'Every scroll was collected, but the ninja acted far more than it had to. What is it doing on the empty tiles?',
  fuel: 'The ninja never stopped, so the UNTIL condition was never true. What has to become true for the loop to end?',
};

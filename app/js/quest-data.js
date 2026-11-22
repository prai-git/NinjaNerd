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

/* Quest renderer — a three-quarter top-down view of a dojo. Prompt 22 step 4, rebuilt
   2026-11-21 after the owner's first V&V.

   AN ES MODULE, unlike every lesson script under app/static/. Those must be classic scripts
   because lesson.js resolves a lesson's class off the global lexical binding a top-level
   `class X {}` creates, and an `export` breaks that silently. Quest has its OWN player with
   no dynamic class resolution, so it can import properly — and should, rather than copying a
   trap it does not need. (CLAUDE.md §5b records the trap; this is the one topic exempt.)

   ---- WHY THIS WAS REWRITTEN -----------------------------------------------------------

   The first version drew a 2:1 ISOMETRIC board and the owner rejected it on sight, in three
   words that were all accurate: "a black cuboid and a chequered walkway", seen "from
   sideways". Each had a cause in this file, and none of them was a bug any test could see —
   every invariant asks "is anything broken?" and none asks "is this any good?":

     1. EVERY '#' in the grid was drawn as a block. The grids are authored as data for the
        VM, where `IS WALL AHEAD` only needs "is this tile solid" — so The Long Hall drew
        all 72 of its wall tiles (79% of the board), in one flat fill with no separating
        stroke. Seventy-two touching blocks of one colour ARE a cuboid.
     2. The floor was `(x + y) % 2` alternating between two greys. That is a chequerboard;
        the owner's word for it was the code's word for it.
     3. The projection put the camera over a CORNER, so a corridor running east travelled
        diagonally and every block showed its left and right faces. There was no front.

   ---- WHAT IT DRAWS NOW ----------------------------------------------------------------

   THREE-QUARTER TOP-DOWN, which is defined as the view where "both the top and front of an
   object are seen at the same time" — the owner's requirement verbatim. The camera is above
   and to the south: +x is right, +y is down, and a wall shows its top rail and its front
   face. Walls are drawn back to front by row, which is the standard ordering for this view.

   The dojo vocabulary is researched rather than invented, because "make it look nicer" with
   no reference is how the first version happened:

     - TATAMI. A real mat is a 2:1 rectangle of igusa rush bound at the edge with cloth
       called heri, traditionally dark green or black, and a room is laid so that at most
       three mat corners meet. One tile reads as one mat here (the 0.58 foreshortening makes
       a square tile very nearly 2:1 on screen), the heri is drawn as the binding, and the
       GRAIN DIRECTION alternates while the colour does not. That last clause is the whole
       difference from a chequerboard: a chequerboard alternates FILL, which reads as a game
       board; tatami alternates WEAVE, which reads as a floor. The binding grid is also
       useful — a child counting tiles for `REPEAT n TIMES` can see them.
     - SHOJI. A translucent paper panel reinforced with a wooden lattice, in a timber frame.
       That is what the tall walls are.

   WALLS ARE CULLED TO THE EDGE OF THE FLOOR, and an enclosing ring is drawn one tile outside
   the grid. Both follow from the VM rather than being decoration:
     - a wall tile with no floor among its eight neighbours is interior rock nobody can ever
       reach or see past, so drawing it only builds the cuboid. The Long Hall goes from 72
       blocks to 17, the Shifting Dojo from 46 to 26. The GRID DATA IS UNTOUCHED, so
       `IS WALL AHEAD` answers exactly as before — this is a drawing decision, not a world
       decision.
     - `world.isWall` returns TRUE out of bounds (quest-vm.js:69), so everything beyond the
       grid genuinely is wall in the only model that matters. Drawing one ring of it is that
       model made visible, and it is what encloses The Long Hall, whose grid has no east
       column and used to end in mid-air.

   WALL HEIGHT DEPENDS ON WHICH SIDE OF THE FLOOR THE WALL IS ON, and this is the one piece
   of geometry here that is load-bearing rather than decorative. The camera looks from the
   south, so a wall rises UP the screen and covers part of the row behind it. A wall north of
   the corridor (floor to its south) is the back wall: it can be full height, because what it
   covers is more wall. A wall south of the corridor stands between the camera and the floor,
   so it is drawn as a LOW rail — tall there would hide the corridor the child is watching.
   Zelda-likes solve the same problem the same way. WALL_LOW is therefore a correctness
   constraint and is swept as one, not a taste setting.

   THIS MODULE DRAWS NO TEXT except the completion banner. Every label, goal, status line and
   diagnostic is DOM. Deliberate: canvas text neither clips nor complains, and §5d records a
   caption running off the left edge and two badges overlapping by 35px — three review rounds
   of defects that this removes as a class rather than testing for. */

/* ---- palette ---------------------------------------------------------------------------

   Anchored to app/assets/css/site.css (--nn-primary #2c3e50, --nn-accent #e67e22) and to the
   page's own #667eea -> #764ba2 gradient, so the dark stage is in the site's violet-slate
   family rather than a generic black. The dojo is LIT and the surround is dark, which is the
   single largest contributor to it reading as a place instead of a diagram. */
export const C = {
  /* The ground beyond the dojo: a raked stone garden, cool grey-green.

     This replaced a dark violet-to-black slab with a purple room light, which the owner
     rejected on sight ("I am not liking the purple and black background"). The dark version
     was chosen to make the dojo read as LIT, and it did — but the site is white cards on a
     violet page, and a near-black panel inside a white card fights both. A karesansui dry
     garden is the authentic surround for a tatami room, it is light, and being cool and grey
     it still throws the warm straw floor forward, which is the contrast the dark slab was
     bought for. */
  gardenTop: '#eaeee9',
  gardenBottom: '#d5dbd4',
  rake: 'rgba(120,134,122,0.18)',

  // Tatami. ONE mat colour — the pattern is grain and binding, never alternating fill.
  mat: '#d8d3ab',
  matWarm: '#ded9b4',
  matGrain: 'rgba(96,86,46,0.11)',
  heri: '#35503c',
  heriHi: 'rgba(255,255,255,0.13)',

  // Shoji: paper, lattice, timber frame.
  paperHi: '#f5f1e4',
  paperLo: '#ddd7c3',
  lattice: 'rgba(120,96,66,0.55)',
  timber: '#6d543a',
  timberDark: '#483826',
  timberHi: '#8f7250',

  // The low camera-side rail: solid timber, no paper — you are looking at its top, not
  // through it.
  rail: '#7b6143',
  railHi: '#9c7f5b',
  railDark: '#4f3d29',

  castShadow: 'rgba(12,10,22,0.34)',

  ninja: '#2c3e50', ninjaHood: '#22303d', sash: '#e67e22', eye: '#ffffff',
  shadow: 'rgba(10,8,20,0.36)',

  scroll: '#f7e4b6', scrollEnd: '#d9a84b', scrollGlow: 'rgba(230,126,34,0.34)',
  daisTop: '#4a4068', daisSide: '#352d4c',
  mon: 'rgba(230,126,34,0.26)',

  lantern: '#ffd8a1', lanternCore: '#fff3dc', lanternGlow: 'rgba(255,190,105,0.20)',
  lanternFrame: '#8d3b2d',

  spark: '#e67e22',
  bannerBg: 'rgba(25,135,84,0.94)', bannerText: '#ffffff',
};

/* ---- projection ------------------------------------------------------------------------

   Oblique three-quarter: no rotation, only foreshortening. A tile is `tw` wide and `th` deep
   on screen, and `project` returns the tile's CENTRE.

   TILT is what turns a plan into a view. At 1.0 the floor is a flat map seen from straight
   above, which is the spreadsheet the first version was trying to avoid; the lower it goes
   the more the floor recedes and the more room a wall has to stand up in.

   0.86 rather than something flatter, and it was raised twice for the same reason both times:
   a tile's screen DEPTH, not its width, is what the actors have to fit inside. At 0.58 a
   one-tile corridor was a ribbon thinner than the character standing in it. At 0.68 the
   ninja's hood still stood 24px above its own square — "the character and scroll do not fit
   in the square box". A tile is nearly square now, which is what gives a standing character
   somewhere to stand; the view stays a view because the walls have height and a front face,
   which is where the depth comes from, not from squashing the floor. */
export const TILT = 0.86;

/* Wall heights, in units of th. LOW is a correctness constraint (see the header). TALL is
   bounded for a reason found on the picture rather than reasoned out: a back wall also
   occupies its own tile's depth for the top rail, so at 1.05 it stood about twice the height
   of the one-tile corridor in front of it and the hall read as a skirting board under a
   fence. The wall should frame the floor, not outrank it. */
export const WALL_TALL = 0.72;
export const WALL_LOW = 0.24;

/* How far a collect lifts the ninja, in tile depths. Small on purpose: the hop is the one
   moment the character leaves its square, and a tall one re-creates the defect it was drawn
   to avoid. */
export const HOP = 0.30;

export function project(view, gx, gy) {
  return { x: view.ox + gx * view.tw, y: view.oy + gy * view.th };
}

/* Choose a tile size and origin that fit the board, its enclosing ring and the tallest wall
   into the canvas.

   Derived rather than hardcoded, because the boards are 13x7, 17x3, 8x7, 6x10 and 10x5 — a
   fixed tile size would overflow one of them, and canvas overflow is silent.

   `minTile` is a parameter because the variant thumbnails (quest-play.js) render the same
   boards into ~150x96, where the 16px floor sensible for the main stage would overflow. One
   renderer drawing both is the point: a thumbnail that lies about the dojo is worse than no
   thumbnail. */
/* ---- scale: the TILE IS DERIVED FROM THE CHARACTER ---------------------------------------

   THE DEFECT THIS REPLACES, because three attempts at it were workarounds and the owner said
   so each time.

   The tile used to be derived per level, from whatever fitted that board into a fixed canvas.
   17, 13 and 8 columns wide gave 33, 42 and 64px tiles, and every size problem followed:

     - actors sized FROM the tile -> a 10.3px ninja on Five Scrolls, 18.4px on the Shifting
       Dojo. Same character, two sizes, decided by a board's aspect ratio.
     - actors sized INDEPENDENTLY of it -> equal everywhere, and a 35.5px shadow in a 33px
       tile. "Crossing square boxes."
     - one uniform tile with actors a fraction of it -> nothing crossed sideways, and the
       ninja's HOOD still stood 24.3px above its own square, because only the width had been
       bounded and a tile is deeper than it is... no, shallower than it is wide.

   THE ORDER IS NOW THE OTHER WAY ROUND, which is what the owner asked for: the character is
   given the size it needs to be readable, and THE TILE IS WHATEVER FITS IT. A dojo square is
   big enough for the ninja standing on it by construction, not by a bound that has to be
   rechecked every time a number moves.

   The binding dimension is the tile's screen DEPTH (`th`), never its width: the ninja is
   1.79 body-units tall and 1.25 wide, so depth runs out first in any foreshortened view.
   That is also why TILT was raised to 0.86 — a shallower tile is a smaller box to stand in. */

// The ninja's body width, in pixels. The one number chosen for legibility; everything follows.
export const ACTOR_BODY_PX = 24;

/* How the drawing is proportioned, in body units `s`. Exported because the tile is solved
   from them and the sweep asserts against them — a drawing that changes shape without
   changing these would quietly escape its square again. */
export const NINJA = {
  bodyW: 1.25, bodyH: 0.95, bodyTop: -0.52,
  hoodR: 0.45, hoodCy: -0.62,
  shadowRx: 0.52, shadowRy: 0.30, shadowCy: 0.42,
  up: 1.07,      // hood top above the tile centre  (0.62 + 0.45)
  down: 0.72,    // shadow bottom below it          (0.42 + 0.30)
};
/* The scroll's radius, in actor units. Named rather than written at both of its use sites —
   drawScroll and the collect burst — because a scroll drawn at one size and popped at another
   is a thing nobody would notice until it looked wrong, and because the tests should read the
   figure rather than carry a copy of it. Every other dimension of the scroll is relative to
   this, so they all scale together.

   0.17 -> 0.15 on 2026-11-21: "make the scroll for all the quests a tad bit smaller" (owner).
   It takes the drawn scroll from 22.2px to 19.6px across every level. */
export const SCROLL_R = 0.15;

// The share of a tile's depth the standing character is allowed to occupy.
export const ACTOR_FILL = 0.95;

/* Body units per tile-depth, solved from the proportions above:
     (up + down) * s <= ACTOR_FILL * th   and   body = bodyW * s                            */
const S_PER_DEPTH = ACTOR_FILL / (NINJA.up + NINJA.down);

// The actor scale `unit` is 1/0.3 body units, matching drawNinja's `s = unit * 0.3`.
export function actorUnit(th) {
  return (th * S_PER_DEPTH) / 0.3;
}

/* The tile a character of `bodyPx` needs. This is the function that makes the dojo fit the
   ninja rather than the other way round. */
export function tileForActor(bodyPx = ACTOR_BODY_PX, tilt = TILT) {
  const sNeeded = bodyPx / NINJA.bodyW;
  const depthNeeded = sNeeded / S_PER_DEPTH;
  return Math.ceil(depthNeeded / tilt);
}

/* The width the stage is laid out for. The stage card is about 850 CSS px wide on a desktop
   viewport once the editor column was narrowed to make room — which is the "adjust the
   surroundings" half of the ask: a 17-column board at a tile big enough for a 24px ninja
   needs 837px, and it was never going to get that from a 660px canvas. */
export const STAGE_W = 850;
export const MARGIN = 10;

/* One tile for the whole game. Uniform by construction, because it is solved from the
   character and the character does not change per level. */
export function gameTile() {
  return tileForActor();
}

/* The widest board this tile can seat inside the stage. Exported so a test can assert the
   relationship rather than a number: add a wider level and this is what has to give. */
export function boardsThatFit(tile = gameTile(), stageW = STAGE_W, margin = MARGIN) {
  return Math.floor((stageW - margin * 2) / tile) - 2;
}

/* Space the drawing needs ABOVE the centre of row 0: the ring wall behind the board (its top
   rail plus its own height) or the ninja (its hood plus a full hop), whichever is taller. */
function topNeed(tw) {
  const th = tw * TILT;
  const s = actorUnit(th) * 0.3;
  const up = ((NINJA.up + NINJA.down) / 2) * s;   // centred bounding box
  return Math.max((1.5 + WALL_TALL) * th, up + HOP * th);
}

/* THE STAGE IS SIZED TO THE BOARD, not the board to the stage.

   While the canvas was a fixed 660x420, a wide board could only fit by shrinking its tiles
   and a short one left most of the stage empty — about 70% of it on Five Scrolls, which
   nothing could grow into because the tile was bound by width. Giving each board a canvas of
   its own removes both problems and is what lets the tile above be solved from the character
   instead of from the widest board. */
export function layout(tile, gw, gh, margin = MARGIN) {
  const tw = tile;
  const th = tw * TILT;
  const top = topNeed(tw);
  return {
    tw,
    th,
    unit: actorUnit(th),
    ox: Math.round(margin + 1.5 * tw),
    oy: Math.round(margin + top),
    gw,
    gh,
    wallTall: WALL_TALL * th,
    wallLow: WALL_LOW * th,
    d: WALL_LOW * th,
    canvasW: Math.round((gw + 2) * tw + margin * 2),
    canvasH: Math.round(top + (gh + 0.5) * th + margin * 2),
  };
}

/* Fit a board into a FIXED box, centred — the variant thumbnails, which have a box to fill
   rather than a canvas to size. The same renderer draws both: a thumbnail that lies about the
   dojo is worse than no thumbnail, and because the actors are solved from the tile depth they
   come down with it automatically. */
export function fit(boxW, boxH, gw, gh, margin = MARGIN, minTile = 10) {
  const availW = Math.max(1, boxW - margin * 2);
  const availH = Math.max(1, boxH - margin * 2);

  let tw = Math.min(96, Math.floor(availW / (gw + 2)));
  while (tw > minTile && topNeed(tw) + (gh + 0.5) * tw * TILT > availH) tw -= 1;
  tw = Math.max(minTile, tw);

  const v = layout(tw, gw, gh, margin);
  return {
    ...v,
    ox: Math.round((boxW - (gw + 2) * tw) / 2 + 1.5 * tw),
    oy: Math.round((boxH - (v.canvasH - margin * 2)) / 2 + topNeed(tw)),
    canvasW: boxW,
    canvasH: boxH,
  };
}

/* Screen-space unit vector for a facing, used for the ninja's pointer. Axis-aligned now:
   east is right, south is down. Four distinct directions, and a 90-degree turn lerps between
   two of them without ever passing through zero. */
export function facingVec(view, facing) {
  const dx = [1, 0, -1, 0][facing];
  const dy = [0, 1, 0, -1][facing];
  return { x: dx * (view.tw / 2), y: dy * (view.th / 2) };
}

/* ---- the ground ------------------------------------------------------------------------ */

/* The ground beyond the dojo: raked stone.

   It is not plain fill because of the board shapes. 13x7, 17x3, 8x7, 6x10 and 10x5 all share
   one canvas, so whatever fits the widest letterboxes the shortest by well over a hundred
   pixels. A flat slab either side of the dojo reads as dead space; rake lines turn the same
   pixels into ground, and a soft shadow under the board puts the dojo ON it rather than
   floating over a background. */
function drawVoid(ctx, width, height, world, view) {
  const g = ctx.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, C.gardenTop);
  g.addColorStop(1, C.gardenBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);

  // Raked gravel. Straight, evenly spaced, and faint enough to stay ground.
  const gap = Math.max(7, view.th * 0.42);
  ctx.strokeStyle = C.rake;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = (view.oy % gap + gap) % gap; y < height; y += gap) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  /* A drop shadow under the whole board was tried here and removed. The dojo does not fill
     its bounding box — the walls are culled to the floor's edge — so a rectangle behind it
     showed through the gaps as a grey slab with the dojo sitting crookedly on top. The rake
     lines already read as ground, which is what the shadow was for. */
}

/* One tatami mat. Uniform colour, alternating grain, heri binding on the edge. */
function drawMat(ctx, cx, cy, view, gx, gy) {
  const { tw, th } = view;
  const L = cx - tw / 2;
  const T = cy - th / 2;

  ctx.fillStyle = (gx + gy) % 2 === 0 ? C.mat : C.matWarm;
  ctx.fillRect(L, T, tw, th);

  /* The grain. Alternating DIRECTION with a near-constant colour is what reads as a woven
     floor; alternating fill is what read as a chessboard. */
  const horizontal = (gx + gy) % 2 === 0;
  ctx.strokeStyle = C.matGrain;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 1; k < 5; k++) {
    if (horizontal) {
      const y = T + (th * k) / 5;
      ctx.moveTo(L + 2, y);
      ctx.lineTo(L + tw - 2, y);
    } else {
      const x = L + (tw * k) / 5;
      ctx.moveTo(x, T + 2);
      ctx.lineTo(x, T + th - 2);
    }
  }
  ctx.stroke();

  // Heri: the cloth binding, dark green, with a hairline highlight on its inner edge.
  const b = Math.max(1.2, tw * 0.05);
  ctx.strokeStyle = C.heri;
  ctx.lineWidth = b;
  ctx.strokeRect(L + b / 2, T + b / 2, tw - b, th - b);
  ctx.strokeStyle = C.heriHi;
  ctx.lineWidth = 1;
  ctx.strokeRect(L + b + 0.5, T + b + 0.5, tw - b * 2 - 1, th - b * 2 - 1);
}

/* One wall: a top rail seen from above, and a front face seen head on.

   `h` is how far it rises. The top face occupies `th` of depth directly above the front
   face, so a wall of height h intrudes exactly h into the row behind it — which is why the
   camera-side walls are drawn low (see the header). */
function drawWall(ctx, cx, cy, view, h, tall) {
  const { tw, th } = view;
  const L = cx - tw / 2;
  const base = cy + th / 2;
  const topT = base - th - h;
  const faceT = topT + th;

  // Front face.
  if (tall) {
    const g = ctx.createLinearGradient(0, faceT, 0, base);
    g.addColorStop(0, C.paperHi);
    g.addColorStop(1, C.paperLo);
    ctx.fillStyle = g;
    ctx.fillRect(L, faceT, tw, h);

    // The lattice: two mullions and two rails, the kumiko of a shoji panel.
    ctx.strokeStyle = C.lattice;
    ctx.lineWidth = Math.max(1, tw * 0.035);
    ctx.beginPath();
    for (let k = 1; k <= 2; k++) {
      const x = L + (tw * k) / 3;
      ctx.moveTo(x, faceT + 1);
      ctx.lineTo(x, base - 1);
    }
    for (let k = 1; k <= 2; k++) {
      const y = faceT + (h * k) / 3;
      ctx.moveTo(L + 1, y);
      ctx.lineTo(L + tw - 1, y);
    }
    ctx.stroke();

    // Timber frame around the panel.
    const f = Math.max(1.4, tw * 0.055);
    ctx.strokeStyle = C.timber;
    ctx.lineWidth = f;
    ctx.strokeRect(L + f / 2, faceT + f / 2, tw - f, h - f);
  } else {
    ctx.fillStyle = C.rail;
    ctx.fillRect(L, faceT, tw, h);
    ctx.fillStyle = C.railDark;
    ctx.fillRect(L, base - Math.max(1.5, h * 0.3), tw, Math.max(1.5, h * 0.3));
  }

  // Top rail, seen from above. Timber in both cases — you look down onto a beam.
  ctx.fillStyle = tall ? C.timberDark : C.rail;
  ctx.fillRect(L, topT, tw, th);
  ctx.fillStyle = tall ? C.timberHi : C.railHi;
  ctx.fillRect(L, topT, tw, Math.max(1.2, th * 0.22));

  // The seam where the rail meets the face, so the two planes separate.
  ctx.strokeStyle = C.timberDark;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(L, faceT);
  ctx.lineTo(L + tw, faceT);
  ctx.stroke();
}

/* A paper lantern hung on a back wall. Pure decoration, placed deterministically from the
   coordinates so a frame is reproducible and the sweep can assert on it. */
function drawLantern(ctx, cx, cy, view, h, phase) {
  const { tw, th } = view;
  const base = cy + th / 2;
  const faceT = base - h;
  const r = Math.max(3, tw * 0.15);
  const ly = faceT + h * 0.42 + Math.sin(phase * 1.1) * Math.max(0.4, tw * 0.012);

  ctx.fillStyle = C.lanternGlow;
  ctx.beginPath();
  ctx.ellipse(cx, ly, r * 2.4, r * 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = C.lantern;
  ctx.beginPath();
  ctx.ellipse(cx, ly, r, r * 1.3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = C.lanternCore;
  ctx.beginPath();
  ctx.ellipse(cx, ly, r * 0.45, r * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = C.lanternFrame;
  ctx.fillRect(cx - r * 0.7, ly - r * 1.38, r * 1.4, Math.max(1, r * 0.3));
  ctx.fillRect(cx - r * 0.7, ly + r * 1.1, r * 1.4, Math.max(1, r * 0.3));
}

/* ---- the pieces ------------------------------------------------------------------------ */

// A low dais under a scroll, so the goal reads as placed rather than dropped.
function drawDais(ctx, cx, cy, view) {
  const { tw, th } = view;
  const w = tw * 0.62;
  const d = th * 0.54;
  const lift = Math.max(2, th * 0.14);
  ctx.fillStyle = C.daisSide;
  ctx.fillRect(cx - w / 2, cy - d / 2, w, d / 2 + lift);
  ctx.fillStyle = C.daisTop;
  ctx.fillRect(cx - w / 2, cy - d / 2 - lift, w, d);
}

// The ninja's starting mon, painted on the mat. A place the child can see it came from.
function drawMon(ctx, cx, cy, view) {
  const { tw, th } = view;
  ctx.strokeStyle = C.mon;
  ctx.lineWidth = Math.max(1.5, tw * 0.05);
  ctx.beginPath();
  ctx.ellipse(cx, cy, tw * 0.3, th * 0.3, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawScroll(ctx, cx, cy, view, phase) {
  const { th, unit } = view;   // tw is read below for the glow cap
  const r = Math.max(4, unit * SCROLL_R);

  /* A soft glow so a scroll is findable on a busy board without needing a label. Its width
     is capped to the TILE, not to the scroll: the actors are sized independently of the tile
     now, and Five Scrolls puts two scrolls on neighbouring tiles — an uncapped glow at the
     larger actor size overlapped them into one smear. */
  const gr = Math.min(r * 2.1, view.tw * 0.48);
  ctx.fillStyle = C.scrollGlow;
  ctx.beginPath();
  ctx.ellipse(cx, cy, gr, Math.min(r * 1.3, view.th * 0.46), 0, 0, Math.PI * 2);
  ctx.fill();

  /* Bob gently — movement is what makes it read as the thing to go and get — but about the
     tile's own centre, not above it. The earlier version sat at cy - 0.9r, which floated the
     scroll clear of its square: the other half of "do not fit in the square box". */
  const bob = Math.sin(phase * 2.2) * Math.min(th * 0.05, r * 0.2);
  const y = cy + bob;

  ctx.fillStyle = C.scroll;
  ctx.beginPath();
  ctx.roundRect(cx - r, y - r * 0.8, r * 2, r * 1.6, r * 0.35);
  ctx.fill();

  ctx.fillStyle = C.scrollEnd;
  ctx.beginPath();
  ctx.ellipse(cx - r, y, r * 0.3, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + r, y, r * 0.3, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
}

/* The ninja, drawn to fit the square it stands on.

   EVERY OFFSET HERE COMES FROM `NINJA`, and the tile was solved from those same numbers, so
   the character fits its tile by construction rather than by a bound checked afterwards. The
   earlier drawing was a tall figure — hood 1.72 body-units above the tile centre — which put
   24.3px of ninja above a 25.8px-deep square. It is stockier now: the same visual mass in a
   shape that is wider than it is tall, which is what a character seen from above and in front
   actually looks like. */
function drawNinja(ctx, cx, cy0, view, vec, phase) {
  const { tw, th, unit } = view;
  const s = Math.max(6, unit * 0.3);

  /* The figure is taller above the tile centre than below it (hood 1.07 units up, shadow 0.72
     down), so drawing it on the centre puts 2px of hood outside the square even when the
     total height fits. Shifting it by half the difference centres the BOUNDING BOX on the
     tile, which is what "fits in the square" means. The facing pointer stays on the true tile
     centre, because it is painted on the floor rather than worn by the ninja. */
  const cy = cy0 + ((NINJA.up - NINJA.down) / 2) * s;

  // Ground shadow — the cheapest cue that the character is standing ON something.
  ctx.fillStyle = C.shadow;
  ctx.beginPath();
  ctx.ellipse(cx, cy + NINJA.shadowCy * s, NINJA.shadowRx * s, NINJA.shadowRy * s, 0, 0, Math.PI * 2);
  ctx.fill();

  /* The facing pointer, on the ground, in the direction the ninja will walk. Without this a
     child cannot tell which way TURN turned, and "why did it go that way?" is unanswerable.
     Scaled from the TILE, because it is a floor marking rather than part of the character. */
  const mag = Math.hypot(vec.x, vec.y) || 1;
  const nx = vec.x / mag;
  const ny = vec.y / mag;
  const rx = tw * 0.30;
  const ry = th * 0.30;
  ctx.fillStyle = C.sash;
  ctx.beginPath();
  ctx.moveTo(cx + nx * rx, cy0 + ny * ry);
  ctx.lineTo(cx - ny * rx * 0.34, cy0 + nx * ry * 0.34);
  ctx.lineTo(cx + ny * rx * 0.34, cy0 - nx * ry * 0.34);
  ctx.closePath();
  ctx.fill();

  // A small idle breath, so a stopped ninja is not a dead sprite. Bounded by the headroom
  // ACTOR_FILL leaves, or the breathing itself would lift the hood out of the square.
  const breathe = Math.sin(phase * 1.6) * s * 0.025;

  // Body.
  ctx.fillStyle = C.ninja;
  ctx.beginPath();
  ctx.roundRect(cx - (NINJA.bodyW / 2) * s, cy + NINJA.bodyTop * s + breathe,
    NINJA.bodyW * s, NINJA.bodyH * s, s * 0.3);
  ctx.fill();

  // Sash.
  ctx.fillStyle = C.sash;
  ctx.fillRect(cx - (NINJA.bodyW / 2) * s, cy + (NINJA.bodyTop + NINJA.bodyH * 0.62) * s + breathe,
    NINJA.bodyW * s, s * 0.17);

  // Hood.
  ctx.fillStyle = C.ninjaHood;
  ctx.beginPath();
  ctx.arc(cx, cy + NINJA.hoodCy * s + breathe, NINJA.hoodR * s, 0, Math.PI * 2);
  ctx.fill();

  // Eyes, offset toward the facing so the character looks where it is going.
  ctx.fillStyle = C.eye;
  const ex = nx * s * 0.11;
  const ey = ny * s * 0.05;
  const eyeY = cy + (NINJA.hoodCy + 0.02) * s + breathe + ey;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * s * 0.17 + ex, eyeY, s * 0.11, s * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* A collect burst: the scroll pops and a few sparks fly. `t` runs 0 -> 1. */
function drawBurst(ctx, cx, cy, view, t) {
  const { tw, th, unit } = view;
  const r = Math.max(4, unit * SCROLL_R);   // the same scroll, popping
  const ease = 1 - (1 - t) * (1 - t);

  ctx.globalAlpha = Math.max(0, 1 - t);
  ctx.fillStyle = C.scroll;
  ctx.beginPath();
  ctx.roundRect(cx - r * (1 + ease), cy - ease * th * 0.45 - r * 0.8,
    r * 2 * (1 + ease), r * 1.6, r * 0.35);
  ctx.fill();

  ctx.fillStyle = C.spark;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const dist = ease * tw * 0.6;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist * TILT,
      Math.max(1, r * 0.22 * (1 - t)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/* ---- which walls exist on screen -------------------------------------------------------

   Exported because it is a real decision, not a drawing detail, and the sweep asserts on it:
   no wall that borders floor may ever be missing, or the dojo springs a hole the child can
   see through and the board stops being readable.

   The scan runs over -1..gw and -1..gh, one tile beyond the grid in every direction, because
   `world.isWall` is TRUE out of bounds (quest-vm.js:69) — the ring is the world's own model,
   not an embellishment.

   THE RING IS CULLED BY THE SAME RULE AS THE INTERIOR, and a complete perimeter was tried
   and rejected on the picture. Drawing the whole bounding box put a closed rectangle round
   The Long Hall, whose floor is a thin L — so the frame enclosed a large dark middle that
   nothing occupies, and the board read as a picture frame around a hole. Hugging the floor
   is what reads as a corridor: walls appear exactly where the child could walk into one, and
   everything else is unlit ground. */
export function wallCells(world) {
  const floorAt = (x, y) => !world.isWall(x, y);
  const out = [];
  for (let y = -1; y <= world.h; y++) {
    for (let x = -1; x <= world.w; x++) {
      if (floorAt(x, y)) continue;
      let borders = false;
      for (let dy = -1; dy <= 1 && !borders; dy++) {
        for (let dx = -1; dx <= 1 && !borders; dx++) {
          if ((dx || dy) && floorAt(x + dx, y + dy)) borders = true;
        }
      }
      if (!borders) continue;
      /* TALL when nothing the child needs to see is behind it. A wall with floor to its
         NORTH stands between the camera and that floor, so it is drawn low. */
      out.push({ x, y, tall: !floorAt(x, y - 1), facesPlayer: floorAt(x, y + 1) });
    }
  }
  return out;
}

/* ---- the frame -------------------------------------------------------------------------- */

/* Draw one frame.

   `scene` is everything that changes: the ninja's (possibly fractional) grid position, its
   screen-space pointer vector, which scrolls are gone, any burst in flight, the animation
   phase, and whether the level is solved.

   DRAW ORDER. The ground, then the mats, then the floor markings, then the walls strictly
   back to front by row, then the scrolls, then the ninja LAST. Scrolls come after every wall
   so a low camera-side rail can never hide the thing the child is going for; the ninja after
   the scrolls for the same reason, which is a deliberate depth error — in a teaching tool,
   losing sight of the character mid-run is worse than an occlusion nobody can name. */
export function drawFrame(ctx, world, view, scene) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  drawVoid(ctx, width, height, world, view);

  // Mats.
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      if (world.isWall(x, y)) continue;
      const p = project(view, x, y);
      drawMat(ctx, p.x, p.y, view, x, y);
    }
  }

  // Floor markings, under everything that stands on them.
  const start = project(view, world.start.x, world.start.y);
  drawMon(ctx, start.x, start.y, view);
  for (const s of world.scrolls) {
    if (scene.collected.some((c) => c.x === s.x && c.y === s.y)) continue;
    const p = project(view, s.x, s.y);
    drawDais(ctx, p.x, p.y, view);
  }

  /* Walls, strictly back to front by row, so a nearer wall overlaps a further one. Shadow
     first for the whole row, then the wall, so a wall is never shadowed by its own
     neighbour. */
  const cells = wallCells(world);
  for (let y = -1; y <= world.h; y++) {
    for (const c of cells) {
      if (c.y !== y || !c.facesPlayer) continue;
      const p = project(view, c.x, c.y + 1);
      ctx.fillStyle = C.castShadow;
      ctx.fillRect(p.x - view.tw / 2, p.y - view.th / 2, view.tw, view.th * 0.3);
    }
    for (const c of cells) {
      if (c.y !== y) continue;
      const p = project(view, c.x, c.y);
      const h = c.tall ? view.wallTall : view.wallLow;
      drawWall(ctx, p.x, p.y, view, h, c.tall);
      if (c.tall && c.facesPlayer && ((c.x % 3) + 3) % 3 === 1) {
        drawLantern(ctx, p.x, p.y, view, h, scene.phase);
      }
    }
  }

  // Scrolls still on the board.
  for (const s of world.scrolls) {
    if (scene.collected.some((c) => c.x === s.x && c.y === s.y)) continue;
    const p = project(view, s.x, s.y);
    drawScroll(ctx, p.x, p.y, view, scene.phase);
  }

  // Bursts for scrolls just taken.
  for (const b of scene.bursts) {
    const p = project(view, b.x, b.y);
    drawBurst(ctx, p.x, p.y, view, b.t);
  }

  // The ninja.
  const np = project(view, scene.gx, scene.gy);
  const hop = scene.hop ? -Math.sin(scene.hop * Math.PI) * view.th * HOP : 0;
  drawNinja(ctx, np.x, np.y + hop, view, scene.vec, scene.phase);

  if (scene.solvedBanner > 0) drawBanner(ctx, width, height, scene.solvedBanner);
}

/* The one piece of canvas text in the module, and its box is sized from the measured text
   rather than guessed — the §5d caption defect in reverse. */
function drawBanner(ctx, width, height, t) {
  const ease = Math.min(1, t * 2);
  const label = 'SCROLL SECURED';
  ctx.save();
  ctx.font = '700 17px "Segoe UI", Tahoma, Geneva, Verdana, sans-serif';
  const w = ctx.measureText(label).width + 44;
  const h = 44;
  const x = (width - w) / 2;
  const y = 18 - (1 - ease) * 30;
  ctx.globalAlpha = ease;
  ctx.fillStyle = C.bannerBg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.fillStyle = C.bannerText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, width / 2, y + h / 2 + 1);
  ctx.restore();
}

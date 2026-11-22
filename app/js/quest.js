/* Quest level list (mirrors games.js). grade -> level cards.

   Public, like Games and the three Learn-only topics: there is no requireLogin call here or
   in quest-play.js, and that is deliberate (owner, 2026-11-21). Quest writes nothing, so
   there is nothing an account would be needed for.

   MIN_GRADE is read from quest-data.js, never hardcoded — the same rule topics.js follows for
   all three sibling topics, so a grade added above the floor needs no edit here. */
import { LEVELS, MIN_GRADE } from './quest-data.js';
import { param, isValidGrade } from './flow.js';

function card(level, index, grade) {
  const col = document.createElement('div');
  col.className = 'col-lg-4 col-md-6';
  col.innerHTML = `
    <div class="card h-100 topic-card">
      <div class="card-body text-center">
        <i class="fas ${level.icon} fa-4x text-${level.color} mb-3"></i>
        <h5 class="card-title"></h5>
        <p class="card-text"></p>
        <span class="badge rounded-pill text-bg-light border"></span>
      </div>
    </div>`;
  // Set as text, not HTML — names and descriptions are data, not markup (games.js does the same).
  col.querySelector('.card-title').textContent = level.name;
  col.querySelector('.card-text').textContent = level.description;
  /* The badge shows the level's POSITION in the set, not the concept it teaches (owner,
     2026-11-22). Derived from the index and LEVELS.length rather than stored in the manifest:
     a fourth level then renumbers all of them, where a stored "Quest 1 of 3" would leave
     three cards each claiming there are three. The level's `teaches` string is unchanged and
     still records what the level is for. */
  col.querySelector('.badge').textContent = `Quest ${index + 1} of ${LEVELS.length}`;
  col.querySelector('.card').addEventListener('click', () => {
    location.href = `pages/quest-play.html?level=${encodeURIComponent(level.slug)}&grade=${grade}`;
  });
  return col;
}

function init(root) {
  const grade = Number(param('grade'));
  if (!isValidGrade(grade)) { location.replace('index.html'); return; }

  /* Refuse a hand-typed URL below the floor, exactly as control-logic.js does. The tile is
     not offered under MIN_GRADE, so arriving here is either a typed URL or a stale link. */
  if (grade < MIN_GRADE) { location.replace(`pages/topics.html?grade=${grade}`); return; }

  document.getElementById('nn-quest-title').textContent = `Grade ${grade} - Quest`;
  document.getElementById('nn-back-topics').href = `pages/topics.html?grade=${grade}`;

  const grid = root.querySelector('#nn-quest-grid');
  grid.innerHTML = '';
  LEVELS.forEach((level, i) => grid.appendChild(card(level, i, grade)));
}

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('nn-quest');
  if (root) init(root);
});

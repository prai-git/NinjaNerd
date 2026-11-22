/* Topics page (mirrors legacy topics.html): grade → subject cards.
   Public — no login required to browse. Scope: English/Math/Science + Games, plus
   Control Logic from its own MIN_GRADE up (prompt 20), Electrical Design from its own
   (prompt 21), and Programming from its own (2026-10-30). */
import { loadManifest, subjectsFor } from './content-loader.js';
import { param, SUBJECTS, isValidGrade } from './flow.js';
import { MIN_GRADE as CONTROL_LOGIC_MIN_GRADE } from './control-logic-data.js';
import { MIN_GRADE as ELECTRICAL_DESIGN_MIN_GRADE } from './electrical-design-data.js';
import { MIN_GRADE as PROGRAMMING_MIN_GRADE } from './programming-data.js';
import { MIN_GRADE as QUEST_MIN_GRADE } from './quest-data.js';

function card({ icon, color, title, desc }, onclick) {
  const col = document.createElement('div');
  col.className = 'col-lg-3 col-md-4 col-sm-6';
  col.innerHTML = `
    <div class="card h-100 topic-card">
      <div class="card-body text-center">
        <i class="fas ${icon} fa-4x text-${color} mb-3"></i>
        <h5 class="card-title">${title}</h5>
        <p class="card-text">${desc}</p>
      </div>
    </div>`;
  col.querySelector('.card').addEventListener('click', onclick);
  return col;
}

async function init(root) {
  const grade = Number(param('grade'));
  if (!isValidGrade(grade)) { location.replace('index.html'); return; }

  document.getElementById('nn-grade-label').textContent = `Grade ${grade}`;
  const manifest = await loadManifest();
  const subjects = manifest ? subjectsFor(manifest, grade) : [];

  const grid = root.querySelector('#nn-topics-grid');
  grid.innerHTML = '';
  for (const subject of subjects) {
    const meta = SUBJECTS[subject] || { label: subject, icon: 'fa-book', color: 'secondary', desc: '' };
    grid.appendChild(card(
      { icon: meta.icon, color: meta.color, title: meta.label, desc: meta.desc },
      () => { location.href = `pages/subtopics.html?grade=${grade}&subject=${subject}`; },
    ));
  }
  // Games card (kept from the legacy app; icon/color/copy mirror topics.html).
  grid.appendChild(card(
    { icon: 'fa-gamepad', color: 'danger', title: 'Games', desc: 'Fun educational games and activities' },
    () => { location.href = `pages/games.html?grade=${grade}`; },
  ));

  /* Control Logic (prompt 20) — a fifth tile, after Games. Learn-only: the flow copies Games
     (topics -> control-logic -> lesson) rather than the subject flow, because explore.html
     exists only to ask "Learn or Practice?" and there is no Practice here.

     Shown from MIN_GRADE up. The content is not grade-scaled, so this is a floor rather than a
     range: it picks up any grade added above it without another edit. */
  if (grade >= CONTROL_LOGIC_MIN_GRADE) {
    grid.appendChild(card(
      { icon: 'fa-microchip', color: 'dark', title: 'Control Logic',
        desc: 'How computers think: signals, logic gates and the parts they are built from' },
      () => { location.href = `pages/control-logic.html?grade=${grade}`; },
    ));
  }

  /* Electrical Design (prompt 21) — a sixth tile, after Control Logic. Also Learn-only, also
     the Games flow (topics -> electrical-design -> lesson). Control Logic teaches the digital
     abstraction; this one teaches the analogue parts and the wiring underneath it, which is
     why it is its own tile rather than three more lessons inside that one.

     Its floor is its own constant, read here rather than hardcoded, exactly as above. */
  if (grade >= ELECTRICAL_DESIGN_MIN_GRADE) {
    grid.appendChild(card(
      { icon: 'fa-bolt', color: 'warning', title: 'Electrical Design',
        desc: 'Resistors to microcontrollers: build a real circuit and program it yourself' },
      () => { location.href = `pages/electrical-design.html?grade=${grade}`; },
    ));
  }

  /* Programming (2026-10-30) — a seventh tile, after Electrical Design. Learn-only and the
     Games flow again (topics -> programming -> lesson). Control Logic teaches the digital
     abstraction and Electrical Design the analogue parts under it; this one teaches the
     SOFTWARE that runs on them, which is why it is its own tile rather than more lessons in
     either. Its floor is its own constant, read here rather than hardcoded, exactly as above. */
  if (grade >= PROGRAMMING_MIN_GRADE) {
    grid.appendChild(card(
      { icon: 'fa-laptop-code', color: 'success', title: 'Programming',
        desc: 'Variables, decisions and loops: watch a program run, then build it yourself' },
      () => { location.href = `pages/programming.html?grade=${grade}`; },
    ));
  }

  /* Quest (2026-11-21) — an eighth tile, after Programming. The Games flow again
     (topics -> quest -> quest-play), and the APPLIED end of the Programming topic: that one
     teaches variables, decisions and loops by watching a program and then building one
     statement, and here the child writes a whole program to move a ninja through a dojo.
     The ladder is watch -> build -> write.

     Like all three siblings it is Learn-only in the sense that matters: it writes NOTHING —
     no Firestore, no localStorage, no progress, nothing scored — and needs no login. Its
     floor is its own constant, read here rather than hardcoded, exactly as above. */
  if (grade >= QUEST_MIN_GRADE) {
    grid.appendChild(card(
      { icon: 'fa-user-ninja', color: 'danger', title: 'Quest',
        desc: 'Write code to send a ninja after the scroll: loops, tests and a dojo that changes shape' },
      () => { location.href = `pages/quest.html?grade=${grade}`; },
    ));
  }

  if (subjects.length === 0) {
    grid.insertAdjacentHTML('afterbegin',
      '<div class="col-12"><div class="alert alert-info">No subjects available for this grade yet.</div></div>');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('nn-topics');
  if (root) init(root);
});

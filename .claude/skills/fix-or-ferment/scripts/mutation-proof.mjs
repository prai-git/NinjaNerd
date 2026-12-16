/* Prove a guard can fail — the step in §4 that keeps being skipped.
 *
 *   node scripts/mutation-proof.mjs <spec.mjs>
 *
 * THIS NEVER WRITES TO THE REPOSITORY. It copies app/, test/, tools/, package.json and these
 * scripts into a throwaway directory under the system temp dir, links node_modules, and applies
 * every mutation THERE. No file under the real app/ is ever opened for writing, so an
 * interrupted run cannot leave a mutated file behind. The guarantee is structural — not a
 * promise, not a --confirm prompt, and not a finally block that a SIGKILL would skip.
 *
 * Commands run with cwd and NN_ROOT set to the copy; every script in this folder resolves its
 * root from NN_ROOT before falling back to `git rev-parse` (a copy has no .git).
 *
 * A spec default-exports:
 *
 *   export default {
 *     command: 'npm test --silent',            // must FAIL while a mutation is applied
 *     mutations: [{
 *       label: 'the defect in the owner's own words',
 *       files: ['app/pages/x.html'],           // repo-relative; resolved inside the copy
 *       apply(read, write) { ... },            // read/write are scoped to the copy
 *       caught(stdout, exitCode) { ... },      // optional; default: exitCode !== 0
 *     }],
 *   }
 *
 * Give `caught` a predicate specific to the expected failure when the command reports more than
 * one class of problem, or a command that fails for the WRONG reason counts as a pass.
 */
import { readFileSync, writeFileSync, existsSync, mkdtempSync, cpSync, copyFileSync,
         symlinkSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const specArg = process.argv[2];
if (!specArg) { console.error('usage: node mutation-proof.mjs <spec.mjs>'); process.exit(2); }

// Resolve the spec against the ORIGINAL cwd, before anything moves the goalposts.
const specPath = resolve(specArg);
const ROOT = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();

const spec = (await import(pathToFileURL(specPath).href)).default;
const { command, mutations } = spec;
if (!command || !Array.isArray(mutations)) {
  console.error('RED: spec must export { command, mutations[] }'); process.exit(2);
}

/* ---- build the throwaway copy ---------------------------------------------------------- */
const SKILL_REL = '.claude/skills/fix-or-ferment/scripts';
const COPY = mkdtempSync(join(tmpdir(), 'nn-mutation-'));
console.log(`copy: ${COPY}  (the real repository is never written to)`);

/* EVERYTHING THE SUITE READS, not just the code under test. `app`/`test`/`tools` alone left
   `test_programming.test.js` failing on a missing `dbmgr/firestore.rules` in every copy — so a
   clean copy did not pass, every mutation looked "caught" by that unrelated failure, and the
   restored-check reported NO. A harness whose baseline is red cannot tell you anything.

   Derived from what the tests actually open at the repository root: `dbmgr/` (the rules header
   the writes-nothing scans assert against), `data/` (the legal sources), and `LICENSE` +
   `README.md` (the licensing and naming tests). Anything absent is skipped rather than fatal,
   so this list can grow without breaking a repo that lacks one. */
for (const rel of ['app', 'test', 'tools', 'dbmgr', 'data']) {
  if (existsSync(join(ROOT, rel))) cpSync(join(ROOT, rel), join(COPY, rel), { recursive: true });
}
for (const rel of ['package.json', 'LICENSE', 'README.md']) {
  if (existsSync(join(ROOT, rel))) copyFileSync(join(ROOT, rel), join(COPY, rel));
}
// These scripts are copied too, so a spec's relative `command` resolves inside the copy.
cpSync(join(ROOT, SKILL_REL), join(COPY, SKILL_REL), { recursive: true });
// Linked, not copied: npm test needs it and it is large and read-only here.
if (existsSync(join(ROOT, 'node_modules'))) {
  symlinkSync(join(ROOT, 'node_modules'), join(COPY, 'node_modules'), 'dir');
}

/* ---- run every mutation against the copy ----------------------------------------------- */
const read = (p) => readFileSync(join(COPY, p), 'utf8');
const write = (p, s) => writeFileSync(join(COPY, p), s);
const run = () => {
  try {
    return { out: execSync(command,
      { encoding: 'utf8', stdio: 'pipe', cwd: COPY, env: { ...process.env, NN_ROOT: COPY } }),
      code: 0 };
  } catch (e) { return { out: `${e.stdout || ''}${e.stderr || ''}`, code: e.status ?? 1 }; }
};

const rows = [];
try {
  for (const m of mutations) {
    const snapshot = new Map((m.files || []).map((f) => [f, read(f)]));
    let r;
    try { m.apply(read, write); r = run(); }
    finally { for (const [f, bytes] of snapshot) write(f, bytes); }   // bytes, never git

    const caught = m.caught ? m.caught(r.out, r.code) : r.code !== 0;
    const detail = (r.out.match(/^(?:not ok \d+ - |--- [A-Z]+ FAILURES ---\n)(.+)$/m) || [, ''])[1] || '';
    rows.push({ label: m.label, caught, detail: detail.trim().slice(0, 100) });
  }

  const after = run();
  console.log(rows.map((r) =>
    `${(r.caught ? 'CAUGHT' : '*** SURVIVED ***').padEnd(17)} ${r.label}` +
    (r.detail ? `\n${' '.repeat(18)}-> ${r.detail}` : '')).join('\n'));

  const survivors = rows.filter((r) => !r.caught).length;
  console.log(`\nmutations ${rows.length}   survivors ${survivors}` +
    `   copy restored: ${after.code === 0 ? 'yes' : 'NO'}`);
  if (survivors) console.log('A SURVIVOR means the guard does not cover that defect. Extend the '
    + 'invariant; a one-off test for that single defect is not an acceptable close.');
  process.exitCode = (survivors || after.code !== 0) ? 1 : 0;
} finally {
  // Removes only the temp directory this run created. Nothing in the workspace is touched.
  rmSync(COPY, { recursive: true, force: true });
  console.log(`removed ${COPY}`);
}

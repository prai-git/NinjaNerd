/* Mutations that prove V5's page sweep actually bites. Run:
 *
 *   node scripts/mutation-proof.mjs scripts/mutations/page-sweep.mjs
 *
 * Each names the class of failure the sweep must report, so a sweep that fails for the WRONG
 * reason counts as a survivor rather than a pass.
 */
const cls = (name) => (out) =>
  new RegExp(`${name} (?:swept|seen)\\s+\\d+\\s+(?:loaded \\d+\\s+cdn-skipped \\d+\\s+)?failures [1-9]`)
    .test(out);

export default {
  command: '.claude/skills/fix-or-ferment/scripts/page-sweep.sh',
  mutations: [
    {
      label: 'a page references an asset that is not served',
      files: ['app/pages/topics.html'],
      apply: (r, w) => w('app/pages/topics.html',
        r('app/pages/topics.html').replace('assets/css/site.css', 'assets/css/site-typo.css')),
      caught: cls('assets'),
    },
    {
      label: '<base> moved after the first <link>, so relative URLs resolve from the host root',
      files: ['app/pages/games.html'],
      apply: (r, w) => {
        const s = r('app/pages/games.html');
        const base = s.match(/[ \t]*<base href="\.\.\/" \/>\n/)[0];
        w('app/pages/games.html', s.replace(base, '').replace(
          /([ \t]*<link rel="icon" href="favicon\.ico" sizes="any" \/>\n)/, `$1${base}`));
      },
      caught: cls('pages'),
    },
    {
      label: 'a named export renamed, so an importing page module never evaluates',
      files: ['app/js/quest-lang.js'],
      apply: (r, w) => w('app/js/quest-lang.js',
        r('app/js/quest-lang.js').replace(/export function parse\b/, 'export function parseProgram')),
      caught: cls('modules'),
    },
    {
      label: 'a page serves an empty body',
      files: ['app/pages/subtopics.html'],
      apply: (r, w) => w('app/pages/subtopics.html', ''),
      caught: cls('pages'),
    },
  ],
};

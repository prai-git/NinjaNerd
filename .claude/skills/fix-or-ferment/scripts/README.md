# `fix-or-ferment` scripts

Every procedure the skill asks for, as a runnable script. Run them from anywhere — each resolves
the repository root itself with `git rev-parse --show-toplevel`.

| Script | Step | Does |
|---|---|---|
| [`branch-check.sh`](branch-check.sh) | 1 | Prints the branch and the dirty files; exits non-zero when HEAD is not `ninjanerd-static`. Refuses rather than switching. |
| [`test-names.sh`](test-names.sh) | 2, 5 | `capture <file>` writes the sorted test-name list; `compare <baseline> <post>` exits non-zero if any baseline test disappeared. |
| [`serve-fresh.sh`](serve-fresh.sh) | V5, V6 | `start [port]` serves `app/` on an unused port and waits until it answers; `stop <port>` stops it. Last line of `start` is `PORT=<n>`. |
| [`page-sweep.sh`](page-sweep.sh) | V5 | Starts a fresh server, runs `page-sweep.mjs`, stops the server it started. |
| [`page-sweep.mjs`](page-sweep.mjs) | V5 | Loads every served page, every asset those pages reference, and `import()`s every module under `app/js/`. Needs `NN_PORT`. |
| [`mutation-proof.mjs`](mutation-proof.mjs) | 4 | Runs a mutation spec against a throwaway copy of the repo under the temp dir. Never writes to the real `app/`. |
| [`mutations/page-sweep.mjs`](mutations/page-sweep.mjs) | V5 | Worked spec — four mutations that must each be caught by `page-sweep.sh`. |

## Two rules these scripts encode

**No script writes to the repository, and none deletes a workspace file.** The sweep scripts are
read-only: they issue HTTP GETs and `import()` modules. `mutation-proof.mjs` has to write
somewhere, so it writes to a copy — `app/`, `test/`, `tools/`, `package.json` and these scripts
are copied into a throwaway temp directory, `node_modules` is linked, and the command runs there
with `cwd` and `NN_ROOT` pointing at the copy. The real tree is never opened for writing, so an
interrupted run cannot leave a mutated file behind. The only thing it removes is the temp
directory it created.

**A revert restores bytes, never `HEAD`.** `git checkout -- <file>` restores `HEAD`, which on
uncommitted work discards the change under test along with the mutation, and every later
mutation then blames the same innocent test.

**`NN_ROOT` is how a script is aimed at the copy.** `serve-fresh.sh`, `test-names.sh` and
`page-sweep.mjs` read it before falling back to `git rev-parse --show-toplevel`, because a copy
has no `.git`. `branch-check.sh` deliberately does not — it asks about the real repository.

## Writing a mutation spec

```js
export default {
  command: 'npm test --silent',          // must FAIL while a mutation is applied
  mutations: [{
    label: 'the defect in the owner\'s own words',
    files: ['app/pages/x.html'],         // every file this mutation edits
    apply: (read, write) => write('app/pages/x.html', read('app/pages/x.html').replace(a, b)),
    caught: (stdout, code) => code !== 0, // optional; default is exit code
  }],
};
```

`files` paths are repo-relative and are resolved inside the copy, as are the `read` and `write`
helpers handed to `apply`. A relative `command` also resolves inside the copy.

Give `caught` a predicate specific to the expected failure whenever the command reports more than
one class of problem — otherwise a command that fails for the *wrong* reason counts as a pass.

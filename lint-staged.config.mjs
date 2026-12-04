/**
 * Pre-commit checks the files being committed, not the whole worktree. A whole-tree check blocks
 * every commit while another session has an unrelated file half-edited — that is how a docs-only
 * commit ends up unable to pass its own hook, which happened three times before this existed.
 *
 * `--no-stash` is required by AGENTS.md and is not the same as lint-staged's default. Measured on
 * a partial stage (index holds one version, the worktree adds another line): with `--no-stash` the
 * formatter receives the staged content only, the reformatted result lands in the index, and the
 * unstaged line survives untouched in the worktree. Stashing the worktree to get the same result
 * would also sweep up other sessions' in-flight edits.
 *
 * `lint-staged` still re-stages what a formatter rewrites, and that is the point: only paths that
 * were already staged are passed, so nothing unstaged can be committed by this hook.
 */
export default {
  // Some committed paths are intentionally excluded from the formatter (for example OpenSpec
  // artifacts). The patterns live in `.oxfmtrc.json`; `--no-error-on-unmatched-pattern` lets a
  // staged batch made entirely of ignored files complete successfully instead of failing.
  //
  // Plain string commands: lint-staged appends the matched paths as a raw argv array, so a path
  // with a space stays one argument without any quoting here. Building the command in a function
  // instead would re-tokenize the returned string and require escaping the paths again.
  '*': 'oxfmt --no-error-on-unmatched-pattern',
  '*.{ts,tsx,js,mjs,cjs}': 'oxlint --deny-warnings',
};

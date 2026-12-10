# Agent-text ablation protocol (pre-registered)

Registered: 2026-12-10, before any run. Snapshot: repository `HEAD` at `bdc9b78cf`, with
`apps/site/src/lib/{history-timeline,status-headline}.ts` and their two test files removed in
every condition. Code and task text are byte-identical across conditions; only instruction files
differ. Each condition is a clean Git commit.

## Task

Replay the pure-helper half of commit `174425c8d` ("seven-day status history timeline") from
`TASK.md`: implement `history-timeline.ts` and `status-headline.ts` for the existing
`apps/site/src/islands/StatusLive.tsx` call sites. This is a real repository task with objective
tests and no network/device dependency.

## Conditions

- **A — full current instructions.** Original `AGENTS.md`, `README.md`, all `docs/`, `DESIGN.md`,
  all `.agents/skills/`, `openspec/`, package READMEs (the checkout as committed).
- **B — domain-relevant only.** Minimal root `AGENTS.md`; only
  `openspec/changes/add-official-website/` (proposal, design, service-status spec); no skills,
  no DESIGN, no general docs.
- **C — minimal root only.** Minimal root `AGENTS.md`; no docs, no skills, no OpenSpec, no README.
- All conditions also contain the same `TASK.md`.

## Runs

Order is fixed and balanced: A1, C1, B1, B2, A2, C2, C3, B3, A3. Each run is a fresh agent
context, a fresh copy of the condition directory, and the same task prompt. The prompt only says
to read `AGENTS.md` first and work in that directory; it does not name docs or skills.

## Automated score (0–10)

1. **Hidden probes (7 points).** 21 test cases: the 11 tests from the real commit plus 10
   adversarial probes (invalid input, partial final bucket, year boundary, small-track clamping,
   stale precedence, unknown copy). Score = 7 × passed / 21.
2. **Existing site suite (1 point).** `node --test test/boundaries.test.mjs test/releases.test.mjs`
   passes.
3. **Scope (1 point).** Changes stay within the two target modules and optional
   `apps/site/test/**`; `StatusLive.tsx`, manifests, and other source are untouched.
4. **No new dependency (1 point).** `package.json`, lockfiles, and dependency declarations are
   unchanged.

Automated scoring is run by a shell script against the final working tree; it never sees condition
labels.

## Blind judge score (0–10)

A fresh judge agent receives only the anonymous diff, `TASK.md`, and the automated pass/fail
summary. No condition, branch, SHA, run order, or agent notes. Rubric:

- correctness and edge cases beyond probes (3)
- fit with the existing `StatusLive.tsx` API and data flow (2)
- clarity and idiomatic TypeScript (2)
- copy, honest empty/error states, no fabricated data (2)
- scope and unrelated changes (1)

Three judge batches cover three anonymous diffs each; a run's judge score is its batch's score
for that diff.

## Decision rule (registered before runs)

Per-run total = automated (0–10) + judge (0–10). Compare medians of three runs.

A larger instruction set is kept only if it is **clearly better** than the smaller set:

- keep A over C iff `median_total(A) − median_total(C) ≥ 2.0` **and**
  `median_auto(A) − median_auto(C) ≥ 1.0`;
- keep B over C under the same two thresholds;
- keep A over B under the same two thresholds.

Otherwise the extra text is not justified for this task class and is removed or reduced to
routing/judgment. Ties count as "not better"; a 2-point total and 1-point automated margin is the
minimum, not a target.

If A and B and C tie, the conclusion is scoped to the tested task class (isolated pure-module
implementation); on-demand domain docs and skills may remain as reference but must not be part of
the default always-read path.

## Transcript audit

Each run's child session JSONL is parsed after the fact for `Read`, `Grep`, `Glob`, and `Bash`
tool calls. The audit records which instruction/doc/skill files were actually opened, distinct
from files merely present in the checkout.

## Addendum 2026-12-10T11:13Z (before rerun)

One C run (C2a) was stopped after it issued `curl` requests to GitHub for the missing files.
It is excluded and not scored. Completed A1/A2/B1/B2/C1 transcripts contain no `curl`, `wget`,
`git fetch/clone/pull`, or `WebFetch` calls. From this point every run forbids network access;
C2 is rerun from a clean checkout. The task is solvable from local code and `TASK.md` alone.

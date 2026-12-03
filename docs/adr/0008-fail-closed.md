# 8. A rule that cannot be evaluated fails closed

Date: 2026-12-03 · Status: accepted · Amends [ADR 4](0004-levels-and-waivers.md) and [ADR 6](0006-repo-settings-via-rest-api.md)

## Context

A check had four outcomes: `pass`, `fail`, `skip` and `manual`, and only `fail` blocked a run. `skip` meant two
different things:

- the rule does not apply here: no SQL files, no `repo` in `baseline.json`, no source file to ask ESLint about;
- the rule applies, but the checker could not look: the project's ESLint cannot be resolved or returns no config, or
  `repo` is named but its settings cannot be read (no token, no rights, network).

The second kind looked green. `TS-012` (`must`, `any` is forbidden) and `REL-003` (`must`, React hooks rules) passed
the conformance job of every project whose dependencies were not installed. That included every pnpm and yarn
project, because the workflow installed only npm projects. A green run could not be believed.

## Decision

- A new status `error` means "applies, but could not be evaluated". The split follows JUnit, where an error (the test
  could not run) is reported apart from a failure (it ran and found a violation).
- `skip` keeps the meaning "does not apply": no repo named, no source file, no SQL files, a missing file or folder
  that a check only inspects when it exists.
- `error` is reported when ESLint cannot be resolved or returns no rules for the sample file, and when `repo` is
  named but the settings cannot be read. Its detail says how to make the rule measurable: install the dependencies,
  or provide a `GITHUB_TOKEN`.
- `error` blocks like `fail`, by level: `must` always, `should` with `--strict`, `proposed` never (ADR 4).
- A rule's status is the worst of its checks: `fail`, then `error`, then `pass`, `manual`, `skip`. A known violation
  stays a `fail`. A pass next to an error does not make the rule pass.
- An active waiver covers `error` like `fail`. The waiver accepts that the rule is not met, and an unknown result is
  at worst that. An error never reports the waiver as no longer needed, because nobody knows.
- Output: the text report lists errors after failures (`⚠`), with the detail instead of the rule's fix hint;
  `--json` has `"status": "error"`; the fleet matrix shows `⚠️`, and its "Must passing" total counts an error as not
  passing; the summary counts `error` on its own.
- `REPO-*` stay `proposed`. A project that names `repo` but runs without a token sees `error` and is not blocked.
  Before a `REPO-*` rule can move up, the job that checks it needs a token that can read branch protection. The
  default workflow `GITHUB_TOKEN` cannot, so this means a scheduled job with its own token.

## Consequences

- A `must` rule can no longer pass because it could not be measured. A project whose CI ran the checker without
  installing dependencies goes red on `TS-012` and `REL-003` until it installs them. The conformance workflow now
  installs npm, pnpm and yarn projects.
- Running `baseline check` locally without `node_modules` exits 1 when an ESLint `must` rule applies. That is intended:
  the run cannot claim those rules.
- This repository names `repo` and has no token in CI. Its own check reports the nine `REPO-*` rules as `error`, and
  the exit code stays 0.
- A new check type has to tell the two cases apart. Code that cannot look returns `error`, never `skip`.

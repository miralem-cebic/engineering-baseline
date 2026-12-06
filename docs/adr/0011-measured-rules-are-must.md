# 11. Every measured rule is must, and there are no waivers

Date: 2026-12-06 · Status: accepted · Supersedes the waivers of [ADR 4](0004-levels-and-waivers.md) and amends its levels

## Context

29 of 174 rules were `must`. Most rules that the checker measures reliably stayed `should` or `proposed`, so they
never failed a run, and with each new project the bar a project actually had to meet drifted further from the one the
baseline describes.

ADR 4 introduced waivers so that strictness could rise without turning every project red at once. Since 0.2.0 a
project pins the conformance workflow to a commit, and Dependabot proposes each release as a pull request. A project
takes a new version when that pull request is green, so a stricter release reaches no project unannounced. The pin
now does what the waiver did. The five waivers in use hid `must` failures for months: two in cracms, three in
itsmesm, all expiring on 2026-12-31.

## Decision

- A rule whose checks are automatic and that a fleet run has measured on a real project is `must`. 72 rules moved
  up: 37 from `should`, 35 from `proposed`. The fleet run is [docs/conformance.md](../conformance.md).
- Rules stay below `must` only for a reason that is written down:
  - checks that are only `manual` (20 rules): a person decides, and a level cannot make a run fail;
  - `REPO-*` (9): the default workflow token cannot read repository settings, so they would be `error` everywhere
    ([ADR 8](0008-fail-closed.md));
  - ecosystems that no project uses yet: Swift, Kotlin, SQLite, SQLCipher, MongoDB (27);
  - Python and Delphi (15): used by real projects, but not in this fleet run; they move with the run that covers them;
  - `PG-004` and `DB-008`: false positives in the fleet run; they move once the checks are fixed.
- A new rule starts `proposed` and moves to `must` with the fleet run in the pull request that promotes it. No
  automatic rule is `should` any more; `should` and `--strict` stay valid, so existing callers keep working.
- Waivers are removed. A `baseline.json` or fleet entry with a non-empty `waivers` list is a configuration error
  (exit 2) that names this ADR. An empty list is accepted, so configs that carry `"waivers": []` need no edit. The
  status `waived`, expiry dates and waiver warnings are gone.
- A project that cannot meet a rule of a new release stays on its pinned version until it can; the Dependabot pull
  request shows what fails. A rule that is wrong for a project is fixed here, or moved back to `proposed` in a
  release, not waived in the project.

## Consequences

- Measured on 2026-12-06, adopting this version needs: teamtodo nothing, jira-ado-sync 1 rule, kontor 6, itsmesm 15
  plus the 3 it had waived, cracms 21 plus the 2 it had waived. Each project gets an issue in its own repository.
- A project that calls `conformance.yml@main` gets the new rules on its next run. Pinning to a commit is the only way
  to upgrade on one's own schedule.
- A false positive in a `must` rule blocks a project's upgrade until it is fixed here. The two found so far stay
  `proposed` for that reason.
- `--strict` no longer changes the outcome for automatic rules.

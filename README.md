# engineering-baseline

A machine-checkable quality rule set for my projects, and the small CLI that checks it.

Goal: high quality, fast, crash-resistant, memory-safe where the platform allows. Rust's guarantees, approximated
in every ecosystem by the strictest compiler and linter settings, plus test-first work and platform-native
modules. See [rules/principles.md](rules/principles.md).

## How it fits together

```
rules/registry/*.json   the rules (data: id, rationale, level, scope, checks)
        │
        ▼
baseline check          measures one project against the rules for its profile
baseline fleet          measures many projects, prints a rules × projects matrix
baseline docs           generates rules/generated/ (CI fails when it is stale)
        ▲
baseline.json           in each project: ecosystems, topology, surface
```

A **profile** is ecosystems × topology × surface:

| Ecosystems | Topology | Surface |
|---|---|---|
| `typescript`, `react`, `supabase`, `csharp`, `postgres` (measured, `must`) · `swift`, `kotlin`, `python`, `delphi`, `cpp`, `esphome` (proposed; [ADR 12](docs/adr/0012-cpp-and-esphome-ecosystems.md)) · databases `sqlite`, `sqlcipher`, `mongodb` (proposed; [ADR 9](docs/adr/0009-database-ecosystems.md), [ADR 10](docs/adr/0010-supabase-ecosystem.md), [docs/databases.md](docs/databases.md)) | `local-only` (file://, no server) · `hosted-no-db` (static host, e.g. Netlify) · `hosted-db` (host + database, e.g. Supabase) | `web` (default: serves pages or assets to browsers) · `api` (HTTP API only, no browser content; [ADR 7](docs/adr/0007-api-surface.md)) |

Levels: `must` fails the run, `proposed` is only reported; `should` (fails with `--strict`) is left for manual rules.
Every rule the checker measures reliably is `must`, and there are no waivers: a project that cannot comply yet stays on
its pinned baseline version until it can ([ADR 11](docs/adr/0011-measured-rules-are-must.md)).

## Adopt it in a project

Worked example: teamtodo. About 30 minutes for the first pass; the fixes then happen in small PRs.

**1. Prerequisites.** Node 22+, and the project's dependencies installed (`npm ci`, `pnpm install`, `yarn install`).
ESLint rules are judged against the project's own resolved config, so without `node_modules` those rules report
`error` and a `must` rule among them fails the run ([ADR 8](docs/adr/0008-fail-closed.md)).

**2. Add `baseline.json`** to the project root (start from [templates/baseline.json](templates/baseline.json)):

```json
{
  "baseline": "0.1.0",
  "ecosystems": ["typescript", "react"],
  "topology": "local-only",
  "repo": "miralem-cebic/teamtodo"
}
```

`ecosystems` and `topology` select the rules (table above). A hosted project that serves only an HTTP API adds
`"surface": "api"`: it is then checked for the headers an API sends (`HOS-009..012`) instead of the static-host header
files. `repo` is optional and enables the live repository-settings checks (step 7).

**3. First run.** From the project root:

```bash
npx github:miralem-cebic/engineering-baseline check
```

| Output | Meaning | Exit code |
|---|---|---|
| `✖ [must]` | Violated rule that blocks | 1 |
| `✖ [should]` | Violated, blocks only with `--strict` | 0 (1 with `--strict`) |
| `✖ [proposed]` | New or unproven rule, information only | 0 |
| `⚠ [must]` | Could not be evaluated (no ESLint installed, no token for `repo`); blocks like a violation, by level | 1 |
| `skip` | Does not apply here (no source file, no `repo` named); never counts as passed | 0 |
| `manual` | Needs a human decision | 0 |

For teamtodo this reports 45 pass, 15 fail: one `must` (TS-010, lint without `--max-warnings 0`), six `should`
(test-first and definition of done in `CLAUDE.md`, ADR folder, E2E in the pipeline, floating promises,
`engines.node`) and eight `proposed`.

**4. Triage.** Fix, most severe first, one small PR per theme:

| Level | What to do |
|---|---|
| `must` | Fix it; the conformance job stays red until every `must` rule passes |
| `should` | Manual rules: review them in the PR that adopts the baseline |
| `proposed` | Read the rationale in [rules/generated](rules/generated/README.md); adopt what fits |

There are no waivers. Until a new project passes, keep the conformance job out of the required checks; a project that
is already on the baseline keeps its pinned version until it passes the next one. A rule that is wrong for a project
(a false positive) is fixed here, not in the project.

**5. Copy what the templates provide.**

| From `templates/` | To the project | Rules |
|---|---|---|
| `CLAUDE.md` sections (test-first, definition of done) | merge into the existing `CLAUDE.md` | AI-005, AI-006 |
| `.claude/settings.json`, `.claude/commands/` | `.claude/` | AI-007, AI-008 |
| `PULL_REQUEST_TEMPLATE.md`, `release.yml` | `.github/` | GEN-009, PIPE-003 |
| ADR folder and `docs/dependencies.md` | `docs/` | GEN-010, GEN-012 |
| `scripts/apply-repo-settings.sh` | `scripts/` | REPO-* |
| `csharp/*` (C# projects, [docs/csharp.md](docs/csharp.md)) | solution root | CSH-* |
| `delphi/*` (Delphi projects, [docs/delphi.md](docs/delphi.md)) | repo root | DEL-* |
| `cpp/*`, `esphome/*` (C++ and ESPHome projects, [docs/esphome.md](docs/esphome.md)) | repo root and test folder; next to the device files | CPP-*, ESPH-* |
| `postgres/*`, `sqlite/*`, `sqlcipher/*`, `mongodb/*` (databases, [docs/databases.md](docs/databases.md)) | where the project opens connections and keeps its schema | DB-008..011, PG-*, SQLT-*, SQLC-*, MONGO-* |

**6. Keep it green in CI.** Add the reusable workflow to the project's `ci.yml`
([templates/ci-conformance.yml](templates/ci-conformance.yml)):

```yaml
conformance:
  # Commit of a release, tag in a comment (SEC-004); take it from `git ls-remote --tags` (the `^{}` line for annotated tags).
  uses: miralem-cebic/engineering-baseline/.github/workflows/conformance.yml@<commit-sha> # v<version>
  with:
    strict: false   # switch to true once the should rules pass
```

**7. Repository settings.** Apply the expected settings once (GitHub CLI, admin rights), then check them live.
Details: [docs/repo-setup.md](docs/repo-setup.md).

```bash
scripts/apply-repo-settings.sh miralem-cebic/teamtodo "verify,pr-title"
GITHUB_TOKEN=... npx github:miralem-cebic/engineering-baseline check
```

**8. Stay current.** Dependabot proposes each release as a pull request that updates the `uses:` line. Merge it when
the conformance job is green; until then fix what it reports. The PR that promotes a rule here shows the impact on
every project (`baseline fleet`).

The `uses:` line from step 6 decides which rules apply: the checker runs from the same commit as the workflow, so
updating that line (Dependabot can) moves workflow and rules together. Change `"baseline"` in `baseline.json` in the
same PR. Releases up to v0.1.1 ignore this and run the checker from `main`; there, set `baseline-ref` to the same
commit (`baseline-ref` takes a branch, tag or full commit). To run the same version locally, use
`npx github:miralem-cebic/engineering-baseline#<tag> check`. A full commit SHA fails there on npm 10 (`GitFetcher
requires an Arborist constructor`); clone the commit and run `node bin/baseline.js check --root <project>` instead.

Other flags: `check --strict` (also fail on `should`), `check --json` (machine-readable), `check --root <dir>`.

## Measure several projects

```bash
cp fleet.local.json.example fleet.local.json   # or write your own, see below
node bin/baseline.js fleet fleet.local.json
```

`fleet.local.json` lists `{ name, path, ecosystems, topology, surface? }` per project. Result for teamtodo, kontor,
cracms, itsmesm and jira-ado-sync: [docs/conformance.md](docs/conformance.md).

## Rules

Generated documentation: [rules/generated/README.md](rules/generated/README.md). Decisions: [docs/adr](docs/adr).
Repository and pipeline setup: [docs/repo-setup.md](docs/repo-setup.md). Databases: [docs/databases.md](docs/databases.md). Local-first to SaaS: [docs/saas-modularity.md](docs/saas-modularity.md). Third-party libraries behind an adapter: [docs/third-party-adapters.md](docs/third-party-adapters.md). Claude Code workflow:
[docs/claude-code.md](docs/claude-code.md).

## Develop

```bash
npm ci
npm run verify
```

Test-first, no runtime dependencies, JavaScript with JSDoc under strict `tsc`. See [CLAUDE.md](CLAUDE.md).

## Status

0.6.1. Every rule that the fleet run measured on a real project is `must` ([ADR 11](docs/adr/0011-measured-rules-are-must.md)):
TypeScript, React, local-only, hosted, Supabase/RLS, C# (itsmesm, jira-ado-sync) and the PostgreSQL rules except
`PG-004`. Still `proposed`: the Swift and Kotlin rules (no project yet), the Python, Delphi, C++ and ESPHome rules (used by
real projects, not yet in a fleet run), SQLite, SQLCipher and MongoDB/Atlas, `REPO-*` (needs a token that can read
repository settings) and `PG-004` and `DB-008` (false positives). The last measurement is
[docs/conformance.md](docs/conformance.md).
Licence: MIT.

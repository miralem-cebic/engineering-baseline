# Conformance snapshot

Measured on 2026-12-06 with baseline 0.5.0 (174 rules) (`baseline fleet`), without the projects' waivers. Profiles:
teamtodo and kontor are `typescript + react / local-only`; cracms is `typescript + react + postgres + supabase /
hosted-db`; itsmesm is `typescript + react + postgres + csharp / hosted-db`; jira-ado-sync is `csharp / hosted-db` with
surface `api`. Each project's npm dependencies were installed (`npm ci --ignore-scripts`, as `conformance.yml` does),
so the ESLint rules were evaluated. INI-Korrektur, the first C# and the Delphi project, was not available for this run.
✅ pass · ❌ fail · ⚠️ could not be evaluated (since [ADR 8](adr/0008-fail-closed.md); blocks like ❌) · 👁 needs human
review · ⏭ skipped (does not apply here) · – rule does not apply to the profile.

Rules whose checks are `manual` show 👁 everywhere; they are listed so they are not forgotten. Rules that apply to none
of the five profiles (Swift, Kotlin, Python, Delphi, SQLite, SQLCipher, MongoDB) are not in the matrix.

## What the measurement found

Each item was verified against the project's files; the first two columns are facts, not guesses.

| Finding | Project | Rule |
|---|---|---|
| Every `must` failure is waived in the project's `baseline.json`, and every one of those waivers expires on 2026-12-31 | cracms, itsmesm | DB-003, HOS-001, HOS-004, REL-001, REL-003 |
| `policy_type_config` is still created without RLS (waived) | cracms | DB-003 |
| `script-src` still contains `'unsafe-inline'` (waived) | cracms | HOS-004 |
| No frontend yet ("Phase 0"): no CSP, no error boundary, no `eslint-plugin-react-hooks`, no React dependency | itsmesm | HOS-001..003, HOS-006, REL-001..004 |
| No `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noImplicitReturns` | cracms | TS-003..005 |
| `no-non-null-assertion`, `no-floating-promises`, `switch-exhaustiveness-check` not configured | cracms | TS-013..015 |
| No `engines.node` | cracms | TS-020 |
| CLAUDE.md has 317 lines | cracms | AI-002 |
| No LICENSE | cracms, itsmesm | GEN-005 |
| No `release.yml`, no reusable `build.yml`, no end-to-end tests against the build | cracms, itsmesm | PIPE-001, PIPE-002, PIPE-005, TDD-003 |
| No `statement_timeout` or `idle_in_transaction_session_timeout` | itsmesm (both), cracms (idle) | PG-002, PG-003 |
| Release workflow without an SBOM | kontor, jira-ado-sync | SEC-002 |
| An action pinned to a tag or branch instead of a commit | kontor, cracms, itsmesm | SEC-004 |
| Only `proposed` rules fail | kontor, jira-ado-sync | |
| Every measurable rule passes | teamtodo | |

Two findings are false positives of `proposed` rules, which is what the measurement before a promotion is for:

- `PG-004` in cracms names `fn_recalculate_compliance_score` in `supabase/schema.sql:458` and
  `supabase/patches/0040_checklist_not_applicable.sql:33`. Patch 0044 pins its `search_path` with `ALTER FUNCTION`, and
  patch 0067 recreates it with `SET search_path = public`. The check reads every statement of the migration history,
  including the superseded ones. It needs to understand later `ALTER FUNCTION ... SET search_path` and replacements
  before it can leave `proposed`.
- `DB-008` in itsmesm names `PostgresMetadataRegistry.cs:70`. The interpolated parts are a constant column list and
  conditions that the same class passes as literals (`"order by number desc"`, `"and id = $4"`); every value is bound
  as a parameter. The check cannot tell constant SQL fragments from input, so treat it as a review item.

Repository settings (`REPO-*`) are skipped here: the fleet file names no `repo`. A project that names one but runs
without a token with read access shows ⚠️ instead ([ADR 8](adr/0008-fail-closed.md)).

## Since the first measurement

Measured on 2026-10-25 with baseline 0.1.0 (115 rules) for teamtodo, kontor and cracms. No rule that passed then fails
now. `must` rules passing went from 20/21, 20/21 and 16/22 to 21/21, 21/21 and 21/23 (cracms: both open ones are
waived). Fixed since then:

- teamtodo and kontor: lint fails on warnings (`TS-010`), floating promises are forbidden (`TS-014`), `engines.node`
  is set (`TS-020`), CLAUDE.md requires test-first work and defines done (`AI-005`, `AI-006`). kontor moved to React 19
  (`REL-004`); teamtodo now also passes every `proposed` rule it is measured against.
- cracms: `any` is forbidden (`TS-012`), an error boundary exists (`REL-001`), `SECURITY.md` is real (`GEN-004`),
  Dependabot, a changelog, `.editorconfig`, CODEOWNERS and a PR template exist (`GEN-003`, `GEN-006..009`; the
  licence, `GEN-005`, is still missing), CI checks Conventional
  Commits, audits dependencies and declares minimal permissions (`GEN-001`, `SEC-001`, `SEC-003`).

## Matrix

| Rule | Level | Title | teamtodo | kontor | cracms | itsmesm | jira-ado-sync |
| --- | --- | --- | :---: | :---: | :---: | :---: | :---: |
| AI-001 | must | CLAUDE.md exists | ✅ | ✅ | ✅ | ✅ | ✅ |
| AI-002 | should | CLAUDE.md stays short | ✅ | ✅ | ❌ | ✅ | ✅ |
| AI-003 | should | CLAUDE.md lists the commands to verify work | ✅ | ✅ | ✅ | ✅ | ✅ |
| AI-004 | should | CLAUDE.md states hard invariants | ✅ | ✅ | ✅ | ❌ | ✅ |
| AI-005 | should | CLAUDE.md requires test-first work | ✅ | ✅ | ✅ | ✅ | ✅ |
| AI-006 | should | CLAUDE.md defines when a task is done | ✅ | ✅ | ✅ | ✅ | ✅ |
| AI-007 | proposed | Claude Code settings are committed | ✅ | ✅ | ✅ | ✅ | ✅ |
| AI-008 | proposed | Repeated workflows are slash commands | ✅ | ✅ | ✅ | ✅ | ✅ |
| CSH-001 | proposed | Nullable reference types are enabled | – | – | – | ✅ | ✅ |
| CSH-002 | proposed | Warnings are errors | – | – | – | ✅ | ✅ |
| CSH-003 | proposed | The latest analyzers run at full strength | – | – | – | ✅ | ✅ |
| CSH-004 | proposed | Code style is enforced in the build | – | – | – | ✅ | ✅ |
| CSH-005 | proposed | Package versions are managed centrally | – | – | – | ✅ | ✅ |
| CSH-006 | proposed | Microsoft packages are preferred over third-party ones | – | – | – | 👁 | 👁 |
| CSH-007 | proposed | Unsafe code is off | – | – | – | ✅ | ✅ |
| CSH-008 | proposed | Integer overflow throws | – | – | – | ✅ | ✅ |
| CSH-009 | proposed | MSBuild and NuGet warnings are errors too | – | – | – | ✅ | ✅ |
| CSH-010 | proposed | Banned APIs are enforced by an analyzer | – | – | – | ✅ | ✅ |
| CSH-011 | proposed | Banned APIs cover wall-clock time and blocking waits | – | – | – | ✅ | ✅ |
| CSH-012 | proposed | Package restore is reproducible | – | – | – | ✅ | ✅ |
| CSH-013 | proposed | Known vulnerable packages fail the build | – | – | – | ✅ | ✅ |
| CSH-014 | proposed | The .NET SDK version is pinned | – | – | – | ✅ | ✅ |
| CSH-015 | proposed | Tests run on Microsoft.Testing.Platform | – | – | – | ✅ | ✅ |
| CSH-016 | proposed | Warnings are never silenced with a blanket NoWarn | – | – | – | ✅ | ✅ |
| CSH-017 | proposed | C# style rules are configured | – | – | – | ✅ | ✅ |
| CSH-018 | proposed | Formatting is verified in the gate | – | – | – | ✅ | ✅ |
| DB-001 | must | Tenant isolation is enforced by row-level security | – | – | 👁 | – | – |
| DB-002 | must | Migration numbers are unique | – | – | ✅ | – | – |
| DB-003 | must | Every table enables RLS | – | – | ❌ | – | – |
| DB-004 | should | RLS policies have automated tests | – | – | ✅ | – | – |
| DB-005 | should | Deletes are soft and reads filter them | – | – | 👁 | – | – |
| DB-006 | should | Changes are audited by a trigger | – | – | 👁 | – | – |
| DB-007 | should | Generated database types are committed | – | – | ✅ | – | – |
| DB-008 | proposed | SQL is never built from strings | – | – | ✅ | ❌ | – |
| DB-009 | proposed | Connection strings in the repository carry no credentials | – | – | ✅ | ✅ | – |
| DB-010 | proposed | The schema is created by code in the repository | – | – | ✅ | ✅ | – |
| DB-011 | proposed | Restores from backup are tested | – | – | 👁 | 👁 | – |
| DB-012 | must | A Supabase project declares the supabase ecosystem | – | – | ✅ | ⏭ | – |
| GEN-001 | should | Conventional Commits are enforced in CI | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-002 | must | CI runs on every pull request | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-003 | must | Dependency updates are automated | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-004 | must | SECURITY.md describes a real reporting path | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-005 | should | LICENSE is present | ✅ | ✅ | ❌ | ❌ | ✅ |
| GEN-006 | should | CHANGELOG keeps an Unreleased section | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-007 | should | .editorconfig fixes whitespace and line endings | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-008 | should | CODEOWNERS names reviewers | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-009 | should | Pull request template asks for the checklist | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-010 | should | Architecture decisions are recorded | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-011 | must | Environment files are git-ignored | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-012 | proposed | Third-party dependencies are justified | ✅ | ❌ | ❌ | ✅ | ✅ |
| GEN-013 | must | README gives a way in | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-014 | must | A lockfile is committed | ✅ | ✅ | ✅ | ✅ | ✅ |
| GEN-020 | should | Vendor and platform modules are preferred over third-party ones | 👁 | 👁 | 👁 | 👁 | 👁 |
| GEN-021 | proposed | Third-party libraries are used only behind a project-owned adapter | 👁 | 👁 | 👁 | 👁 | 👁 |
| HOS-001 | must | A Content-Security-Policy is served | – | – | ✅ | ❌ | – |
| HOS-002 | should | HSTS is enabled | – | – | ✅ | ❌ | – |
| HOS-003 | should | Framing and MIME sniffing are blocked | – | – | ✅ | ❌ | – |
| HOS-004 | must | script-src has no unsafe-inline | – | – | ❌ | ✅ | – |
| HOS-005 | should | Required environment is documented | – | – | ✅ | ✅ | ✅ |
| HOS-006 | should | Hashed assets are cached immutably | – | – | ✅ | ❌ | – |
| HOS-007 | must | No secret is exposed to the client bundle | – | – | ✅ | ✅ | – |
| HOS-008 | proposed | Every deploy can be rolled back | – | – | 👁 | 👁 | 👁 |
| HOS-009 | proposed | API responses carry a deny-all Content-Security-Policy | – | – | – | – | ✅ |
| HOS-010 | proposed | API responses forbid MIME sniffing | – | – | – | – | ✅ |
| HOS-011 | proposed | API responses are not stored by caches | – | – | – | – | ✅ |
| HOS-012 | proposed | API responses enable HSTS | – | – | – | – | ✅ |
| LOC-001 | must | The built file works from file:// | ✅ | ✅ | – | – | – |
| LOC-002 | must | CSP forbids all network connections | ✅ | ✅ | – | – | – |
| LOC-003 | must | Stored data carries a schema version | ✅ | ✅ | – | – | – |
| LOC-004 | must | The real build is tested with a browser | ✅ | ✅ | – | – | – |
| LOC-005 | should | Deletes are soft | ✅ | ✅ | – | – | – |
| LOC-006 | should | Browser file APIs live in one module | 👁 | 👁 | – | – | – |
| LOC-007 | should | Writes survive crashes | 👁 | 👁 | – | – | – |
| LOC-008 | must | No network access in the code | 👁 | 👁 | – | – | – |
| PG-001 | proposed | TLS certificate verification is never turned off | – | – | ✅ | ✅ | – |
| PG-002 | proposed | Statements have a server-side time limit | – | – | ✅ | ❌ | – |
| PG-003 | proposed | Idle transactions are ended by the server | – | – | ❌ | ❌ | – |
| PG-004 | proposed | SECURITY DEFINER functions pin search_path | – | – | ❌ | ✅ | – |
| PG-005 | proposed | The application connects with a least-privilege role | – | – | 👁 | 👁 | – |
| PIPE-001 | should | The build is a reusable workflow | ✅ | ✅ | ❌ | ❌ | – |
| PIPE-002 | should | Releases are cut from version tags | ✅ | ✅ | ❌ | ❌ | ✅ |
| PIPE-003 | should | Release notes are generated from merged PRs | ✅ | ✅ | ✅ | ✅ | ✅ |
| PIPE-004 | should | Superseded CI runs are cancelled | ✅ | ✅ | ✅ | ✅ | ✅ |
| PIPE-005 | should | End-to-end tests run against the built artefact in the pipeline | ✅ | ✅ | ❌ | ❌ | – |
| PIPE-006 | proposed | Hosted projects get a preview deploy per pull request | – | – | 👁 | 👁 | 👁 |
| REL-001 | must | The UI has an error boundary | ✅ | ✅ | ✅ | ❌ | – |
| REL-002 | should | Routes and heavy views are lazy-loaded | – | – | ✅ | ❌ | – |
| REL-003 | must | React hooks rules are linted | ✅ | ✅ | ✅ | ❌ | – |
| REL-004 | should | React is on the current major | ✅ | ✅ | ✅ | ❌ | – |
| REL-005 | proposed | Performance budgets are checked | 👁 | 👁 | 👁 | 👁 | 👁 |
| REPO-001 | proposed | Only squash merges are allowed | ⏭ | ⏭ | ⏭ | ⏭ | ⏭ |
| REPO-002 | proposed | Merged branches are deleted automatically | ⏭ | ⏭ | ⏭ | ⏭ | ⏭ |
| REPO-003 | proposed | The default branch is protected from force pushes and deletion | ⏭ | ⏭ | ⏭ | ⏭ | ⏭ |
| REPO-004 | proposed | Changes reach main through pull requests with required checks | ⏭ | ⏭ | ⏭ | ⏭ | ⏭ |
| REPO-005 | proposed | Branches must be up to date before merging | ⏭ | ⏭ | ⏭ | ⏭ | ⏭ |
| REPO-006 | proposed | Secret scanning with push protection is on | ⏭ | ⏭ | ⏭ | ⏭ | ⏭ |
| REPO-007 | proposed | Dependabot alerts are enabled | ⏭ | ⏭ | ⏭ | ⏭ | ⏭ |
| REPO-008 | proposed | The default workflow token is read-only | ⏭ | ⏭ | ⏭ | ⏭ | ⏭ |
| REPO-009 | proposed | Administrators follow the branch rules | ⏭ | ⏭ | ⏭ | ⏭ | ⏭ |
| SEC-001 | should | Dependencies are audited in CI | ✅ | ✅ | ✅ | ✅ | ✅ |
| SEC-002 | proposed | An SBOM is generated for releases | ✅ | ❌ | ❌ | ✅ | ❌ |
| SEC-003 | should | Workflows declare minimal permissions | ✅ | ✅ | ✅ | ✅ | ✅ |
| SEC-004 | proposed | Third-party actions are pinned to a commit | ✅ | ❌ | ❌ | ❌ | ✅ |
| TDD-001 | must | A test script exists | ✅ | ✅ | ✅ | ✅ | – |
| TDD-002 | proposed | Pure logic has property-based tests | ✅ | ✅ | ❌ | ❌ | – |
| TDD-003 | should | The real build is tested end to end | ✅ | ✅ | ❌ | ❌ | – |
| TDD-004 | should | Every bug fix starts with a failing test | 👁 | 👁 | 👁 | 👁 | 👁 |
| TS-001 | must | TypeScript strict mode is on | ✅ | ✅ | ✅ | ✅ | – |
| TS-002 | must | Indexed access is checked | ✅ | ✅ | ✅ | ✅ | – |
| TS-003 | should | Optional properties are exact | ✅ | ✅ | ❌ | ✅ | – |
| TS-004 | should | Index-signature access uses brackets | ✅ | ✅ | ❌ | ✅ | – |
| TS-005 | should | Every code path returns | ✅ | ✅ | ❌ | ✅ | – |
| TS-006 | must | Switch fallthrough is an error | ✅ | ✅ | ✅ | ✅ | – |
| TS-007 | should | Unused code is an error | ✅ | ✅ | ✅ | ✅ | – |
| TS-008 | proposed | Type-only imports are explicit | ✅ | ❌ | ❌ | ✅ | – |
| TS-009 | proposed | Overrides are explicit | ✅ | ❌ | ❌ | ✅ | – |
| TS-010 | must | Lint fails on warnings | ✅ | ✅ | ✅ | ✅ | – |
| TS-011 | must | A type-check script exists | ✅ | ✅ | ✅ | ✅ | – |
| TS-012 | must | any is forbidden | ✅ | ✅ | ✅ | ✅ | – |
| TS-013 | should | Non-null assertions are forbidden | ✅ | ✅ | ❌ | ✅ | – |
| TS-014 | should | Promises cannot be left floating | ✅ | ✅ | ❌ | ✅ | – |
| TS-015 | should | Switches over unions are exhaustive | ✅ | ✅ | ❌ | ✅ | – |
| TS-016 | proposed | Type assertions are restricted | ✅ | ❌ | ❌ | ✅ | – |
| TS-020 | should | The Node version is pinned | ✅ | ✅ | ❌ | ✅ | – |
| TS-021 | must | CI installs from the lockfile | ✅ | ✅ | ✅ | ✅ | – |
| TS-022 | should | External data is validated at the boundary | 👁 | 👁 | 👁 | 👁 | – |
| TS-023 | proposed | Failures are values at module boundaries | 👁 | 👁 | 👁 | 👁 | – |
| **Must passing** | | | 21/21 | 21/21 | 21/23 | 17/20 | 7/7 |

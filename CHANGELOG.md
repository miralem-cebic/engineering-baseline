# Changelog

All notable changes are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.6.1] - 2026-12-31

No project gets a new `must` rule: the new ecosystems are opt-in and `proposed`.

### Added

- `esphome` ecosystem (proposed), rules `ESPH-001..008`: encrypted native API, authenticated OTA updates, no literal keys or passwords in device files, a password on the fallback hotspot, a pinned ESPHome version, external components and packages pinned to a commit, a scripted firmware build, and safeguards that cannot go missing unnoticed (manual).
- `cpp` ecosystem (proposed), rules `CPP-001..004`: warnings fail the build, tests run under sanitizers, no unbounded C string functions, a committed `.clang-format`.
- `templates/esphome/` and `templates/cpp/`, tested against the new rules, and `docs/esphome.md`.
- ADR 12 (the `cpp` and `esphome` ecosystems, and `GEN-014` scoped to ecosystems with a lock file).

### Changed

- `GEN-014` applies only to projects with an ecosystem that has a lock file (`typescript`, `react`, `supabase`, `swift`, `kotlin`, `csharp`, `python`). A pure ESPHome, C++ or Delphi project could never pass it. Nothing changes for the projects of the fleet.

### Fixed

- `ESPH-001`, `ESPH-002`, `ESPH-004` and `ESPH-006` also read lists that are not indented and settings written inline, and an empty password no longer counts as one. `ESPH-001` and `ESPH-002` no longer take `project: name:` in a package fragment for a device name.
- `ESPH-003` rejects a quoted `"!secret name"`, which is plain text and not a secret, requires `secrets.yaml` in `.gitignore`, and no longer reports every `key:`, such as that of a matrix keypad.
- `ESPH-005` accepts an image pinned by digest and `esphome/build-action` with a version, and finds untagged Docker Hub images, unpinned `pip install esphome` and the action without a version. `ESPH-007` accepts a command over several lines and a compose service.
- `CPP-001` accepts `-DCMAKE_COMPILE_WARNING_AS_ERROR=ON` and CMake presets. `CPP-003` leaves out `managed_components/` and `.pio/`.
- `templates/esphome/` ships a `.gitignore` and `secrets.example.yaml`, and `docs/esphome.md` shows how CI compiles without the real secrets.
- `ESPH-001` and `ESPH-002` recognise a device named inline (`esphome: {name: x}`); an open API or OTA port in such a file passed before.
- `ESPH-003` finds a literal password or key under `substitutions:`.
- `ESPH-005` accepts a pinned package with an extra (`esphome[displays]==...`). `ESPH-006` leaves out `package_import_url`, which is not built into the firmware. `ESPH-007` accepts a compose service with `command:` before `image:`, and a comment no longer satisfies it.
- `CPP-001` no longer takes `/WX-` or `/WX:NO` for warnings as errors. `CPP-001` and `CPP-002` know the Meson options, `CPP-001` also Visual Studio projects.
- Updated property tests for `fast-check` 5's ESM exports.

## [0.6.0] - 2026-12-06

Upgrading means fixing every `must` rule that fails: there are no waivers any more. Each project's list is in `docs/conformance.md`; until it is fixed, keep the previous pinned version.

### Changed

- **Breaking:** every rule that the checker measures automatically and that a fleet run has measured on a real project is `must` ([ADR 11](docs/adr/0011-measured-rules-are-must.md)). 72 rules moved up, 37 from `should` and 35 from `proposed`; 101 of 174 rules are `must` now. Below `must` stay, each for a stated reason: manual rules (20), `REPO-*` (the workflow token cannot read repository settings), the Swift, Kotlin, SQLite, SQLCipher and MongoDB rules (no project uses them yet), the Python and Delphi rules (not in this fleet run) and `PG-004` and `DB-008` (false positives, see below). No automatic rule is `should` any more; `should` and `--strict` keep working.
- **Breaking:** waivers are removed (ADR 11). A `baseline.json` or fleet entry with a non-empty `waivers` list is a configuration error (exit 2); an empty list is still accepted. The `waived` status (🟡), expiry dates and the waiver warnings of 0.5.0 are gone, and so is the `warnings` list in `--json` output. A project that cannot meet a rule yet stays on its pinned version; a rule that is wrong for a project is fixed here.
- `docs/conformance.md` is measured on five projects (teamtodo, kontor, cracms, itsmesm, jira-ado-sync) instead of three, and lists what each needs for this version. It names two false positives that keep their rules `proposed`: `PG-004` reads superseded statements of a migration history, `DB-008` cannot tell constant SQL fragments from input. `fleet.local.json.example` declares `supabase` for cracms and lists itsmesm.

### Fixed

- `eslint-rule` uses only an ESLint installed in the `node_modules` of the project or a parent folder (a monorepo root). Before, an ESLint that Node found through `NODE_PATH` or a global folder counted as the project's own, so a project without installed dependencies could be judged by a foreign ESLint instead of getting `error` (ADR 8).

## [0.5.0] - 2026-12-05

Versions 0.3.0 and 0.4.0 were not released; rules added in this release say `since 0.5.0`. Supabase projects have one migration step: add `supabase` to `ecosystems` (see Changed and `docs/databases.md`).

### Added

- `delphi` ecosystem (proposed): rules `DEL-001..005`, measured on INI-Korrektur (Delphi XE5 moving to RAD Studio 13, ~72 kLoC VCL/Win32). The rules cover the pieces a Delphi project needs so a pipeline or a new developer can build it: `.gitignore` excludes `__history/` and the DCU/DCP output (`DEL-001`), `.gitattributes` pins `*.pas`/`*.dpr`/`*.dproj` to CRLF (`DEL-002`), the project has an MSBuild `.dproj` (`DEL-003`), the Delphi edition is named in `CLAUDE.md` or `README.md` (`DEL-004`), and the MSBuild command is written down there too (`DEL-005`). Each rule exists because it was a real surprise during the XE5 to 13 upgrade.
- `templates/delphi/` (`.gitignore`, `.gitattributes`), tested against the `DEL` rules, and `docs/delphi.md`.
- Python rules `PY-006..011` (proposed), measured on the Elementar license key server: Ruff with every rule, `ruff format --check` in the gate, `.python-version`, type-ignore comments with an error code, strict pytest markers and xfails, `pip-audit` over the locked runtime dependencies. The gate rules also accept `scripts/verify.sh` and `azure-pipelines.yml`.
- `templates/python/` (`pyproject.toml` baseline sections, `.python-version`), tested against the `PY` rules, and `docs/python.md`.
- `check` and `fleet` warn about a waiver that cannot take effect: its id matches no rule (a typo such as `CSH-0O1`), or the rule does not apply to the profile. The text report prints `warning:` lines, `--json` has a `warnings` list, and the fleet matrix lists them under the table. Warnings do not change the exit code.
- Releases carry a CycloneDX SBOM (`engineering-baseline-<tag>.cdx.json`), generated with npm's built-in `npm sbom --omit dev` (`SEC-002`). It lists what ships, so it also records that the package has no runtime dependencies.
- Property-based tests with `fast-check` (dev dependency, `TDD-002`, reason in `docs/dependencies.md`): `parseJsonc` never throws on any input, agrees with `JSON.parse` on every JSON text and ignores added comments and trailing commas; the node `Fs` never reads, lists or walks outside its root for any path, also through symlinks that point out of it.
- `repo-not-contains` check: no file below `dirs` with one of `exts` matches a pattern (the counterpart of `repo-contains`, for "nowhere in the code" rules). A failure names each file and line but not the matched text, which can be a password; with no file to search the check is skipped.
- `sql-statements` check: every SQL statement below `dirs` that matches `match` also matches `require`. Statements are split outside strings, quoted names, dollar-quoted bodies and comments; SQLite trigger bodies end at `END;`. Both new checks take optional `exclude` path patterns that leave tests and fixtures out. A listed file that cannot be read makes either check `error` (ADR 8), unless another file already fails it.
- Database ecosystems `sqlite`, `sqlcipher` and `mongodb`, and 28 database rules, all `proposed`. Cross-database `DB-008..011`: no SQL built from strings, no credentials in connection strings, the schema is created by code in the repository, restores are tested (manual, `hosted-db`). Generic PostgreSQL `PG-001..005`: TLS verification never off, `statement_timeout`, `idle_in_transaction_session_timeout`, `SECURITY DEFINER` functions with a fixed `search_path`, a least-privilege role (manual). SQLite `SQLT-001..005`, also selected by `sqlcipher`: foreign keys on, WAL, a busy timeout, `STRICT` tables, schema upgrades that keep the user's data. SQLCipher `SQLC-001..006`: no key in the source, the key in the OS key store, `cipher_memory_security`, no weakened cipher settings, `temp_store = MEMORY`, no plain SQLite linked next to SQLCipher. MongoDB and Atlas `MONGO-001..008`: `$jsonSchema` validators, no request objects as query filters, no server-side JavaScript, time limits, indexes in code, TLS verification, and on `hosted-db` no `0.0.0.0/0` access list entry and no admin roles for application users.
- `templates/postgres/`, `templates/sqlite/`, `templates/sqlcipher/` and `templates/mongodb/` (connection setup, a least-privilege role, a STRICT schema, a DPAPI-stored SQLCipher key, validators and indexes, Atlas as Terraform), tested against the database rules.
- ADR 9 (database ecosystems: names, SQLCipher on SQLite, Atlas as `mongodb` on `hosted-db`, generic PostgreSQL next to the Supabase rules) and `docs/databases.md` (adoption, what each rule looks for, Supabase notes, SQLCipher packaging in .NET, what is not measurable).
- `supabase` ecosystem ([ADR 10](docs/adr/0010-supabase-ecosystem.md)). It builds on PostgreSQL the way `sqlcipher` builds on `sqlite`: declaring `supabase` alone also selects `PG-001..005` and `DB-008..011`.
- `ecosystem-declared` check: when one of `paths` exists, the profile declares `ecosystem`; skipped when none exists. Checks now receive the declared ecosystems in their context.
- SQLCipher in .NET uses Zetetic's commercial packages, and only those (issue #30). Rule `SQLC-007` (proposed): once a .NET project file references a SQLite package, the repository references a Zetetic native package (`sqlcipher-windows`, `sqlcipher-android`, `sqlcipher-ios` or a `-fips` variant), and no project references `SQLitePCLRaw.bundle_e_sqlcipher` (deprecated since SQLitePCLRaw 3.0), its lib or provider, `bundle_e_sqlite3mc`, `SQLite3MC.*` or `sqlite-net-sqlcipher`. Rule `SQLC-008` (proposed): the SQLCipher license code is not in the repository, neither in a `cipher_license` pragma nor as a `CIPHER_LICENSE` value in workflows or config; the finding names file and line, never the code. `SQLC-006` also forbids `System.Data.SQLite`, `SourceGear.sqlite3` and the `e_sqlite3` provider and config packages, and counts only `PackageReference` items that bring a package in: not one with `ExcludeAssets="All"`, which is how Zetetic keeps a transitive plain SQLite out, and not a central `PackageVersion` entry. `docs/databases.md` and `docs/csharp.md` name this one option, and the SQLCipher template activates Zetetic's provider.
- `repo-contains` takes an optional `when` pattern: the check applies only when a searched file matches it and is skipped otherwise, so a .NET-only requirement does not fail a Swift or Android project of the same ecosystem.
- Rule `DB-012` (`must`, `postgres` on every topology): a project with a `supabase/` folder declares `supabase`. It starts at `must` instead of `proposed` because it only guards `DB-001..003` from disappearing without notice (ADR 10).

### Changed

- **Breaking:** `DB-001..007` are selected by the `supabase` ecosystem instead of `postgres` ([ADR 10](docs/adr/0010-supabase-ecosystem.md)); levels, topology and checks are unchanged. A Supabase project adds `supabase` to `ecosystems` in `baseline.json` and its fleet entry (`postgres` may stay) and then gets exactly the rules it had; until then it fails `DB-012`. A plain PostgreSQL project on `hosted-db` no longer gets the Supabase rules, and its waivers for them can be deleted. Migration notes in `docs/databases.md`.
- A rule that applies but cannot be evaluated is reported as `error` instead of `skip`, and blocks like `fail`, by level ([ADR 8](docs/adr/0008-fail-closed.md)). This covers ESLint not resolvable or returning no rules (`TS-012`, `REL-003` are `must`) and repository settings that cannot be read although `repo` is named. `skip` now only means "does not apply here" (no source file, no `repo` named). The text report lists such rules with `⚠` and what is missing (install the dependencies, set `GITHUB_TOKEN`); `--json` reports `"status": "error"`; the fleet matrix shows `⚠️` and counts them as not passing in "Must passing". An active waiver covers an `error` like a `fail`. A project whose CI ran the checker without its dependencies installed now fails until it installs them.
- A rule repeats a detail that several of its checks share only once.
- The `Ecosystem`, `Topology` and `Surface` types are derived from the lists in `src/config.js`, so a new ecosystem is added in one place (the `delphi` ecosystem needed a follow-up fix for the second list).
- The workflows of this repository, including the reusable `conformance.yml`, pin `actions/checkout` and `actions/setup-node` to a commit SHA with the version in a comment (`SEC-004`), as the README asks of callers. Dependabot keeps both current; a test fails on an unpinned `uses:`.
- Faster runs: `eslint-rule` walks the whole project for a sample file only when `src` has none, and the GitHub settings are read once per run instead of once per `repo-setting` check (four API requests each, about 60 per run before).

### Fixed

- `conformance.yml` installs pnpm (`pnpm-lock.yaml`) and Yarn (`yarn.lock`, Yarn 1 and 2+) projects too, through corepack, from the frozen lockfile and without install scripts (`--skip-builds` on Yarn 2, `--mode=skip-build` from Yarn 3); Yarn 2+ installs into `node_modules` so the project's ESLint can be resolved. Before, only `package-lock.json` projects were installed, so the ESLint rules of every other project were never evaluated.
- `eslint-rule` asks the project's ESLint about the first source file it actually lints, skipping ignored files such as generated code (`src/__generated__`) or build output (`.next`). Before, it asked about the first file found, and an ignored one ended the check with a misleading "ESLint not available". A project whose ESLint lints none of its source files gets `error` with that reason, not the advice to install dependencies.
- `SEC-004` no longer fails on a `uses:` example inside a YAML comment, such as the usage note at the top of `conformance.yml`; it only reads `uses:` keys. Its level is unchanged.
- `docs --check` also fails on a page in the generated folder that `baseline docs` no longer produces, such as the page of a removed rule family. It names the files to delete; `baseline docs` does not delete anything itself.
- `docs/csharp.md` no longer claims that `GEN-014` only looks at the repository root; it finds per-project `packages.lock.json` files since 0.2.0.
- The registry rejects the regex flags `g` and `y` in `file-contains`, `file-not-contains` and `repo-contains`. `RegExp#test` keeps `lastIndex` with them, so a check over several files would skip text in the later files. No shipped rule used them.
- `json-value` with several `files`: the first file that sets the key decides, and a file without the key falls through to the next one. Before, the first existing file always decided, so the solution-style `tsconfig.json` of the default Vite layout (`"files": []` plus `references`) failed `TS-001..009` although `tsconfig.app.json` was fully strict. A value that is set but wrong still fails, also when a later file would pass.
- `PY-001` no longer passes on pytest's `--strict-markers` or `xfail_strict`; it requires `strict = true` or pyright's `strict` mode.
- `AI-003` accepts `uv run pytest`, `uv run mypy` and `uv run ruff`.

## [0.2.0] - 2026-11-12

### Added

- Profile axis `surface` (ADR 7): `baseline.json` and fleet entries may declare `"surface": "api"` for a hosted project that serves only an HTTP API; absent means `web`, so existing profiles select the same rules as before. Rules may scope `surfaces`, and the generated docs show it.
- API header rules `HOS-009..012` (proposed, `surface` `api`): deny-all `Content-Security-Policy` (`default-src 'none'; frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` and HSTS, checked with `repo-contains` over C#, TypeScript/JavaScript, Python and Kotlin sources and the Azure Functions `host.json` (OWASP REST Security Cheat Sheet).
- Rule `GEN-021` (proposed): third-party libraries are used only behind a project-owned adapter, so a deprecation, upgrade or replacement touches one module. Principle 5 in `rules/principles.md` (the later principles move up by one) and the guide `docs/third-party-adapters.md`, which also lists how each ecosystem can enforce the boundary. The check is `manual` until the rule has been measured on the fleet.
- `file-named` check (a file with one of the exact names anywhere below `dirs`). `GEN-014` uses it, so per-project lock files such as NuGet `packages.lock.json` count; the rule no longer fails C# solutions that are locked.
- C# rules `CSH-007..018` (proposed), measured on INI-Korrektur: unsafe code off, checked arithmetic, MSBuild warnings as errors, banned APIs (`BannedApiAnalyzers`, time and blocking waits), lock files, NuGet audit, pinned SDK, Microsoft.Testing.Platform, no blanket `NoWarn`, `.editorconfig` C# section, `dotnet format --verify-no-changes` in the gate.
- `templates/csharp/` (`Directory.Build.props`, `Directory.Packages.props`, `BannedSymbols.txt`, `global.json`, `.editorconfig`), tested against the `CSH` rules, and `docs/csharp.md`.
- `templates/csharp/.editorconfig` has a section for test projects (`CS1591` and `CA1515` off for `*.Tests` folders); `docs/csharp.md` documents test projects on xUnit v3 (`RS0030` in the generated entry point against `CSH-011`) and `CA2007` for hosted backends. Measured on the second C# project, itsmesm, which passes every measurable `CSH` rule. All `CSH` rules stay `proposed`.

### Changed

- `HOS-001..004`, `HOS-006` and `HOS-007` are scoped to the `web` surface: they read static-host header files and the client bundle, which an API does not have. An API project drops its waivers for them by declaring `"surface": "api"`, on a checker that knows the field.
- `conformance.yml`: `baseline-ref` no longer defaults to `main`. Empty, the checker runs from the commit of the workflow file (`job.workflow_sha`), so pinning `uses: ...conformance.yml@<commit>` pins the rules too and Dependabot moves both. Callers on `@main` see no change; callers on an older pin must set `baseline-ref` to the same commit until they move to a release with this change. An unknown version (GitHub Enterprise Server) fails instead of falling back to `main`. README steps 6 and 8, `templates/ci-conformance.yml` and the header of `conformance.yml` show the pinned form. A commit SHA as `baseline-ref` already works since the checkout fix in 0.1.1.
- `CSH-005` also requires `ManagePackageVersionsCentrally`; the file alone managed nothing.

### Fixed

- Dependabot PR titles are Conventional Commits (`chore(deps): bump ...`) via `commit-message` in `.github/dependabot.yml`; `templates/dependabot.yml` carries the same setting for other projects.

## [0.1.1] - 2026-10-26

### Fixed

- `release.yml` no longer fails when the GitHub release for the tag already exists.
- `conformance.yml` runs the CLI from a checkout of `baseline-ref` instead of `npx github:...`, which fails on npm 10 with "GitFetcher requires an Arborist constructor to pack a tarball".

## [0.1.0] - 2026-10-25

### Added

- `baseline check`, `baseline fleet` and `baseline docs` commands.
- Rule registry with 115 rules across general, AI workflow, TDD, security,
  reliability, TypeScript/React, local-only apps, hosted apps and Postgres.
- Proposed rule sets for Swift, Kotlin, C# and Python.
- Project profiles: ecosystems times topology (`local-only`, `hosted-no-db`,
  `hosted-db`).
- Waivers with mandatory reason and expiry date.
- Repository rules `REPO-001..009` (squash-only, branch protection, secret scanning, ...) checked through the
  GitHub REST API (`repo-setting` check, `repo` in `baseline.json`, `GITHUB_TOKEN`); skipped without a token.
- Pipeline rules `PIPE-001..006`, a real `SEC-004` check for pinned actions, `release.yml` and
  `templates/scripts/apply-repo-settings.sh`.
- Dependabot ignores TypeScript 7 (breaks `typescript-eslint` peer range) and `@types/node` majors beyond Node 22.
- Step-by-step adoption guide in the README (worked example: teamtodo).
- Header rules `HOS-001..006` also accept `landing/_headers` (Netlify sites whose publish dir is generated from `landing/`).
- Templates for `CLAUDE.md`, slash commands, `baseline.json` and workflows.

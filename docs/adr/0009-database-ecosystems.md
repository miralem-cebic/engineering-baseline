# 9. Database ecosystems

Date: 2026-12-03 · Status: accepted, Supabase part superseded by [ADR 10](0010-supabase-ecosystem.md) · Extends
[ADR 5](0005-profiles.md)

## Context

The only database rules were `DB-001..007`, scoped `postgres` / `hosted-db`. They are Supabase rules in practice: RLS
over `supabase/migrations`, migration numbering under `supabase/`, a generated `database.types.ts`. Projects also use
SQLite embedded in desktop and mobile apps (`local-only`), SQLCipher where that data must be encrypted at rest, and
MongoDB on Atlas. None of them had rules, and a plain PostgreSQL project got only the Supabase ones.

## Decision

- **Names.** A database is an ecosystem, declared next to the language: `"ecosystems": ["csharp", "sqlite"]`.
  `postgres` (any PostgreSQL), `sqlite`, `sqlcipher` and `mongodb` (MongoDB, self-hosted or Atlas).
- **SQLCipher sits on SQLite** like `react` on `typescript`. The SQLite rules list `sqlite` and `sqlcipher`, so
  declaring `sqlcipher` alone selects them too; the SQLCipher rules list only `sqlcipher`. Selection stays "any listed
  ecosystem matches" (ADR 5); the engine knows nothing about the relation.
- **No `atlas` ecosystem.** Atlas is how MongoDB is hosted. The Atlas rules (`MONGO-007`, `MONGO-008`) are scoped
  `mongodb` / `hosted-db` and read Atlas configured as code (Terraform, Admin API JSON, Atlas CLI scripts); without
  such files they skip.
- **Topology only where it matters.** SQLite and SQLCipher rules have no topology, because they serve `local-only` apps
  first. Only the Atlas rules and the restore test (`DB-011`) are `hosted-db`.
- **Ids.** Cross-database rules continue `DB-` (`DB-008` onwards, in `db.json`); then `PG-` (`postgres.json`), `SQLT-`
  (`sqlite.json`), `SQLC-` (`sqlcipher.json`) and `MONGO-` (`mongodb.json`).
- **Generic PostgreSQL and Supabase.** `DB-001..007` keep their levels, scope and checks. The `PG` rules apply to every
  `postgres` project, Supabase included; a Supabase project meets `PG-002` and `PG-003` with role defaults in a
  migration. Splitting a `supabase` ecosystem off `postgres` would change which `must` rules existing projects get, so
  it is a separate decision with a fleet run.
- **Checks.** "Nowhere in the code" rules use `repo-not-contains`, which reports file and line but never the matched
  text (it may be a password) and leaves tests and fixtures out through `exclude`. Rules about single SQL statements
  use `sql-statements`. Both are generic check types; neither knows a database.
- **Levels.** Every new rule is `proposed` (ADR 4). `manual` only where the repository cannot show the answer:
  `DB-011` (restores are tested) and `PG-005` (the role the application logs in with lives in a secret).

## Consequences

- Existing profiles select the same rules as before, plus the `DB-008..011` and `PG` rules for `postgres` projects.
- The checks are static. They know the common forms in TypeScript/JavaScript, Python, C#, Kotlin, Java, Swift and Go;
  a setting that lives in an environment variable, a secret or a console is invisible, and a positive check can pass
  on a comment. A pattern that hits a legitimate line is waived with a reason; see [docs/databases.md](../databases.md).
- A first measurement on the fleet's Supabase project found real gaps for `PG-002..004`, and a scan of another local
  project found string-built SQL and a hard-coded Atlas connection string. The rules catch what they are meant to;
  how noisy they are elsewhere is what the `proposed` phase measures.
- `sqlite`, `sqlcipher` and `mongodb` stay `proposed` until a project in the fleet uses them (CLAUDE.md).

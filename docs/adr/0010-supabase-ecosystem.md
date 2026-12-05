# 10. Supabase is its own ecosystem

Date: 2026-12-04 · Status: accepted · Extends [ADR 5](0005-profiles.md), supersedes the Supabase part of
[ADR 9](0009-database-ecosystems.md)

## Context

`DB-001..007` are scoped `postgres` / `hosted-db`, but they check Supabase: RLS over `supabase/migrations`, migration
numbering under `supabase/`, policy tests in `supabase/tests`, a generated `database.types.ts`. Since ADR 9 added the
generic `PG` rules, a plain PostgreSQL project on `hosted-db` still got them, including the `must` rules `DB-001..003`,
and could only waive them. The fleet has such a project: itsmesm (`typescript + react + postgres + csharp` /
`hosted-db`, EF Core on Npgsql) fails `DB-004` and `DB-007`, which look for Supabase paths.

ADR 9 left the split to a separate decision, because it changes which `must` rules existing projects get. Moving the
rules to a new ecosystem alone fails open: cracms (`typescript + react + postgres` / `hosted-db`) would lose
`DB-001..003` on update, and its run would stay green. ADR 8 removed that kind of silent pass.

## Decision

- **`supabase` is an ecosystem.** `DB-001..007` move to it with their levels, their topology (`hosted-db`) and their
  checks.
- **Supabase sits on PostgreSQL** like `sqlcipher` on `sqlite` (ADR 9). The `PG` rules and `DB-008..011` list `postgres`
  and `supabase`, so declaring `supabase` alone selects them too. A project may keep `postgres` next to it; it then
  also gets `DB-012`, which passes. Selection stays "any listed ecosystem matches" (ADR 5).
- **Fail closed during the migration.** `DB-012` (`must`, scoped `postgres` on every topology) fails a project that has
  a `supabase/` folder and does not declare `supabase`. It uses a new generic check type, `ecosystem-declared`
  (`ecosystem`, `paths`): `skip` when none of the paths exists, `pass` when the profile declares the ecosystem, `fail`
  otherwise. Checks receive the declared ecosystems in their context for it; the engine still knows nothing about
  Supabase.
- **`DB-012` starts at `must`**, an exception to "new rules start `proposed`" (ADR 4). Its only job is to keep `must`
  rules from disappearing; as `proposed` it would report the problem and leave the run green, which is the silent pass
  it exists to prevent. It cannot block a project that loses nothing: it skips without `supabase/` and passes once
  `supabase` is declared.

## Consequences

- Breaking for Supabase projects: one that declares only `postgres` fails `DB-012` until `baseline.json` (or its fleet
  entry) lists `supabase`. After that one-line change it gets exactly the rules it had.
- A plain PostgreSQL project on `hosted-db` no longer gets `DB-001..007`. Waivers it holds for them now draw a warning
  ("does not apply to this profile") and can be deleted.
- Fleet run in the PR: teamtodo, kontor and jira-ado-sync select no database rule before or after; itsmesm loses
  `DB-001..007` and skips `DB-012`; every other row is unchanged. cracms is the only Supabase project and needs the
  one-line change.
- `DB-012` only looks for `supabase/`. A Supabase project that keeps its migrations elsewhere is not detected; the
  file checks of `DB-002..004` read `supabase/` too, so such a project never had them.
- `ecosystem-declared` can guard other ecosystems the same way, for example a `.csproj` in a project that does not
  declare `csharp`. No rule does that yet.

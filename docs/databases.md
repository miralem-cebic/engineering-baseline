# Databases

The baseline knows five databases: PostgreSQL (`postgres`), Supabase (`supabase`), SQLite (`sqlite`), SQLCipher
(`sqlcipher`) and MongoDB, including Atlas (`mongodb`). A project declares the ones it uses next to its language; the
design is [ADR 9](adr/0009-database-ecosystems.md) and, for Supabase, [ADR 10](adr/0010-supabase-ecosystem.md). The
rules are `DB-008..011` for every database, `PG-001..005`, `SQLT-001..005`, `SQLC-001..008` and `MONGO-001..008`
(generated pages: [DB](../rules/generated/db.md), [PG](../rules/generated/pg.md), [SQLT](../rules/generated/sqlt.md),
[SQLC](../rules/generated/sqlc.md), [MONGO](../rules/generated/mongo.md)). All are `proposed` (ADR 4). `DB-001..007`
are the older Supabase rules, selected by `supabase`; `DB-012` (`must`) keeps a Supabase project from losing them.

The rules aim at what goes wrong with databases in practice: injection, leaked credentials, connections without
certificate checks, queries and transactions without limits, weak or leaked encryption keys, schemas that exist only in
one console, and data lost on an upgrade.

## Adopt it

1. `baseline.json`: add the database to `ecosystems`, for example `["typescript", "react", "supabase"]`,
   `["csharp", "postgres"]`, `["csharp", "sqlite"]`, `["csharp", "sqlite", "sqlcipher"]` or
   `["typescript", "mongodb"]`. `supabase` alone also selects the PostgreSQL rules, and `sqlcipher` alone the SQLite
   rules.
2. Copy what fits from `templates/`:

| Template | Shows | Rules |
|---|---|---|
| `postgres/db.ts` | node-postgres pool with certificate checks, parameters | DB-008, DB-009, PG-001 |
| `postgres/roles.sql` | least-privilege role, role timeouts, `SECURITY DEFINER` with `search_path` | PG-002..005 |
| `sqlite/SqliteDatabase.cs` | per-connection pragmas, `user_version` upgrades, parameters | SQLT-001..003, SQLT-005 |
| `sqlite/schema.sql` | `STRICT` tables | SQLT-004, DB-010 |
| `sqlcipher/EncryptedSqliteDatabase.cs` | random key in DPAPI, passed as bytes and wiped, cipher pragmas, Zetetic's provider, the license code outside the code | SQLC-001..005, SQLC-007, SQLC-008 |
| `mongodb/collections.ts` | `$jsonSchema` validator, indexes, `timeoutMS` / `maxTimeMS`, `$eq` filters | MONGO-001..006 |
| `mongodb/atlas.tf` | IP access list and a database user scoped to one database | MONGO-007, MONGO-008 |

3. Run `baseline check`, then fix what fails. There are no waivers ([ADR 11](adr/0011-measured-rules-are-must.md)):
   a pattern that hits a legitimate line is a bug in the rule and is fixed here. Tests and fixtures (`test/`, `tests/`, `__tests__/`, `fixtures/`, `*.test.ts`, `*.Tests/`, `test_*.py`, `*Tests.cs` and so
   on) are not searched by the "nowhere in the code" rules.

`test/database-rules.test.js` requires that a project built from each template passes every database rule and that each
rule fails when its setting is flipped.

## What each rule is made of

| Rule | Check | Looks for |
|---|---|---|
| DB-008 | `repo-not-contains` | SQL (`SELECT ... FROM`, `INSERT INTO`, `UPDATE ... SET`, `DELETE FROM`, `WITH ... AS (`, all caps or all lower case) in an untagged template literal with `${`, a string followed by `+`, `%` or `.format(`, `Sprintf` / `String.format`, a Python f-string, a C# interpolated string outside EF Core `FromSql` / `ExecuteSql` / `SqlQuery`, a Kotlin `$` template, a Swift `\(` outside GRDB literals |
| DB-009 | `repo-not-contains` | `postgres://user:secret@`, `mongodb+srv://user:secret@`, `;Password=...`, `?password=...`; not placeholders (`${...}`, `<...>`, `{...}`, `%s`) or `localhost` |
| DB-010 | `repo-contains` | `CREATE TABLE`, `CreateTable(`, `create_table(`, `CreateModel(`, `<createTable`, GRDB `create(table:` |
| DB-011, PG-005 | `manual` | restore tests; the role the application logs in with |
| DB-012 | `ecosystem-declared` | a `supabase/` folder in a `postgres` project means `supabase` must be declared too |
| PG-001 | `repo-not-contains` | `sslmode` `disable` / `allow` / `prefer` / `require` / `verify-ca` (also `PGSSLMODE`, Npgsql `SSL Mode`), `rejectUnauthorized: false`, `Trust Server Certificate=true`, postgres.js `ssl: 'require'`; not for `localhost` |
| PG-002, PG-003 | `repo-contains` | `statement_timeout`; `idle_in_transaction_session_timeout` or `transaction_timeout`, in code, config or `.sql` |
| PG-004 | `sql-statements` | every `.sql` statement with `SECURITY DEFINER` also has `SET search_path` |
| SQLT-001 | `repo-contains` | `foreign_keys = ON`, `Foreign Keys=True`, `foreignKeysEnabled = true`, `setForeignKeyConstraintsEnabled(true)` in code (not `.sql`: the pragma is per connection) |
| SQLT-002, SQLT-003 | `repo-contains` | `journal_mode = WAL`, Room `WRITE_AHEAD_LOGGING`, GRDB `DatabasePool`; `busy_timeout`, `busyMode`, `Default Timeout` |
| SQLT-004 | `sql-statements` | every `CREATE TABLE` in `.sql` ends with `STRICT` (not `CREATE TABLE ... AS SELECT`) |
| SQLT-005 | `repo-contains`, `repo-not-contains` | `user_version`, `DatabaseMigrator`, `addMigrations`, `AutoMigration`, EF Core `Migrate`; no Room `fallbackToDestructiveMigration` |
| SQLC-001 | `repo-not-contains` | `PRAGMA key = '...'` with a literal, `usePassphrase("...")`, `sqlite3_key(..., "...")`, `SupportOpenHelperFactory("...")` |
| SQLC-002 | `repo-contains` | Keychain / `SecItem*`, `AndroidKeyStore`, `ProtectedData`, `PasswordVault`, `safeStorage`, `keyring`, secure-storage packages |
| SQLC-003, SQLC-005 | `repo-contains` | `cipher_memory_security = ON`; `temp_store = MEMORY` |
| SQLC-004 | `repo-not-contains` | `kdf_iter` below 256000, `cipher_compatibility` 1-3, `cipher_use_hmac = OFF`, SHA1 HMAC or KDF |
| SQLC-006 | `repo-not-contains` | a `PackageReference` to `Microsoft.Data.Sqlite`, `Microsoft.EntityFrameworkCore.Sqlite`, `System.Data.SQLite`, `SQLitePCLRaw.bundle_e_sqlite3` / `bundle_green`, the `e_sqlite3` lib, provider or config, `SourceGear.sqlite3` or `sqlite-net-pcl`, unless it has `ExcludeAssets="All"`; `libsqlite3` in Xcode projects; `better-sqlite3` / `sqlite3` in `package.json` |
| SQLC-007 | `repo-contains` with `when`, `repo-not-contains` | once a .NET project file references a SQLite package, a Zetetic native package (`sqlcipher-windows`, `-android`, `-ios`, or a `-fips` variant); no `PackageReference` to `SQLitePCLRaw.bundle_e_sqlcipher` (or its lib and provider), `bundle_e_sqlite3mc`, `SQLite3MC.*` or `sqlite-net-sqlcipher`, unless excluded |
| SQLC-008 | `repo-not-contains` | `cipher_license = '...'` with a literal code (also Zetetic's `String.Format` form), `CIPHER_LICENSE: <code>` in workflows, launch settings, Dockerfiles and other config; not `${{ secrets.* }}` or an interpolated value |
| MONGO-001 | `repo-contains`, `repo-not-contains` | `$jsonSchema`; no `validationLevel: 'off'` or `validationAction: 'warn'` |
| MONGO-002 | `repo-not-contains` | `find(req.body)`, `find({ ...req.query })`, `find_one(request.json)` and the other query methods |
| MONGO-003 | `repo-not-contains` | `$where`, `$function`, `$accumulator`, `mapReduce`; `javascriptEnabled: true` / `javascript_enabled = true` |
| MONGO-004, MONGO-005 | `repo-contains` | `maxTimeMS`, `timeoutMS`, C# `MaxTime`; `createIndex`, `Indexes.CreateOne`, Mongoose `schema.index`, `syncIndexes` |
| MONGO-006 | `repo-not-contains` | `tlsAllowInvalidCertificates`, `tlsAllowInvalidHostnames`, `tlsInsecure`, `sslValidate: false`, `tls=false` (not for `localhost`) |
| MONGO-007, MONGO-008 | `repo-not-contains` | `0.0.0.0/0` in `mongodbatlas_project_ip_access_list`, Admin API JSON or `atlas accessLists create`; `atlasAdmin` or an `...AnyDatabase` role for a database user |

## Supabase

A Supabase project declares `supabase` and gets `DB-001..007`, `DB-008..011` and the `PG` rules
([ADR 10](adr/0010-supabase-ecosystem.md)). It may keep `postgres` next to it; the selection is the same, plus
`DB-012`.

**Migrating from 0.2.0.** Until 0.2.0 a Supabase project declared `postgres` on `hosted-db`, and the Supabase rules came
with it. Add `supabase` to `ecosystems`, for example `["typescript", "react", "postgres", "supabase"]`, in
`baseline.json` and in the fleet file. Without it the project fails `DB-012` (`must`): its `supabase/` folder shows that
it uses Supabase, and without the declaration it would lose `DB-001..007` without notice. A plain PostgreSQL project
needs no change; it simply no longer gets the Supabase rules.

Notes for the `PG` rules:

- `PG-001`: supabase-js talks HTTPS and verifies certificates; the rule looks at direct connections (Edge Functions,
  scripts, ORMs) and passes when none turns verification off.
- `PG-002`, `PG-003`: Supabase sets role defaults for `anon` and `authenticated`; write the values you rely on into a
  migration (`alter role authenticated set statement_timeout = '8s'`, and the same for
  `idle_in_transaction_session_timeout`), so they are reviewed and survive a project move.
- `PG-004` is the Supabase database linter's `function_search_path_mutable`.

## SQLCipher in .NET

.NET projects use Zetetic's commercial SQLCipher packages, and only those (`SQLC-007`, issue #30). They ship the
current SQLCipher with its fixes and come with support. The free `SQLitePCLRaw.bundle_e_sqlcipher` is deprecated since
SQLitePCLRaw 3.0, and SQLite3 Multiple Ciphers is a different implementation; neither is an option.

Zetetic delivers the packages as `.nupkg` files for a local NuGet source. Reference them like this, with versions in
`Directory.Packages.props` under central package management (`CSH-005`):

```xml
<!-- The application project, not a shared class library -->
<PackageReference Include="sqlcipher-windows" />                 <!-- or sqlcipher-android, sqlcipher-ios, a -fips variant -->
<PackageReference Include="SQLitePCLRaw.provider.sqlcipher" />   <!-- SQLitePCLRaw.provider.internal on iOS -->
<PackageReference Include="Microsoft.Data.Sqlite.Core" />        <!-- or Microsoft.EntityFrameworkCore.Sqlite.Core -->
```

sqlite-net uses `sqlcipher-sqlite-net-base` and System.Data.SQLite uses `sqlcipher-System.Data.SQLite`, both from
Zetetic. Call `SQLitePCL.raw.SetProvider(new SQLitePCL.SQLite3Provider_sqlcipher())` once at start-up.

- `SQLC-006` forbids the plain SQLite packages that `Microsoft.Data.Sqlite`, `Microsoft.EntityFrameworkCore.Sqlite`,
  `System.Data.SQLite` or `sqlite-net-pcl` bring. When a dependency pulls one in transitively, exclude it the way
  Zetetic documents it, `<PackageReference Include="SQLitePCLRaw.bundle_e_sqlite3" ExcludeAssets="All" />` or the same
  with an `<ExcludeAssets>All</ExcludeAssets>` element; the rules do not count an excluded reference or a
  `PackageVersion` entry.
- `SQLC-008`: the license code is not in the repository. SQLCipher 4.10 and later read it from `CIPHER_LICENSE`,
  `CIPHER_LICENSE_FILE` or a `cipher_license` file next to the library or the executable. Let the release pipeline
  write that file from a secret, and keep `cipher_license` in `.gitignore`. Older builds run
  `PRAGMA cipher_license = '...'` once per process with a value read from configuration.
- The template keys the connection with `raw.sqlite3_key` and a byte array, so the key never becomes an immutable
  string, and wipes it with `CryptographicOperations.ZeroMemory`.

## Not measurable with the current checks

- Settings outside the repository: `sslmode` or `timeoutMS` inside a connection string that lives in a secret, Atlas
  settings made in the UI, role grants made in a console. A rule then fails although the deployment is right. Move the
  setting into the repository (a migration, the pool options, Terraform); where that is impossible, report it here, so
  the rule can account for it.
- Schemas written in code: `SQLT-004` reads `.sql` files only; `DB-010` proves the schema is in the repository, not
  that every change is a new migration (`DB-002` checks numbering for Supabase).
- Whether a SECURITY DEFINER function qualifies every name, whether a `$jsonSchema` is strict enough, whether indexes
  match the queries (`explain`), or whether a filter built from a single request field is cast: review.
- MongoDB Client-Side Field Level Encryption or Queryable Encryption for personal data, backups and their encryption
  keys, and point-in-time recovery windows: decided per project, `DB-011` covers that restores work.
- Stale copies of the project inside it, such as `.claude/worktrees/`, are searched like source and can repeat a
  finding.

## Sources

[OWASP SQL Injection Prevention](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html) ·
[OWASP Secrets Management](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html) ·
[OWASP Database Security](https://cheatsheetseries.owasp.org/cheatsheets/Database_Security_Cheat_Sheet.html) ·
[PostgreSQL: SSL support](https://www.postgresql.org/docs/current/libpq-ssl.html) ·
[PostgreSQL: client connection defaults](https://www.postgresql.org/docs/current/runtime-config-client.html) ·
[PostgreSQL: SECURITY DEFINER](https://www.postgresql.org/docs/current/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY) ·
[Supabase database linter](https://supabase.com/docs/guides/database/database-linter) ·
[SQLite: foreign keys](https://www.sqlite.org/foreignkeys.html) ·
[SQLite: WAL](https://www.sqlite.org/wal.html) ·
[SQLite: pragmas](https://www.sqlite.org/pragma.html) ·
[SQLite: STRICT tables](https://www.sqlite.org/stricttables.html) ·
[Room: migrations](https://developer.android.com/training/data-storage/room/migrating-db-versions) ·
[SQLCipher API](https://www.zetetic.net/sqlcipher/sqlcipher-api/) ·
[SQLCipher for .NET](https://www.zetetic.net/sqlcipher/sqlcipher-for-dotnet/) ·
[SQLCipher license codes](https://www.zetetic.net/sqlcipher/sqlcipher-license-codes/) ·
[SQLitePCLRaw: encryption options](https://github.com/ericsink/SQLitePCL.raw/wiki/SQLite-encryption-options-for-use-with-SQLitePCLRaw) ·
[SQLCipher design](https://www.zetetic.net/sqlcipher/design/) ·
[Microsoft.Data.Sqlite: encryption](https://learn.microsoft.com/dotnet/standard/data/sqlite/encryption) ·
[MongoDB: schema validation](https://www.mongodb.com/docs/manual/core/schema-validation/) ·
[MongoDB: server-side JavaScript](https://www.mongodb.com/docs/manual/core/server-side-javascript/) ·
[MongoDB: security checklist](https://www.mongodb.com/docs/manual/administration/security-checklist/) ·
[OWASP WSTG: NoSQL injection](https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/07-Input_Validation_Testing/05.6-Testing_for_NoSQL_Injection) ·
[Atlas: IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/) ·
[Atlas: database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/)

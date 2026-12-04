import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createMemoryFs, createNodeFs } from '../src/fs.js';
import { loadRegistry, selectRules } from '../src/registry.js';
import { exitCode, runRules } from '../src/runner.js';

const loaded = await loadRegistry(createNodeFs(process.cwd()), 'rules/registry');
if (!loaded.ok) throw new Error(`shipped registry is invalid: ${loaded.error}`);
const registry = loaded.value;

/** The rules ADR 0009 adds; DB-001..007 are the older Supabase rules and DB-012 guards them (ADR 0010). */
const isDatabaseRule = (/** @type {string} */ id) => /^(?:DB-0(?:0[89]|1[01])|PG-|SQLT-|SQLC-|MONGO-)/.test(id);

/** @typedef {{ ecosystems: import('../src/types.js').Ecosystem[]; topology: import('../src/types.js').Topology }} Profile */

/**
 * @param {string} name folder below templates/
 * @param {Record<string, string>} targets template file name to the path a project gives it
 */
function template(name, targets) {
  const dir = new URL(`../templates/${name}/`, import.meta.url);
  assert.deepEqual(readdirSync(dir).toSorted(), Object.keys(targets).toSorted(), `templates/${name} changed; update the fixture`);
  /** @type {Record<string, string>} */
  const files = {};
  for (const [file, target] of Object.entries(targets)) files[target] = readFileSync(new URL(file, dir), 'utf8');
  return files;
}

/** @type {Record<string, { profile: Profile; files: () => Record<string, string> }>} */
const projects = {
  postgres: {
    profile: { ecosystems: ['postgres'], topology: 'hosted-db' },
    files: () => ({
      ...template('postgres', { 'db.ts': 'src/db.ts', 'roles.sql': 'db/migrations/0002_roles.sql' }),
      'db/migrations/0001_notes.sql': 'create table public.notes (id uuid primary key, owner uuid not null, title text not null);\n',
    }),
  },
  sqlite: {
    profile: { ecosystems: ['sqlite'], topology: 'local-only' },
    files: () => template('sqlite', { 'SqliteDatabase.cs': 'src/App/Storage/SqliteDatabase.cs', 'schema.sql': 'src/App/Storage/schema.sql' }),
  },
  sqlcipher: {
    profile: { ecosystems: ['sqlite', 'sqlcipher'], topology: 'local-only' },
    files: () => ({
      ...template('sqlite', { 'SqliteDatabase.cs': 'src/App/Storage/SqliteDatabase.cs', 'schema.sql': 'src/App/Storage/schema.sql' }),
      ...template('sqlcipher', { 'EncryptedSqliteDatabase.cs': 'src/App/Storage/EncryptedSqliteDatabase.cs' }),
      'src/App/App.csproj': [
        '<Project Sdk="Microsoft.NET.Sdk">',
        '  <ItemGroup>',
        '    <PackageReference Include="Microsoft.Data.Sqlite.Core" />',
        '    <PackageReference Include="SQLitePCLRaw.provider.sqlcipher" />',
        '    <PackageReference Include="sqlcipher-windows" />',
        '    <PackageReference Include="System.Security.Cryptography.ProtectedData" />',
        '  </ItemGroup>',
        '</Project>',
        '',
      ].join('\n'),
    }),
  },
  mongodb: {
    profile: { ecosystems: ['mongodb'], topology: 'hosted-db' },
    files: () => template('mongodb', { 'collections.ts': 'src/db/collections.ts', 'atlas.tf': 'infra/atlas.tf' }),
  },
};

/**
 * @param {Profile} profile
 * @param {Record<string, string>} files
 * @returns {Promise<Map<string, string>>} rule id to status, for the database rules of the profile
 */
async function measure(profile, files) {
  const rules = selectRules(registry, profile).filter((rule) => isDatabaseRule(rule.id));
  const ctx = {
    fs: createMemoryFs(files),
    eslint: { printConfig: () => Promise.resolve({ ok: /** @type {const} */ (false), error: 'n/a' }) },
    ecosystems: profile.ecosystems,
    now: new Date('2026-12-03'),
  };
  return new Map((await runRules(rules, [], ctx)).map((result) => [result.rule.id, result.status]));
}

/** @param {Profile} profile */
const selected = (profile) => selectRules(registry, profile).map((rule) => rule.id);

describe('database rules (ADR 0009)', () => {
  const rules = registry.filter((rule) => isDatabaseRule(rule.id));

  it('start as proposed and say how to fix them (ADR 0004)', () => {
    assert.ok(rules.length >= 25);
    for (const rule of rules) {
      assert.equal(rule.level, 'proposed', rule.id);
      assert.ok((rule.hint ?? '').length > 0, `${rule.id} has no hint`);
    }
  });

  it('keep manual checks to the two that cannot be read from a repository', () => {
    const manual = rules.filter((rule) => rule.checks.every((check) => check.type === 'manual')).map((rule) => rule.id);
    assert.deepEqual(manual, ['DB-011', 'PG-005']);
  });


  it('give a SQLCipher project the SQLite rules even when it declares only sqlcipher', () => {
    const ids = selected({ ecosystems: ['sqlcipher'], topology: 'local-only' });
    assert.ok(ids.includes('SQLT-001') && ids.includes('SQLC-001') && ids.includes('DB-008'));
    assert.ok(!selected({ ecosystems: ['sqlite'], topology: 'local-only' }).some((id) => id.startsWith('SQLC-')));
  });

  it('keep the Supabase rules and the Atlas rules on hosted-db only', () => {
    assert.ok(!selected({ ecosystems: ['sqlite'], topology: 'hosted-db' }).some((id) => /^DB-00[1-7]$/.test(id)));
    const local = selected({ ecosystems: ['mongodb'], topology: 'local-only' });
    assert.ok(local.includes('MONGO-001') && !local.includes('MONGO-007') && !local.includes('MONGO-008'));
  });

  for (const [name, project] of Object.entries(projects)) {
    it(`are all pass or manual for the ${name} project built from templates/`, async () => {
      const status = await measure(project.profile, project.files());
      assert.ok(status.size > 0);
      const bad = [...status].filter(([, value]) => value !== 'pass' && value !== 'manual');
      assert.deepEqual(bad, []);
    });
  }

  /** @type {readonly (readonly [string, string, string, string | RegExp, string])[]} project, rule, file, from, to */
  const violations = [
    ['postgres', 'DB-008', 'src/db.ts', "'SELECT id, title FROM public.notes WHERE owner = $1 LIMIT 100', [owner]", '`SELECT id, title FROM public.notes WHERE owner = ${owner}`'],
    ['postgres', 'DB-009', 'src/db.ts', "process.env['DATABASE_URL']", "'postgresql://app:Tr0ub4dor@db.example.com:5432/app'"],
    ['postgres', 'DB-010', 'db/migrations/0001_notes.sql', 'create table', 'select 1; --'],
    ['postgres', 'PG-001', 'src/db.ts', 'rejectUnauthorized: true', 'rejectUnauthorized: false'],
    ['postgres', 'PG-002', 'db/migrations/0002_roles.sql', "set statement_timeout = '5s'", "set lock_timeout = '5s'"],
    ['postgres', 'PG-003', 'db/migrations/0002_roles.sql', 'idle_in_transaction_session_timeout', 'lock_timeout'],
    ['postgres', 'PG-004', 'db/migrations/0002_roles.sql', "set search_path = ''", ''],
    ['sqlite', 'DB-008', 'src/App/Storage/SqliteDatabase.cs', '"SELECT count(*) FROM notes WHERE owner = $owner;"', '"SELECT count(*) FROM notes WHERE owner = \'" + owner + "\';"'],
    ['sqlite', 'SQLT-001', 'src/App/Storage/SqliteDatabase.cs', 'PRAGMA foreign_keys = ON;', 'PRAGMA recursive_triggers = ON;'],
    ['sqlite', 'SQLT-002', 'src/App/Storage/SqliteDatabase.cs', 'PRAGMA journal_mode = WAL;', 'PRAGMA journal_mode = DELETE;'],
    ['sqlite', 'SQLT-003', 'src/App/Storage/SqliteDatabase.cs', 'PRAGMA busy_timeout = 5000;', 'PRAGMA cache_size = -2000;'],
    ['sqlite', 'SQLT-004', 'src/App/Storage/schema.sql', ') STRICT;', ');'],
    ['sqlite', 'SQLT-005', 'src/App/Storage/SqliteDatabase.cs', 'user_version', 'application_id'],
    ['sqlcipher', 'DB-009', 'src/App/Storage/EncryptedSqliteDatabase.cs', 'DataSource = path,', 'DataSource = "app.db;Password=hunter2",'],
    ['sqlcipher', 'SQLC-001', 'src/App/Storage/EncryptedSqliteDatabase.cs', 'raw.sqlite3_key(handle, key);', 'raw.sqlite3_key(handle, key);\n        Execute(connection, "PRAGMA key = \'correct horse battery\';");'],
    ['sqlcipher', 'SQLC-002', 'src/App/Storage/EncryptedSqliteDatabase.cs', 'ProtectedData.', 'Obfuscator.'],
    ['sqlcipher', 'SQLC-003', 'src/App/Storage/EncryptedSqliteDatabase.cs', 'PRAGMA cipher_memory_security = ON;', 'PRAGMA cipher_memory_security = OFF;'],
    ['sqlcipher', 'SQLC-004', 'src/App/Storage/EncryptedSqliteDatabase.cs', 'PRAGMA temp_store = MEMORY;', 'PRAGMA temp_store = MEMORY;\n        PRAGMA kdf_iter = 64000;'],
    ['sqlcipher', 'SQLC-005', 'src/App/Storage/EncryptedSqliteDatabase.cs', 'PRAGMA temp_store = MEMORY;', 'PRAGMA temp_store = FILE;'],
    ['sqlcipher', 'SQLC-006', 'src/App/App.csproj', 'Microsoft.Data.Sqlite.Core', 'Microsoft.Data.Sqlite'],
    ['sqlcipher', 'SQLC-007', 'src/App/App.csproj', 'sqlcipher-windows', 'SQLitePCLRaw.bundle_e_sqlcipher'],
    ['sqlcipher', 'SQLC-008', 'src/App/Storage/EncryptedSqliteDatabase.cs', 'raw.sqlite3_key(handle, key);', 'SqliteDatabase.Execute(connection, "PRAGMA cipher_license = \'OmNpZDoxMjM0NTpsaWNlbnNlLWNvZGU=\';");\n            raw.sqlite3_key(handle, key);'],
    ['mongodb', 'DB-009', 'src/db/collections.ts', "process.env['MONGODB_URI']", "'mongodb+srv://app:s3cr3tPass@cluster0.example.mongodb.net'"],
    ['mongodb', 'MONGO-001', 'src/db/collections.ts', "validationAction: 'error'", "validationAction: 'warn'"],
    ['mongodb', 'MONGO-002', 'src/db/collections.ts', '.find({ owner: { $eq: owner } }', '.find(req.query'],
    ['mongodb', 'MONGO-003', 'src/db/collections.ts', '.find({ owner: { $eq: owner } }', '.find({ $where: "this.owner == owner" }'],
    ['mongodb', 'MONGO-004', 'src/db/collections.ts', /timeoutMS|maxTimeMS/g, 'batchSize'],
    ['mongodb', 'MONGO-005', 'src/db/collections.ts', '.createIndex(', '.listIndexes('],
    ['mongodb', 'MONGO-006', 'src/db/collections.ts', 'retryWrites: true,', 'retryWrites: true,\n  tlsAllowInvalidCertificates: true,'],
    ['mongodb', 'MONGO-007', 'infra/atlas.tf', 'cidr_block = var.app_egress_cidr', 'cidr_block = "0.0.0.0/0"'],
    ['mongodb', 'MONGO-008', 'infra/atlas.tf', 'role_name     = "readWrite"', 'role_name     = "atlasAdmin"'],
  ];

  for (const [name, id, file, from, to] of violations) {
    it(`${id} fails when ${file} changes "${String(from).slice(0, 40)}"`, async () => {
      const project = projects[name];
      if (project === undefined) assert.fail(`no project ${name}`);
      const files = project.files();
      const text = files[file];
      const found = typeof from === 'string' ? text?.includes(from) : text !== undefined && from.test(text);
      if (text === undefined || found !== true) assert.fail(`fixture ${file} does not contain ${String(from)}`);
      // A string replaces every occurrence, a /g expression every match.
      files[file] = typeof from === 'string' ? text.replaceAll(from, to) : text.replace(from, to);
      assert.equal((await measure(project.profile, files)).get(id), 'fail');
    });
  }
});

describe('supabase as its own ecosystem (ADR 0010)', () => {
  const SUPABASE = ['DB-001', 'DB-002', 'DB-003', 'DB-004', 'DB-005', 'DB-006', 'DB-007'];
  /** @param {readonly string[]} ids */
  const sorted = (ids) => ids.toSorted();

  it('moves DB-001..007 to supabase at their levels, still on hosted-db', () => {
    const old = registry.filter((rule) => SUPABASE.includes(rule.id));
    assert.deepEqual(old.map((rule) => rule.level), ['must', 'must', 'must', 'should', 'should', 'should', 'should']);
    for (const rule of old) {
      assert.deepEqual(rule.ecosystems, ['supabase'], rule.id);
      assert.deepEqual(rule.topologies, ['hosted-db'], rule.id);
    }
  });

  it('no longer gives a plain PostgreSQL project the Supabase rules', () => {
    const ids = selected({ ecosystems: ['typescript', 'postgres'], topology: 'hosted-db' });
    assert.deepEqual(ids.filter((id) => SUPABASE.includes(id)), []);
    assert.ok(ids.includes('PG-001') && ids.includes('DB-008') && ids.includes('DB-012'));
  });

  it('gives a Supabase project exactly the rules a postgres project got before, plus the Supabase rules', () => {
    // Before: cracms declared typescript + react + postgres on hosted-db and got DB-001..011 and PG-001..005.
    const plain = selected({ ecosystems: ['typescript', 'react', 'postgres'], topology: 'hosted-db' });
    const before = sorted([...plain.filter((id) => id !== 'DB-012'), ...SUPABASE]);
    assert.deepEqual(sorted(selected({ ecosystems: ['typescript', 'react', 'supabase'], topology: 'hosted-db' })), before);
    const both = selected({ ecosystems: ['typescript', 'react', 'postgres', 'supabase'], topology: 'hosted-db' });
    assert.deepEqual(sorted(both), sorted([...before, 'DB-012']));
  });

  /**
   * @param {Profile} profile
   * @param {Record<string, string>} files
   */
  async function db012(profile, files) {
    const rules = selectRules(registry, profile).filter((rule) => rule.id === 'DB-012');
    const ctx = {
      fs: createMemoryFs(files),
      eslint: { printConfig: () => Promise.resolve({ ok: /** @type {const} */ (false), error: 'n/a' }) },
      ecosystems: profile.ecosystems,
      now: new Date('2026-12-04'),
    };
    return runRules(rules, [], ctx);
  }
  const migration = { 'supabase/migrations/20261201000000_notes.sql': 'create table notes (id uuid primary key);\n' };

  it('fails a Supabase project that still declares only postgres, and fails its run (DB-012 is must)', async () => {
    const results = await db012({ ecosystems: ['typescript', 'react', 'postgres'], topology: 'hosted-db' }, migration);
    assert.deepEqual(results.map((result) => [result.rule.id, result.rule.level, result.status]), [['DB-012', 'must', 'fail']]);
    assert.match(results[0]?.details.join(' ') ?? '', /supabase/);
    assert.equal(exitCode(results, false), 1);
  });

  it('passes once the project declares supabase, and skips a PostgreSQL project without a supabase folder', async () => {
    const migrated = await db012({ ecosystems: ['typescript', 'react', 'postgres', 'supabase'], topology: 'hosted-db' }, migration);
    assert.deepEqual(migrated.map((result) => result.status), ['pass']);
    const plain = await db012({ ecosystems: ['typescript', 'postgres'], topology: 'hosted-db' }, { 'db/migrations/0001_notes.sql': '' });
    assert.deepEqual(plain.map((result) => result.status), ['skip']);
  });

  it('applies on every topology, so a Supabase project on another topology cannot slip past it', () => {
    for (const topology of /** @type {const} */ (['local-only', 'hosted-no-db', 'hosted-db'])) {
      assert.ok(selected({ ecosystems: ['postgres'], topology }).includes('DB-012'), topology);
    }
  });
});

describe('SQLCipher in .NET: Zetetic packages only (issue #30)', () => {
  const profile = /** @type {Profile} */ ({ ecosystems: ['csharp', 'sqlcipher'], topology: 'local-only' });
  /** @param {readonly string[]} references */
  const csproj = (references) =>
    ['<Project Sdk="Microsoft.NET.Sdk">', '  <ItemGroup>', ...references.map((line) => `    ${line}`), '  </ItemGroup>', '</Project>', ''].join('\n');
  const zetetic = ['<PackageReference Include="Microsoft.Data.Sqlite.Core" />', '<PackageReference Include="SQLitePCLRaw.provider.sqlcipher" />', '<PackageReference Include="sqlcipher-windows" />'];
  /** @param {Record<string, string>} files */
  const status = async (files) => measure(profile, { 'src/App/Program.cs': 'return 0;\n', ...files });

  it('passes a project on the Zetetic native package, also a FIPS one or with central package management', async () => {
    assert.equal((await status({ 'src/App/App.csproj': csproj(zetetic) })).get('SQLC-007'), 'pass');
    const fips = zetetic.map((line) => line.replace('sqlcipher-windows', 'sqlcipher-windows-fips'));
    assert.equal((await status({ 'src/App/App.csproj': csproj(fips) })).get('SQLC-007'), 'pass');
    const central = {
      'Directory.Packages.props': '<Project>\n  <ItemGroup>\n    <PackageVersion Include="sqlcipher-android" Version="4.12.0" />\n  </ItemGroup>\n</Project>\n',
      'src/App/App.csproj': csproj(['<PackageReference Include="Microsoft.EntityFrameworkCore.Sqlite.Core" />', '<PackageReference Include="sqlcipher-android" />']),
    };
    assert.equal((await status(central)).get('SQLC-007'), 'pass');
  });

  for (const free of ['SQLitePCLRaw.bundle_e_sqlcipher', 'SQLitePCLRaw.lib.e_sqlcipher', 'SQLitePCLRaw.bundle_e_sqlite3mc', 'SQLite3MC.PCLRaw.bundle', 'sqlite-net-sqlcipher']) {
    it(`fails a project that references ${free}, even next to the Zetetic package`, async () => {
      const files = { 'src/App/App.csproj': csproj([...zetetic, `<PackageReference Include="${free}" Version="2.1.11" />`]) };
      assert.equal((await status(files)).get('SQLC-007'), 'fail');
    });
  }

  it('fails a .NET project that uses SQLite without a Zetetic native package', async () => {
    const files = { 'src/App/App.csproj': csproj(['<PackageReference Include="Microsoft.Data.Sqlite.Core" />', '<PackageReference Include="SQLitePCLRaw.provider.sqlcipher" />']) };
    assert.equal((await status(files)).get('SQLC-007'), 'fail');
  });

  it('skips SQLC-007 in a SQLCipher project without .NET project files', async () => {
    const swift = { 'Package.swift': '.package(url: "https://github.com/sqlcipher/SQLCipher.swift", from: "4.12.0")\n', 'Sources/App/Db.swift': 'let db = try Connection(path)\n' };
    assert.equal((await measure(profile, swift)).get('SQLC-007'), 'skip');
  });

  it('lets a project exclude a transitive plain or free bundle the way Zetetic documents it', async () => {
    const excluded = [
      '<PackageReference Include="SQLitePCLRaw.bundle_e_sqlite3">',
      '  <Version>*</Version>',
      '  <ExcludeAssets>All</ExcludeAssets>',
      '</PackageReference>',
      '<PackageReference Include="SQLitePCLRaw.bundle_e_sqlcipher" ExcludeAssets="All" />',
    ];
    const result = await status({ 'src/App/App.csproj': csproj([...zetetic, ...excluded]) });
    assert.equal(result.get('SQLC-006'), 'pass');
    assert.equal(result.get('SQLC-007'), 'pass');
  });

  it('does not let ExcludeAssets on one reference excuse the next one', async () => {
    const lines = ['<PackageReference Include="SQLitePCLRaw.bundle_e_sqlcipher" />', '<PackageReference Include="SQLitePCLRaw.bundle_green" ExcludeAssets="All" />'];
    const result = await status({ 'src/App/App.csproj': csproj([...zetetic, ...lines]) });
    assert.equal(result.get('SQLC-007'), 'fail');
    assert.equal(result.get('SQLC-006'), 'pass');
  });

  it('keeps SQLC-006 for the plain SQLite packages Zetetic lists as conflicts, in any letter case', async () => {
    for (const plain of ['SourceGear.sqlite3', 'SQLitePCLRaw.provider.e_sqlite3', 'SQLitePCLRaw.config.e_sqlite3', 'System.Data.SQLite.Core', 'microsoft.data.sqlite']) {
      const files = { 'src/App/App.csproj': csproj([...zetetic, `<PackageReference Include="${plain}" />`]) };
      assert.equal((await status(files)).get('SQLC-006'), 'fail', plain);
    }
  });

  it('does not count a central version entry as a reference, since excluding a package needs one', async () => {
    const props = '<Project>\n  <ItemGroup>\n    <PackageVersion Include="SQLitePCLRaw.bundle_e_sqlite3" Version="2.1.11" />\n  </ItemGroup>\n</Project>\n';
    const result = await status({ 'Directory.Packages.props': props, 'src/App/App.csproj': csproj(zetetic) });
    assert.equal(result.get('SQLC-006'), 'pass');
  });

  /** @type {readonly (readonly [string, string, string])[]} file, text, expected */
  const licenses = [
    ['src/App/Storage/License.cs', 'Execute(connection, "PRAGMA cipher_license = \'OmNpZDoxMjM0NTpsaWNlbnNlLWNvZGU=\';");', 'fail'],
    ['src/App/Storage/License.cs', 'conn.ExecuteScalar<int>(String.Format("PRAGMA cipher_license = \'{0}\';", "OmNpZDoxMjM0NTpsaWNlbnNlLWNvZGU="));', 'fail'],
    ['.github/workflows/release.yml', 'env:\n  CIPHER_LICENSE: OmNpZDoxMjM0NTpsaWNlbnNlLWNvZGU=\n', 'fail'],
    ['src/App/Properties/launchSettings.json', '{ "profiles": { "App": { "environmentVariables": { "CIPHER_LICENSE": "OmNpZDoxMjM0NTpsaWNlbnNlLWNvZGU=" } } } }', 'fail'],
    ['src/App/Storage/License.cs', 'memCmd.CommandText = $"PRAGMA cipher_license = \'{license}\';";', 'pass'],
    ['src/App/Storage/License.cs', 'conn.ExecuteScalar<int>(String.Format("PRAGMA cipher_license = \'{0}\';", "YOUR LICENSE CODE HERE"));', 'pass'],
    ['.github/workflows/release.yml', 'env:\n  CIPHER_LICENSE: ${{ secrets.CIPHER_LICENSE }}\n  CIPHER_LICENSE_FILE: ./cipher_license\n', 'pass'],
    ['Dockerfile', 'FROM mcr.microsoft.com/dotnet/runtime:10.0\nENV CIPHER_LICENSE=OmNpZDoxMjM0NTpsaWNlbnNlLWNvZGU=\n', 'fail'],
    ['src/App/Storage/License.cs', 'private static readonly string CIPHER_LICENSE = GetLicenseFromKeyVault();', 'pass'],
  ];
  for (const [file, text, expected] of licenses) {
    it(`SQLC-008 is ${expected} for ${file}: ${text.slice(0, 50)}`, async () => {
      assert.equal((await status({ 'src/App/App.csproj': csproj(zetetic), [file]: text })).get('SQLC-008'), expected);
    });
  }

  it('SQLC-008 names the file and line but never prints the license code', async () => {
    const rule = registry.find((r) => r.id === 'SQLC-008');
    assert.ok(rule);
    const ctx = {
      fs: createMemoryFs({ 'src/App/License.cs': 'var a = 1;\nExecute(c, "PRAGMA cipher_license = \'OmNpZDoxMjM0NTpsaWNlbnNlLWNvZGU=\';");\n' }),
      eslint: { printConfig: () => Promise.resolve({ ok: /** @type {const} */ (false), error: 'n/a' }) },
      ecosystems: profile.ecosystems,
      now: new Date('2026-12-04'),
    };
    const [result] = await runRules([rule], [], ctx);
    const details = result?.details.join(' ') ?? '';
    assert.match(details, /src\/App\/License\.cs:2/);
    assert.doesNotMatch(details, /OmNp/);
  });
});

describe('DB-008 and the string-building patterns', () => {
  const profile = /** @type {Profile} */ ({ ecosystems: ['postgres', 'sqlite'], topology: 'hosted-db' });
  /** @param {string} file @param {string} text */
  const db008 = async (file, text) => (await measure(profile, { 'src/index.ts': 'export {};\n', [file]: text })).get('DB-008');

  /** @type {readonly (readonly [string, string])[]} */
  const injectable = [
    ['src/a.ts', 'await db.query(`SELECT * FROM notes WHERE owner = ${owner}`);'],
    ['src/a.ts', 'await sql.unsafe(`delete from notes where id = ${id}`);'],
    ['src/A.java', 'stmt.executeQuery("SELECT * FROM notes WHERE owner = \'" + owner + "\'");'],
    ['app/a.py', 'cur.execute(f"SELECT * FROM notes WHERE owner = \'{owner}\'")'],
    ['app/a.py', 'cur.execute("SELECT * FROM notes WHERE owner = %s" % owner)'],
    ['app/a.py', 'cur.execute("""\n  UPDATE notes SET title = \'{}\'\n""".format(title))'],
    ['src/A.cs', 'conn.Query<Note>($"SELECT * FROM notes WHERE owner = {owner}");'],
    ['src/A.cs', 'db.Database.ExecuteSqlRaw($"DELETE FROM notes WHERE id = {id}");'],
    ['src/A.kt', 'db.rawQuery("SELECT * FROM notes WHERE owner = $owner", null)'],
    ['Sources/A.swift', 'try db.execute(sql: "DELETE FROM notes WHERE id = \\(id)")'],
    ['cmd/a.go', 'db.Query(fmt.Sprintf("SELECT * FROM notes WHERE owner = %s", owner))'],
  ];
  for (const [file, text] of injectable) {
    it(`fails on ${text.slice(0, 60)}`, async () => {
      assert.equal(await db008(file, text), 'fail');
    });
  }

  /** @type {readonly (readonly [string, string])[]} */
  const bound = [
    ['src/a.ts', 'await sql`SELECT * FROM notes WHERE owner = ${owner}`;'],
    ['src/a.ts', 'await prisma.$queryRaw`SELECT * FROM notes WHERE owner = ${owner}`;'],
    ['src/a.ts', "await db.query('SELECT * FROM notes WHERE owner = $1', [owner]);"],
    ['src/a.ts', 'const label = "Select a file from " + folder;'],
    ['src/A.cs', 'db.Notes.FromSql($"SELECT * FROM notes WHERE owner = {owner}");'],
    ['src/A.cs', 'await db.Database.ExecuteSqlAsync($"DELETE FROM notes WHERE id = {id}");'],
    ['app/a.py', 'cur.execute("SELECT * FROM notes WHERE owner = %s", (owner,))'],
    ['src/A.kt', '@Query("SELECT * FROM notes WHERE owner = :owner")'],
    ['Sources/A.swift', 'try SQLRequest<Note>("SELECT * FROM notes WHERE owner = \\(owner)").fetchAll(db)'],
    ['test/a.test.ts', 'await db.query(`DELETE FROM ${table}`);'],
  ];
  for (const [file, text] of bound) {
    it(`passes ${text.slice(0, 60)}`, async () => {
      assert.equal(await db008(file, text), 'pass');
    });
  }
});

describe('placeholders and local databases', () => {
  /** @type {readonly (readonly [string, string, string, string])[]} rule, file, text, expected */
  const cases = [
    ['DB-009', 'docker-compose.yml', 'DATABASE_URL: postgres://postgres:postgres@localhost:5432/app', 'pass'],
    ['DB-009', 'src/a.ts', 'const url = `postgres://app:${process.env.PGPASSWORD}@db.example.com/app`;', 'pass'],
    ['DB-009', 'appsettings.json', '{ "Db": "Host=db.example.com;Username=app;Password=Pr0duction!" }', 'fail'],
    ['DB-009', 'src/Db.cs', 'new SqliteConnectionStringBuilder { DataSource = path, Password = password }', 'pass'],
    ['PG-001', '.github/workflows/ci.yml', 'DATABASE_URL: postgres://postgres@localhost:5432/test?sslmode=disable', 'pass'],
    ['PG-001', 'src/Db.cs', 'var cs = "Host=localhost;SSL Mode=Disable";', 'pass'],
    ['PG-001', 'src/db.ts', "const url = 'postgres://app@db.example.com/app?sslmode=require';", 'fail'],
    ['PG-001', 'src/Db.cs', 'var cs = "Host=db.example.com;SSL Mode=Prefer";', 'fail'],
    ['MONGO-002', 'src/a.ts', 'await notes.find({ owner: { $eq: String(req.query.owner) } }).toArray();', 'pass'],
    ['MONGO-002', 'src/a.ts', 'await notes.find({ ...req.body, deleted: false }).toArray();', 'fail'],
    ['MONGO-007', 'infra/net.tf', 'resource "aws_network_acl_rule" "out" {\n  cidr_block = "0.0.0.0/0"\n}', 'pass'],
    ['MONGO-006', 'compose.yml', 'MONGODB_URI: mongodb://localhost:27017/app?tls=false', 'pass'],
    ['MONGO-006', 'src/a.ts', "const uri = 'mongodb://db.example.com:27017/app?tls=false';", 'fail'],
  ];
  const profile = /** @type {Profile} */ ({ ecosystems: ['postgres', 'sqlite', 'mongodb'], topology: 'hosted-db' });

  for (const [id, file, text, expected] of cases) {
    it(`${id} is ${expected} for ${text.slice(0, 60)}`, async () => {
      // A source file keeps every check of the rule measurable, so a pass is not just "nothing to search".
      const files = { 'src/index.ts': 'export {};\n', [file]: text };
      assert.equal((await measure(profile, files)).get(id), expected);
    });
  }
});

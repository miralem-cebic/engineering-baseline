import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { main } from '../src/cli.js';
import { createMemoryFs } from '../src/fs.js';

const registry = JSON.stringify([
  {
    id: 'GEN-001',
    title: 'Has readme',
    rationale: 'People need an entry point.',
    level: 'must',
    since: '0.1.0',
    checks: [{ type: 'file-exists', paths: ['README.md'] }],
    hint: 'Add a README.md',
  },
  {
    id: 'GEN-002',
    title: 'Has changelog',
    rationale: 'Releases need notes.',
    level: 'should',
    since: '0.1.0',
    checks: [{ type: 'file-exists', paths: ['CHANGELOG.md'] }],
  },
]);

const config = JSON.stringify({ baseline: '0.1.0', ecosystems: ['typescript'], topology: 'local-only' });

/**
 * @param {{ project?: Record<string, string>; others?: Record<string, Record<string, string>>; existing?: Record<string, string>; rules?: string }} setup
 */
function harness({ project = {}, others = {}, existing = {}, rules = registry } = {}) {
  /** @type {string[]} */
  const out = [];
  /** @type {string[]} */
  const err = [];
  /** @type {Record<string, string>} */
  const written = {};
  /** @type {string[]} */
  const githubRepos = [];
  /** @type {import('../src/types.js').GithubPort | undefined} */
  const github = {
    getSettings: () => Promise.resolve({ ok: /** @type {const} */ (true), value: { allowSquashMerge: true } }),
  };
  const deps = {
    registryFs: createMemoryFs({ 'rules/registry/general.json': rules }),
    createFs: (/** @type {string} */ root) => {
      if (root === '.') return createMemoryFs(project);
      const nested = others[root];
      if (nested !== undefined) return createMemoryFs(nested);
      // Any other root sees the files written or present below it, like an output folder on disk.
      const prefix = `${root}/`;
      const below = Object.entries({ ...existing, ...written }).filter(([path]) => path.startsWith(prefix));
      return createMemoryFs(Object.fromEntries(below.map(([path, text]) => [path.slice(prefix.length), text])));
    },
    createGithub: (/** @type {string} */ repo) => {
      githubRepos.push(repo);
      return github;
    },
    createEslint: () => ({ printConfig: () => Promise.resolve({ ok: /** @type {const} */ (false), error: 'n/a' }) }),
    readFile: (/** @type {string} */ path) => Promise.resolve(existing[path] ?? written[path] ?? null),
    writeFile: (/** @type {string} */ path, /** @type {string} */ text) => {
      written[path] = text;
      return Promise.resolve();
    },
    now: new Date('2026-10-25'),
    stdout: (/** @type {string} */ text) => out.push(text),
    stderr: (/** @type {string} */ text) => err.push(text),
  };
  return { deps, out, err, written, githubRepos };
}

describe('check', () => {
  it('exits 0 when every must rule passes', async () => {
    const { deps, out } = harness({ project: { 'baseline.json': config, 'README.md': '' } });
    assert.equal(await main(['check'], deps), 0);
    assert.match(out.join('\n'), /pass/);
  });

  it('exits 1 and explains a failing must rule', async () => {
    const { deps, out } = harness({ project: { 'baseline.json': config } });
    assert.equal(await main(['check'], deps), 1);
    assert.match(out.join('\n'), /GEN-001/);
    assert.match(out.join('\n'), /Add a README\.md/);
  });

  it('fails on should rules only with --strict', async () => {
    const { deps } = harness({ project: { 'baseline.json': config, 'README.md': '' } });
    assert.equal(await main(['check'], deps), 0);
    assert.equal(await main(['check', '--strict'], deps), 1);
  });

  it('prints machine readable output with --json', async () => {
    const { deps, out } = harness({ project: { 'baseline.json': config, 'README.md': '' } });
    await main(['check', '--json'], deps);
    assert.match(out.join(''), /"id":"GEN-001"/);
    assert.match(out.join(''), /"status":"pass"/);
  });

  it('exits 2 when baseline.json is missing', async () => {
    const { deps, err } = harness();
    assert.equal(await main(['check'], deps), 2);
    assert.match(err.join('\n'), /baseline\.json/);
  });

  it('exits 2 when baseline.json is invalid', async () => {
    const { deps, err } = harness({ project: { 'baseline.json': '{"baseline":"0.1.0"}' } });
    assert.equal(await main(['check'], deps), 2);
    assert.match(err.join('\n'), /ecosystems/);
  });

  it('warns about a waiver that matches no rule without changing the exit code', async () => {
    const typo = JSON.stringify({ ...JSON.parse(config), waivers: [{ rule: 'GEN-0O1', reason: 'typo', expires: '2027-01-01' }] });
    const text = harness({ project: { 'baseline.json': typo, 'README.md': '' } });
    assert.equal(await main(['check'], text.deps), 0);
    assert.match(text.out.join('\n'), /warning: waiver for GEN-0O1 matches no rule/);
    const json = harness({ project: { 'baseline.json': typo, 'README.md': '' } });
    assert.equal(await main(['check', '--json'], json.deps), 0);
    assert.match(json.out.join(''), /"warnings":\["waiver for GEN-0O1 matches no rule; check the id"\]/);
  });

  it('exits 1 when a must rule cannot be evaluated, instead of passing silently', async () => {
    const lintRule = JSON.stringify([
      {
        id: 'TS-012',
        title: 'any is forbidden',
        rationale: 'any switches the type checker off.',
        level: 'must',
        since: '0.1.0',
        ecosystems: ['typescript'],
        checks: [{ type: 'eslint-rule', rule: '@typescript-eslint/no-explicit-any' }],
      },
    ]);
    const { deps, out } = harness({ project: { 'baseline.json': config, 'src/a.ts': '' } });
    deps.registryFs = createMemoryFs({ 'rules/registry/typescript.json': lintRule });
    assert.equal(await main(['check', '--json'], deps), 1);
    assert.match(out.join(''), /"id":"TS-012","level":"must","status":"error"/);
    assert.match(out.join(''), /"summary":"1 error"/);
  });
});

describe('surface', () => {
  const surfaceRules = JSON.stringify([
    {
      id: 'HOS-001',
      title: 'Pages send a CSP',
      rationale: 'Browsers need a policy for pages.',
      level: 'must',
      since: '0.1.0',
      topologies: ['hosted-db'],
      surfaces: ['web'],
      checks: [{ type: 'file-exists', paths: ['netlify.toml'] }],
    },
    {
      id: 'HOS-009',
      title: 'API responses send a deny-all CSP',
      rationale: 'An API response must not run script.',
      level: 'proposed',
      since: '0.1.0',
      topologies: ['hosted-db'],
      surfaces: ['api'],
      checks: [{ type: 'repo-contains', dirs: ['.'], exts: ['.cs'], pattern: "default-src\\s+'none'" }],
    },
  ]);
  const api = JSON.stringify({ baseline: '0.1.0', ecosystems: ['csharp'], topology: 'hosted-db', surface: 'api' });

  it('checks an API project against the api rules instead of the web rules', async () => {
    const { deps, out } = harness({ project: { 'baseline.json': api } });
    deps.registryFs = createMemoryFs({ 'rules/registry/hos.json': surfaceRules });
    assert.equal(await main(['check', '--json'], deps), 0);
    assert.match(out.join(''), /"id":"HOS-009"/);
    assert.doesNotMatch(out.join(''), /"id":"HOS-001"/);
  });
});

describe('repo settings', () => {
  const settingRule = JSON.stringify([
    {
      id: 'REPO-001',
      title: 'Squash only',
      rationale: 'Linear history, one commit per PR.',
      level: 'must',
      since: '0.1.0',
      checks: [{ type: 'repo-setting', path: 'allowSquashMerge', expected: true }],
    },
  ]);
  const withRepo = JSON.stringify({ baseline: '0.1.0', ecosystems: ['typescript'], topology: 'local-only', repo: 'o/r' });

  it('queries GitHub for the repo named in baseline.json', async () => {
    const { deps, githubRepos, out } = harness({ project: { 'baseline.json': withRepo } });
    deps.registryFs = createMemoryFs({ 'rules/registry/repo.json': settingRule });
    assert.equal(await main(['check'], deps), 0);
    assert.deepEqual(githubRepos, ['o/r']);
    assert.match(out.join('\n'), /1 pass/);
  });

  it('does not ask GitHub when baseline.json names no repo', async () => {
    const { deps, githubRepos, out } = harness({ project: { 'baseline.json': config } });
    deps.registryFs = createMemoryFs({ 'rules/registry/repo.json': settingRule });
    assert.equal(await main(['check'], deps), 0);
    assert.deepEqual(githubRepos, []);
    assert.match(out.join('\n'), /1 skip/);
  });
});

describe('docs', () => {
  it('writes the generated pages', async () => {
    const { deps, written } = harness();
    assert.equal(await main(['docs', '--out', 'out'], deps), 0);
    assert.ok(written['out/README.md']?.includes('Generated'));
    assert.ok(written['out/gen.md']?.includes('GEN-001'));
  });

  it('--check fails when the files on disk are stale', async () => {
    const { deps, err } = harness({ existing: { 'out/README.md': 'old', 'out/gen.md': 'old' } });
    assert.equal(await main(['docs', '--out', 'out', '--check'], deps), 1);
    assert.match(err.join('\n'), /out of date/);
  });

  it('--check fails on a page that the registry no longer produces, but ignores files that are not pages', async () => {
    const { deps, err, written } = harness({ existing: { 'out/old.md': 'a removed rule family', 'out/.DS_Store': '' } });
    await main(['docs', '--out', 'out'], deps);
    assert.ok(written['out/gen.md']);
    assert.equal(await main(['docs', '--out', 'out', '--check'], deps), 1);
    assert.match(err.join('\n'), /no longer produces[^\n]*out\/old\.md/);
    assert.doesNotMatch(err.join('\n'), /DS_Store/);
  });

  it('--check passes when the files are current', async () => {
    const { deps } = harness();
    await main(['docs', '--out', 'out'], deps);
    assert.equal(await main(['docs', '--out', 'out', '--check'], deps), 0);
  });
});

describe('fleet', () => {
  const fleet = JSON.stringify({
    projects: [
      { name: 'alpha', path: 'alpha', ecosystems: ['typescript'], topology: 'local-only' },
      { name: 'beta', path: 'beta', ecosystems: ['typescript'], topology: 'local-only' },
    ],
  });

  it('prints a matrix across projects', async () => {
    const { deps, out } = harness({ others: { alpha: { 'README.md': '' }, beta: {} }, existing: { 'fleet.json': fleet } });
    assert.equal(await main(['fleet', 'fleet.json'], deps), 0);
    assert.match(out.join('\n'), /\| Rule \| Level \| Title \| alpha \| beta \|/);
    assert.match(out.join('\n'), /\| GEN-001 \| must \| Has readme \| ✅ \| ❌ \|/);
  });

  it('exits 2 for a missing fleet file', async () => {
    const { deps, err } = harness();
    assert.equal(await main(['fleet', 'nope.json'], deps), 2);
    assert.match(err.join('\n'), /nope\.json/);
  });
});

describe('declared ecosystems reach the checks (ADR 0010)', () => {
  const rules = JSON.stringify([
    {
      id: 'DB-012',
      title: 'Declares supabase',
      rationale: 'Keeps the Supabase rules selected.',
      level: 'must',
      since: '0.1.0',
      checks: [{ type: 'ecosystem-declared', ecosystem: 'supabase', paths: ['supabase'] }],
    },
  ]);
  const supabase = { 'supabase/config.toml': '' };
  /** @param {string[]} ecosystems */
  const profile = (ecosystems) => JSON.stringify({ baseline: '0.1.0', ecosystems, topology: 'hosted-db' });

  it('check gives the checks the ecosystems of baseline.json', async () => {
    const missing = harness({ rules, project: { ...supabase, 'baseline.json': profile(['postgres']) } });
    assert.equal(await main(['check'], missing.deps), 1);
    assert.match(missing.out.join('\n'), /does not declare "supabase"/);
    const declared = harness({ rules, project: { ...supabase, 'baseline.json': profile(['postgres', 'supabase']) } });
    assert.equal(await main(['check'], declared.deps), 0);
  });

  it('fleet gives each project the ecosystems of its own entry', async () => {
    const fleet = JSON.stringify({
      projects: [
        { name: 'old', path: 'old', ecosystems: ['postgres'], topology: 'hosted-db' },
        { name: 'new', path: 'new', ecosystems: ['postgres', 'supabase'], topology: 'hosted-db' },
      ],
    });
    const { deps, out } = harness({ rules, others: { old: supabase, new: supabase }, existing: { 'fleet.json': fleet } });
    assert.equal(await main(['fleet', 'fleet.json'], deps), 0);
    assert.match(out.join('\n'), /\| DB-012 \| must \| Declares supabase \| ❌ \| ✅ \|/);
  });
});

describe('usage', () => {
  it('prints help for no or unknown commands', async () => {
    const first = harness();
    assert.equal(await main([], first.deps), 2);
    assert.match(first.err.join('\n'), /Usage/);
    const second = harness();
    assert.equal(await main(['frobnicate'], second.deps), 2);
  });
});

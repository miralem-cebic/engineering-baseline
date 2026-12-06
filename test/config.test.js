import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseConfig } from '../src/config.js';

const valid = {
  baseline: '0.1.0',
  ecosystems: ['typescript', 'react'],
  topology: 'local-only',
};

describe('parseConfig', () => {
  it('accepts a valid config', () => {
    const result = parseConfig(JSON.stringify(valid));
    assert.equal(result.ok, true);
    assert.equal(result.value.topology, 'local-only');
    assert.deepEqual(result.value.ecosystems, ['typescript', 'react']);
  });

  it('rejects waivers: every rule that applies has to pass (ADR 0011)', () => {
    const waivers = [{ rule: 'TS-010', reason: 'migration in progress', expires: '2027-01-31' }];
    const result = parseConfig(JSON.stringify({ ...valid, waivers }));
    assert.equal(result.ok, false);
    assert.match(result.error, /waivers are not supported/);
    assert.match(result.error, /ADR 0011/);
  });

  it('accepts the empty waivers list of older configs and keeps nothing of it', () => {
    const result = parseConfig(JSON.stringify({ ...valid, waivers: [] }));
    assert.equal(result.ok, true);
    assert.equal('waivers' in result.value, false);
  });

  it('rejects broken JSON', () => {
    assert.equal(parseConfig('{').ok, false);
  });

  it('rejects an unknown topology', () => {
    const result = parseConfig(JSON.stringify({ ...valid, topology: 'cloud' }));
    assert.equal(result.ok, false);
    assert.match(result.error, /topology/);
  });

  it('rejects an unknown ecosystem', () => {
    const result = parseConfig(JSON.stringify({ ...valid, ecosystems: ['cobol'] }));
    assert.equal(result.ok, false);
    assert.match(result.error, /ecosystem/);
  });

  it('accepts supabase as an ecosystem of its own (ADR 0010)', () => {
    const result = parseConfig(JSON.stringify({ ...valid, ecosystems: ['typescript', 'supabase'] }));
    assert.equal(result.ok, true);
    assert.deepEqual(result.value.ecosystems, ['typescript', 'supabase']);
  });

  it('rejects an empty ecosystem list', () => {
    assert.equal(parseConfig(JSON.stringify({ ...valid, ecosystems: [] })).ok, false);
  });
});

describe('repo field', () => {
  it('accepts owner/name', () => {
    const result = parseConfig(JSON.stringify({ ...valid, repo: 'miralem-cebic/teamtodo' }));
    assert.equal(result.ok, true);
    assert.equal(result.value.repo, 'miralem-cebic/teamtodo');
  });

  it('is optional', () => {
    const result = parseConfig(JSON.stringify(valid));
    assert.equal(result.ok, true);
    assert.equal(result.value.repo, undefined);
  });

  it('rejects anything that is not owner/name', () => {
    assert.equal(parseConfig(JSON.stringify({ ...valid, repo: 'teamtodo' })).ok, false);
    assert.equal(parseConfig(JSON.stringify({ ...valid, repo: 'a/b/c' })).ok, false);
    assert.equal(parseConfig(JSON.stringify({ ...valid, repo: 'a/b?x=1' })).ok, false);
  });
});

describe('surface field (ADR 0007)', () => {
  it('is optional; absent means the project serves browser content', () => {
    const result = parseConfig(JSON.stringify(valid));
    assert.equal(result.ok, true);
    assert.equal(result.value.surface, undefined);
  });

  it('accepts web and api', () => {
    for (const surface of ['web', 'api']) {
      const result = parseConfig(JSON.stringify({ ...valid, topology: 'hosted-db', surface }));
      assert.equal(result.ok, true);
      assert.equal(result.value.surface, surface);
    }
  });

  it('rejects an unknown surface and lists the known ones', () => {
    const result = parseConfig(JSON.stringify({ ...valid, surface: 'grpc' }));
    assert.equal(result.ok, false);
    assert.match(result.error, /surface/);
    assert.match(result.error, /web, api/);
  });
});

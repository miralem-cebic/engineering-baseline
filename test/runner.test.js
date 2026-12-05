import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createMemoryFs } from '../src/fs.js';
import { exitCode, runRules, waiverWarnings } from '../src/runner.js';

/**
 * @param {string} id
 * @param {import('../src/types.js').Level} level
 * @param {import('../src/types.js').Check[]} checks
 * @returns {import('../src/types.js').Rule}
 */
const rule = (id, level, checks) => ({ id, title: id, rationale: 'because', level, since: '0.1.0', checks });

const exists = (/** @type {string} */ path) => /** @type {const} */ ({ type: 'file-exists', paths: [path] });

/** @param {Record<string, string>} files */
function ctx(files) {
  return {
    fs: createMemoryFs(files),
    eslint: { printConfig: () => Promise.resolve({ ok: /** @type {const} */ (false), error: 'n/a' }) },
    ecosystems: [],
    now: new Date('2026-10-25'),
  };
}

describe('runRules', () => {
  it('passes a rule whose checks all pass', async () => {
    const [result] = await runRules([rule('GEN-001', 'must', [exists('a')])], [], ctx({ a: '' }));
    assert.equal(result?.status, 'pass');
  });

  it('fails a rule when any check fails and keeps the detail', async () => {
    const [result] = await runRules([rule('GEN-001', 'must', [exists('a'), exists('b')])], [], ctx({ a: '' }));
    assert.equal(result?.status, 'fail');
    assert.match(result.details.join(' '), /b/);
  });

  it('reports manual when only manual checks exist', async () => {
    const [result] = await runRules([rule('GEN-002', 'must', [{ type: 'manual' }])], [], ctx({}));
    assert.equal(result?.status, 'manual');
  });

  it('treats pass plus manual as pass', async () => {
    const [result] = await runRules([rule('GEN-003', 'must', [exists('a'), { type: 'manual' }])], [], ctx({ a: '' }));
    assert.equal(result?.status, 'pass');
  });

  it('skips a rule whose checks are all skipped', async () => {
    const [result] = await runRules([rule('GEN-004', 'must', [{ type: 'max-lines', path: 'x', max: 1 }])], [], ctx({}));
    assert.equal(result?.status, 'skip');
  });

  it('waives a failing rule with an active waiver', async () => {
    const waivers = [{ rule: 'GEN-001', reason: 'later', expires: '2027-01-01' }];
    const [result] = await runRules([rule('GEN-001', 'must', [exists('a')])], waivers, ctx({}));
    assert.equal(result?.status, 'waived');
    assert.match(result.details.join(' '), /later/);
  });

  it('reports an expired waiver and evaluates the rule normally', async () => {
    const waivers = [{ rule: 'GEN-001', reason: 'later', expires: '2026-01-01' }];
    const [result] = await runRules([rule('GEN-001', 'must', [exists('a')])], waivers, ctx({}));
    assert.equal(result?.status, 'fail');
    assert.match(result.details.join(' '), /expired/);
  });
});

describe('runRules with checks that cannot be evaluated (ADR 0008)', () => {
  const unknown = /** @type {const} */ ({ type: 'eslint-rule', rule: 'no-console' });
  const source = { 'src/a.ts': '', a: '' };

  it('reports error when a check cannot be evaluated, even next to a pass', async () => {
    const [result] = await runRules([rule('TS-012', 'must', [exists('a'), unknown])], [], ctx(source));
    assert.equal(result?.status, 'error');
    assert.match(result.details.join(' '), /n\/a/);
  });

  it('lets a definite fail win over an error', async () => {
    const [result] = await runRules([rule('TS-012', 'must', [exists('missing'), unknown])], [], ctx(source));
    assert.equal(result?.status, 'fail');
  });

  it('waives an error like a fail and never calls the waiver unneeded', async () => {
    const waivers = [{ rule: 'TS-012', reason: 'later', expires: '2027-01-01' }];
    const [result] = await runRules([rule('TS-012', 'must', [unknown])], waivers, ctx(source));
    assert.equal(result?.status, 'waived');
    assert.doesNotMatch(result.details.join(' '), /no longer needed/);
    assert.match(result.details.join(' '), /n\/a/);
  });

  it('repeats a detail that several checks share only once', async () => {
    const [result] = await runRules([rule('TS-012', 'must', [unknown, unknown])], [], ctx(source));
    assert.equal(result?.details.length, 1);
  });
});

describe('exitCode', () => {
  /** @param {import('../src/types.js').Level} level @param {import('../src/types.js').Status} status */
  const result = (level, status) => ({ rule: rule('GEN-001', level, [{ type: 'manual' }]), status, details: [] });

  it('is 1 when a must rule fails', () => {
    assert.equal(exitCode([result('must', 'fail')], false), 1);
  });

  it('ignores failing should and proposed rules unless strict', () => {
    assert.equal(exitCode([result('should', 'fail'), result('proposed', 'fail')], false), 0);
    assert.equal(exitCode([result('should', 'fail')], true), 1);
  });

  it('never fails on proposed rules', () => {
    assert.equal(exitCode([result('proposed', 'fail')], true), 0);
  });

  it('is 0 for waived, manual and skipped rules', () => {
    assert.equal(exitCode([result('must', 'waived'), result('must', 'manual'), result('must', 'skip')], true), 0);
  });

  it('blocks on a rule that could not be evaluated exactly like on a fail', () => {
    assert.equal(exitCode([result('must', 'error')], false), 1);
    assert.equal(exitCode([result('should', 'error')], false), 0);
    assert.equal(exitCode([result('should', 'error')], true), 1);
    assert.equal(exitCode([result('proposed', 'error')], true), 0);
  });
});

describe('waiverWarnings', () => {
  const all = [rule('CSH-001', 'proposed', [{ type: 'manual' }]), rule('GEN-001', 'must', [{ type: 'manual' }])];
  const selected = all.filter((r) => r.id === 'GEN-001');
  /** @param {string} id */
  const waiver = (id) => ({ rule: id, reason: 'later', expires: '2027-01-01' });

  it('names a waiver whose rule id does not exist, such as a typo', () => {
    assert.deepEqual(waiverWarnings([waiver('CSH-0O1')], selected, all), ['waiver for CSH-0O1 matches no rule; check the id']);
  });

  it('names a waiver for a rule that the profile does not select', () => {
    assert.deepEqual(waiverWarnings([waiver('CSH-001')], selected, all), [
      'waiver for CSH-001 has no effect: the rule does not apply to this profile',
    ]);
  });

  it('stays silent for waivers of selected rules', () => {
    assert.deepEqual(waiverWarnings([waiver('GEN-001')], selected, all), []);
  });
});

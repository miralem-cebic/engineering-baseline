import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatMatrix, formatSummary, formatText } from '../src/report.js';

/**
 * @param {string} id
 * @param {import('../src/types.js').Status} status
 * @param {import('../src/types.js').Level} [level]
 * @returns {import('../src/types.js').RuleResult}
 */
const result = (id, status, level = 'must') => ({
  rule: { id, title: `Title ${id}`, rationale: 'r', level, since: '0.1.0', checks: [{ type: 'manual' }], hint: `fix ${id}` },
  status,
  details: status === 'fail' || status === 'error' ? [`detail ${id}`] : [],
});

describe('formatSummary', () => {
  it('counts by status', () => {
    const summary = formatSummary([result('A-001', 'pass'), result('A-002', 'fail'), result('A-003', 'fail')]);
    assert.match(summary, /1 pass/);
    assert.match(summary, /2 fail/);
  });

  it('counts rules that could not be evaluated separately from fails', () => {
    const summary = formatSummary([result('A-001', 'fail'), result('A-002', 'error')]);
    assert.match(summary, /1 fail, 1 error/);
  });
});

describe('formatText', () => {
  it('lists failures with detail and hint, but not passes', () => {
    const text = formatText([result('A-001', 'pass'), result('A-002', 'fail')]);
    assert.match(text, /A-002/);
    assert.match(text, /detail A-002/);
    assert.match(text, /fix A-002/);
    assert.doesNotMatch(text, /Title A-001/);
  });

  it('marks the level of a failing rule', () => {
    assert.match(formatText([result('A-002', 'fail', 'should')]), /should/);
  });

  it('lists a rule that could not be evaluated apart from failures, with its detail but not the fix hint', () => {
    const text = formatText([result('A-003', 'error')]);
    assert.match(text, /^⚠ \[must\] A-003 Title A-003: could not be evaluated$/m);
    assert.match(text, /detail A-003/);
    assert.doesNotMatch(text, /fix A-003/);
    assert.doesNotMatch(text, /✖/);
  });

  it('prints warnings before the summary', () => {
    const lines = formatText([result('A-001', 'pass')], ['waiver for X-001 matches no rule']);
    assert.match(lines, /^warning: waiver for X-001 matches no rule\n1 pass$/m);
  });
});

describe('formatMatrix', () => {
  const projects = [
    { name: 'alpha', results: [result('A-001', 'pass'), result('A-002', 'fail')] },
    { name: 'beta', results: [result('A-001', 'pass')] },
  ];

  it('renders a markdown table with one column per project', () => {
    const lines = formatMatrix(projects).split('\n');
    assert.equal(lines[0], '| Rule | Level | Title | alpha | beta |');
    assert.equal(lines[1], '| --- | --- | --- | :---: | :---: |');
    assert.match(lines[2] ?? '', /^\| A-001 \| must \| Title A-001 \| ✅ \| ✅ \|$/);
  });

  it('shows a dash where a rule does not apply to a project', () => {
    const lines = formatMatrix(projects).split('\n');
    assert.match(lines[3] ?? '', /\| ❌ \| – \|$/);
  });

  it('ends with a totals row per project', () => {
    const lines = formatMatrix(projects).trimEnd().split('\n');
    assert.match(lines.at(-1) ?? '', /^\| \*\*Must passing\*\* \| \| \| 1\/2 \| 1\/1 \|$/);
  });

  it('lists warnings of each project under the table', () => {
    const text = formatMatrix([{ name: 'alpha', results: [result('A-001', 'pass')], warnings: ['waiver for X-001 matches no rule'] }]);
    assert.match(text, /\| \*\*Must passing\*\* \| \| \| 1\/1 \|\n\nWarnings:\n\n- alpha: waiver for X-001 matches no rule\n$/);
  });

  it('gives a rule that could not be evaluated its own symbol and counts it as not passing', () => {
    const lines = formatMatrix([{ name: 'gamma', results: [result('A-001', 'pass'), result('A-002', 'error')] }]).trimEnd().split('\n');
    assert.match(lines[3] ?? '', /^\| A-002 \| must \| Title A-002 \| ⚠️ \|$/);
    assert.match(lines.at(-1) ?? '', /\| 1\/2 \|$/);
  });
});

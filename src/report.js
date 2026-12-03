const ORDER = /** @type {const} */ (['pass', 'fail', 'error', 'waived', 'manual', 'skip']);

const SYMBOL = /** @type {const} */ ({ pass: '✅', fail: '❌', error: '⚠️', waived: '🟡', manual: '👁', skip: '⏭' });

/**
 * @param {readonly import('./types.js').RuleResult[]} results
 */
export function formatSummary(results) {
  const parts = ORDER.map((status) => ({ status, count: results.filter((r) => r.status === status).length }))
    .filter(({ count }) => count > 0)
    .map(({ status, count }) => `${count} ${status}`);
  return parts.length === 0 ? 'no rules selected' : parts.join(', ');
}

/**
 * Failures with their details and the hint how to fix them, then rules that could not be evaluated with what is
 * missing, then warnings; passing rules stay silent.
 * @param {readonly import('./types.js').RuleResult[]} results
 * @param {readonly string[]} [warnings]
 */
export function formatText(results, warnings = []) {
  const lines = [];
  for (const { rule, status, details } of results) {
    if (status !== 'fail') continue;
    lines.push(`✖ [${rule.level}] ${rule.id} ${rule.title}`);
    for (const detail of details) lines.push(`    ${detail}`);
    if (rule.hint !== undefined) lines.push(`    → ${rule.hint}`);
  }
  // The rule's hint says how to fix a violation; here the detail says how to make the rule measurable.
  for (const { rule, status, details } of results) {
    if (status !== 'error') continue;
    lines.push(`⚠ [${rule.level}] ${rule.id} ${rule.title}: could not be evaluated`);
    for (const detail of details) lines.push(`    ${detail}`);
  }
  for (const warning of warnings) lines.push(`warning: ${warning}`);
  lines.push(formatSummary(results));
  return lines.join('\n');
}

/**
 * Rules by projects as a markdown table; `–` marks a rule that does not apply to a project. Warnings follow the table.
 * @param {readonly { name: string; results: readonly import('./types.js').RuleResult[]; warnings?: readonly string[] }[]} projects
 */
export function formatMatrix(projects) {
  /** @type {Map<string, import('./types.js').Rule>} */
  const rules = new Map();
  for (const project of projects) {
    for (const { rule } of project.results) if (!rules.has(rule.id)) rules.set(rule.id, rule);
  }
  const names = projects.map((p) => p.name);
  const lines = [
    `| Rule | Level | Title | ${names.join(' | ')} |`,
    `| --- | --- | --- | ${names.map(() => ':---:').join(' | ')} |`,
  ];
  for (const rule of [...rules.values()].toSorted((a, b) => a.id.localeCompare(b.id))) {
    const cells = projects.map((project) => {
      const found = project.results.find((r) => r.rule.id === rule.id);
      return found === undefined ? '–' : SYMBOL[found.status];
    });
    lines.push(`| ${rule.id} | ${rule.level} | ${rule.title} | ${cells.join(' | ')} |`);
  }
  // A must rule that could not be evaluated counts against the total: it was not shown to pass.
  const totals = projects.map((project) => {
    const measured = project.results.filter(
      (r) => r.rule.level === 'must' && (r.status === 'pass' || r.status === 'fail' || r.status === 'error'),
    );
    return `${measured.filter((r) => r.status === 'pass').length}/${measured.length}`;
  });
  lines.push(`| **Must passing** | | | ${totals.join(' | ')} |`);
  const warnings = projects.flatMap((project) => (project.warnings ?? []).map((warning) => `- ${project.name}: ${warning}`));
  if (warnings.length > 0) lines.push('', 'Warnings:', '', ...warnings);
  return `${lines.join('\n')}\n`;
}

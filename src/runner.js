import { activeWaiver } from './config.js';
import { runCheck } from './checks.js';

/**
 * Combines the results of a rule's checks: any fail fails the rule; otherwise a check that could not be evaluated
 * makes the rule `error`, since the rule cannot be shown to pass; a pass counts even next to manual checks; a rule
 * with only manual checks is manual; a rule with nothing measurable is skipped.
 * @param {readonly import('./types.js').CheckResult[]} results
 * @returns {import('./types.js').Status}
 */
function aggregate(results) {
  if (results.some((r) => r.status === 'fail')) return 'fail';
  if (results.some((r) => r.status === 'error')) return 'error';
  if (results.some((r) => r.status === 'pass')) return 'pass';
  if (results.some((r) => r.status === 'manual')) return 'manual';
  return 'skip';
}

/** Statuses that block a run, depending on the level (ADR 0004, ADR 0008). */
const BLOCKING = new Set(['fail', 'error']);

/**
 * @param {readonly import('./types.js').Rule[]} rules
 * @param {readonly import('./types.js').Waiver[]} waivers
 * @param {import('./types.js').Context} ctx
 * @returns {Promise<import('./types.js').RuleResult[]>}
 */
export async function runRules(rules, waivers, ctx) {
  /** @type {import('./types.js').RuleResult[]} */
  const out = [];
  for (const rule of rules) {
    /** @type {import('./types.js').CheckResult[]} */
    const results = [];
    for (const check of rule.checks) results.push(await runCheck(check, ctx));
    const status = aggregate(results);
    const details = [...new Set(results.filter((r) => r.status !== 'pass').map((r) => r.detail))];

    const waiver = activeWaiver(waivers, rule.id, ctx.now);
    if (waiver !== undefined) {
      if (BLOCKING.has(status)) {
        out.push({ rule, status: 'waived', details: [`waived until ${waiver.expires}: ${waiver.reason}`, ...details] });
      } else {
        out.push({ rule, status, details: [...details, `waiver for ${rule.id} is no longer needed`] });
      }
      continue;
    }

    const expired = waivers.find((w) => w.rule === rule.id);
    out.push({
      rule,
      status,
      details: expired === undefined ? details : [`waiver expired on ${expired.expires}`, ...details],
    });
  }
  return out;
}

/**
 * 1 when a must rule fails or cannot be evaluated; with `strict` also for a should rule. Proposed rules never fail
 * a run.
 * @param {readonly import('./types.js').RuleResult[]} results
 * @param {boolean} strict
 */
export function exitCode(results, strict) {
  const blocking = results.some(
    (r) => BLOCKING.has(r.status) && (r.rule.level === 'must' || (strict && r.rule.level === 'should')),
  );
  return blocking ? 1 : 0;
}

/**
 * Waivers that cannot take effect: the id names no rule (a typo such as `CSH-0O1`), or the rule is not selected for
 * the profile. They do not block a run: a waiver only ever relaxes a rule, so one without effect leaves every rule as
 * strict as it was, and a rule removed from the registry must not turn projects red on update (ADR 0004).
 * @param {readonly import('./types.js').Waiver[]} waivers
 * @param {readonly import('./types.js').Rule[]} selected
 * @param {readonly import('./types.js').Rule[]} all
 * @returns {string[]}
 */
export function waiverWarnings(waivers, selected, all) {
  const known = new Set(all.map((rule) => rule.id));
  const applies = new Set(selected.map((rule) => rule.id));
  /** @type {string[]} */
  const out = [];
  for (const { rule } of waivers) {
    if (!known.has(rule)) out.push(`waiver for ${rule} matches no rule; check the id`);
    else if (!applies.has(rule)) out.push(`waiver for ${rule} has no effect: the rule does not apply to this profile`);
  }
  return [...new Set(out)];
}

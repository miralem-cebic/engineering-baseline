import { isNonEmptyString, isRecord, pick } from './guards.js';
import { parseJsonc } from './jsonc.js';

export const ECOSYSTEMS = /** @type {const} */ (['typescript', 'react', 'postgres', 'supabase', 'swift', 'kotlin', 'csharp', 'python', 'delphi', 'cpp', 'esphome', 'sqlite', 'sqlcipher', 'mongodb']);
export const TOPOLOGIES = /** @type {const} */ (['local-only', 'hosted-no-db', 'hosted-db']);
export const SURFACES = /** @type {const} */ (['web', 'api']);
/** The surface of a project that declares none: it serves browser content (ADR 0007). */
export const DEFAULT_SURFACE = 'web';

// Strict on purpose: the value ends up in an API URL path.
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * Parses and validates baseline.json of a project. Never throws.
 * @param {string} text
 * @returns {import('./types.js').Result<import('./types.js').ProjectConfig>}
 */
export function parseConfig(text) {
  const parsed = parseJsonc(text);
  if (!parsed.ok) return { ok: false, error: `baseline.json is not valid JSON: ${parsed.error}` };
  return validateConfig(parsed.value);
}

/**
 * Validates an already parsed project config; shared with the fleet file.
 * @param {unknown} raw
 * @returns {import('./types.js').Result<import('./types.js').ProjectConfig>}
 */
export function validateConfig(raw) {
  if (!isRecord(raw)) return { ok: false, error: 'baseline.json must be an object' };

  const { baseline, ecosystems, topology, surface, waivers, repo } = raw;
  if (!isNonEmptyString(baseline)) return { ok: false, error: 'baseline (version) is required' };

  if (!Array.isArray(ecosystems) || ecosystems.length === 0) {
    return { ok: false, error: 'ecosystems must be a non-empty list' };
  }
  /** @type {import('./types.js').Ecosystem[]} */
  const knownEcosystems = [];
  for (const item of ecosystems) {
    const ecosystem = pick(ECOSYSTEMS, item);
    if (ecosystem === undefined) {
      return { ok: false, error: `unknown ecosystem ${JSON.stringify(item)}; known: ${ECOSYSTEMS.join(', ')}` };
    }
    knownEcosystems.push(ecosystem);
  }

  const knownTopology = pick(TOPOLOGIES, topology);
  if (knownTopology === undefined) {
    return { ok: false, error: `unknown topology ${JSON.stringify(topology)}; known: ${TOPOLOGIES.join(', ')}` };
  }

  const knownSurface = surface === undefined ? undefined : pick(SURFACES, surface);
  if (surface !== undefined && knownSurface === undefined) {
    return { ok: false, error: `unknown surface ${JSON.stringify(surface)}; known: ${SURFACES.join(', ')}` };
  }

  // An empty list is what older configs carry; it waives nothing and needs no edit.
  if (waivers !== undefined && !(Array.isArray(waivers) && waivers.length === 0)) {
    return {
      ok: false,
      error:
        'waivers are not supported (ADR 0011): every rule that applies has to pass. Fix the rule, or stay on the ' +
        'previous baseline version until it passes',
    };
  }

  if (repo !== undefined && (typeof repo !== 'string' || !REPO.test(repo))) {
    return { ok: false, error: 'repo must be "owner/name"' };
  }

  return {
    ok: true,
    value: {
      baseline,
      ecosystems: knownEcosystems,
      topology: knownTopology,
      ...(knownSurface === undefined ? {} : { surface: knownSurface }),
      ...(repo === undefined ? {} : { repo }),
    },
  };
}


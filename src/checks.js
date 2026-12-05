import { isDeepStrictEqual } from 'node:util';
import { isRecord } from './guards.js';
import { parseJsonc } from './jsonc.js';

/** @typedef {import('./types.js').Check} Check */
/** @typedef {import('./types.js').CheckResult} CheckResult */
/** @typedef {import('./types.js').Context} Context */

/** @param {string} detail @returns {CheckResult} */
const pass = (detail) => ({ status: 'pass', detail });
/** @param {string} detail @returns {CheckResult} */
const fail = (detail) => ({ status: 'fail', detail });
/** @param {string} detail @returns {CheckResult} */
const skip = (detail) => ({ status: 'skip', detail });
/**
 * The check applies but could not be evaluated; it must not look green (ADR 0008).
 * @param {string} detail what went wrong and how to make the check evaluable
 * @returns {CheckResult}
 */
const error = (detail) => ({ status: 'error', detail });

/** @param {string} message */
const firstLine = (message) => message.split('\n', 1)[0] ?? message;

/**
 * @param {unknown} value
 * @param {string} dotted
 * @returns {unknown}
 */
function getPath(value, dotted) {
  /** @type {unknown} */
  let current = value;
  for (const key of dotted.split('.')) {
    if (Array.isArray(current)) {
      current = /^\d+$/.test(key) ? current[Number(key)] : undefined;
    } else if (isRecord(current)) {
      current = current[key];
    } else {
      return undefined;
    }
  }
  return current;
}

/** @param {string} file */
function dirOf(file) {
  const index = file.lastIndexOf('/');
  return index === -1 ? '' : file.slice(0, index);
}

/**
 * @param {string} from file that contains the extends
 * @param {string} target value of `extends`
 * @returns {string | null} workspace path, or null for package references
 */
function resolveExtendsPath(from, target) {
  if (!target.startsWith('.')) return null;
  const parts = [...dirOf(from).split('/').filter((part) => part !== ''), ...target.split('/')];
  /** @type {string[]} */
  const stack = [];
  for (const part of parts) {
    if (part === '..') stack.pop();
    else if (part !== '.' && part !== '') stack.push(part);
  }
  const joined = stack.join('/');
  return joined.endsWith('.json') ? joined : `${joined}.json`;
}

/**
 * Looks a dotted path up in a JSONC file, optionally following `extends`; the child wins.
 * @param {import('./types.js').Fs} fs
 * @param {string} file
 * @param {string} dotted
 * @param {boolean} follow
 * @param {Set<string>} visited
 * @returns {Promise<import('./types.js').Result<unknown>>}
 */
async function lookup(fs, file, dotted, follow, visited) {
  if (visited.has(file)) return { ok: true, value: undefined };
  visited.add(file);
  const text = await fs.readText(file);
  if (text === null) return { ok: false, error: `${file} not found` };
  const parsed = parseJsonc(text);
  if (!parsed.ok) return { ok: false, error: `${file} is not valid JSON: ${parsed.error}` };
  const own = getPath(parsed.value, dotted);
  if (own !== undefined || !follow) return { ok: true, value: own };

  const parents = getPath(parsed.value, 'extends');
  const list = typeof parents === 'string' ? [parents] : Array.isArray(parents) ? parents : [];
  for (const parent of list.toReversed()) {
    if (typeof parent !== 'string') continue;
    const target = resolveExtendsPath(file, parent);
    if (target === null) continue;
    const inherited = await lookup(fs, target, dotted, follow, visited);
    if (!inherited.ok) return inherited;
    if (inherited.value !== undefined) return inherited;
  }
  return { ok: true, value: undefined };
}

/**
 * @param {unknown} actual
 * @param {unknown} expected a JSON value or an `{ exists }` / `{ oneOf }` matcher
 */
function matches(actual, expected) {
  if (isRecord(expected) && expected['exists'] === true && Object.keys(expected).length === 1) {
    return actual !== undefined;
  }
  if (isRecord(expected) && Array.isArray(expected['oneOf']) && Object.keys(expected).length === 1) {
    return expected['oneOf'].some((candidate) => isDeepStrictEqual(actual, candidate));
  }
  return isDeepStrictEqual(actual, expected);
}

/**
 * @param {string} pattern
 * @param {string | undefined} flags
 */
function compile(pattern, flags) {
  return new RegExp(pattern, flags);
}

/**
 * @param {import('./types.js').Fs} fs
 * @param {readonly string[]} paths
 * @returns {Promise<{ path: string; text: string }[]>}
 */
async function readExisting(fs, paths) {
  /** @type {{ path: string; text: string }[]} */
  const found = [];
  for (const path of paths) {
    const text = await fs.readText(path);
    if (text !== null) found.push({ path, text });
  }
  return found;
}

/**
 * @param {import('./types.js').Fs} fs
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function readPackageJson(fs) {
  const text = await fs.readText('package.json');
  if (text === null) return null;
  const parsed = parseJsonc(text);
  return parsed.ok && isRecord(parsed.value) ? parsed.value : null;
}

/** @param {string} sql */
function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');
}

/** @param {string} raw */
function tableName(raw) {
  return raw.replaceAll('"', '').replace(/^public\./i, '').toLowerCase();
}

/**
 * @param {readonly string[]} severity
 * @param {unknown} setting
 */
function isEnabled(severity, setting) {
  /** @type {unknown} */
  const level = Array.isArray(setting) ? setting[0] : setting;
  if (typeof level !== 'string' && typeof level !== 'number') return false;
  return !severity.includes(String(level));
}

const SOURCE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];

/** Findings listed in a failure; the rest are counted. */
const MAX_FINDINGS = 5;

/**
 * @param {string} text
 * @param {number} index
 */
function lineAt(text, index) {
  let line = 1;
  for (let i = text.indexOf('\n'); i !== -1 && i < index; i = text.indexOf('\n', i + 1)) line++;
  return line;
}

/** @param {readonly string[]} findings */
function listFindings(findings) {
  const shown = findings.slice(0, MAX_FINDINGS).join(', ');
  return findings.length > MAX_FINDINGS ? `${shown} and ${findings.length - MAX_FINDINGS} more` : shown;
}

/**
 * Files below any of `dirs`, each once even when the directories overlap, without those matched by `exclude`.
 * @param {import('./types.js').Fs} fs
 * @param {readonly string[]} dirs
 * @param {readonly string[]} exts
 * @param {readonly string[] | undefined} exclude regular expressions over the path
 */
async function walkAll(fs, dirs, exts, exclude) {
  const excluded = (exclude ?? []).map((pattern) => compile(pattern, undefined));
  /** @type {Set<string>} */
  const files = new Set();
  for (const dir of dirs) for (const file of await fs.walk(dir, exts)) files.add(file);
  return [...files].filter((file) => !excluded.some((rule) => rule.test(file))).toSorted();
}

/** Opening tag of a dollar-quoted body: `$$` or `$name$`, never a parameter such as `$1`. */
const DOLLAR_TAG = /\$(?:[A-Za-z_]\w*)?\$/y;

/**
 * @param {string} sql
 * @param {number} start index of the opening quote
 * @returns {number} index after the closing quote; a doubled quote is part of the content
 */
function afterQuoted(sql, start) {
  const quote = sql.charAt(start);
  let from = start + 1;
  for (;;) {
    const close = sql.indexOf(quote, from);
    if (close === -1) return sql.length;
    if (sql.charAt(close + 1) !== quote) return close + 1;
    from = close + 2;
  }
}

/**
 * A SQLite trigger and a SQL-standard function body (`BEGIN ATOMIC`) contain `;`; they end at `END;`.
 * @param {string} statement
 */
function endsAtEnd(statement) {
  return /\bbegin\b/i.test(statement) && /^\s*create\s+(?:or\s+replace\s+)?(?:temp(?:orary)?\s+)?trigger\b|\bbegin\s+atomic\b/i.test(statement);
}

/**
 * Splits SQL into statements without comments. A `;` inside a string, a quoted name or a dollar-quoted body does
 * not end a statement.
 * @param {string} sql
 * @returns {{ text: string; start: number }[]} statements with the index where each starts
 */
function splitSqlStatements(sql) {
  /** @type {{ text: string; start: number }[]} */
  const statements = [];
  let current = '';
  let start = -1;
  const flush = () => {
    const text = current.trim();
    if (text !== '') statements.push({ text, start });
    current = '';
    start = -1;
  };
  let i = 0;
  while (i < sql.length) {
    const char = sql.charAt(i);
    const pair = sql.slice(i, i + 2);
    if (pair === '--' || pair === '/*') {
      const end = pair === '--' ? sql.indexOf('\n', i) : sql.indexOf('*/', i + 2);
      i = end === -1 ? sql.length : pair === '--' ? end : end + 2;
      current += ' ';
      continue;
    }
    if (start === -1 && char.trim() !== '' && char !== ';') start = i;
    let end = i;
    if (char === "'" || char === '"') {
      end = afterQuoted(sql, i);
    } else if (char === '$') {
      DOLLAR_TAG.lastIndex = i;
      const tag = DOLLAR_TAG.exec(sql)?.[0];
      if (tag !== undefined) {
        const close = sql.indexOf(tag, i + tag.length);
        end = close === -1 ? sql.length : close + tag.length;
      }
    }
    if (end > i) {
      current += sql.slice(i, end);
      i = end;
      continue;
    }
    if (char === ';' && (!endsAtEnd(current) || /\bend\s*$/i.test(current))) {
      flush();
    } else {
      current += char;
    }
    i++;
  }
  flush();
  return statements;
}

/**
 * Runs one check against a project. Never throws: problems become results.
 * @param {Check} check
 * @param {Context} ctx
 * @returns {Promise<CheckResult>}
 */
export async function runCheck(check, ctx) {
  const { fs } = ctx;
  switch (check.type) {
    case 'manual':
      return { status: 'manual', detail: 'needs human review' };

    case 'file-exists': {
      for (const path of check.paths) {
        if (await fs.exists(path)) return pass(path);
      }
      return fail(`missing: ${check.paths.join(' or ')}`);
    }

    case 'file-named': {
      for (const dir of check.dirs) {
        const found = (await fs.walk(dir, check.names)).find((file) => check.names.includes(file.slice(file.lastIndexOf('/') + 1)));
        if (found !== undefined) return pass(found);
      }
      return fail(`no file named ${check.names.join(' or ')} in ${check.dirs.join(', ')}`);
    }

    case 'file-contains': {
      const files = await readExisting(fs, check.paths);
      if (files.length === 0) return fail(`missing: ${check.paths.join(' or ')}`);
      const regex = compile(check.pattern, check.flags);
      const hit = files.find((file) => regex.test(file.text));
      return hit ? pass(hit.path) : fail(`${files.map((f) => f.path).join(', ')} does not match /${check.pattern}/`);
    }

    case 'file-not-contains': {
      const files = await readExisting(fs, check.paths);
      const regex = compile(check.pattern, check.flags);
      const hit = files.find((file) => regex.test(file.text));
      return hit ? fail(`${hit.path} matches /${check.pattern}/`) : pass('no match');
    }

    case 'json-value': {
      // The first file that sets the key decides; a file without it (a solution-style tsconfig.json) falls through.
      /** @type {string[]} */
      const read = [];
      for (const file of check.files) {
        if (!(await fs.exists(file))) continue;
        const found = await lookup(fs, file, check.path, check.resolveExtends === true, new Set());
        if (!found.ok) return fail(found.error);
        if (found.value === undefined) {
          read.push(file);
          continue;
        }
        return matches(found.value, check.expected)
          ? pass(`${file}: ${check.path}`)
          : fail(`${file}: ${check.path} is ${JSON.stringify(found.value)}, expected ${JSON.stringify(check.expected)}`);
      }
      if (read.length === 0) return fail(`none of ${check.files.join(', ')} found`);
      return fail(`${check.path} is absent in ${read.join(', ')}, expected ${JSON.stringify(check.expected)}`);
    }

    case 'package-script': {
      const pkg = await readPackageJson(fs);
      if (pkg === null) return fail('package.json missing or invalid');
      const scripts = pkg['scripts'];
      if (!isRecord(scripts)) return fail('package.json has no scripts');
      const missing = check.scripts.filter((name) => typeof scripts[name] !== 'string');
      if (missing.length > 0) return fail(`missing scripts: ${missing.join(', ')}`);
      if (check.pattern !== undefined) {
        const regex = compile(check.pattern, undefined);
        const bad = check.scripts.filter((name) => !regex.test(String(scripts[name])));
        if (bad.length > 0) return fail(`scripts not matching /${check.pattern}/: ${bad.join(', ')}`);
      }
      return pass(check.scripts.join(', '));
    }

    case 'package-dependency': {
      const pkg = await readPackageJson(fs);
      if (pkg === null) return fail('package.json missing or invalid');
      const sections = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
      const known = new Set(sections.flatMap((section) => {
        const entry = pkg[section];
        return isRecord(entry) ? Object.keys(entry) : [];
      }));
      const missing = check.names.filter((name) => !known.has(name));
      return missing.length > 0 ? fail(`missing dependencies: ${missing.join(', ')}`) : pass(check.names.join(', '));
    }

    case 'dir-unique-prefix': {
      /** @type {Map<string, string[]>} */
      const byNumber = new Map();
      let anyDir = false;
      for (const dir of check.dirs) {
        const names = await fs.list(dir);
        if (names === null) continue;
        anyDir = true;
        for (const name of names) {
          if (!name.startsWith(check.prefix)) continue;
          const number = /^\d+/.exec(name.slice(check.prefix.length))?.[0];
          if (number === undefined) continue;
          byNumber.set(number, [...(byNumber.get(number) ?? []), `${dir}/${name}`]);
        }
      }
      if (!anyDir) return skip(`no directory of ${check.dirs.join(', ')}`);
      const duplicates = [...byNumber].filter(([, names]) => names.length > 1);
      if (duplicates.length === 0) return pass('all numbers unique');
      return fail(duplicates.map(([number, names]) => `${number}: ${names.join(', ')}`).join('; '));
    }

    case 'sql-tables-have-rls': {
      const files = (await Promise.all(check.dirs.map((dir) => fs.walk(dir, ['.sql'])))).flat();
      if (files.length === 0) return skip('no SQL files');
      /** @type {Set<string>} */
      const created = new Set();
      /** @type {Set<string>} */
      const secured = new Set();
      for (const file of files) {
        const sql = stripSqlComments((await fs.readText(file)) ?? '');
        for (const match of sql.matchAll(/create\s+(?!temp\b|temporary\b)(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/gi)) {
          if (match[1] !== undefined) created.add(tableName(match[1]));
        }
        for (const match of sql.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+enable\s+row\s+level\s+security/gi)) {
          if (match[1] !== undefined) secured.add(tableName(match[1]));
        }
      }
      const open = [...created].filter((name) => !secured.has(name)).toSorted();
      return open.length > 0 ? fail(`tables without RLS: ${open.join(', ')}`) : pass(`${created.size} tables secured`);
    }

    case 'eslint-rule': {
      // Ask about src first and walk the whole tree only when src has no file that ESLint lints.
      let anySource = false;
      for (const dir of ['src', '.']) {
        const candidates = await fs.walk(dir, SOURCE_EXTS);
        if (candidates.length === 0) continue;
        anySource = true;
        const found = await ctx.eslint.printConfig(candidates);
        if (!found.ok) {
          return error(`ESLint not available: ${firstLine(found.error)}. Install the project's dependencies (npm ci, pnpm install or yarn install) so its own ESLint can be resolved`);
        }
        if (found.value === null) continue;
        const rules = found.value.config['rules'];
        if (!isRecord(rules)) return error(`ESLint returned no rules for ${found.value.file}; make sure the ESLint config covers the source files`);
        return isEnabled(['0', 'off'], rules[check.rule])
          ? pass(`${check.rule} is on`)
          : fail(`${check.rule} is off or not configured`);
      }
      return anySource
        ? error('ESLint lints none of the source files (all ignored or not matched); make sure the ESLint config covers them')
        : skip('no source file to resolve the ESLint config for');
    }

    case 'max-lines': {
      const text = await fs.readText(check.path);
      if (text === null) return skip(`${check.path} not found`);
      const lines = text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length;
      return lines <= check.max ? pass(`${lines} lines`) : fail(`${check.path} has ${lines} lines, max ${check.max}`);
    }

    case 'repo-setting': {
      if (ctx.github === undefined) return skip('no repo named: set "repo" in baseline.json to check the repository settings');
      const live = await ctx.github.getSettings();
      if (!live.ok) {
        return error(`GitHub settings not available: ${firstLine(live.error)}. Run with a GITHUB_TOKEN that can read the repository settings`);
      }
      const actual = getPath(live.value, check.path);
      return matches(actual, check.expected)
        ? pass(`${check.path} ok`)
        : fail(`${check.path} is ${actual === undefined ? 'absent' : JSON.stringify(actual)}, expected ${JSON.stringify(check.expected)}`);
    }

    case 'repo-contains': {
      const regex = compile(check.pattern, check.flags);
      const when = check.when === undefined ? undefined : compile(check.when, check.flags);
      /** @type {string | undefined} */
      let applies;
      for (const dir of check.dirs) {
        for (const file of await fs.walk(dir, check.exts)) {
          const text = await fs.readText(file);
          if (text === null) continue;
          if (regex.test(text)) return pass(file);
          if (applies === undefined && when?.test(text) === true) applies = file;
        }
      }
      const missing = `no ${check.exts.join('/')} file in ${check.dirs.join(', ')} matches /${check.pattern}/`;
      if (when === undefined) return fail(missing);
      if (applies === undefined) return skip(`no ${check.exts.join('/')} file in ${check.dirs.join(', ')} matches /${check.when}/`);
      return fail(`${applies} matches /${check.when}/, but ${missing}`);
    }

    case 'repo-not-contains': {
      const regex = compile(check.pattern, check.flags);
      const files = await walkAll(fs, check.dirs, check.exts, check.exclude);
      if (files.length === 0) return skip(`no ${check.exts.join('/')} file in ${check.dirs.join(', ')}`);
      /** @type {string[]} */
      const findings = [];
      /** @type {string[]} */
      const unreadable = [];
      for (const file of files) {
        const text = await fs.readText(file);
        if (text === null) {
          unreadable.push(file);
          continue;
        }
        const match = regex.exec(text);
        // Only the location: the matched text can be a password or key and would end up in CI logs.
        if (match !== null) findings.push(`${file}:${lineAt(text, match.index)}`);
      }
      if (findings.length > 0) return fail(`found in ${listFindings(findings)}`);
      if (unreadable.length > 0) return error(`cannot read ${listFindings(unreadable)}; make the files readable to check them`);
      return pass(`${files.length} files searched`);
    }

    case 'ecosystem-declared': {
      for (const path of check.paths) {
        if (!(await fs.exists(path))) continue;
        return ctx.ecosystems.includes(check.ecosystem)
          ? pass(`${path} found, ${check.ecosystem} declared`)
          : fail(`${path} found, but the profile does not declare "${check.ecosystem}"; add it to ecosystems in baseline.json`);
      }
      return skip(`none of ${check.paths.join(', ')} found`);
    }

    case 'sql-statements': {
      const files = await walkAll(fs, check.dirs, ['.sql'], check.exclude);
      if (files.length === 0) return skip('no SQL files');
      const matcher = compile(check.match, check.flags);
      const required = compile(check.require, check.flags);
      let matching = 0;
      /** @type {string[]} */
      const findings = [];
      /** @type {string[]} */
      const unreadable = [];
      for (const file of files) {
        const sql = await fs.readText(file);
        if (sql === null) {
          unreadable.push(file);
          continue;
        }
        for (const statement of splitSqlStatements(sql)) {
          if (!matcher.test(statement.text)) continue;
          matching++;
          if (!required.test(statement.text)) findings.push(`${file}:${lineAt(sql, statement.start)}`);
        }
      }
      if (findings.length > 0) return fail(`statements without /${check.require}/: ${listFindings(findings)}`);
      if (unreadable.length > 0) return error(`cannot read ${listFindings(unreadable)}; make the files readable to check them`);
      return pass(`${matching} matching statements`);
    }
  }
}

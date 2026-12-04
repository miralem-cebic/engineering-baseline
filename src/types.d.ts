import type { ECOSYSTEMS, SURFACES, TOPOLOGIES } from './config.js';

export type Level = 'must' | 'should' | 'proposed';

// The lists in config.js are the single source: they validate input at run time and define these types.
export type Ecosystem = (typeof ECOSYSTEMS)[number];

export type Topology = (typeof TOPOLOGIES)[number];

/** What a hosted project serves: browser content (`web`) or only an HTTP API (`api`). ADR 0007. */
export type Surface = (typeof SURFACES)[number];

export type Result<T, E = string> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export type Expected = JsonValue | { readonly exists: true } | { readonly oneOf: readonly JsonValue[] };

export type Check =
  | { readonly type: 'manual' }
  | { readonly type: 'file-exists'; readonly paths: readonly string[] }
  /** A file with one of these exact names anywhere below `dirs` (generated folders excluded). */
  | { readonly type: 'file-named'; readonly names: readonly string[]; readonly dirs: readonly string[] }
  | {
      readonly type: 'file-contains';
      readonly paths: readonly string[];
      readonly pattern: string;
      readonly flags?: string;
    }
  | {
      readonly type: 'file-not-contains';
      readonly paths: readonly string[];
      readonly pattern: string;
      readonly flags?: string;
    }
  | {
      readonly type: 'json-value';
      readonly files: readonly string[];
      readonly path: string;
      readonly expected: Expected;
      readonly resolveExtends?: boolean;
    }
  | { readonly type: 'package-script'; readonly scripts: readonly string[]; readonly pattern?: string }
  | { readonly type: 'package-dependency'; readonly names: readonly string[] }
  | { readonly type: 'dir-unique-prefix'; readonly dirs: readonly string[]; readonly prefix: string }
  | { readonly type: 'sql-tables-have-rls'; readonly dirs: readonly string[] }
  | { readonly type: 'eslint-rule'; readonly rule: string }
  | { readonly type: 'max-lines'; readonly path: string; readonly max: number }
  | { readonly type: 'repo-setting'; readonly path: string; readonly expected: Expected }
  | {
      readonly type: 'repo-contains';
      readonly dirs: readonly string[];
      readonly exts: readonly string[];
      readonly pattern: string;
      readonly flags?: string;
      /** The check applies only when a searched file matches this expression; skipped otherwise. */
      readonly when?: string;
    }
  /** No file below `dirs` with one of `exts` matches; skipped when there is no such file. */
  | {
      readonly type: 'repo-not-contains';
      readonly dirs: readonly string[];
      readonly exts: readonly string[];
      readonly pattern: string;
      readonly flags?: string;
      /** Regular expressions over the file path; matching files (tests, fixtures) are not searched. */
      readonly exclude?: readonly string[];
    }
  /**
   * When one of `paths` exists, the project declares `ecosystem`; skipped when none exists. Keeps a project from
   * silently losing the rules of an ecosystem it uses but does not declare (ADR 0010).
   */
  | { readonly type: 'ecosystem-declared'; readonly ecosystem: Ecosystem; readonly paths: readonly string[] }
  /** Every SQL statement below `dirs` that matches `match` also matches `require`; comments do not count. */
  | {
      readonly type: 'sql-statements';
      readonly dirs: readonly string[];
      readonly match: string;
      readonly require: string;
      readonly flags?: string;
      readonly exclude?: readonly string[];
    };

export type CheckType = Check['type'];

export interface Rule {
  readonly id: string;
  readonly title: string;
  readonly rationale: string;
  readonly level: Level;
  readonly since: string;
  readonly ecosystems?: readonly Ecosystem[];
  readonly topologies?: readonly Topology[];
  readonly surfaces?: readonly Surface[];
  readonly checks: readonly Check[];
  readonly hint?: string;
}

/**
 * `skip`: the rule does not apply here (no repo named, no source file). `error`: it applies but could not be
 * evaluated (ESLint not resolvable, GitHub settings unreadable); it blocks like `fail` (ADR 0008).
 */
export type Status = 'pass' | 'fail' | 'error' | 'skip' | 'manual' | 'waived';

export interface CheckResult {
  readonly status: 'pass' | 'fail' | 'error' | 'skip' | 'manual';
  readonly detail: string;
}

export interface RuleResult {
  readonly rule: Rule;
  readonly status: Status;
  readonly details: readonly string[];
}

export interface Fs {
  readText(path: string): Promise<string | null>;
  exists(path: string): Promise<boolean>;
  list(dir: string): Promise<string[] | null>;
  walk(dir: string, exts: readonly string[]): Promise<string[]>;
}

export interface EslintPort {
  /**
   * The effective config of the first candidate that ESLint lints, skipping ignored files; `null` when it lints none
   * of them. An error means the project's ESLint itself is not usable.
   */
  printConfig(
    candidates: readonly string[],
  ): Promise<Result<{ readonly file: string; readonly config: Record<string, unknown> } | null>>;
}

export interface GithubPort {
  /** Live repository settings in the normalized shape of `normalizeSettings`. */
  getSettings(): Promise<Result<Record<string, unknown>>>;
}

export interface Context {
  readonly fs: Fs;
  readonly eslint: EslintPort;
  /** The ecosystems the project declares, in baseline.json or its fleet entry. */
  readonly ecosystems: readonly Ecosystem[];
  /** Absent when the project names no repo; repo-setting checks then skip. */
  readonly github?: GithubPort;
  readonly now: Date;
}

export interface Waiver {
  readonly rule: string;
  readonly reason: string;
  readonly expires: string;
}

export interface ProjectConfig {
  readonly baseline: string;
  readonly ecosystems: readonly Ecosystem[];
  readonly topology: Topology;
  /** Absent means `web`, the surface every project had before ADR 0007. */
  readonly surface?: Surface;
  /** `owner/name` on GitHub; enables the repo-setting checks. */
  readonly repo?: string;
  readonly waivers: readonly Waiver[];
}

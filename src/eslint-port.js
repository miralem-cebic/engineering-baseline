import { realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isRecord } from './guards.js';

/**
 * Whether a resolved file lies in the node_modules folder of root or of one of its parents: the folders Node's
 * own lookup walks. NODE_PATH and Node's global folders are outside them, so a package found there is not the
 * project's.
 * @param {string} root absolute
 * @param {string} file absolute
 * @returns {boolean}
 */
function isInstalledFor(root, file) {
  for (let dir = root; ; dir = dirname(dir)) {
    if (file.startsWith(join(dir, 'node_modules') + sep)) return true;
    if (dirname(dir) === dir) return false;
  }
}

/**
 * Asks the project's own ESLint (not ours) for the effective config of a file, so rules are judged
 * against what the project really runs.
 * @param {string} root
 * @returns {import('./types.js').EslintPort}
 */
export function createEslintPort(root) {
  // createRequire and ESLint's cwd both need an absolute path.
  const absoluteRoot = resolve(root);
  return {
    printConfig: async (candidates) => {
      try {
        const entry = createRequire(join(absoluteRoot, 'package.json')).resolve('eslint');
        // Node answers with the real path of the package, so the root is compared both as given and resolved.
        if (!isInstalledFor(absoluteRoot, entry) && !isInstalledFor(await realpath(absoluteRoot), entry)) {
          return { ok: false, error: `eslint is not installed in the project or a parent folder; ${entry} comes from NODE_PATH or a global folder` };
        }
        const mod = /** @type {unknown} */ (await import(pathToFileURL(entry).href));
        const ctor = isRecord(mod) ? mod['ESLint'] : undefined;
        if (typeof ctor !== 'function') return { ok: false, error: 'eslint module has no ESLint class' };
        const instance = /** @type {unknown} */ (Reflect.construct(ctor, [{ cwd: absoluteRoot }]));
        if (!isRecord(instance)) return { ok: false, error: 'eslint could not be instantiated' };
        /** @type {unknown} */
        const calculate = Reflect.get(instance, 'calculateConfigForFile');
        if (typeof calculate !== 'function') return { ok: false, error: 'eslint cannot calculate configs' };
        // An ignored file (generated code, build output) has no config; the next candidate may.
        for (const file of candidates) {
          /** @type {unknown} */
          const config = await Reflect.apply(calculate, instance, [file]);
          if (isRecord(config)) return { ok: true, value: { file, config } };
        }
        return { ok: true, value: null };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    },
  };
}

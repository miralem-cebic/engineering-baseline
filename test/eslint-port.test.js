import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { promisify } from 'node:util';
import { createEslintPort } from '../src/eslint-port.js';
import { isRecord } from '../src/guards.js';

const execFileAsync = promisify(execFile);

/**
 * Writes a stand-in eslint package whose every file has the given rules.
 * @param {string} dir the folder that becomes the package
 * @param {Record<string, string>} rules
 */
async function fakeEslint(dir, rules) {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'eslint', main: 'index.js' }));
  await writeFile(
    join(dir, 'index.js'),
    `exports.ESLint = class { async calculateConfigForFile() { return { rules: ${JSON.stringify(rules)} }; } };\n`,
  );
}

describe('createEslintPort', () => {
  it('resolves the effective config of this repository through its own ESLint', async () => {
    const port = createEslintPort(process.cwd());
    const result = await port.printConfig(['src/fs.js']);
    assert.equal(result.ok, true);
    assert.equal(result.value?.file, 'src/fs.js');
    const rules = result.value.config['rules'];
    assert.ok(typeof rules === 'object' && rules !== null && '@typescript-eslint/no-explicit-any' in rules);
  });

  it('accepts a relative project root', async () => {
    const result = await createEslintPort('.').printConfig(['src/fs.js']);
    assert.equal(result.ok, true);
  });

  it('skips files that ESLint ignores and answers for the first file it lints', async () => {
    // eslint.config.js of this repository ignores coverage/ and rules/generated.
    const result = await createEslintPort('.').printConfig(['coverage/a.js', 'src/fs.js']);
    assert.equal(result.ok, true);
    assert.equal(result.value?.file, 'src/fs.js');
  });

  it('answers null, not an error, when ESLint lints none of the files', async () => {
    const result = await createEslintPort('.').printConfig(['coverage/a.js']);
    assert.deepEqual(result, { ok: true, value: null });
  });

  it('returns an error value when the project has no ESLint', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'baseline-noeslint-'));
    try {
      const result = await createEslintPort(empty).printConfig(['src/a.ts']);
      assert.equal(result.ok, false);
      assert.match(result.error, /eslint/i);
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });

  it('ignores an ESLint that only NODE_PATH provides, which is not the project ESLint', async () => {
    // Node reads NODE_PATH when it starts, so the port runs in a child process with its own NODE_PATH.
    const dir = await mkdtemp(join(tmpdir(), 'baseline-nodepath-'));
    try {
      const global = join(dir, 'global');
      const project = join(dir, 'project');
      await fakeEslint(join(global, 'eslint'), { 'no-undef': 'error' });
      await mkdir(project);
      const port = new URL('../src/eslint-port.js', import.meta.url).href;
      const script = `const { createEslintPort } = await import(${JSON.stringify(port)});
process.stdout.write(JSON.stringify(await createEslintPort(process.env['PROJECT'] ?? '').printConfig(['src/a.ts'])));`;
      const { stdout } = await execFileAsync(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...process.env, NODE_PATH: global, PROJECT: project },
      });
      const result = /** @type {unknown} */ (JSON.parse(stdout));
      assert.ok(isRecord(result));
      assert.equal(result['ok'], false);
      assert.match(String(result['error']), /eslint is not installed in the project/i);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('accepts an ESLint hoisted to the node_modules of a parent folder, as in a monorepo', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'baseline-hoisted-'));
    try {
      await fakeEslint(join(dir, 'node_modules', 'eslint'), { 'no-undef': 'error' });
      const app = join(dir, 'packages', 'app');
      await mkdir(app, { recursive: true });
      const result = await createEslintPort(app).printConfig(['src/a.ts']);
      assert.deepEqual(result, { ok: true, value: { file: 'src/a.ts', config: { rules: { 'no-undef': 'error' } } } });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

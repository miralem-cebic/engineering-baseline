import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createMemoryFs, createNodeFs } from '../src/fs.js';
import { loadRegistry, selectRules } from '../src/registry.js';
import { runRules } from '../src/runner.js';

const loaded = await loadRegistry(createNodeFs(process.cwd()), 'rules/registry');
if (!loaded.ok) throw new Error(`shipped registry is invalid: ${loaded.error}`);
const registry = loaded.value;

/** @param {import('../src/types.js').Ecosystem} ecosystem @param {string} prefix */
const rulesOf = (ecosystem, prefix) =>
  selectRules(registry, { ecosystems: [ecosystem], topology: 'local-only' }).filter((rule) => rule.id.startsWith(prefix));
const rules = [...rulesOf('cpp', 'CPP-'), ...rulesOf('esphome', 'ESPH-')];

/** A project made of `templates/cpp` and `templates/esphome`, plus one source file. */
function compliantProject() {
  /** @type {Record<string, string>} */
  const files = { 'src/main.cpp': '#include <cstdio>\nint main() { char b[8]; std::snprintf(b, sizeof b, "%d", 1); }\n' };
  for (const [template, dir] of /** @type {const} */ ([['cpp', ''], ['esphome', 'esphome/']])) {
    const source = new URL(`../templates/${template}/`, import.meta.url);
    for (const name of readdirSync(source)) files[`${dir}${name}`] = readFileSync(new URL(name, source), 'utf8');
  }
  return files;
}

/**
 * @param {Record<string, string>} files
 * @returns {Promise<Map<string, string>>} rule id to status
 */
async function measure(files) {
  const ctx = {
    fs: createMemoryFs(files),
    eslint: { printConfig: () => Promise.resolve({ ok: /** @type {const} */ (false), error: 'n/a' }) },
    ecosystems: [],
  };
  const results = await runRules(rules, ctx);
  return new Map(results.map((result) => [result.rule.id, result.status]));
}

/**
 * @param {string} file
 * @param {string} from
 * @param {string} to
 */
async function measureChanged(file, from, to) {
  const files = compliantProject();
  const text = files[file];
  if (text === undefined || !text.includes(from)) assert.fail(`fixture ${file} does not contain ${from}`);
  files[file] = text.replace(from, to);
  return measure(files);
}

describe('C++ and ESPHome rules', () => {
  it('are numbered without gaps and start as proposed', () => {
    assert.deepEqual(
      rules.map((rule) => rule.id),
      ['CPP-001', 'CPP-002', 'CPP-003', 'CPP-004', ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `ESPH-00${n}`)],
    );
    assert.deepEqual([...new Set(rules.map((rule) => rule.level))], ['proposed']);
  });

  it('do not ask an ESPHome project without C++ for the C++ rules', () => {
    assert.deepEqual(rulesOf('esphome', 'CPP-'), []);
  });

  it('all pass, or need a human, for a project that follows the templates', async () => {
    const bad = [...(await measure(compliantProject()))].filter(([, status]) => status !== 'pass' && status !== 'manual');
    assert.deepEqual(bad, []);
  });

  const DEVICE = 'esphome/device.yaml';
  const COMMIT = '0000000000000000000000000000000000000000';
  /** @type {readonly (readonly [string, string, string, string])[]} */
  const violations = [
    ['CPP-001', 'run-tests.sh', ' -Werror', ''],
    ['CPP-001', 'run-tests.sh', '-Werror', '-Werror=shadow'],
    ['CPP-002', 'run-tests.sh', '-fsanitize=address,undefined', ''],
    ['CPP-003', 'src/main.cpp', 'std::snprintf(b, sizeof b,', 'std::sprintf(b,'],
    ['ESPH-001', DEVICE, '  encryption:\n    key: !secret api_key\n', '  port: 6053\n'],
    ['ESPH-002', DEVICE, '    encryption:\n      key: !secret api_key # ESPHome uses one key per device\n', ''],
    ['ESPH-003', DEVICE, '!secret wifi_password', 'hunter2'],
    ['ESPH-003', DEVICE, '!secret wifi_password', '"hunter2"'],
    ['ESPH-003', DEVICE, '!secret api_key', `${'A'.repeat(43)}=`],
    ['ESPH-004', DEVICE, '  ap:\n    password: !secret ap_password\n', '  ap:\n    ssid: Fallback\n'],
    ['ESPH-004', DEVICE, '  ap:\n    password: !secret ap_password\n', '  ap: {}\n'],
    ['ESPH-005', 'esphome/versions.conf', ':2026.11.3', ':stable'],
    ['ESPH-005', 'esphome/versions.conf', ':2026.11.3', ''],
    ['ESPH-006', DEVICE, COMMIT, 'main'],
    ['ESPH-006', DEVICE, COMMIT, 'v1.2.0'],
    ['ESPH-006', DEVICE, 'captive_portal:', 'packages:\n  base: github://owner/repo/base.yaml@main'],
    ['ESPH-007', 'esphome/build.sh', ' compile ', ' version '],
  ];
  for (const [id, file, from, to] of violations) {
    it(`${id} fails when ${file} changes ${JSON.stringify(from)} to ${JSON.stringify(to)}`, async () => {
      assert.equal((await measureChanged(file, from, to)).get(id), 'fail');
    });
  }

  it('CPP-004 fails without .clang-format', async () => {
    const files = compliantProject();
    delete files['.clang-format'];
    assert.equal((await measure(files)).get('CPP-004'), 'fail');
  });

  it('ESPH-005 fails when one image is pinned and another floats', async () => {
    const files = compliantProject();
    files['flash.sh'] = 'docker run ghcr.io/esphome/esphome:latest upload device.yaml\n';
    assert.equal((await measure(files)).get('ESPH-005'), 'fail');
  });

  /** @type {readonly (readonly [string, string, string, string])[]} */
  const accepted = [
    ['ESPH-002', DEVICE, '    encryption:\n      key: !secret api_key # ESPHome uses one key per device\n', '    password: !secret ota_password\n'],
    ['ESPH-002', DEVICE, '    encryption:\n      key: !secret api_key # ESPHome uses one key per device\n', '\n    # comment\n    password: !secret ota_password\n'],
    ['ESPH-003', DEVICE, '!secret wifi_password', '${wifi_password}'],
    ['ESPH-003', DEVICE, '!secret wifi_password', '  "!secret wifi_password"'],
    ['ESPH-004', DEVICE, '  ap:\n', '  ap:  # fallback\n    ssid: Fallback\n'],
    ['ESPH-006', DEVICE, 'captive_portal:', `packages:\n  base: github://owner/repo/base.yaml@${COMMIT}`],
  ];
  for (const [id, file, from, to] of accepted) {
    it(`${id} accepts ${JSON.stringify(to)}`, async () => {
      assert.equal((await measureChanged(file, from, to)).get(id), 'pass');
    });
  }

  it('read files with CRLF line endings the same way', async () => {
    const files = compliantProject();
    files[DEVICE] = (files[DEVICE] ?? '').replaceAll('\n', '\r\n');
    const status = await measure(files);
    for (const id of ['ESPH-001', 'ESPH-002', 'ESPH-003', 'ESPH-004', 'ESPH-006']) assert.equal(status.get(id), 'pass', id);
  });

  it('leave other YAML, secrets.yaml and the ESPHome build folder alone', async () => {
    const files = compliantProject();
    files['homeassistant/configuration.yaml'] = 'api:\nnotify:\n  - platform: smtp\n    password: example\n';
    files['esphome/secrets.yaml'] = 'wifi_password: example\n';
    files['esphome/.esphome/build/copy.yaml'] = 'esphome:\n  name: x\napi:\nota:\nwifi:\n  password: example\n';
    const bad = [...(await measure(files))].filter(([, status]) => status === 'fail');
    assert.deepEqual(bad, []);
  });

  it('do not ask a package fragment for the API key and OTA password of the device that includes it', async () => {
    const files = compliantProject();
    files['esphome/common.yaml'] = 'esphome:\n  build_flags:\n    - "-DX"\napi:\n  actions: []\nota:\n  - platform: esphome\n';
    const status = await measure(files);
    assert.equal(status.get('ESPH-001'), 'pass');
    assert.equal(status.get('ESPH-002'), 'pass');
  });

  it('answer quickly on long YAML files', async () => {
    const files = compliantProject();
    files['esphome/long.yaml'] = `esphome:\n  name: x\napi:\n${'   \n  a: b\n'.repeat(5000)}`;
    const start = performance.now();
    await measure(files);
    assert.ok(performance.now() - start < 2000);
  });
});

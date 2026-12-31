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
    // Quoted, it is no secret reference: the password is the text "!secret wifi_password".
    ['ESPH-003', DEVICE, '!secret wifi_password', '"!secret wifi_password"'],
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
    ['ESPH-003', DEVICE, '!secret wifi_password', '"${wifi_password}"'],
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

  const PINNED = 'ghcr.io/esphome/esphome:2026.11.3';
  const DIGEST = `sha256:${'a'.repeat(64)}`;
  const KEY = `${'A'.repeat(43)}=`;
  const ESPHOME = 'esphome:\n  name: x\n';
  const ACTION = 'jobs:\n  b:\n    steps:\n      - uses: esphome/build-action@v7\n        with:\n          yaml-file: d.yaml\n';
  /**
   * Whole files, for spellings that the templates do not use: rule, expected status, what it shows, files.
   * @type {readonly (readonly [string, 'pass' | 'fail', string, Record<string, string>])[]}
   */
  const spellings = [
    ['CPP-001', 'pass', 'the CMake variable on the command line', { 'b.sh': 'cmake -DCMAKE_COMPILE_WARNING_AS_ERROR=ON .' }],
    ['CPP-001', 'pass', 'the typed CMake variable', { 'b.sh': 'cmake -DCMAKE_COMPILE_WARNING_AS_ERROR:BOOL=ON .' }],
    ['CPP-001', 'pass', 'a CMake preset', { 'CMakePresets.json': '{"CMAKE_COMPILE_WARNING_AS_ERROR": "ON"}' }],
    ['CPP-001', 'pass', 'a typed CMake preset', { 'CMakePresets.json': '{"CMAKE_COMPILE_WARNING_AS_ERROR": {"type": "BOOL", "value": "ON"}}' }],
    ['CPP-001', 'fail', 'the CMake variable turned off', { 'b.sh': 'cmake -DCMAKE_COMPILE_WARNING_AS_ERROR=OFF .' }],
    ['CPP-001', 'pass', 'the MSVC option', { 'CMakeLists.txt': 'add_compile_options(/W4 /WX)' }],
    ['CPP-001', 'fail', 'the MSVC option turned off', { 'CMakeLists.txt': 'add_compile_options(/W4 /WX-)' }],
    ['CPP-001', 'fail', 'the MSVC linker option turned off', { 'CMakeLists.txt': 'add_link_options(/WX:NO)' }],
    ['CPP-001', 'pass', 'the Meson option', { 'meson.build': "project('x', 'cpp', default_options: ['werror=true'])" }],
    ['CPP-001', 'pass', 'the Meson option on the command line', { 'b.sh': 'meson setup b -Dwerror=true' }],
    ['CPP-001', 'fail', 'the Meson option turned off', { 'meson.build': "project('x', 'cpp', default_options: ['werror=false'])" }],
    ['CPP-001', 'pass', 'a Visual Studio project', { 'x.vcxproj': '<TreatWarningAsError>true</TreatWarningAsError>' }],
    ['CPP-001', 'fail', 'a Visual Studio project with the option turned off', { 'x.vcxproj': '<TreatWarningAsError>false</TreatWarningAsError>' }],
    ['CPP-002', 'pass', 'the Meson option on the command line', { 't.sh': 'meson setup b -Db_sanitize=address,undefined' }],
    ['CPP-002', 'pass', 'the Meson option in meson.build', { 'meson.build': "project('x', 'cpp', default_options: ['b_sanitize=undefined'])" }],
    ['CPP-002', 'fail', 'the Meson option turned off', { 'meson.build': "project('x', 'cpp', default_options: ['b_sanitize=none'])" }],
    ['CPP-003', 'pass', 'downloaded dependencies', { 'main.cpp': 'f();', '.pio/libdeps/x/a.c': 'strcpy(a, b);', 'managed_components/x/a.c': 'strcpy(a, b);' }],

    ['ESPH-001', 'fail', 'an empty inline api', { 'd.yaml': `${ESPHOME}api: {}\n` }],
    ['ESPH-001', 'fail', 'an inline api without encryption', { 'd.yaml': `${ESPHOME}api: {port: 6053} # encryption: later\n` }],
    ['ESPH-001', 'pass', 'an inline api with encryption', { 'd.yaml': `${ESPHOME}api: {encryption: {key: !secret k}}\n` }],
    ['ESPH-001', 'pass', 'a fragment that only names the project', { 'c.yaml': 'esphome:\n  project:\n    name: a.b\n    version: "1"\napi:\n  actions: []\n' }],
    ['ESPH-001', 'fail', 'a device whose name follows other options', { 'd.yaml': 'api:\nesphome:\n  # c\n\n  project:\n    name: a.b\n  name: x\n' }],
    ['ESPH-001', 'fail', 'a device named inline', { 'd.yaml': 'esphome: {name: x}\napi:\n' }],
    ['ESPH-001', 'fail', 'a device named inline after other options', { 'd.yaml': 'api:\nesphome: {project: {name: a.b, version: "1"}, name: x}\n' }],
    ['ESPH-001', 'pass', 'an inline fragment that only names the project', { 'c.yaml': 'esphome: {project: {version: "1", name: a.b}}\napi:\n' }],
    ['ESPH-002', 'fail', 'a device named inline', { 'd.yaml': 'esphome: {name: x}\nota:\n  - platform: esphome\n' }],

    ['ESPH-002', 'pass', 'a list that is not indented', { 'd.yaml': `${ESPHOME}ota:\n- platform: esphome\n  password: !secret p\n` }],
    ['ESPH-002', 'pass', 'a password as first key of a list that is not indented', { 'd.yaml': `${ESPHOME}ota:\n- password: !secret p\n  platform: esphome\n` }],
    ['ESPH-002', 'fail', 'a list that is not indented and has no password', { 'd.yaml': `${ESPHOME}ota:\n- platform: esphome\nweb:\n  password: !secret p\n` }],
    ['ESPH-002', 'fail', 'a password in the next YAML document', { 'd.yaml': `${ESPHOME}ota:\n- platform: esphome\n---\n- password: !secret p\n` }],
    ['ESPH-002', 'fail', 'an empty password', { 'd.yaml': `${ESPHOME}ota:\n  - platform: esphome\n    password: ""\n` }],
    ['ESPH-002', 'fail', 'a password without a value', { 'd.yaml': `${ESPHOME}ota:\n  - platform: esphome\n    password: # todo\n` }],
    ['ESPH-002', 'pass', 'an inline entry with a password', { 'd.yaml': `${ESPHOME}ota:\n  - {platform: esphome, password: !secret p}\n` }],
    ['ESPH-002', 'fail', 'an inline entry without a password', { 'd.yaml': `${ESPHOME}ota: [{platform: esphome}]\n` }],
    ['ESPH-002', 'pass', 'a fragment that only names the project', { 'c.yaml': 'esphome:\n  project:\n    name: a.b\nota:\n  - platform: esphome\n' }],

    ['ESPH-003', 'pass', 'a key that is no secret', { 'd.yaml': `${ESPHOME}binary_sensor:\n  - platform: matrix_keypad\n    key: 4\n` }],
    ['ESPH-003', 'fail', 'a literal encryption key', { 'd.yaml': `${ESPHOME}api:\n  encryption: # c\n    key: abc\n` }],
    ['ESPH-003', 'fail', 'an inline literal encryption key', { 'd.yaml': `${ESPHOME}api: {encryption: {key: "abc"}}\n` }],
    ['ESPH-003', 'fail', 'a value shaped like an encryption key', { 'd.yaml': `${ESPHOME}x:\n  y: 1\n  key: "${KEY}"\n` }],
    ['ESPH-003', 'fail', 'an inline literal password', { 'd.yaml': 'wifi:\n  ap: {ssid: F, password: hunter2}\n' }],
    ['ESPH-003', 'pass', 'inline secrets', { 'd.yaml': `${ESPHOME}api: {encryption: {key: !secret k}}\nota: [{password: !secret p}]\n`, '.gitignore': 'secrets.yaml\n' }],
    ['ESPH-003', 'fail', 'secrets.yaml that git does not ignore', { 'd.yaml': 'wifi:\n  password: !secret p\n', '.gitignore': '.esphome/\n' }],
    ['ESPH-003', 'fail', 'secrets.yaml that git is told to keep', { 'd.yaml': 'wifi:\n  password: !secret p\n', '.gitignore': '!secrets.yaml\n' }],
    ['ESPH-003', 'pass', 'secrets.yaml ignored by path', { 'd.yaml': 'wifi:\n  password: !secret p\n', '.gitignore': '.esphome/\r\n/esphome/secrets.yaml\r\n' }],
    ['ESPH-003', 'fail', 'a literal password in substitutions', { 'd.yaml': 'substitutions:\n  room: a\n  wifi_password: hunter2\nwifi:\n  password: ${wifi_password}\n' }],
    ['ESPH-003', 'fail', 'a literal key in substitutions', { 'd.yaml': 'wifi:\nsubstitutions:\n  api_key: "abc"\n' }],
    ['ESPH-003', 'pass', 'a secret in substitutions', { 'd.yaml': 'substitutions:\n  wifi_password: !secret p\nwifi:\n  password: ${wifi_password}\n', '.gitignore': 'secrets.yaml\n' }],
    ['ESPH-003', 'pass', 'an empty default and other names in substitutions', { 'd.yaml': 'substitutions:\n  wifi_password: ""\n  button_key: 4\nwifi:\n  password: ${wifi_password}\n' }],
    ['ESPH-003', 'pass', 'a password setting outside substitutions', { 'd.yaml': 'substitutions:\n  room: a\nwifi:\n  show_password: true\n' }],

    ['ESPH-004', 'fail', 'an inline hotspot without a password', { 'd.yaml': 'wifi:\n  ap: {ssid: F}\n' }],
    ['ESPH-004', 'pass', 'an inline hotspot with a password', { 'd.yaml': 'wifi:\n  ap: {ssid: F, password: !secret p}\n' }],
    ['ESPH-004', 'fail', 'an empty password', { 'd.yaml': "wifi:\n  ap:\n    password: ''\n" }],
    ['ESPH-004', 'fail', 'an empty inline password', { 'd.yaml': 'wifi:\n  ap: {password: "", ssid: F}\n' }],

    ['ESPH-005', 'pass', 'an image pinned only by digest', { Dockerfile: `FROM ghcr.io/esphome/esphome@${DIGEST}\n` }],
    ['ESPH-005', 'pass', 'a floating tag fixed by a digest', { Dockerfile: `FROM ghcr.io/esphome/esphome:stable@${DIGEST}\n` }],
    ['ESPH-005', 'fail', 'docker run with an untagged Docker Hub image', { 'a.sh': PINNED, 'b.sh': 'docker run --rm \\\n  esphome/esphome compile d.yaml\n' }],
    ['ESPH-005', 'fail', 'an untagged Docker Hub image in compose', { 'a.sh': PINNED, 'c.yml': 'services:\n  e:\n    image: esphome/esphome\n' }],
    ['ESPH-005', 'fail', 'an untagged Docker Hub base image', { 'a.sh': PINNED, Dockerfile: 'FROM esphome/esphome\n' }],
    ['ESPH-005', 'fail', 'an unpinned package', { 'a.sh': PINNED, 'b.sh': 'pip install esphome\n' }],
    ['ESPH-005', 'fail', 'a package with a minimum version', { 'a.sh': PINNED, 'b.sh': 'python3 -m pip install -U "esphome>=2026.1.0"\n' }],
    ['ESPH-005', 'pass', 'a pinned package', { 'b.sh': 'pip install esphome==2026.11.3\n' }],
    ['ESPH-005', 'pass', 'a pinned package with an extra', { 'b.sh': 'pip install "esphome[displays]==2026.11.3"\n' }],
    ['ESPH-005', 'fail', 'an unpinned package with an extra', { 'a.sh': PINNED, 'b.sh': 'pip install "esphome[displays]"\n' }],
    ['ESPH-005', 'pass', 'the name of the source repository', { 'a.sh': `${PINNED}\n# https://github.com/esphome/esphome\n`, 'w.yml': 'with:\n  repository: esphome/esphome\n' }],
    ['ESPH-005', 'pass', 'the official action with a version', { 'w.yml': `${ACTION}          version: 2026.11.3\n` }],
    ['ESPH-005', 'fail', 'the official action without a version', { 'a.sh': PINNED, 'w.yml': `${ACTION}      - uses: x/y@v1\n        with:\n          version: 2026.11.3\n` }],
    ['ESPH-005', 'fail', 'the official action with a floating version', { 'a.sh': PINNED, 'w.yml': `${ACTION}          version: latest\n` }],

    ['ESPH-006', 'fail', 'a branch in a list that is not indented', { 'd.yaml': 'external_components:\n- source:\n    type: git\n    ref: main\n' }],
    ['ESPH-006', 'fail', 'a branch in an inline source', { 'd.yaml': 'external_components:\n  - source: { type: git, url: u, ref: main }\n' }],
    ['ESPH-006', 'fail', 'a branch in an inline list', { 'd.yaml': 'external_components: [{source: {type: git, ref: main}}]\n' }],
    ['ESPH-006', 'pass', 'a commit in an inline source', { 'd.yaml': `external_components:\n- source: { type: git, url: u, ref: ${COMMIT} }\n` }],
    ['ESPH-006', 'pass', 'the address a device is adopted from', { 'd.yaml': 'dashboard_import:\n  package_import_url: github://o/r/d.yaml@main\n' }],

    ['ESPH-007', 'pass', 'a command over two lines', { 'b.sh': `docker run --rm ${PINNED} \\\n  compile d.yaml\n` }],
    ['ESPH-007', 'pass', 'a compose service', { 'c.yml': `services:\n  e:\n    image: ${PINNED}\n    volumes:\n      - .:/config\n    command: compile d.yaml\n` }],
    ['ESPH-007', 'fail', 'the command of another compose service', { 'c.yml': `services:\n  e:\n    image: ${PINNED}\n  f:\n    image: x\n    command: compile d.yaml\n` }],
    ['ESPH-007', 'pass', 'a compose service with the command first', { 'c.yml': `services:\n  e:\n    command: compile d.yaml\n    image: ${PINNED}\n` }],
    ['ESPH-007', 'fail', 'the command of the compose service before', { 'c.yml': `services:\n  f:\n    command: compile d.yaml\n    image: x\n  e:\n    image: ${PINNED}\n` }],
    ['ESPH-007', 'fail', 'a comment that mentions compiling', { 'd.yaml': '# ESPHome will compile this\nx: 1 # esphome compile d.yaml\n' }],
    ['ESPH-007', 'fail', 'a comment after another command', { 'b.sh': 'esphome config d.yaml # then compile\n' }],
  ];
  for (const [id, expected, what, files] of spellings) {
    it(`${id} ${expected === 'pass' ? 'accepts' : 'rejects'} ${what}`, async () => {
      assert.equal((await measure(files)).get(id), expected);
    });
  }

  it('ship example secrets for every secret the device template uses, so that CI can compile it', () => {
    const files = compliantProject();
    const used = [...(files[DEVICE] ?? '').matchAll(/!secret (\w+)/g)].map((match) => match[1]);
    const given = [...(files['esphome/secrets.example.yaml'] ?? '').matchAll(/^(\w+):/gm)].map((match) => match[1]);
    assert.deepEqual([...new Set(used)].toSorted(), given.toSorted());
  });

  it('answer quickly on long YAML files', async () => {
    const files = compliantProject();
    files['esphome/long.yaml'] = `esphome:\n  name: x\napi:\n${'   \n  a: b\n'.repeat(5000)}`;
    const start = performance.now();
    await measure(files);
    assert.ok(performance.now() - start < 2000);
  });
});

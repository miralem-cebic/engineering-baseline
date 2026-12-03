import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const conformance = readFileSync(new URL('../.github/workflows/conformance.yml', import.meta.url), 'utf8');

test('conformance workflow runs the CLI from a checkout, not via npx on a github: spec', () => {
  // npm 10 fails `npx github:...` with "GitFetcher requires an Arborist constructor to pack a tarball".
  const commands = conformance.split('\n').filter((line) => !line.trim().startsWith('#'));
  assert.ok(!commands.some((line) => /\bnpx\b.*github:/.test(line)), 'npx github: is used');
  assert.match(conformance, /git clone .*engineering-baseline/);
  assert.match(conformance, /git -C .* checkout .*BASELINE_REF/);
  assert.match(conformance, /node .*bin\/baseline\.js" check/);
});

test('conformance workflow runs the checker from the commit of the workflow file unless baseline-ref is set', () => {
  // Pinning `uses: ...conformance.yml@<commit>` must pin the checker too; a `main` default let both drift apart.
  const input = /baseline-ref:\n(?<body>(?: {8,}.*\n)+)/.exec(conformance)?.groups?.['body'] ?? '';
  assert.ok(input.length > 0, 'baseline-ref input is missing');
  assert.doesNotMatch(input, /default:\s*main\b/, 'baseline-ref still defaults to main');
  assert.match(input, /default:\s*''/);
  assert.match(conformance, /BASELINE_REF:\s*\$\{\{\s*inputs\.baseline-ref\s*\|\|\s*job\.workflow_sha\s*\}\}/);
});

test('conformance workflow stops when it does not know which version of the checker to run', () => {
  // job.workflow_sha is not available on GitHub Enterprise Server; falling back to main would hide the problem.
  assert.match(conformance, /if \[ -z "\$BASELINE_REF" \]; then[\s\S]*Set the baseline-ref input[\s\S]*exit 1/);
});

test('documented conformance calls pin the workflow to a commit, never to main', () => {
  const sources = ['../README.md', '../templates/ci-conformance.yml', '../.github/workflows/conformance.yml'];
  for (const path of sources) {
    const text = readFileSync(new URL(path, import.meta.url), 'utf8');
    const calls = text.match(/conformance\.yml@\S+/g) ?? [];
    assert.ok(calls.length > 0, `${path} shows no conformance.yml call`);
    for (const call of calls) assert.doesNotMatch(call, /@(main|master)\b/, `${path}: ${call}`);
  }
});

test('conformance workflow installs npm, pnpm and yarn projects from their lockfile without running scripts', () => {
  // GEN-014 accepts all three lockfiles; without node_modules the ESLint rules cannot be evaluated (ADR 0008).
  const install = /- name: Install project dependencies\n(?<body>(?: {8,}.*\n)+)/.exec(conformance)?.groups?.['body'] ?? '';
  assert.ok(install.length > 0, 'install step is missing');
  assert.match(install, /package-lock\.json[\s\S]*npm ci --ignore-scripts/);
  assert.match(install, /pnpm-lock\.yaml[\s\S]*pnpm install --frozen-lockfile --ignore-scripts/);
  assert.match(install, /yarn\.lock[\s\S]*yarn install --frozen-lockfile --ignore-scripts/, 'Yarn 1');
  // Yarn 2 knows only --skip-builds; Yarn 3 renamed it to --mode=skip-build and rejects the old flag.
  assert.match(install, /2\.\*\)[^\n]*yarn install --immutable --skip-builds/, 'Yarn 2');
  assert.match(install, /\*\)[^\n]*yarn install --immutable --mode=skip-build/, 'Yarn 3+');
  assert.match(install, /corepack enable/);
});

test('own workflows pin every action to a full commit SHA with its version in a comment (SEC-004)', () => {
  const dir = new URL('../.github/workflows/', import.meta.url);
  for (const name of readdirSync(dir).filter((file) => file.endsWith('.yml'))) {
    const steps = readFileSync(new URL(name, dir), 'utf8')
      .split('\n')
      .filter((line) => /^\s*-?\s*uses:/.test(line));
    for (const line of steps) {
      assert.match(line, /uses: [\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/, `${name}: ${line.trim()}`);
    }
  }
});

test('release workflow attaches a CycloneDX SBOM of what ships, built with npm itself (SEC-002)', () => {
  const release = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
  // Dev tooling is not part of the package; without --omit dev, npm lists it as required components.
  const generate = /npm sbom (?<flags>.*) > "(?<file>[^"]+)"/.exec(release)?.groups;
  assert.ok(generate, 'no npm sbom step');
  assert.match(generate['flags'] ?? '', /--omit dev/);
  assert.match(generate['flags'] ?? '', /--sbom-format cyclonedx/);
  assert.ok(release.includes(`gh release upload "$TAG" "${generate['file'] ?? ''}" --clobber`), 'SBOM is not attached');
});

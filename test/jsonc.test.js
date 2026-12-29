import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as fc from 'fast-check';
import { parseJsonc } from '../src/jsonc.js';

describe('parseJsonc', () => {
  it('parses plain JSON', () => {
    assert.deepEqual(parseJsonc('{"a":1,"b":[true,null]}'), { ok: true, value: { a: 1, b: [true, null] } });
  });

  it('ignores line and block comments', () => {
    const text = '{\n  // line\n  "a": 1, /* block */ "b": 2\n}';
    assert.deepEqual(parseJsonc(text), { ok: true, value: { a: 1, b: 2 } });
  });

  it('keeps comment markers inside strings', () => {
    const result = parseJsonc('{"url":"http://x/*y*/","c":"// not a comment"}');
    assert.deepEqual(result, { ok: true, value: { url: 'http://x/*y*/', c: '// not a comment' } });
  });

  it('handles escaped quotes inside strings', () => {
    assert.deepEqual(parseJsonc('{"a":"say \\"hi\\" // ok"}'), { ok: true, value: { a: 'say "hi" // ok' } });
  });

  it('accepts trailing commas', () => {
    assert.deepEqual(parseJsonc('{"a":[1,2,],}'), { ok: true, value: { a: [1, 2] } });
  });

  it('strips a byte order mark', () => {
    assert.deepEqual(parseJsonc('﻿{"a":1}'), { ok: true, value: { a: 1 } });
  });

  it('reports invalid input as an error value, not an exception', () => {
    const result = parseJsonc('{"a":');
    assert.equal(result.ok, false);
  });
});

describe('parseJsonc properties', () => {
  // Fragments that drive the comment and string scanners into their edge cases.
  const jsoncish = fc
    .array(fc.constantFrom('{', '}', '[', ']', '"', '\\', '/', '*', '//', '/*', '*/', ',', ':', '\n', ' ', '1', 'a', '\uFEFF'))
    .map((parts) => parts.join(''));

  it('never throws, whatever the input', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'binary' }), jsoncish), (text) => {
        const result = parseJsonc(text);
        assert.equal(typeof result.ok, 'boolean');
      }),
    );
  });

  it('agrees with JSON.parse on every JSON text', () => {
    fc.assert(
      fc.property(fc.json(), (text) => {
        assert.deepStrictEqual(parseJsonc(text), { ok: true, value: /** @type {unknown} */ (JSON.parse(text)) });
      }),
    );
  });

  it('reads the same value when comments and trailing commas are added', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const pretty = JSON.stringify(value, null, 2);
        // Pretty JSON has no raw newline inside a string, so every newline is between tokens.
        const decorated = `/* head "*/ ${pretty.replace(/([^[{,\s])\n(\s*[}\]])/g, '$1,\n$2').replaceAll('\n', ' // c */ "\n')}`;
        assert.deepStrictEqual(parseJsonc(decorated), { ok: true, value: /** @type {unknown} */ (JSON.parse(pretty)) });
      }),
    );
  });
});

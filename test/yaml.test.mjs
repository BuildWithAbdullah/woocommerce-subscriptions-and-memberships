import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';

import { parseYaml } from '../src/scan/yaml.mjs';

test('a nested mapping is read', () => {
  assert.deepEqual(parseYaml('a:\n  b: 1\n'), { a: { b: 1 } });
});

test('a block sequence of plain scalars is read', () => {
  assert.deepEqual(parseYaml('a:\n  - x\n  - y\n'), { a: ['x', 'y'] });
});

test('a flow sequence of plain scalars is read', () => {
  assert.deepEqual(parseYaml('node: [20.18.1, 22.23.5]\n'), { node: ['20.18.1', '22.23.5'] });
});

test('an empty flow sequence is an empty list', () => {
  assert.deepEqual(parseYaml('a: []\n'), { a: [] });
});

test('a sequence of mappings is read', () => {
  const parsed = parseYaml('steps:\n  - uses: a\n  - uses: b\n    with:\n      c: 1\n');
  assert.deepEqual(parsed, { steps: [{ uses: 'a' }, { uses: 'b', with: { c: 1 } }] });
});

test('a quoted scalar loses its quotes', () => {
  assert.deepEqual(parseYaml("a: '1.2.3'\n"), { a: '1.2.3' });
});

test('booleans and integers are coerced and a tilde is null', () => {
  assert.deepEqual(parseYaml('a: true\nb: 3\nc: ~\n'), { a: true, b: 3, c: null });
});

test('a version with two dots stays a string', () => {
  assert.deepEqual(parseYaml('a: 20.18.1\n'), { a: '20.18.1' });
});

test('a comment line is ignored', () => {
  assert.deepEqual(parseYaml('# a comment\na: 1\n'), { a: 1 });
});

test('a colon inside a flow sequence does not split the key', () => {
  assert.deepEqual(parseYaml('a: [x, y]\n'), { a: ['x', 'y'] });
});

test('an expression in braces that github uses is read as a scalar', () => {
  const parsed = parseYaml('with:\n  node-version: ${{ matrix.node }}\n');
  assert.equal(parsed.with['node-version'], '${{ matrix.node }}');
});

test('an anchor is refused rather than guessed at', () => {
  assert.throws(() => parseYaml('a: &x 1\nb: *x\n'), /anchors/);
});

test('a block scalar is refused', () => {
  assert.throws(() => parseYaml('a: |\n  one\n  two\n'), /block scalars/);
});

test('a flow mapping is refused', () => {
  assert.throws(() => parseYaml('a: { b: 1 }\n'), /flow mappings/);
});

test('a line that is neither a mapping nor a sequence item is refused', () => {
  assert.throws(() => parseYaml('just some words\n'), /neither/);
});

test('unexpected indentation is refused', () => {
  assert.throws(() => parseYaml('a: 1\n    b: 2\n'), /indentation/);
});

test('an empty document is an empty mapping', () => {
  assert.deepEqual(parseYaml(''), {});
  assert.deepEqual(parseYaml('# only a comment\n'), {});
});

test('a byte order mark does not stop the first key being read', () => {
  assert.deepEqual(parseYaml('\ufeffa: 1\n'), { a: 1 });
});

test('the repository own workflow is inside the subset', () => {
  const text = new URL('../.github/workflows/ci.yml', import.meta.url);
  const parsed = parseYaml(readFileSync(text, 'utf8'));
  assert.ok(parsed.jobs);
  assert.ok(Array.isArray(parsed.jobs.test.strategy.matrix.node));
});

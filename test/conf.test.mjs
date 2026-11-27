import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseConf, parseJsonConf, asList, durationMinutes, stripBom } from '../src/scan/conf.mjs';

test('a flat key and value is read', () => {
  assert.deepEqual(parseConf('retry.attempts = 4\n'), { 'retry.attempts': 4 });
});

test('a comment line and a blank line are skipped', () => {
  assert.deepEqual(parseConf('# a comment\n\n; another\na = 1\n'), { a: 1 });
});

test('a line with no equals sign is skipped', () => {
  assert.deepEqual(parseConf('[retry]\nattempts = 4\n'), { attempts: 4 });
});

test('a quoted value keeps its inside and loses its quotes', () => {
  assert.deepEqual(parseConf('a = "1 day"\n'), { a: '1 day' });
});

test('a boolean written as a word is read as a boolean', () => {
  assert.deepEqual(parseConf('a = true\nb = off\nc = YES\n'), { a: true, b: false, c: true });
});

test('a comma separated value is read as a list', () => {
  assert.deepEqual(parseConf('a = 1 day, 3 days\n'), { a: ['1 day', '3 days'] });
});

test('a value with an equals sign in it keeps the rest of the line', () => {
  assert.deepEqual(parseConf('a = b=c\n'), { a: 'b=c' });
});

test('an empty value is an empty string and not undefined', () => {
  assert.deepEqual(parseConf('a =\n'), { a: '' });
});

test('a byte order mark is stripped before the first key is read', () => {
  assert.deepEqual(parseConf('\ufeffa = 1\n'), { a: 1 });
  assert.equal(stripBom('\ufeffx'), 'x');
  assert.equal(stripBom('x'), 'x');
});

test('a single value where a list is allowed is a one element list', () => {
  assert.deepEqual(asList('billing'), ['billing']);
  assert.deepEqual(asList(['a', 'b']), ['a', 'b']);
});

test('a missing value is an empty list and so is an explicit null', () => {
  assert.deepEqual(asList(undefined), []);
  assert.deepEqual(asList(null), []);
});

test('a null entry inside a list is dropped rather than thrown over', () => {
  assert.deepEqual(asList(['a', null, 'b']), ['a', 'b']);
});

test('a number read as a single value is still a one element list', () => {
  assert.deepEqual(asList(301), [301]);
});

test('a duration is read in minutes', () => {
  assert.equal(durationMinutes('15 minutes'), 15);
  assert.equal(durationMinutes('2 hours'), 120);
  assert.equal(durationMinutes('1 day'), 1440);
  assert.equal(durationMinutes('1 week'), 10080);
});

test('a duration given as a bare number is minutes', () => {
  assert.equal(durationMinutes(90), 90);
});

test('a duration this reader does not evaluate is null rather than zero', () => {
  assert.equal(durationMinutes('RETRY_INTERVAL'), null);
  assert.equal(durationMinutes(''), null);
  assert.equal(durationMinutes(undefined), null);
  assert.equal(durationMinutes(Number.NaN), null);
});

test('a json configuration with a byte order mark is read', () => {
  assert.deepEqual(parseJsonConf('\ufeff{"a":1}'), { a: 1 });
});

test('a malformed json configuration throws rather than returning nothing', () => {
  assert.throws(() => parseJsonConf('{"a":1,}'));
});

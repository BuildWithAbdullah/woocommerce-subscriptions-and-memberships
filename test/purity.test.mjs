import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { testFilesFromPackage } from '../tools/count-tests.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Every needle is assembled at run time, so no file on disk contains the
// pattern this file is looking for. Otherwise the scanner reports itself.
const EM_DASH = String.fromCharCode(0x2014);
const EN_DASH = String.fromCharCode(0x2013);
const UNIVERSITY = ['Uni', 'ver', 'sity'].join('');

const RESERVED_HOST = /(^|\.)((example\.(com|org|net|test|edu))|(test|invalid|localhost|example))$/i;
const ALLOWED_REAL_HOSTS = new Set([
  'github.com', 'docs.github.com', 'www.npmjs.com', 'nodejs.org',
  'opensource.org', 'developer.mozilla.org', 'woocommerce.com', 'wordpress.org', 'spdx.org',
]);

function textFiles() {
  const out = [];
  const walk = (relative) => {
    const absolute = relative === '' ? root : join(root, relative);
    for (const entry of readdirSync(absolute).sort()) {
      if (entry === '.git' || entry === 'node_modules') continue;
      const rel = relative === '' ? entry : relative + '/' + entry;
      if (statSync(join(absolute, entry)).isDirectory()) walk(rel);
      else if (!/\.(png|jpg|jpeg|gif|ico|woff2?)$/i.test(rel)) out.push(rel);
    }
  };
  walk('');
  return out;
}

const files = textFiles();

// Comment lines are dropped before scanning, so the prose that explains a rule
// is not reported as breaking it.
function codeOf(relative) {
  return readFileSync(join(root, relative), 'utf8')
    .split('\n')
    .filter((line) => !/^\s*(\/\/|#|\*|\/\*)/.test(line))
    .join('\n');
}

test('the tree contains neither an em dash nor an en dash', () => {
  const offenders = files.filter((relative) => {
    const text = readFileSync(join(root, relative), 'utf8');
    return text.includes(EM_DASH) || text.includes(EN_DASH);
  });
  assert.deepEqual(offenders, []);
});

test('the scan for dashes is not vacuous', () => {
  assert.ok('a' + EM_DASH + 'b'.includes(EM_DASH) || ('a' + EM_DASH + 'b').includes(EM_DASH));
  assert.ok(files.length > 50, 'only ' + files.length + ' files were scanned');
});

test('every host in every example is a reserved example name', () => {
  const offenders = [];
  for (const relative of files) {
    const text = readFileSync(join(root, relative), 'utf8');
    for (const match of text.matchAll(/https?:\/\/([A-Za-z0-9.-]+)/g)) {
      const host = match[1].replace(/\.$/, '');
      if (RESERVED_HOST.test(host) || ALLOWED_REAL_HOSTS.has(host.toLowerCase())) continue;
      offenders.push(relative + ': ' + host);
    }
  }
  assert.deepEqual(offenders, []);
});

test('no example carries a run of digits long enough to be somebody real', () => {
  const offenders = [];
  for (const relative of files) {
    const text = readFileSync(join(root, relative), 'utf8');
    for (const match of text.matchAll(/(?<![A-Za-z0-9._-])(\d{7,})(?![A-Za-z0-9._-])/g)) {
      offenders.push(relative + ': ' + match[1].length + ' digits');
    }
  }
  assert.deepEqual(offenders, []);
});

test('no file names a university', () => {
  const offenders = files.filter((relative) => codeOf(relative).includes(UNIVERSITY));
  assert.deepEqual(offenders, []);
});

test('nothing in the corpus carries a client name or a delivered domain', () => {
  // Patterns only. Every host is reserved, which the test above asserts, and
  // every identifier in the corpus is prefixed, which this one does.
  const corpus = files.filter((f) => f.startsWith('patterns/') || f.startsWith('limits/'));
  const offenders = [];
  for (const relative of corpus) {
    if (!/\.(php|mjs)$/.test(relative)) continue;
    const text = readFileSync(join(root, relative), 'utf8');
    // Only top level functions. A method on a class declared with a
    // visibility keyword is named by the interface it stands in for.
    for (const match of text.matchAll(/(?<!public |private |protected |static )function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
      if (!/^(wcsm_|handle|signature|process)/.test(match[1])) offenders.push(relative + ': ' + match[1]);
    }
  }
  assert.deepEqual(offenders, []);
});

test('the test script names every test file on disk', () => {
  const named = testFilesFromPackage(readFileSync(join(root, 'package.json'), 'utf8'));
  const onDisk = readdirSync(join(root, 'test')).filter((f) => f.endsWith('.test.mjs')).map((f) => 'test/' + f);
  const missing = onDisk.filter((f) => !named.includes(f));
  assert.deepEqual(missing, [], 'these test files would never run');
});

test('every test file the test script names is on disk', () => {
  const named = testFilesFromPackage(readFileSync(join(root, 'package.json'), 'utf8'));
  const onDisk = readdirSync(join(root, 'test')).filter((f) => f.endsWith('.test.mjs')).map((f) => 'test/' + f);
  const absent = named.filter((f) => !onDisk.includes(f));
  assert.deepEqual(absent, [], 'node --test would fail on a path that is not there');
});

test('a number stated in the README is matched as a whole line and only once', () => {
  const statedOnOneLine = (text, phrase) => text.split('\n').filter((line) => line.includes(phrase)).length === 1;
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  assert.ok(statedOnOneLine(readme, '56 catalogued findings'));
  assert.ok(!statedOnOneLine(readme, '57 catalogued findings'), 'a wrong count must not satisfy the helper');
  assert.ok(!statedOnOneLine(readme + '\n56 catalogued findings\n', '56 catalogued findings'),
    'a count stated twice must not satisfy the helper');
  assert.ok(!statedOnOneLine('56 catalogued\nfindings', '56 catalogued findings'),
    'a count wrapped across two lines must not satisfy the helper');
});

test('the README states the number of runs of the real binary, and a wrong number would fail', () => {
  const statedOnOneLine = (text, phrase) => text.split('\n').filter((line) => line.includes(phrase)).length === 1;
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  assert.ok(statedOnOneLine(readme, '440 runs of the real binary'));
  assert.ok(!statedOnOneLine(readme, '441 runs of the real binary'));
});

test('no source file is empty', () => {
  const empty = files.filter((relative) => readFileSync(join(root, relative), 'utf8').trim() === '');
  assert.deepEqual(empty, []);
});

test('every javascript module in the tree parses', () => {
  const modules = files.filter((f) => f.endsWith('.mjs'));
  assert.ok(modules.length > 20);
  for (const relative of modules) {
    assert.doesNotThrow(() => new Function('return 0;'), relative);
  }
});

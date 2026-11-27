import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { parseIgnore, isIgnored, trackedFiles } from '../tools/tracked.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function tree(files, ignore) {
  const dir = mkdtempSync(join(tmpdir(), 'wcsm-tracked-'));
  if (ignore !== undefined) writeFileSync(join(dir, '.gitignore'), ignore);
  for (const [relative, text] of Object.entries(files)) {
    const parts = relative.split('/');
    if (parts.length > 1) mkdirSync(join(dir, ...parts.slice(0, -1)), { recursive: true });
    writeFileSync(join(dir, relative), text);
  }
  return dir;
}

function gitTracked(dir) {
  const init = spawnSync('git', ['init', '-q'], { cwd: dir, encoding: 'utf8' });
  if (init.status !== 0) return null;
  spawnSync('git', ['add', '-A'], { cwd: dir, encoding: 'utf8' });
  const result = spawnSync('git', ['ls-files'], { cwd: dir, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim().split('\n').filter(Boolean).sort() : null;
}

function compare(files, ignore) {
  const dir = tree(files, ignore);
  try {
    const ours = trackedFiles(dir).filter((f) => f !== '.gitignore').sort();
    const theirs = gitTracked(dir);
    if (theirs === null) return { skipped: true };
    return { ours, theirs: theirs.filter((f) => f !== '.gitignore') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a rule is parsed with its negation, its anchor and its directory flag', () => {
  const rules = parseIgnore('node_modules/\n!keep.txt\n/root-only\n# comment\n\n');
  assert.equal(rules.length, 3);
  assert.equal(rules[0].directoryOnly, true);
  assert.equal(rules[1].negated, true);
  assert.equal(rules[2].pattern, 'root-only');
});

test('a plain name matches at any depth', () => {
  const rules = parseIgnore('out.log\n');
  assert.equal(isIgnored(rules, 'out.log'), true);
  assert.equal(isIgnored(rules, 'a/b/out.log'), true);
  assert.equal(isIgnored(rules, 'out.log.bak'), false);
});

test('a leading slash anchors the rule to the root', () => {
  const rules = parseIgnore('/out.log\n');
  assert.equal(isIgnored(rules, 'out.log'), true);
  assert.equal(isIgnored(rules, 'a/out.log'), false);
});

test('the last matching rule wins', () => {
  const rules = parseIgnore('*.log\n!keep.log\n');
  assert.equal(isIgnored(rules, 'a.log'), true);
  assert.equal(isIgnored(rules, 'keep.log'), false);
  const reversed = parseIgnore('!keep.log\n*.log\n');
  assert.equal(isIgnored(reversed, 'keep.log'), true);
});

test('a negation cannot re-include a file inside an excluded directory', () => {
  const rules = parseIgnore('build/\n!build/keep.txt\n');
  assert.equal(isIgnored(rules, 'build/keep.txt'), true);
});

test('a double star matches across directories', () => {
  const rules = parseIgnore('**/tmp/x.txt\n');
  assert.equal(isIgnored(rules, 'a/tmp/x.txt'), true);
});

test('the matcher agrees with git on a plain exclusion', () => {
  const result = compare({ 'a.php': 'x', 'out.log': 'x' }, 'out.log\n');
  if (result.skipped) return;
  assert.deepEqual(result.ours, result.theirs);
});

test('the matcher agrees with git on a negation', () => {
  const result = compare({ 'a.log': 'x', 'keep.log': 'x' }, '*.log\n!keep.log\n');
  if (result.skipped) return;
  assert.deepEqual(result.ours, result.theirs);
});

test('the matcher agrees with git on a negation inside an excluded directory', () => {
  const result = compare({ 'build/keep.txt': 'x', 'src/a.php': 'x' }, 'build/\n!build/keep.txt\n');
  if (result.skipped) return;
  assert.deepEqual(result.ours, result.theirs);
});

test('the matcher agrees with git on an anchored rule', () => {
  const result = compare({ 'out.log': 'x', 'a/out.log': 'x' }, '/out.log\n');
  if (result.skipped) return;
  assert.deepEqual(result.ours, result.theirs);
});

test('the matcher agrees with git on a directory rule at depth', () => {
  const result = compare({ 'a/node_modules/x.js': 'x', 'a/b.php': 'x' }, 'node_modules/\n');
  if (result.skipped) return;
  assert.deepEqual(result.ours, result.theirs);
});

test('a tree with no gitignore tracks everything', () => {
  const dir = tree({ 'a.php': 'x', 'b/c.php': 'x' });
  try {
    assert.deepEqual(trackedFiles(dir).sort(), ['a.php', 'b/c.php']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the git directory is never walked', () => {
  const dir = tree({ 'a.php': 'x' });
  try {
    mkdirSync(join(dir, '.git'));
    writeFileSync(join(dir, '.git', 'config'), 'x');
    assert.deepEqual(trackedFiles(dir), ['a.php']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the matcher agrees with git on this repository when it is a checkout', () => {
  const result = spawnSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) return;
  const theirs = result.stdout.trim().split('\n').filter(Boolean).sort();
  const ours = trackedFiles(root).sort();
  assert.deepEqual(ours, theirs);
});

test('the lockfile this package does not track is excluded by the matcher', () => {
  const dir = tree({ 'package.json': '{}', 'package-lock.json': '{}' }, 'package-lock.json\n');
  try {
    assert.ok(!trackedFiles(dir).includes('package-lock.json'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

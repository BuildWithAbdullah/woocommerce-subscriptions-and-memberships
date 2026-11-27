import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, symlinkSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { measure, check, BRANCH_BUDGET, LINE_BUDGET } from '../tools/entry-thin.mjs';
import { expectedExitCode, casesFrom, runCases, withSymlink } from '../tools/exit-codes.mjs';
import { pairs } from '../patterns/manifest.mjs';
import { limits } from '../limits/manifest.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = readFileSync(join(root, 'bin/wcsm-check.mjs'), 'utf8');

test('the entry point carries no decisions', () => {
  const result = check(entry);
  assert.deepEqual(result.problems, []);
});

test('the branch budget equals the measurement, so it has no headroom', () => {
  assert.equal(measure(entry).branches, BRANCH_BUDGET);
});

test('the line budget leaves no more than three lines of slack', () => {
  const lines = measure(entry).lines;
  assert.ok(LINE_BUDGET - lines <= 3, 'the slack is ' + (LINE_BUDGET - lines) + ' lines');
  assert.ok(lines <= LINE_BUDGET);
});

test('adding a branch to the entry point is caught', () => {
  const tampered = entry.replace('if (invokedDirectly) {', 'if (invokedDirectly && process.argv.length > 1) {');
  assert.notEqual(tampered, entry);
  assert.ok(check(tampered).problems.length > 0);
});

test('moving a decision into the entry point is caught by the marker scan', () => {
  const tampered = entry.replace('if (invokedDirectly) {', "if (process.argv.includes('--help')) { }\nif (invokedDirectly) {");
  const problems = check(tampered).problems.join(' ');
  assert.match(problems, /decision marker/);
});

test('a decision marker written only in a comment is not reported', () => {
  const tampered = entry.replace('#!/usr/bin/env node', '#!/usr/bin/env node\n// This file must not use .includes( or switch.');
  assert.deepEqual(check(tampered).problems, []);
});

test('the main module guard is spelled the same way in every guarded file', () => {
  const needle = ['pathToFileURL(', 'realpathSync(', 'process.argv[1]', ')).href === import.meta.url'].join('');
  const guarded = ['bin/wcsm-check.mjs', 'tools/count-tests.mjs', 'tools/tracked.mjs', 'tools/exit-codes.mjs',
    'tools/entry-thin.mjs', 'tools/engines-refusal.mjs', 'tools/gen-docs.mjs', 'tools/verify.mjs'];
  for (const relative of guarded) {
    assert.ok(readFileSync(join(root, relative), 'utf8').includes(needle), relative);
  }
});

test('the exit code expected for a set is derived from the severities in it', () => {
  assert.equal(expectedExitCode([]), 0);
  assert.equal(expectedExitCode(['a@notice']), 1);
  assert.equal(expectedExitCode(['a@warning']), 1);
  assert.equal(expectedExitCode(['a@warning', 'b@error']), 2);
  assert.equal(expectedExitCode(['a@error']), 2);
});

test('a severity the catalogue does not know is refused rather than mapped to a code', () => {
  assert.throws(() => expectedExitCode(['a@critical']), /unknown severity/);
});

test('the binary agrees with the manifest on one artefact, by path', () => {
  const pair = pairs.find((p) => p.expect.some((t) => t.endsWith('@error')));
  const report = runCases({
    root,
    cases: [{ file: 'patterns/' + pair.before, tokens: pair.expect, why: pair.slug }],
    binaries: ['bin/wcsm-check.mjs'],
    nodeBinary: process.execPath,
  });
  assert.deepEqual(report.failures, []);
  assert.equal(report.runs, 2);
});

test('the binary agrees with the manifest on one artefact through a symlink', () => {
  const pair = pairs[0];
  const report = withSymlink(root, 'bin/wcsm-check.mjs', (link) => runCases({
    root,
    cases: [{ file: 'patterns/' + pair.before, tokens: pair.expect, why: pair.slug }],
    binaries: [link],
    nodeBinary: process.execPath,
  }));
  assert.deepEqual(report.failures, []);
});

test('the comparison against the binary is not vacuous: a wrong declared set fails it', () => {
  const pair = pairs[0];
  const report = runCases({
    root,
    cases: [{ file: 'patterns/' + pair.before, tokens: ['a-finding-that-does-not-exist@error'], why: 'deliberately wrong' }],
    binaries: ['bin/wcsm-check.mjs'],
    nodeBinary: process.execPath,
  });
  assert.ok(report.failures.length > 0, 'a deliberately wrong declared set was accepted');
});

test('every corpus artefact is a case, and both halves of every pair are cases', () => {
  const cases = casesFrom({ pairs, limits });
  assert.equal(cases.length, pairs.length * 2 + limits.filter((l) => l.evidence === 'corpus').length * 2);
});

test('the installed binary prints something and does not exit zero on a failing file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wcsm-install-'));
  try {
    const link = join(dir, 'wcsm-check');
    symlinkSync(realpathSync(join(root, 'bin/wcsm-check.mjs')), link);
    const target = join(dir, 'a.php');
    writeFileSync(target, "<?php\nfunction f( $id ) { wp_update_post( array( 'ID' => $id, 'post_status' => 'wc-active' ) ); }\n");
    const result = spawnSync(process.execPath, [link, target], { encoding: 'utf8' });
    assert.equal(result.status, 2);
    assert.match(result.stdout, /status-written-without-transition/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the binary prints the usage and exits zero for help, through a symlink', () => {
  const result = withSymlink(root, 'bin/wcsm-check.mjs', (link) =>
    spawnSync(process.execPath, [link, '--help'], { encoding: 'utf8' }));
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage: wcsm-check/);
});

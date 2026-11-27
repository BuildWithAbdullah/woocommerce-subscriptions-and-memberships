#!/usr/bin/env node
// The test count, read from the structured event stream rather than from
// reporter text.
//
// The same suite printed `# tests 264` on one Node version and
// `info tests 264` on another, so parsing reporter output is not a stable way
// to get a number the README states. The event stream is version dependent
// too, in which events carry which fields. What is present on every version is
// the per test event, so this counts those and drops the ones that describe a
// suite rather than a test.
//
// This file is both the reporter and the thing that spawns it. Its default
// export is the reporter; running it spawns `node --test` with itself as the
// reporter and prints the counts.

import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export default async function* countingReporter(source) {
  let pass = 0;
  let fail = 0;
  for await (const event of source) {
    const details = event.data && event.data.details;
    if (details && details.type === 'suite') continue;
    if (event.type === 'test:pass') pass += 1;
    else if (event.type === 'test:fail') fail += 1;
  }
  yield JSON.stringify({ pass, fail, total: pass + fail }) + '\n';
}

// The cheap way to get the test file list is to read it out of the test
// script, so a new test file cannot be written and silently never run.
export function testFilesFromPackage(packageJsonText) {
  const pkg = JSON.parse(packageJsonText);
  const script = (pkg.scripts && pkg.scripts.test) || '';
  return script
    .split(/\s+/)
    .filter((part) => part.endsWith('.test.mjs'));
}

export function parseCounts(stdout) {
  const lines = stdout.trim().split('\n').filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      const parsed = JSON.parse(lines[i]);
      if (typeof parsed.total === 'number') return parsed;
    } catch {
      // Not the counts line.
    }
  }
  return null;
}

export function runSuite({ root, nodeBinary }) {
  const files = testFilesFromPackage(readFileSync(root + '/package.json', 'utf8'));
  const result = spawnSync(
    nodeBinary,
    ['--test', '--test-reporter=' + root + '/tools/count-tests.mjs', ...files],
    { cwd: root, encoding: 'utf8' }
  );
  const counts = parseCounts(result.stdout || '');
  return { counts, status: result.status, stderr: result.stderr, files };
}

const invokedDirectly = (() => {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  const root = process.argv[2] || process.cwd();
  const { counts, status, stderr, files } = runSuite({ root, nodeBinary: process.execPath });
  if (!counts) {
    process.stderr.write('count-tests: no counts in the reporter output\n' + stderr);
    process.exitCode = 1;
  } else {
    process.stdout.write(JSON.stringify({ ...counts, files: files.length, suiteStatus: status }) + '\n');
    // Never quote a count from a red run. A reporter counts a file that fails
    // to load as one test, which is safe only because the failure count is
    // then non-zero.
    process.exitCode = counts.fail === 0 && status === 0 ? 0 : 1;
  }
}

#!/usr/bin/env node
// The entry point is wiring, and this fails the build if a decision moves back
// into it.
//
// A file that is only `node --check`ed has no coverage at all, and the entry
// point is where that bites: it is the one file that cannot be imported without
// running. So every decision lives in src/cli.mjs, which takes its arguments,
// its streams, its filesystem and its work function as parameters, and the
// entry point does nothing but hand those over.
//
// The branch budget has no headroom. It is the measured figure, and a test
// asserts the budget equals the measurement, so nobody can quietly raise it.

import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { mask, maskComments } from '../src/scan/mask.mjs';

export const BRANCH_BUDGET = 3;
export const LINE_BUDGET = 26;

// Decision markers. A scanner over source assembles its needles at run time so
// that no file on disk contains the pattern it is looking for, and reads a copy
// with comments dropped so it cannot report the prose that explains it.
const MARKERS = [
  ['s', 'w', 'i', 't', 'c', 'h'],
  ['f', 'o', 'r', ' ', '('],
  ['w', 'h', 'i', 'l', 'e', ' ', '('],
  ['.', 'i', 'n', 'c', 'l', 'u', 'd', 'e', 's', '('],
  ['.', 's', 't', 'a', 'r', 't', 's', 'W', 'i', 't', 'h', '('],
  ['p', 'r', 'o', 'c', 'e', 's', 's', '.', 'e', 'x', 'i', 't', '('],
];

export function measure(source) {
  const code = maskComments(source, 'js');
  const masked = mask(source, 'js');
  const branches = (masked.match(/\bif\s*\(|\bcatch\s*(\(|\{)|\?\?|\?[^.]|&&|\|\|/g) || []).length;
  const lines = code.split('\n').filter((line) => line.trim() !== '').length;
  const found = [];
  for (const parts of MARKERS) {
    const needle = parts.join('');
    if (masked.includes(needle)) found.push(needle);
  }
  return { branches, lines, markers: found };
}

export function check(source) {
  const { branches, lines, markers } = measure(source);
  const problems = [];
  if (branches > BRANCH_BUDGET) {
    problems.push('the entry point has ' + branches + ' branches and the budget is ' + BRANCH_BUDGET);
  }
  if (lines > LINE_BUDGET) {
    problems.push('the entry point has ' + lines + ' code lines and the budget is ' + LINE_BUDGET);
  }
  for (const marker of markers) {
    problems.push('the entry point contains a decision marker: ' + marker);
  }
  return { branches, lines, markers, problems };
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
  const source = readFileSync(root + '/bin/wcsm-check.mjs', 'utf8');
  const result = check(source);
  process.stdout.write(JSON.stringify(result) + '\n');
  process.exitCode = result.problems.length === 0 ? 0 : 1;
}

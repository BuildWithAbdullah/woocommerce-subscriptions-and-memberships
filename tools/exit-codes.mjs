#!/usr/bin/env node
// Run the thing, not only its tests.
//
// This spawns the real binary over every artefact in the corpus and compares
// the exit code it returns against the code DERIVED from the manifest and the
// severity table. The expected code is not a list kept in this file, because a
// list kept here would have to be edited every time an artefact changed and
// would then be asserting whatever it was last edited to.
//
// Every artefact is run four ways: by path and through a symlink, in text and
// in json output mode. The symlink matters because npm installs a bin as a
// symlink and Node resolves a module path to its realpath, which is where the
// main module guard goes wrong.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { SEVERITIES } from '../src/catalogue.mjs';

// 0 nothing found, 1 warnings or notices only, 2 at least one error.
export function expectedExitCode(tokens) {
  if (tokens.length === 0) return 0;
  const severities = tokens.map((t) => t.split('@')[1]);
  for (const severity of severities) {
    if (!SEVERITIES.includes(severity)) {
      throw new Error('unknown severity in a declared token: ' + severity);
    }
  }
  return severities.includes('error') ? 2 : 1;
}

export function casesFrom({ pairs, limits }) {
  const cases = [];
  for (const pair of pairs) {
    cases.push({ file: 'patterns/' + pair.before, tokens: pair.expect, why: pair.slug + ' before' });
    cases.push({ file: 'patterns/' + pair.after, tokens: pair.residual, why: pair.slug + ' after' });
  }
  for (const limit of limits) {
    if (limit.evidence !== 'corpus') continue;
    cases.push({ file: 'limits/' + limit.blind, tokens: limit.blindExpect, why: limit.slug + ' blind' });
    cases.push({ file: 'limits/' + limit.contrast, tokens: limit.contrastExpect, why: limit.slug + ' contrast' });
  }
  return cases;
}

export function runCases({ root, cases, binaries, nodeBinary }) {
  const failures = [];
  let runs = 0;
  for (const testCase of cases) {
    const expected = expectedExitCode(testCase.tokens);
    for (const binary of binaries) {
      for (const format of ['text', 'json']) {
        const result = spawnSync(nodeBinary, [binary, '--format=' + format, testCase.file], { cwd: root, encoding: 'utf8' });
        runs += 1;
        if (result.status !== expected) {
          failures.push({
            file: testCase.file,
            why: testCase.why,
            binary,
            format,
            expected,
            actual: result.status,
            stderr: (result.stderr || '').slice(0, 400),
          });
        }
        if (format === 'json' && result.status !== 3) {
          let parsed = null;
          try {
            parsed = JSON.parse(result.stdout);
          } catch {
            failures.push({ file: testCase.file, why: testCase.why, binary, format, error: 'json output did not parse' });
          }
          if (parsed) {
            const produced = [...new Set(parsed.findings.map((f) => f.id + '@' + f.severity))].sort();
            const declared = [...testCase.tokens].sort();
            if (produced.join('|') !== declared.join('|')) {
              failures.push({
                file: testCase.file,
                why: testCase.why,
                binary,
                format,
                error: 'the binary produced a different set from the manifest',
                produced,
                declared,
              });
            }
          }
        }
      }
    }
  }
  return { runs, failures };
}

export function withSymlink(root, relativeBinary, body) {
  const dir = mkdtempSync(join(tmpdir(), 'wcsm-bin-'));
  const link = join(dir, 'wcsm-check');
  symlinkSync(realpathSync(join(root, relativeBinary)), link);
  try {
    return body(link);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
  const { pairs } = await import(pathToFileURL(root + '/patterns/manifest.mjs').href);
  const { limits } = await import(pathToFileURL(root + '/limits/manifest.mjs').href);
  const cases = casesFrom({ pairs, limits });
  const report = withSymlink(root, 'bin/wcsm-check.mjs', (link) =>
    runCases({ root, cases, binaries: ['bin/wcsm-check.mjs', link], nodeBinary: process.execPath }));
  process.stdout.write(JSON.stringify({ cases: cases.length, runs: report.runs, failures: report.failures.length }) + '\n');
  for (const failure of report.failures.slice(0, 20)) {
    process.stdout.write(JSON.stringify(failure) + '\n');
  }
  process.exitCode = report.failures.length === 0 ? 0 : 1;
}

#!/usr/bin/env node
// The refusal half of the engines floor.
//
// An engines floor that nothing enforces is a comment. Testing it by
// installing AT the floor passes whether or not the floor does anything, so
// this tests it the other way round: it raises the floor beyond the running
// runtime in a copy of the manifest and requires npm to refuse. Then it puts
// the real floor back and requires npm not to refuse, so the test cannot pass
// by refusing everything.
//
// This lives in a script rather than inline in the workflow because a multi
// line shell step needs a YAML block scalar, and the workflow has to stay
// inside the subset this repository own YAML reader handles for the matrix
// claim to be able to read it.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function floorFrom(packageJsonText) {
  const pkg = JSON.parse(packageJsonText);
  return pkg.engines && pkg.engines.node;
}

// An engines floor has to name an exact version, and the operator stays. A
// bare major is not a tested promise, because setup-node resolves it to the
// newest release of that line, and an exact value with no operator is a pin
// rather than a floor.
export function floorIsExactWithOperator(value) {
  return typeof value === 'string' && /^>=\d+\.\d+\.\d+$/.test(value);
}

function attemptInstall(dir) {
  const result = spawnSync('npm', ['install', '--engine-strict', '--no-audit', '--no-fund', '--package-lock-only'], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, npm_config_engine_strict: 'true' },
  });
  return { status: result.status, output: (result.stdout || '') + (result.stderr || '') };
}

export function testRefusal({ root }) {
  const packageJsonText = readFileSync(join(root, 'package.json'), 'utf8');
  const pkg = JSON.parse(packageJsonText);
  const dir = mkdtempSync(join(tmpdir(), 'wcsm-engines-'));
  try {
    writeFileSync(join(dir, '.npmrc'), 'engine-strict=true\n');

    const raised = { ...pkg, engines: { node: '>=99.0.0' } };
    writeFileSync(join(dir, 'package.json'), JSON.stringify(raised, null, 2));
    const refused = attemptInstall(dir);

    writeFileSync(join(dir, 'package.json'), packageJsonText);
    const accepted = attemptInstall(dir);

    return {
      floor: pkg.engines.node,
      refusedRaisedFloor: refused.status !== 0 && /EBADENGINE|engine|unsupported/i.test(refused.output),
      acceptedRealFloor: accepted.status === 0,
      raisedOutput: refused.output.slice(0, 300),
      realOutput: accepted.output.slice(0, 300),
    };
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
  const result = testRefusal({ root });
  const ok = result.refusedRaisedFloor && result.acceptedRealFloor && floorIsExactWithOperator(result.floor);
  process.stdout.write(JSON.stringify({
    floor: result.floor,
    exactWithOperator: floorIsExactWithOperator(result.floor),
    refusedRaisedFloor: result.refusedRaisedFloor,
    acceptedRealFloor: result.acceptedRealFloor,
  }) + '\n');
  if (!ok) {
    process.stdout.write('raised: ' + result.raisedOutput + '\n');
    process.stdout.write('real: ' + result.realOutput + '\n');
  }
  process.exitCode = ok ? 0 : 1;
}

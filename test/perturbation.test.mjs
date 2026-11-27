import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { perturbations, copyTree } from '../tools/perturb.mjs';
import { claims, verify } from '../tools/verify.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Every claim has to be proved non-vacuous individually. For each change:
// copy the tree, run the ONE matching claim against the unchanged copy where
// it must pass, and against the perturbed copy where it must fail. A claim
// that passes on both is checking nothing.
const pristine = mkdtempSync(join(tmpdir(), 'wcsm-pristine-'));
copyTree(root, pristine);

after(() => rmSync(pristine, { recursive: true, force: true }));

test('every perturbation names a claim that exists', () => {
  const ids = new Set(claims.map((c) => c.id));
  for (const perturbation of perturbations) {
    assert.ok(ids.has(perturbation.claim), perturbation.id + ' names ' + perturbation.claim);
  }
});

test('every perturbation id is unique', () => {
  const ids = perturbations.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('there are sixty two perturbations', () => {
  assert.equal(perturbations.length, 62);
});

for (const perturbation of perturbations) {
  test('the claim ' + perturbation.claim + ' is broken by ' + perturbation.id, async () => {
    const before_ = await verify(pristine, { only: [perturbation.claim] });
    assert.equal(before_.total, 1, 'the claim was not found');
    assert.ok(before_.results[0].ok,
      'the claim does not even hold on an unchanged copy: ' + before_.results[0].detail);

    const perturbed = mkdtempSync(join(tmpdir(), 'wcsm-perturbed-'));
    try {
      copyTree(root, perturbed);
      perturbation.apply(perturbed);
      const after_ = await verify(perturbed, { only: [perturbation.claim] });
      assert.equal(after_.total, 1);
      assert.equal(after_.results[0].ok, false,
        'the perturbation changed the tree and the claim still passed, so the claim is checking nothing: '
        + after_.results[0].detail);
    } finally {
      rmSync(perturbed, { recursive: true, force: true });
    }
  });
}

test('the copy filters on the basename, so the workflow directory is copied', async () => {
  const copy = mkdtempSync(join(tmpdir(), 'wcsm-copy-'));
  try {
    copyTree(root, copy);
    const { existsSync } = await import('node:fs');
    assert.ok(existsSync(join(copy, '.github/workflows/ci.yml')), 'a substring filter over the path would have dropped this');
    assert.ok(existsSync(join(copy, '.gitignore')), 'and this');
    assert.ok(!existsSync(join(copy, 'node_modules')));
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test('a perturbation that changes nothing is an error rather than a pass', () => {
  const copy = mkdtempSync(join(tmpdir(), 'wcsm-noop-'));
  try {
    copyTree(root, copy);
    const noop = { apply: (r) => {
      const { readFileSync, writeFileSync } = require('node:fs');
      void readFileSync; void writeFileSync; void r;
    } };
    void noop;
    // The helper inside perturb.mjs throws when its replacement changes
    // nothing, which is what stops a perturbation quietly becoming a no-op.
    const target = perturbations.find((p) => p.id === 'turn-the-engines-floor-into-a-bare-major');
    target.apply(copy);
    assert.throws(() => target.apply(copy), /changed nothing|not found/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

void before;

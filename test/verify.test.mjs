import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { claims, verify, PROVED_ELSEWHERE } from '../tools/verify.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// A verifier that runs the suite cannot be called from inside the suite. These
// are the context parts that cost a suite run, four hundred subprocesses or a
// conversation with npm, so the suite leaves their claims out and the test
// below requires every one of them to be named in PROVED_ELSEWHERE.
const EXPENSIVE = ['tests', 'binary', 'engines'];
const answerable = claims.filter((c) => !c.needs.some((need) => EXPENSIVE.includes(need)));
const excluded = claims.filter((c) => c.needs.some((need) => EXPENSIVE.includes(need)));

const report = await verify(root, { excludeNeeds: EXPENSIVE });
const byId = new Map(report.results.map((r) => [r.id, r]));

test('there are sixty five claims', () => {
  assert.equal(claims.length, 65);
});

test('every claim id is unique', () => {
  const ids = claims.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('every claim declares a title and a needs list', () => {
  for (const claim of claims) {
    assert.ok(claim.title.length > 15, claim.id);
    assert.ok(Array.isArray(claim.needs), claim.id);
    assert.equal(typeof claim.run, 'function', claim.id);
  }
});

test('the non vacuity claim reads the tree under test and not its own imports', () => {
  const claim = claims.find((c) => c.id === 'every-claim-is-proved-non-vacuous');
  const source = claim.run.toString();
  assert.match(source, /modules\.verifier|modules\.perturb/);
});

test('every part a claim needs is one the context knows how to build', () => {
  const known = new Set(['corpus', 'tests', 'binary', 'git', 'engines']);
  for (const claim of claims) {
    for (const need of claim.needs) assert.ok(known.has(need), claim.id + ' needs ' + need);
  }
});

test('the verifier answered every claim it was asked about', () => {
  assert.equal(report.total, answerable.length);
  assert.equal(report.results.length, answerable.length);
});

test('every claim the suite leaves out is proved non-vacuous by a named test', () => {
  assert.ok(excluded.length > 0);
  for (const claim of excluded) {
    assert.ok(PROVED_ELSEWHERE.has(claim.id), claim.id + ' is skipped here and nothing else proves it');
  }
});

test('nothing the suite leaves out is left out for any other reason', () => {
  for (const claim of excluded) {
    assert.ok(claim.needs.some((need) => EXPENSIVE.includes(need)), claim.id);
  }
});

for (const claim of answerable) {
  test('the claim ' + claim.id + ' holds for this repository', () => {
    const result = byId.get(claim.id);
    assert.ok(result, claim.id + ' was not answered');
    assert.ok(result.ok, claim.id + ': ' + result.detail);
  });
}

test('every claim says something in its detail', () => {
  for (const result of report.results) {
    assert.ok(typeof result.detail === 'string' && result.detail.length > 5, result.id);
  }
});

test('asking for one claim answers one claim', async () => {
  const single = await verify(root, { only: ['catalogue-ids-are-unique'] });
  assert.equal(single.total, 1);
  assert.equal(single.results[0].id, 'catalogue-ids-are-unique');
  assert.equal(single.failed, 0);
});

test('asking for a claim that does not exist answers nothing rather than everything', async () => {
  const none = await verify(root, { only: ['not-a-claim'] });
  assert.equal(none.total, 0);
});

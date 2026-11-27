import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { auditText, tokensOf, kindFor, INPUT_KINDS } from '../src/audit.mjs';
import { pairs } from '../patterns/manifest.mjs';
import { findings, areaOf } from '../src/catalogue.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function tokensFor(relative) {
  const result = auditText(relative, readFileSync(join(root, relative), 'utf8'));
  assert.ok(!result.failed, relative + ': ' + result.failed);
  assert.ok(!result.unreadable, relative + ': ' + result.unreadable);
  assert.ok(!result.skipped, relative + ' was skipped, so nothing is being asserted about it');
  return [...tokensOf(result.findings)].sort();
}

// Exact set equality in both directions. An inclusion only assertion hides
// every false positive the corpus triggers, by construction, so the comparison
// below is deliberately deepEqual over sorted sets and never a containment
// test. The two tests at the bottom of this file assert that it is.
function assertExactSet(relative, declared) {
  assert.deepEqual(tokensFor(relative), [...declared].sort(),
    relative + ' did not produce exactly its declared set');
}

for (const pair of pairs) {
  test('the failing artefact of ' + pair.slug + ' produces exactly its declared set', () => {
    assertExactSet('patterns/' + pair.before, pair.expect);
  });

  test('the corrected artefact of ' + pair.slug + ' produces exactly its declared residual', () => {
    assertExactSet('patterns/' + pair.after, pair.residual);
  });
}

test('every pattern file on disk is named by the manifest', () => {
  const named = new Set(pairs.flatMap((p) => [p.before, p.after]));
  const onDisk = readdirSync(join(root, 'patterns')).filter((f) => f !== 'manifest.mjs');
  const orphans = onDisk.filter((f) => !named.has(f));
  assert.deepEqual(orphans, [], 'these files are in patterns and nothing asserts anything about them');
});

test('every file the manifest names is on disk', () => {
  for (const pair of pairs) {
    assert.ok(existsSync(join(root, 'patterns', pair.before)), pair.before);
    assert.ok(existsSync(join(root, 'patterns', pair.after)), pair.after);
  }
});

test('there are forty one pairs', () => {
  assert.equal(pairs.length, 41);
});

test('every finding in the catalogue is reached by a pair', () => {
  const reached = new Set(pairs.flatMap((p) => p.expect.map((t) => t.split('@')[0])));
  const missed = findings.filter((f) => !reached.has(f.id)).map((f) => f.id);
  assert.deepEqual(missed, []);
});

test('every pair declares the area of the findings it reaches', () => {
  for (const pair of pairs) {
    const areas = new Set(pair.expect.map((t) => areaOf(t.split('@')[0])));
    assert.ok(areas.has(pair.area), pair.slug + ' says ' + pair.area);
  }
});

test('every pair reaches a token no other pair reaches, or says why not', () => {
  const counts = new Map();
  for (const pair of pairs) {
    for (const token of pair.expect) counts.set(token, (counts.get(token) || 0) + 1);
  }
  for (const pair of pairs) {
    const unique = pair.expect.some((t) => counts.get(t) === 1);
    assert.ok(unique || typeof pair.uniquenessExempt === 'string',
      pair.slug + ' reaches nothing of its own and gives no reason');
  }
});

test('the only pair exempt from the uniqueness rule is the one that says why', () => {
  const exempt = pairs.filter((p) => p.uniquenessExempt);
  assert.equal(exempt.length, 1);
  assert.ok(exempt[0].uniquenessExempt.length > 120);
});

test('the only residual in the corpus is the one that says why', () => {
  const withResidual = pairs.filter((p) => p.residual.length > 0);
  assert.equal(withResidual.length, 1);
  assert.ok(withResidual[0].residualReason.length > 120);
});

test('there are no fixtures, because every finding is reached by a pair', () => {
  assert.equal(existsSync(join(root, 'fixtures')), false);
});

test('the pairs exercise every input kind the audit reads', () => {
  const kinds = new Set();
  for (const pair of pairs) {
    for (const name of [pair.before, pair.after]) {
      const kind = kindFor(name);
      if (kind) kinds.add(kind);
    }
  }
  assert.deepEqual([...kinds].sort(), [...INPUT_KINDS].sort());
});

test('two of the kinds a pair exercises are configuration rather than code', () => {
  const configuration = pairs
    .map((p) => kindFor(p.before))
    .filter((kind) => kind === 'json' || kind === 'conf');
  assert.ok(new Set(configuration).size === 2, 'configuration kinds reached: ' + [...new Set(configuration)]);
});

test('the corpus comparison would catch a token the manifest does not declare', () => {
  // Non-vacuity of the assertion above: the same comparison, given a set with
  // one token removed, has to fail.
  const pair = pairs.find((p) => p.expect.length > 1);
  const short = pair.expect.slice(1);
  assert.throws(() => assert.deepEqual(tokensFor('patterns/' + pair.before), [...short].sort()));
});

test('the corpus comparison would catch a token the audit does not produce', () => {
  const pair = pairs[0];
  const padded = [...pair.expect, 'a-finding-that-does-not-exist@error'].sort();
  assert.throws(() => assert.deepEqual(tokensFor('patterns/' + pair.before), padded));
});

test('a containment test would pass where the exact comparison fails, which is why it is not used', () => {
  const pair = pairs.find((p) => p.expect.length > 1);
  const produced = tokensFor('patterns/' + pair.before);
  const short = pair.expect.slice(1);
  assert.ok(short.every((t) => produced.includes(t)), 'containment holds');
  assert.notDeepEqual(produced, [...short].sort(), 'and exact equality does not');
});

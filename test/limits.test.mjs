import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { auditText, tokensOf, kindFor } from '../src/audit.mjs';
import { limits, corpusLimits, readerLimits, KINDS } from '../limits/manifest.mjs';
import { parseYaml } from '../src/scan/yaml.mjs';
import { parseConf, durationMinutes, asList } from '../src/scan/conf.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function tokensFor(relative) {
  const result = auditText(relative, readFileSync(join(root, relative), 'utf8'));
  assert.ok(!result.failed, relative + ': ' + result.failed);
  assert.ok(!result.skipped, relative + ' was skipped');
  return [...tokensOf(result.findings)].sort();
}

test('there are eighteen limits', () => {
  assert.equal(limits.length, 18);
});

test('the kinds are eleven that hide, four that manufacture and three refusals', () => {
  const counts = {};
  for (const limit of limits) counts[limit.kind] = (counts[limit.kind] || 0) + 1;
  assert.deepEqual(counts, { hides: 11, manufactures: 4, refuses: 3 });
});

test('every limit declares a known kind, an area, a title and a reason', () => {
  for (const limit of limits) {
    assert.ok(KINDS.includes(limit.kind), limit.slug);
    assert.ok(limit.area, limit.slug);
    assert.ok(limit.title.length > 20, limit.slug);
    assert.ok(limit.why.length >= 120, limit.slug + ' why is ' + limit.why.length + ' characters');
  }
});

test('every limit slug is unique', () => {
  const slugs = limits.map((l) => l.slug);
  assert.equal(new Set(slugs).size, slugs.length);
});

for (const limit of corpusLimits) {
  test('the blind case of ' + limit.slug + ' produces exactly its declared set', () => {
    assert.deepEqual(tokensFor('limits/' + limit.blind), [...limit.blindExpect].sort());
  });

  test('the contrast case of ' + limit.slug + ' produces exactly its declared set', () => {
    assert.deepEqual(tokensFor('limits/' + limit.contrast), [...limit.contrastExpect].sort());
  });

  test('the two halves of ' + limit.slug + ' mean what its kind says they mean', () => {
    const blind = tokensFor('limits/' + limit.blind);
    const contrast = tokensFor('limits/' + limit.contrast);
    if (limit.kind === 'hides') {
      assert.deepEqual(blind, [], 'a blind case that reports something is not a blind spot');
      assert.notDeepEqual(contrast, [], 'a contrast case that reports nothing proves nothing, because a clean file also reports nothing');
    } else {
      assert.notDeepEqual(blind, [], 'a limit that manufactures a finding has to manufacture one');
      assert.deepEqual(contrast, [], 'the contrast case of a manufactures limit has to be clean');
    }
  });
}

for (const limit of readerLimits.filter((l) => l.refuses)) {
  test('the ' + limit.reader + ' reader refuses the sample for ' + limit.slug, () => {
    const text = readFileSync(join(root, 'limits', limit.sample), 'utf8');
    const reader = limit.reader === 'yaml' ? parseYaml : parseConf;
    assert.throws(() => reader(text));
  });
}

for (const limit of readerLimits.filter((l) => !l.refuses)) {
  test('the ' + limit.reader + ' reader loses what ' + limit.slug + ' says it loses', () => {
    const text = readFileSync(join(root, 'limits', limit.sample), 'utf8');
    const read = limit.reader === 'yaml' ? parseYaml(text) : parseConf(text);
    assert.ok(!JSON.stringify(read).includes(limit.hiddenValue), limit.slug + ' did not lose ' + limit.hiddenValue);
  });

  test('the contrast case of ' + limit.slug + ' finds what the sample lost', () => {
    assert.deepEqual(tokensFor('limits/' + limit.contrast), [...limit.contrastExpect].sort());
  });

  test('the value the sample loses would be a finding if the reader could see it', () => {
    const minutes = durationMinutes(limit.hiddenValue);
    assert.ok(minutes !== null && minutes < 60, 'the hidden value is not a short interval at all');
  });
}

test('the reader samples carry an extension the audit does not read', () => {
  for (const limit of readerLimits) {
    assert.equal(kindFor(limit.sample), null, limit.sample + ' would be audited');
  }
});

test('the exclusion of the reader samples is real, because there are some', () => {
  assert.ok(readerLimits.length > 0);
  assert.ok(readerLimits.every((l) => l.sample.endsWith('.sample')));
});

test('every limit file on disk is named by the manifest', () => {
  const named = new Set(limits.flatMap((l) => [l.blind, l.contrast, l.sample].filter(Boolean)));
  const onDisk = readdirSync(join(root, 'limits')).filter((f) => f !== 'manifest.mjs');
  assert.deepEqual(onDisk.filter((f) => !named.has(f)), []);
});

test('a limit about a reader reads its sample with that reader and no other', () => {
  for (const limit of readerLimits) {
    assert.ok(['yaml', 'conf'].includes(limit.reader), limit.slug);
  }
});

test('a single configuration value is read as a one element list, which the contrast case relies on', () => {
  assert.deepEqual(asList('billing'), ['billing']);
});

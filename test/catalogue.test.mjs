import { test } from 'node:test';
import assert from 'node:assert/strict';

import { findings, AREAS, SEVERITIES, byId, severitiesOf, areaOf } from '../src/catalogue.mjs';

test('the catalogue holds fifty six findings', () => {
  assert.equal(findings.length, 56);
});

test('the catalogue holds seven areas', () => {
  assert.equal(AREAS.length, 7);
});

test('every finding id is unique', () => {
  const ids = findings.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('every reason is unique, because the catalogue is one entry per reason', () => {
  const reasons = findings.map((f) => f.reason);
  assert.equal(new Set(reasons).size, reasons.length);
});

test('every title is unique', () => {
  const titles = findings.map((f) => f.title);
  assert.equal(new Set(titles).size, titles.length);
});

test('every finding names a declared area', () => {
  const known = new Set(AREAS.map((a) => a.id));
  for (const finding of findings) assert.ok(known.has(finding.area), finding.id);
});

test('every area has at least one finding', () => {
  for (const area of AREAS) {
    assert.ok(findings.some((f) => f.area === area.id), area.id);
  }
});

test('every declared severity is one of the three', () => {
  for (const finding of findings) {
    for (const severity of finding.severities) assert.ok(SEVERITIES.includes(severity), finding.id + ' ' + severity);
  }
});

test('no finding declares the same severity twice', () => {
  for (const finding of findings) {
    assert.equal(new Set(finding.severities).size, finding.severities.length, finding.id);
  }
});

test('every finding declares at least one severity', () => {
  for (const finding of findings) assert.ok(finding.severities.length > 0, finding.id);
});

test('three findings carry two severities', () => {
  const several = findings.filter((f) => f.severities.length > 1);
  assert.equal(several.length, 3);
});

test('every finding explains itself at length', () => {
  for (const finding of findings) {
    assert.ok(finding.why.length >= 80, finding.id + ' why is ' + finding.why.length + ' characters');
    assert.ok(finding.reason.length >= 15, finding.id + ' reason is too short');
    assert.ok(finding.title.length >= 15, finding.id + ' title is too short');
  }
});

test('a reason reads as a clause rather than as a sentence', () => {
  for (const finding of findings) {
    assert.ok(!finding.reason.endsWith('.'), finding.id);
    assert.equal(finding.reason, finding.reason.trimStart());
  }
});

test('the index finds every finding by id', () => {
  for (const finding of findings) assert.equal(byId.get(finding.id), finding);
  assert.equal(byId.size, findings.length);
});

test('the severities of a known finding are returned and an unknown one gives none', () => {
  assert.deepEqual(severitiesOf('webhook-signature-not-verified'), ['error', 'warning']);
  assert.deepEqual(severitiesOf('not-a-finding'), []);
});

test('the area of a known finding is returned and an unknown one is null', () => {
  assert.equal(areaOf('webhook-not-idempotent'), 'webhooks');
  assert.equal(areaOf('not-a-finding'), null);
});

test('every area is covered by eight findings', () => {
  for (const area of AREAS) {
    assert.equal(findings.filter((f) => f.area === area.id).length, 8, area.id);
  }
});

test('every id is lower case and hyphenated', () => {
  for (const finding of findings) assert.match(finding.id, /^[a-z][a-z0-9-]*[a-z0-9]$/, finding.id);
});

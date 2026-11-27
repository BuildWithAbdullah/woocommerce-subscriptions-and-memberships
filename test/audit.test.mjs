import { test } from 'node:test';
import assert from 'node:assert/strict';

import { auditText, contextFor, kindFor, tokensOf, highestSeverity, checks, INPUT_KINDS } from '../src/audit.mjs';

function tokens(path, text) {
  const result = auditText(path, text);
  assert.ok(!result.failed, result.failed);
  return [...tokensOf(result.findings)].sort();
}

test('the kind of a file is decided by its extension', () => {
  assert.equal(kindFor('a.php'), 'php');
  assert.equal(kindFor('a.mjs'), 'js');
  assert.equal(kindFor('a.html'), 'html');
  assert.equal(kindFor('a.json'), 'json');
  assert.equal(kindFor('a.conf'), 'conf');
  assert.equal(kindFor('a.txt'), null);
  assert.equal(kindFor('a.conf.sample'), null);
});

test('every input kind the audit declares has a context', () => {
  for (const kind of INPUT_KINDS) {
    const ctx = contextFor('a.' + kind, kind === 'json' ? '{}' : '');
    assert.ok(ctx, kind);
    assert.equal(ctx.kind, kind);
  }
});

test('a file the audit does not read is skipped rather than failed', () => {
  const result = auditText('notes.txt', 'anything');
  assert.equal(result.skipped, true);
  assert.deepEqual(result.findings, []);
});

test('a malformed json configuration is reported as unreadable and does not throw', () => {
  const result = auditText('a.json', '{"a":1,}');
  assert.ok(result.unreadable);
  assert.deepEqual(result.findings, []);
});

test('a configuration that is valid json but not an object produces nothing', () => {
  assert.deepEqual(tokens('a.json', '[]'), []);
  assert.deepEqual(tokens('a.json', '"text"'), []);
  assert.deepEqual(tokens('a.json', 'null'), []);
});

test('an empty file of every kind produces nothing', () => {
  assert.deepEqual(tokens('a.php', ''), []);
  assert.deepEqual(tokens('a.mjs', ''), []);
  assert.deepEqual(tokens('a.html', ''), []);
  assert.deepEqual(tokens('a.conf', ''), []);
});

test('a finding carries its path, its area, its line and a detail', () => {
  const result = auditText('a.php', "<?php\nfunction f() { wp_update_post( array( 'post_status' => 'x' ) ); }\n");
  assert.equal(result.findings.length >= 1, true);
  const finding = result.findings.find((f) => f.id === 'status-written-without-transition');
  assert.ok(finding);
  assert.equal(finding.path, 'a.php');
  assert.equal(finding.area, 'state');
  assert.equal(finding.line, 2);
  assert.ok(finding.detail.length > 10);
});

test('findings come back sorted by severity and then by line', () => {
  const source = [
    '<?php',
    "function wcsm_pause( $s ) { $s->update_status( 'cancelled' ); }",
    "function wcsm_write( $id ) { wp_update_post( array( 'post_status' => 'wc-active', 'ID' => $id ) ); }",
    '',
  ].join('\n');
  const result = auditText('a.php', source);
  const severities = result.findings.map((f) => f.severity);
  const order = severities.map((s) => ['error', 'warning', 'notice'].indexOf(s));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('the same finding on the same line with the same detail appears once', () => {
  const result = auditText('a.php', "<?php\nfunction f() { wp_update_post( array( 'post_status' => 'x' ) ); wp_update_post( array( 'post_status' => 'y' ) ); }\n");
  const onLineTwo = result.findings.filter((f) => f.id === 'status-written-without-transition');
  assert.equal(new Set(onLineTwo.map((f) => f.detail + '@' + f.line)).size, onLineTwo.length);
});

test('a check that raises an unknown id is reported rather than passed through', () => {
  const broken = { id: 'broken', run: () => [{ id: 'not-in-the-catalogue', severity: 'error', line: 1 }] };
  checks.push(broken);
  try {
    const result = auditText('a.php', '<?php\n');
    assert.match(result.failed, /unknown finding id/);
  } finally {
    checks.pop();
  }
});

test('a check that throws is reported rather than taking the audit down', () => {
  const broken = { id: 'broken', run: () => { throw new Error('deliberate'); } };
  checks.push(broken);
  try {
    const result = auditText('a.php', '<?php\n');
    assert.match(result.failed, /broken: deliberate/);
  } finally {
    checks.pop();
  }
});

test('the highest severity of a set is the most severe one', () => {
  assert.equal(highestSeverity([{ severity: 'warning' }, { severity: 'error' }]), 'error');
  assert.equal(highestSeverity([{ severity: 'notice' }, { severity: 'warning' }]), 'warning');
  assert.equal(highestSeverity([]), null);
});

test('there are seven area checks and every one declares an id', () => {
  assert.equal(checks.length, 7);
  for (const check of checks) {
    assert.equal(typeof check.id, 'string');
    assert.equal(typeof check.run, 'function');
  }
});

test('a null entry in a configuration list does not crash the audit', () => {
  const source = JSON.stringify({ retry: { attempts: 4, intervals: ['1 day', null], notify: null } });
  const result = auditText('a.json', source);
  assert.ok(!result.failed, result.failed);
});

test('a configuration value given as a single string is read as a one element list', () => {
  const withList = tokens('a.json', JSON.stringify({ retry: { attempts: 4, intervals: ['1 day'], notify: ['first'] } }));
  const withSingle = tokens('a.json', JSON.stringify({ retry: { attempts: 4, intervals: '1 day', notify: 'first' } }));
  assert.deepEqual(withSingle, withList);
});

test('a byte order mark on a configuration file does not make it unreadable', () => {
  const result = auditText('a.json', '﻿' + JSON.stringify({ retry: { attempts: 4, intervals: ['1 day'], notify: ['first'] } }));
  assert.ok(!result.unreadable);
});

test('a configuration file that names none of the keys this package reads says nothing', () => {
  assert.deepEqual(tokens('a.json', JSON.stringify({ unrelated: { setting: 1 } })), []);
  assert.deepEqual(tokens('a.conf', 'unrelated.setting = 1\n'), []);
});

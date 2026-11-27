import { test } from 'node:test';
import assert from 'node:assert/strict';

import { auditText, tokensOf } from '../src/audit.mjs';

// Twenty five awkward inputs, run against the suite after it was already
// green. Four of them were wrong and three were blind spots worth declaring.
// Each one below is named after what went wrong, or after what it confirms.

function tokens(path, text) {
  const result = auditText(path, text);
  assert.ok(!result.failed, path + ': ' + result.failed);
  assert.ok(!result.unreadable, path + ': ' + result.unreadable);
  return [...tokensOf(result.findings)].sort();
}

function has(path, text, token) {
  assert.ok(tokens(path, text).includes(token), path + ' did not report ' + token + ': ' + JSON.stringify(tokens(path, text)));
}

test('a byte order mark does not shift the offsets or hide the first finding', () => {
  const source = '﻿<?php\nfunction wcsm_probe_cancel( $s ) {\n'
    + "\tif ( ! $s->has_status( 'cancelled' ) ) {\n\t\t$s->update_status( 'cancelled' );\n\t}\n}\n";
  has('p.php', source, 'cancel-does-not-set-end-date@error');
});

test('carriage returns do not stop a file being read', () => {
  const source = '<?php\r\nfunction wcsm_probe_renewal( $s, $g ) {\r\n'
    + "\treturn $g->charge( array( 'amount' => 1 ) );\r\n}\r\n";
  has('p.php', source, 'renewal-charge-missing-idempotency-key@error');
});

test('a nullsafe method call is still a call', () => {
  const source = "<?php\nfunction wcsm_probe_process_renewal( $s, $g ) {\n\treturn $g?->charge( array( 'amount' => 1 ) );\n}\n";
  has('p.php', source, 'renewal-charge-missing-idempotency-key@error');
});

test('a response code held in a variable is not read, which is a declared limit', () => {
  const source = 'export function handleWebhookRoute(req, res) {\n'
    + '  const code = req.body.known ? 200 : 500;\n\n'
    + '  return res.status(code).json({ ok: req.body.known });\n}\n';
  const produced = tokens('p.mjs', source);
  assert.ok(!produced.includes('webhook-errors-on-unknown-event@warning'),
    'the limit status-value-not-a-literal says this is not read');
  assert.ok(produced.includes('webhook-signature-not-verified@error'));
});

test('an attempt cap written as a quoted number is a cap', () => {
  const source = JSON.stringify({ retry: { attempts: '4', intervals: ['1 day'], notify: ['first'] }, grace: { days: 7 } });
  assert.deepEqual(tokens('p.json', source), []);
});

test('an attempt cap of a quoted zero is still no cap', () => {
  const source = JSON.stringify({ retry: { attempts: '0', intervals: ['1 day'], notify: ['first'] }, grace: { days: 7 } });
  has('p.json', source, 'dunning-retries-unbounded@error');
});

test('an attempt cap that is not a number at all is no cap', () => {
  const source = JSON.stringify({ retry: { attempts: 'unlimited', intervals: ['1 day'], notify: ['first'] }, grace: { days: 7 } });
  has('p.json', source, 'dunning-retries-unbounded@error');
});

test('a grace period of a quoted zero is still no grace period', () => {
  const source = JSON.stringify({
    retry: { attempts: 4, intervals: ['1 day'], notify: ['first'] },
    grace: { days: '0' },
    dunning: { cancelOnFailure: true },
  });
  has('p.json', source, 'dunning-cancels-without-grace-period@error');
});

test('a grace period of a quoted positive number is a grace period', () => {
  const source = JSON.stringify({
    retry: { attempts: 4, intervals: ['1 day'], notify: ['first'] },
    grace: { days: '7' },
    dunning: { cancelOnFailure: true },
  });
  assert.deepEqual(tokens('p.json', source), []);
});

test('a single interval given as a string is read as a one element list', () => {
  const source = JSON.stringify({ retry: { attempts: 4, intervals: '15 minutes', notify: 'billing' }, grace: { days: 7 } });
  has('p.json', source, 'dunning-retry-interval-too-short@warning');
});

test('an interval in a form the duration reader cannot evaluate is skipped, which is a declared limit', () => {
  const source = JSON.stringify({
    retry: { attempts: 4, intervals: [{ after: '15 minutes' }], notify: ['first'] },
    grace: { days: 7 },
  });
  assert.deepEqual(tokens('p.json', source), []);
});

test('an interval given as a bare number is read as minutes', () => {
  const source = JSON.stringify({ retry: { attempts: 4, intervals: [30, 1440], notify: ['first'] }, grace: { days: 7 } });
  has('p.json', source, 'dunning-retry-interval-too-short@warning');
});

test('a retry block of null does not crash and is read as nothing configured', () => {
  has('p.json', JSON.stringify({ retry: null, grace: { days: 7 } }), 'dunning-no-retry-schedule@warning');
});

test('a null entry inside an interval list does not crash', () => {
  const source = JSON.stringify({ retry: { attempts: 4, intervals: ['1 day', null], notify: ['first'] }, grace: { days: 7 } });
  assert.doesNotThrow(() => tokens('p.json', source));
});

test('a file with no trailing newline is read to its last line', () => {
  const source = '<?php\nfunction wcsm_probe_hold( $s ) { $s->update_status( "on-hold" ); }';
  has('p.php', source, 'transition-not-guarded-against-same-state@warning');
});

test('a call on a chained receiver is read, because the name is still at the call site', () => {
  const source = "<?php\nfunction wcsm_probe_cancel_now( $id ) {\n\twcs_get_subscription( $id )->update_status( 'cancelled' );\n}\n";
  has('p.php', source, 'cancel-does-not-set-end-date@error');
});

test('a class method is read like any other function', () => {
  const source = '<?php\nclass WCSM_Probe_Manager {\n\tpublic function cancel( $s ) {\n'
    + "\t\tif ( ! $s->has_status( 'cancelled' ) ) {\n\t\t\t$s->update_status( 'cancelled' );\n\t\t}\n\t}\n}\n";
  has('p.php', source, 'cancel-ignores-prepaid-term@error');
});

test('a hook callback written as a brace-less arrow has a body', () => {
  const source = "<?php\nadd_action( 'woocommerce_checkout_order_processed',"
    + " fn( $id ) => wc_memberships_create_user_membership( array( 'plan_id' => 1, 'user_id' => $id ) ) );\n";
  has('p.php', source, 'access-granted-before-payment-confirmed@error');
});

test('a hook callback named inside an array is resolved to the function it names', () => {
  const source = "<?php\nadd_action( 'woocommerce_checkout_order_processed', array( $this, 'grant_on_order' ), 10, 1 );\n\n"
    + "function grant_on_order( $order_id ) {\n\twc_memberships_create_user_membership( array( 'plan_id' => 1, 'user_id' => $order_id ) );\n}\n";
  has('p.php', source, 'access-granted-before-payment-confirmed@error');
});

test('a javascript handler assigned to a const is read as a function', () => {
  const source = 'export const handleWebhook = async (req, res) => {\n'
    + '  const event = req.body;\n\n  return res.status(200).json({ ok: true, type: event.type });\n};\n';
  has('p.mjs', source, 'webhook-not-idempotent@error');
});

test('a switch over a status is not reported, which is a declared limit', () => {
  const source = "<?php\nfunction wcsm_probe_label( $s ) {\n\tswitch ( $s->get_status() ) {\n"
    + "\t\tcase 'active':\n\t\t\treturn 'Running';\n\n\t\tdefault:\n\t\t\treturn 'Stopped';\n\t}\n}\n";
  assert.deepEqual(tokens('p.php', source), []);
});

test('a hash inside a quoted configuration value is not a comment', () => {
  const source = 'retry.attempts = 4\nretry.intervals = "1 day # not a comment"\nretry.notify = billing\ngrace.days = 7\n';
  assert.deepEqual(tokens('p.conf', source), []);
});

test('a configuration key written twice is read as its last value', () => {
  const source = 'retry.attempts = 4\nretry.intervals = 1 day\nretry.intervals = 15 minutes\nretry.notify = billing\ngrace.days = 7\n';
  has('p.conf', source, 'dunning-retry-interval-too-short@warning');
});

test('a call inside a heredoc body is not read, which is a declared limit', () => {
  const source = '<?php\nfunction wcsm_probe_renewal_note( $s ) {\n\t$note = <<<TEXT\n'
    + "\\$gateway->charge( array( 'amount' => 1 ) );\nTEXT;\n\n\treturn $note;\n}\n";
  assert.deepEqual(tokens('p.php', source), []);
});

test('a card number interpolated into a template literal is still a card number in a log', () => {
  const source = 'export function logCard(card) {\n  console.log(`charging ${card.number} now`);\n}\n';
  has('p.mjs', source, 'card-number-written-to-log@error');
});

test('a member block that is only inside an html comment is not reported', () => {
  const source = '<!--\n<div class="member-only" style="display:none">\n\t<p>An old draft.</p>\n</div>\n-->\n<p>Public text.</p>\n';
  assert.deepEqual(tokens('p.html', source), []);
});

test('a member block hidden with the hidden attribute is reported like one hidden with a style', () => {
  const source = '<div class="member-only" hidden>\n\t<p>The members chapter.</p>\n</div>\n';
  has('p.html', source, 'content-gate-only-in-template@error');
});

test('a status word that appears only in a comment does not make a strict search loose', () => {
  const source = '<?php\nfunction wcsm_probe_is_running( $s ) {\n'
    + "\t// Compares the subscription status against the running list.\n"
    + "\t$running = array( 'active', 'pending-cancel' );\n\n"
    + "\treturn in_array( $s->get_state(), $running, true );\n}\n";
  assert.deepEqual(tokens('p.php', source), []);
});

test('a charge inside a closure inside a renewal function is inside that function', () => {
  const source = '<?php\nfunction wcsm_probe_process_renewal( $s, $g ) {\n'
    + '\t$take = function () use ( $s, $g ) {\n'
    + "\t\treturn $g->charge( array( 'amount' => $s->get_total(), 'off_session' => true ) );\n\t};\n\n"
    + '\treturn $take();\n}\n';
  has('p.php', source, 'renewal-processing-has-no-lock@error');
});

test('an empty configuration file of either kind says nothing at all', () => {
  assert.deepEqual(tokens('p.json', '{}'), []);
  assert.deepEqual(tokens('p.conf', ''), []);
  assert.deepEqual(tokens('p.json', '[]'), []);
});

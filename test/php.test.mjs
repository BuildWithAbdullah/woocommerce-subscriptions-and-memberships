import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mask, maskComments } from '../src/scan/mask.mjs';
import {
  callsOf, matchParen, matchBrace, functionsOf, conditionalRanges,
  literalArgs, numericArgs, lineAt, lineTextAt, bodyOfLocal, within, insideAny,
} from '../src/scan/read.mjs';

function read(src, dialect = 'php') {
  const masked = mask(src, dialect);
  return { masked, code: maskComments(src, dialect), calls: callsOf(masked, dialect), functions: functionsOf(masked, dialect) };
}

test('a plain function call is read with its name', () => {
  const { calls } = read('<?php\nwp_schedule_event( $t, 1, 2 );\n');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'wp_schedule_event');
});

test('an arrow call is read with its receiver and its name', () => {
  const { calls } = read('<?php\n$gateway->charge( $args );\n');
  assert.equal(calls[0].callee, '$gateway->charge');
  assert.equal(calls[0].name, 'charge');
});

test('a static call is read with its class and its name', () => {
  const { calls } = read('<?php\nWC_Payment_Tokens::get( $id );\n');
  assert.equal(calls[0].callee, 'WC_Payment_Tokens::get');
  assert.equal(calls[0].name, 'get');
});

test('a dotted callee path does not cross a closing parenthesis', () => {
  const { calls } = read('<?php\nwc_get_logger()->error( $message );\n');
  const names = calls.map((c) => c.name).sort();
  assert.deepEqual(names, ['error', 'wc_get_logger']);
  const errorCall = calls.find((c) => c.name === 'error');
  assert.equal(errorCall.crossedCall, true);
  assert.ok(!errorCall.callee.includes('wc_get_logger'));
});

test('a javascript member call is read with its receiver', () => {
  const { calls } = read('gateway.charge({ amount: 1 });\n', 'js');
  assert.equal(calls[0].callee, 'gateway.charge');
  assert.equal(calls[0].name, 'charge');
});

test('an optional chained javascript call is read', () => {
  const { calls } = read('gateway?.charge(1);\n', 'js');
  assert.equal(calls[0].name, 'charge');
});

test('a string argument is read from the original and not from the masked copy', () => {
  const src = "<?php\nadd_action( 'woocommerce_payment_complete', 'cb' );\n";
  const masked = mask(src, 'php');
  const code = maskComments(src, 'php');
  const calls = callsOf(masked, 'php');
  assert.deepEqual(literalArgs(masked, code, calls[0]), ['woocommerce_payment_complete', 'cb']);
});

test('a numeric argument is read', () => {
  const src = '<?php\nstatus_header( 500 );\n';
  const masked = mask(src, 'php');
  const calls = callsOf(masked, 'php');
  assert.deepEqual(numericArgs(masked, src, calls[0]), [500]);
});

test('a number inside an identifier is not read as a numeric argument', () => {
  const src = '<?php\nfoo( $sha256 );\n';
  const masked = mask(src, 'php');
  const calls = callsOf(masked, 'php');
  assert.deepEqual(numericArgs(masked, src, calls[0]), []);
});

test('matching parentheses skips nested ones', () => {
  const src = 'a(b(c), d)';
  assert.equal(matchParen(src, 1), src.length - 1);
});

test('matching parentheses returns minus one when unbalanced', () => {
  assert.equal(matchParen('a(b', 1), -1);
  assert.equal(matchParen('abc', 1), -1);
});

test('matching braces skips nested ones', () => {
  const src = '{ a { b } c }';
  assert.equal(matchBrace(src, 0), src.length - 1);
});

test('a function is read with the range of its body', () => {
  const src = '<?php\nfunction f( $a ) {\n  return 1;\n}\n';
  const { functions, masked } = read(src);
  assert.equal(functions.length, 1);
  assert.equal(functions[0].name, 'f');
  assert.ok(masked.slice(functions[0].bodyStart, functions[0].bodyEnd).includes('return 1;'));
});

test('a javascript function declaration and a const arrow are both read', () => {
  const { functions } = read('function a() { return 1; }\nconst b = () => { return 2; };\n', 'js');
  assert.deepEqual(functions.map((f) => f.name).sort(), ['a', 'b']);
});

test('a conditional body is a range and a call inside it is inside that range', () => {
  const src = '<?php\nif ( $a ) {\n  charge();\n}\n';
  const masked = mask(src, 'php');
  const ranges = conditionalRanges(masked);
  const calls = callsOf(masked, 'php');
  assert.equal(ranges.length, 1);
  assert.ok(within(calls[0].nameStart, ranges[0]));
  assert.ok(insideAny(calls[0].nameStart, ranges));
});

test('a foreach is read as a loop range', () => {
  const ranges = conditionalRanges(mask('<?php\nforeach ( $a as $b ) {\n  x();\n}\n', 'php'));
  assert.equal(ranges[0].kind, 'foreach');
});

test('a conditional with no braces still produces a range', () => {
  const ranges = conditionalRanges(mask('<?php\nif ( $a ) return 1;\n', 'php'));
  assert.equal(ranges.length, 1);
});

test('a local function body is resolved by name', () => {
  const src = '<?php\nfunction helper() { as_unschedule_all_actions( 1 ); }\nfunction caller() { helper(); }\n';
  const { masked, functions } = read(src);
  const body = bodyOfLocal(masked, functions, 'helper');
  assert.ok(body);
  assert.ok(masked.slice(body.bodyStart, body.bodyEnd).includes('as_unschedule_all_actions'));
  assert.equal(bodyOfLocal(masked, functions, 'absent'), null);
});

test('a call written inside a string is not read as a call', () => {
  const { calls } = read("<?php\n$a = 'charge( 1 )';\n");
  assert.equal(calls.length, 0);
});

test('a call written inside a comment is not read as a call', () => {
  const { calls } = read('<?php\n// charge( 1 );\n');
  assert.equal(calls.length, 0);
});

test('the line of an offset and the text of that line are both available', () => {
  const src = 'a\nbbb\nc';
  assert.equal(lineAt(src, 3), 2);
  assert.equal(lineTextAt(src, 3), 'bbb');
});

test('a bare parenthesis after a keyword is not read as a call', () => {
  const { calls } = read('<?php\nif ( $a ) { }\n');
  const names = calls.map((c) => c.name);
  assert.ok(!names.includes('if'));
});

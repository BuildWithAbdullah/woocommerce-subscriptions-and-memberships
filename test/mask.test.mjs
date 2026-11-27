import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mask, maskComments, rangesOf, dialectFor, lineOf, FILL } from '../src/scan/mask.mjs';

const EM = String.fromCharCode(0x2014);

test('the masked copy is the same length as the original', () => {
  const src = "<?php\n$a = 'hello';\n// a comment\n";
  assert.equal(mask(src, 'php').length, src.length);
});

test('the masked copy has the same number of lines as the original', () => {
  const src = "<?php\n/* two\n   lines */\n$a = 1;\n";
  assert.equal(mask(src, 'php').split('\n').length, src.split('\n').length);
});

test('a string body is blanked in the masked copy', () => {
  const masked = mask("<?php\n$a = 'wc_schedule_single_action';\n", 'php');
  assert.ok(!masked.includes('wc_schedule_single_action'));
  assert.ok(masked.includes("'" + FILL.repeat('wc_schedule_single_action'.length) + "'"));
});

test('a string body survives in the comments only copy', () => {
  const code = maskComments("<?php\n$a = 'post_status';\n", 'php');
  assert.ok(code.includes('post_status'));
});

test('a comment is blanked in both copies', () => {
  const src = "<?php\n// the expiry is never looked at\n$a = 1;\n";
  assert.ok(!mask(src, 'php').includes('expiry'));
  assert.ok(!maskComments(src, 'php').includes('expiry'));
});

test('a hash comment is blanked and a php attribute is not', () => {
  const src = "<?php\n# a hash comment\n#[Attribute]\n$a = 1;\n";
  const masked = mask(src, 'php');
  assert.ok(!masked.includes('hash comment'));
  assert.ok(masked.includes('Attribute'));
});

test('two slashes after a colon are a url and not a comment', () => {
  const src = '<?php ?>\n<a href=https://example.test/a>x</a>\n';
  assert.ok(mask(src, 'php').includes('example.test'));
});

test('a heredoc body is blanked in the masked copy and kept in the code copy', () => {
  const src = "<?php\n$sql = <<<SQL\nUPDATE posts SET post_status = 'x'\nSQL;\n";
  assert.ok(!mask(src, 'php').includes('post_status'));
  assert.ok(maskComments(src, 'php').includes('post_status'));
});

test('a nowdoc body is blanked as well', () => {
  const src = "<?php\n$sql = <<<'SQL'\npost_status\nSQL;\n";
  assert.ok(!mask(src, 'php').includes('post_status'));
});

test('an escaped quote does not end a double quoted string', () => {
  const src = '<?php\n$a = "he said \\"charge\\" loudly";\n$b = charge();\n';
  const masked = mask(src, 'php');
  assert.equal(masked.split('charge').length - 1, 1);
});

test('a backslash in a single quoted string does not escape anything but a quote', () => {
  const src = "<?php\n$a = 'C:\\path';\n$b = 1;\n";
  const masked = mask(src, 'php');
  assert.equal(masked.length, src.length);
  assert.ok(masked.includes('$b = 1;'));
});

test('a javascript template literal is blanked including its substitutions', () => {
  const src = 'const a = `charged ${gateway.charge({x: 1})} now`;\n';
  const masked = mask(src, 'js');
  assert.ok(!masked.includes('gateway.charge'));
  assert.equal(masked.length, src.length);
});

test('a javascript regular expression literal is blanked', () => {
  const src = 'const re = /charge\\(/g;\nconst b = 1;\n';
  const masked = mask(src, 'js');
  assert.ok(!masked.includes('charge'));
  assert.ok(masked.includes('const b = 1;'));
});

test('a division is not read as a regular expression', () => {
  const src = 'const a = total / count;\nconst b = charge();\n';
  assert.ok(mask(src, 'js').includes('charge'));
});

test('a division after a closing parenthesis is not a regular expression', () => {
  const src = 'const a = sum(x) / 2;\nconst b = charge();\n';
  assert.ok(mask(src, 'js').includes('charge'));
});

test('a regular expression after return is read as one', () => {
  const src = 'function f() { return /charge/.test(x); }\n';
  assert.ok(!mask(src, 'js').includes('charge'));
});

test('an html comment is blanked and an attribute value survives the code copy', () => {
  const src = '<!-- member-only content follows -->\n<div class="member-only">x</div>\n';
  assert.ok(!mask(src, 'html').includes('follows'));
  assert.ok(maskComments(src, 'html').includes('member-only'));
  assert.ok(!mask(src, 'html').includes('member-only'));
});

test('the ranges are reported with a kind', () => {
  const ranges = rangesOf("<?php\n// c\n$a = 'b';\n", 'php');
  assert.ok(ranges.some((r) => r.kind === 'comment'));
  assert.ok(ranges.some((r) => r.kind === 'string'));
});

test('the dialect is chosen by extension', () => {
  assert.equal(dialectFor('a/b.php'), 'php');
  assert.equal(dialectFor('a/b.mjs'), 'js');
  assert.equal(dialectFor('a/b.html'), 'html');
  assert.equal(dialectFor('a/b.conf'), 'text');
});

test('an unterminated string does not run past the end of the file', () => {
  const src = "<?php\n$a = 'never closed\n";
  assert.equal(mask(src, 'php').length, src.length);
});

test('an unterminated block comment does not run past the end of the file', () => {
  const src = '<?php\n/* never closed\n';
  assert.equal(mask(src, 'php').length, src.length);
});

test('lineOf counts from one', () => {
  const src = 'a\nb\nc';
  assert.equal(lineOf(src, 0), 1);
  assert.equal(lineOf(src, 2), 2);
  assert.equal(lineOf(src, 4), 3);
});

test('the masker leaves the forbidden dash alone rather than hiding it', () => {
  const src = '<?php\n$a = 1;\n';
  assert.ok(!mask(src, 'php').includes(EM));
});

test('masking an empty file returns an empty file', () => {
  assert.equal(mask('', 'php'), '');
  assert.equal(maskComments('', 'js'), '');
});

test('a byte order mark does not shift the offsets', () => {
  const src = '\ufeff<?php\n$a = 1;\n';
  assert.equal(mask(src, 'php').length, src.length);
});

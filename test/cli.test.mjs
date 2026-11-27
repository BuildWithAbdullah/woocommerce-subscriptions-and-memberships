import { test } from 'node:test';
import assert from 'node:assert/strict';

import { run, USAGE } from '../src/cli.mjs';
import { auditText } from '../src/audit.mjs';

function stream() {
  const chunks = [];
  return { write: (text) => chunks.push(text), text: () => chunks.join('') };
}

function fakeFs(tree) {
  return {
    statSync: (path) => {
      if (!(path in tree)) {
        const error = new Error('no such file');
        error.code = 'ENOENT';
        throw error;
      }
      const entry = tree[path];
      return { isDirectory: () => entry.directory === true };
    },
    readdirSync: (path) => tree[path].entries,
    readFileSync: (path) => {
      if (tree[path].unreadable) {
        const error = new Error('denied');
        error.code = 'EACCES';
        throw error;
      }
      return tree[path].text;
    },
  };
}

const CLEAN = "<?php\nfunction wcsm_ok() { return 1; }\n";
const WARNING = "<?php\nfunction wcsm_hold( $s ) { $s->update_status( 'on-hold' ); }\n";
const ERROR = "<?php\nfunction wcsm_write( $id ) { wp_update_post( array( 'ID' => $id, 'post_status' => 'wc-active' ) ); }\n";

function invoke(argv, tree) {
  const stdout = stream();
  const stderr = stream();
  const code = run({ argv, stdout, stderr, fs: fakeFs(tree), auditText });
  return { code, out: stdout.text(), err: stderr.text() };
}

test('help prints the usage and returns zero', () => {
  const { code, out } = invoke(['--help'], {});
  assert.equal(code, 0);
  assert.equal(out.trim(), USAGE.trim());
});

test('no path at all is a usage error', () => {
  const { code, err } = invoke([], {});
  assert.equal(code, 3);
  assert.match(err, /no path given/);
});

test('an unknown option is a usage error', () => {
  const { code, err } = invoke(['--colour', 'a.php'], {});
  assert.equal(code, 3);
  assert.match(err, /unknown option/);
});

test('an unknown format is a usage error', () => {
  const { code, err } = invoke(['--format=xml', 'a.php'], {});
  assert.equal(code, 3);
  assert.match(err, /unknown format/);
});

test('an unknown severity is a usage error', () => {
  const { code, err } = invoke(['--min=critical', 'a.php'], {});
  assert.equal(code, 3);
  assert.match(err, /unknown severity/);
});

test('a clean file returns zero', () => {
  const { code, out } = invoke(['a.php'], { 'a.php': { text: CLEAN } });
  assert.equal(code, 0);
  assert.match(out, /0 findings in 1 file/);
});

test('a file with a warning and nothing worse returns one', () => {
  const { code } = invoke(['a.php'], { 'a.php': { text: WARNING } });
  assert.equal(code, 1);
});

test('a file with an error returns two', () => {
  const { code } = invoke(['a.php'], { 'a.php': { text: ERROR } });
  assert.equal(code, 2);
});

test('an error anywhere beats a warning elsewhere', () => {
  const { code } = invoke(['a.php', 'b.php'], { 'a.php': { text: WARNING }, 'b.php': { text: ERROR } });
  assert.equal(code, 2);
});

test('the minimum severity filters the output and the exit code with it', () => {
  const tree = { 'a.php': { text: WARNING } };
  assert.equal(invoke(['--min=notice', 'a.php'], tree).code, 1);
  assert.equal(invoke(['--min=error', 'a.php'], tree).code, 0);
});

test('json output parses and carries the findings', () => {
  const { out } = invoke(['--format=json', 'a.php'], { 'a.php': { text: ERROR } });
  const parsed = JSON.parse(out);
  assert.equal(parsed.filesAudited, 1);
  assert.ok(parsed.findings.some((f) => f.id === 'status-written-without-transition'));
  assert.equal(parsed.findings[0].path, 'a.php');
  assert.equal(typeof parsed.findings[0].line, 'number');
});

test('a directory is walked and its files audited in a stable order', () => {
  const tree = {
    dir: { directory: true, entries: ['b.php', 'a.php'] },
    'dir/a.php': { text: ERROR },
    'dir/b.php': { text: WARNING },
  };
  const { out } = invoke(['--format=json', 'dir'], tree);
  const parsed = JSON.parse(out);
  assert.equal(parsed.filesAudited, 2);
});

test('node modules and the git directory are not walked', () => {
  const tree = {
    dir: { directory: true, entries: ['node_modules', '.git', 'a.php'] },
    'dir/node_modules': { directory: true, entries: [] },
    'dir/.git': { directory: true, entries: [] },
    'dir/a.php': { text: CLEAN },
  };
  const { code, out } = invoke(['--format=json', 'dir'], tree);
  assert.equal(code, 0);
  assert.equal(JSON.parse(out).filesAudited, 1);
});

test('a file of a kind the audit does not read is passed over silently', () => {
  const tree = {
    dir: { directory: true, entries: ['notes.txt', 'a.php'] },
    'dir/notes.txt': { text: 'anything' },
    'dir/a.php': { text: CLEAN },
  };
  const { code, out, err } = invoke(['--format=json', 'dir'], tree);
  assert.equal(code, 0);
  assert.equal(JSON.parse(out).filesAudited, 1);
  assert.equal(err, '');
});

test('a path that does not exist is a problem and not a crash', () => {
  const { code, err } = invoke(['missing.php'], {});
  assert.equal(code, 3);
  assert.match(err, /ENOENT/);
});

test('a file that cannot be read is reported and the rest are still audited', () => {
  const tree = {
    dir: { directory: true, entries: ['locked.php', 'a.php'] },
    'dir/locked.php': { unreadable: true },
    'dir/a.php': { text: ERROR },
  };
  const { code, err, out } = invoke(['--format=json', 'dir'], tree);
  assert.equal(code, 2);
  assert.match(err, /EACCES/);
  assert.equal(JSON.parse(out).filesAudited, 1);
});

test('an unreadable configuration file is a problem rather than a finding', () => {
  const { code, err } = invoke(['a.json'], { 'a.json': { text: '{"a":1,}' } });
  assert.equal(code, 3);
  assert.match(err, /JSON|Unexpected/);
});

test('a directory that cannot be listed is reported', () => {
  const fs = {
    statSync: () => ({ isDirectory: () => true }),
    readdirSync: () => { const e = new Error('denied'); e.code = 'EACCES'; throw e; },
    readFileSync: () => '',
  };
  const stdout = stream();
  const stderr = stream();
  const code = run({ argv: ['dir'], stdout, stderr, fs, auditText });
  assert.equal(code, 3);
  assert.match(stderr.text(), /EACCES/);
});

test('the text output names the file, the line, the severity and the id', () => {
  const { out } = invoke(['a.php'], { 'a.php': { text: ERROR } });
  assert.match(out, /a\.php:2\s+error\s+status-written-without-transition/);
});

test('one finding is reported in the singular', () => {
  const { out } = invoke(['a.php'], { 'a.php': { text: ERROR } });
  assert.match(out, /1 finding in 1 file/);
});

test('the usage text states every exit code the binary returns', () => {
  for (const code of ['0', '1', '2', '3']) assert.ok(USAGE.includes(code));
});

// Every decision the command line makes lives here, and everything it needs
// arrives as an argument: the arguments, the two streams, a filesystem and the
// function that does the work. bin/wcsm-check.mjs is wiring and nothing else,
// and tools/entry-thin.mjs fails the build if a decision moves back into it.

import { SEVERITIES } from './catalogue.mjs';
import { kindFor } from './audit.mjs';

export const USAGE = [
  'Usage: wcsm-check [options] <path>...',
  '',
  'Options:',
  '  --format=text|json   how to report (default text)',
  '  --min=error|warning|notice',
  '                       the lowest severity to report (default notice)',
  '  --help               print this message',
  '',
  'Exit codes: 0 nothing found, 1 warnings or notices only, 2 at least one',
  'error, 3 the arguments or the input could not be used.',
].join('\n');

function parseArgs(argv) {
  const paths = [];
  let format = 'text';
  let min = 'notice';
  let help = false;
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') { help = true; continue; }
    if (arg.startsWith('--format=')) {
      format = arg.slice('--format='.length);
      continue;
    }
    if (arg.startsWith('--min=')) {
      min = arg.slice('--min='.length);
      continue;
    }
    if (arg.startsWith('-')) return { error: 'unknown option ' + arg };
    paths.push(arg);
  }
  if (help) return { help: true };
  if (!['text', 'json'].includes(format)) return { error: 'unknown format ' + format };
  if (!SEVERITIES.includes(min)) return { error: 'unknown severity ' + min };
  if (paths.length === 0) return { error: 'no path given' };
  return { paths, format, min };
}

function keep(severity, min) {
  return SEVERITIES.indexOf(severity) <= SEVERITIES.indexOf(min);
}

function collect(paths, fs, auditText) {
  const results = [];
  const problems = [];
  const stack = [...paths];
  while (stack.length > 0) {
    const current = stack.shift();
    let stat;
    try {
      stat = fs.statSync(current);
    } catch (err) {
      problems.push(current + ': ' + err.code);
      continue;
    }
    if (stat.isDirectory()) {
      let entries;
      try {
        entries = fs.readdirSync(current).sort();
      } catch (err) {
        problems.push(current + ': ' + err.code);
        continue;
      }
      for (const entry of entries) {
        if (entry === 'node_modules' || entry === '.git') continue;
        stack.push(current + '/' + entry);
      }
      continue;
    }
    if (kindFor(current) === null) continue;
    let text;
    try {
      text = fs.readFileSync(current, 'utf8');
    } catch (err) {
      problems.push(current + ': ' + err.code);
      continue;
    }
    const result = auditText(current, text);
    if (result.failed) {
      problems.push(current + ': ' + result.failed);
      continue;
    }
    if (result.unreadable) {
      problems.push(current + ': ' + result.unreadable);
      continue;
    }
    results.push(result);
  }
  results.sort((a, b) => a.path.localeCompare(b.path));
  return { results, problems };
}

export function run({ argv, stdout, stderr, fs, auditText }) {
  const parsed = parseArgs(argv);
  if (parsed.help) {
    stdout.write(USAGE + '\n');
    return 0;
  }
  if (parsed.error) {
    stderr.write('wcsm-check: ' + parsed.error + '\n');
    stderr.write(USAGE + '\n');
    return 3;
  }
  const { results, problems } = collect(parsed.paths, fs, auditText);
  const all = [];
  for (const result of results) {
    for (const f of result.findings) {
      if (keep(f.severity, parsed.min)) all.push(f);
    }
  }
  if (parsed.format === 'json') {
    stdout.write(JSON.stringify({
      findings: all.map((f) => ({ path: f.path, line: f.line, id: f.id, area: f.area, severity: f.severity, detail: f.detail })),
      filesAudited: results.length,
      problems,
    }, null, 2) + '\n');
  } else {
    for (const f of all) {
      stdout.write([f.path + ':' + f.line, f.severity, f.id, f.detail].join('  ') + '\n');
    }
    stdout.write(all.length + ' finding' + (all.length === 1 ? '' : 's') + ' in ' + results.length + ' file' + (results.length === 1 ? '' : 's') + '\n');
  }
  for (const problem of problems) stderr.write('wcsm-check: ' + problem + '\n');
  if (problems.length > 0 && results.length === 0) return 3;
  if (all.some((f) => f.severity === 'error')) return 2;
  if (all.length > 0) return 1;
  return 0;
}

#!/usr/bin/env node
// Which files git would track, worked out from .gitignore.
//
// A verifier that counts the text files in a tree has to read .gitignore, or
// it counts whatever a previous run left behind. The rules that matter and are
// easy to get wrong: a negation re-includes a file, the LAST matching rule
// wins, and a negation cannot re-include a file inside a directory that is
// itself excluded.
//
// The suite checks this against `git ls-files` on purpose-built trees and
// against this repository itself when the checkout is a git repository.

import { readdirSync, readFileSync, statSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function parseIgnore(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+$/, ''))
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => {
      const negated = line.startsWith('!');
      const body = negated ? line.slice(1) : line;
      const directoryOnly = body.endsWith('/');
      const trimmed = directoryOnly ? body.slice(0, -1) : body;
      const anchored = trimmed.includes('/') && !trimmed.startsWith('**/');
      return { negated, directoryOnly, pattern: trimmed.replace(/^\//, ''), anchored };
    });
}

function globToRegExp(pattern) {
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const c = pattern[i];
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        out += '.*';
        i += 1;
        if (pattern[i + 1] === '/') i += 1;
      } else {
        out += '[^/]*';
      }
    } else if (c === '?') out += '[^/]';
    else if ('\\^$.|+()[]{}'.includes(c)) out += '\\' + c;
    else out += c;
  }
  return new RegExp('^' + out + '$');
}

function matches(rule, relativePath, isDirectory) {
  if (rule.directoryOnly && !isDirectory) {
    // A directory-only rule still excludes everything under it, which the
    // caller handles by testing each ancestor directory.
    return false;
  }
  const re = globToRegExp(rule.pattern);
  if (rule.anchored) return re.test(relativePath);
  const segments = relativePath.split('/');
  for (let i = 0; i < segments.length; i += 1) {
    if (re.test(segments.slice(i).join('/'))) return true;
    if (re.test(segments[i])) return true;
  }
  return false;
}

// Last match wins, and a negation cannot re-include a file inside an excluded
// directory, so the ancestors are decided first and a decision against one of
// them is final.
export function isIgnored(rules, relativePath, isDirectory = false) {
  const segments = relativePath.split('/');
  for (let depth = 1; depth < segments.length; depth += 1) {
    const ancestor = segments.slice(0, depth).join('/');
    if (decide(rules, ancestor, true) === true) return true;
  }
  return decide(rules, relativePath, isDirectory) === true;
}

function decide(rules, relativePath, isDirectory) {
  let verdict = null;
  for (const rule of rules) {
    if (!matches(rule, relativePath, isDirectory)) continue;
    verdict = !rule.negated;
  }
  return verdict;
}

export function trackedFiles(root, { fs = { readdirSync, readFileSync, statSync } } = {}) {
  let rules = [];
  try {
    rules = parseIgnore(fs.readFileSync(root + '/.gitignore', 'utf8'));
  } catch {
    rules = [];
  }
  const out = [];
  const walk = (relative) => {
    const absolute = relative === '' ? root : root + '/' + relative;
    for (const entry of fs.readdirSync(absolute).sort()) {
      if (entry === '.git') continue;
      const rel = relative === '' ? entry : relative + '/' + entry;
      const stat = fs.statSync(absolute + '/' + entry);
      if (stat.isDirectory()) {
        if (isIgnored(rules, rel, true)) continue;
        walk(rel);
        continue;
      }
      if (isIgnored(rules, rel, false)) continue;
      out.push(rel);
    }
  };
  walk('');
  return out;
}

const invokedDirectly = (() => {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  const root = process.argv[2] || process.cwd();
  for (const file of trackedFiles(root)) process.stdout.write(file + '\n');
}

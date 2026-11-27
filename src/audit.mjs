// The audit: build a context for one file, run every area check over it, and
// return the findings.

import { mask, maskComments, dialectFor } from './scan/mask.mjs';
import { callsOf, functionsOf, conditionalRanges } from './scan/read.mjs';
import { parseConf, parseJsonConf } from './scan/conf.mjs';
import { byId, SEVERITIES } from './catalogue.mjs';

import * as renewals from './checks/renewals.mjs';
import * as dunning from './checks/dunning.mjs';
import * as paymentMethods from './checks/payment-methods.mjs';
import * as webhooks from './checks/webhooks.mjs';
import * as state from './checks/state.mjs';
import * as memberships from './checks/memberships.mjs';
import * as proration from './checks/proration.mjs';

export const checks = [renewals, dunning, paymentMethods, webhooks, state, memberships, proration];

export const INPUT_KINDS = ['php', 'js', 'html', 'json', 'conf'];

export function kindFor(path) {
  if (/\.php$/i.test(path)) return 'php';
  if (/\.(mjs|cjs|jsx?)$/i.test(path)) return 'js';
  if (/\.html?$/i.test(path)) return 'html';
  if (/\.json$/i.test(path)) return 'json';
  if (/\.conf$/i.test(path)) return 'conf';
  return null;
}

export function contextFor(path, text) {
  const kind = kindFor(path);
  if (kind === null) return null;
  const dialect = dialectFor(path);
  const masked = mask(text, dialect);
  const code = maskComments(text, dialect);
  const structural = dialect === 'php' || dialect === 'js';
  let config = null;
  let configError = null;
  if (kind === 'json') {
    try {
      config = parseJsonConf(text);
    } catch (err) {
      configError = err.message;
    }
  } else if (kind === 'conf') {
    config = parseConf(text);
  }
  return {
    path,
    kind,
    dialect,
    text,
    masked,
    code,
    calls: structural ? callsOf(masked, dialect) : [],
    functions: structural ? functionsOf(masked, dialect) : [],
    conditionals: structural ? conditionalRanges(masked) : [],
    config,
    configError,
  };
}

function orderOf(severity) {
  const i = SEVERITIES.indexOf(severity);
  return i === -1 ? SEVERITIES.length : i;
}

// A tool must not crash on malformed input. A file the readers cannot read is
// reported as unreadable and the rest of the tree is still audited.
export function auditText(path, text) {
  const ctx = contextFor(path, text);
  if (ctx === null) return { path, findings: [], skipped: true };
  if (ctx.configError !== null) {
    return { path, findings: [], unreadable: ctx.configError };
  }
  const found = [];
  for (const check of checks) {
    let result;
    try {
      result = check.run(ctx) || [];
    } catch (err) {
      return { path, findings: [], failed: check.id + ': ' + err.message };
    }
    for (const f of result) {
      if (!byId.has(f.id)) {
        return { path, findings: [], failed: check.id + ' raised an unknown finding id ' + f.id };
      }
      found.push({ ...f, path, area: byId.get(f.id).area });
    }
  }
  const seen = new Set();
  const unique = [];
  for (const f of found) {
    const key = f.id + '@' + f.severity + '@' + f.line + '@' + (f.detail || '');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(f);
  }
  unique.sort((a, b) => orderOf(a.severity) - orderOf(b.severity) || a.line - b.line || a.id.localeCompare(b.id));
  return { path, findings: unique };
}

export function tokensOf(findings) {
  return new Set(findings.map((f) => f.id + '@' + f.severity));
}

export function highestSeverity(findings) {
  let best = null;
  for (const f of findings) {
    if (best === null || orderOf(f.severity) < orderOf(best)) best = f.severity;
  }
  return best;
}

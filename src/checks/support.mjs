// Shared predicates for the area checks.
//
// Everything that looks for a shape reads ctx.masked. Everything that needs a
// value reads ctx.text at a range the masked copy produced.

import { lineAt, lineTextAt, matchBrace, insideAny, within } from '../scan/read.mjs';

export function callsNamed(ctx, pattern) {
  return ctx.calls.filter((c) => pattern.test(c.name));
}

export function calleeMatches(ctx, pattern) {
  return ctx.calls.filter((c) => pattern.test(c.callee));
}

// A value search reads the copy with comments blanked and strings kept, so a
// comment inside an argument list cannot be read as an argument.
export function argText(ctx, call) {
  return ctx.code.slice(call.argStart, call.argEnd);
}

export function rangeCode(ctx, range) {
  return ctx.code.slice(range.bodyStart, range.bodyEnd);
}

export function maskedArgText(ctx, call) {
  return ctx.masked.slice(call.argStart, call.argEnd);
}

export function lineOf(ctx, index) {
  return lineAt(ctx.text, index);
}

export function functionsMatching(ctx, pattern) {
  return ctx.functions.filter((f) => pattern.test(f.name));
}

export function callsInRange(ctx, range, pattern) {
  return ctx.calls.filter((c) => c.nameStart >= range.bodyStart && c.nameStart < range.bodyEnd && (!pattern || pattern.test(c.name)));
}

export function rangeText(ctx, range) {
  return ctx.code.slice(range.bodyStart, range.bodyEnd);
}

export function rangeMasked(ctx, range) {
  return ctx.masked.slice(range.bodyStart, range.bodyEnd);
}

// A scanner over source must not read the prose that explains it, so every
// text level search drops comment lines first. The masked copy has already
// blanked comment bodies; this drops whole lines that were nothing but a
// comment so a line based search cannot match the placeholder run.
export function codeLines(ctx) {
  return ctx.masked.split('\n').map((line, i) => ({ line, n: i + 1, raw: ctx.text.split('\n')[i] || '' }));
}

export function hasAnyCall(ctx, pattern) {
  return ctx.calls.some((c) => pattern.test(c.name));
}

export function hasAnyCallee(ctx, pattern) {
  return ctx.calls.some((c) => pattern.test(c.callee));
}

// One level of indirection: a call to a function declared in the same file is
// treated as the calls inside that function. Anything in another module is a
// declared limit.
export function callsThroughLocal(ctx, range, pattern) {
  const direct = callsInRange(ctx, range, pattern);
  if (direct.length > 0) return direct;
  const local = callsInRange(ctx, range, null)
    .map((c) => ctx.functions.find((f) => f.name === c.name))
    .filter(Boolean);
  for (const fn of local) {
    const inner = callsInRange(ctx, { bodyStart: fn.bodyStart, bodyEnd: fn.bodyEnd }, pattern);
    if (inner.length > 0) return inner;
  }
  return [];
}

// The body of a range together with the bodies of the functions declared in
// the same file that it calls. One level of indirection is worth following and
// two usually is not, so this does not recurse. Anything in another module is a
// declared limit.
export function rangesWithLocalCallees(ctx, range) {
  const ranges = [{ bodyStart: range.bodyStart, bodyEnd: range.bodyEnd }];
  const seen = new Set();
  for (const call of callsInRange(ctx, range, null)) {
    if (seen.has(call.name)) continue;
    seen.add(call.name);
    const fn = ctx.functions.find((f) => f.name === call.name);
    if (!fn || fn.bodyStart === range.bodyStart) continue;
    ranges.push({ bodyStart: fn.bodyStart, bodyEnd: fn.bodyEnd });
  }
  return ranges;
}

export function callsInRanges(ctx, ranges, pattern) {
  return ranges.flatMap((range) => callsInRange(ctx, range, pattern));
}

export function loopRanges(ctx) {
  return ctx.conditionals.filter((r) => /^(while|for|foreach)$/.test(r.kind));
}

export function inside(index, range) {
  return within(index, range);
}

export function insideRanges(index, ranges) {
  return insideAny(index, ranges);
}

// The hook registrations in the file, with the hook name read from the
// original text. A hook name given as a variable is not read and is a
// declared limit.
export function hooksOf(ctx) {
  const out = [];
  for (const call of ctx.calls) {
    if (!/^(add_action|add_filter)$/.test(call.name)) continue;
    const args = ctx.masked.slice(call.argStart, call.argEnd);
    const m = /^\s*(['"])/.exec(args);
    if (!m) { out.push({ call, name: null, dynamic: true }); continue; }
    const quote = m[1];
    const open = call.argStart + args.indexOf(quote);
    let close = open + 1;
    while (close < call.argEnd && ctx.masked[close] !== quote) close += 1;
    out.push({ call, name: ctx.text.slice(open + 1, close), dynamic: false });
  }
  return out;
}

export function callbackBodyFor(ctx, hook) {
  // The second argument of add_action, resolved one level: a string naming a
  // function declared in this file, or an inline closure.
  const args = ctx.masked.slice(hook.call.argStart, hook.call.argEnd);
  const closure = /\b(function|fn)\s*\(/.exec(args);
  if (closure) {
    const brace = ctx.masked.indexOf('{', hook.call.argStart + closure.index);
    if (brace !== -1 && brace < hook.call.argEnd) {
      const end = matchBrace(ctx.masked, brace);
      if (end !== -1) return { bodyStart: brace + 1, bodyEnd: end };
    }
    // A brace-less arrow has a body too: everything from the arrow to the end
    // of the call arguments. Without this a hook callback written as
    // `fn( $id ) => grant( $id )` had no body at all and nothing in it was read.
    const arrow = ctx.masked.indexOf('=>', hook.call.argStart + closure.index);
    if (arrow !== -1 && arrow < hook.call.argEnd) {
      return { bodyStart: arrow + 2, bodyEnd: hook.call.argEnd };
    }
  }
  const quotes = [...args.matchAll(/(['"])/g)];
  if (quotes.length >= 3) {
    const open = hook.call.argStart + quotes[2].index;
    const quote = ctx.masked[open];
    let close = open + 1;
    while (close < hook.call.argEnd && ctx.masked[close] !== quote) close += 1;
    const name = ctx.text.slice(open + 1, close);
    const fn = ctx.functions.find((f) => f.name === name);
    if (fn) return { bodyStart: fn.bodyStart, bodyEnd: fn.bodyEnd };
  }
  return null;
}

export function finding(id, severity, index, ctx, detail) {
  return { id, severity, line: lineAt(ctx.text, index), detail, path: ctx.path };
}

export function lineTextFor(ctx, index) {
  return lineTextAt(ctx.text, index);
}

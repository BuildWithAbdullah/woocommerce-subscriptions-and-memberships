// Structural helpers over a masked copy of PHP or JavaScript source.
//
// Everything here takes the MASKED text, because brace and parenthesis
// matching is only sound once strings and comments have been blanked. Where a
// caller needs a value rather than a shape, these functions hand back a range
// and the caller slices the ORIGINAL text at that range.

const IDENT = /[A-Za-z0-9_$\\]/;

// A keyword followed by a parenthesis is not a call. Without this the first
// call inside any guarded block is the guard itself, and every check that takes
// the first call in a range is reading the wrong thing.
const KEYWORDS = {
  php: new Set([
    'if', 'elseif', 'else', 'while', 'for', 'foreach', 'switch', 'match', 'catch',
    'function', 'fn', 'array', 'list', 'isset', 'unset', 'empty', 'echo', 'print',
    'return', 'new', 'clone', 'require', 'require_once', 'include', 'include_once',
    'and', 'or', 'xor', 'use', 'declare', 'exit', 'die', 'yield', 'throw',
  ]),
  js: new Set([
    'if', 'else', 'while', 'for', 'switch', 'catch', 'function', 'return', 'typeof',
    'await', 'new', 'do', 'delete', 'void', 'instanceof', 'in', 'of', 'yield', 'throw',
  ]),
};

export function matchParen(masked, open) {
  if (masked[open] !== '(') return -1;
  let depth = 0;
  for (let i = open; i < masked.length; i += 1) {
    const c = masked[i];
    if (c === '(') depth += 1;
    else if (c === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function matchBrace(masked, open) {
  if (masked[open] !== '{') return -1;
  let depth = 0;
  for (let i = open; i < masked.length; i += 1) {
    const c = masked[i];
    if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

export function lineTextAt(text, index) {
  let start = index;
  while (start > 0 && text[start - 1] !== '\n') start -= 1;
  let end = index;
  while (end < text.length && text[end] !== '\n') end += 1;
  return text.slice(start, end);
}

// A dotted callee path is read backwards from the opening parenthesis over
// identifier characters and the dialect's member separators. It deliberately
// refuses to cross a closing parenthesis, because `a(b).c(` is two calls and
// not a callee named `a(b).c`. The raw line text is returned alongside so a
// check that needs the chained form can match on it.
function calleeBefore(masked, parenIndex, separators) {
  let i = parenIndex - 1;
  while (i >= 0 && /\s/.test(masked[i])) i -= 1;
  const end = i + 1;
  let crossedCall = false;
  for (;;) {
    if (i >= 0 && masked[i] === ')') { crossedCall = true; break; }
    let moved = false;
    while (i >= 0 && IDENT.test(masked[i])) { i -= 1; moved = true; }
    let sep = null;
    for (const s of separators) {
      if (i - s.length + 1 >= 0 && masked.slice(i - s.length + 1, i + 1) === s) { sep = s; break; }
    }
    if (sep) {
      i -= sep.length;
      let j = i;
      while (j >= 0 && /\s/.test(masked[j])) j -= 1;
      i = j;
      continue;
    }
    if (!moved) break;
    break;
  }
  const start = i + 1;
  if (start >= end) return null;
  return { text: masked.slice(start, end), start, end, crossedCall };
}

export function callsOf(masked, dialect = 'php') {
  const separators = dialect === 'php' ? ['->', '::', '\\'] : ['?.', '.'];
  const calls = [];
  for (let i = 0; i < masked.length; i += 1) {
    if (masked[i] !== '(') continue;
    const callee = calleeBefore(masked, i, separators);
    if (!callee) continue;
    if (!/[A-Za-z0-9_$]$/.test(callee.text)) continue;
    const close = matchParen(masked, i);
    if (close === -1) continue;
    const parts = callee.text.split(/->|::|\?\.|\.|\\/).filter(Boolean);
    const name = parts[parts.length - 1] || '';
    if (parts.length === 1 && (KEYWORDS[dialect] || new Set()).has(name)) continue;
    calls.push({
      callee: callee.text.trim(),
      name,
      crossedCall: callee.crossedCall,
      nameStart: callee.start,
      argStart: i + 1,
      argEnd: close,
      end: close + 1,
      line: lineAt(masked, callee.start),
    });
  }
  return calls;
}

export function argsRange(call) {
  return [call.argStart, call.argEnd];
}

// String literal values inside a call's argument list, read from the ORIGINAL
// text. The masked copy is used only to find the quote positions.
export function literalArgs(masked, original, call) {
  const values = [];
  let i = call.argStart;
  let depth = 0;
  while (i < call.argEnd) {
    const c = masked[i];
    if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    else if ((c === "'" || c === '"') && depth >= 0) {
      let j = i + 1;
      while (j < call.argEnd && masked[j] !== c) j += 1;
      values.push(original.slice(i + 1, j));
      i = j + 1;
      continue;
    }
    i += 1;
  }
  return values;
}

export function numericArgs(masked, original, call) {
  const text = original.slice(call.argStart, call.argEnd);
  const out = [];
  const re = /(?<![A-Za-z0-9_$])(\d+(?:\.\d+)?)(?![A-Za-z0-9_$])/g;
  let m = re.exec(text);
  while (m) {
    out.push(Number(m[1]));
    m = re.exec(text);
  }
  return out;
}

export function functionsOf(masked, dialect = 'php') {
  const out = [];
  const re = dialect === 'php'
    ? /\bfunction\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g
    : /\b(?:function\s+([A-Za-z_$][A-Za-z0-9_$]*)|(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?(?:function\b|\())/g;
  let m = re.exec(masked);
  while (m) {
    const name = m[1] || m[2];
    const brace = masked.indexOf('{', m.index + m[0].length - 1);
    const close = brace === -1 ? -1 : matchBrace(masked, brace);
    if (name && close !== -1) out.push({ name, start: m.index, bodyStart: brace + 1, bodyEnd: close, declEnd: m.index + m[0].length });
    m = re.exec(masked);
  }
  return out;
}

// Every conditional body in the file, as a range. A conditional you cannot
// evaluate is still a guard, so any `if` counts.
export function conditionalRanges(masked) {
  const ranges = [];
  const re = /\b(if|elseif|else\s+if|switch|while|for|foreach)\s*\(/g;
  let m = re.exec(masked);
  while (m) {
    const open = masked.indexOf('(', m.index);
    const close = matchParen(masked, open);
    if (close !== -1) {
      let i = close + 1;
      while (i < masked.length && /\s/.test(masked[i])) i += 1;
      if (masked[i] === '{') {
        const end = matchBrace(masked, i);
        if (end !== -1) ranges.push({ start: m.index, bodyStart: i + 1, bodyEnd: end, kind: m[1].replace(/\s+/g, ' ') });
      } else if (masked[i] === ':') {
        ranges.push({ start: m.index, bodyStart: i + 1, bodyEnd: masked.length, kind: m[1].replace(/\s+/g, ' ') });
      } else {
        let end = i;
        while (end < masked.length && masked[end] !== ';' && masked[end] !== '\n') end += 1;
        ranges.push({ start: m.index, bodyStart: i, bodyEnd: end, kind: m[1].replace(/\s+/g, ' ') });
      }
    }
    m = re.exec(masked);
  }
  return ranges;
}

export function within(index, range) {
  return index >= range.bodyStart && index < range.bodyEnd;
}

export function insideAny(index, ranges) {
  return ranges.some((r) => within(index, r));
}

// One level of indirection is worth following and two usually is not. A call
// to a function declared in the same file resolves to that function's body;
// anything in another module is a declared limit.
export function bodyOfLocal(masked, functions, name) {
  const fn = functions.find((f) => f.name === name);
  if (!fn) return null;
  return { start: fn.bodyStart, bodyStart: fn.bodyStart, bodyEnd: fn.bodyEnd };
}

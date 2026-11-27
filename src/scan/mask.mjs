// A scanner that looks for code must not read code quoted inside a string.
//
// mask() returns a copy of the source in which every string literal, template
// literal, regular expression literal, comment, heredoc body and nowdoc body
// has been replaced by a run of placeholder characters of exactly the same
// length. Newlines are kept, so offsets and line numbers in the masked copy
// line up with the original byte for byte.
//
// Every scanner in this package runs over the masked copy. A check that needs
// a value out of a string reads the original text at a range the masked copy
// gave it, because in the masked copy the value has been blanked.

export const FILL = '\u0001';

const IDENT = /[A-Za-z0-9_\u0080-￿$]/;

function blank(out, start, end) {
  for (let i = start; i < end && i < out.length; i += 1) {
    if (out[i] !== '\n') out[i] = FILL;
  }
}

function applyRanges(src, ranges, kinds) {
  const out = Array.from(src);
  for (const range of ranges) {
    if (!kinds.includes(range.kind)) continue;
    blank(out, range.start, range.end);
  }
  return out.join('');
}

function maskPhp(src, out) {
  const push = (start, end, kind) => out.push({ start, end, kind });
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '/' && next === '/') {
      // A line comment, except where the two slashes are the scheme separator
      // of a URL sitting in unquoted markup.
      if (src[i - 1] === ':') { i += 2; continue; }
      let j = i + 2;
      while (j < n && src[j] !== '\n') j += 1;
      push(i, j, 'comment');
      i = j;
      continue;
    }
    if (c === '#' && next === '[') {
      // An attribute, not a comment. Leave it readable.
      i += 2;
      continue;
    }
    if (c === '#') {
      let j = i + 1;
      while (j < n && src[j] !== '\n') j += 1;
      push(i, j, 'comment');
      i = j;
      continue;
    }
    if (c === '/' && next === '*') {
      let j = i + 2;
      while (j < n && !(src[j] === '*' && src[j + 1] === '/')) j += 1;
      j = Math.min(n, j + 2);
      push(i, j, 'comment');
      i = j;
      continue;
    }
    if (c === '<' && src.startsWith('<<<', i)) {
      const m = /^<<<[ \t]*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1\r?\n/.exec(src.slice(i));
      if (m) {
        const bodyStart = i + m[0].length;
        const label = m[2];
        const closer = new RegExp('^[ \\t]*' + label + '\\b', 'm');
        const rest = src.slice(bodyStart);
        const found = closer.exec(rest);
        const bodyEnd = found ? bodyStart + found.index : n;
        push(bodyStart, bodyEnd, 'string');
        i = found ? bodyStart + found.index + found[0].length : n;
        continue;
      }
    }
    if (c === "'" || c === '"' || c === '`') {
      const simple = c === "'";
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') {
          if (!simple || src[j + 1] === '\\' || src[j + 1] === "'") { j += 2; continue; }
          j += 1;
          continue;
        }
        if (src[j] === c) break;
        j += 1;
      }
      push(i + 1, Math.min(j, n), 'string');
      i = Math.min(j + 1, n);
      continue;
    }
    i += 1;
  }
}

function regexAllowedAfter(src, idx) {
  let j = idx - 1;
  while (j >= 0 && /\s/.test(src[j])) j -= 1;
  if (j < 0) return true;
  const ch = src[j];
  if (IDENT.test(ch)) {
    let k = j;
    while (k >= 0 && IDENT.test(src[k])) k -= 1;
    const word = src.slice(k + 1, j + 1);
    return ['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'instanceof', 'new', 'do', 'else', 'yield', 'await'].includes(word);
  }
  return !(ch === ')' || ch === ']' || ch === '}');
}

function maskJs(src, out) {
  const push = (start, end, kind) => out.push({ start, end, kind });
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '/' && next === '/') {
      let j = i + 2;
      while (j < n && src[j] !== '\n') j += 1;
      push(i, j, 'comment');
      i = j;
      continue;
    }
    if (c === '/' && next === '*') {
      let j = i + 2;
      while (j < n && !(src[j] === '*' && src[j + 1] === '/')) j += 1;
      j = Math.min(n, j + 2);
      push(i, j, 'comment');
      i = j;
      continue;
    }
    if (c === '/' && regexAllowedAfter(src, i)) {
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '[') inClass = true;
        else if (src[j] === ']') inClass = false;
        else if (src[j] === '/' && !inClass) { closed = true; break; }
        j += 1;
      }
      if (closed) {
        let k = j + 1;
        while (k < n && /[a-z]/.test(src[k])) k += 1;
        push(i + 1, j, 'string');
        i = k;
        continue;
      }
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c || src[j] === '\n') break;
        j += 1;
      }
      push(i + 1, Math.min(j, n), 'string');
      i = Math.min(j + 1, n);
      continue;
    }
    if (c === '`') {
      // The whole template literal is blanked, substitutions included. A call
      // written inside a substitution is therefore invisible to every scanner
      // in this package. That is a declared limit.
      let j = i + 1;
      let depth = 0;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '$' && src[j + 1] === '{') { depth += 1; j += 2; continue; }
        if (src[j] === '}' && depth > 0) { depth -= 1; j += 1; continue; }
        if (src[j] === '`' && depth === 0) break;
        j += 1;
      }
      push(i + 1, Math.min(j, n), 'string');
      i = Math.min(j + 1, n);
      continue;
    }
    i += 1;
  }
}

function maskHtml(src, out) {
  const push = (start, end, kind) => out.push({ start, end, kind });
  let i = 0;
  const n = src.length;
  while (i < n) {
    if (src.startsWith('<!--', i)) {
      let j = src.indexOf('-->', i + 4);
      j = j === -1 ? n : j + 3;
      push(i, j, 'comment');
      i = j;
      continue;
    }
    const c = src[i];
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < n && src[j] !== c) j += 1;
      push(i + 1, Math.min(j, n), 'string');
      i = Math.min(j + 1, n);
      continue;
    }
    i += 1;
  }
}

export function dialectFor(path) {
  if (/\.php$/i.test(path)) return 'php';
  if (/\.(mjs|cjs|jsx?|ts)$/i.test(path)) return 'js';
  if (/\.html?$/i.test(path)) return 'html';
  return 'text';
}

export function rangesOf(src, dialect = 'js') {
  const ranges = [];
  if (dialect === 'php') maskPhp(src, ranges);
  else if (dialect === 'html') maskHtml(src, ranges);
  else if (dialect === 'js') maskJs(src, ranges);
  return ranges;
}

// Everything quoted or commented is blanked. This is what a scanner looking
// for a shape reads.
export function mask(src, dialect = 'js') {
  return applyRanges(src, rangesOf(src, dialect), ['string', 'comment']);
}

// Only comments are blanked, so string contents survive. This is what a check
// that needs a value reads, and it is the reason a scanner cannot report the
// prose that explains it.
export function maskComments(src, dialect = 'js') {
  return applyRanges(src, rangesOf(src, dialect), ['comment']);
}

export function lineOf(src, index) {
  let line = 1;
  for (let i = 0; i < index && i < src.length; i += 1) {
    if (src[i] === '\n') line += 1;
  }
  return line;
}

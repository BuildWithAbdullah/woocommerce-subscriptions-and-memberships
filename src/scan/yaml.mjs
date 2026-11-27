// A reader for the subset of block YAML this repository's own workflow file is
// written in: nested mappings indented by two spaces, block sequences, plain
// scalars, quoted scalars and inline flow sequences of plain scalars.
//
// A claim about the CI matrix has to read the matrix rather than grep the
// workflow text for a version string, because other steps in the same file
// pin the same version and a text search is satisfied by any of them. That is
// what this reader exists for.
//
// What it does not handle, and what is therefore declared as a limit: anchors
// and aliases, flow mappings, block scalars, multiple documents in one file
// and tags.

import { stripBom } from './conf.mjs';

function coerceScalar(raw) {
  const v = raw.trim();
  if (v === '' || v === '~' || v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+$/.test(v)) return Number(v);
  if (/^(['"])(.*)\1$/.test(v)) return v.replace(/^(['"])(.*)\1$/, '$2');
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (inner === '') return [];
    return inner.split(',').map((p) => coerceScalar(p));
  }
  if (v.startsWith('|') || v.startsWith('>')) {
    throw new Error('yaml: block scalars are not read by this reader');
  }
  if (v.startsWith('{')) {
    throw new Error('yaml: flow mappings are not read by this reader');
  }
  if (v.startsWith('&') || v.startsWith('*')) {
    throw new Error('yaml: anchors and aliases are not read by this reader');
  }
  return v;
}

function indentOf(line) {
  const m = /^(\s*)/.exec(line);
  return m[1].length;
}

function parseBlock(lines, start, indent) {
  // Returns [value, nextIndex].
  let i = start;
  let map = null;
  let seq = null;
  while (i < lines.length) {
    const raw = lines[i];
    if (raw.trim() === '' || raw.trim().startsWith('#')) { i += 1; continue; }
    const ind = indentOf(raw);
    if (ind < indent) break;
    if (ind > indent) throw new Error('yaml: unexpected indentation at line ' + (i + 1));
    const body = raw.trim();
    if (body.startsWith('- ') || body === '-') {
      if (map) throw new Error('yaml: sequence item inside a mapping at line ' + (i + 1));
      seq = seq || [];
      const rest = body === '-' ? '' : body.slice(2);
      if (rest === '') {
        const [v, next] = parseBlock(lines, i + 1, indent + 2);
        seq.push(v);
        i = next;
        continue;
      }
      const colon = splitKey(rest);
      if (colon) {
        const inner = {};
        const [k, v] = colon;
        if (v === '') {
          const [nested, next] = parseBlock(lines, i + 1, ind + 2 + 2);
          inner[k] = nested;
          i = next;
        } else {
          inner[k] = coerceScalar(v);
          i += 1;
          const [more, next] = parseBlock(lines, i, ind + 2);
          if (more && typeof more === 'object' && !Array.isArray(more)) Object.assign(inner, more);
          i = next;
        }
        seq.push(inner);
        continue;
      }
      seq.push(coerceScalar(rest));
      i += 1;
      continue;
    }
    const kv = splitKey(body);
    if (!kv) throw new Error('yaml: line is neither a mapping nor a sequence item at line ' + (i + 1));
    if (seq) throw new Error('yaml: mapping key inside a sequence at line ' + (i + 1));
    map = map || {};
    const [key, value] = kv;
    if (value === '') {
      const [v, next] = parseBlock(lines, i + 1, ind + 2);
      map[key] = v;
      i = next;
    } else {
      map[key] = coerceScalar(value);
      i += 1;
    }
  }
  if (seq) return [seq, i];
  if (map) return [map, i];
  return [null, i];
}

function splitKey(body) {
  let depth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const c = body[i];
    if (c === '[') depth += 1;
    else if (c === ']') depth -= 1;
    else if (c === '"' || c === "'") {
      const j = body.indexOf(c, i + 1);
      i = j === -1 ? body.length : j;
    } else if (c === ':' && depth === 0 && (i + 1 === body.length || /\s/.test(body[i + 1]))) {
      return [body.slice(0, i).replace(/^(['"])(.*)\1$/, '$2').trim(), body.slice(i + 1).trim()];
    }
  }
  return null;
}

export function parseYaml(text) {
  const src = stripBom(String(text));
  const lines = src.split(/\r?\n/).filter((l) => !/^\s*#/.test(l));
  const [value] = parseBlock(lines, 0, 0);
  return value === null ? {} : value;
}

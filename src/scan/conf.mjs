// A reader for the flat `key = value` configuration files that gateway and
// dunning plugins ship. It handles comments, quoted values, booleans, numbers
// and comma separated lists.
//
// What it does not handle, and what is therefore declared as a limit: section
// headers, values continued across more than one line, and interpolation of
// one key into another.

export function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function coerce(raw) {
  const v = raw.trim();
  if (v === '') return '';
  if (/^(true|yes|on)$/i.test(v)) return true;
  if (/^(false|no|off)$/i.test(v)) return false;
  if (/^-?\d+$/.test(v)) return Number(v);
  if (/^-?\d*\.\d+$/.test(v)) return Number(v);
  if (/^(['"]).*\1$/.test(v)) return v.slice(1, -1);
  if (v.includes(',')) return v.split(',').map((p) => coerce(p));
  return v;
}

export function parseConf(text) {
  const src = stripBom(String(text));
  const out = {};
  const lines = src.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith(';')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key === '') continue;
    out[key] = coerce(trimmed.slice(eq + 1));
  }
  return out;
}

// A single value where a list is allowed is a one element list. Reading it as
// an empty list means every rule about that field silently does not apply.
export function asList(value) {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.filter((v) => v !== null && v !== undefined);
  return [value];
}

// A duration written the way these files write it. Returns minutes, or null
// when the value is not a duration this reader evaluates. A value given as a
// named constant is not evaluated and is a declared limit.
export function durationMinutes(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(minute|minutes|min|mins|hour|hours|hr|hrs|day|days|week|weeks)\s*$/i.exec(value);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit.startsWith('min')) return n;
  if (unit.startsWith('h')) return n * 60;
  if (unit.startsWith('d')) return n * 60 * 24;
  return n * 60 * 24 * 7;
}

export function parseJsonConf(text) {
  const src = stripBom(String(text));
  return JSON.parse(src);
}

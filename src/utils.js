// Coerce the dataset's inconsistently-typed numeric fields to an integer.
// The lineup/bench entries store goals/assists/cards as strings that are
// sometimes "0", sometimes the literal string "null", sometimes "1", and are
// occasionally missing entirely. Anything that isn't a finite number becomes 0.
export function safeInt(value) {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : 0;
  const trimmed = String(value).trim();
  if (trimmed === "" || trimmed.toLowerCase() === "null") return 0;
  const n = Number.parseInt(trimmed, 10);
  return Number.isFinite(n) ? n : 0;
}

// Percentile rank of value v within arr, scaled to 0-100:
//   percentile = (count of elements <= v) / arr.length * 100
// An empty array yields 0 (no peers to compare against).
export function percentile(arr, v) {
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  let countLEq = 0;
  for (const x of arr) {
    if (x <= v) countLEq += 1;
  }
  return (countLEq / arr.length) * 100;
}

// Sample mean of an array of numbers (0 for empty).
export function mean(arr) {
  if (!arr || arr.length === 0) return 0;
  return arr.reduce((s, x) => s + x, 0) / arr.length;
}

// Population variance of an array of numbers (0 for arrays of length < 2).
export function variance(arr) {
  if (!arr || arr.length < 2) return 0;
  const m = mean(arr);
  return arr.reduce((s, x) => s + (x - m) ** 2, 0) / arr.length;
}

// Round to a fixed number of decimals, returning a Number (1 by default).
export function round(value, decimals = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) return value;
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

// The source JSON is double-encoded: many names contain literal "\uXXXX" escape
// sequences as text (e.g. "L. Modri\u0107" instead of "L. Modrić"). Decode those
// back into real characters so names display and match correctly.
export function decodeUnicodeEscapes(str) {
  if (typeof str !== "string" || str.indexOf("\\u") === -1) return str;
  return str.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
    String.fromCharCode(Number.parseInt(hex, 16))
  );
}

// Normalize a string for forgiving search: decode escapes, strip diacritics,
// and lowercase, so "modric" matches "Modrić" and "mbappe" matches "Mbappé".
export function normalizeText(str) {
  if (str === null || str === undefined) return "";
  return decodeUnicodeEscapes(String(str))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

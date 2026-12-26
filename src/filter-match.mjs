// SPDX-License-Identifier: AGPL-3.0-or-later
import { normalize } from "./core.mjs";

export function filterMatches(value, pattern, { exact = false } = {}) {
  value = normalize(value); pattern = normalize(pattern);
  if (exact) return value === pattern;
  if (!/[*?]/u.test(pattern)) return value.includes(pattern);
  return compileNormalizedFilter(pattern)(value);
}

// Both operands have already been folded. A substring glob with no "?"
// reduces to an ordered series of literal fragments, including for astral
// characters. Never compile user text as a regular expression.
export function compileNormalizedFilter(pattern) {
  if (!pattern.includes("?")) {
    const parts = pattern.split("*").filter(Boolean);
    if (!parts.length) return () => true;
    if (parts.length === 1) return value => value.includes(parts[0]);
    return value => {
      let start = 0;
      for (const part of parts) {
        const at = value.indexOf(part, start);
        if (at < 0) return false;
        start = at + part.length;
      }
      return true;
    };
  }
  const glob = [...`*${pattern}*`];
  return value => globMatches([...value], glob);
}

function globMatches(text, glob) {
  let i = 0, j = 0, star = -1, retry = 0;
  while (i < text.length) {
    if (glob[j] === "*") { star = j++; retry = i; }
    else if (glob[j] === "?" || glob[j] === text[i]) { i++; j++; }
    else if (star >= 0) { j = star + 1; i = ++retry; }
    else return false;
  }
  while (glob[j] === "*") j++;
  return j === glob.length;
}

import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../src/core.mjs";

function* strings(alphabet, max, prefix = "") {
  yield prefix;
  if (max > 0) for (const value of alphabet) yield* strings(alphabet, max - 1, prefix + value);
}

// For ASCII, each normalized character represents either one original character
// or one whole whitespace run. Keep the spans instead of applying sparse offsets.
function asciiRanges(text, needle, fulltext) {
  const chunks = value => [...value.matchAll(fulltext ? /[\s-]+|[^\s-]/gu : /\s+|\S/gu)];
  const char = ([value]) => /^[\s-]/u.test(value) && (fulltext || value !== "-") ? " " : value.toLowerCase();
  const source = chunks(text);
  const query = chunks(needle).map(char).join("").trim();
  const folded = source.map(char).join(""), ranges = [];
  if (!query.length) return ranges;
  for (let index = 0; index + query.length <= folded.length;) {
    if (!folded.startsWith(query, index)) { index++; continue; }
    const first = source[index], last = source[index + query.length - 1];
    ranges.push({ start: first.index, end: last.index + last[0].length });
    index += query.length;
  }
  return ranges;
}

test("ASCII highlighting agrees with a span oracle over whitespace, hyphens and repeated text", () => {
  for (const text of strings(["A", "b", " ", "-", "\t", "\r", "\n"], 4)) {
    for (const query of ["", "a", "aa", "B", "a b", "a-b", "-", "-b", " a\tb ", "b-", " b a"]) {
      for (const fulltext of [false, true]) {
        assert.deepEqual(core.matchRanges(text, query, { fulltext }), asciiRanges(text, query, fulltext), JSON.stringify({ text, query, fulltext }));
      }
    }
  }
});

test("reusable range matcher returns the same original offsets even after queries jump backwards", () => {
  assert.equal(typeof core.rangeMatcher, "function");
  for (const text of [" a\t\nA a\t- b b -  c", "ΟΣ; Straße; Cafe\u0301; 🙂; 冰‑心; LAST\r\n  a", "\v\f\n-\r", "\x00\x7f A  a"]) {
    for (const fulltext of [false, true]) {
      const find = core.rangeMatcher(text, { fulltext });
      for (const query of ["b", "last", "a", "strasse", "cafe", "οσ", "🙂", "冰 心", "", "b", "a"]) {
        assert.deepEqual(find(query), core.matchRanges(text, query, { fulltext }), JSON.stringify({ text, query, fulltext }));
      }
    }
  }
});

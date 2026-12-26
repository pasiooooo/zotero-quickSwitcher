// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import {
  addInline, insertSuggestion, nativeQuerySpec, parseSearchInput, suggestions, usesMissingPDF, yearComparison
} from "../src/inline-query.mjs";
import { DEFAULT_PREFIXES, removeLauncherFilter } from "../src/launcher-query.mjs";
import { inputScopeBlocks } from "../src/input-scopes.mjs";
import { encodeSavedSpec } from "../src/saved-queries.mjs";
import { SearchService, queryEvidenceSpec } from "../src/search.mjs";

const scope = { type: "library", libraryID: 7 };
function host(t, extra = {}) {
  const previous = globalThis.Zotero;
  globalThis.Zotero = { FileTypes: { getID: name => name === "pdf" && 4 },
    SearchConditions: { hasOperator: (field, operator) => field === "DOI" && operator === "isEmpty" }, ...extra };
  t.after(() => { globalThis.Zotero = previous; });
}
function emit(text, negative = false) {
  const rows = [];
  addInline({ addCondition(...args) { rows.push(args); } }, text, negative);
  return rows;
}
function fieldTokens(text) {
  return Array.from(text.matchAll(/\b(by|title|year):("[^"]*"|[^ ()"]+)/gu), m => {
    const start = m.index, op = start + m[1].length, end = start + m[0].length;
    return [{ type: "field", start, end: op }, { type: "operator", start: op, end: op + 1 },
      { type: "value", start: op + 1, end }];
  }).flat();
}
const parse = (text, prefixes = DEFAULT_PREFIXES) => parseSearchInput(text, "items", -1, prefixes, { tokenize: fieldTokens });

test("grouped native fields translate only at execution, with the correct child level", t => {
  const fields = {
    "attachment title": { condition: "title", level: "attachment" },
    "标题": { condition: "title" },
    "文本注释": { condition: "annotationText", level: "annotation" }
  };
  const calls = [];
  let scans = 0;
  const localized = {
    getFieldNames: () => { scans++; return Object.keys(fields); },
    getField: name => fields[name] || false,
    parse(text) {
      calls.push(text);
      const [name, value] = text.split(":");
      if (!fields[name]) return null;
      return { tree: { children: [{ ...fields[name], operator: "contains", value: JSON.parse(value) }] } };
    }
  };
  host(t, { SearchQuery: localized });
  for (const [key, local] of [["title", "标题"], ["annotation text", "文本注释"]]) {
    const text = key + ":(slow slip)";
    const q = parseSearchInput(text, "items", text.length);
    assert.equal(q.queryTree.inline, key + ':"slow slip"');
    assert.equal(q.inlineRanges[0].level, fields[local].level);
    assert.equal(q.inlineRanges[0].end, text.length);
    const conditions = emit(q.queryTree.inline);
    assert.equal(calls.at(-1), local + ':"slow slip"');
    assert.ok(conditions.some(([field, op, value]) => field === fields[local].condition && op === "contains" && value === "slow slip"));
    assert.equal(conditions.some(([name, level]) => name === "resultLevel" && level === "annotation"), key === "annotation text");
  }
  assert.equal(scans, 1);
  assert.throws(() => emit("unsupported:field"));
});

test("mixed queries retain Zotero spans and the exact guide positions in the original UTF-16 string", () => {
  const input = '/(地震📚) by:"E Smith" year:2015-2024 #(精读)';
  const q = parse(input);
  assert.deepEqual(q.filters.map(f => [f.type, f.value]), [["directory", "地震📚"], ["tag", "精读"]]);
  assert.deepEqual(q.queryTree.children.map(c => c.inline ?? c.filterIndex), [0, 'by:"E Smith"', "year:2015-2024", 1]);
  assert.deepEqual(q.inlineRanges.map(r => input.slice(r.start, r.end)), ['by:"E Smith"', "year:2015-2024"]);
  assert.equal(inputScopeBlocks(input, [], q).filter(b => b.type === "native").length, 2);
  const edit = removeLauncherFilter(input, q.filters[1], DEFAULT_PREFIXES, q);
  assert.equal(edit.caret, edit.value.length);
  assert.deepEqual(parse(edit.value).queryTree.children.map(c => c.inline ?? c.filterIndex), [0, 'by:"E Smith"', "year:2015-2024"]);
  assert.equal(parse(edit.value).filters[0].value, "地震📚");
});

test("native field names inside a picker stay literal, also after a prefix change", () => {
  const prefixes = { ...DEFAULT_PREFIXES, tag: "~" };
  const q = parse("~(year:2019) by:Smith", prefixes);
  assert.deepEqual(q.filters.map(f => f.value), ["year:2019"]);
  assert.equal(q.queryTree.children[1].inline, "by:Smith");
  assert.equal(parseSearchInput("#(color:yellow)").inlineRanges, undefined);
  assert.equal(parseSearchInput('"has:pdf"').inlineRanges, undefined);
  assert.equal(parseSearchInput("has:pdf", "outline").inlineRanges, undefined);
  assert.equal(parseSearchInput("notes:>=").complete, false);
  assert.equal(parseSearchInput("empty:").complete, false);
});

test("a lowercase native join outside the pickers honors grouping and never edits quoted text", () => {
  const q = parse('by:"Title or Name" and (#(target) or title:Delta)');
  assert.equal(q.queryTree.op, "AND");
  assert.equal(q.queryTree.children[0].inline, 'by:"Title or Name"');
  assert.equal(q.queryTree.children[1].op, "OR");
  assert.equal(q.queryTree.children[1].children[1].inline, "title:Delta");
});

test("a pure query delegates to the window's native parser with the selected library and mode", t => {
  const win = {}, conditions = [{ condition: "creator", operator: "contains", value: "Smith" }];
  host(t, { Prefs: { getForWindow: w => w === win && "titleCreatorYear" }, SearchQuery: {
    getSearch(text, options) {
      assert.equal(text, "by:Smith");
      assert.deepEqual(options, { libraryID: 7, mode: "titleCreatorYear" });
      return { toJSON: () => ({ conditions }) };
    }
  } });
  const q = parse(">by:Smith");
  assert.equal(q.current, true);
  assert.deepEqual(nativeQuerySpec(q, win, scope).nativeConditions, conditions);
  assert.deepEqual(nativeQuerySpec({ ...q, complete: false }, win, scope), {});
});

test("year bounds are inclusive, preserve NOT, and do not depend on cached year values", async () => {
  const c = (operator, value) => ({ condition: "date", operator, value });
  assert.deepEqual(yearComparison("2015–2024"), { join: "all", conditions: [c("isAfter", "2014"), c("isBefore", "2025")] });
  assert.deepEqual(yearComparison("2015-2024", true), { join: "any", conditions: [c("isBefore", "2015"), c("isAfter", "2024")] });
  assert.deepEqual(yearComparison(">=2020", true).conditions, [c("isBefore", "2020")]);
  assert.deepEqual(yearComparison("≤2024").conditions, [c("isBefore", "2025")]);
  assert.equal(yearComparison("201*"), null);
  assert.throws(() => yearComparison("2020-2015"));
  const service = Object.create(SearchService.prototype);
  service.fieldRows = () => assert.fail("no date index scan for a numeric range");
  const spec = await service.prepare({ scope, filters: [{ type: "year", value: "2015-2024" }], queryTree: { filterIndex: 0 } });
  assert.deepEqual(queryEvidenceSpec(spec).nativeConditions.filter(c => c.condition === "date").map(c => c.value), ["2014", "2025"]);
});

test("shortcut compilation keeps exact operators and rejects incomplete or unrecognized fields", t => {
  host(t);
  for (const [text, condition, operator, value] of [
    ["has:pdf", "fileTypeID", "is", "4"], ["has:annotation", "numAnnotations", "isGreaterThan", "0"],
    ["has:!note", "numNotes", "is", "0"], ["notes:>=2", "numNotes", "isGreaterThan", "1"],
    ["notes:<=2", "numNotes", "isLessThan", "3"], ["notes:!=3", "numNotes", "isNot", "3"],
    ["empty:doi", "DOI", "isEmpty", ""], ["added:2026-12", "dateAdded", "is", "2026-12"],
    ["color:yellow", "annotationColor", "is", "#ffd400"]
  ]) assert.deepEqual(emit(text), [[condition, operator, value]], text);
  assert.deepEqual(emit("notes:>=2", true), [["numNotes", "isLessThan", "2"]]);
  for (const input of ["has:", "has:unknown", "has:constructor", "empty:bogus", "notes:<", "notes:99x", "notes:999999999999999999999"]) {
    assert.throws(() => emit(input), input);
  }
});

test("missing-PDF membership is dynamic, even in a saved negative subtree, and is cleaned up once", async t => {
  const sql = [];
  host(t, { DB: { queryAsync: async q => sql.push(q) }, Notifier: { registerObserver: () => 1, unregisterObserver: () => {} } });
  const service = new SearchService({});
  const query = parseSearchInput("NOT has:pdf OR notes:>=2");
  assert.equal(usesMissingPDF(query.queryTree), true);
  assert.equal(usesMissingPDF(parseSearchInput("NOT has:!pdf").queryTree), false);
  const stored = encodeSavedSpec({ scope, rawText: "NOT has:pdf OR notes:>=2", queryTree: query.queryTree });
  assert.equal(usesMissingPDF(stored.queryTree), true);
  assert.equal(JSON.stringify(stored).includes("tempTable"), false);
  const spec = { ...stored, scope };
  await Promise.all([service.prepare(spec), service.prepare(spec)]);
  assert.equal(sql.length, 1);
  assert.match(sql[0], /CREATE TEMP VIEW|CREATE TEMPORARY VIEW/u);
  assert.deepEqual(emit("has:pdf", true), [["tempTable", "is", "qsWithoutPDF"]]);
  await service.destroy();
  assert.match(sql[1], /^DROP VIEW/u);
});

test("completion inserts only Zotero's replacement span, quotes author names and respects library scope", async t => {
  host(t, { SearchQuery: { getCompletions: () => ({ start: 3, end: 5, lookup: { fieldName: "creator" }, prefix: "Sm" }) } });
  const text = "by:Sm #(target)";
  const service = { authorRows: async () => [{ records: [
    { firstName: "Other", lastName: "Smith", libraryID: 1 }, { firstName: "E", lastName: "Smith", libraryID: 7 }
  ] }] };
  const result = await suggestions(text, 5, service, scope);
  assert.deepEqual(result.choices.map(r => r.text), ['"E Smith"']);
  assert.deepEqual(insertSuggestion(result, result.choices[0].text), { text: 'by:"E Smith" #(target)', caret: 12 });
  assert.deepEqual(insertSuggestion({ text: "by:Sm", start: 3, end: 5 }, "Smith"), { text: "by:Smith ", caret: 9 });
});

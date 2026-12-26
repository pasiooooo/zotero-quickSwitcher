// SPDX-License-Identifier: AGPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PREFIXES, migrateLauncherPrefixes, pairLauncherInput, removeLauncherFilter, replaceLauncherFilter } from "../src/launcher-query.mjs";
import { chooseNativeField, finishField, nativePicker } from "../src/field-picker.mjs";
import { parseSearchInput } from "../src/inline-query.mjs";
import { InputScopes, inputScopeBlocks } from "../src/input-scopes.mjs";

const parser = {
  getField: key => ({
    by: { condition: "creator" }, title: { condition: "title" }, year: { condition: "date" },
    journal: { condition: "publicationTitle" }, publisher: { condition: "publisher" }, in: { condition: "publicationTitle" },
    tag: { condition: "tag" }, type: { condition: "itemType" }, editor: { condition: "editor" },
    "annotation text": { condition: "annotationText", level: "annotation" }
  })[key],
  tokenize: text => Array.from(text.matchAll(/\b(by|title|year):([^\s()"]+)/gu), m => {
    const start = m.index, op = start + m[1].length;
    return [{ type: "field", name: m[1], start, end: op }, { type: "operator", start: op, end: op + 1 },
      { type: "value", start: op + 1, end: start + m[0].length }];
  }).flat()
};
const parse = (text, caret = -1, prefixes = DEFAULT_PREFIXES) => parseSearchInput(text, "items", caret, prefixes, parser);
const leave = (text, caret, space = false, scopes = new InputScopes(text)) =>
  finishField(text, caret, parse(text, caret), scopes, DEFAULT_PREFIXES, space);

test("an explicit named field keeps whitespace in a single unquoted filter", () => {
  for (const [key, type, mode] of [
    ["by", "author", "authors"], ["By", "author", "authors"], ["creator", "author", "authors"], ["作者", "author", "authors"],
    ["folder", "directory", "directories"], ["collection", "directory", "directories"], ["目录", "directory", "directories"],
    ["venue", "venue", "venues"], ["tag", "tag", "tags"], ["type", "type", "types"], ["year", "year", "years"]
  ]) {
    const text = key + ":(Fluid stress) next", close = text.indexOf(")");
    const q = parse(text, close);
    assert.equal(q.mode, mode, key);
    assert.deepEqual(q.filters.map(f => [f.type, f.value, f.quoted]), [[type, "Fluid stress", false]]);
    assert.equal(q.activeFilter.value, "Fluid stress");
    assert.equal(leave(text, close, true), null);
    assert.deepEqual(leave(text, close - 3), { value: text, caret: close + 2 });
    assert.equal(parse(text, close + 1).mode, "items");
    assert.deepEqual(q.queryTree.children.map(row => row.filterIndex ?? row.text), [0, "next"]);
  }
});

test("unquoted grouped authors, exact names, and true standalone years stay distinct", () => {
  const text = 'by:(First La*) by:("First Last") :(2024) year:(2018-2021)';
  const q = parse(text);
  assert.deepEqual(q.filters.map(f => [f.type, f.value, f.quoted]), [
    ["author", "First La*", false], ["author", "First Last", true], ["year", "2024", false], ["year", "2018-2021", false]
  ]);
  assert.deepEqual(q.scopes.map(s => text.slice(s.marker, s.open)), ["by:", "by:", ":", "year:"]);
  for (const text of ["foo :(2024)", ":(2024)", "@(First):(2024)"]) assert.equal(parse(text).filters.at(-1).type, "year");
  for (const text of ['"by:(First Last)"', "unknown:(test)", "https://site/by:(foo)", "by\\:(foo)", '#("by:(first last)")']) {
    assert.ok(!parse(text).filters?.some(f => f.type === "year" || f.type === "author"), text);
  }
});

test("adding a left parenthesis pairs only a valid field, leaves pasted input alone and preserves surrounding text", () => {
  for (const text of ["by:(", "term by:(", "tag:(", "目录:(", "(by:(", ">(by:("]) {
    const caret = text.length;
    assert.deepEqual(pairLauncherInput(text + " suffix", caret, "insertText"), { value: text + ") suffix", caret });
    assert.equal(pairLauncherInput(text, caret, "insertFromPaste"), null);
  }
  for (const text of ['"by:(', "hello:(", "by\\:(", "http://site/by:(", "#(by:("]) {
    assert.equal(pairLauncherInput(text, text.length, "insertText"), null, text);
  }
});

test("typing ( after a pasted guide makes a visible explicit pair, including the standalone year", () => {
  for (const [prefix, type] of [[":", "year"], ["@", "author"], ["#", "tag"], ["/", "directory"]]) {
    const pair = pairLauncherInput(prefix + "(", 2, "insertText");
    assert.deepEqual(pair, { value: prefix + "()", caret: 2, explicitMarker: 0 });
    const state = new InputScopes(pair.value);
    state.add(pair.explicitMarker, DEFAULT_PREFIXES, true);
    assert.equal(state.explicitAt(pair.caret, parse(pair.value, pair.caret)).type, type);
    assert.equal(inputScopeBlocks(pair.value, state.records)[0].explicit, true);
  }
});

test("moving out on either side of a grouped native value closes its picker", () => {
  const text = "journal:(Nature Geoscience)";
  for (const at of [text.indexOf("("), text.length]) {
    assert.equal(nativePicker(text, at, parse(text, at), parser), null);
  }
  for (const at of [text.indexOf("(") + 1, text.length - 1]) {
    assert.equal(nativePicker(text, at, parse(text, at), parser).mode, "venues");
  }
});

test("a typed grouping parenthesis pairs at the caret, including inside another group", () => {
  for (const [value, at, expected] of [["(", 1, "()"], ["(()", 2, "(())"], ["Alpha OR ( Beta", 10, "Alpha OR () Beta"],
    ["by:(Ada OR ()", 12, "by:(Ada OR ())"]]) {
    assert.deepEqual(pairLauncherInput(value, at, "insertText"), { value: expected, caret: at });
  }
  for (const value of ['"title (', String.raw`\(`, String.raw`a \(`]) {
    assert.equal(pairLauncherInput(value, value.length, "insertText"), null);
  }
  for (const event of ["insertCompositionText", "insertFromPaste", "historyUndo", "deleteContentBackward"]) {
    assert.equal(pairLauncherInput("(", 1, event), null);
  }
  const scopes = new InputScopes("by:((Ada))");
  const query = parse(scopes.value);
  for (const caret of [8, 9]) assert.equal(scopes.skipClosing(caret, scopes.blockAt(caret, query)), true);
  assert.equal(scopes.blockAt(8, query).type, "logic");
  assert.equal(scopes.blockAt(9, query).type, "author");
});

test("Backspace or Delete in a new empty pair undoes only that pair", () => {
  for (const key of ["deleteContentBackward", "deleteContentForward"]) {
    for (const [text, at, expected] of [["()", 1, ""], ["(())", 2, "()"], ["by:() next", 4, "by: next"]]) {
      assert.deepEqual(new InputScopes(text).guard(key, at, at, "", parse(text, at)), { value: expected, caret: at - 1 });
    }
    const input = new InputScopes("@()", [{ type: "author", marker: 0, open: 1, close: 2, explicit: true }]);
    assert.deepEqual(input.guard(key, 2, 2, "", parse("@()", 2)), { caret: 2 });
    assert.equal(input.records.length, 1);
    assert.equal(input.explicitAt(2, parse("@()", 2)), undefined);
    assert.equal(new InputScopes('"()"').guard(key, 2, 2, "", parse('"()"', 2)), null);
  }
});

test("the second keystroke in @( adopts the existing pair, keeping ordinary @ Space unchanged", () => {
  const scopes = new InputScopes("@()");
  scopes.add(0);
  scopes.sync("@(Sun)");
  assert.deepEqual(leave(scopes.value, 5, true, scopes), { value: "@(Sun) ", caret: 7 });
  scopes.sync("@(()");
  const promoted = scopes.openExplicit(3);
  assert.deepEqual(promoted, { value: "@()", caret: 2 });
  scopes.sync(promoted.value);
  scopes.sync("@(Sun)");
  assert.equal(leave(scopes.value, 5, true, scopes), null);
  scopes.sync("@(Sun Wei)");
  const restored = new InputScopes(scopes.value, scopes.records);
  assert.equal(leave(restored.value, 9, true, restored), null);
  assert.deepEqual(leave(restored.value, 9, false, restored), { value: "@(Sun Wei) ", caret: 11 });
});

test("Tab repairs unfinished pasted groups and cancels empty groups, including a negative one", () => {
  for (const value of ["by:(First Last", "title:(slow slip"]) {
    assert.equal(parse(value).complete, false);
    assert.deepEqual(leave(value, value.length), { value: value + ") ", caret: value.length + 2 });
  }
  for (const text of ["by:()", "-by:()", "title:()", "-title:()", "by:(  )"]) {
    assert.deepEqual(leave(text, text.indexOf(")")), { value: "", caret: 0 });
  }
  const phrase = 'by:("First Last)';
  assert.equal(new InputScopes(phrase).skipClosing(phrase.length - 1, parse(phrase).scopes[0]), false);
  assert.equal(leave(phrase, phrase.length - 1).value, 'by:("First Last") ');
  assert.equal(inputScopeBlocks(phrase, [], parse(phrase))[0].open, 3);
  assert.equal(leave("by:(Sun  ) more", 9).value, "by:(Sun) more");
});

test("native grouped values preserve specific fields, child levels and the UTF-16 edit range", () => {
  for (const key of ["editor", "publisher", "journal", "in", "title", "annotation text"]) {
    const text = "📚 " + key + ":(slow slip) by:Chen :(2020)", at = text.indexOf(")"), q = parse(text, at);
    const [first, second] = q.inlineRanges;
    assert.equal(first.condition, parser.getField(key).condition);
    assert.equal(first.level, parser.getField(key).level);
    assert.equal(text.slice(first.start, first.end), key + ":(slow slip)");
    assert.equal(text.slice(second.start, second.end), "by:Chen");
    assert.equal(q.queryTree.children[1].inline, key + ':"slow slip"');
    assert.equal(leave(text, at, true), null);
    assert.deepEqual(leave(text, at), { value: text, caret: at + 2 });
    assert.equal(inputScopeBlocks(text, [], q).find(b => b.type === "native").open, text.indexOf("("));
    const picker = nativePicker(text, at, q, parser);
    if (["title", "annotation text"].includes(key)) { assert.equal(picker, null); continue; }
    assert.equal(picker.field, first.condition);
    assert.equal(picker.value, "slow slip");
    const selection = chooseNativeField(text, picker, { title: "Nature Geoscience" }, {}, parser);
    assert.equal(selection.value, text.replace("(slow slip)", '"Nature Geoscience"'));
  }
});

test("choosing a localized publisher retains its group and never falls back to the broad venue search", () => {
  const named = { getField: key => key === "出版社" && { condition: "publisher" }, getFieldNames: () => ["出版社"] };
  const text = "publisher:(Press) next", at = text.indexOf(")");
  const q = parseSearchInput(text, "items", at, DEFAULT_PREFIXES, named);
  const picker = nativePicker(text, at, q, named);
  assert.equal(picker.field, "publisher");
  const chosen = chooseNativeField(text, picker, { title: "Example Press" }, {}, named);
  assert.equal(chosen.value, 'publisher:("Example Press") next');
  const after = parseSearchInput(chosen.value, "items", chosen.caret, DEFAULT_PREFIXES, named);
  assert.equal(after.inlineRanges[0].condition, "publisher");
  assert.equal(after.queryTree.children[0].inline, 'publisher:"Example Press"');
});

test("grouped aliases work with OR and NOT, custom guides, replacement and removal", () => {
  const text = "by:(One Name) or by:(Two Words)";
  assert.equal(parse(text).queryTree.op, "OR");
  assert.equal(parse("by:(One OR Two)").queryTree.op, "OR");
  assert.equal(parse("NOT by:(One Name)").queryTree.op, "NOT");
  const query = "by:(One Name) :(2024) title:(slow slip)";
  const q = parse(query, 8);
  assert.equal(replaceLauncherFilter(query, q.activeFilter, "One Person").value, 'by:("One Person") :(2024) title:(slow slip)');
  const deleted = removeLauncherFilter(query, q.filters[1], DEFAULT_PREFIXES, q);
  assert.equal(deleted.value, "(by:(One Name) AND title:(slow slip)) ");
  const custom = { ...DEFAULT_PREFIXES, author: "~", year: "^" };
  const migrated = migrateLauncherPrefixes("by:(One Name) @(Two Words) :(2024)", DEFAULT_PREFIXES, custom);
  assert.equal(migrated, "by:(One Name) ~(Two Words) ^(2024)");
  assert.deepEqual(parse(migrated, -1, custom).filters.map(f => f.type), ["author", "author", "year"]);
});

test("editing an invisible grouped delimiter leaves a balanced condition or removes it in full", () => {
  const guard = (text, start, end = start, inputType = "deleteContentBackward", data) =>
    new InputScopes(text).guard(inputType, start, end, data, parse(text, end));
  assert.deepEqual(guard("by:()", 4), { value: "by:", caret: 3 });
  assert.deepEqual(guard("by:(Chen) suffix", 9), { caret: 8 });
  assert.deepEqual(guard("by:(Chen) suffix", 3), { value: " suffix", caret: 0 });
  assert.deepEqual(guard("title:(rock) more", 6, 12, "insertFromPaste", "soil"), { value: "title:(soil) more", caret: 11 });
  assert.equal(guard("by:(Lee) :(2020)", 0, 8).value, " :(2020)");
});

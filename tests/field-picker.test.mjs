import test from "node:test";
import assert from "node:assert/strict";
import { chooseNativeField, finishField, nativePicker, pickerChoices } from "../src/field-picker.mjs";
import { authorInLibrary, groupAuthors } from "../src/authors.mjs";
import { DEFAULT_PREFIXES, parseLauncherInput } from "../src/launcher-query.mjs";
import { InputScopes } from "../src/input-scopes.mjs";

const parser = {
  getField: name => ({
    by: { condition: "creator" }, 作者: { condition: "author" }, year: { condition: "date" },
    before: { condition: "date", operator: "isBefore" }, type: { condition: "itemType" },
    in: { condition: "publicationTitle" }, "annotation tag": { level: "annotation", condition: "tag" },
    publisher: { condition: "publisher" }, title: { condition: "title" }
  })[name],
  getValues: () => ({ "journal article": "journalArticle", book: "book" }),
  hasOpenQuote: text => (text.match(/"/gu)?.length || 0) % 2
};
const query = { mode: "items" };
const pick = (text, caret = text.length, q = query) => nativePicker(text, caret, q, parser);
const leave = (text, i, space = false) => finishField(text, i, { ...query, activeFilter: pick(text, i) },
  new InputScopes(text), DEFAULT_PREFIXES, space);

test("native and localized names and panel aliases use the same pickers even for partial values", () => {
  for (const [text, mode] of [["by:", "authors"], ["作者:王", "authors"], ["By:T", "authors"],
    ["year:20", "years"], ["in:", "venues"], ["publisher:", "venues"], ["folder:", "directories"],
    ["标签:岩石", "tags"], ["type:jo", "types"]]) assert.equal(pick(text)?.mode, mode, text);
  for (const text of ['by:"Lin Chen"', "by:Lin ", "by:Lin title:T", "year:2018-2020", "before:20",
    "year:>2000", "https://example.org", '"a by:Lin']) assert.equal(pick(text), null, text);
  assert.equal(pick("annotation tag:A", 16, { ...query, inlineRanges: [{ start: 0, end: 16 }] }), null);
  assert.equal(pick("#(by:Lin)", 8, { ...query, scopes: [{ open: 1, close: 8 }] }), null);
  assert.equal(pick("by:", 3, { ...query, mode: "tabs" }), null);
  assert.equal(pick("by:", 3, { ...query, activeFilter: {} }), null);
  assert.equal(nativePicker("by:", 3, query, null), null);
});

test("the Tab strip finds three distinct best matches even outside the visible page", () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({ title: "fooso" + i }));
  rows.push({ title: "Team So4" }, { title: "Sóto" }, { title: "Soto" }, { title: "So" });
  const snapshot = JSON.stringify(rows);
  const choices = pickerChoices({ type: "author", value: "so" }, rows);
  assert.deepEqual(choices.map(choice => choice.label), ["So", "Sóto", "Team So4"]);
  assert.equal(choices[0].row, rows.at(-1));
  assert.equal(JSON.stringify(rows), snapshot);
  assert.deepEqual(pickerChoices({ type: "year", value: "20" }, ["2025", "2024", "2023", "2022"].map(title => ({ title })))
    .map(c => c.label), ["2025", "2024", "2023"]);
  assert.deepEqual(pickerChoices({ type: "tag", value: "" }, rows), []);
});

test("Tab ranks pinyin prefixes before incidental letter matches and keeps concrete targets", () => {
  const rows = groupAuthors([{ lastName: "Andrew", count: 99 }, { lastName: "段明", count: 1 }]);
  assert.deepEqual(pickerChoices({ type: "author", value: "dr" }, rows).map(c => c.label), ["段明", "Andrew"]);
  const folder = { title: "Seismo", path: "Lab › Seismo" }, branch = { title: "Lab", contextOnly: true };
  const [choice] = pickerChoices({ type: "directory", value: "lab" }, [branch, folder]);
  assert.equal(choice.row, folder);
  assert.equal(choice.description, folder.path);
  const targets = [{ title: "Study", isDocument: true }, { title: "Study", home: true }, { title: "Study 1", attachmentID: 42 }];
  for (const type of ["outline", "tabs"]) {
    assert.deepEqual(pickerChoices({ type, value: "study" }, targets).map(c => c.row), [targets[2]]);
  }
  const kinds = [{ title: "图书章节", key: "bookSection" }, { title: "图书", key: "book" }];
  assert.equal(pickerChoices({ type: "type", value: "book" }, kinds)[0].row, kinds[1]);
});

test("author edits replace just the current quoted value including when the caret is before its opening quote", () => {
  const text = 'rock by:"Lin Chen" year:2023';
  const row = { title: "Hu, Xia", records: [{ libraryID: 8, lastName: "Other" }, { libraryID: 3, firstName: "Xia", lastName: "Hu" }] };
  for (const caret of [8, 9, 12, 14, 17]) {
    const f = pick(text, caret);
    assert.equal(f.quoted, true);
    assert.deepEqual(chooseNativeField(text, f, row, { libraryID: 3 }, parser),
      { value: 'rock by:"Xia Hu" year:2023', caret: 17 });
  }
  assert.equal(chooseNativeField("by:", pick("by:"), { title: 'A "quoted" name' }, {}, parser), null);
  assert.equal(chooseNativeField("folder:", pick("folder:"), { title: "Lab" }, {}, parser), null);
  assert.equal(chooseNativeField("type:j", pick("type:j"), { key: "journalArticle", title: "期刊文章" }, {}, parser).value,
    'type:"journal article" ');
});

test("cross-library author suggestions insert the spelling the picker actually displays", () => {
  const rows = groupAuthors([
    { lastName: "Duan Ming", fieldMode: 1, libraryID: 1, count: 4 },
    { lastName: "段", firstName: "明", libraryID: 2, count: 1 }
  ]);
  assert.equal(rows.length, 1);
  const row = rows[0], text = "by:duan", filter = pick(text);
  assert.equal(row.title, "段明");
  assert.equal(chooseNativeField(text, filter, row, { type: "all" }).value, 'by:"明 段" ');
  const local = authorInLibrary(row, 1);
  assert.equal(local.title, "Duan Ming");
  assert.equal(authorInLibrary(row, 1), local);
  assert.equal(local.records.length, 1);
  assert.equal(local.count, 4);
  assert.equal(chooseNativeField(text, filter, local, { libraryID: 1 }).value, 'by:"Duan Ming" ');
  assert.equal(authorInLibrary(row, 3), null);
  assert.equal(row.records.length, 2);
  const [copies] = groupAuthors([1, 2, 3].map(libraryID => ({ lastName: "Duan", libraryID, count: libraryID })));
  assert.equal(authorInLibrary(copies, 1).count, 1);
  assert.equal(authorInLibrary(copies, 2).count, 2);
  assert.equal(authorInLibrary(copies, 1).count, 1);
  assert.equal(copies.count, 6);
});

test("explicit exit preserves partial input, respects spaces in quotes, and clears empty fields", () => {
  assert.deepEqual(leave("by:Chen", 7, true), { value: "by:Chen ", caret: 8 });
  assert.deepEqual(leave("by:Chen more", 4), { value: "by:Chen more", caret: 8 });
  assert.equal(leave("by:Chen more", 4, true), null);
  assert.equal(leave('by:"Lin', 7, true), null);
  assert.deepEqual(leave('by:"Lin', 7), { value: 'by:"Lin" ', caret: 9 });
  assert.deepEqual(leave("tag:Lab", 7), { value: "#(Lab) ", caret: 7 });
  assert.deepEqual(leave("by: rock", 3), { value: "rock", caret: 0 });
  assert.deepEqual(leave("rock by:", 8), { value: "rock ", caret: 5 });
});

test("manual, pasted and generated Quick Switcher scopes support consistent Tab and Space exits", () => {
  const exit = (text, caret, space) => finishField(text, caret, parseLauncherInput(text, "items", caret),
    new InputScopes(text), DEFAULT_PREFIXES, space);
  for (const marker of ["@", "#", "/", ":"]) {
    assert.deepEqual(exit(marker + "(Lin)", 5, true), { value: marker + "(Lin) ", caret: 7 });
    assert.deepEqual(exit(marker + "(Lin) rock", 3, false), { value: marker + "(Lin) rock", caret: 7 });
    assert.equal(exit(marker + "(Lin)", 3, true), null);
    assert.deepEqual(exit(marker + "()", 2, false), { value: "", caret: 0 });
  }
});

test("Tab seals a typed phrase before leaving an automatic scope or a pasted shorthand", () => {
  const scopes = new InputScopes("@()");
  scopes.add(0);
  scopes.sync('@("Lin)');
  const exit = (text, caret, space, input = new InputScopes(text)) => finishField(text, caret,
    parseLauncherInput(text, "items", caret), input, DEFAULT_PREFIXES, space);
  assert.equal(exit(scopes.value, 6, true, scopes), null);
  const done = exit(scopes.value, 6, false, scopes);
  assert.deepEqual(done, { value: '@("Lin") ', caret: 9 });
  assert.equal(parseLauncherInput(done.value + "fault", "items").filters[0].value, "Lin");
  assert.deepEqual(exit('@"Lin', 5, false), done);
  assert.deepEqual(exit("@Lin", 4, true), { value: "@(Lin) ", caret: 7 });
  assert.deepEqual(exit("@Lin", 2, false), { value: "@(Lin) ", caret: 7 });
  assert.deepEqual(exit("-@()", 3, false), { value: "", caret: 0 });
  assert.equal(leave('by:"Lin\\', 8).value, 'by:"Lin\\\\" ');
});

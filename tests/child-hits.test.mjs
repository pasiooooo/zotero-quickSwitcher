// SPDX-License-Identifier: AGPL-3.0-or-later
import { test } from "node:test";
import assert from "node:assert/strict";
import { childHit, childPlan, expandChildHits, matchingChildren } from "../src/child-hits.mjs";
import { SearchService } from "../src/search.mjs";

const c = (condition, operator, value = "") => ({ condition, operator, value });
const start = c("groupStart", "true"), end = c("groupEnd", "true");
const text = c("annotationText", "contains", "fluid"), comment = c("annotationComment", "contains", "comment");
const count = c("numAnnotations", "isGreaterThan", "0");
const annotation = { id: 23, key: "MYMARK01", parentID: 14, libraryID: 3, annotationColor: "#ffd400",
  annotationText: "First fluid example", annotationComment: "Useful comment", annotationPosition: '{"pageIndex":4}' };

test("only explicit note and annotation conditions expand the child list", () => {
  const explicit = (value, details) => expandChildHits({ inlineRanges: [{ start: 0, end: value.length, ...details }] }, value);
  for (const value of ["color:blue", "has:annotation", "notes:>2", "annotation text:fluid", "批注:断层"])
    assert.ok(explicit(value), value);
  assert.ok(explicit("tag:lab", { level: "annotation" }));
  assert.ok(explicit("t:10", { condition: "numAnnotations" }));
  assert.equal(explicit('title:"annotation"'), false);
  assert.equal(expandChildHits({}, "annotation"), false);
  assert.equal(expandChildHits({}, "", [c("title", "contains", "note")]), false);
  assert.ok(expandChildHits({}, "", [c("resultLevel", "annotation")]));
  assert.ok(expandChildHits({}, "", [c("itemType", "is", "note")]));
  assert.ok(expandChildHits({}, "", [count]));
});

test("the same annotation matching two fields produces one labeled result with two excerpts", () => {
  const hit = childHit(annotation, "annotation", [text, comment]);
  assert.deepEqual(hit.target, { level: "annotation", id: 23, key: annotation.key, libraryID: 3, parentID: 14,
    pageIndex: 4, page: "5", color: "#ffd400" });
  assert.equal(hit.additional.length, 1);
  assert.equal(hit.additional[0].field, "annotationComment");
  assert.deepEqual(hit.ranges, [{ start: 6, end: 11 }]);
  assert.equal(childHit(annotation, "annotation", [text], new Set([1, 2])), undefined);
  assert.equal(childHit({ ...annotation, deleted: true }, "annotation", [text]), undefined);
});

test("color or count alone can match a non-text annotation and a printed page label survives bad position data", () => {
  const marker = { ...annotation, annotationText: "", annotationComment: "", annotationPageLabel: "iv", annotationPosition: "corrupt" };
  assert.equal(childHit(marker, "annotation", [count]), undefined);
  const hit = childHit(marker, "annotation", [count], new Set([23]));
  assert.equal(hit.target.page, "iv");
  assert.equal(hit.target.pageIndex, undefined);
  assert.equal(hit.target.color, annotation.annotationColor);
});

test("notes retain the note ID, strip markup, and ignore nonmatching siblings", () => {
  const note = { ...annotation, getNote: () => "<p>Fluid <b>migration</b></p>" };
  const hit = childHit(note, "note", [c("note", "contains", "migration")]);
  assert.equal(hit.target.level, "note");
  assert.equal(hit.target.id, note.id);
  assert.equal(hit.text, "Fluid migration");
  assert.equal(hit.target.color, undefined);
  assert.equal(childHit(note, "note", [c("note", "contains", "fault")]), undefined);
});

test("child constraints retain nested AND/OR scopes without bringing in unrelated parent or sibling fields", () => {
  const parent = c("resultLevel", "item"), level = c("resultLevel", "annotation");
  const body = [c("tag", "is", "read"), start, c("joinMode", "any"), text, comment, end];
  const conditions = [parent, c("date", "is", "2022"), start, level, ...body, end,
    start, c("resultLevel", "note"), c("note", "contains", "friction"), end, count];
  assert.deepEqual(childPlan(conditions, "annotation"), [body]);
  assert.deepEqual(childPlan(conditions, "note"), [[c("note", "contains", "friction")]]);
  assert.deepEqual(childPlan([count], "annotation"), [[]]);
  assert.deepEqual(childPlan([level, text, comment], "annotation"), [[text, comment]]);
  assert.deepEqual(childPlan([parent], "note"), []);
});

test("all visible parents share one child query per level, refreshed on a library change", async t => {
  const previous = globalThis.Zotero, queries = [];
  globalThis.Zotero = { Search: class {
    constructor() { this.conditions = []; }
    addCondition(...args) { this.conditions.push(args); }
    async search() { queries.push(this); return [23, 42]; }
  } };
  t.after(() => { globalThis.Zotero = previous; });
  const service = Object.create(SearchService.prototype);
  service.childMatches = new WeakMap(); service.filterGeneration = 5;
  const spec = { scope: { type: "library", libraryID: 3 } };
  const fetch = () => service.childrenFor(spec, [text, comment], "annotation");
  const hits = await Promise.all([fetch(), fetch(), fetch()]);
  assert.deepEqual([...hits[0]], [23, 42]);
  assert.equal(queries.length, 1);
  assert.equal(queries[0].libraryID, 3);
  assert.deepEqual(queries[0].conditions.slice(0, 2), [["resultLevel", "annotation", ""], ["joinMode", "any", ""]]);
  assert.equal(queries[0].conditions.filter(([name]) => name === "groupStart").length, 2);
  service.filterGeneration++;
  await fetch();
  assert.equal(queries.length, 2);
  assert.equal((await matchingChildren([[]], "note", 3)).has(99), true);
  assert.equal(await matchingChildren([], "note", 3), null);
  assert.equal(queries.length, 2);
});

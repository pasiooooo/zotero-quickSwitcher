import test from "node:test";
import assert from "node:assert/strict";
import { searchWithCreators, liveCreatorTable } from "../src/author-lookup.mjs";
import { SearchService } from "../src/search.mjs";

const expression = "TRIM(COALESCE(firstNameNormalized, firstName) || ' ' || COALESCE(lastNameNormalized, lastName))";
const match = (name, libraryID = 2) => ({ libraryID, name });
const values = Array.from({ length: 64 }, (_, i) => match("Author " + i));
const spec = (...filters) => ({ resolvedFilters: filters });
const wide = { type: "author", matches: values };
function fixture(t) {
  const previous = globalThis.Zotero;
  const log = [];
  let serial = 0;
  globalThis.Zotero = {
    SearchConditions: { get: key => key === "creator" && { normalizedField: expression } },
    Utilities: { Internal: { normalizeForSearch: name => name.toLowerCase() } },
    DB: { async queryAsync(...args) { log.push(args); } }, randomString: () => "id" + ++serial
  };
  t.after(() => { globalThis.Zotero = previous; });
  return log;
}
test("batch author lookup binds Unicode and punctuation, respects library scope, and never mutates the saved spec", async t => {
  const log = fixture(t);
  const needle = "O'Neal, \"Léa\" 林";
  const f = { ...wide, matches: [...values, match(needle), match(needle), match("Other", 3)] };
  const source = spec(f);
  const result = await searchWithCreators(source, 2, async exec => {
    assert.notEqual(exec, source);
    assert.equal(exec.resolvedFilters[0][liveCreatorTable], "qsCreator_id1");
    assert.equal(log.length, 1);
    assert.ok(!log[0][0].includes("Neal"));
    const names = JSON.parse(log[0][1][0]);
    assert.equal(names.length, 65);
    assert.equal(names.at(-1), needle.toLowerCase());
    return [8, 5];
  });
  assert.deepEqual(result, [8, 5]);
  assert.equal(f[liveCreatorTable], undefined);
  assert.equal(log.at(-1)[0], "DROP TABLE IF EXISTS temp.qsCreator_id1");
});
test("typing a suffix reuses bound names while each query sees current DB rows", async t => {
  const log = fixture(t);
  let count = 0;
  Zotero.Utilities.Internal.normalizeForSearch = name => { count++; return name; };
  const matches = [...values, match("Outside", 3)];
  const prepare = (rows, lib) => searchWithCreators(spec({ type: "author", matches: rows }), lib, async () => []);
  await prepare(matches, 2); await prepare(matches, 2);
  assert.equal(count, 64);
  assert.equal(log.length, 4);
  assert.notEqual(log[0][0], log[2][0]);
  await prepare(matches, null);
  assert.equal(count, 129);
  await prepare([...matches], 2);
  assert.equal(count, 193);
});
test("small, duplicate, negative, incompatible and out-of-library sets use the original native path", async t => {
  const log = fixture(t);
  const run = async (filter, library = 2) => {
    const source = spec(filter);
    await searchWithCreators(source, library, async s => assert.equal(source, s));
  };
  await run({ ...wide, matches: values.slice(0, 63) });
  await run({ ...wide, matches: new Array(200).fill(values[0]) });
  await run({ ...wide, negated: true });
  await run(wide, 3);
  Zotero.randomString = () => "bad identifier";
  await run(wide);
  Zotero.randomString = () => "good";
  Zotero.SearchConditions.get = () => ({ normalizedField: "newSchema" });
  await run(wide);
  assert.deepEqual(log, []);
});
test("failed or interrupted searches release every temporary table, including partially prepared groups", async t => {
  const log = fixture(t);
  const source = spec(wide, wide);
  await assert.rejects(searchWithCreators(source, null, async () => { throw new Error("cancelled"); }), /cancelled/u);
  assert.equal(log.filter(([sql]) => sql.startsWith("DROP")).length, 2);
  const execute = Zotero.DB.queryAsync;
  Zotero.DB.queryAsync = async (...args) => {
    if (args[0].startsWith("CREATE TEMP TABLE qsCreator_id4 ")) throw new Error("unavailable");
    await execute(...args);
  };
  await searchWithCreators(source, null, async s => assert.equal(s, source));
  assert.equal(log.at(-1)[0], "DROP TABLE IF EXISTS temp.qsCreator_id3");
});
test("free-text edits reuse only stable filter resolutions and library notifications invalidate them", async t => {
  fixture(t);
  let notifier, authors = 0, tabs = 0;
  Zotero.Notifier = { registerObserver(listener) { notifier = listener; }, unregisterObserver() {} };
  const service = new SearchService({}, { tabs: async () => { tabs++; return []; } });
  service.allAuthorRows = async () => { authors++; return []; };
  const search = (text, type = "author", value = "Lin") => service.prepare({
    text, scope: { type: "library", libraryID: 2 }, filters: [{ type, value }]
  });
  const a = await search("A"), b = await search("AB");
  assert.equal(authors, 1);
  assert.equal(a.resolvedFilters, b.resolvedFilters);
  assert.equal(b.text, "AB");
  notifier.notify("modify", "item", [1]);
  assert.notEqual(a.resolvedFilters, (await search("ABC")).resolvedFilters);
  await search("ABC", "author", "Soto");
  assert.equal(authors, 3);
  await search("A", "tabs"); await search("AB", "tabs");
  assert.equal(tabs, 2);
  await service.destroy();
});

test("very wide author sets are reused while visible without pinning the resolved rows", async t => {
  fixture(t);
  Zotero.Notifier = { registerObserver() {}, unregisterObserver() {} };
  const service = new SearchService({});
  const records = Array.from({ length: 4300 }, (_, i) => ({ lastName: "Author " + i, libraryID: 2 }));
  service.allAuthorRows = async () => [{ aliases: ["author"], records }];
  const filters = [{ type: "author", value: "auth*" }];
  const original = await service.prepare({ filters, text: "a" });
  assert.equal(original.resolvedFilters[0].matches.length, 4300);
  assert.equal(service.lastResolution.filters, undefined);
  assert.equal((await service.prepare({ filters, text: "abc" })).resolvedFilters, original.resolvedFilters);
  await service.destroy();
});

test("an in-flight author list never restarts or repopulates the cache after shutdown", async t => {
  fixture(t);
  Zotero.Notifier = { registerObserver() {}, unregisterObserver() {} };
  let resume, calls = 0;
  Zotero.DB.queryAsync = () => ++calls === 1 ? new Promise(resolve => { resume = resolve; }) : [];
  const service = new SearchService({});
  service.libraries = () => [{ libraryID: 2 }];
  const first = service.allAuthorRows(), second = service.allAuthorRows();
  await service.destroy();
  resume([{ firstName: "Mei", lastName: "Lin", libraryID: 2, count: 1 }]);
  assert.deepEqual(await Promise.all([first, second]), [[], []]);
  assert.equal(calls, 1);
  assert.equal(service.authorCache, null);
  assert.equal(service.authorPending, null);
});

test("a superseded cold search gives the event loop a turn and stops before ranking the rest", async t => {
  fixture(t);
  const rows = Array.from({ length: 512 }, (_, i) => ({ id: i + 1, libraryID: 2 }));
  Zotero.Notifier = { registerObserver() {}, unregisterObserver() {} };
  Zotero.Items = { getAsync: async () => rows, loadDataTypes: async () => {} };
  const service = new SearchService({});
  service.buildSearch = () => ({ search: async () => rows.map(item => item.id) });
  service.libraries = () => [{ libraryID: 2 }];
  let loaded = 0, current = true, now = 0;
  t.mock.method(Date, "now", () => now);
  service.getMetadata = async () => {
    if (!loaded++) setTimeout(() => { current = false; }, 0);
    now++;
    return {};
  };
  const result = await service.search({ text: "", scope: { type: "library", libraryID: 2 } }, { current: () => current });
  assert.equal(result, undefined);
  assert.ok(loaded > 0 && loaded < rows.length);
  await service.destroy();
});

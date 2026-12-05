import test from "node:test";
import assert from "node:assert/strict";
import { LayoutStore, parseLayout } from "../src/layout.mjs";
import { resolveSearchParents } from "../src/core.mjs";
import { A, B, memoryStore, placement } from "./fixtures/layout.mjs";

test("atomic layout writes, durable pending state, Lamport merge and newer resets", async () => {
  const a = await memoryStore(A), b = await memoryStore(B);
  await a.store.place("u", "AAAA2222", placement("BBBB2222"));
  await b.store.merge(a.store.records);
  await b.store.place("u", "AAAA2222", placement("CCCC2222"));
  await a.store.merge(b.store.records);
  assert.deepEqual(a.store.records, b.store.records);
  const reopened = await new LayoutStore({ prefs: a.prefs, io: a.io }).init();
  assert.equal(reopened.dirty, true); assert.equal(reopened.clock, 2);
  await a.store.place("u", "AAAA2222", null);
  await b.store.merge(a.store.records);
  assert.equal(b.store.get("u", "AAAA2222"), null);
  const before = structuredClone(a.store.records); a.fail(true);
  await assert.rejects(a.store.place("u", "AAAA2222", placement("DDDD2222")));
  assert.deepEqual(a.store.records, before);
});
test("unknown schema, oversized and invalid records are rejected before merging", () => {
  assert.throws(() => parseLayout(JSON.stringify({ schemaVersion: 2, deviceID: A, clock: 0, records: {} })));
  assert.throws(() => parseLayout(" ".repeat(2 * 1024 * 1024 + 1)));
  assert.throws(() => parseLayout(JSON.stringify({ schemaVersion: 1, deviceID: A, clock: 0, records: { __protoBad: {} } })));
});

test("native atomic layout saves retry file conflicts once per logical edit and preserve state on failure", async t => {
  const before = { Zotero: globalThis.Zotero, PathUtils: globalThis.PathUtils, IOUtils: globalThis.IOUtils };
  t.after(() => Object.assign(globalThis, before));
  const f = await memoryStore(A), writes = [], waits = [], blocked = new Error("NS_ERROR_FILE_ACCESS_DENIED");
  let mode = "transient", changed = 0;
  globalThis.Zotero = { Profile: { dir: "isolated" }, Promise: { async delay(ms) { waits.push(ms); } } };
  globalThis.PathUtils = { join: (...parts) => parts.join("/") };
  globalThis.IOUtils = { exists: async () => false, async writeUTF8(file, text, options) {
    writes.push({ file, text, options });
    if (mode === "permanent" || (mode === "transient" && writes.length < 3)) throw blocked;
    if (mode === "disk") throw new Error("disk full");
  } };
  const store = await new LayoutStore({ prefs: f.prefs, onChange() { changed++; } }).init();
  await store.place("u", "AAAA2222", placement("BBBB2222"));
  assert.equal(writes.length, 3); assert.deepEqual(waits, [30, 60]); assert.equal(store.clock, 1); assert.equal(changed, 1);
  assert.ok(writes.every(write => write.text === writes[0].text && write.options.tmpPath === write.file + ".tmp"));
  const saved = store.snapshot(); mode = "permanent"; writes.length = 0;
  await assert.rejects(store.place("u", "AAAA2222", placement("CCCC2222")), error => error === blocked);
  assert.equal(writes.length, 8); assert.deepEqual(store.snapshot(), saved); assert.equal(changed, 1);
  mode = "disk"; writes.length = 0;
  await assert.rejects(store.place("u", "AAAA2222", null), /disk full/u);
  assert.equal(writes.length, 1); assert.deepEqual(store.snapshot(), saved);
});

const searchPlacement = parentSearchKey => ({ ...placement(null), parentSearchKey });

test("a nested search persists, merges beside legacy placements, and resets without a schema bump", async () => {
  const a = await memoryStore(A), b = await memoryStore(B);
  await a.store.place("u", "AAAA2222", searchPlacement("BBBB2222"));
  await a.store.place("u", "BBBB2222", placement("CCCC2222"));
  const parsed = parseLayout(await a.io.read());
  assert.equal(parsed.schemaVersion, 1);
  await b.store.merge(parsed.records);
  const reopened = await new LayoutStore({ prefs: b.prefs, io: b.io }).init();
  assert.deepEqual(reopened.get("u", "AAAA2222"), searchPlacement("BBBB2222"));
  assert.deepEqual(reopened.get("u", "BBBB2222"), placement("CCCC2222"));
  await reopened.place("u", "AAAA2222", null);
  await a.store.merge(reopened.records);
  assert.equal(a.store.get("u", "AAAA2222"), null);
});

test("local writes reject search cycles atomically; independently merged cycles still load", async () => {
  const a = await memoryStore(A), b = await memoryStore(B);
  await assert.rejects(a.store.place("u", "AAAA2222", searchPlacement("AAAA2222")));
  await assert.rejects(a.store.placeMany("u", [["AAAA2222", searchPlacement("BBBB2222")], ["BBBB2222", searchPlacement("AAAA2222")]]));
  assert.equal(await a.io.read(), null);
  const results = await Promise.allSettled([
    a.store.place("u", "AAAA2222", searchPlacement("BBBB2222")),
    a.store.place("u", "BBBB2222", searchPlacement("AAAA2222")),
  ]);
  assert.deepEqual(results.map(result => result.status), ["fulfilled", "rejected"]);
  assert.equal(a.store.clock, 1);
  await b.store.place("u", "BBBB2222", searchPlacement("AAAA2222"));
  await a.store.merge(b.store.records);
  const reopened = await new LayoutStore({ prefs: a.prefs, io: a.io }).init();
  assert.equal(reopened.error, undefined);
  assert.equal(reopened.get("u", "AAAA2222").parentSearchKey, "BBBB2222");
  assert.deepEqual(resolveSearchParents(["AAAA2222", "BBBB2222"], key => reopened.get("u", key)?.parentSearchKey),
    new Map([["AAAA2222", null], ["BBBB2222", "AAAA2222"]]));
  // Moving a search in another library with the same key does not inherit that cycle.
  await reopened.place("g1", "BBBB2222", searchPlacement("AAAA2222"));
  assert.equal(reopened.get("g1", "BBBB2222").parentSearchKey, "AAAA2222");
});

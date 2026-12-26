// SPDX-License-Identifier: AGPL-3.0-or-later
import { test } from "node:test";
import assert from "node:assert/strict";
import { Workspaces, parseWorkspaces, sessionForWorkspace, captureWorkspace, workspaceQuery } from "../src/workspaces.mjs";
import { libraryInfo, orderTabs, tabKind, windowContexts } from "../src/window-tabs.mjs";
import { initialPDFPage } from "../src/pdf-preview.mjs";

const query = () => ({ text: "", rawText: "by:Smith #(folder)", fields: ["title"], scope: { type: "library", libraryID: 1 },
  filters: [{ type: "tag", value: "folder" }], queryTree: { op: "AND", children: [{ inline: "by:Smith" }, { filterIndex: 0 }] },
  resolvedFilters: [{ matches: [{ itemID: 99 }] }], filterGeneration: 99, itemIDs: [99] });

function fixture(t) {
  const previous = globalThis.Zotero, previousServices = globalThis.Services;
  const library = { name: "My Library" };
  const reader = { _type: "pdf", itemID: 10, getPrimaryViewState: () => ({ pageIndex: 1, scale: 1.2 }),
    _internalReader: { _state: { primaryViewStats: { pageIndex: 8 } } } };
  const items = new Map([[10, { id: 10, attachmentReaderType: "pdf" }], [11, { id: 11, isNote: () => true }]]);
  globalThis.Zotero = {
    Libraries: { userLibraryID: 1, get: id => id === 1 && library },
    Collections: { get: id => id === 2 ? { deleted: true } : id === 1 && {} },
    Searches: { get: id => id === 3 && {} },
    Prefs: { getForWindow: () => "fields" },
    Items: {
      getLibraryAndKeyFromID: id => ({ libraryID: 1, key: id === 10 ? "PDFKEY10" : "NOTE0011" }),
      getIDFromLibraryAndKey: (id, key) => id === 1 && ({ PDFKEY10: 10, NOTE0011: 11 })[key],
      getAsync: async id => items.get(id)
    },
    Reader: { getByTabID: id => id === "pdf" && reader }
  };
  globalThis.Services = { prompt: {} };
  t.after(() => { globalThis.Zotero = previous; globalThis.Services = previousServices; });
  const state = { collections: ["C1"], focusedCollection: "C1", tags: { selected: ["x"], filter: "a" }, quickSearch: "by:Smith #(folder)" };
  const tabs = [{ type: "library", title: "One", id: "zotero-pane", data: { state: { quickSearch: "stale" } } },
    { type: "reader", title: "Paper", id: "pdf", pinned: true, data: { itemID: 10, primaryViewState: { pageIndex: 3 } } },
    { type: "note-unloaded", title: "Note", id: "note", data: { itemID: 11 } },
    { type: "library-unloaded", title: "Saved", id: "search", data: { state: { collections: ["S3"], quickSearch: "year:2019" } } }];
  const view = { captureLibraryTabState: () => state, getCollectionTreeRows: () => [{ id: "C1", getName: () => "One", ref: { libraryID: 1 } }],
    getElement: () => ({ value: "" }) };
  const owner = {
    Zotero_Tabs: { _tabs: tabs, selectedID: "pdf", addLibraryTab() {} },
    ZoteroPane: { getLibraryView: id => id === "zotero-pane" && view },
    document: { documentElement: { getAttribute: () => "normal" } }, screenX: 2, screenY: 4, outerWidth: 800, outerHeight: 600
  };
  const native = { active: true, currentSpec: query() };
  const app = { mainWindows: () => [owner], windows: new Map([[owner, { views: new Map([[view, { native }]]) }]]) };
  const store = { raw: null, async read() { return this.raw; }, async write(text) { this.raw = text; } };
  return { app, owner, state, native, tabs, store, items, reader };
}

test("workspace capture saves keys, both visible and unloaded views, and the live PDF page", async t => {
  const { app, owner, state, native } = fixture(t);
  const windows = captureWorkspace(app, owner);
  const [active, pdf, note, search] = windows[0].tabs;
  assert.deepEqual(active.query, workspaceQuery(native.currentSpec));
  assert.equal(active.query.resolvedFilters, undefined);
  assert.equal(active.query.itemIDs, undefined);
  assert.equal(pdf.key, "PDFKEY10");
  assert.deepEqual(pdf.primaryViewState, { pageIndex: 8, scale: 1.2 });
  assert.equal(note.type, "note");
  assert.equal(search.state.quickSearch, "year:2019");
  state.tags.selected.push("late");
  native.currentSpec.filters[0].value = "changed";
  const restored = await sessionForWorkspace({ windows });
  assert.equal(restored.skipped, 0);
  const output = restored.windows[0].state.tabs;
  assert.equal(output[0].data.state.quickSearch, "");
  assert.equal(output[0].data.state.qsQuery.filters[0].value, "folder");
  assert.deepEqual(output[0].data.state.tags.selected, ["x"]);
  assert.equal(output[1].data.itemID, 10);
  assert.equal(output[1].selected, true);
  assert.equal(output[2].data.itemID, 11);
  assert.equal(output[3].data.state.quickSearch, "year:2019");
  assert.equal(active.state.quickSearch, "by:Smith #(folder)");
});

test("skip trashed objects and never widen an unavailable filtered collection to the whole library", async t => {
  const { app, owner, items } = fixture(t);
  const windows = captureWorkspace(app, owner);
  windows[0].tabs[0].state.collections = ["C1", "C2"];
  items.get(10).parentID = 99;
  items.set(99, { deleted: true });
  items.delete(11);
  const restored = await sessionForWorkspace({ windows });
  assert.equal(restored.skipped, 3);
  const remaining = restored.windows[0].state.tabs;
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].selected, true);
  assert.equal(remaining[0].title, "Saved");
  windows[0].tabs[3].state.collections = ["S98"];
  assert.deepEqual((await sessionForWorkspace({ windows })).windows, []);
});

test("workspace file rejects duplicate names, unsafe advanced conditions, broken keys and incomplete state", t => {
  const { app, owner } = fixture(t);
  const data = { schemaVersion: 1, entries: [{ name: "Review", windows: captureWorkspace(app, owner) }] };
  const parse = () => parseWorkspaces(JSON.stringify(data));
  assert.equal(parse().length, 1);
  data.entries.push(data.entries[0]); assert.throws(parse); data.entries.pop();
  const [library, pdf] = data.entries[0].windows[0].tabs;
  const bad = { condition: "tempTable", operator: "is", value: "stale" };
  library.state.advancedSearch = { search: { conditions: [bad] } };
  assert.throws(parse); delete library.state.advancedSearch;
  library.query.nativeConditions = [bad]; assert.throws(parse); delete library.query.nativeConditions;
  pdf.selected = false; assert.throws(parse); pdf.selected = true;
  pdf.key = ""; assert.throws(parse);
  assert.throws(() => parseWorkspaces("truncated"));
});

test("serialized workspace writes never lose simultaneous saves and a failed write preserves the previous data", async t => {
  const { app, owner, store } = fixture(t);
  const spaces = new Workspaces(app, store);
  await spaces.init();
  await Promise.all([spaces.save("First", owner), spaces.save("Second", owner)]);
  const data = store.raw;
  assert.deepEqual(spaces.entries.map(e => e.name), ["First", "Second"]);
  await assert.rejects(spaces.save("First", owner));
  await assert.rejects(spaces.rename("Second", "First"));
  await assert.rejects(spaces.rename("gone", "Test"));
  const write = store.write;
  store.write = async () => { throw new Error("disk full"); };
  await assert.rejects(spaces.remove("First"), /disk full/u);
  assert.equal(store.raw, data); assert.equal(spaces.entries.length, 2);
  store.write = write;
  await spaces.rename("First", "New title");
  await spaces.remove("Second");
  assert.equal(parseWorkspaces(store.raw)[0].name, "New title");
  assert.deepEqual(spaces.commands(owner).map(c => c[0]), ["workspace-save", "workspace-manage", "workspace:New title"]);
  assert.deepEqual(spaces.commands({ Zotero_Tabs: {} }), []);
});

test("saving a preview keeps the page that was shown before the name editor opened", async t => {
  const { app, owner, store, reader } = fixture(t);
  const spaces = new Workspaces(app, store);
  const preview = captureWorkspace(app, owner);
  reader._internalReader._state.primaryViewStats.pageIndex = 3;
  await spaces.saveSnapshot("Preview", preview);
  await spaces.save("Live", owner);
  assert.deepEqual(spaces.entries.map(entry => entry.windows[0].tabs[1].primaryViewState.pageIndex), [8, 3]);
});

test("a stale workspace editor cannot rename, delete or overwrite another window's update", async t => {
  const { app, owner, store } = fixture(t);
  const spaces = new Workspaces(app, store);
  let changes = 0;
  const listen = () => { changes++; };
  spaces.listeners.add(listen);
  await spaces.save("Draft", owner);
  const old = spaces.entries[0];
  await spaces.save("Draft", owner, true, old);
  const current = spaces.entries[0], persisted = store.raw;
  assert.ok(current.savedAt > old.savedAt);
  await assert.rejects(spaces.rename("Draft", "Old", old));
  await assert.rejects(spaces.remove("Draft", old));
  await assert.rejects(spaces.save("Draft", owner, true, old));
  assert.equal(store.raw, persisted);
  assert.equal(changes, 2);
  spaces.listeners.delete(listen);
  await spaces.rename("Draft", "Renamed", current);
  assert.equal(changes, 2);
  assert.equal(spaces.entries[0].name, "Renamed");
});

test("only the permanent pinned library becomes a heading, duplicate names are disambiguated", t => {
  const { owner, tabs } = fixture(t);
  tabs[0].pinned = tabs[3].pinned = true;
  const second = { ...owner }, third = { Zotero_Tabs: { _tabs: [tabs[3]] }, ZoteroPane: owner.ZoteroPane };
  const grouped = windowContexts([owner, second, third]);
  assert.equal(grouped.get(owner).home, tabs[0]);
  assert.equal(grouped.get(owner).label, "One");
  assert.equal(grouped.get(second).label, "One · 2");
  assert.equal(grouped.get(third).home, undefined);
  const rows = [{ windowNumber: 2, tabIndex: 0 }, { windowNumber: 1, tabIndex: 0 }, { windowNumber: 1, tabIndex: 2, home: true }];
  assert.deepEqual(orderTabs(rows, true).map(row => row.tabIndex), [2, 0, 0]);
});

test("an unreadable profile file is left intact until the user repairs it", async t => {
  const { app, owner, store } = fixture(t);
  store.raw = "{";
  const spaces = new Workspaces(app, store);
  await spaces.init();
  await assert.rejects(spaces.save("Review", owner));
  assert.equal(store.raw, "{");
  store.raw = null;
  await spaces.init();
  await spaces.save("Review", owner);
  assert.equal(parseWorkspaces(store.raw).length, 1);
});

test("the tab switcher distinguishes current and background query labels, grouping and per-reader state", async t => {
  const { owner, tabs, reader } = fixture(t);
  assert.equal(tabKind(owner, { type: "note-loading" }), "note");
  assert.equal(tabKind(owner, tabs[3]), "library");
  assert.equal(libraryInfo(owner, tabs[3]).kind, "search");
  assert.equal(libraryInfo(owner, tabs[0]).detail, "My Library");
  const rows = [{ current: false, recent: 7, windowNumber: 2, tabIndex: 0 },
    { current: true, recent: 9, windowNumber: 1, tabIndex: 0 },
    { current: false, recent: 4, windowNumber: 1, tabIndex: 1 }];
  assert.deepEqual(orderTabs(rows, false).map(r => r.recent), [7, 4, 9]);
  assert.deepEqual(orderTabs(rows, true).map(r => r.recent), [9, 4, 7]);
  const row = { win: owner, kind: "tab", tabID: "pdf", attachmentID: 10 };
  assert.equal(await initialPDFPage(row, 10), 8);
  reader._internalReader = null;
  assert.equal(await initialPDFPage(row, 10), 3);
});

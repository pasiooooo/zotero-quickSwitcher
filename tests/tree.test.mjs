import test from "node:test";
import assert from "node:assert/strict";
import { SearchTreeAdapter, layoutSlot, subtreeEnd } from "../src/tree.mjs";
import { A, B, memoryStore, placement } from "./fixtures/layout.mjs";

test("search gap anchors keep ordinary folder order and missing anchors fall back to root end", () => {
  const keys = ["AAAA2222", "BBBB2222"];
  assert.equal(layoutSlot({ anchorCollectionKey: keys[0], anchorSide: "after" }, keys), 1);
  assert.equal(layoutSlot({ anchorCollectionKey: keys[1], anchorSide: "before" }, keys), 1);
  assert.equal(layoutSlot({ anchorCollectionKey: "CCCC2222", anchorSide: "before" }, keys), 2);
  const rows = [{ level: 0 }, { level: 1 }, { level: 2 }, { level: 3 }, { level: 1 }];
  assert.equal(subtreeEnd(rows, 1), 4); assert.equal(subtreeEnd(rows, 0), 5);
});

test("v0.2.7: every internal sibling gap has two equivalent anchors, and missing anchors append", () => {
  const all = Array.from({ length: 7 }, (_, index) => `GAP0000${index}`);
  for (let count = 0; count <= all.length; count++) for (const keys of [all.slice(0, count), all.slice(0, count).reverse()]) {
    assert.equal(layoutSlot(null, keys), keys.length);
    for (const side of ["before", "after"]) assert.equal(layoutSlot({ anchorCollectionKey: "MISSING1", anchorSide: side }, keys), keys.length);
    for (let gap = 0; gap <= keys.length; gap++) {
      if (gap) assert.equal(layoutSlot({ anchorCollectionKey: keys[gap - 1], anchorSide: "after" }, keys), gap);
      if (gap < keys.length) assert.equal(layoutSlot({ anchorCollectionKey: keys[gap], anchorSide: "before" }, keys), gap);
    }
  }
});

test("tree refresh restores selection events after native reload, including RSS selections", async () => {
  const selection = { selectEventsSuppressed: false }, calls = [];
  const view = {
    selection, getSelectedRows: () => [{ id: "L2" }],
    reload: async () => { selection.selectEventsSuppressed = true; },
    selectByID: async id => { calls.push(id); },
    _onSelectionChange: async () => { assert.equal(selection.selectEventsSuppressed, false); calls.push("selected"); },
  };
  const adapter = new SearchTreeAdapter({ ZoteroPane: { collectionsView: view } }, {}); adapter.prepare = async () => {};
  await adapter.refresh();
  assert.deepEqual(calls, ["L2", "selected"]);
  assert.equal(selection.selectEventsSuppressed, false);
  adapter.native = { collectionChanging: 1 };
  calls.length = 0;
  await adapter.refresh();
  assert.deepEqual(calls, ["L2"]);
  assert.equal(selection.selectEventsSuppressed, false);
  view.reload = async () => { selection.selectEventsSuppressed = true; throw new Error("reload failed"); };
  await assert.rejects(adapter.refresh(), /reload failed/);
  assert.equal(selection.selectEventsSuppressed, false);
});

const nested = parent => ({ ...placement(null), parentSearchKey: parent.key });
const asDestination = ref => ({ kind: ref._ObjectType.toLowerCase(), libraryID: ref.libraryID, key: ref.key });

async function treeFixture(t) {
  const user = { libraryID: 1, libraryType: "user", name: "My Library" }, group = { libraryID: 2, libraryType: "group", groupID: 3, name: "Group" };
  const alpha = { id: 10, libraryID: 1, _ObjectType: "Collection", key: "BOXA2222", name: "Alpha" }, beta = { ...alpha, id: 20, key: "BOXB2222", name: "Beta" };
  const branch = { ...alpha, id: 15, key: "BRAN2222", name: "Branch", parentID: alpha.id };
  const queries = [], collections = [alpha, beta, branch], libraries = [user, group];
  const search = (id, key, name, libraryID = 1) => {
    const query = { id, key, name, libraryID, _ObjectType: "Search", conditions: ["unchanged"] }; queries.push(query); return query;
  };
  class Row {
    constructor(_, type, ref, level = 0) { Object.assign(this, { type, ref, level, isOpen: false }); }
    get id() { return ({ search: "S", collection: "C", recentlyRead: "Y", trash: "T" }[this.type] || "L") + (this.ref.id ?? this.ref.libraryID); }
    isLibrary() { return ["library", "group"].includes(this.type); }
    isCollection() { return this.type === "collection"; }
    isSearch() { return this.type === "search"; }
    isRecentlyRead() { return this.type === "recentlyRead"; }
    isContainer() { return this.isLibrary() || this.isCollection(); }
  }
  const rootCollections = id => collections.filter(collection => collection.libraryID === id && !collection.parentID);
  const childCollections = id => collections.filter(collection => collection.parentID === id);
  const getSearches = id => queries.filter(query => query.libraryID === id && !query.deleted);
  const previous = globalThis.Zotero;
  t.after(() => { globalThis.Zotero = previous; });
  globalThis.Zotero = {
    Libraries: { get: id => libraries.find(lib => lib.libraryID === id), getAll: () => libraries },
    Groups: { getByLibraryID: id => libraries.find(lib => lib.libraryID === id) },
    Collections: { getByLibrary: rootCollections, getByParent: childCollections, get: id => collections.find(row => row.id === id),
      getByLibraryAndKey: (id, key) => collections.find(row => row.libraryID === id && row.key === key) },
    Searches: { getAll: async id => getSearches(id), getAsync: async id => queries.find(row => row.id === id) },
    CollectionTreeRow: Row, DragDrop: {},
  };
  const markers = new Map(), native = [];
  const element = { getBoundingClientRect: () => ({ top: 100, height: 30 }), setAttribute: (key, value) => markers.set(key, value), removeAttribute: key => markers.delete(key) };
  const selection = { focused: 0, selectEventsSuppressed: false, adjustForRowInsertion(index, count) { if (this.focused > index) this.focused += count; } };
  // Match the native contract: force-opening does not set isOpen until toggleOpenState;
  // reload resets the filter cache but leaves selection restoration to its caller.
  const view = {
    _rows: [new Row(null, "library", user)], _containerState: {}, _filter: "", selection,
    tree: { invalidate() {}, getRowElement: () => element },
    getRow: index => view._rows[index],
    getRowIndexByID: id => { const index = view._rows.findIndex(row => row.id === id); return index === -1 ? false : index; },
    getSelectedRows: () => view._rows[selection.focused] ? [view._rows[selection.focused]] : [],
    isContainerEmpty(index) { const row = this.getRow(index); return !row.isLibrary() && (!row.isCollection() || !childCollections(row.ref.id).length); },
    isContainerOpen: index => view._rows[index].isOpen,
    _matchesFilter(object, reset) {
      if (!this._filter) return { matchesFilter: true, hasChildMatchingFilter: true };
      if (this._filterResultsCache.has(object) && !reset) return this._filterResultsCache.get(object);
      const children = object._ObjectType === "Collection" ? childCollections(object.id)
        : object._ObjectType === "Search" ? [] : [...rootCollections(object.libraryID), ...getSearches(object.libraryID)];
      const result = { matchesFilter: object.name.includes(this._filter), hasChildMatchingFilter: children.some(child => this._includedInTree(child)) };
      this._filterResultsCache.set(object, result); return result;
    },
    _includedInTree(object) { const result = this._matchesFilter(object); return result.matchesFilter || result.hasChildMatchingFilter; },
    async _expandRow(rows, index, force) {
      const row = rows[index], state = this._containerState[row.id], root = row.isLibrary();
      assert.equal(row.isSearch(), false, "native expansion cannot expand a search row");
      if (!force && (state === false || !root && state !== true)) return 0;
      const folders = root ? rootCollections(row.ref.libraryID) : childCollections(row.ref.id);
      if (!force) row.isOpen = root || folders.length > 0;
      let next = index + 1;
      const add = (type, ref) => rows.splice(next++, 0, new Row(this, type, ref, row.level + 1));
      if (root && !this._filter) add("recentlyRead", row.ref);
      for (const folder of folders.filter(folder => !folder.deleted && this._includedInTree(folder))) {
        add("collection", folder); next += await this._expandRow(rows, next - 1);
      }
      if (root) for (const query of getSearches(row.ref.libraryID).filter(query => this._includedInTree(query))) add("search", query);
      if (root && !this._filter) add("trash", row.ref);
      return next - index - 1;
    },
    async _closeContainer(index) {
      const row = this.getRow(index), end = subtreeEnd(this._rows, index);
      if (selection.focused > index && selection.focused < end) selection.focused = index;
      else if (selection.focused >= end) selection.focused -= end - index - 1;
      this._rows.splice(index + 1, end - index - 1); row.isOpen = false; this._saveOpenStates();
    },
    async toggleOpenState(index) {
      if (this.isContainerEmpty(index)) return;
      if (this.isContainerOpen(index)) return this._closeContainer(index);
      assert.equal(this.getRow(index).isSearch(), false);
      selection.selectEventsSuppressed = true;
      selection.adjustForRowInsertion(index, await this._expandRow(this._rows, index, true));
      this.getRow(index).isOpen = true; this._saveOpenStates(); selection.selectEventsSuppressed = false;
    },
    _saveOpenStates() { for (const row of this._rows) if (row.isContainer()) this._containerState[row.id] = row.isOpen; },
    _refreshRowMap() {},
    _selectAfterRowRemoval(index) { selection.focused = Math.min(index, this._rows.length - 1); },
    _createFocusedFilteredRow(rows) {
      const focused = this._rows[selection.focused];
      return this._filter && focused && !rows.some(row => row.id === focused.id) ? new Row(this, focused.type, focused.ref) : null;
    },
    async reload() {
      const rows = []; this._filterResultsCache = new Map();
      for (const lib of libraries.filter(lib => this._includedInTree(lib))) {
        rows.push(new Row(this, lib === user ? "library" : "group", lib)); await this._expandRow(rows, rows.length - 1);
      }
      const hidden = this._createFocusedFilteredRow(rows); if (hidden) rows.push(hidden);
      selection.selectEventsSuppressed = true; this._rows = rows;
    },
    async expandLibrary(id) {
      const index = this.getRowIndexByID(`L${id}`); if (index === false) return false;
      if (!this.isContainerOpen(index)) await this.toggleOpenState(index);
      return true;
    },
    async expandToCollection(id) {
      const ref = Zotero.Collections.get(id);
      if (!ref || !this._includedInTree(ref) || !await this.expandLibrary(ref.libraryID)) return false;
      if (ref.parentID) {
        if (!await this.expandToCollection(ref.parentID)) return false;
        const index = this.getRowIndexByID(`C${ref.parentID}`);
        if (!this.isContainerOpen(index)) await this.toggleOpenState(index);
      }
      return this.getRowIndexByID(`C${id}`) !== false;
    },
    async selectByID(id) {
      if (id.startsWith("S")) await this.expandLibrary((await Zotero.Searches.getAsync(+id.slice(1))).libraryID);
      if (id.startsWith("C")) await this.expandToCollection(+id.slice(1));
      const index = this.getRowIndexByID(id); if (index === false) return false;
      selection.focused = index; return true;
    },
    async _onSelectionChange() { assert.equal(selection.selectEventsSuppressed, false); },
    async notify(action, type) { native.push(`${action}:${type}`); },
    onDragStart() {}, onDragOver() { native.push("over"); }, async onDrop() { native.push("drop"); },
    setDropEffect(event, effect) { event.dataTransfer.dropEffect = effect; }, _setDropRow(index) { this._dropRow = index; },
  };
  const { store: layout } = await memoryStore(A);
  const app = { layout, logError: error => { throw error; } }, win = { ZoteroPane: { collectionsView: view }, document: { getElementById: () => null } };
  const adapter = new SearchTreeAdapter(win, app), row = id => view.getRow(view.getRowIndexByID(id));
  return { adapter, view, layout, search, alpha, beta, branch, row, markers, native };
}

test("nested searches occupy their parent's collection gap and keep native collections and virtual rows in order", async t => {
  const { adapter, view, layout, search, alpha, row } = await treeFixture(t);
  const parent = search(101, "TOPA2222", "Parent"), child = search(102, "MIDB2222", "Child"), leaf = search(103, "LEAF2222", "Leaf");
  const early = search(104, "EARLY222", "Early"), other = search(105, "COLQ2222", "Under Alpha");
  const gap = { ...placement(null), anchorCollectionKey: alpha.key };
  await layout.placeMany("u", [[parent.key, gap], [child.key, nested(parent)], [leaf.key, nested(child)],
    [early.key, { ...gap, order: 0 }], [other.key, placement(alpha.key)]]);
  Object.assign(view._containerState, { C10: true, S101: true, S102: true });
  await adapter.init();
  const userRows = () => view._rows.filter(row => row.ref.libraryID === 1).map(row => [row.id, row.level]);
  const expected = [["L1", 0], ["Y1", 1], ["C10", 1], ["C15", 2], ["S105", 2], ["S104", 1],
    ["S101", 1], ["S102", 2], ["S103", 3], ["C20", 1], ["T1", 1]];
  assert.deepEqual(userRows(), expected);
  assert.equal(row("S101").isContainer(), true);
  assert.equal(row("S103").isContainer(), false);
  await view.toggleOpenState(view.getRowIndexByID("S101"));
  assert.equal(view.getRowIndexByID("S102"), false);
  await adapter.refresh(); assert.equal(row("S101").isOpen, false);
  await view.toggleOpenState(view.getRowIndexByID("S101"));
  assert.deepEqual(userRows(), expected);
  await view.toggleOpenState(0);
  assert.deepEqual(userRows(), [["L1", 0]]);
  await view.toggleOpenState(0);
  assert.deepEqual(userRows(), expected);
  await view.selectByID("S101"); view._filter = "Parent";
  await adapter.refresh();
  assert.equal(view.isContainerEmpty(view.getRowIndexByID("S101")), true);
  assert.equal(view.getRowIndexByID("S102"), false);
  view._filter = ""; await adapter.refresh();
  assert.deepEqual(userRows(), expected);
  assert.deepEqual(leaf.conditions, ["unchanged"]); assert.equal(leaf.parentID, undefined);
});

test("selectByID and filtering reveal nested searches through collapsed collections, and a deleted parent falls back safely", async t => {
  const { adapter, view, layout, search, branch, row, native } = await treeFixture(t);
  const parent = search(101, "TOPA2222", "Outer"), child = search(102, "MIDB2222", "Inner"), leaf = search(103, "LEAF2222", "needle");
  await layout.placeMany("u", [[parent.key, placement(branch.key)], [child.key, nested(parent)], [leaf.key, nested(child)]]);
  await adapter.init();
  assert.equal(view.getRowIndexByID("S103"), false);
  assert.equal(await view.selectByID("S103"), true);
  assert.equal(row("S103").level, 5);
  view._filter = "needle"; Object.assign(view._containerState, { C10: false, C15: false, S101: false, S102: false });
  await adapter.refresh();
  assert.deepEqual(view._rows.map(row => row.id), ["L1", "C10", "C15", "S101", "S102", "S103"]);
  for (const id of ["C10", "C15", "S101", "S102"]) assert.deepEqual(view._matchesFilter(row(id).ref), { matchesFilter: false, hasChildMatchingFilter: true });
  assert.equal(view.getSelectedRows()[0].id, "S103");
  parent.deleted = true;
  await view.notify("modify", "search", [parent.id]);
  assert.deepEqual(view._rows.map(row => [row.id, row.level]), [["L1", 0], ["S102", 1], ["S103", 2]]);
  assert.equal(view.getSelectedRows()[0].id, "S103");
  assert.equal(await view.selectByID("S101"), false);
  assert.deepEqual(native, []);
});

test("search drop zones nest, reorder, and reject cross-library and descendant moves without intercepting item drags", async t => {
  const { adapter, view, layout, search, row, markers, native } = await treeFixture(t);
  const parent = search(101, "TOPA2222", "Parent"), first = search(102, "MIDB2222", "First"), second = search(103, "LEAF2222", "Second");
  const moved = search(104, "EARLY222", "Moved"), foreign = search(105, "COLQ2222", "Other group", 2);
  await layout.placeMany("u", [[first.key, nested(parent)], [second.key, nested(parent)]]);
  await adapter.init();
  await view.selectByID("S104");
  const data = new Map(), event = {
    clientY: 115, preventDefault() {}, dataTransfer: { get types() { return [...data.keys()]; }, setData: (key, value) => data.set(key, value), getData: key => data.get(key) },
  };
  view.onDragStart(event, view.getRowIndexByID("S104"));
  const targetIndex = view.getRowIndexByID("S101");
  for (const [clientY, orientation] of [[101, -1], [115, 0], [129, 1]]) assert.equal(adapter.dropTarget({ clientY }, targetIndex, moved).orientation, orientation);
  view.onDragOver(event, targetIndex);
  assert.equal(event.dataTransfer.dropEffect, "move"); assert.equal(markers.get("data-qs-search-drop"), "inside");
  await view.onDrop(event, targetIndex);
  assert.equal(markers.size, 0); assert.equal(view.getSelectedRows()[0].id, "S104");
  assert.equal(layout.get("u", moved.key).parentSearchKey, parent.key);
  const childOrder = () => adapter.orderedChildren(parent, []).map(entry => entry.query.id);
  assert.deepEqual(childOrder(), [102, 103, 104]);
  const clock = layout.clock;
  assert.equal(await adapter.drop(moved, row("S103"), -1), true);
  assert.equal(layout.clock, clock + 1, "equal sibling ranks are rebalanced in one write");
  assert.deepEqual(childOrder(), [102, 104, 103]);
  assert.equal(await adapter.drop(moved, row("S103"), 1), true);
  assert.deepEqual(childOrder(), [102, 103, 104]);
  for (const id of ["S101", "S102", "S105"]) assert.equal(adapter.dropTarget({ clientY: 115 }, view.getRowIndexByID(id), parent), null);
  assert.equal(adapter.dropTarget({ clientY: 101 }, view.getRowIndexByID("S102"), parent), null);
  await assert.rejects(adapter.organize(parent, asDestination(first)), /下级搜索/u);
  await assert.rejects(adapter.organize(parent, asDestination(foreign)), /所属文库/u);
  assert.equal(await adapter.organize(second, asDestination(moved)), true);
  assert.equal(row("S103").level, 3);
  const before = layout.clock, itemDrag = { dataTransfer: { types: ["zotero/item"] } };
  view.onDragOver(itemDrag, view.getRowIndexByID("C10")); await view.onDrop(itemDrag, view.getRowIndexByID("C10"));
  assert.deepEqual(native, ["over", "drop"]); assert.equal(layout.clock, before);
});

test("a merged cycle remains visible and a parent key found only in another library falls back to root", async t => {
  const { adapter, view, layout, search } = await treeFixture(t);
  const first = search(101, "AAAA2222", "First"), second = search(102, "BBBB2222", "Second");
  const orphan = search(103, "CCCC2222", "Orphan"), foreign = search(104, "ONLY2222", "Foreign", 2);
  const remote = (await memoryStore(B)).store;
  await layout.placeMany("u", [[first.key, nested(second)], [orphan.key, nested(foreign)]]);
  await remote.place("u", second.key, nested(first)); await layout.merge(remote.records);
  view._containerState.S101 = true;
  await adapter.init();
  assert.deepEqual(view._rows.filter(row => row.isSearch()).map(row => [row.id, row.level]), [["S101", 1], ["S102", 2], ["S103", 1], ["S104", 1]]);
  assert.equal(adapter.parent(first), null); assert.equal(adapter.parent(second), first); assert.equal(adapter.parent(orphan), null);
});

test("v0.2.7: saved-search drop commits the release target even when hover was on another row", async t => {
  for (const reverse of [false, true]) await t.test(reverse ? "second to first" : "first to second", async t => {
    const { adapter, view, layout, search, markers } = await treeFixture(t);
    const parents = [search(101, "FIRST222", "First"), search(102, "OTHER222", "Other")];
    const moved = search(103, "MOVED222", "Moved");
    const [hover, release] = reverse ? parents.reverse() : parents;
    await adapter.init();
    await view.selectByID("S103");
    const data = new Map(), event = { clientY: 115, preventDefault() {}, dataTransfer: {
      get types() { return [...data.keys()]; }, setData: (key, value) => data.set(key, value), getData: key => data.get(key),
    } };
    view.onDragStart(event, view.getRowIndexByID("S103"));
    view.onDragOver(event, view.getRowIndexByID(`S${hover.id}`));
    assert.equal(event.dataTransfer.dropEffect, "move");
    const clock = layout.clock;
    await view.onDrop(event, view.getRowIndexByID(`S${release.id}`));
    assert.equal(layout.get("u", moved.key).parentSearchKey, release.key);
    assert.equal(layout.clock, clock + 1);
    assert.equal(markers.size, 0);
    assert.deepEqual(moved.conditions, ["unchanged"]);
  });
});

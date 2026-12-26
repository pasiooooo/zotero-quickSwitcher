// SPDX-License-Identifier: AGPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import { NativeAdapter } from "../src/native.mjs";
import { SearchTreeAdapter } from "../src/tree.mjs";

function fixture(t) {
  const saved = globalThis.Zotero;
  t.after(() => { globalThis.Zotero = saved; });
  globalThis.Zotero = {};
  const node = () => Object.assign(new EventTarget(), { setAttribute() {}, append() {}, remove() {} });
  const doc = { createElementNS: node, getElementById: () => null, head: node(), querySelectorAll: () => [] };
  const win = { document: doc, ZoteroPane: {} };
  const contexts = [], errors = [];
  const app = {
    plainContext: (_win, pane) => { contexts.push(pane); return { libraryID: pane.id }; },
    makeSpec: (_win, spec) => spec, prefs: { get() {} }, logError: e => errors.push(e),
    search: { prepare: async spec => spec, buildSearch: spec => spec },
  };
  const makeView = id => {
    const listeners = new Set(), box = Object.assign(node(), { value: "" });
    const onSelect = { addListener: f => listeners.add(f), removeListener: f => listeners.delete(f) };
    let selected = [{ id: "L" + id, ref: { libraryID: id }, getSearchObject() {} }];
    const view = {
      id, listeners, box, select: (...ids) => { selected = ids.map(id => ({ id })); },
      getElement: key => key === "zotero-tb-search" ? box : null,
      collectionsView: { getSelectedRows: () => selected },
      itemsView: {
        collectionTreeRows: selected, domEl: { parentNode: { insertBefore() {} } },
        onSelect, onRefresh: onSelect, _renderCell() {}, getSelectedItems: () => [], calls: [],
        async setFilter(type, data) { assert.equal(this, view.itemsView); this.calls.push([type, data]); },
      },
      clearItemsPaneMessage() {}, setItemsPaneMessage(message) { throw new Error(message); },
      async search() { this.getElement("zotero-tb-search"); return this.itemsView.setFilter("search", box.value); },
      async onCollectionSelected(arg) {
        assert.equal(this, view);
        this.getElement("zotero-tb-search").value = "";
        await this.itemsView.setFilter("search", "");
        this.itemsView.collectionTreeRows = selected;
        return arg;
      },
    };
    return view;
  };
  return { win, app, makeView, contexts, errors };
}

test("a background attachments box tracks its own trash and restores the native getter on unload", async t => {
  const { win, app, makeView } = fixture(t);
  const pane = makeView(1);
  win.ZoteroPane.libraryView = pane;
  win.MutationObserver = class { observe() {} disconnect() {} };
  win.cancelAnimationFrame = () => {};
  class Attachments {
    tabType = "library";
    get inTrash() { return win.ZoteroPane.libraryView.collectionsView.selectedTreeRow.isTrash(); }
  }
  const box = new Attachments();
  const sidebar = { querySelector: key => key === "attachments-box" ? box : null };
  const getElement = pane.getElement;
  pane.tabID = "zotero-pane";
  pane.getElement = key => key === "zotero-item-pane" ? sidebar : getElement(key);
  pane.collectionsView.selectedTreeRow = { isTrash: () => true };
  const adapter = await new NativeAdapter(win, app).init();
  assert.equal(box.inTrash, true);
  win.ZoteroPane.libraryView = { collectionsView: null };
  assert.equal(box.inTrash, true);
  pane.collectionsView.selectedTreeRow = { isTrash: () => false };
  assert.equal(box.inTrash, false);
  await adapter.destroy(false);
  assert.equal(Object.hasOwn(box, "inTrash"), false);
});

test("a Zotero 11 selection calls its exact library-view after the window proxy switches tabs", async t => {
  const { win, app, makeView, contexts, errors } = fixture(t);
  const a = makeView(1), b = makeView(2), original = a.onCollectionSelected;
  win.ZoteroPane.libraryView = a;
  const first = await new NativeAdapter(win, app).init();
  win.ZoteroPane.libraryView = b;
  const second = await new NativeAdapter(win, app).init();
  assert.equal(first.searchbox, a.box);
  assert.equal(second.searchbox, b.box);
  b.box.value = "unchanged";
  a.select("C1");
  const token = {};
  assert.equal(await a.onCollectionSelected(token), token);
  assert.equal(contexts.at(-1), a);
  assert.equal(b.box.value, "unchanged");
  assert.deepEqual(a.itemsView.calls, [["search", ""]]);
  assert.deepEqual(b.itemsView.calls, []);
  assert.equal(first.collectionChanging, 0);
  assert.equal(a.listeners.size, 2);
  await first.destroy(false);
  assert.equal(a.onCollectionSelected, original);
  assert.equal(a.listeners.size, 0);
  assert.equal(b.listeners.size, 2);
  await second.destroy(false);
  assert.equal(b.listeners.size, 0);
  assert.deepEqual(errors, []);
});

test("a third-party selection while preparation is blocked cancels a stale search and releases its queue", async t => {
  const { win, app, makeView, errors } = fixture(t);
  const pane = win.ZoteroPane.libraryView = makeView(1);
  const native = await new NativeAdapter(win, app).init();
  let started, release;
  const hit = new Promise(resolve => { started = resolve; });
  app.search.prepare = () => new Promise(resolve => { started(); release = resolve; });
  const spec = { text: "past", scope: { type: "library", libraryID: 1 } };
  const pending = native.applyQuery(spec);
  await hit;
  pane.select("C5");
  await pane.onCollectionSelected();
  release(spec);
  assert.equal(await pending, false);
  assert.equal(native.active, false);
  assert.equal(native.currentSpec, null);
  assert.equal(native.origin, null);
  assert.deepEqual(pane.itemsView.calls, [["search", ""]]);
  assert.equal(pane.itemsView.collectionTreeRows[0].id, "C5");
  assert.deepEqual(errors, []);
  await native.destroy(false);
});

test("restoring previous item selection never triggers Zotero's implicit clear-and-retry", async t => {
  const { win, app, makeView } = fixture(t);
  const pane = win.ZoteroPane = makeView(1);
  pane.itemsView.getSelectedItems = () => [123];
  let restored;
  pane.itemsView.selectItems = async (...args) => { restored = args; };
  const native = await new NativeAdapter(win, app).init();
  assert.equal(await native.applyQuery({ text: "other", scope: { type: "library", libraryID: 1 } }), true);
  assert.deepEqual(restored, [[123], true, true]);
  assert.equal(pane.box.value, "other");
  pane.select("C2");
  assert.equal(await pane.onCollectionSelected("legacy"), "legacy");
  assert.equal(native.active, false);
  await native.destroy(false);
});

test("an unfinished Zotero condition drops the previous plugin filter without losing a user's advanced filter", async t => {
  const { win, app, makeView } = fixture(t);
  const pane = win.ZoteroPane.libraryView = makeView(1);
  const advanced = { toJSON: () => ({ conditions: [] }) };
  pane.itemsView.collectionTreeRows[0].advancedSearch = advanced;
  const native = await new NativeAdapter(win, app).init();
  Zotero.SearchQuery = { hasOpenQuote: () => false, parse: value => ({ text: value === "by:" ? "" : value }) };
  pane.box.value = "Delta";
  await pane.search();
  assert.ok(native.active);
  pane.box.value = "by:";
  await pane.search();
  assert.deepEqual(pane.itemsView.calls.slice(-2), [["advanced-search", advanced], ["search", "by:"]]);
  assert.equal(native.active, false);
  assert.equal(native.userAdvanced, advanced);
  await native.destroy(false);
});

test("restored native conditions and unfinished text stay native while plain queries are re-evaluated once", async t => {
  const { win, app, makeView } = fixture(t);
  const pane = win.ZoteroPane.libraryView = makeView(1);
  const native = await new NativeAdapter(win, app).init();
  const row = pane.itemsView.collectionTreeRows[0];
  row.setSearch = text => { row.searchText = text; };
  pane.box.value = row.searchText = "Alpha";
  pane._quickSearchIsQuery = true;
  await native.restoreSearch();
  pane._quickSearchIsQuery = false;
  pane.box.value = "by:";
  await native.restoreSearch();
  assert.equal(pane.itemsView.calls.length, 0);
  pane.box.value = "Alpha";
  await native.restoreSearch();
  await native.restoreSearch();
  assert.equal(pane.itemsView.calls.length, 1);
  assert.equal(row.searchText, "");
  assert.equal(native.active, true);
  await native.destroy(false);
});

test("both multi-selection and virtual folders keep their native row scopes", t => {
  const { win, app, makeView } = fixture(t);
  const pane = win.ZoteroPane.libraryView = makeView(1);
  const native = new NativeAdapter(win, app);
  native.context = { libraryID: 1, collectionKey: "FOCUSED1" };
  native.scope = { value: "local" };
  for (const ids of [["C1", "S2"], ["T1"], ["U1"], ["D1"], ["R1"]]) {
    native.view = { collectionTreeRows: ids.map(id => ({ id })) };
    const spec = native.spec("test");
    assert.deepEqual(spec.selectionIDs, ids);
    assert.equal(spec.scope.type, "library");
    assert.equal(native.spec("test", "all").selectionIDs, undefined);
  }
});

test("native unsuppression emits just one selection event and keeps the focused ID after reordering", async () => {
  const rows = ["C1", "S2", "C3"], ids = ["C1", "C3"];
  let suppressed = false, changes = 0, resolve, selected = new Set([0, 2]);
  const selection = {
    get selectEventsSuppressed() { return suppressed; },
    set selectEventsSuppressed(value) {
      if (suppressed && !value) { changes++; resolve(); }
      suppressed = value;
    },
    clearSelection() { selected.clear(); }, toggleSelect(i) { selected.add(i); }, focused: 2,
  };
  const view = {
    selection, getRow: index => ({ id: rows[index] }), getSelectedRows: () => [...selected].map(i => view.getRow(i)),
    getRowIndexByID: id => rows.includes(id) ? rows.indexOf(id) : false,
    reload() { selection.selectEventsSuppressed = true; rows.reverse(); },
    waitForSelect: () => new Promise(done => { resolve = done; }),
    _onSelectionChange() { assert.fail("unsuppression already emitted a change"); },
  };
  const adapter = new SearchTreeAdapter({ ZoteroPane: { collectionsView: view } }, {});
  adapter.prepare = async () => {};
  await adapter.refresh();
  assert.equal(changes, 1);
  assert.equal(rows[selection.focused], "C3");
  assert.deepEqual([...selected].map(i => rows[i]), ids);
  assert.equal(suppressed, false);
});

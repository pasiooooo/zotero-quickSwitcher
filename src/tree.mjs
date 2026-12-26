// SPDX-License-Identifier: AGPL-3.0-or-later
import { t, localize } from "./i18n.mjs";
import { libraryKey, resolveSearchParents, wouldCycleSearch } from "./core.mjs";
import { patch } from "./native.mjs";

const MIME = "application/x-zotero-quickswitcher-search";
const destinations = ["library", "group", "collection", "search"];
function containerKey(object) {
  const type = object._ObjectType;
  return type === "Collection" || type === "Search" ? `${object.libraryID}:${type}:${object.key}` : `${object.libraryID}`;
}
function findCollection(libraryID, key) {
  if (!key) return null;
  try { const collection = Zotero.Collections.getByLibraryAndKey(libraryID, key); return collection && !collection.deleted ? collection : null; }
  catch { return null; }
}
export function subtreeEnd(rows, index) {
  const level = rows[index].level;
  let end = index + 1;
  while (end < rows.length && rows[end].level > level) end++;
  return end;
}
export function layoutSlot(placement, collectionKeys) {
  const anchor = collectionKeys.indexOf(placement?.anchorCollectionKey);
  return anchor < 0 ? collectionKeys.length : anchor + (placement.anchorSide === "after" ? 1 : 0);
}

// Zotero shares one context menu across all the library tabs of a window.
export function installSearchMenu(win, app, cleanups) {
  const menu = win.document.getElementById("zotero-collectionmenu");
  if (!menu) return;
  const command = win.document.createXULElement("menuitem"); command.id = "qs-organize-search"; localize(command, { label: "组织搜索位置…" });
  const reset = win.document.createXULElement("menuitem"); reset.id = "qs-reset-search-layout"; localize(reset, { label: "恢复默认搜索位置" });
  const target = () => {
    const tree = app.viewFor(win)?.tree;
    const rows = win.ZoteroPane.getCollectionTreeRows?.() || tree?.view.getSelectedRows();
    if (tree && !tree.closed && rows?.length === 1 && rows[0].isSearch?.()) return { tree, search: rows[0].ref };
  };
  const show = () => { command.hidden = reset.hidden = !target(); };
  command.addEventListener("command", () => {
    const current = target();
    if (current) app.openOrganizationPicker(current.search, win, current.tree);
  });
  reset.addEventListener("command", () => {
    const search = target()?.search;
    if (search) app.layout.place(libraryKey(search.libraryID), search.key, null).catch(error => app.logError(error));
  });
  menu.append(command, reset); menu.addEventListener("popupshowing", show);
  cleanups.push(() => { menu.removeEventListener("popupshowing", show); command.remove(); reset.remove(); });
}

export class SearchTreeAdapter {
  constructor(win, app, native = app.nativeFor?.(win)) {
    this.win = win; this.app = app; this.native = native; this.view = (native?.pane || win.ZoteroPane).collectionsView;
    this.cleanups = []; this.queries = new Map(); this.parents = new Map(); this.searchChildren = new Map(); this.closed = false;
  }
  query(libraryID, key) { return this.queries.get(libraryID)?.get(key); }
  parent(query) { return this.parents.get(query.id) || null; }
  children(object) { return this.searchChildren.get(containerKey(object)) || []; }
  collectionKeys(parent) {
    if (parent._ObjectType === "Search") return [];
    const collections = parent._ObjectType === "Collection" ? Zotero.Collections.getByParent(parent.id) : Zotero.Collections.getByLibrary(parent.libraryID);
    return collections.filter(collection => !collection.deleted).map(collection => collection.key);
  }
  orderedChildren(parent, keys) {
    const library = libraryKey(parent.libraryID);
    return this.children(parent).map(query => {
      const placement = this.app.layout.get(library, query.key);
      return { query, placement, slot: layoutSlot(placement, keys), order: placement?.order ?? this.defaultOrders.get(query.id) };
    }).sort((first, second) => first.slot - second.slot || first.order - second.order || first.query.name.localeCompare(second.query.name) || first.query.key.localeCompare(second.query.key));
  }
  async prepare() {
    const libraries = await Promise.all(Zotero.Libraries.getAll().filter(lib => ["user", "group"].includes(lib.libraryType))
      .map(async lib => [lib, (await Zotero.Searches.getAll(lib.libraryID)).filter(query => !query.deleted)]));
    const queries = new Map(), parents = new Map(), children = new Map(), orders = new Map();
    for (const [lib, searches] of libraries) {
      const library = libraryKey(lib.libraryID), byKey = new Map(searches.map(query => [query.key, query]));
      queries.set(lib.libraryID, byKey);
      const searchParents = resolveSearchParents(byKey.keys(), key => this.app.layout.get(library, key)?.parentSearchKey);
      for (const [index, query] of searches.entries()) {
        const placement = this.app.layout.get(library, query.key);
        const parent = byKey.get(searchParents.get(query.key)) || findCollection(lib.libraryID, placement?.parentCollectionKey);
        parents.set(query.id, parent); orders.set(query.id, (index + 1) * 1024);
        const container = containerKey(parent || lib);
        if (!children.has(container)) children.set(container, []);
        children.get(container).push(query);
      }
    }
    this.queries = queries; this.parents = parents; this.searchChildren = children; this.defaultOrders = orders; this.matchingParents = null;
  }
  matchesSearchDescendant(object, nativeMatch, reset) {
    const { _filter: text, _filterResultsCache: cache } = this.view;
    if (!this.matchingParents || reset || this.filterCache !== cache || this.filterText !== text) {
      const parents = new Set();
      const resetNames = reset || this.filterText !== text;
      for (const searches of this.queries.values()) {
        for (const query of searches.values()) {
          if (!nativeMatch.call(this.view, query, resetNames).matchesFilter) continue;
          for (let parent = this.parent(query); parent; parent = parent._ObjectType === "Search" ? this.parent(parent) : null) {
            const key = containerKey(parent);
            if (parents.has(key)) break;
            parents.add(key);
          }
        }
      }
      this.filterText = text; this.filterCache = cache; this.matchingParents = parents;
    }
    return this.matchingParents.has(containerKey(object));
  }
  visibleChildren(parent, keys) { return this.orderedChildren(parent, keys).filter(entry => this.view._includedInTree(entry.query)); }
  searchRows(entries, level) {
    const rows = [], pending = entries.map(({ query }) => ({ query, level })).reverse();
    while (pending.length) {
      const { query, level } = pending.pop();
      const row = new Zotero.CollectionTreeRow(this.view, "search", query, level);
      // Zotero uses the row method both for keyboard navigation and for persisting open state.
      row.isContainer = () => this.children(query).length > 0;
      rows.push(row);
      if (this.view._containerState[row.id] !== true || !this.children(query).length) continue;
      row.isOpen = true; // Retain open state when the filter temporarily hides all children.
      const children = this.visibleChildren(query, []);
      for (let i = children.length - 1; i >= 0; i--) pending.push({ query: children[i].query, level: level + 1 });
    }
    return rows;
  }
  async expandRow(original, rows, index, force) {
    const row = rows[index], count = rows.length;
    if (row.isSearch()) {
      if (this.closed || !force && this.view._containerState[row.id] !== true) return 0;
      const children = this.searchRows(this.visibleChildren(row.ref, []), row.level + 1);
      rows.splice(index + 1, 0, ...children);
      row.isOpen = children.length > 0;
      return children.length;
    }
    const result = await original.call(this.view, rows, index, force);
    const library = row.type === "library" || row.type === "group";
    if (this.closed || !(library && (force || row.isOpen) || row.isCollection() && (force || this.view._containerState[row.id] === true))) return result;
    // Replace native flat searches only at this level; the collection subtrees are already organized.
    const starts = new Map(); let end = index + 1 + (rows[index + 1]?.isRecentlyRead?.() ? 1 : 0);
    for (let child = index + 1; child < rows.length && rows[child].level > row.level;) {
      const next = subtreeEnd(rows, child);
      if (rows[child].isSearch()) rows.splice(child, next - child);
      else {
        if (rows[child].isCollection()) { starts.set(rows[child].ref.key, child); end = next; }
        child = next;
      }
    }
    const keys = this.collectionKeys(row.ref), ordered = this.visibleChildren(row.ref, keys);
    const gaps = [...keys.map(key => starts.get(key)), end];
    for (let slot = keys.length - 1; slot >= 0; slot--) gaps[slot] ??= gaps[slot + 1];
    for (const entry of ordered.reverse()) rows.splice(gaps[entry.slot], 0, ...this.searchRows([entry], row.level + 1));
    if (ordered.length) row.isOpen = true;
    return rows.length - count;
  }
  async toggleSearch(index, row) {
    const view = this.view, selection = view.selection, suppressed = selection.selectEventsSuppressed;
    view._lastToggleOpenStateIndex = index;
    try {
      if (row.isOpen) return await view._closeContainer(index);
      selection.selectEventsSuppressed = true;
      const count = await view._expandRow(view._rows, index, true);
      selection.adjustForRowInsertion(index, count);
      view._refreshRowMap();
      view._saveOpenStates();
      view.tree.invalidate(index);
    } finally {
      selection.selectEventsSuppressed = suppressed;
      view._lastToggleOpenStateIndex = null;
    }
  }
  async expandToSearch(query) {
    const view = this.view, path = [];
    let parent = this.parent(query);
    while (parent?._ObjectType === "Search") { path.push(`S${parent.id}`); parent = this.parent(parent); }
    if (view.getRowIndexByID(`L${query.libraryID}`) === false) return;
    if (parent) {
      if (await view.expandToCollection(parent.id) === false) return;
      path.push(`C${parent.id}`);
    } else if (await view.expandLibrary(query.libraryID) === false) return;
    while (path.length) {
      const index = view.getRowIndexByID(path.pop());
      if (index === false) return;
      if (!view.isContainerOpen(index)) await view.toggleOpenState(index);
    }
  }
  async init() {
    await this.prepare();
    if (this.closed) return this;
    patch(this.view, "_matchesFilter", original => (object, reset) => {
      const result = original.call(this.view, object, reset);
      if (!result.hasChildMatchingFilter && ["Collection", "Search"].includes(object._ObjectType)
        && this.matchesSearchDescendant(object, original, reset)) return { ...result, hasChildMatchingFilter: true };
      return result;
    }, this.cleanups);
    patch(this.view, "isContainerEmpty", original => index => {
      const row = this.view.getRow(index);
      if (row?.isSearch()) return !this.children(row.ref).length || !this.view._matchesFilter(row.ref).hasChildMatchingFilter;
      return original.call(this.view, index) && (!row?.isCollection() || !this.children(row.ref).length);
    }, this.cleanups);
    patch(this.view, "_expandRow", original => (...args) => this.expandRow(original, ...args), this.cleanups);
    patch(this.view, "toggleOpenState", original => index => {
      const row = this.view.getRow(index);
      if (!row?.isSearch()) return original.call(this.view, index);
      if (!this.view.isContainerEmpty(index)) return this.toggleSearch(index, row);
    }, this.cleanups);
    patch(this.view, "_createFocusedFilteredRow", original => rows => {
      const row = original.call(this.view, rows);
      // A matching search behind closed ancestors is not filtered out; selectByID will reveal it.
      if (row?.isSearch() && (!this.query(row.ref.libraryID, row.ref.key) || this.view._includedInTree(row.ref))) return null;
      return row;
    }, this.cleanups);
    patch(this.view, "selectByID", original => async (id, visible) => {
      if (id.startsWith("S")) {
        const query = await Zotero.Searches.getAsync(Number(id.slice(1)));
        if (!query || query.deleted) return false;
        if (this.view.getRowIndexByID(id) === false) {
          if (!this.view._includedInTree(query)) return false;
          const selection = this.view.selection, suppressed = selection.selectEventsSuppressed;
          try { await this.expandToSearch(query); }
          finally { selection.selectEventsSuppressed = suppressed; }
        }
      }
      return original.call(this.view, id, visible);
    }, this.cleanups);
    patch(this.view, "notify", original => async (...args) => {
      const [action, type, ids, extraData] = args;
      if (!this.closed && type === "search" && ids?.length && ["add", "modify", "delete"].includes(action)) {
        // Native search notifications only insert/remove flat rows, which would orphan descendants.
        const selectID = action === "add" && ids.length === 1 && !extraData?.[ids[0]]?.skipSelect
          && this.native?.pane?.isVisible !== false && (!Zotero.getActiveZoteroPane || Zotero.getActiveZoteroPane()?.collectionsView === this.view)
          ? `S${ids[0]}` : null;
        const reentrant = this.refreshing && this.native?.collectionChanging;
        const refresh = this.refresh(selectID);
        // Do not wait on the selection handler that sent this notification.
        if (reentrant) { refresh.catch(error => this.app.logError(error)); return; }
        return refresh;
      }
      const result = await original.apply(this.view, args);
      if (["collection", "group"].includes(type)) await this.refresh();
      return result;
    }, this.cleanups);
    patch(this.view, "onDragStart", original => (event, index) => {
      const result = original.call(this.view, event, index), row = this.view.getRow(index);
      const selected = this.view.getSelectedRows();
      if (row?.isSearch() && selected.length === 1 && selected[0].id === row.id) {
        this.drag = { libraryID: row.ref.libraryID, key: row.ref.key };
        event.dataTransfer.setData(MIME, JSON.stringify(this.drag)); event.dataTransfer.effectAllowed = "all";
      }
      return result;
    }, this.cleanups);
    // Native dragend/dragleave are already registered on mounted virtualized rows.
    const dragEnd = () => { this.drag = null; this.markDrop(null); };
    const dragLeave = event => { if (!this.dropMarker?.contains(event.relatedTarget)) this.markDrop(null); };
    const dom = this.view.domEl;
    dom?.addEventListener("dragend", dragEnd, true); dom?.addEventListener("dragleave", dragLeave, true);
    this.cleanups.push(() => { dom?.removeEventListener("dragend", dragEnd, true); dom?.removeEventListener("dragleave", dragLeave, true); });
    patch(this.view, "onDragOver", original => (event, index) => {
      const drag = this.dragData(event);
      if (!drag) { this.markDrop(null); return original.call(this.view, event, index); }
      event.preventDefault();
      const hit = this.dropTarget(event, index, drag);
      this.view.setDropEffect(event, hit ? "move" : "none");
      Zotero.DragDrop.currentOrientation = hit?.orientation ?? 0;
      this.view._setDropRow(hit ? index : null); this.markDrop(hit);
    }, this.cleanups);
    patch(this.view, "onDrop", original => async (event, index) => {
      const drag = this.dragData(event);
      if (!drag) return original.call(this.view, event, index);
      const hit = this.dropTarget(event, index, drag);
      this.view._setDropRow(null); this.markDrop(null); Zotero.DragDrop.currentDropEffect = null;
      try { if (hit) await this.drop(drag, hit.target, hit.orientation); }
      catch (error) { this.app.logError(error); }
      finally { this.drag = null; }
    }, this.cleanups);
    // The mounted VirtualizedTree gets the toggle callback as a React prop.
    this.view.forceUpdate?.(); await this.refresh(); return this;
  }
  dragData(event) {
    if (!Array.from(event.dataTransfer?.types || []).includes(MIME)) return null;
    try { return this.drag || JSON.parse(event.dataTransfer.getData(MIME)); } catch { return null; }
  }
  canNest(query, parentKey) {
    const parent = this.parent(query);
    if (parent?._ObjectType === "Search" && parent.key === parentKey) return true; // Reordering does not add an edge.
    const library = libraryKey(query.libraryID);
    return !wouldCycleSearch(query.key, parentKey, key => this.app.layout.get(library, key)?.parentSearchKey);
  }
  dropTarget(event, index, drag) {
    const target = this.view.getRow(index), query = this.query(drag.libraryID, drag.key);
    if (!query || query.deleted || !target?.ref || target.ref.deleted || target.ref.libraryID !== drag.libraryID
      || !destinations.includes(target.type) || target.type === "search" && target.ref.key === drag.key) return null;
    const element = this.view.tree.getRowElement(index), rect = element?.getBoundingClientRect();
    if (!rect?.height) return null;
    const fraction = (event.clientY - rect.top) / rect.height;
    const orientation = target.isLibrary(true) ? 0 : fraction < 1 / 3 ? -1 : fraction > 2 / 3 ? 1 : 0;
    if (target.type === "search") {
      const parent = orientation ? this.parent(target.ref) : target.ref;
      if (parent?._ObjectType === "Search" && !this.canNest(query, parent.key)) return null;
    }
    return { target, element, orientation };
  }
  markDrop(hit) {
    if (this.dropMarker !== hit?.element) this.dropMarker?.removeAttribute("data-qs-search-drop");
    this.dropMarker = hit?.element;
    if (hit) hit.element.setAttribute("data-qs-search-drop", hit.orientation < 0 ? "before" : hit.orientation > 0 ? "after" : "inside");
  }
  async organize(search, row) {
    if (!["library", "collection", "search"].includes(row.kind) || row.libraryID !== search.libraryID) {
      throw new Error(t("请选择该搜索所属文库的根级、文件夹或保存搜索"));
    }
    const ref = row.kind === "search" ? this.query(row.libraryID, row.key) : row.kind === "collection"
      ? findCollection(row.libraryID, row.key) : Zotero.Libraries.get(row.libraryID);
    if (!ref || ref.deleted) throw new Error(t(row.kind === "search" ? "保存搜索暂不可用" : row.kind === "collection" ? "文件夹已删除或尚未同步" : "文库暂不可用"));
    if (row.kind === "search" && !this.canNest(search, ref.key)) throw new Error(t("保存搜索不能放在自身或其下级搜索下"));
    return this.drop(search, { type: row.kind, ref }, 0);
  }
  async drop(drag, target, orientation) {
    const { type, ref } = target, query = this.query(drag.libraryID, drag.key);
    if (!query || query.deleted) throw new Error(t("保存搜索暂不可用"));
    if (ref.libraryID !== query.libraryID) throw new Error(t("保存搜索只能在其所属文库中组织位置"));
    if (!destinations.includes(type)) throw new Error(t("请选择该搜索所属文库的根级、文件夹或保存搜索"));
    if (ref.deleted || type === "search" && ref.key === query.key) return false;
    const library = libraryKey(query.libraryID), into = type === "library" || type === "group" || !orientation;
    const parent = type === "search" ? (into ? ref : this.parent(ref)) : type === "collection"
      ? (into ? ref : ref.parentID ? Zotero.Collections.get(ref.parentID) : null) : null;
    const parentSearchKey = parent?._ObjectType === "Search" ? parent.key : null;
    if (parentSearchKey && !this.canNest(query, parentSearchKey)) return false;
    const current = type === "search" && !into && this.app.layout.get(library, ref.key);
    const besideCollection = type === "collection" && !into;
    const destination = { parentCollectionKey: parent?._ObjectType === "Collection" ? parent.key : null, ...(parentSearchKey ? { parentSearchKey } : {}),
      anchorCollectionKey: besideCollection ? ref.key : current?.anchorCollectionKey ?? null,
      anchorSide: besideCollection ? (orientation < 0 ? "before" : "after") : current?.anchorSide ?? "after" };
    const container = parent || Zotero.Libraries.get(query.libraryID), keys = this.collectionKeys(container), slot = layoutSlot(destination, keys);
    const siblings = this.orderedChildren(container, keys).filter(entry => entry.slot === slot && entry.query.id !== query.id);
    let index = into || orientation < 0 ? siblings.length : 0;
    if (type === "search" && !into) {
      index = siblings.findIndex(entry => entry.query.id === ref.id);
      if (index < 0) return false;
      if (orientation > 0) index++;
    }
    const before = siblings[index - 1]?.order ?? -Infinity, after = siblings[index]?.order ?? Infinity;
    const order = before === -Infinity ? (after === Infinity ? 1024 : after - 1024) : after === Infinity ? before + 1024 : before / 2 + after / 2;
    if (before < order && order < after) await this.app.layout.place(library, query.key, { ...destination, order });
    else {
      siblings.splice(index, 0, { query, placement: destination });
      await this.app.layout.placeMany(library, siblings.map((entry, position) => [entry.query.key, { ...(entry.placement || destination), order: (position + 1) * 1024 }]));
    }
    await this.refresh(`S${query.id}`); return true;
  }
  refresh(preferred) {
    if (this.closed) return Promise.resolve();
    if (preferred) this.preferredSelection = preferred;
    if (this.refreshing) { this.queued = true; return this.refreshing; }
    this.refreshing = (async () => {
      do {
        this.queued = false;
        const selectID = this.preferredSelection; this.preferredSelection = null;
        await this.prepare();
        if (this.closed) return;
        await this.reloadRows(selectID);
      } while (this.queued && !this.closed);
    })().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }
  async reloadRows(preferred, restoring = false) {
    const view = this.view, selection = view.selection, suppressed = selection.selectEventsSuppressed;
    const selected = view.getSelectedRows().map(row => row.id), scroll = view.tree?._jsWindow?.scrollOffset || 0;
    const focused = selection.focused, focusedID = view.getRow?.(focused)?.id;
    const live = () => (!this.closed || restoring) && !this.win.closed && this.native?.pane?.loaded !== false;
    let selectedPreferred, changed, wait;
    try {
      await view.reload();
      if (!live()) return;
      // Indices refer to the old tree. Even selectByID() skips a row already
      // selected at that index, which can leave the wrong row focused.
      if (selected.length || preferred) selection.clearSelection?.();
      selectedPreferred = preferred && await view.selectByID(preferred);
      if (!selectedPreferred && selected.length === 1) {
        if (await view.selectByID(selected[0], false) === false) view._selectAfterRowRemoval(focused);
      } else if (!selectedPreferred && selected.length > 1) {
        const indexes = selected.map(id => view.getRowIndexByID(id)).filter(index => index !== false);
        for (const index of indexes) selection.toggleSelect(index);
        if (!indexes.length) view._selectAfterRowRemoval(focused);
        else {
          const index = view.getRowIndexByID(focusedID);
          selection.focused = selection.pivot = indexes.includes(index) ? index : indexes[0];
        }
      }
      // Unsuppressing triggers the native listener. Don't call it twice, or
      // wait on the serial handler that caused a saved-search notification.
      wait = !suppressed && !this.native?.collectionChanging && live();
      if (wait && selection.selectEventsSuppressed) changed = view.waitForSelect?.();
    } finally { selection.selectEventsSuppressed = suppressed; }
    if (wait) await (changed || view._onSelectionChange());
    if (live() && !selectedPreferred) view.tree?._jsWindow?.scrollTo(scroll);
  }
  async destroy(restore = true) {
    if (this.closed) return;
    this.closed = true; this.drag = null; this.markDrop(null);
    if (restore) await this.refreshing?.catch(() => {});
    for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
    if (!restore || this.win.closed || this.native?.pane?.loaded === false) return;
    this.view.forceUpdate?.();
    await this.reloadRows(null, true).catch(error => this.app.logError(error));
  }
}

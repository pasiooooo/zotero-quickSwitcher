// SPDX-License-Identifier: AGPL-3.0-or-later
import { element as h, childButton, evidenceNode, highlightTextNodes, installStyle } from "./dom.mjs";
import { tokenize, normalize, ALL_FIELDS } from "./core.mjs";
import { DEFAULT_PREFIXES, migrateLauncherPrefixes } from "./launcher-query.mjs";
import { parseSearchInput, usesMissingPDF } from "./inline-query.mjs";
import { queryEvidenceSpec } from "./search.mjs";
import { t } from "./i18n.mjs";
import { SidebarHighlights } from "./sidebar-highlight.mjs";

export function patch(host, name, wrap, cleanups) {
  const own = Object.hasOwn(host, name), original = host[name];
  if (typeof original !== "function") throw new Error(t("Zotero 接口不可用：{name}", { name }));
  const replacement = wrap(original);
  host[name] = replacement;
  cleanups.push(() => { if (host[name] === replacement) { if (own) host[name] = original; else delete host[name]; } });
}

export class NativeAdapter {
  constructor(win, app, pane = win.ZoteroPane.libraryView || win.ZoteroPane) {
    // Zotero 11's ZoteroPane is a moving proxy. All the hooks below belong to
    // one concrete library-view, even when another tab is in the foreground.
    this.win = win; this.doc = win.document; this.app = app; this.pane = pane;
    this.cleanups = []; this.rowCleanups = []; this.evidence = new Map(); this.version = 0; this.queryVersion = 0;
    this.work = Promise.resolve(); this.closed = false; this.active = false; this.collectionChanging = 0;
  }
  selectedItems(asIDs = false) {
    return this.view.getSelectedItems?.(asIDs) ?? this.pane.getSelectedItems(asIDs);
  }
  async init() {
    const pane = this.pane;
    this.view = pane.itemsView;
    this.baseFilter = this.view.setFilter.bind(this.view);
    const element = id => this.pane.getElement ? this.pane.getElement(id) : this.doc.getElementById(id);
    this.searchbox = element("zotero-tb-search");
    if (!this.searchbox) throw new Error(t("Zotero 接口不可用：{name}", { name: "zotero-tb-search" }));
    this.scope = { value: "library" };
    this.details = h(this.doc, "details", { class: "qs-native-details", hidden: true });
    this.summary = h(this.doc, "summary", { l10n: { text: "匹配依据与所属文件夹" } });
    this.detailBody = h(this.doc, "div", { class: "qs-native-details-body" });
    this.details.append(this.summary, this.detailBody);
    this.view.domEl.parentNode.insertBefore(this.details, this.view.domEl.nextSibling);
    const detailToggle = () => { if (this.details.open) this.updateDetails(); };
    this.details.addEventListener("toggle", detailToggle);
    this.cleanups.push(() => this.details.removeEventListener("toggle", detailToggle));
    this.setContext();
    const sidebar = element("zotero-item-pane");
    if (sidebar) this.sidebar = new SidebarHighlights(this.win, sidebar, this.app.prefs);
    // Zotero 11.0 may finish rendering a background item pane while another
    // tab's collectionsView is still null. Its attachments box reads the
    // window proxy. Scope only that off-tab lookup to the box's own tree.
    const box = pane.tabID && sidebar?.querySelector?.("attachments-box");
    const inTrash = box && Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "inTrash")?.get;
    if (inTrash && !Object.hasOwn(box, "inTrash")) {
      const get = () => this.win.ZoteroPane.libraryView === pane ? inTrash.call(box)
        : box.tabType === "library" && !!pane.collectionsView?.selectedTreeRow?.isTrash();
      Object.defineProperty(box, "inTrash", { configurable: true, get });
      this.cleanups.push(() => { if (Object.getOwnPropertyDescriptor(box, "inTrash")?.get === get) delete box.inTrash; });
    }
    if (this.pane.itemPane?.setReadLabel) patch(this.pane.itemPane, "setReadLabel", original => function (...args) {
      // Feed notifications can arrive after the header was replaced by another pane.
      if (!this.getCurrentPane()?.querySelector(".feed-item-toggleRead-button")) return;
      return original.apply(this, args);
    }, this.cleanups);

    patch(this.view, "setFilter", original => async (type, data) => {
      if (this.nativeOnly() || type === "tags" || type === "citation-search") return original.call(this.view, type, data);
      if (this.nativeRequest !== undefined) {
        if (this.nativeRequest === this.queryVersion) return original.call(this.view, type, data);
        return;
      }
      if (type === "search") return this.applyText(String(data || ""));
      if (type === "advanced-search") {
        this.userAdvanced = data || null;
        if (!this.searchbox.value) {
          this.resetQuery();
          return original.call(this.view, type, data);
        }
        return this.applyText(this.searchbox.value);
      }
      return original.call(this.view, type, data);
    }, this.cleanups);
    patch(pane, "search", original => async (...args) => {
      if (this.composing) return;
      if (this.nativeOnly()) return original.apply(pane, args);
      try {
        const text = this.searchbox.value, parser = Zotero.SearchQuery;
        if (parser?.parse) {
          if (!args[0] && parser.hasOpenQuote(text)) return;
          const parsed = parser.parse(text);
          // A complete Zotero 11 condition, or a partially typed one such as
          // "by:", must retain Zotero's own parser, search mode and scope.
          const combined = parseSearchInput(text, "items", -1, this.prefixSymbols);
          if (!combined.queryTree && (parsed.tree || parsed.text !== text.trim().replace(/\s+/gu, " "))) {
            await this.runNativeSearch(() => original.apply(pane, args), !parsed.tree);
            return;
          }
        }
        await this.applyText(text);
        if (!this.closed) pane.clearItemsPaneMessage();
      } catch (error) { if (!this.closed) pane.setItemsPaneMessage(error.message); }
    }, this.cleanups);
    if (typeof this.pane.handleSearchInput === "function") {
      patch(this.pane, "handleSearchInput", original => (...args) => {
        if (this.nativeOnly()) return original.apply(this.pane, args);
      }, this.cleanups);
    }
    this.installAdvancedBridge();
    if (typeof pane.clearQuicksearch === "function") {
      patch(pane, "clearQuicksearch", original => (...args) => {
        // ItemTree.selectItems can drop filters directly before it retries a
        // hidden item. Its refresh must not reapply our previous row hook.
        if (args[0] && this.active && !this.view.collectionTreeRows.some(row => row.advancedSearch)) {
          this.resetQuery(); this.userAdvanced = null;
        }
        return original.apply(pane, args);
      }, this.cleanups);
    }
    patch(pane, "onCollectionSelected", original => async (...args) => {
      const selected = pane.collectionsView.getSelectedRows().map(row => row.id).sort().join();
      const displayed = this.view.collectionTreeRows.map(row => row.id).sort().join();
      // Only our own scope change belongs to the running query. A click while
      // prepare() is pending must invalidate it, or it will jump back later.
      const changed = selected !== displayed && selected !== this.selectingRows;
      if (changed) this.resetQuery();
      // Native selection is serial: its filter callbacks must never await another selection.
      this.collectionChanging++;
      let result;
      try { result = await original.apply(pane, args); }
      finally { this.collectionChanging--; }
      if (changed && !this.closed) { this.setContext(); this.readNativeSpec(); this.refreshDisplay(); }
      return result;
    }, this.cleanups);
    patch(this.view, "_renderCell", original => (...args) => {
      const cell = original.apply(this.view, args), field = args[2]?.dataKey;
      if (this.currentSpec) highlightTextNodes(cell, this.cellTerms(field, this.view.getRow(args[0])?.ref));
      return cell;
    }, this.cleanups);
    const onSelect = () => { this.updateDetails(); this.updateSidebar(); };
    this.view.onSelect.addListener(onSelect);
    this.cleanups.push(() => this.view.onSelect.removeListener(onSelect));
    const onRefresh = () => { this.readNativeSpec(); this.refreshDisplay(); };
    this.view.onRefresh.addListener(onRefresh);
    this.cleanups.push(() => this.view.onRefresh.removeListener(onRefresh));
    const composing = () => { this.composing = true; };
    const composed = () => { this.composing = false; this.pane.search(); };
    this.searchbox.addEventListener("compositionstart", composing);
    this.searchbox.addEventListener("compositionend", composed);
    this.cleanups.push(() => { this.searchbox.removeEventListener("compositionstart", composing); this.searchbox.removeEventListener("compositionend", composed); });
    installStyle(this.doc, this.app.prefs);
    this.readNativeSpec(); this.refreshDisplay();
    return this;
  }
  nativeOnly() { return this.closed || this.collectionChanging > 0 || this.view.collectionTreeRows?.some(row => row.isFeedsOrFeed?.()); }
  installAdvancedBridge() {
    const pane = this.pane;
    if (!pane._buildSearchFromQuickSearch) return;
    // Zotero reads the editable conditions synchronously, including when
    // building the state of a different tab. Resolve QS selectors first.
    let prepared;
    patch(pane, "_buildSearchFromQuickSearch", original => (text, mode) => {
      const spec = prepared || (this.active && this.currentSpec?.rawText === text && this.currentSpec);
      if (!spec || !this.needsBridge(spec)) return original.call(pane, text, mode);
      const libraryID = spec.scope.libraryID ?? this.context.libraryID;
      // Zotero already carries the selected collection into the new view.
      return this.app.search.buildSearch({ ...spec, scope: { type: "library", libraryID } }, libraryID);
    }, this.cleanups);
    for (const method of ["openAdvancedSearchFromQuickSearch", "openAdvancedSearchInNewTab", "openAdvancedSearchInNewWindow"]) {
      if (typeof pane[method] !== "function") continue;
      patch(pane, method, original => (text, ...args) => {
        if (!text || this.nativeOnly()) return original.call(pane, text, ...args);
        const active = this.active && this.currentSpec?.rawText === text && this.currentSpec;
        const spec = active || this.spec(text);
        if (!this.needsBridge(spec)) return original.call(pane, text, ...args);
        const fail = error => { if (!this.closed) pane.setItemsPaneMessage(error.message); return false; };
        if (usesMissingPDF(spec.queryTree)) return fail(new Error(t("无 PDF 条件无法在原生高级搜索中编辑")));
        if (spec.filters?.some(f => f.type === "tabs" || f.type === "outline") || spec.outlineScope) {
          return fail(new Error(t(spec.outlineScope || spec.filters?.some(f => f.type === "outline")
            ? "PDF 大纲条件无法迁移到原生高级搜索" : "已打开标签页条件无法迁移到原生高级搜索")));
        }
        const version = this.queryVersion;
        const open = ready => {
          if (this.closed || this.win.closed || version !== this.queryVersion || this.win.ZoteroPane.libraryView !== pane) return false;
          prepared = ready;
          try { return original.call(pane, text, ...args); }
          catch (error) { return fail(error); }
          finally { prepared = null; }
        };
        if (active) return open(active);
        return this.app.search.prepare(spec).then(open, fail);
      }, this.cleanups);
    }
  }
  needsBridge(spec) {
    return !!(spec.filters?.length || spec.queryTree || spec.outlineScope);
  }
  async restoreSearch() {
    // Zotero 11 restores rows directly, bypassing pane.search(). Re-evaluate
    // ordinary text only after the original selection and tree are ready.
    // Never open a launcher or replace native query syntax during startup.
    const text = this.searchbox.value;
    if (this.nativeOnly() || this.active || this.pane._quickSearchIsQuery || !text?.trim() ||
        this.view.collectionTreeRows?.[0]?.searchText !== text.trim().replace(/\s+/gu, " ") ||
        Zotero.SearchQuery?.hasOpenQuote(text)) return;
    const spec = this.spec(text);
    if (!spec.outlineScope && !spec.queryError) await this.applyQuery(spec);
  }
  runNativeSearch(run, textOnly) {
    const request = ++this.queryVersion;
    this.work = this.work.catch(error => this.app.logError(error)).then(async () => {
      if (this.closed || request !== this.queryVersion) return;
      const restore = textOnly && this.active;
      this.resetQuery();
      const version = this.queryVersion;
      // A partial native condition ("by:") only sets the text filter.
      // Release the enhanced advanced filter before handing control back.
      if (restore) await this.baseFilter("advanced-search", this.userAdvanced || null);
      if (this.closed || version !== this.queryVersion) return;
      this.nativeRequest = version;
      try { await run(); }
      finally { delete this.nativeRequest; }
      if (this.closed || version !== this.queryVersion) return;
      this.setContext(); this.readNativeSpec(); this.refreshDisplay();
    });
    return this.work;
  }
  resetQuery() {
    this.active = false; this.currentSpec = this.origin = null;
    this.releaseRows(); this.evidence.clear(); this.version++; this.queryVersion++;
    this.app.releaseOutlineSearch?.();
  }
  applyText(text) {
    if (text) return this.applyQuery(this.spec(text));
    // An empty Quick Switcher search is not an advanced search. In particular
    // it must not leave the implicit "exclude notes" condition in the tree.
    this.resetQuery();
    const version = this.queryVersion;
    this.work = this.work.catch(error => this.app.logError(error)).then(async () => {
      if (this.closed || version !== this.queryVersion) return;
      if (this.pane._quickSearchIsQuery) this.pane._quickSearchIsQuery = false;
      await this.baseFilter("advanced-search", this.userAdvanced || null);
      if (this.closed || version !== this.queryVersion) return;
      await this.baseFilter("search", "");
      if (this.closed || version !== this.queryVersion) return;
      this.setContext(); this.readNativeSpec(); this.refreshDisplay();
    });
    return this.work;
  }
  setContext() {
    this.context = this.app.plainContext(this.win, this.pane);
    this.scope.value = this.context.collectionKey || this.context.searchKey ? "local" : "library";
    this.userAdvanced = this.pane._quickSearchIsQuery ? null : this.view.collectionTreeRows?.[0]?.advancedSearch || null;
  }
  async updatePrefixes() {
    const next = Object.fromEntries(Object.entries(DEFAULT_PREFIXES).map(([type, marker]) => [type, type === "tabs" ? marker : this.app.prefs.get(`${type}Prefix`) || marker]));
    if (JSON.stringify(next) === JSON.stringify(this.prefixSymbols)) return;
    const text = this.active && this.prefixSymbols ? migrateLauncherPrefixes(this.searchbox.value, this.prefixSymbols, next) : this.searchbox?.value || "";
    this.prefixSymbols = next;
    if (this.active) {
      this.searchbox.value = text;
      const spec = this.spec(text); spec.nativeConditions = this.currentSpec?.nativeConditions;
      await this.applyQuery(spec);
    }
  }
  spec(text = "", mode = this.scope.value) {
    this.prefixSymbols = Object.fromEntries(Object.entries(DEFAULT_PREFIXES).map(([type, marker]) => [type, type === "tabs" ? marker : this.app.prefs.get(`${type}Prefix`) || marker]));
    const query = parseSearchInput(text, "items", -1, this.prefixSymbols);
    if (query.kind === "outline") return this.app.makeSpec(this.win, { text: query.text, rawText: text, outlineScope: { type: "all" }, filters: query.filters?.map(({ type, value, negated, join }) => ({ type, value, negated, join })) }, this.pane);
    const context = query.current ? this.app.plainContext(this.win, this.pane) : this.origin?.context || this.context;
    if (query.current) mode = "local";
    const scope = mode === "all" ? { type: "all" } : mode === "local" && context.collectionKey
      ? { type: "collection", libraryID: context.libraryID, collectionKey: context.collectionKey, recursive: this.app.prefs.get("recursive") }
      : mode === "local" && context.searchKey ? { type: "search", libraryID: context.libraryID, searchKey: context.searchKey }
      : { type: "library", libraryID: context.libraryID };
    const rows = this.view?.collectionTreeRows || [];
    // A multi-selection or virtual row (Trash, Unfiled, etc.) has no single
    // collection key. Keep Zotero's own row scopes around the enhanced filter.
    const scoped = mode !== "all" && (rows.length > 1 || rows.some(row => row.id && !/^[LCS]\d+$/u.test(row.id)));
    return this.app.makeSpec(this.win, { text: query.text, rawText: text,
      ...(scoped ? { scope: { type: "library", libraryID: context.libraryID }, selectionIDs: rows.map(row => row.id) } : { scope }),
      ...(query.scopedOutline ? { outlineSource: this.currentSpec?.outlineSource || { type: "all" } } : {}), ...(query.queryTree ? { queryTree: query.queryTree } : {}), ...(query.complete === false ? { queryError: query.error || "检索式尚未完成" } : {}), filters: query.filters?.map(({ type, value, negated, join, quoted }) => {
      const ref = this.currentSpec?.filters?.find(filter => filter.type === type && filter.value === value)?.ref;
      return { type, value, negated, join, ...(quoted ? { quoted: true } : {}), ...(ref ? { ref } : {}) };
    }), nativeConditions: this.userAdvanced?.toJSON().conditions,
      ...(query.kind === "fulltext" ? ALL_FIELDS : {}) }, this.pane);
  }
  capture() {
    return { context: this.app.plainContext(this.win, this.pane), rowIDs: this.pane.collectionsView.getSelectedRows().map(r => r.id),
      itemIDs: this.selectedItems(true), scroll: this.view.tree?._jsWindow?.scrollOffset || 0,
      text: this.searchbox.value, advanced: this.userAdvanced, tags: this.view.collectionTreeRows?.[0]?.tags ? [...this.view.collectionTreeRows[0].tags] : [] };
  }
  applyQuery(spec, current = () => true) {
    if (spec.outlineScope) {
      const launcher = this.app.launcherFor(this.win); launcher.show("outline"); launcher.outlineContext = { type: "all" }; launcher.input.value = spec.rawText ?? spec.text; launcher.schedule(0);
      return Promise.resolve(false);
    }
    tokenize(spec.text);
    const version = ++this.queryVersion; this.version++;
    this.work = this.work.catch(error => this.app.logError(error)).then(async () => {
      if (this.closed || version !== this.queryVersion || !current()) return false;
      spec = await this.app.search.prepare(spec);
      if (this.closed || version !== this.queryVersion || !current()) return false;
      const rowIDs = spec.selectionIDs || (spec.scope.type === "all" ? this.app.search.libraries().filter(lib => lib.type !== "feed").map(lib => `L${lib.libraryID}`)
        : spec.scope.type === "collection" ? [`C${Zotero.Collections.getIDFromLibraryAndKey(spec.scope.libraryID, spec.scope.collectionKey)}`]
        : spec.scope.type === "search" ? [`S${Zotero.Searches.getIDFromLibraryAndKey(spec.scope.libraryID, spec.scope.searchKey)}`]
        : [`L${spec.scope.libraryID || this.context.libraryID}`]);
      const selected = this.pane.collectionsView.getSelectedRows().map(row => row.id);
      const origin = this.origin || this.capture();
      if (selected.sort().join() !== [...rowIDs].sort().join()) {
        if (spec.selectionIDs) return false;
        this.selectingRows = [...rowIDs].sort().join();
        try { if (!await this.selectRows(rowIDs, version, current)) return false; }
        finally { this.selectingRows = null; }
      }
      if (version !== this.queryVersion || this.closed || !current()) return false;
      if (this.pane._quickSearchIsQuery) this.pane._quickSearchIsQuery = false;
      this.origin = origin;
      this.releaseRows(); this.currentSpec = structuredClone(spec); this.active = true; this.evidence.clear();
      // The native folder scope follows a separate global recursion setting; use this query's scope.
      for (const row of this.view.collectionTreeRows) {
        // A restored tab can still have Zotero's earlier plain-text filter.
        if (row.searchText) row.setSearch("");
        if (spec.selectionIDs) continue;
        patch(row, "getSearchObject", original => async (options = {}) => {
          if (options.unfiltered || !this.active) return original.call(row, options);
          const prepared = await this.app.search.prepare(this.currentSpec);
          const search = this.app.search.buildSearch(prepared, row.ref.libraryID);
          search.libraryID = row.ref.libraryID;
          for (const tag of row.tags || []) search.addCondition("tag", "is", tag);
          return search;
        }, this.rowCleanups);
      }
      this.searchbox.value = spec.rawText ?? spec.text;
      this.scope.value = spec.scope.type === "all" ? "all" : ["collection", "search"].includes(spec.scope.type) ? "local" : "library";
      await this.baseFilter("advanced-search", this.app.search.buildSearch(spec, this.view.collectionTreeRows[0]?.ref.libraryID));
      if (version !== this.queryVersion || this.closed) return false;
      // noRecurse: selecting an item outside the new results would silently
      // clear the quick search, advanced conditions and selected tags.
      if (origin.itemIDs?.length) await this.view.selectItems(origin.itemIDs, true, true);
      if (version !== this.queryVersion || this.closed) return false;
      if (spec.scope.type === "collection" || spec.scope.type === "search") this.view.tree?._jsWindow?.scrollTo(this.origin.scroll);
      this.refreshDisplay(); this.app.releaseOutlineSearch?.(); return true;
    });
    return this.work;
  }
  async selectRows(ids, version = this.queryVersion, current = () => true) {
    for (const id of ids) {
      if (id.startsWith("L")) await this.pane.collectionsView.expandLibrary(Number(id.slice(1)));
      else if (id.startsWith("C")) await this.pane.collectionsView.expandToCollection(Number(id.slice(1)));
      if (this.closed || version !== this.queryVersion || !current()) return false;
    }
    // Native selectByID keeps a multi-selection when the target row is already selected.
    if (this.pane.collectionsView.restoreSelection && (ids.length > 1 || this.pane.collectionsView.getSelectedRows().length > 1)) {
      await this.pane.collectionsView.restoreSelection(ids);
    } else if (ids.length === 1 && this.pane.collectionsView.getSelectedRows().length <= 1) {
      await this.pane.collectionsView.selectByID(ids[0]);
    } else {
      const tree = this.pane.collectionsView, selection = tree.selection, suppressed = selection.selectEventsSuppressed;
      const indexes = ids.map(id => tree.getRowIndexByID(id));
      if (!indexes.length || indexes.includes(false)) return false;
      const changed = !suppressed && tree.waitForSelect?.();
      selection.selectEventsSuppressed = true;
      try {
        selection.clearSelection();
        for (const index of indexes) selection.toggleSelect(index);
        selection.focused = selection.pivot = indexes[0];
      } finally { selection.selectEventsSuppressed = suppressed; }
      if (!suppressed) await (changed || tree._onSelectionChange());
    }
    const selected = this.pane.collectionsView.getSelectedRows().map(row => row.id);
    return ids.length === selected.length && ids.every(id => selected.includes(id));
  }
  releaseRows() { for (const cleanup of this.rowCleanups.splice(0).reverse()) cleanup(); }
  cellTerms(field, item) {
    const spec = this.currentSpec;
    if (!spec) return [];
    if (this.highlight?.spec !== spec) {
      const terms = new Map(), creators = new Map(); let words = [];
      const evidence = queryEvidenceSpec(spec);
      try { words = tokenize(evidence.text); } catch {}
      for (const condition of evidence.nativeConditions || []) if (["contains", "is", "beginsWith"].includes(condition.operator) && condition.value) {
        if (["creator", "author", "editor", "bookAuthor"].includes(condition.condition)) {
          if (!creators.has(condition.condition)) creators.set(condition.condition, { exact: new Set(), other: [] });
          const group = creators.get(condition.condition);
          if (condition.operator === "is") group.exact.add(normalize(condition.value)); else group.other.push(condition);
        } else {
          const actual = condition.condition === "year" ? "date" : condition.condition;
          if (!terms.has(actual)) terms.set(actual, []); terms.get(actual).push(condition.value);
        }
      }
      const names = new Set((evidence.resolvedFilters || []).filter(filter => filter.type === "author" && !filter.negated).flatMap(filter => filter.matches.map(match => normalize(match.name))));
      this.highlight = { spec, words, terms, creators, names };
    }
    let actual = ({ firstCreator: "creator", year: "date" })[field] || field;
    const fieldID = item?.itemTypeID && !["creator", "date"].includes(actual) && Zotero.ItemFields?.getID(actual);
    const baseID = fieldID && Zotero.ItemFields.getBaseIDFromTypeAndField(item?.itemTypeID, fieldID);
    if (baseID) actual = Zotero.ItemFields.getName(baseID);
    const terms = [...(spec.fields?.includes(actual) ? this.highlight.words : []), ...(this.highlight.terms.get(actual) || [])];
    if (actual === "creator") for (const creator of item?.getCreators?.() || []) {
      const name = normalize([creator.firstName, creator.lastName].filter(Boolean).join(" "));
      if (this.highlight.names.has(name) || [...this.highlight.creators].some(([role, group]) => (role === "creator"
        || creator.creatorType === role || creator.creatorTypeID === Zotero.CreatorTypes.getID(role)) && (group.exact.has(name)
        || group.other.some(condition => condition.operator === "contains" ? name.includes(normalize(condition.value)) : name.startsWith(normalize(condition.value)))))) terms.push(creator.firstName, creator.lastName);
    }
    return terms.filter(Boolean);
  }
  readNativeSpec() {
    if (this.active) return;
    if (this.view.collectionTreeRows?.some(row => row.isFeedsOrFeed?.())) { this.currentSpec = null; return; }
    const row = this.view.collectionTreeRows?.[0];
    const extended = row?.isSearch?.() && this.app.savedQueries?.spec(row.ref);
    if (extended) { this.currentSpec = extended; return; }
    const conditions = row?.advancedSearch?.toJSON().conditions || (row?.isSearch?.() ? row.ref.toJSON().conditions : undefined);
    this.currentSpec = row?.searchText || conditions?.length ? this.app.makeSpec(this.win, { text: row.searchText || "", nativeConditions: conditions }, this.pane) : null;
  }
  refreshDisplay() {
    if (this.closed) return;
    this.details.hidden = !this.currentSpec;
    this.view.tree?.invalidate();
    if (this.details.open) this.updateDetails();
    this.updateSidebar();
  }
  invalidate() { this.version++; this.evidence.clear(); this.updateDetails(); this.updateSidebar(); this.view.tree?.invalidate(); }
  async updateSidebar() {
    if (!this.sidebar || this.closed) return;
    const request = this.sidebarRevision = (this.sidebarRevision || 0) + 1, item = this.selectedItems()[0];
    this.sidebar.set(null);
    if (!this.currentSpec || !item) return;
    try {
      const [data, entries] = await Promise.all([this.app.search.getMetadata(item), this.itemEvidence(item)]);
      if (!this.closed && request === this.sidebarRevision && item.id === this.selectedItems()[0]?.id) this.sidebar.set({ ...data, itemID: item.id, itemTypeID: item.itemTypeID }, entries.filter(entry => entry.sourceItemID === item.id));
    } catch (error) { this.app.logError(error); }
  }
  async itemEvidence(item) {
    const spec = this.currentSpec;
    if (!spec || !item?.id) return [];
    if (!this.evidence.has(item.id)) {
      const pending = this.app.search.evidenceForItem(item, spec).catch(error => { this.app.logError(error); return []; });
      this.evidence.set(item.id, pending);
    }
    return this.evidence.get(item.id);
  }
  async updateDetails() {
    if (this.closed || !this.details.open || !this.currentSpec) return;
    const item = this.selectedItems()[0], version = this.version;
    this.detailBody.replaceChildren(h(this.doc, "p", { l10n: { text: item ? "正在读取匹配详情…" : "选中一条文献查看匹配依据与全部文件夹位置" } }));
    if (!item) return;
    const [entries, location] = await Promise.all([this.itemEvidence(item), this.app.locations.get(item)]);
    if (this.closed || version !== this.version || this.selectedItems()[0]?.id !== item.id) return;
    const open = target => this.app.openChild(target, this.win, () => !this.closed && version === this.version && this.selectedItems()[0]?.id === item.id)
      .catch(error => { if (!this.closed) this.pane.setItemsPaneMessage(error.message); });
    this.detailBody.replaceChildren(...entries.map(entry => entry.target ? childButton(this.doc, entry, open) : evidenceNode(this.doc, entry)));
    if (!entries.length) this.detailBody.append(h(this.doc, "p", { l10n: { text: "满足当前高级条件或检索范围" } }));
    const paths = h(this.doc, "div", { class: "qs-preview-locations" });
    this.detailBody.append(paths);
    if (location.status === "ready") {
      for (const path of location.locations) paths.append(h(this.doc, "button", { type: "button", class: "qs-path", text: path.path, title: path.path,
        onclick: () => this.app.openItem({ itemID: item.id, win: this.win }, { locate: true, location: path }).catch(error => this.app.logError(error)) }));
      if (!location.locations.length) paths.textContent = t("{library} · 未归入文件夹", { library: location.libraryName });
    } else paths.textContent = t("位置暂不可用 · {error}", { error: location.error });
  }
  async destroy(restore = true) {
    if (this.closed) return;
    this.closed = true; this.version++; this.queryVersion++;
    const wasActive = this.active;
    this.active = false; this.releaseRows();
    for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
    this.details?.remove(); this.evidence.clear();
    this.sidebar?.destroy();
    if (!restore) return;
    await this.work.catch(() => {});
    if (wasActive && !this.win.closed && this.pane.loaded !== false) {
      await this.baseFilter("advanced-search", this.userAdvanced || null).catch(error => this.app.logError(error));
      await this.baseFilter("search", this.searchbox.value).catch(error => this.app.logError(error));
      this.view.tree?.invalidate();
    }
  }
}

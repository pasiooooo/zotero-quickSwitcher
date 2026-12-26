// SPDX-License-Identifier: AGPL-3.0-or-later
import { Prefs, renderPreferences, DEFAULTS } from "./prefs.mjs";
import { SearchService } from "./search.mjs";
import { usesMissingPDF } from "./inline-query.mjs";
import { libraryInfo, orderTabs, tabDescription, tabKind, windowContexts } from "./window-tabs.mjs";
import { Workspaces, libraryStateWithQuery } from "./workspaces.mjs";
import { LocationService } from "./locations.mjs";
import { DirectoryCounts } from "./directory-counts.mjs";
import { OutlineService } from "./outline.mjs";
import { Launcher } from "./launcher.mjs";
import { NativeAdapter, patch } from "./native.mjs";
import { SearchTreeAdapter, installSearchMenu } from "./tree.mjs";
import { LayoutStore } from "./layout.mjs";
import { SavedQueryAdapter, savedQueryConditions, encodeSavedSpec } from "./saved-queries.mjs";
import { ConfigStore } from "./config.mjs";
import { WebDAVSync } from "./webdav.mjs";
import { installWindowKeys } from "./window-keys.mjs";
import { tokenize, normalize, libraryKey, loadedItems, topItem, switchMatches } from "./core.mjs";
import { initialPDFPage, localPDF } from "./pdf-preview.mjs";
import { itemWebURL } from "./item-actions.mjs";
import { CommandService } from "./commands.mjs";
import { ClipboardService } from "./clipboard.mjs";
import { GlobalHotkey, globalWindowBounds, windowLoad, keepGlobalWindowOnTop } from "./global-hotkey.mjs";
import { installStyle } from "./dom.mjs";
import { filterMatches } from "./filter-match.mjs";
import { savedSearchLocations } from "./location-tree.mjs";
import { t, localize, refreshTranslations } from "./i18n.mjs";
import { bindAddonDescription } from "./addon-description.mjs";

class Application {
  constructor(data) {
    this.data = data; this.windows = new Map(); this.stopped = false;
    this.tabVisits = new WeakMap(); this.readerVisits = new WeakMap(); this.recentReads = new Map(); this.visitSequence = 0;
    this.pendingWindows = new Map();
    this.tabHandles = new WeakMap();
    this.windowNumbers = new WeakMap(); this.windowSequence = 0;
    this.prefs = new Prefs(name => this.preferenceChanged(name), entries => this.config?.changed(entries).catch(error => {
      this.logError(error); this.sync?.say("pending", "配置保存失败，等待重试"); this.sync?.schedule();
    }));
    this.search = new SearchService(this.prefs, { onInvalidate: (type, ids) => this.invalidate(type, ids), directories: () => this.directoryRows(null), tabs: () => this.tabRows(null),
      outlines: spec => this.outline.search("", spec.outlineSource || { type: "all" }, { owner: this.search, win: this.mainWindowFor(null) || [...this.windows.keys()].find(win => !win.closed), onUpdate: () => {
        this.search.filterGeneration++; this.invalidate();
        for (const { native } of this.libraryViews()) if (native?.active && native.currentSpec?.filters?.some(filter => filter.type === "outline")) native.applyQuery(native.currentSpec).catch(error => this.logError(error));
      } }) });
    this.locations = new LocationService({ onInvalidate: () => this.invalidate() });
    this.directoryCounts = new DirectoryCounts({ onInvalidate: () => this.invalidate() });
    this.outline = new OutlineService({ metadata: item => this.search.result(item, this.makeSpec(null), []), onInvalidate: () => this.invalidate(), onError: error => this.logError(error) });
    this.layout = new LayoutStore({ prefs: this.prefs, onChange: () => this.layoutChanged() });
    this.commands = new CommandService(this);
    this.workspaces = new Workspaces(this);
    this.clipboard = new ClipboardService(this.prefs);
    this.hotkey = new GlobalHotkey(); this.hotkeyError = "";
  }
  async init() {
    await this.layout.init();
    await this.workspaces.init();
    this.savedQueries = new SavedQueryAdapter(this).init();
    await this.outline.init();
    this.config = await new ConfigStore({ prefs: this.prefs, deviceID: this.layout.deviceID,
      onChange: () => this.sync?.schedule(), onApplied: () => this.refreshPreferences() }).init();
    try {
      const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
      const addon = await AddonManager.getAddonByID(this.data.id);
      if (this.stopped) return;
      this.addonDescription = bindAddonDescription(addon);
      this.addonDescription?.refresh();
    } catch (error) { this.logError(error); }
    this.paneID = await Zotero.PreferencePanes.register({ pluginID: this.data.id, id: "quickswitcher-preferences",
      label: "Zotero Quick Switcher", image: "chrome://quickswitcher/content/icon.svg", src: "chrome://quickswitcher/content/preferences.xhtml",
      scripts: ["chrome://quickswitcher/content/preferences.js"], defaultXUL: true });
    this.sync = new WebDAVSync({ prefs: this.prefs, layout: this.layout, config: this.config, onStatus: () => this.updateSyncStatus() });
    await this.sync.start();
    this.windowListener = {
      onOpenWindow: xulWindow => this.watchWindow(xulWindow.docShell.domWindow),
      onCloseWindow: xulWindow => this.unregisterWindow(xulWindow.docShell.domWindow).catch(error => this.logError(error)),
      onWindowTitleChange() {},
    };
    Services.wm.addListener(this.windowListener);
    for (const win of Zotero.getMainWindows()) await this.registerWindow(win);
    for (const win of Services.wm.getEnumerator("zotero:reader")) await this.registerWindow(win);
    this.restartHotkey();
    this.clipboard.start();
    return this;
  }
  logError(error) { Zotero.logError(error instanceof Error || error?.message ? error : new Error(String(error ?? "Quick Switcher operation failed"))); }
  restartHotkey() {
    const shortcut = this.prefs.get("globalShortcut");
    const revision = this.hotkeyRevision = (this.hotkeyRevision || 0) + 1;
    let failed = false;
    const status = error => {
      if (this.stopped || this.hotkeyRevision !== revision || this.prefs.get("globalShortcut") !== shortcut || !error && failed) return;
      if (error) failed = true;
      if (error) this.logError(error);
      const message = !error ? "" : [1409, -9878].includes(error.code) ? t("全局快捷键 {shortcut} 已被其他程序占用", { shortcut }) : t("全局快捷键注册失败：{message}", { message: error.message });
      this.hotkeyError = message;
      for (const win of Services.wm.getEnumerator(null)) for (const node of win.document.querySelectorAll(".qs-hotkey-state")) node.textContent = message;
    };
    // Also track the last external app for citation rules when the system-wide chord is disabled.
    const started = Zotero.isWin || Zotero.isMac ? this.hotkey.start(shortcut, (screen, sourceApp) => this.globalSearch(screen, sourceApp).catch(error => this.logError(error)), status) : this.hotkey.stop();
    return started.then(() => status(), status);
  }
  async globalSearch(screen, sourceApp = this.hotkey.sourceApp) {
    if (this.stopped) return;
    if (!this.globalWindow || this.globalWindow.closed) {
      const chrome = Ci.nsIWebBrowserChrome;
      const owner = Cc["@mozilla.org/appshell/appShellService;1"].getService(Ci.nsIAppShellService).createTopLevelWindow(null,
        Services.io.newURI("chrome://quickswitcher/content/global.xhtml"), chrome.CHROME_OPENAS_CHROME | chrome.CHROME_WINDOW_RESIZE | chrome.CHROME_SUPPRESS_ANIMATION, 1, 1);
      const win = this.globalWindow = owner.docShell.domWindow;
      win.docShell.treeOwner.QueryInterface(Ci.nsIInterfaceRequestor).getInterface(Ci.nsIBaseWindow).visibility = false;
      const wait = this.globalWindowWait = windowLoad(win);
      const closed = () => {
        wait.cancel();
        if (this.globalWindow === win) this.globalWindow = null;
        if (this.globalWindowWait === wait) { this.globalWindowWait = null; this.globalWindowPromise = null; }
      };
      win.addEventListener("DOMWindowClose", closed, { once: true });
      win.addEventListener("unload", () => { if (win.closed) closed(); }, { once: true });
      this.globalWindowPromise = wait.promise.finally(() => { if (this.globalWindowWait === wait) { this.globalWindowWait = null; this.globalWindowPromise = null; } });
    }
    const win = this.globalWindowPromise ? await this.globalWindowPromise : this.globalWindow;
    if (this.stopped || !win || win.closed) return;
    await this.registerWindow(win);
    if (this.stopped || win.closed) return;
    const launcher = this.launcherFor(win);
    if (!launcher || launcher.composing) return;
    const entry = this.windows.get(win);
    const releaseTopmost = () => {
      const cleanup = entry.topmostCleanup;
      entry.topmostCleanup = null;
      cleanup?.();
    };
    releaseTopmost();
    if (!entry.topmostRegistered) { entry.topmostRegistered = true; entry.cleanups.push(releaseTopmost); }
    if (!screen) {
      const scale = win.devicePixelRatio || 1, current = win.screen;
      screen = { left: current.availLeft * scale, top: current.availTop * scale, width: current.availWidth * scale, height: current.availHeight * scale };
    }
    const bounds = globalWindowBounds(screen, this.prefs.get("width"), this.prefs.get("height"));
    const native = win.docShell.treeOwner.QueryInterface(Ci.nsIInterfaceRequestor).getInterface(Ci.nsIBaseWindow);
    native.setPositionAndSize(bounds.left, bounds.top, bounds.width, bounds.height, true);
    launcher.root.classList.add("qs-global");
    launcher.onHide = () => { releaseTopmost(); native.visibility = false; };
    launcher.onRequestWindowFocus = () => {
      releaseTopmost();
      if (!Zotero.isWin) Zotero.Utilities.Internal.activate(win);
      try { entry.topmostCleanup = keepGlobalWindowOnTop(win, { onError: error => this.logError(error) }); }
      catch (error) { this.logError(error); entry.topmostCleanup = null; win.focus(); }
    };
    launcher.show("items", false, sourceApp);
    native.visibility = true;
    launcher.onRequestWindowFocus();
    launcher.input.focus();
  }
  mainWindowFor(win) { return win?.ZoteroPane && !win.closed ? win : Zotero.getMainWindow(); }
  plainContext(win, view) {
    const pane = view || this.mainWindowFor(win)?.ZoteroPane, row = pane?.collectionsView?.selectedTreeRow;
    let readerLibraryID;
    const reader = !view && this.outline.context(win).reader;
    if (reader?.itemID) { try { readerLibraryID = Zotero.Items.getLibraryAndKeyFromID(reader.itemID).libraryID; } catch { /* The reader's item may have been removed. */ } }
    let libraryID = readerLibraryID || pane?.collectionsView?.getSelectedLibraryIDs?.()[0] || pane?.getSelectedLibraryIDs?.()[0] || Zotero.Libraries.userLibraryID;
    if (!["user", "group", "feed"].includes(Zotero.Libraries.get(libraryID)?.libraryType)) libraryID = Zotero.Libraries.userLibraryID;
    const lib = Zotero.Libraries.get(libraryID);
    const sameLibrary = row?.ref?.libraryID === libraryID;
    return { libraryID, libraryName: lib.name, collectionKey: sameLibrary && row?.isCollection?.() ? row.ref.key : undefined,
      collectionName: sameLibrary && row?.isCollection?.() ? row.ref.name : undefined, searchKey: sameLibrary && row?.isSearch?.() ? row.ref.key : undefined,
      searchName: sameLibrary && row?.isSearch?.() ? row.ref.name : undefined };
  }
  directoryContext(win) { return this.plainContext(this.mainWindowFor(win) || win); }
  context(win) { return this.outline.context(win).reader ? this.plainContext(win) : this.nativeFor(win)?.origin?.context || this.plainContext(win); }
  makeSpec(win, overrides = {}, view) { return this.search.makeQuery(win, overrides, view); }
  launcherFor(win) { return this.windows.get(win || Zotero.getMainWindow())?.launcher; }
  *libraryViews() {
    for (const entry of this.windows.values()) yield* entry.views.values();
  }
  viewFor(win) {
    win ||= Zotero.getMainWindow();
    const pane = win?.ZoteroPane;
    return this.windows.get(win)?.views.get(pane?.libraryView || pane);
  }
  nativeFor(win) { return this.viewFor(win)?.native; }
  resultTargets() {
    const choices = [];
    const contexts = windowContexts(this.mainWindows());
    for (const [win, { label, home, info }] of contexts) {
      const prefix = contexts.size > 1 ? label : "";
      for (const tab of win.Zotero_Tabs._tabs) {
        if (tabKind(win, tab) !== "library") continue;
        const { title, detail } = home === tab ? info : libraryInfo(win, tab);
        choices.push({ title: [prefix, (!prefix || home !== tab) && title, detail].filter(Boolean).join(" · "),
          target: { type: "existing", win, tabID: tab.id, handle: this.tabHandle(tab) } });
      }
      choices.push({ title: [prefix, t("新建文库标签页")].filter(Boolean).join(" · "), target: { type: "tab", win } });
    }
    return choices;
  }
  async resultsTarget(owner, target, spec, current) {
    const row = spec.scope.type === "collection" ? "C" + Zotero.Collections.getIDFromLibraryAndKey(spec.scope.libraryID, spec.scope.collectionKey)
      : spec.scope.type === "search" ? "S" + Zotero.Searches.getIDFromLibraryAndKey(spec.scope.libraryID, spec.scope.searchKey)
      : "L" + (spec.scope.libraryID || Zotero.Libraries.userLibraryID);
    return this.libraryTarget(owner, target, [{ state: { collections: [row], focusedCollection: row } }], current);
  }
  async libraryTarget(owner, target, [first, ...others], current) {
    if (!current()) return;
    let main = target.win || this.mainWindowFor(owner), tabID;
    if (target.type === "window") {
      main = Zotero.openMainWindow({ libraryTabState: first.state, otherLibraryTabs: others });
      const deadline = Date.now() + 15000;
      while (current() && !main.closed && !this.stopped && Date.now() < deadline && !main.Zotero_Tabs?.selectedIsLibrary) {
        await Zotero.Promise.delay(25);
      }
      if (!current() || this.stopped) return;
      if (main.closed || !main.Zotero_Tabs?.selectedIsLibrary) throw new Error(t("主窗口未能准备就绪，请重试"));
      tabID = main.Zotero_Tabs.selectedID;
    } else if (target.type === "existing") {
      const resolved = this.resolveTab(target);
      if (tabKind(resolved.win, resolved.tab) !== "library") throw new Error(t("标签页已关闭，请重新检索"));
      main = resolved.win; tabID = resolved.tab.id;
      main.Zotero_Tabs.select(tabID);
    } else {
      if (!main || main.closed || !main.Zotero_Tabs?.addLibraryTab) throw new Error(t("主窗口已关闭，请重试"));
      tabID = main.Zotero_Tabs.addLibraryTab(first);
      for (const tab of others) main.Zotero_Tabs.addLibraryTab({ ...tab, select: false });
    }
    const valid = () => current() && !this.stopped && !main.closed && main.Zotero_Tabs.selectedID === tabID;
    if (!valid()) return;
    const view = await main.ZoteroPane.waitForLibraryView(tabID);
    if (!valid() || !view) return;
    await this.registerLibraryView(main, view);
    const native = this.windows.get(main)?.views.get(view)?.native;
    if (valid() && !native?.closed && native?.pane === view) return { main, native, valid };
  }
  async ensureMainWindow(win, current = () => true) {
    if (!current()) return null;
    if (this.stopped) throw new Error(t("启动器已停用"));
    let main = this.mainWindowFor(win);
    if (!main) Zotero.openMainWindow();
    const deadline = Date.now() + 15000;
    while (!this.stopped && current() && Date.now() < deadline) {
      main ||= Zotero.getMainWindow();
      if (main?.closed) break;
      const pane = main?.ZoteroPane, tabs = main?.Zotero_Tabs;
      if (pane && tabs) {
        // A Zotero 11 reader-only window has no library. Create a tab only
        // for an action that actually needs a library, never at startup.
        if (pane.libraryViews && !pane.libraryView && !tabs.selectedIsLibrary) tabs.selectLibraryTab();
        const view = tabs.selectedIsLibrary && pane.getLibraryView ? pane.getLibraryView(tabs.selectedID) : pane.libraryView || pane;
        if (view?.itemsView?.waitForLoad && view.collectionsView?.waitForLoad && view.loaded !== false) {
          await this.registerWindow(main);
          if (!current()) return null;
          await this.registerLibraryView(main, view);
          if (!this.stopped && !main.closed && this.nativeFor(main)?.pane === view) return main;
          break;
        }
      }
      await Zotero.Promise.delay(25);
    }
    if (!current()) return null;
    throw new Error(t("主窗口未能准备就绪，请重试"));
  }
  watchWindow(win) {
    if (this.stopped || this.pendingWindows.has(win)) return;
    const loaded = event => {
      if (event && event.target !== win.document) return;
      win.removeEventListener("load", loaded); this.pendingWindows.delete(win);
      if (!this.stopped && !win.closed && win.document.documentElement.getAttribute("windowtype") === "zotero:reader") {
        this.registerWindow(win).catch(error => this.logError(error));
      }
    };
    if (win.document.readyState === "complete" && win.document.documentElement?.getAttribute("windowtype") === "zotero:reader") loaded();
    else { this.pendingWindows.set(win, loaded); win.addEventListener("load", loaded); }
  }
  async registerWindow(win) {
    if (this.stopped || !win || win.closed) return;
    this.windowNumber(win);
    if (this.windows.has(win)) return this.windows.get(win).ready;
    const entry = { cleanups: [], views: new Map() }; this.windows.set(win, entry);
    entry.ready = (async () => {
      const main = !!win.ZoteroPane || win.document.documentElement?.getAttribute("windowtype") === "navigator:browser";
      entry.launcher = new Launcher(win, this);
      if (main) {
        installSearchMenu(win, this, entry.cleanups);
        const tabs = win.Zotero_Tabs;
        const transfer = tabs.tabHooks?.transfer;
        if (typeof transfer?.library === "function") {
          patch(transfer, "library", original => tab => {
            const moved = original.call(transfer, tab);
            const state = moved?.data?.state;
            const native = entry.views.get(win.ZoteroPane.getLibraryView(tab.id))?.native;
            const spec = native?.active && native.currentSpec;
            if (!state || !spec || state.quickSearch !== (spec.rawText ?? spec.text)) return moved;
            return { ...moved, data: { ...moved.data, state: libraryStateWithQuery(state, spec) } };
          }, entry.cleanups);
        }
        if (typeof tabs.moveToWindow === "function") {
          patch(tabs, "moveToWindow", original => async (id, target, ...args) => {
            const from = tabs._tabs.find(tab => tab.id === id);
            const nextID = await original.call(tabs, id, target, ...args);
            const dest = nextID && !target.closed && target.Zotero_Tabs?._tabs.find(tab => tab.id === nextID);
            // A move recreates the tab, even if the reader itself survived.
            // Follow its identity, never an attachment that may have copies.
            if (from && dest) this.tabHandles.set(dest, this.tabHandle(from));
            return nextID;
          }, entry.cleanups);
        }
        patch(tabs, "showTabsMenu", original => (visible, button) => {
          if (visible === false) return original.call(tabs, visible, button);
          if (entry.launcher.isOpen && entry.launcher.switchMode === "tabs") entry.launcher.hide(); else entry.launcher.showSwitch("tabs");
        }, entry.cleanups);
        patch(tabs, "select", original => (...args) => {
          const result = original.apply(tabs, args);
          this.recordTabVisit(win);
          return result;
        }, entry.cleanups);
        const revealKeyUp = event => { if (["Control", "Alt"].includes(event.key)) entry.reveal?.refresh(); };
        win.addEventListener("keyup", revealKeyUp);
        entry.cleanups.push(() => win.removeEventListener("keyup", revealKeyUp));
      }
      const show = (mode, advanced = false) => { if (entry.launcher.composing) return false; entry.launcher.show(mode, advanced); };
      entry.keys = installWindowKeys(win, this.prefs, { items: () => show("items"), advanced: () => show("items", true),
        workspaces: this.mainWindowFor(win)?.Zotero_Tabs?.addLibraryTab && (() => {
          if (entry.launcher.composing) return false;
          entry.launcher.showWorkspaces();
        }),
        tabs: () => entry.launcher.composing ? false : entry.launcher.showSwitch("tabs"), outline: () => entry.launcher.composing ? false : entry.launcher.showSwitch("outline"),
        directories: () => entry.launcher.composing ? false : entry.launcher.showSwitch("directories"), commands: () => entry.launcher.composing ? false : entry.launcher.showSwitch("commands") });
      const focus = () => { this.sync.schedule(); this.recordTabVisit(win); };
      win.addEventListener("focus", focus);
      entry.cleanups.push(() => win.removeEventListener("focus", focus));
      if (main) {
        const pane = win.ZoteroPane;
        // Enumerate existing tabs on installation or re-enable. New tabs
        // arrive separately through onLibraryViewLoad.
        const views = pane.libraryViews || [pane];
        await Promise.all(views.filter(view => view.loaded !== false).map(view => this.registerLibraryView(win, view)));
      }
    })();
    try { await entry.ready; } catch (error) { await this.unregisterWindow(win); throw error; }
  }
  async registerLibraryView(win, pane) {
    if (!pane || pane.loaded === false || this.stopped || win.closed) return;
    if (!this.windows.has(win)) await this.registerWindow(win);
    const entry = this.windows.get(win);
    if (!entry || entry.removed || pane.loaded === false || this.stopped || win.closed) return;
    if (entry.views.has(pane)) return entry.views.get(pane).ready;
    const state = {};
    entry.views.set(pane, state);
    const cancelled = new Promise(resolve => { state.cancel = resolve; });
    const current = () => !this.stopped && !entry.removed && !win.closed && pane.loaded !== false && entry.views.get(pane) === state;
    state.ready = (async () => {
      // The hook runs immediately before Zotero starts restoring a library tab.
      // Let restoration finish before rebuilding or selecting any tree rows.
      await Promise.resolve();
      if (!current()) return;
      if (pane.waitForLibraryTabState) await Promise.race([pane.waitForLibraryTabState(), cancelled]);
      while (current() && (!pane.itemsView?.waitForLoad || !pane.collectionsView?.waitForLoad)) {
        await Promise.race([Zotero.Promise.delay(25), cancelled]);
      }
      if (!current()) return;
      await Promise.race([Promise.all([pane.collectionsView.waitForLoad(), pane.itemsView.waitForLoad()]), cancelled]);
      if (!current()) return;
      state.native = new NativeAdapter(win, this, pane);
      await state.native.init();
      if (!current()) return;
      state.tree = new SearchTreeAdapter(win, this, state.native);
      await state.tree.init();
      if (current() && pane.waitForLibraryTabState) {
        // An unavailable restored query must not take down library navigation.
        try {
          const saved = win.Zotero_Tabs?._tabs.find(tab => tab.id === pane.tabID)?.data?.state;
          if (saved?.qsQuery) {
            const query = saved.qsQuery;
            delete saved.qsQuery;
            await state.native.applyQuery(query, current);
          } else await state.native.restoreSearch();
        }
        catch (error) { if (current()) this.logError(error); }
      }
    })();
    try { await state.ready; }
    catch (error) {
      if (!current()) return;
      await this.unregisterLibraryView(win, pane);
      throw error;
    }
  }
  async unregisterLibraryView(win, pane, restore = false) {
    const entry = this.windows.get(win), state = entry?.views.get(pane);
    if (!state) return;
    entry.views.delete(pane); state.cancel();
    const reveal = entry.reveal?.view === pane.collectionsView ? entry.reveal?.cancel() : null;
    // On disable, restore the filter before rebuilding the collection tree.
    // On tab close, both sets of hooks must come off synchronously.
    const native = state.native?.destroy(restore);
    const tree = restore ? Promise.resolve(native).finally(() => state.tree?.destroy(true)) : state.tree?.destroy(false);
    await Promise.all([native, tree, reveal]);
    this.releaseOutlineSearch();
  }
  async unregisterWindow(win, restore = false) {
    const pending = this.pendingWindows.get(win);
    if (pending) { win.removeEventListener("load", pending); this.pendingWindows.delete(win); }
    const entry = this.windows.get(win); if (!entry) return;
    if (entry.removed) return entry.closing;
    entry.removed = true;
    entry.closing = Promise.all([...entry.views.keys()].map(pane => this.unregisterLibraryView(win, pane, restore)));
    await entry.closing;
    this.windows.delete(win);
    for (const cleanup of entry.cleanups.splice(0).reverse()) cleanup();
    entry.keys?.destroy(); if (entry.launcher) entry.launcher.onHide = null;
    entry.launcher?.destroy();
    this.commands?.dispose(win);
    win.document.getElementById("qs-style")?.remove();
  }
  invalidate(type, ids) {
    this.savedQueries?.refresh();
    for (const { native } of this.libraryViews()) native?.invalidate();
    for (const entry of this.windows.values()) {
      if (type === "file") entry.launcher?.pdfPreview?.invalidate(ids);
      if (entry.launcher?.isOpen) entry.launcher.schedule(90, entry.launcher.mode === "outline");
    }
  }
  releaseOutlineSearch() {
    if (![...this.windows.values()].some(entry => entry.launcher?.isOpen && entry.launcher.outlineContext)
      && ![...this.libraryViews()].some(({ native }) => native?.currentSpec?.filters?.some(filter => filter.type === "outline"))) this.outline.release(this.search);
  }
  layoutChanged() {
    this.savedQueries?.refresh();
    for (const { tree } of this.libraryViews()) tree?.refresh().catch(error => this.logError(error));
    for (const entry of this.windows.values()) {
      if (entry.launcher?.isOpen) entry.launcher.schedule();
    }
    this.sync?.schedule();
  }
  preferenceChanged(name) {
    if (this.stopped) return;
    if (name.startsWith("dav") || name.startsWith("sync")) this.restartSync();
    if (name === "globalShortcut") this.restartHotkey();
    if (name === "clipboardSearch") this.clipboard.start();
    if (["recentItems", "lastQuery", "lastQueryBindings", "lastQueryScopes", "queryHistory", "clock", "deviceID"].includes(name)) return;
    if (name === "language") {
      this.addonDescription?.refresh();
      this.search.metadataCache.clear();
      for (const win of Services.wm.getEnumerator(null)) refreshTranslations(win.document);
    }
    for (const [win, entry] of this.windows) {
      if (name === "clipboardSearch" && !this.prefs.get(name)) entry.launcher?.finishClipboardDraft();
      if (name.endsWith("Shortcut")) entry.keys?.refresh();
      if (name.endsWith("Prefix")) entry.launcher?.updatePrefixes();
      if (name === "language") entry.launcher?.pdfPreview?.refreshLanguage();
      installStyle(win.document, this.prefs);
      if (entry.launcher?.isOpen) entry.launcher.schedule();
    }
    for (const { native } of this.libraryViews()) {
      if (!native) continue;
      if (name.endsWith("Prefix")) native.updatePrefixes().catch(error => this.logError(error));
      if (name === "language") native.invalidate();
      if (name === "highlightColor") native.updateSidebar();
      if (["fields", "sources", "recursive"].includes(name) && native.active) {
        const spec = native.spec(native.searchbox.value);
        spec.nativeConditions = native.currentSpec?.nativeConditions;
        native.applyQuery(spec).catch(error => this.logError(error));
      }
    }
    this.refreshPreferences();
  }
  restartSync() { this.sync?.stop(); this.sync?.start().catch(error => this.logError(error)); }
  updateSyncStatus() {
    for (const win of Services.wm.getEnumerator(null)) for (const node of win.document.querySelectorAll(".qs-sync-state")) localize(node, { text: this.sync.status.message });
  }
  openPreferences() {
    const win = Zotero.Utilities.Internal.openPreferences(this.paneID);
    this.renderPreferences(win);
    return win;
  }
  renderPreferences(win) { renderPreferences(win, this); }
  refreshPreferences() {
    for (const win of Services.wm.getEnumerator(null)) {
      const root = win.document.getElementById("qs-preferences-root");
      if (root) { root.qsRefreshSettings?.(); installStyle(win.document, this.prefs); }
    }
  }
  async configFile(win, action) {
    const { FilePicker } = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
    const picker = new FilePicker();
    picker.init(win, t(action === "export" ? "导出 Quick Switcher 配置" : "导入 Quick Switcher 配置"), action === "export" ? picker.modeSave : picker.modeOpen);
    picker.appendFilter("JSON", "*.json"); picker.defaultString = "quickswitcher-config.json";
    const result = await picker.show();
    if (result === picker.returnCancel) return false;
    if (action === "export") await IOUtils.writeUTF8(picker.file, JSON.stringify(this.prefs.exportConfig(), null, 2) + "\n", { tmpPath: picker.file + ".tmp" });
    else { const bytes = await IOUtils.stat(picker.file); if (bytes.size > 256 * 1024) throw new Error(t("配置文件超过 256 KB")); this.prefs.importConfig(JSON.parse(await IOUtils.readUTF8(picker.file))); }
    return true;
  }
  async saveSearch(spec, win) {
    if (spec.scope.type === "all") throw new Error(t("请先切换到单一文库再保存搜索"));
    const dynamic = usesMissingPDF(spec.queryTree) || spec.filters?.some(filter => ["outline", "tabs"].includes(filter.type));
    const stored = dynamic && encodeSavedSpec(spec);
    const name = { value: (spec.rawText || spec.text).trim() || t("新建搜索") };
    if (!Services.prompt.prompt(win, t("保存搜索"), t("搜索名称"), name, null, {})) return false;
    if (!name.value.trim()) throw new Error(t("请输入搜索名称"));
    const prepared = await this.search.prepare(spec);
    const search = dynamic ? new Zotero.Search() : this.search.buildSearch(prepared);
    if (dynamic) { search.libraryID = spec.scope.libraryID; search.fromJSON({ conditions: savedQueryConditions }); }
    search.name = name.value.trim();
    const library = Zotero.Libraries.get(search.libraryID);
    if (!library.editable) throw new Error(t("当前文库没有保存搜索的权限"));
    await search.saveTx();
    if (dynamic) {
      try { await this.layout.saveQuery(libraryKey(search.libraryID), search.key, stored); }
      catch (error) { await Zotero.Searches.erase(search.id); throw error; }
      await Zotero.Notifier.trigger("modify", "search", [search.id]);
    }
    return search;
  }
  async createCollection(rows, win, current = () => true) {
    if (!current() || !rows.length) return false;
    const items = [...new Map((await Promise.all(rows.map(row => topItem(row.itemID)))).map(item => [item.id, item])).values()];
    if (!current()) return false;
    const libraryID = items[0].libraryID;
    let collection;
    const validate = () => {
      if (items.some(item => item.deleted)) throw new Error(t("所选条目已删除，请刷新结果"));
      if (items.some(item => item.libraryID !== libraryID) || collection && collection.libraryID !== libraryID) throw new Error(t("请先选择同一文库的文献"));
      const library = Zotero.Libraries.get(libraryID);
      if (!library?.editable || !library.isChildObjectAllowed("collection")) throw new Error(t("当前文库不允许创建或加入目录"));
      if (collection?.deleted) throw new Error(t("文件夹已删除或尚未同步"));
    };
    validate();
    const target = await this.launcherFor(win).chooseCollection(libraryID);
    if (!current() || !target) return false;
    if (target.collectionID !== undefined) {
      collection = await Zotero.Collections.getAsync(target.collectionID);
      if (!current()) return false;
      if (!collection) throw new Error(t("文件夹已删除或尚未同步"));
      validate();
    }
    const creating = !collection;
    if (creating) {
      if (typeof target.name !== "string" || !target.name.trim()) throw new Error(t("请输入目录名称"));
      collection = new Zotero.Collection(); collection.libraryID = libraryID; collection.name = target.name.trim();
    }
    if (!creating) {
      await collection.loadDataType("childItems");
      if (!current()) return false;
    }
    await Zotero.Items.loadDataTypes(items, ["collections"]);
    if (!current()) return false;
    const cancelled = new Error("Collection addition cancelled");
    try {
      await Zotero.DB.executeTransaction(async () => {
        if (!current()) throw cancelled;
        validate();
        if (creating) await collection.save();
        if (!current()) throw cancelled;
        await collection.addItems(items.map(item => item.id), { skipSelect: true });
        if (!current()) throw cancelled;
      });
    } catch (error) {
      const reloads = items.map(item => item.reload(["collections"], true));
      if (!creating) reloads.push(collection.reload(["childItems"], true));
      await Promise.allSettled(reloads);
      if (error === cancelled) return false;
      throw error;
    }
    return { count: items.length, name: collection.name, collectionID: collection.id };
  }
  async directoryRows(win, text = "") {
    const words = tokenize(text), rows = [];
    for (const library of this.search.libraries()) {
      if (library.type === "feed") {
        rows.push({ kind: "feed", libraryID: library.libraryID, key: library.key, title: library.name, path: `RSS › ${library.name}`, pathSegments: ["RSS", library.name], pathKeys: ["rss", library.key], win });
        continue;
      }
      const collectionRows = new Map();
      rows.push({ kind: "library", libraryID: library.libraryID, title: library.name, path: library.name, pathSegments: [library.name], pathKeys: [library.key], win });
      for (const collection of Zotero.Collections.getByLibrary(library.libraryID, true)) {
        if (collection.deleted) continue;
        const location = await this.locations.collectionPath(collection.id);
        const row = { kind: "collection", libraryID: collection.libraryID, collectionID: collection.id, key: collection.key,
          title: collection.name, path: location.path, pathSegments: location.pathSegments, pathKeys: location.pathKeys, win };
        rows.push(row); collectionRows.set(collection.key, row);
      }
      const searches = await Zotero.Searches.getAll(library.libraryID);
      for (const row of savedSearchLocations(searches, library, collectionRows, key => this.layout.get(library.key, key), win)) rows.push(row);
    }
    if (rows.some(row => row.kind === "feed")) rows.push({ kind: "feeds", libraryID: 0, key: "rss", title: "RSS", path: "RSS", pathSegments: ["RSS"], pathKeys: ["rss"], win });
    return rows.filter(row => words.every(word => filterMatches(`${row.title} ${row.path}`, word)));
  }
  async directoryStart(win) {
    const reader = this.outline.context(win).reader || win.reader;
    if (reader?.itemID) {
      const location = await this.locations.get(reader.itemID);
      if (location.status !== "ready") throw new Error(location.error || t("位置暂不可用"));
      return location.locations[0] ? { kind: location.locations[0].kind || "collection", libraryID: location.libraryID, key: location.locations[0].collectionKey || location.locations[0].key }
        : { kind: Zotero.Libraries.get(location.libraryID)?.libraryType === "feed" ? "feed" : "library", libraryID: location.libraryID };
    }
    const row = this.mainWindowFor(win)?.ZoteroPane.collectionsView?.selectedTreeRow;
    return row?.isCollection?.() ? { kind: "collection", libraryID: row.ref.libraryID, key: row.ref.key }
      : row?.isSearch?.() ? { kind: "search", libraryID: row.ref.libraryID, key: row.ref.key }
        : row?.id === "F1" ? { kind: "feeds", libraryID: 0 } : row?.ref?.libraryID ? { kind: Zotero.Libraries.get(row.ref.libraryID)?.libraryType === "feed" ? "feed" : "library", libraryID: row.ref.libraryID } : null;
  }
  async parentDirectory(row) {
    if (row.kind === "feeds") return row;
    if (row.kind === "feed") return { kind: "feeds", libraryID: 0, win: row.win };
    let parentKey;
    if (row.kind === "collection") {
      const collection = await Zotero.Collections.getAsync(row.collectionID || Zotero.Collections.getIDFromLibraryAndKey(row.libraryID, row.key));
      if (!collection || collection.deleted) throw new Error(t("文件夹已删除或尚未同步"));
      parentKey = collection.parentID && (await Zotero.Collections.getAsync(collection.parentID))?.key;
    } else if (row.kind === "search") {
      if (row.parentSearchKey) return { kind: "search", libraryID: row.libraryID, key: row.parentSearchKey, win: row.win };
      parentKey = row.parentCollectionKey;
    }
    return parentKey ? { kind: "collection", libraryID: row.libraryID, key: parentKey, win: row.win } : { kind: "library", libraryID: row.libraryID, win: row.win };
  }
  async directoryItems(row, limit) {
    const scope = row.kind === "collection" ? { type: "collection", libraryID: row.libraryID, collectionKey: row.key, recursive: this.prefs.get("recursive") }
      : row.kind === "search" ? { type: "search", libraryID: row.libraryID, searchKey: row.key } : { type: "library", libraryID: row.libraryID };
    if (row.kind === "feeds") {
      const results = await Promise.all(this.search.libraries().filter(library => library.type === "feed").map(library => this.directoryItems({ kind: "feed", libraryID: library.libraryID }, limit)));
      const itemIDs = results.flatMap(result => result.itemIDs);
      return { results: results.flatMap(result => result.results).slice(0, limit), itemIDs, total: itemIDs.length };
    }
    return this.search.search(this.makeSpec(null, { text: "", scope }), { limit });
  }
  async openDirectories(owner, rows, type, current) {
    if (!rows.length || !current()) return false;
    // Build the same state as Zotero's collection menu, without expanding
    // collapsed branches or changing the selection in the source view.
    const tabs = rows.map(row => {
      const id = this.directoryID(row);
      const source = { C: Zotero.Collections, S: Zotero.Searches, L: Zotero.Libraries }[id[0]];
      const object = source?.get(Number(id.slice(1)));
      if (source && (!object || object.deleted || (id[0] !== "L" && (object.libraryID !== row.libraryID || object.key !== row.key)))) {
        throw new Error(t(id[0] === "C" ? "文件夹已删除或尚未同步" : id[0] === "S" ? "保存搜索暂不可用" : "文库暂不可用"));
      }
      const icon = row.kind === "feeds" ? "feed-library" : object?.libraryType === "group" ? "library-group" : row.kind;
      return { title: object?.name || row.title, icon, state: { collections: [id], focusedCollection: id } };
    });
    const target = await this.libraryTarget(owner, { type }, tabs, current);
    if (!target?.valid()) return false;
    const { main, native, valid } = target, tree = native.pane.collectionsView;
    // Some views (notably collapsed RSS) can fall back to their library root.
    if (tree.selectedTreeRow?.id !== tabs[0].state.focusedCollection) return this.selectDirectory({ ...rows[0], win: main }, valid);
    main.focus(); tree.focus();
    return true;
  }
  async selectDirectory(row, current = () => true) {
    current = this.guardLibrary(row.win, current);
    if (!current()) return false;
    const win = await this.ensureMainWindow(row.win, current);
    if (!current()) return false;
    const pane = win.ZoteroPane.libraryView || win.ZoteroPane;
    current = this.guardLibrary(win, current);
    win.Zotero_Tabs.select(pane.tabID || "zotero-pane");
    const tree = pane.collectionsView;
    const id = this.directoryID(row);
    if (["feed", "feeds"].includes(row.kind)) {
      const index = tree.getRowIndexByID("F1");
      if (index !== false && !tree.isContainerOpen(index)) await tree.toggleOpenState(index);
      if (!current()) return false;
    }
    await this.selectSingleRow(win, tree, id);
    if (!current()) return false;
    const success = tree.selectedTreeRow?.id === id;
    if (success) {
      win.focus(); tree.focus();
      if (row.itemID) await this.revealLocations(win, row.itemID, current);
    }
    return current() && success;
  }
  directoryID(row) {
    if (row.kind === "collection") {
      const id = row.collectionID || Zotero.Collections.getIDFromLibraryAndKey(row.libraryID, row.key);
      if (!id) throw new Error(t("文件夹已删除或尚未同步"));
      return `C${id}`;
    }
    if (row.kind === "search") {
      const id = row.searchID || Zotero.Searches.getIDFromLibraryAndKey(row.libraryID, row.key);
      if (!id) throw new Error(t("保存搜索暂不可用"));
      return `S${id}`;
    }
    return row.kind === "feeds" ? "F1" : `L${row.libraryID}`;
  }
  guardLibrary(win, current) {
    const view = win?.ZoteroPane?.libraryView;
    if (!view) return current;
    const visible = view.isVisible;
    return () => current() && !win.closed && view.loaded !== false && win.ZoteroPane.libraryView === view && (!visible || view.isVisible);
  }
  async selectSingleRow(win, tree, id) {
    // selectByID alone keeps other selected rows when the target is in the set.
    if (tree.getSelectedRows?.().length > 1 && tree.getSelectedRows().some(row => row.id === id)) {
      return this.nativeFor(win).selectRows([id]);
    }
    return tree.selectByID(id);
  }
  async revealLocations(win, itemID, current = () => true) {
    const entry = this.windows.get(win), pane = win.ZoteroPane.libraryView || win.ZoteroPane, view = pane.collectionsView;
    current = this.guardLibrary(win, current);
    if (!current() || !entry || entry.removed || this.stopped || win.closed) return;
    const version = entry.revealVersion = (entry.revealVersion || 0) + 1;
    const selectedIDs = () => (pane.itemsView?.getSelectedItems?.(true) ?? pane.getSelectedItems(true)).join(",");
    const rowID = view.selectedTreeRow?.id, selected = selectedIDs();
    const sameSelection = () => !win.closed && pane.loaded !== false && view.selectedTreeRow?.id === rowID && selectedIDs() === selected;
    // Native tree focus is deferred and clears collection highlights on blur.
    await Zotero.Promise.delay(0);
    if (!current()) return;
    const locations = await Promise.all((Array.isArray(itemID) ? itemID : [itemID]).map(id => this.locations.get(id)));
    if (!current() || entry.removed || this.stopped || win.closed || entry.revealVersion !== version || !sameSelection()) return;
    const unavailable = locations.find(location => location.status !== "ready");
    if (unavailable) throw new Error(unavailable.error || t("位置暂不可用"));
    await entry.reveal?.cancel();
    if (!current() || entry.removed || this.stopped || win.closed || entry.revealVersion !== version || !sameSelection()) return;
    const ids = [...new Set(locations.flatMap(result => result.locations).filter(location => Number.isSafeInteger(location.collectionID)).map(location => `C${location.collectionID}`))];
    if (!ids.length) return;
    let timer, releaseTimer, painting, cancelled = false;
    const paint = () => painting ||= view.setHighlightedRows(ids).finally(() => { painting = null; });
    const reveal = {
      view,
      refresh: () => {
        if (cancelled) return;
        // Native Ctrl/Option keyup clears the highlight; repaint after its handler.
        win.clearTimeout(releaseTimer);
        releaseTimer = win.setTimeout(() => {
          if (!cancelled && entry.reveal === reveal && !entry.removed && !this.stopped && !entry.launcher?.isOpen && pane.isVisible !== false && (win.Zotero_Tabs.selectedIsLibrary ?? win.Zotero_Tabs.selectedID === "zotero-pane") && sameSelection()) {
            paint().catch(error => this.logError(error));
          }
        }, 0);
      },
      cancel: async () => {
        cancelled = true; win.clearTimeout(timer); win.clearTimeout(releaseTimer);
        await painting?.catch(() => {});
        if (entry.reveal !== reveal) return;
        entry.reveal = null;
        if (sameSelection()) await view.setHighlightedRows();
      },
    };
    entry.reveal = reveal;
    try {
      await paint();
      if (!current()) { await reveal.cancel(); return; }
      if (!cancelled && entry.reveal === reveal) timer = win.setTimeout(() => reveal.cancel().catch(error => this.logError(error)), 2200);
    } catch (error) { await reveal.cancel(); throw error; }
  }
  openOrganizationPicker(search, win, tree) {
    const launcher = this.launcherFor(win); launcher.show("directories");
    launcher.directoryChoice = row => tree.organize(search, row);
    localize(launcher.input, { placeholder: ["为「{name}」选择位置…", { name: search.name }] });
  }
  recordTabVisit(win) {
    const tab = win.Zotero_Tabs?._tabs.find(tab => tab.id === win.Zotero_Tabs.selectedID);
    if (!win.reader && !tab) return;
    const visit = { time: Date.now(), order: ++this.visitSequence };
    if (win.reader) this.readerVisits.set(win, visit);
    else { if (!this.tabVisits.has(win)) this.tabVisits.set(win, new Map()); this.tabVisits.get(win).set(tab.id, visit); }
    const itemID = win.reader?.itemID || tab?.data?.itemID;
    if (itemID && (win.reader || tabKind(win, tab) === "reader")) this.recentReads.set(itemID, visit);
  }
  async recentRows(win, limit) {
    const libraries = this.search.libraries().map(lib => lib.libraryID);
    if (!libraries.length) return { results: [], total: 0, warnings: [] };
    const native = await Zotero.DB.queryAsync(`SELECT COALESCE(IA.parentItemID, IA.itemID) AS itemID, MAX(IA.lastRead) AS lastRead
      FROM itemAttachments IA JOIN items I ON I.itemID = COALESCE(IA.parentItemID, IA.itemID)
      WHERE I.libraryID IN (${libraries.map(() => "?").join(",")}) AND IA.lastRead IS NOT NULL
      AND IA.itemID NOT IN (SELECT itemID FROM deletedItems) AND I.itemID NOT IN (SELECT itemID FROM deletedItems)
      GROUP BY COALESCE(IA.parentItemID, IA.itemID) ORDER BY MAX(IA.lastRead) DESC LIMIT 200`, libraries);
    const visits = [...this.recentReads].map(([itemID, visit]) => ({ itemID, time: visit.time, order: visit.order }));
    visits.push(...native.map(row => ({ itemID: row.itemID, time: row.lastRead * 1000, order: 0 })));
    visits.sort((a, b) => b.time - a.time || b.order - a.order);
    const tops = new Map();
    for (const { itemID } of visits) {
      try {
        const item = await topItem(itemID);
        if (!item.deleted && libraries.includes(item.libraryID) && !tops.has(item.id)) tops.set(item.id, item);
      } catch { /* Deleted or unsynced reading records must not hide valid recent items. */ }
    }
    const visible = [...tops.values()].slice(0, limit);
    const spec = this.makeSpec(null, { text: "" });
    return { results: await Promise.all(visible.map(item => this.search.result(item, spec))), itemIDs: [...tops.keys()], total: tops.size, warnings: [] };
  }
  tabHandle(tab) {
    if (!this.tabHandles.has(tab)) this.tabHandles.set(tab, {});
    return this.tabHandles.get(tab);
  }
  resolveTab(row) {
    if (!row.handle) {
      const tab = !row.win.closed && row.win.Zotero_Tabs?._tabs.find(tab => tab.id === row.tabID);
      if (tab) return { win: row.win, tab };
    } else {
      for (const win of Zotero.getMainWindows()) {
        const tab = !win.closed && win.Zotero_Tabs?._tabs.find(tab => this.tabHandles.get(tab) === row.handle);
        if (tab) return { win, tab };
      }
    }
    throw new Error(t("标签页已关闭，请重新检索"));
  }
  windowNumber(win) {
    if (!this.windowNumbers.has(win)) this.windowNumbers.set(win, ++this.windowSequence);
    return this.windowNumbers.get(win);
  }
  windowContexts() { return windowContexts(this.mainWindows()); }
  windowLabel(win) { return this.windowContexts().get(win)?.label || t("文库"); }
  mainWindows() {
    return Zotero.getMainWindows().filter(win => !win.closed && win.Zotero_Tabs?._tabs)
      .sort((a, b) => this.windowNumber(a) - this.windowNumber(b));
  }
  async moveTab(row, target) {
    const { win, tab } = this.resolveTab(row);
    if (!this.mainWindows().includes(target) || target === win || !win.Zotero_Tabs.moveToWindow || tab.pinned) {
      throw new Error(t("无法移动此标签页，请检查窗口和固定状态"));
    }
    const id = await win.Zotero_Tabs.moveToWindow(tab.id, target);
    if (!id || target.closed) throw new Error(t("无法移动此标签页，请检查窗口和固定状态"));
    target.Zotero_Tabs.select(id); target.focus();
    return id;
  }
  async tabRows(win, text = "", { literal = false, includeLibrary = false, local = false, grouped = false } = {}) {
    const words = literal ? [] : tokenize(text).map(normalize), rows = [];
    const currentWindow = win?.reader ? win : this.mainWindowFor(win);
    const owners = this.mainWindows();
    const readers = [...Services.wm.getEnumerator("zotero:reader")].filter(owner => !owner.closed && owner.reader);
    const contexts = includeLibrary && windowContexts([...owners, ...readers]);
    const push = (row, owner) => {
      row.windowNumber = this.windowNumber(owner);
      if (contexts && contexts.size > 1 && !local) row.windowLabel = contexts.get(owner).label;
      row.description = tabDescription(row);
      const fields = [row.title, row.authors, row.year, row.citationKey, ...(includeLibrary ? [row.windowLabel, row.description] : [])].join(" ");
      if (literal ? switchMatches(fields, text) : words.every(word => normalize(fields).includes(word))) rows.push(row);
    };
    for (const owner of owners) {
      if (local && currentWindow !== owner) continue;
      const tabs = owner.Zotero_Tabs;
      for (const [tabIndex, tab] of [...tabs._tabs].entries()) {
        if (owner.closed) break;
        const kind = tabKind(owner, tab);
        if (kind !== "reader" && !(includeLibrary && ["library", "note"].includes(kind))) continue;
        const visit = this.tabVisits.get(owner)?.get(tab.id);
        const base = { kind: "tab", tabID: tab.id, handle: this.tabHandle(tab), win: owner, tabKind: kind, tabIndex, pinned: !!tab.pinned,
          current: owner === currentWindow && tab.id === tabs.selectedID, recent: visit?.time || Math.max(tab.timeSelected || 0, tab.timeUnselected || 0) * 1000, visitOrder: visit?.order || 0 };
        if (kind === "library") {
          const context = contexts.get(owner), home = tab === context.home;
          const { kind: type, ...info } = home ? context.info : libraryInfo(owner, tab);
          push({ ...base, ...info, tabKind: type, home }, owner);
          continue;
        }
        if (kind === "note") {
          let note;
          try { [note] = await loadedItems([tab.data.itemID], ["note"]); } catch { /* A deleted note tab is still selectable. */ }
          push({ ...base, itemID: note?.id, libraryID: note?.libraryID, itemType: "note",
            title: note?.getNoteTitle?.() || tab.title || t("笔记") }, owner);
          continue;
        }
        let item, data;
        if (tab.data?.itemID) { try { item = await topItem(tab.data.itemID); data = await this.search.getMetadata(item); } catch { /* Keep existing tabs searchable when their item is unavailable. */ } }
        const row = { ...base, itemID: item?.id, libraryID: item?.libraryID, attachmentID: tab.data?.itemID, title: data?.title || tab.title || t("无题名"), citationKey: data?.citationKey || "",
          authors: data?.creator || "", creatorDetails: data?.creatorDetails, year: data?.date || "", itemType: data?.itemType, itemIconType: data?.itemIconType, publicationTitle: data?.publicationTitle, publisher: data?.publisher,
        };
        if (includeLibrary && row.attachmentID) {
          try {
            const attachment = await Zotero.Items.getAsync(row.attachmentID);
            row.format = attachment?.attachmentReaderType?.toUpperCase();
            if (row.format === "PDF") row.pageIndex = await initialPDFPage(row, row.attachmentID);
          } catch { /* The reader tab is still selectable when the attachment has gone away. */ }
        }
        if (!owner.closed) push(row, owner);
      }
    }
    for (const owner of readers) {
      if (owner.closed || !owner.reader || local && currentWindow !== owner) continue;
      const reader = owner.reader;
      let item, data;
      try { item = await topItem(reader.itemID); data = await this.search.getMetadata(item); } catch { /* Keep existing readers searchable when their item is unavailable. */ }
      const visit = this.readerVisits.get(owner);
      const row = { kind: "reader", reader, win: owner, itemID: item?.id, libraryID: item?.libraryID, attachmentID: reader.itemID, title: data?.title || t("无题名"), citationKey: data?.citationKey || "", authors: data?.creator || "", creatorDetails: data?.creatorDetails, year: data?.date || "", itemType: data?.itemType, itemIconType: data?.itemIconType, publicationTitle: data?.publicationTitle, publisher: data?.publisher,
        current: owner === win, recent: visit?.time || 0, visitOrder: visit?.order || 0 };
      if (includeLibrary && reader._type === "pdf") { row.format = "PDF"; row.pageIndex = await initialPDFPage(row, reader.itemID); }
      push(row, owner);
    }
    // The sole pinned library is a heading, even if a previous window
    // arrangement used the cross-window recent list.
    return orderTabs(rows, grouped || !!contexts && (contexts.size === 1 || local));
  }
  async openTab(row) {
    if (row.kind === "reader") {
      if (row.win.closed || row.win.reader !== row.reader) throw new Error(t("阅读器已关闭，请重新检索"));
      row.win.focus(); await row.reader.focus();
      if (row.win.closed || row.win.reader !== row.reader) throw new Error(t("阅读器已关闭，请重新检索"));
      return true;
    }
    const { win, tab } = this.resolveTab(row);
    win.focus(); win.Zotero_Tabs.select(tab.id); return true;
  }
  async openPDFWindow(row) {
    const pdf = row.attachmentID ? { attachmentID: row.attachmentID } : await localPDF(row.itemID);
    const attachment = pdf.attachmentID && await Zotero.Items.getAsync(pdf.attachmentID);
    if (!attachment?.isPDFAttachment() || !await attachment.getFilePathAsync()) throw new Error(t("当前标签页没有本机 PDF"));
    if (row.kind === "tab" && row.handle) {
      const { win, tab } = this.resolveTab(row);
      row = { ...row, win, tabID: tab.id };
    }
    const location = { pageIndex: await initialPDFPage(row, attachment.id) };
    // 11's openInWindow reuses an existing reader even with allowDuplicate.
    const reader = Zotero.Reader._openInNewWindow && Zotero.openMainWindow
      ? await Zotero.Reader._openInNewWindow(attachment, { location })
      : await Zotero.Reader.open(attachment.id, location, { openInWindow: true, allowDuplicate: true });
    await reader?._initPromise; await reader?.focus(); return !!reader;
  }
  async openItemURL(row) {
    const item = await topItem(row.itemID);
    Zotero.launchURL(itemWebURL(item)); return true;
  }
  async locateItems(rows, current = () => true, owner) {
    const cancelled = { count: 0, failed: rows, cancelled: true };
    current = this.guardLibrary(rows[0]?.win || owner, current);
    if (!current()) return cancelled;
    const loaded = await Promise.allSettled(rows.map(row => topItem(row.itemID))), valid = [], failed = [];
    if (!current()) return cancelled;
    for (const [index, result] of loaded.entries()) {
      if (result.status === "fulfilled" && result.value && !result.value.deleted) valid.push({ item: result.value, row: rows[index] });
      else failed.push(rows[index]);
    }
    const first = valid[0]?.row;
    if (!first) return { count: 0, failed };
    const opened = await this.openItem(first, { locate: true, current, owner });
    if (!current()) return cancelled;
    if (!opened) return { count: 0, failed: rows };
    const win = await this.ensureMainWindow(first.win || owner, current);
    if (!current()) return cancelled;
    current = this.guardLibrary(win, current);
    const pane = win.ZoteroPane.libraryView || win.ZoteroPane, selected = pane.collectionsView.selectedTreeRow;
    const members = valid.map(entry => entry.item).filter(item => item.libraryID === selected.ref?.libraryID && (!selected.isCollection?.() || item.getCollections().includes(selected.ref.id)));
    await pane.itemsView.selectItems([...new Set(members.map(item => item.id))]);
    if (!current()) return cancelled;
    const selectedIDs = new Set(pane.itemsView.getSelectedItems?.(true) ?? pane.getSelectedItems(true));
    for (const entry of valid) if (!selectedIDs.has(entry.item.id)) failed.push(entry.row);
    pane.itemsView.focus(); await this.revealLocations(win, valid.map(entry => entry.item.id), current);
    if (!current()) return cancelled;
    return { count: rows.length - failed.length, failed };
  }
  async openChild(target, owner, current) {
    const item = await Zotero.Items.getAsync(target.id);
    if (!current()) return false;
    if (!item || item.deleted || item.key !== target.key || item.libraryID !== target.libraryID || item.parentID !== target.parentID
      || !(target.level === "note" ? item.isNote() : item.isAnnotation())) throw new Error(t("匹配项已变更，请重新检索"));
    const win = this.mainWindowFor(owner) || await this.ensureMainWindow(owner, current);
    if (!current()) return false;
    const parent = item.parentID && await Zotero.Items.getAsync(item.parentID);
    if (item.parentID) {
      const top = parent?.parentID && await Zotero.Items.getAsync(parent.parentID);
      if (!current()) return false;
      if (!parent || parent.deleted || parent.parentID && (!top || top.deleted)) throw new Error(t("匹配项已变更，请重新检索"));
    }
    if (target.level === "note") {
      if (Zotero.Notes?.open) await Zotero.Notes.open(item.id, null, { window: win });
      else await win.ZoteroPane.openNoteWindow(item.id);
    } else {
      if (!parent?.attachmentReaderType) throw new Error(t("匹配项已变更，请重新检索"));
      const location = { annotationID: item.key };
      if (target.pageIndex != null) location.pageIndex = target.pageIndex;
      const reader = await Zotero.Reader.open(item.parentID, location, { window: win });
      await reader?._initPromise;
      await reader?.focus();
    }
    return true;
  }
  async openItem(row, { locate = false, location, current = () => true, owner } = {}) {
    owner = row.win || owner;
    if (locate || location) current = this.guardLibrary(owner, current);
    if (!current()) return false;
    const item = await topItem(row.itemID);
    if (!current()) return false;
    const win = !locate && !location && this.mainWindowFor(owner) || await this.ensureMainWindow(owner, current);
    if (!current()) return false;
    if (locate || location) {
      current = this.guardLibrary(win, current);
      const pane = win.ZoteroPane.libraryView || win.ZoteroPane;
      const selected = () => (pane.itemsView.getSelectedItems?.(true) ?? pane.getSelectedItems(true)).includes(item.id);
      if (!location) {
        const locations = await this.locations.get(item);
        if (!current()) return false;
        if (locations.status !== "ready") throw new Error(locations.error || t("位置暂不可用"));
        location = locations.locations[0];
      }
      win.Zotero_Tabs.select(pane.tabID || "zotero-pane");
      if (location) {
        if (location.kind === "feed") {
          if (!await this.selectDirectory({ ...location, win }, current) || !current()) return false;
          await pane.itemsView.selectItem(item.id); return current() && selected();
        }
        if (!item.getCollections().includes(location.collectionID)) throw new Error(t("条目已不在此文件夹中，正在刷新位置"));
        await this.selectSingleRow(win, pane.collectionsView, `C${location.collectionID}`);
        if (!current()) return false;
        if (pane.collectionsView.selectedTreeRow?.id !== `C${location.collectionID}`) return false;
        await pane.itemsView.selectItem(item.id);
        if (!current()) return false;
        const success = selected();
        if (success) { win.focus(); pane.itemsView.focus(); await this.revealLocations(win, item.id, current); }
        return current() && success;
      }
      await win.ZoteroPane.selectItem(item.id, { libraryView: win.ZoteroPane.libraryView, noTabSwitch: true });
      if (!current()) return false;
      const success = selected();
      if (success) win.focus();
      return success;
    }
    let attachment = item.isAttachment() ? item : item.isRegularItem() ? await item.getBestAttachment() : null;
    if (!current()) return false;
    if (attachment && !["pdf", "epub"].includes(attachment.attachmentReaderType)) {
      const attachments = await loadedItems(item.getAttachments?.() || []);
      if (!current()) return false;
      attachment = attachments.find(candidate => ["pdf", "epub"].includes(candidate.attachmentReaderType));
    }
    if (attachment) { await Zotero.Reader.open(attachment.id, null, { allowDuplicate: false, window: win }); }
    else {
      const target = await this.ensureMainWindow(win, current);
      if (!current()) return false;
      const libraryView = target.ZoteroPane.libraryView;
      target.Zotero_Tabs.select(libraryView?.tabID || "zotero-pane");
      await target.ZoteroPane.selectItem(item.id, { libraryView, noTabSwitch: true });
      if (!current() || !target.ZoteroPane.getSelectedItems(true).includes(item.id)) return false;
      target.focus();
    }
    if (!current()) return false;
    this.prefs.set("recentItems", [item.id, ...this.prefs.get("recentItems").filter(id => id !== item.id)].slice(0, 200));
    return true;
  }
  stop() {
    if (this.stopPromise) return this.stopPromise;
    this.stopPromise = (async () => {
      this.stopped = true;
      this.addonDescription?.destroy();
      this.clipboard?.destroy();
      this.globalWindowWait?.cancel(); this.globalWindowWait = this.globalWindowPromise = null;
      if (this.globalWindow && !this.globalWindow.closed) this.globalWindow.close();
      if (this.windowListener) Services.wm.removeListener(this.windowListener);
      for (const [win, loaded] of this.pendingWindows) win.removeEventListener("load", loaded);
      this.pendingWindows.clear(); await this.sync?.stop();
      await this.hotkey.stop();
      for (const win of Services.wm.getEnumerator(null)) {
        const root = win.document.getElementById("qs-preferences-root");
        if (root) await root.qsFlushCredential?.(true);
      }
      if (this.paneID) Zotero.PreferencePanes.unregister(this.paneID);
      for (const win of [...this.windows.keys()]) await this.unregisterWindow(win, true);
      await this.search.destroy(); this.locations.destroy(); this.directoryCounts.destroy(); await this.outline.destroy(); await this.layout.destroy(); await this.config?.destroy();
      this.savedQueries?.destroy();
      this.commands?.destroy();
      await this.workspaces?.writing;
    })();
    return this.stopPromise;
  }
}

let app;
export async function start(data) {
  app = new Application(data); Zotero.QuickSwitcherRuntime = app;
  try { await app.init(); } catch (error) { await stop(); throw error; }
}
export async function registerWindow(win) { if (app?.windowListener) return app.registerWindow(win); }
export async function unregisterWindow(win) { return app?.unregisterWindow(win); }
export async function registerLibraryView(win, view) { if (app?.windowListener) return app.registerLibraryView(win, view); }
export async function unregisterLibraryView(win, view) { return app?.unregisterLibraryView(win, view); }
export async function stop() { if (app) { const current = app; app = null; try { await current.stop(); } finally { if (Zotero.QuickSwitcherRuntime === current) delete Zotero.QuickSwitcherRuntime; } } }

// Runs in a separate test-only add-on. Never modify the XPI under test.
function install() {}
function uninstall() {}
function shutdown() {}
function onMainWindowLoad() {}
function onMainWindowUnload() {}
function onLibraryViewLoad() {}
function onLibraryViewUnload() {}
function startup() { run().catch(error => dump(String(error) + "\n")); }

async function run() {
  const report = { client: Zotero.version, build: Services.appinfo.appBuildID,
    xpi: QA.version || "stock", upgradedFrom: QA.previous, sha256: QA.sha256, cases: [], errors: [] };
  const write = () => IOUtils.writeUTF8(PathUtils.join(QA.base, "report.json"), JSON.stringify(report, null, 2));
  const delay = ms => Zotero.Promise.delay(ms);
  const check = (value, name) => { if (!value) throw new Error(name); report.cases.push(name); };
  const until = async (fn, name, ms = 6000) => {
    const end = Date.now() + ms;
    do {
      const value = fn();
      if (value) return value;
      await delay(25);
    } while (Date.now() < end);
    throw new Error("Timeout waiting for " + name);
  };
  const stage = async name => { report.stage = name; dump("QS test: " + name + "\n"); await write(); };
  try {
    await stage("startup");
    await Promise.all([Zotero.initializationPromise, Zotero.uiReadyPromise, Zotero.unlockPromise]);
    const profile = Services.dirsvc.get("ProfD", Components.interfaces.nsIFile).path;
    check(profile.toLowerCase() === QA.profile.toLowerCase() &&
      Zotero.DataDirectory.dir.toLowerCase() === QA.data.toLowerCase(), "isolated profile and data");
    Zotero.skipFeedUpdates = true;
    const win = Zotero.getMainWindow(), pane = win.ZoteroPane, tabs = win.Zotero_Tabs;
    await until(() => pane.collectionsView && pane.itemsView, "initial library");
    const first = pane.libraryView || pane, tree = first.collectionsView;
    await tree.waitForLoad();
    await first.itemsView.waitForLoad();
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const runtime = async version => {
      const app = await until(() => {
        const current = Zotero.QuickSwitcherRuntime;
        return current?.data.version === version && current.windows.get(win)?.launcher && current;
      }, "plugin " + version);
      await app.windows.get(win).ready;
      const log = app.logError.bind(app);
      app.logError = error => { report.errors.push(String(error) + "\n" + (error?.stack || "")); log(error); };
      return app;
    };
    let app = QA.version && await runtime(QA.previous || QA.version);
    const manager = QA.descriptionLocale && await openPluginManager(win, until);
    if (app) {
      check(app.data.version === (QA.previous || QA.version), "installed plugin version");
      if (QA.previous) {
        await stage("upgrade");
        const install = await AddonManager.getInstallForFile(Zotero.File.pathToFile(QA.upgrade));
        check(install.addon.id === QA.id, "same addon for upgrade");
        await install.install();
        app = await runtime(QA.version);
        check((await AddonManager.getAddonByID(QA.id)).isActive, "upgrade without restart");
      }
    }
    if (manager) {
      await stage("plugin description");
      try {
        await checkAddonDescription({ app, win, report, check, until, runtime, AddonManager, cardText: manager.cardText });
      } finally { manager.viewer.close(); }
      check(!report.errors.length, "no plugin errors");
      report.pass = true;
      report.stage = "done";
      return;
    }
    await stage("fixtures");
    const lib = Zotero.Libraries.userLibraryID;
    const collection = async (name, parent) => {
      const obj = new Zotero.Collection();
      obj.name = name;
      if (parent) obj.parentID = parent.id;
      await obj.saveTx({ skipSelect: true });
      return obj;
    };
    const a = await collection("A"), b = await collection("B"), c = await collection("C", b);
    const A = "C" + a.id, B = "C" + b.id, C = "C" + c.id;
    const item = async (title, parent) => {
      const obj = new Zotero.Item("journalArticle");
      obj.setField("title", title);
      obj.setField("date", "2019");
      obj.setCreators([{ firstName: "Ada", lastName: "Soto", creatorType: "author" }]);
      if (parent) obj.setCollections([parent.id]);
      if (title === "Alpha field") obj.addTag("target");
      await obj.saveTx({ skipSelect: true });
      return obj;
    };
    const alpha = await item("Alpha field", a), beta = await item("Beta field", b);
    const gamma = await item("Gamma nested", c), delta = await item("Delta field", a);
    const removed = await item("Removed item", b), T = "T" + lib, L = "L" + lib;
    removed.deleted = true;
    await removed.saveTx({ skipSelect: true });
    const saved = new Zotero.Search();
    saved.libraryID = lib; saved.name = "Only Beta";
    saved.addCondition("title", "contains", "Beta");
    await saved.saveTx({ skipSelect: true });
    const S = "S" + saved.id;
    const ids = rows => rows.map(r => r.id).sort().join(",");
    const items = view => Array.from({ length: view.itemsView.rowCount }, (_, i) => view.itemsView.getRow(i).ref)
      .filter(ref => ref instanceof Zotero.Item).map(ref => ref.id).sort().join(",");
    const snapshot = view => ({ selected: ids(view.collectionsView.getSelectedRows()),
      displayed: ids(view.itemsView.collectionTreeRows), items: items(view), suppressed: view.collectionsView.selection.selectEventsSuppressed });
    const matches = (view, id, expected) => {
      const state = snapshot(view);
      return state.selected === id && state.displayed === id && !state.suppressed && state.items === expected.map(i => i.id).sort().join(",");
    };
    const verify = async (view, id, expected, name) => {
      await stage(name);
      try { await until(() => matches(view, id, expected), name, 3000); }
      finally { report.last = snapshot(view); }
      check(true, name);
    };
    await tree.selectByID("L" + lib);
    await tree.expandToCollection(c.id);
    await delay(200);
    await stage("mouse");
    const click = async (view, id, ctrlKey = false) => {
      const list = view.collectionsView, index = list.getRowIndexByID(id);
      if (index === false) throw new Error("No row " + id);
      list.ensureRowIsVisible(index);
      const row = await until(() => list.tree.getRowElement(index), "DOM row " + id);
      const rect = row.getBoundingClientRect();
      for (const type of ["mousedown", "mouseup", "click"]) {
        row.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, view: win,
          detail: 1, button: 0, buttons: type === "mousedown" ? 1 : 0, ctrlKey,
          clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2 }));
      }
    };
    const { event: input } = ChromeUtils.importESModule("chrome://remote/content/shared/webdriver/Event.sys.mjs");
    const arrows = async (view, key) => {
      view.collectionsView.focus();
      await delay(40);
      let trusted = false;
      win.addEventListener("keydown", event => { trusted = event.isTrusted && event.key === key; }, { capture: true, once: true });
      input.sendSingleKey({ key, code: key, location: 0, printable: false }, win);
      check(trusted, "Gecko keyboard " + key);
    };
    report.mouse = [];
    for (const [id, expected] of [[A, [alpha, delta]], [B, [beta]], [A, [alpha, delta]], [B, [beta]]]) {
      await click(first, id);
      await delay(240);
      report.mouse.push({ target: id, ...snapshot(first), ok: matches(first, id, expected) });
    }
    check(report.mouse.every(s => s.ok), "mouse clicks 4/4");
    await stage("coordinate clicks");
    for (const [id, expected] of [[A, [alpha, delta]], [B, [beta]]]) {
      const index = tree.getRowIndexByID(id);
      tree.ensureRowIsVisible(index);
      const row = await until(() => tree.tree.getRowElement(index), "row for hit test");
      await new Promise(resolve => win.requestAnimationFrame(resolve));
      const rect = row.getBoundingClientRect(), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      let trusted = false;
      row.addEventListener("mousedown", event => { trusted = event.isTrusted; }, { capture: true, once: true });
      await input.synthesizeMouseAtPoint(x, y, { button: 0 }, win);
      check(trusted, "Gecko mouse hit " + id);
      await verify(first, id, expected, "coordinate click " + id);
    }
    await arrows(first, "ArrowUp");
    await verify(first, A, [alpha, delta], "keyboard up");
    await arrows(first, "ArrowDown");
    await verify(first, B, [beta], "keyboard down");
    await click(first, A, true);
    await verify(first, [A, B].sort().join(","), [alpha, beta, delta], "Ctrl multiselect");
    await click(first, C);
    await verify(first, C, [gamma], "nested collection");
    await click(first, S);
    await verify(first, S, [beta], "saved search");
    await click(first, T);
    await verify(first, T, [removed], "trash");
    if (QA.modern) {
      await stage("rapid library tab changes");
      await click(first, A);
      await verify(first, A, [alpha, delta], "library with selected item");
      await first.itemsView.selectItem(alpha.id);
      for (const [key, text, target] of [[A, "Delta", delta], [B, "Beta", beta], [A, "Alpha", alpha], [B, "Gamma", gamma], [A, "title:Delta", delta]]) {
        const id = tabs.addLibraryTab({ state: { collections: [key], focusedCollection: key, quickSearch: text, items: [target.treeViewID] } });
        const view = await pane.waitForLibraryView(id);
        if (app && !QA.baseline) await app.windows.get(win).views.get(view).ready;
        // Render a different item in the background and immediately change
        // tabs. The active window's proxy can still be loading the new tree.
        await first.itemsView.selectItem(target === delta ? alpha.id : delta.id);
        tabs.close(id);
      }
      await verify(first, A, [alpha, delta], "rapid open and close");
      check(tabs.selectedID === first.tabID && pane.libraryViews.length === 1, "one remaining library view");
      await click(first, T);
      await verify(first, T, [removed], "trash after rapid switches");
    }
    if (!QA.baseline) {
      await stage("search");
      const box = view => QA.modern ? view.getElement("zotero-tb-search") : win.document.getElementById("zotero-tb-search");
      const search = async (view, text) => {
        box(view).value = text;
        await view.search();
        const native = app.windows.get(win).views.get(view)?.native;
        if (!native || native.closed) return;
        const row = view.itemsView.collectionTreeRows[0];
        report.lastSearch = { text, box: box(view).value, active: native.active, changing: native.collectionChanging,
          userAdvanced: !!native.userAdvanced, advanced: !!row.advancedSearch, searchText: row.searchText, queryVersion: native.queryVersion,
          selections: view.itemsView.getSelectedItems(true), locked: !!view.itemsView._locked };
      };
      const native = app.nativeFor(win);
      check(native?.pane === first && native.searchbox === box(first), "attached to actual view");
      await search(first, "Removed");
      await verify(first, T, [removed], "search within trash");
      await search(first, "Beta");
      await verify(first, T, [], "trash excludes live item");
      await search(first, "");
      await verify(first, T, [removed], "clear trash search");
      await stage("unfiled");
      const solo = await item("Epsilon solo", null), U = "U" + lib;
      await click(first, U);
      await verify(first, U, [solo], "unfiled");
      await search(first, "Alpha");
      await verify(first, U, [], "unfiled scope");
      await search(first, "");
      await verify(first, U, [solo], "clear unfiled search");
      await click(first, S);
      await verify(first, S, [beta], "return to saved search");
      await search(first, "Alpha");
      await verify(first, S, [], "saved search retains scope");
      await search(first, "");
      await verify(first, S, [beta], "clear saved search");
      await click(first, B);
      await verify(first, B, [beta], "start multi");
      await click(first, A, true);
      const AB = [A, B].sort().join(",");
      await verify(first, AB, [alpha, beta, delta], "multiselect before search");
      await search(first, "Alpha");
      await verify(first, AB, [alpha], "multiselect search");
      await search(first, "");
      await verify(first, AB, [alpha, beta, delta], "multiselect after clear");
      const directory = (obj, owner = win) => app.selectDirectory({ win: owner, kind: "collection", libraryID: lib, key: obj.key });
      check(await directory(b), "select one of multiple");
      await verify(first, B, [beta], "only one remains");
      await click(first, A);
      await verify(first, A, [alpha, delta], "before search");
      await search(first, "Alpha");
      await verify(first, A, [alpha], "native enhanced search");
      await click(first, B);
      await verify(first, B, [beta], "after search");
      await click(first, A);
      await verify(first, A, [alpha, delta], "return after search");
      check(box(first).value === "", "cleared search");
      if (QA.modern) {
        await search(first, "by:Soto year:2019 Alpha");
        await verify(first, A, [alpha], "native structured search");
        check(!native.active && first._quickSearchIsQuery, "native parser retained");
        await search(first, "by:Soto after:2023");
        await verify(first, A, [], "native date constraint");
        await search(first, "Delta");
        await verify(first, A, [delta], "switch from structured to plain");
        check(native.active && !first._quickSearchIsQuery, "enhanced search restored");
        await search(first, "by:");
        await verify(first, A, [alpha, delta], "partial condition clears old enhancement");
        await search(first, "Delta");
        await search(first, "title:Alpha");
        await verify(first, A, [alpha], "switch from plain to structured");
        await search(first, "");
        await verify(first, A, [alpha, delta], "clear structured query");
      }
      const advanced = new Zotero.Search();
      advanced.libraryID = lib;
      advanced.addCondition("title", "contains", "Delta");
      await first.itemsView.setFilter("advanced-search", advanced);
      await verify(first, A, [delta], "native advanced condition");
      await search(first, "Alpha");
      await verify(first, A, [], "combined advanced and enhanced search");
      await search(first, "");
      await verify(first, A, [delta], "clear preserves advanced search");
      await first.itemsView.setFilter("advanced-search", null);
      await verify(first, A, [alpha, delta], "clear advanced condition");
      await search(first, "@Soto Alpha");
      await verify(first, A, [alpha], "enhanced author prefix");
      await search(first, "");
      await verify(first, A, [alpha, delta], "clear enhanced prefix");
      await first.itemsView.setFilter("tags", new Set(["target"]));
      await verify(first, A, [alpha], "tag filter");
      await search(first, "Delta");
      await verify(first, A, [], "combined tag and enhanced query");
      await search(first, "");
      await verify(first, A, [alpha], "clear keeps selected tag");
      await first.itemsView.setFilter("tags", new Set());
      await verify(first, A, [alpha, delta], "clear tag");
      await stage("feed");
      const feed = new Zotero.Feed();
      feed.name = "Isolated feed"; feed.url = "http://127.0.0.1:1/qs-test";
      await feed.saveTx();
      const article = new Zotero.FeedItem("journalArticle");
      article.guid = "local-article"; article.libraryID = feed.libraryID;
      article.setField("title", "Bulletin");
      await article.saveTx({ skipSelect: true });
      check(await app.selectDirectory({ win, kind: "feed", libraryID: feed.libraryID }), "select feed");
      const F = "L" + feed.libraryID;
      await verify(first, F, [article], "feed list");
      await search(first, "Alpha");
      await verify(first, F, [], "native feed search");
      await search(first, "Bulletin");
      await verify(first, F, [article], "feed result");
      check(!native.active && native.nativeOnly(), "feed bypasses enhancement");
      await first.itemsView.selectItem(article.id);
      await directory(a);
      await verify(first, A, [alpha, delta], "navigate from feed");
      await article.toggleRead(true);
      await verify(first, A, [alpha, delta], "late feed read notification");
      await stage("delayed search");
      const delayed = async (view, action) => {
        let resume, started = false;
        const gate = new Promise(resolve => { resume = resolve; });
        const prepare = app.search.prepare;
        app.search.prepare = async function (...args) {
          if (!started) { started = true; await gate; }
          return prepare.apply(this, args);
        };
        const pending = search(view, "Alpha");
        try { await until(() => started, "search is preparing"); await action(); }
        finally { resume(); app.search.prepare = prepare; }
        await pending;
      };
      await delayed(first, async () => {
        await click(first, B);
        await verify(first, B, [beta], "navigate while searching");
      });
      await verify(first, B, [beta], "discard stale query");
      check(!native.active && !box(first).value, "no stale filter");
      const launcher = app.launcherFor(win);
      await stage("launcher");
      launcher.show("items");
      launcher.input.value = "Alpha";
      launcher.schedule(0);
      await until(() => launcher.ready && launcher.rows.some(row => row.itemID === alpha.id), "launcher results");
      check(await launcher.applyAll(), "show all in Zotero");
      await verify(first, L, [alpha], "launcher scope");
      await click(first, A);
      await verify(first, A, [alpha, delta], "navigate after launcher");
      await stage("launcher's advanced editor");
      launcher.show("items");
      launcher.input.value = "Delta";
      launcher.schedule(0);
      await until(() => launcher.ready && launcher.rows.some(row => row.itemID === delta.id), "plain result before advanced");
      await launcher.toggleAdvanced(true);
      check(launcher.widget && launcher.widget.updateSearch && !launcher.advanced.hidden && launcher.nativeConditions?.length,
        "real Zotero advanced editor");
      launcher.widget.updateSearch();
      await until(() => launcher.ready && launcher.rows.length === 1 && launcher.rows[0].itemID === delta.id, "advanced results");
      check(await launcher.applyAll(), "apply advanced editor");
      await verify(first, L, [delta], "launcher advanced query");
      await click(first, A);
      await verify(first, A, [alpha, delta], "navigate after editor");
      await stage("citeproc");
      const write = app.clipboard.writeReferences;
      const formatted = [];
      app.clipboard.writeReferences = content => formatted.push(content);
      try {
        for (const kind of ["citation", "bibliography"]) {
          const result = await app.clipboard.copy(kind, [{ itemID: alpha.id }], { win, styleID: "http://www.zotero.org/styles/apa" });
          const content = formatted.pop(), expected = kind === "citation" ? /Soto/ : /Alpha field/i;
          check(result.count === 1 && expected.test(content?.text) && expected.test(content?.html), kind + " text and HTML");
        }
      } finally { app.clipboard.writeReferences = write; }
      if (QA.modern) {
        await stage("second tab");
        await search(first, "Delta");
        await verify(first, A, [delta], "first tab query");
        const secondID = tabs.addLibraryTab({ state: { collections: [A], focusedCollection: A, quickSearch: "Alpha" } });
        const second = await pane.waitForLibraryView(secondID);
        const secondState = await until(() => app.windows.get(win).views.get(second), "second view hook");
        await secondState.ready;
        await verify(second, A, [alpha], "restored tab quick search");
        await first.collectionsView.selectByID(T);
        await verify(first, T, [removed], "background view in trash");
        const attachments = view => view.getElement("zotero-item-pane").querySelector("attachments-box");
        check(attachments(first).inTrash && !attachments(second).inTrash && tabs.selectedID === secondID, "per-view attachment trash state");
        await first.collectionsView.selectByID(A);
        await search(first, "Delta");
        await verify(first, A, [delta], "background enhanced query");
        await search(second, "Delta");
        await verify(second, A, [delta], "replace restored quick search");
        check(box(second).value === "Delta" && !!second.itemsView.collectionTreeRows[0].advancedSearch, "hidden selection does not clear filters");
        check(await app.openItem({ win, itemID: alpha.id }, { locate: true, location: { collectionID: a.id } }), "locate hidden item in same collection");
        await verify(second, A, [alpha, delta], "native locate releases enhanced filter");
        await search(second, "Delta");
        await search(second, "");
        await verify(second, A, [alpha, delta], "clear restored quick search");
        await Promise.all([app.registerWindow(win), app.registerLibraryView(win, first), app.registerLibraryView(win, second)]);
        check(secondState.native === app.nativeFor(win) && secondState.native !== native &&
          secondState.native.searchbox === box(second) && box(first) !== box(second), "tab-specific native hooks");
        check(win.document.querySelectorAll(".qs-native-details").length === 2 &&
          win.document.querySelectorAll("#qs-window-keys").length === 1, "no duplicate listeners or UI");
        check(await directory(b) && tabs.selectedID === secondID, "navigate in second tab");
        await verify(second, B, [beta], "second tab selection");
        await search(second, "Gamma");
        await verify(second, B, [gamma], "second tab recursive query");
        await verify(first, A, [delta], "inactive tab unchanged");
        tabs.select(first.tabID);
        check(app.nativeFor(win) === native && box(first).value === "Delta" && box(second).value === "Gamma", "switch back");
        await search(first, "");
        await verify(first, A, [alpha, delta], "clear in first tab");
        await verify(second, B, [gamma], "second tab query retained");
        tabs.select(secondID);
        check(await app.openItem({ win, itemID: alpha.id }, { locate: true, location: { collectionID: a.id } }) &&
          tabs.selectedID === secondID && second.itemsView.getSelectedItems(true).includes(alpha.id), "locate in second tab");
        const located = await app.locateItems([alpha, delta].map(obj => ({ itemID: obj.id })), () => true, win);
        check(located.count === 2 && tabs.selectedID === secondID, "batch locate in second tab");
        await stage("commands");
        const rows = await app.commands.index(win);
        check(rows.some(row => row.key === "qs:search") && !rows.some(row => row.key === "zotero:tab:library"), "library commands");
        check(!rows.some(row => row.key === "zotero:tab:closeOthers"), "pinned library protected");
        app.commands.dispose(win);
        await stage("nested saved search");
        check(await secondState.tree.organize(saved, { kind: "collection", libraryID: lib, key: b.key }), "organize saved search");
        await verify(second, S, [beta], "nested search selected");
        await verify(first, A, [alpha, delta], "organizing in another tab preserves selection");
        check(await directory(c), "open nested collection from launcher");
        await verify(second, C, [gamma], "navigate away from nested search");
        check(await app.selectDirectory({ win, kind: "search", libraryID: lib, key: saved.key }), "reopen nested search");
        await verify(second, S, [beta], "reopened nested search");
        await directory(a);
        await delayed(second, async () => {
          tabs.close(secondID);
          await until(() => !app.windows.get(win).views.has(second), "second view unload");
        });
        check(secondState.native.closed && win.document.querySelectorAll(".qs-native-details").length === 1, "clean up closed tab");
        await verify(first, A, [alpha, delta], "remaining tab usable");
        for (const [key, text, expected] of [[A, "@Soto Alpha", alpha], [B, "Gamma", gamma], [A, "title:Delta", delta]]) {
          const id = tabs.addLibraryTab({ state: { collections: [key], focusedCollection: key, quickSearch: text } });
          const view = await pane.waitForLibraryView(id);
          const state = await until(() => app.windows.get(win).views.get(view), "restored tab hook");
          await state.ready;
          await verify(view, key, [expected], "restore " + text);
          check(box(view).value === text && (text.startsWith("title:") ? view._quickSearchIsQuery && !state.native.active : state.native.active),
            "correct restored query mode " + text);
          tabs.close(id);
          await until(() => !app.windows.get(win).views.has(view), "unload restored view");
        }
        await verify(first, A, [alpha, delta], "original after restoring other tabs");
      }
      await stage("disable");
      const addon = await AddonManager.getAddonByID(QA.id);
      await search(first, "Alpha");
      await addon.disable();
      await until(() => !Zotero.QuickSwitcherRuntime, "disable");
      check(!win.document.querySelector(".qs-native-details, #qs-window-keys") && native.closed, "detach on disable");
      if (QA.modern) check(!Object.hasOwn(first.getElement("zotero-item-pane").querySelector("attachments-box"), "inTrash"),
        "restore attachment getter on disable");
      await click(first, B);
      await verify(first, B, [beta], "native selection after disable");
      await addon.enable();
      app = await runtime(QA.version);
      await click(first, A);
      await verify(first, A, [alpha, delta], "selection after re-enable");
      check(win.document.querySelectorAll(".qs-native-details").length === 1, "reenable once");
      const shared = { app, win, report, stage, check, until, delay };
      await checkReader({ ...shared, lib, first, alpha, beta, b, directory, verify });
      await checkPreferences(shared);
      if (QA.modern) {
        await stage("close original window");
        const replacement = Zotero.openMainWindow();
        const entry = await until(() => app.windows.get(replacement), "replacement main window");
        await entry.ready;
        await until(() => app.nativeFor(replacement)?.searchbox, "replacement library view");
        const view = replacement.ZoteroPane.libraryView;
        await entry.views.get(view).ready;
        win.close();
        await until(() => !app.windows.has(win), "unregister first main window");
        await delay(450);
        check(await directory(a, replacement), "directory after original window closes");
        await verify(view, A, [alpha, delta], "new main window selection");
        box(view).value = "@Soto Delta";
        await view.search();
        await verify(view, A, [delta], "enhanced search after original window closes");
        const active = app.launcherFor(replacement);
        active.show("items");
        active.input.value = "Alpha";
        active.schedule(0);
        await until(() => active.ready && active.rows.some(row => row.itemID === alpha.id), "launcher after close");
        check(await active.applyAll(), "launcher after original window closes");
        await verify(view, L, [alpha], "apply after original window closes");
      }
      check(!report.errors.length, "no plugin errors");
    }
    report.pass = true;
    report.stage = "done";
  } catch (error) {
    report.errors.push(String(error) + "\n" + (error?.stack || ""));
  } finally {
    // First-run extraction writes files asynchronously even in an offline
    // profile. Let it finish before the stock/short control runs quit.
    if (QA.baseline || QA.descriptionLocale) await Promise.race([Zotero.Schema.schemaUpdatePromise, delay(10000)]).catch(() => {});
    try { await write(); }
    finally { Services.startup.quit(Components.interfaces.nsIAppStartup.eAttemptQuit); }
  }
}

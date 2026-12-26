// Runs in a separate test-only add-on. Never modify the XPI under test.
function install() {}
function uninstall() {}
function shutdown() {}
function onMainWindowLoad() {}
function onMainWindowUnload() {}
function onLibraryViewLoad() {}
function onLibraryViewUnload() {}
function startup() { run().catch(error => dump(String(error) + "\n")); }

async function captureLauncher(launcher, name) {
  const { win, dialog } = launcher;
  const rect = dialog.getBoundingClientRect();
  if (rect.width < 100 || rect.height < 50 || rect.left < -1 || rect.right > win.innerWidth + 1 ||
    rect.top < -1 || rect.bottom > win.innerHeight + 1) throw new Error("Launcher outside window: " + name);
  const canvas = win.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  canvas.width = Math.ceil(rect.width); canvas.height = Math.ceil(rect.height);
  canvas.getContext("2d").drawWindow(win, rect.x, rect.y, canvas.width, canvas.height, "white");
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  await IOUtils.write(PathUtils.join(QA.base, name + ".png"), new Uint8Array(await blob.arrayBuffer()));
}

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
        const oldDefaults = QA.previous === "1.0.0" && !manager;
        if (oldDefaults) {
          const actions = app.prefs.get("actions");
          actions.items.alt = "citation";
          app.prefs.set("actions", actions);
        }
        const install = await AddonManager.getInstallForFile(Zotero.File.pathToFile(QA.upgrade));
        check(install.addon.id === QA.id, "same addon for upgrade");
        await install.install();
        app = await runtime(QA.version);
        check((await AddonManager.getAddonByID(QA.id)).isActive, "upgrade without restart");
        if (oldDefaults) {
          const actions = app.prefs.get("actions");
          check(actions.items.alt === "citation" && actions.directories.shift === "newWindow" && actions.directories.ctrl === "newTab",
            "upgrade changes stored collection defaults and preserves a custom item action");
          actions.items.alt = "web";
          app.prefs.set("actions", actions);
        }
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
      await stage("native and launcher syntax");
      const qs = app.launcherFor(win);
      const queryIDs = async (text, expected) => {
        report.query = { text };
        qs.show("items", false, null, false);
        qs.input.value = text;
        qs.input.setSelectionRange(text.length, text.length);
        qs.schedule(0);
        await until(() => qs.ready, "parse " + text);
        const spec = qs.spec();
        const actual = qs.itemIDs.slice().sort().join();
        report.query = { text, actual, spec };
        check(actual === expected.map(x => x.id).sort().join(), "launcher IDs " + text);
        qs.hide();
        return spec;
      };
      const live = [alpha, beta, gamma, delta];
      const editQuery = (value, at = value.length, inputType = "insertText") => {
        qs.input.value = value; qs.input.setSelectionRange(at, at);
        qs.input.dispatchEvent(new win.InputEvent("input", { bubbles: true, inputType, data: value[at - 1] }));
      };
      const pressQuery = (key, extra = {}) => !qs.input.dispatchEvent(
        new win.KeyboardEvent("keydown", { bubbles: true, cancelable: true, key, ...extra }));
      const typeQuery = text => {
        for (const key of text) {
          if (pressQuery(key, { shiftKey: "()".includes(key) })) continue;
          const event = { bubbles: true, cancelable: true, inputType: "insertText", data: key };
          if (!qs.input.dispatchEvent(new win.InputEvent("beforeinput", event))) continue;
          qs.input.setRangeText(key, qs.input.selectionStart, qs.input.selectionEnd, "end");
          qs.input.dispatchEvent(new win.InputEvent("input", event));
        }
      };
      qs.show("items", false, null, false);
      const initialRect = qs.dialog.getBoundingClientRect();
      const stableWidth = label => {
        const rect = qs.dialog.getBoundingClientRect();
        check(Math.abs(rect.width - initialRect.width) < .1 && Math.abs(rect.left - initialRect.left) < .1 &&
          qs.dialog.scrollWidth <= qs.dialog.clientWidth + 1, "same panel width and left edge " + label);
      };
      check(Math.abs(initialRect.width - Math.max(360, win.innerWidth * app.prefs.get("width") / 100)) < 1, "panel follows preference before results");
      editQuery("@");
      await until(() => qs.ready && qs.mode === "authors", "paired author chooser");
      stableWidth("authors");
      check(qs.input.value === "@()" && qs.input.selectionStart === 2, "paired author edits the value");
      const { firstName, lastName } = alpha.getCreators()[0];
      const phrase = '@("' + firstName + ' ' + lastName;
      editQuery(phrase + ")", phrase.length);
      check(!pressQuery(" ") && pressQuery("Tab") && qs.input.value === phrase + '") ' &&
        qs.input.selectionEnd === phrase.length + 3, "Tab closes a quoted Quick Switcher value");
      editQuery(qs.input.value + "Alpha");
      await until(() => qs.ready && qs.mode === "items", "suffix after quoted author");
      check(qs.itemIDs.length === 1 && qs.itemIDs[0] === alpha.id, "free words stay outside a committed quote");
      editQuery("@");
      await until(() => qs.ready && qs.mode === "authors", "next paired author chooser");
      editQuery("@(Soto)", 6);
      check(pressQuery(" ") && qs.input.value === "@(Soto) ", "space exits a paired author before the scheduled refresh");
      await until(() => qs.ready && qs.mode === "items", "space leaves marker");
      check(qs.itemIDs.length === live.length && qs.input.selectionEnd === 8 && !qs.suggestion, "paired author preserved");
      editQuery("#(target)", 8, "insertFromPaste");
      check(pressQuery(" ") && qs.input.value === "#(target) ", "space exits pasted condition");
      await until(() => qs.ready && qs.mode === "items", "pasted tag submitted");
      check(qs.itemIDs.join() === String(alpha.id), "pasted tag retains correct IDs");
      const partial = firstName + " " + lastName.slice(0, 2);
      const inputKey = key => {
        const printable = key === "(" || key === ")";
        input.sendSingleKey({ key, code: printable ? key === "(" ? "Digit9" : "Digit0" : key,
          location: 0, printable, shiftKey: printable }, win);
      };
      const visiblePair = async prefix => {
        await until(() => qs.scopeText.textContent === prefix + "()" &&
          qs.scopeText.querySelectorAll(".qs-manual-boundary").length === 2, "paint both delimiters for " + prefix);
        const marks = [...qs.scopeText.querySelectorAll(".qs-manual-boundary")];
        check(marks.map(m => m.textContent).join("") === "()" && marks.every(m =>
          m.getBoundingClientRect().width > 0 && !["transparent", "rgba(0, 0, 0, 0)"].includes(win.getComputedStyle(m).color)),
        "both parentheses visible after one keystroke " + prefix);
        check(qs.input.value === prefix + "()" && qs.input.selectionStart === prefix.length + 1 &&
          qs.input.selectionStart === qs.input.selectionEnd, "single pair with caret inside " + prefix);
      };
      win.focus(); qs.input.focus();
      editQuery("", 0, "insertFromPaste");
      inputKey("(");
      await visiblePair("");
      inputKey("Backspace");
      check(!qs.input.value, "Backspace removes one empty pair");
      inputKey("("); inputKey("("); typeQuery("Alpha OR Beta"); inputKey(")"); inputKey(")");
      check(qs.input.value === "((Alpha OR Beta))" && qs.input.selectionEnd === qs.input.value.length,
        "typed closers step over the correct nested pairs");
      for (const pasted of ["@", "#", ":"]) {
        editQuery(pasted, pasted.length, "insertFromPaste");
        inputKey("("); await visiblePair(pasted);
        inputKey(")");
        check(qs.input.value === pasted + "()" && qs.input.selectionEnd === 3, "closing an empty pasted guide " + pasted);
      }
      for (const prefix of ["by:", "@"]) {
        editQuery("", 0, "insertFromPaste");
        typeQuery(prefix);
        inputKey("(");
        await visiblePair(prefix);
        typeQuery(firstName + " ");
        await until(() => qs.ready && qs.mode === "authors", "held author after space " + prefix);
        check(qs.input.value === prefix + "(" + firstName + " )" && qs.hint.textContent.includes("Tab") &&
          !qs.query().filters.some(f => f.type === "year"), "space stays in author " + prefix);
        typeQuery(lastName.slice(0, 2));
        await until(() => qs.ready && qs.mode === "authors" && qs.rows.length, "partial author " + prefix);
        stableWidth("multi-word " + prefix);
        check(qs.query().activeFilter.value === partial && !qs.query().activeFilter.quoted &&
          qs.scopeText.textContent === qs.input.value && !qs.input.style.textIndent.includes("NaN"), "unquoted author span " + prefix);
        if (prefix === "by:") await captureLauncher(qs, "held-author");
        const text = prefix + "(" + partial + ") ";
        inputKey("ArrowRight");
        await until(() => qs.ready && qs.mode === "items", "exit author with Right " + prefix);
        check(qs.input.value === text.trimEnd() && qs.input.selectionEnd === text.length - 1 && qs.itemIDs.length === live.length,
          "Right exits without modifying the author " + prefix);
        inputKey("ArrowLeft");
        await until(() => qs.ready && qs.mode === "authors", "return to author with Left " + prefix);
        check(qs.input.value === text.trimEnd() && qs.input.selectionEnd === text.length - 2 && qs.hint.textContent.includes("→"),
          "Left restores the active author and its hint " + prefix);
        typeQuery(") ");
        check(qs.input.value === text && qs.input.selectionEnd === text.length, "one separator on exit " + prefix);
        typeQuery("Alpha");
        await until(() => qs.ready && qs.mode === "items", "keyword after held author " + prefix);
        check(qs.itemIDs.join() === String(alpha.id), "keyword independent from held author " + prefix);
        stableWidth("search results " + prefix);
      }
      qs.togglePreview(true); stableWidth("open preview");
      qs.togglePreview(false); stableWidth("closed preview");
      editQuery("by:(", 4);
      check(pressQuery("Tab") && !qs.input.value, "Tab cancels an empty named group");
      for (const [prefix, key] of [["by:", "Enter"], ["by:", "Tab"], ["@", "Tab"], ["author:", "Tab"]]) {
        editQuery("", 0, "insertFromPaste");
        typeQuery(prefix + "(" + partial);
        await until(() => qs.ready && qs.mode === "authors" && qs.rows.length, "grouped author candidate " + prefix);
        const buttons = qs.completions.querySelectorAll("button");
        check(!qs.completions.hidden && buttons.length === 1 && buttons[0].textContent === firstName + " " + lastName,
          "top author offered alongside the panel " + prefix);
        const field = qs.query().activeFilter, name = JSON.stringify(firstName + " " + lastName);
        const expected = prefix + (field.native && !field.keepGroup ? name : "(" + name + ")") + " ";
        inputKey(key);
        await until(() => qs.ready && qs.mode === "items", "commit grouped author " + prefix + key);
        check(qs.itemIDs.length === live.length && qs.input.value === expected && qs.input.selectionEnd === expected.length &&
          !qs.suggestion && qs.completions.hidden, key + " selects the full grouped author " + prefix);
      }
      qs.hide();
      await queryIDs("by:(" + partial + ") :(2019)", live);
      await queryIDs('by:("' + partial + '")', []);
      await queryIDs("by:(" + partial + ") tag:(tar)", [alpha]);
      await queryIDs("by:(" + partial + ") year:(2018-2020) Beta", [beta]);
      await queryIDs("@(Soto) :(2019)", live);
      await queryIDs(":(2018-2020)", live);
      await queryIDs(":(>=2019)", live);
      await queryIDs(":(>=2020)", []);
      await queryIDs(":(2019-2019)", live);
      await queryIDs(":(<2019)", []);
      await queryIDs(":(<=2019)", live);
      await queryIDs(":(>2019)", []);
      await queryIDs("NOT :(2018-2020)", []);
      await queryIDs("has:!pdf", live);
      await queryIDs("NOT has:pdf", live);
      await queryIDs("empty:DOI", live);
      const added = alpha.dateAdded.slice(0, 7);
      await queryIDs("added:" + added, live);
      await queryIDs("added:2001-04", []);
      await queryIDs("notes:>=1", []);
      await queryIDs("notes:<=0", live);
      await queryIDs("has:!annotation", live);
      if (QA.modern) {
        await queryIDs('by:"' + partial + '"', live);
        await queryIDs("title:(Alpha fi) by:(" + partial + ")", [alpha]);
        await queryIDs("标题:(Alpha fi) by:(" + partial + ")", [alpha]);
        await queryIDs("title:(Beta fi) or tag:(tar)", [alpha, beta]);
        await queryIDs("by:(" + partial + ") title:Delta", [delta]);
        await queryIDs("title:(Beta fi) by:Soto year:2019", [beta]);
        await queryIDs("by:(" + partial + ") title:(Gamma nest) :(2019)", [gamma]);
        for (const [text, expected] of [["by:Soto year:2018-2020", live], ["tag:target", [alpha]],
          ["number of tags between 1 and 2", [alpha]], ["by:Soto Alpha", [alpha]], ["by:Soto and (tag:target or title:Delta)", [alpha, delta]]]) {
          const spec = await queryIDs(text, expected);
          const nativeQuery = Zotero.SearchQuery.getSearch(text, { libraryID: lib, mode: Zotero.Prefs.getForWindow(win, "search.quicksearch-mode") });
          check((await nativeQuery.search()).sort().join() === (await app.search.buildSearch(spec).search()).sort().join(), "native parity " + text);
        }
        await queryIDs('/("A") by:Soto year:2018-2020 #(target)', [alpha]);
        await queryIDs("(title:Beta OR #(target)) AND :(>=2019)", [alpha, beta]);
        await queryIDs("title:Beta or #(target)", [alpha, beta]);
        await queryIDs("#(target) or title:Beta", [alpha, beta]);
        await queryIDs("tag:target OR title:Delta", [alpha, delta]);
        await queryIDs("year:2018 or 2019 #(target)", [alpha]);
        await queryIDs("by:Soto and (#(target) or title:Delta)", [alpha, delta]);
        await queryIDs("title:Delta or has:pdf", [delta]);
        await queryIDs("by:Soto NOT title:Delta #(target)", [alpha]);
        const creator = alpha.getCreators()[0];
        const authorClause = 'by:"' + creator.firstName + ' ' + creator.lastName + '"';
        qs.show("items", false, null, false);
        for (const [text, mode] of [["by:", "authors"], ["year:20", "years"], ["journal:", "venues"],
          ["in:", "venues"], ["publisher:", "venues"], ["folder:", "directories"], ["type:jo", "types"], ["tag:tar", "tags"]]) {
          editQuery(text);
          await until(() => qs.ready && qs.mode === mode, "dedicated picker " + text);
          const count = qs.completions.querySelectorAll("button").length;
          const typed = !text.endsWith(":");
          check((mode === "venues" || qs.rows.length > 0) && (typed
            ? !qs.completions.hidden && count > 0 && count <= 3 && qs.suggestion.filter.type === qs.query().activeFilter.type
            : qs.completions.hidden && !qs.suggestion), "picker and matching Tab suggestions " + text);
        }
        editQuery("by:Sot");
        await until(() => qs.ready && qs.mode === "authors" && qs.rows.length, "by creator list");
        check(qs.list.querySelector(".qs-author-result") && qs.rows[0].title.includes(creator.lastName), "by uses the author panel");
        await captureLauncher(qs, "field-author");
        pressQuery("Enter");
        await until(() => qs.ready && qs.mode === "items", "confirm creator");
        check(qs.input.value === authorClause + " " && qs.itemIDs.length === live.length && !qs.suggestion,
          "Enter preserves native creator and exits picker");
        for (const waitForPanel of [false, true]) {
          editQuery("by:Sot");
          if (waitForPanel) await until(() => qs.ready && qs.suggestion, "native author Tab suggestion");
          check(pressQuery("Tab"), "intercept Tab on native author " + waitForPanel);
          await until(() => qs.ready && qs.mode === "items", "complete native author " + waitForPanel);
          check(qs.input.value === authorClause + " " && qs.completions.hidden && qs.itemIDs.length === live.length,
            "Tab respects native fields even before the first paint " + waitForPanel);
        }
        editQuery("by:Sot");
        await until(() => qs.ready && qs.suggestion, "space while author suggestion is visible");
        check(pressQuery(" ") && qs.input.value === "by:Sot " && qs.input.selectionEnd === 7, "space keeps partial author");
        await until(() => qs.ready && qs.mode === "items", "exit native field via space");
        check(qs.completions.hidden && qs.itemIDs.length === live.length, "exit does not reopen completions");
        editQuery("by:UnlistedQx");
        check(pressQuery("Tab"), "early Tab without a matching author");
        await until(() => qs.ready && qs.mode === "items", "no-match Tab exits");
        check(qs.input.value === "by:UnlistedQx " && !qs.suggestion && !qs.itemIDs.length, "Tab keeps an unmatched author");
        editQuery('by:"Ada');
        check(!pressQuery(" ") && !pressQuery("Tab", { isComposing: true }), "spaces inside quotes and IME Tab are not intercepted");
        check(pressQuery("Tab") && qs.input.value === 'by:"Ada" ', "Tab closes quoted field");
        editQuery("by:");
        check(pressQuery("Tab") && !qs.input.value, "Tab removes empty field");
        for (const term of ["jdisaji", "Alpha"]) {
          editQuery(authorClause + " " + term);
          await until(() => qs.ready && qs.mode === "items", "free suffix " + term);
          check(qs.itemIDs.length === Number(term === "Alpha") && qs.filterSummary.hidden && !qs.filterSummary.childElementCount
            && qs.scopeText.querySelectorAll('[data-qs-input-scope="native"]').length === 1
            && qs.scopeText.textContent === qs.input.value && !qs.expressionTools.hidden, "one field and literal free suffix " + term);
        }
        await captureLauncher(qs, "field-free-suffix");
        qs.summaryButton.click();
        check(!qs.filterSummary.hidden && qs.filterSummary.childElementCount && qs.expression,
          "full expression still available on demand");
        qs.summaryButton.click();
        check(qs.filterSummary.hidden && !qs.filterSummary.childElementCount, "collapse clears expression nodes");
        qs.hide();
        await queryIDs(authorClause + ' title:"Beta field" :(2018-2020)', [beta]);
        await queryIDs("by:Soto added:" + added + " #(target)", [alpha]);
        await queryIDs('type:"journal article" #(target)', [alpha]);
        await queryIDs('by:Soto has:!pdf #(target)', [alpha]);
        await queryIDs('number of tags between 1 and 2 @(Soto)', [alpha]);
        const mixed = authorClause + ' #(target) :(>=2019)';
        qs.show("items", false, null, false);
        qs.input.value = mixed; qs.input.setSelectionRange(mixed.length, mixed.length); qs.schedule(0);
        await until(() => qs.ready, "mixed query ready for editing");
        check(qs.scopeText.querySelector('[data-qs-input-scope="native"]')?.textContent === authorClause, "native scope highlighting");
        check(qs.scopeText.querySelectorAll(".qs-virtual-boundary").length === 4 && !qs.scopeText.querySelector(".qs-manual-boundary")
          && qs.scopeText.textContent === mixed, "filter delimiters are visual spacing, original query stays lossless");
        qs.removeFilter(qs.query().filters.find(f => f.type === "tag"));
        await until(() => qs.ready && qs.itemIDs.length === 4, "remove mixed tag");
        check(qs.input.value.includes(authorClause) && !qs.input.value.includes("#"), "deleting tag preserves native field");
        qs.hide();
        for (const [partial, value] of [["yea", "year:"], ["type:bo", "type:book"], ["tag:tar", "tag:target"], ["by:Sot", 'by:"Ada Soto"']]) {
          qs.show("items", false, null, false);
          qs.input.value = partial;
          qs.input.setSelectionRange(partial.length, partial.length);
          qs.schedule(0);
          await until(() => qs.suggestion, "completions for " + partial);
          report.suggestions = qs.suggestion;
          check(!qs.completions.hidden && qs.completions.getBoundingClientRect().height > 0, "visible suggestions " + partial);
          if (partial === "by:Sot") await captureLauncher(qs, "complete");
          qs.input.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
          check(qs.input.value.trim() === value, "complete " + partial);
          if (value.startsWith("by:")) {
            await until(() => qs.ready, "completed author search");
            check(qs.itemIDs.length === live.length, "quoted two-field creator");
          }
          qs.hide();
        }
        delete report.suggestions;
      }
      await stage("one-way author matching and picker suggestions");
      const names = ["Andrew", "Drew", "Madrid", "Duan Ming", "端明", "段明", "段铭", "段宁", "段琴", "段瑶"];
      const people = new Map(), surnames = names.filter(name => name.startsWith("段"));
      for (const name of names) {
        const record = new Zotero.Item("journalArticle");
        record.setField("title", "Spelling " + name);
        const suffix = String(people.size);
        record.setField("date", "199" + suffix);
        record.setField("publicationTitle", "PickerJournal " + suffix);
        record.addTag("PickerTag " + suffix);
        record.setCreators([{ name, creatorType: "author" }]);
        await record.saveTx({ skipSelect: true });
        people.set(name, record);
      }
      const peopleIDs = names => names.map(name => people.get(name));
      await queryIDs("@(段)", peopleIDs(surnames));
      await queryIDs("by:(段?)", peopleIDs(surnames));
      await queryIDs('@("段明")', peopleIDs(["段明"]));
      for (const spelling of ["duanming", "drmk"]) await queryIDs("@(" + spelling + ")", peopleIDs(["Duan Ming", "端明", "段明", "段铭"]));
      for (const prefix of QA.modern ? ["@", "by:", "author:"] : ["@"]) {
        qs.show("items", false, null, false);
        editQuery("", 0, "insertFromPaste");
        typeQuery(prefix + "段");
        await until(() => qs.ready && qs.mode === "authors" && qs.suggestion, "Han picker " + prefix);
        const buttons = [...qs.completions.querySelectorAll("button")];
        check(buttons.length === 3 && qs.rows.length === surnames.length &&
          qs.rows.every(row => surnames.includes(row.title) && row.records.length === 1 && row.records[0].lastName.includes("段")) &&
          buttons.every((button, i) => button.textContent === qs.rows[i].title), "three literal suggestions and complete author list " + prefix);
        stableWidth("Han suggestions " + prefix);
        if (prefix === "@") await captureLauncher(qs, "author-spelling");
        check(pressQuery("ArrowRight", { altKey: true }) && buttons[1].getAttribute("aria-pressed") === "true" && qs.selected === 1, "choose the second author " + prefix);
        const selected = buttons[1].textContent;
        inputKey("Tab");
        await until(() => qs.ready && qs.mode === "items", "bound Han search " + prefix);
        check(qs.itemIDs.join() === String(people.get(selected).id) && qs.input.value.includes(selected) && !qs.suggestion, "Tab selects only the intended spelling " + prefix);
        qs.hide();
      }
      qs.show("items", false, null, false);
      typeQuery("@段明");
      await until(() => qs.ready && qs.suggestion, "homophone candidate");
      qs.completions.querySelector("button").click();
      await until(() => qs.ready && qs.mode === "items", "click spelling");
      check(qs.itemIDs.join() === String(people.get("段明").id), "click keeps the written identity across a phonetic group");
      qs.hide();
      const book = new Zotero.Item("book");
      book.setField("title", "PickerBook");
      book.setField("publisher", "PickerPress");
      await book.saveTx({ skipSelect: true });
      const panels = [["#Picker", "tags"], [":199", "years"], ["!PickerJ", "venues"], ["%boo", "types", [book]], ["/A", "directories", [alpha, delta]]];
      if (QA.modern) panels.push(["tag:Picker", "tags"], ["year:199", "years"], ["journal:PickerJ", "venues"],
        ["publisher:PickerP", "venues", [book]], ["type:boo", "types", [book]], ["folder:A", "directories", [alpha, delta]]);
      for (const [text, mode, expected] of panels) {
        qs.show("items", false, null, false);
        typeQuery(text);
        await until(() => qs.ready && qs.mode === mode, "Tab panel " + text);
        const choices = qs.suggestion?.choices;
        const bounded = mode === "directories" ? choices?.[0]?.label === "A" && choices.length <= 3 :
          expected ? choices?.length === 1 : choices?.length === 3 && qs.rows.length === people.size;
        check(bounded, "bounded suggestions " + text + " " + choices?.map(choice => choice.label).join(","));
        const ids = (expected || [people.get(names[Number(choices[0].label.slice(-1))])]).map(record => record.id).sort().join();
        inputKey("Tab");
        await until(() => qs.ready && qs.mode === "items", "Tab field " + text);
        check(qs.itemIDs.slice().sort().join() === ids && !qs.suggestion && qs.input.value.endsWith(" "), "Tab resolves panel identity " + text);
        qs.hide();
      }
      await book.eraseTx();
      for (const record of people.values()) await record.eraseTx();
      delete report.query;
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
        await stage("keep shorthand in Zotero's advanced search");
        for (const text of ["@Soto Alpha", "#(target)", ":(2019) Alpha", "by:Soto #(target) :(>=2019)", ":(2018-2020) Alpha"]) {
          await search(first, text);
          await verify(first, A, [alpha], "original " + text);
          for (const newWindow of [false, true]) {
            const mode = Zotero.Prefs.getForWindow(win, "search.quicksearch-mode");
            const target = newWindow ? await first.openAdvancedSearchInNewWindow(text, mode) : win;
            if (!newWindow) await first.openAdvancedSearchInNewTab(text, mode);
            const view = await until(() => {
              const v = target.ZoteroPane?.libraryView;
              return v && v !== first && app.windows.get(target)?.views.has(v) && v;
            }, "destination view");
            await app.windows.get(target).views.get(view).ready;
            await verify(view, A, [alpha], "advanced " + (newWindow ? "window " : "tab ") + text);
            check(box(first).value === text && matches(first, A, [alpha]), "original unchanged " + text);
            if (newWindow) target.close(); else tabs.close(view.tabID);
            await until(() => pane.libraryView === first && !app.windows.get(target)?.views.has(view), "return to original");
          }
        }
        await search(first, "");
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
      // Never refresh the synthetic RSS URL, even when the stock client's
      // initial update timer fires after a long reader scenario.
      await Zotero.DB.queryAsync("UPDATE feeds SET refreshInterval=NULL WHERE libraryID=?", [feed.libraryID]);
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
      await stage("collection switcher keyboard");
      const directoryKey = async (objects, modifiers, name) => {
        win.focus();
        launcher.showSwitch("directories");
        const index = obj => launcher.rows.findIndex(row => row.key === obj.key && row.libraryID === obj.libraryID);
        await until(() => launcher.ready && objects.every(obj => index(obj) >= 0), name + " rows");
        if (objects.length > 1) for (const obj of objects) launcher.toggleSelection(index(obj));
        else launcher.select(index(objects[0]));
        launcher.input.focus();
        await delay(60);
        if (name === "collection Enter") {
          await until(() => launcher.preview.textContent.includes("Gamma nested"), "selected nested collection preview");
          check(launcher.hint.textContent.includes("Ctrl+Enter") === QA.modern && launcher.hint.textContent.includes("Shift+Enter"),
            "collection hint reflects client capabilities");
          await new Promise(resolve => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)));
          await captureLauncher(launcher, "directory-targets");
        }
        let pressed;
        const onKey = e => { if (e.key === "Enter") pressed = e; };
        launcher.input.addEventListener("keydown", onKey);
        input.sendSingleKey({ key: "Enter", code: "Enter", location: 0, printable: false, ...modifiers }, win);
        launcher.input.removeEventListener("keydown", onKey);
        check(pressed?.isTrusted && pressed.defaultPrevented && pressed.ctrlKey === !!modifiers.ctrlKey &&
          pressed.shiftKey === !!modifiers.shiftKey, "Gecko " + name);
        if (!QA.modern && modifiers.ctrlKey) {
          check(launcher.isOpen && !launcher.actionRunning, "Zotero 10 Ctrl+Enter stays unassigned");
          launcher.hide();
        } else await until(() => !launcher.isOpen, name + " finished", 18000);
      };
      await directoryKey([c], {}, "collection Enter");
      await verify(first, C, [gamma], "Enter opens in place");
      if (!QA.modern) {
        await directoryKey([a], { ctrlKey: true }, "collection Ctrl+Enter");
        await verify(first, C, [gamma], "unassigned key leaves tree unchanged");
        await directoryKey([c], { shiftKey: true }, "collection Shift+Enter");
        await verify(first, B, [beta], "Zotero 10 keeps parent collection");
      }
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
        await stage("send results to target");
        const readyLauncher = async text => {
          launcher.show("items", false, null, false); launcher.input.value = text;
          launcher.input.setSelectionRange(text.length, text.length);
          launcher.schedule(0);
          await until(() => launcher.ready && !launcher.applyingResults, "input " + text);
        };
        const dispatchAll = async options => {
          launcher.showAll.dispatchEvent(new win.MouseEvent("click", { ...options, view: win, bubbles: true }));
          await until(() => !launcher.applyingResults, "finish dispatch", 18000);
          check(!launcher.isOpen, "finish target " + JSON.stringify(options) + " " + launcher.status.textContent);
        };
        // Finish the tree mutations for the stale selection before setting
        // the source filter that the new shortcuts must preserve.
        const removedCollection = await collection("Removed collection");
        const staleDirectory = (await app.directoryRows(win)).find(r => r.collectionID === removedCollection.id);
        await removedCollection.eraseTx();
        await verify(first, A, [alpha, delta], "source before opening collections");
        await search(first, "Delta");
        await verify(first, A, [delta], "source filtered before opening collections");
        const initialID = tabs.selectedID;
        await stage("collection switcher destinations");
        for (const newWindow of [false, true]) for (const multiple of [false, true]) {
          const name = (multiple ? "multiple " : "") + "collection " + (newWindow ? "Shift" : "Ctrl") + "+Enter";
          const before = new Set(app.mainWindows()), existing = new Set(tabs._tabs.map(t => t.id));
          const objects = multiple ? [c, saved] : [newWindow ? saved : c];
          await directoryKey(objects, newWindow ? { shiftKey: true } : { ctrlKey: true }, name);
          const added = app.mainWindows().filter(w => !before.has(w));
          check(added.length === Number(newWindow), name + " window count");
          const owner = newWindow ? added[0] : win, dest = owner.Zotero_Tabs;
          const ids = dest._tabs.map(t => t.id).filter(id => newWindow || !existing.has(id));
          check(ids.length === objects.length && dest.selectedID === ids[0], name + " first tab active");
          for (const [i, obj] of objects.entries()) {
            dest.select(ids[i]);
            const view = await owner.ZoteroPane.waitForLibraryView(ids[i]);
            await verify(view, obj === c ? C : S, obj === c ? [gamma] : [beta], name + " " + obj.name);
          }
          if (newWindow) {
            check(tabs.selectedID === initialID && tabs._tabs.length === existing.size, name + " source tab retained");
            owner.close();
            await until(() => !app.windows.has(owner), name + " closed");
            win.focus();
          } else {
            tabs.select(initialID);
            tabs.close(ids);
          }
          await verify(first, A, [delta], name + " source selection and results");
          check(box(first).value === "Delta", name + " source query");
        }
        const feedRow = (await app.directoryRows(win)).find(r => r.kind === "feed" && r.libraryID === feed.libraryID);
        await directoryKey([feedRow], { ctrlKey: true }, "RSS Ctrl+Enter");
        const feedTab = tabs.selectedID;
        await verify(await pane.waitForLibraryView(feedTab), F, [article], "RSS tab shows only its feed");
        tabs.select(initialID);
        tabs.close(feedTab);
        await verify(first, A, [delta], "source after RSS tab");
        const beforeStale = tabs._tabs.length;
        let rejected = false;
        try { await app.openDirectories(win, [feedRow, staleDirectory], "tab", () => true); }
        catch { rejected = true; }
        check(rejected && tabs._tabs.length === beforeStale && tabs.selectedID === initialID,
          "deleted collection prevents a partial batch or an empty tab");
        await verify(first, A, [delta], "source after stale selection");
        await readyLauncher(">by:Soto #(target)");
        await dispatchAll({ ctrlKey: true });
        const destID = tabs.selectedID, destTab = pane.getLibraryView(destID);
        check(destID !== initialID && !!destTab, "Ctrl-click creates library tab");
        await verify(destTab, A, [alpha], "new tab keeps current directory and mixed filters");
        await verify(first, A, [delta], "source query after Ctrl-click");
        tabs.select(initialID);
        await readyLauncher("by:Soto year:2019 title:Beta");
        const oldWindows = new Set(app.mainWindows());
        await dispatchAll({ shiftKey: true });
        const destWin = app.mainWindows().find(w => !oldWindows.has(w));
        check(destWin && tabs.selectedID === initialID, "Shift-click creates destination window");
        await verify(destWin.ZoteroPane.libraryView, L, [beta], "exact native IDs in target window");
        win.focus();
        await readyLauncher("title:Alpha");
        launcher.targetMenu.click();
        const targetButton = [...launcher.targets.children].find(btn => btn.textContent.startsWith(app.windowLabel(destWin)) && btn.textContent.includes("Beta"));
        check(targetButton, "existing tab listed with its own search text");
        await captureLauncher(launcher, "destinations");
        const targetKey = key => win.document.activeElement.dispatchEvent(new win.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
        targetKey("End");
        check(win.document.activeElement === launcher.targets.lastElementChild && launcher.tooltip.hidden, "chooser End key and no overlapping tooltip");
        targetKey("ArrowUp");
        check(win.document.activeElement === targetButton, "chooser selects the requested tab by keyboard");
        targetKey("Enter");
        await until(() => !launcher.applyingResults && !launcher.isOpen, "send to existing tab");
        await verify(destWin.ZoteroPane.libraryView, L, [alpha], "chosen window tab gets new results");
        await verify(first, A, [delta], "source after chooser");
        check(box(first).value === "Delta" && box(destTab).value === ">by:Soto #(target)", "source inputs retained");
        const transferable = (await app.tabRows(win, "", { includeLibrary: true })).find(row => row.win === win && row.tabID === destID);
        check(!transferable.pinned, "second library tab can move");
        const transferredID = await app.moveTab(transferable, destWin);
        const transferred = await destWin.ZoteroPane.waitForLibraryView(transferredID);
        await app.registerLibraryView(destWin, transferred);
        await verify(transferred, A, [alpha], "mixed query follows moved library tab");
        check(app.resolveTab(transferable).win === destWin && box(transferred).value === ">by:Soto #(target)" &&
          app.nativeFor(destWin).active, "identity and query retained after library transfer");
        await verify(first, A, [delta], "moving other tab leaves source query alone");
        const mixed = app.nativeFor(destWin);
        check(await mixed.applyQuery(mixed.spec("by:Soto #(target)", "library")), "apply unscoped mixed query");
        await verify(transferred, L, [alpha], "unscoped query before transfer");
        const backID = await destWin.Zotero_Tabs.moveToWindow(transferredID, win);
        const back = await pane.waitForLibraryView(backID);
        await app.registerLibraryView(win, back);
        await verify(back, L, [alpha], "unscoped mixed query after native transfer");
        check(box(back).value === "by:Soto #(target)" && app.nativeFor(win).active, "mixed syntax survives native parsing on transfer");
        tabs.close(backID);
        tabs.select(initialID);
        const gone = app.resultTargets().find(e => e.target.win === destWin && e.target.type === "existing").target;
        destWin.close();
        await until(() => !app.windows.has(destWin), "destination window unload");
        win.focus(); await readyLauncher("title:Beta");
        check(!(await launcher.applyAll(gone)) && launcher.isOpen, "closed destination never reuses unrelated tab");
        launcher.hide();
        await verify(first, A, [delta], "original query after destination closed");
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
      await stage("nested note conditions");
      const addNote = async (parent, text, tag) => {
        const n = new Zotero.Item("note");
        n.parentID = parent.id;
        n.setNote("<p>" + text + "</p>");
        n.addTag(tag);
        await n.saveTx({ skipSelect: true });
        return n;
      };
      const notes = [await addNote(alpha, "friction", "read"), await addNote(beta, "stress", "read"),
        await addNote(beta, "friction", "other"), await addNote(alpha, "friction second", "read")];
      const group = [["groupStart", "true"], ["resultLevel", "note"], ["joinMode", "all"],
        ["tag", "is", "read"], ["note", "contains", "friction"], ["groupEnd", "true"]];
      const root = ["resultLevel", "item"];
      for (const clauses of [[root, ["tag", "is", "target"], ...group], [...group, root]]) {
        const query = new Zotero.Search();
        query.libraryID = lib;
        for (const [key, op, value] of clauses) query.addCondition(key, op, value || "");
        const active = app.launcherFor(win);
        active.show("items", false, null, false);
        active.input.value = "";
        await active.toggleAdvanced(true);
        active.widget.search = query;
        await delay(160);
        active.widget.updateSearch();
        const spec = active.spec();
        const correct = ids => ids.join() === String(alpha.id);
        check(correct(await active.widget.search.search()) && correct(await app.search.buildSearch(spec).search())
          && correct((await app.search.search(spec, { limit: 0 })).itemIDs), "preserve note and parent levels");
        const hits = await app.search.evidenceForItem(alpha, spec);
        check(hits.filter(h => h.target).map(h => h.target.id).sort().join() === [notes[0].id, notes[3].id].sort().join(), "grouped note matches");
        check(!(await app.search.evidenceForItem(beta, spec)).some(h => h.target), "exclude mismatched sibling notes");
        active.hide();
      }
      await checkReader({ ...shared, lib, first, alpha, beta, delta, a, b, saved, directory, verify });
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

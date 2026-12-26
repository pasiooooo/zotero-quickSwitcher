// Synthetic documents only. Inspect the visible canvas as well as page metadata.
async function checkReader({ app, win, report, stage, check, until, delay, lib, first, alpha, beta, delta, a, b, saved, directory, verify }) {
  await stage("PDF fixtures");
  const attach = (parent, name) => Zotero.Attachments.importFromFile({
    file: PathUtils.join(QA.base, name + ".pdf"), libraryID: lib, parentItemID: parent.id
  });
  const light = await attach(alpha, "light"), dense = await attach(beta, "dense");
  const launcher = app.launcherFor(win);
  const runQuery = async (value, expected) => {
    launcher.show("items", false, null, false);
    launcher.input.value = value;
    launcher.input.setSelectionRange(value.length, value.length);
    launcher.schedule(0);
    await until(() => launcher.ready || launcher.status.classList.contains("error"), value);
    report.search = { value, items: launcher.itemIDs, status: launcher.status.textContent, spec: launcher.spec() };
    check(launcher.ready && launcher.itemIDs.slice().sort().join() === expected.map(i => i.id).sort().join(), "child query " + value);
    return launcher.rowNodes[0];
  };
  await Zotero.Attachments.linkFromURL({ url: "https://example.org/sample", title: "Another format", parentItemID: alpha.id, contentType: "text/html" });
  await runQuery("has:pdf", [alpha, beta]); launcher.hide();
  await stage("dynamic PDF search");
  const withoutPDF = "has:!pdf #(target)";
  await runQuery(withoutPDF, []);
  // Accept only the generated search name inside this isolated QA client.
  let dynamic;
  const acceptSearchName = dialog => {
    if (dialog.document.getElementById("loginTextbox")?.value !== withoutPDF) return;
    dialog.setTimeout(() => dialog.document.getElementById("commonDialog").acceptDialog(), 0);
  };
  Services.obs.addObserver(acceptSearchName, "common-dialog-loaded");
  try { dynamic = await launcher.saveCurrentSearch(); }
  finally { Services.obs.removeObserver(acceptSearchName, "common-dialog-loaded"); }
  check(dynamic?.name === withoutPDF && !(await dynamic.search()).length, "saved search excludes owner with both HTML and PDF");
  check(!JSON.stringify(dynamic.toJSON()).includes("qsWithoutPDF"), "saved search never writes the session view");
  launcher.hide();
  const dynamicID = "S" + dynamic.id;
  await verify(first, dynamicID, [], "saved no-PDF search selected");
  await runQuery("NOT has:pdf #(target)", []); launcher.hide();
  light.deleted = true;
  await light.saveTx({ skipSelect: true });
  await runQuery("has:!pdf #(target)", [alpha]); launcher.hide();
  check((await dynamic.clone().search()).join() === String(alpha.id), "saved search includes owner after trashing PDF");
  await verify(first, dynamicID, [alpha], "saved no-PDF search after trashing");
  light.deleted = false;
  await light.saveTx({ skipSelect: true });
  await runQuery("has:!pdf #(target)", []); launcher.hide();
  check(!(await dynamic.search()).length, "saved search updates again after restoring PDF");
  await verify(first, dynamicID, [], "saved no-PDF search after restoring");
  check(await directory(a), "return to source collection after saving search");
  await verify(first, "C" + a.id, [alpha, delta], "original collection after saving search");
  await runQuery("notes:>=2", [alpha, beta]); launcher.hide();
  const addMark = async (text, color, page = 1, attachment = light) => {
    const mark = new Zotero.Item("annotation");
    mark.libraryID = lib; mark.parentID = attachment.id; mark.annotationType = "highlight";
    mark.annotationText = text; mark.annotationComment = "Comments on " + text;
    mark.annotationColor = color; mark.annotationPageLabel = String(page + 1);
    mark.annotationSortIndex = "0000" + page + "|000000|00000";
    mark.annotationPosition = JSON.stringify({ pageIndex: page, rects: [[45, 100, 92, 130]] });
    await mark.saveTx({ skipSelect: true });
    return mark;
  };
  const mark = await addMark("fluid marker", "#ffd400");
  const blueMark = await addMark("second marker " + "Median magnitudes may vary between projects with the numbers reported. ".repeat(4), "#2ea8e5", 2);
  const key = (node, key, extra = {}) => node.dispatchEvent(new win.KeyboardEvent("keydown", { key, ...extra, bubbles: true, cancelable: true }));
  const expandHits = async (row, count) => {
    const toggle = await until(() => {
      report.match = [row.textContent, row.querySelector(".qs-row-evidence")?.title];
      return row.querySelector(".qs-toggle-hits");
    }, "disclosure");
    check(toggle.getAttribute("aria-expanded") === "true", "explicit child query expands automatically " + launcher.input.value);
    const buttons = row.querySelectorAll(".qs-child-hit");
    check(buttons.length === count && [...buttons].every(b => b.getBoundingClientRect().height > 0), "distinct hit count " + launcher.input.value);
    check([...buttons].every(b => b.getBoundingClientRect().bottom + 1 >= b.querySelector(".qs-evidence").getBoundingClientRect().bottom &&
      b.getBoundingClientRect().bottom <= row.getBoundingClientRect().bottom + 1), "child content inside result bounds");
    if (launcher.input.value === "has:annotation") await captureLauncher(launcher, "annotations");
    toggle.click();
    check(toggle.getAttribute("aria-expanded") === "false" && !buttons[0].getBoundingClientRect().height, "manual collapse");
    return buttons;
  };
  const both = await expandHits(await runQuery("has:annotation", [alpha]), 2);
  check(both[1].dataset.qsChild === String(blueMark.id), "second annotation");
  launcher.hide();
  if (QA.modern) {
    for (const field of ["annotation text", "文本注释"]) {
      const exactHit = await expandHits(await runQuery(field + ":(second marker)", [alpha]), 1);
      check(exactHit[0].dataset.qsChild === String(blueMark.id), "only the matching annotation for " + field);
      launcher.hide();
    }
  }
  const yellow = await expandHits(await runQuery("color:yellow", [alpha]), 1);
  check(yellow[0].dataset.qsChild === String(mark.id) && yellow[0].querySelector(".qs-hit-color") &&
    yellow[0].textContent.includes("fluid marker") && yellow[0].textContent.includes("2"), "color, page, and snippet");
  launcher.hide();
  await runQuery("color:red", []); launcher.hide();
  await stage("long blue annotations in adjacent results");
  for (let i = 0; i < 38; i++) {
    await addMark((i + 1) + ". " + (i % 2 ? "批注需要自动换行。".repeat(20) : "LongStringWithoutSpace".repeat(8)),
      "#2ea8e5", i % 2, dense);
  }
  await runQuery("color:blue", [alpha, beta]);
  await until(() => launcher.list.querySelectorAll(".qs-child-hit").length >= 17, "two expanded lists");
  const lists = [...launcher.list.querySelectorAll(".qs-child-hits")];
  const many = lists.find(list => list.children.length > 1);
  check(lists.length === 2 && lists.every(list => !list.hidden) && many?.children.length === 16,
    "single and 38 annotations open without materializing all at once");
  const [above, below] = launcher.rowNodes;
  check(above.getBoundingClientRect().bottom <= below.getBoundingClientRect().top + 1, "adjacent paper geometry");
  await captureLauncher(launcher, "annotations-many");
  for (const n of [32, 38]) {
    many.scrollTop = many.scrollHeight;
    await until(() => many.children.length === n, "show next annotation group " + n);
  }
  check(new Set([...many.children].map(el => el.dataset.qsChild)).size === 38, "all blue hits are reachable and distinct");
  check([...launcher.list.querySelectorAll(".qs-child-hit")].every(el => {
    const r = el.getBoundingClientRect();
    return (!el.nextElementSibling || r.bottom <= el.nextElementSibling.getBoundingClientRect().top + 1) &&
      [...el.querySelectorAll(".qs-evidence-text")].every(node => {
        const text = node.getBoundingClientRect();
        return text.bottom <= r.bottom + 1 && text.right <= r.right + 1 && node.scrollWidth <= node.clientWidth + 1;
      });
  }), "no vertical overlap or horizontal overflow in long annotation text");
  launcher.hide();
  await expandHits(await runQuery("notes:>=2", [alpha, beta]), 2);
  launcher.select(0, false);
  key(launcher.input, "ArrowDown", { altKey: true });
  check(launcher.selected === 1, "Alt+Down still selects the next paper when matches are expandable");
  launcher.hide();
  delete report.search; delete report.match;
  const preview = async (view, id, page, name, start = Date.now()) => {
    await stage(name);
    const pdf = await until(() => {
      const p = view.pdfPreview;
      if (p?.row?.itemID !== id) return;
      if (p.root.dataset.state === "error") throw new Error(p.status.title || p.status.textContent);
      if (p.root.dataset.state === "ready" && Number(p.root.dataset.page) === page) return p;
    }, name, 15000);
    const canvas = pdf.frame.contentDocument.getElementById("page");
    const pixel = canvas.getContext("2d").getImageData(Math.floor(canvas.width * .062), Math.floor(canvas.height * .07), 1, 1).data;
    const blue = id === alpha.id;
    check(canvas.width > 50 && canvas.height > 70 && (blue ? pixel[2] > pixel[0] : pixel[0] > pixel[2]), name);
    report.perf[name] = Date.now() - start;
    return pdf;
  };
  report.perf = {};
  await stage("launcher PDF");
  const started = Date.now();
  launcher.show("items");
  launcher.togglePreview(true);
  launcher.input.value = "field";
  launcher.schedule(0);
  await until(() => launcher.ready && [alpha, beta].every(obj => launcher.rows.some(r => r.itemID === obj.id)), "PDF search");
  const choose = obj => launcher.select(launcher.rows.findIndex(row => row.itemID === obj.id), false);
  choose(alpha);
  const pdf = await preview(launcher, alpha.id, 1, "light first page", started);
  const height = pdf.root.getBoundingClientRect().height;
  const flip = async (id, page) => {
    const start = Date.now();
    pdf.frame.contentDocument.getElementById(id).click();
    await preview(launcher, alpha.id, page, "page " + page, start);
  };
  await flip("next", 2);
  await flip("previous", 1);
  const switchStart = Date.now();
  choose(beta);
  check(pdf.root.dataset.state === "loading" && !pdf.root.dataset.page && pdf.root.getBoundingClientRect().height === height,
    "stable PDF placeholder");
  await preview(launcher, beta.id, 1, "dense first page", switchStart);
  choose(alpha); choose(beta); choose(alpha);
  await preview(launcher, alpha.id, 1, "last selection wins");
  await delay(200);
  check(pdf.attachmentID === light.id && pdf.root.dataset.page === "1", "no stale PDF result");
  launcher.hide();
  await stage("open child in reader");
  const result = await runQuery("color:yellow", [alpha]);
  await until(() => result.querySelector(".qs-toggle-hits"), "open disclosure");
  key(launcher.input, "ArrowRight", { altKey: true, shiftKey: true });
  const selected = win.document.activeElement;
  check(selected.dataset.qsChild === String(mark.id), "focus first annotation via keyboard");
  key(selected, "Enter");
  const jump = await until(() => Zotero.Reader.getByTabID(win.Zotero_Tabs.selectedID), "jump to reader");
  await jump._initPromise;
  await until(() => {
    const state = jump._internalReader?._state;
    report.landing = [jump.itemID, state?.primaryViewStats?.pageIndex, Array.from(state?.selectedAnnotationIDs || [])];
    return state?.primaryViewStats?.pageIndex === 1 && state?.selectedAnnotationIDs?.includes(mark.key);
  }, "select annotation and page");
  check(!launcher.isOpen && jump.itemID === light.id, "jump to exact annotation");
  win.Zotero_Tabs.close(jump.tabID);
  delete report.search;
  await stage("open matching note");
  const noteResult = await runQuery("notes:>=2", [alpha, beta]);
  const noteList = await expandHits(noteResult, 2);
  noteResult.querySelector(".qs-toggle-hits").click();
  noteList[1].click();
  const noteTab = await until(() => win.Zotero_Tabs._tabs.find(tab => tab.type === "note" &&
    tab.data.itemID === Number(noteList[1].dataset.qsChild)), "opened matching note");
  check(!launcher.isOpen && win.Zotero_Tabs.selectedID === noteTab.id, "select matching note");
  const manageKey = () => key(win.document.documentElement, ":", { code: "Semicolon", altKey: true, shiftKey: true });
  if (!QA.modern) {
    check(manageKey() && !launcher.isOpen, "Zotero 10 retains the workspace shortcut");
    win.Zotero_Tabs.close(noteTab.id); return;
  }
  check(!manageKey() && launcher.workspacePage?.open && launcher.switchMode === "tabs", "direct workspace shortcut");
  key(launcher.workspacePage.focusTarget(), "Escape");
  launcher.hide();
  win.Zotero_Tabs.setPinned(noteTab.id, true);
  launcher.showSwitch("tabs");
  await until(() => launcher.ready, "one-window tab list");
  check(!launcher.moveTab.getBoundingClientRect().height && launcher.rows.every(row => !row.windowLabel) &&
    !launcher.list.querySelector(".qs-tab-info") && launcher.list.querySelector(".qs-home .qs-window-name")?.textContent === "A" &&
    !launcher.list.querySelector(".qs-home .qs-result-check"), "single window has collection heading without numbered labels or duplicate row");
  await captureLauncher(launcher, "single-tabs");
  const tabRect = launcher.dialog.getBoundingClientRect();
  check(!manageKey() && launcher.workspacePage.open, "workspace shortcut from tab switcher");
  const workspaceRect = launcher.dialog.getBoundingClientRect();
  check(workspaceRect.x === tabRect.x && workspaceRect.width === tabRect.width, "workspace and tab switcher have the same bounds");
  key(launcher.workspacePage.focusTarget(), "Escape");
  launcher.tabOptions.querySelector(".qs-workspaces-button").click();
  check(launcher.workspacePage?.open && launcher.dialog.querySelector(".qs-space-empty") && !launcher.input.getBoundingClientRect().height,
    "workspaces have a separate page before the first save");
  await captureLauncher(launcher, "workspaces-empty");
  key(launcher.workspacePage.focusTarget(), "Escape");
  check(!launcher.workspacePage.open && launcher.doc.activeElement === launcher.input, "workspace page returns to tab filter");
  launcher.hide();
  const noteRow = (await app.tabRows(win, "", { includeLibrary: true })).find(r => r.tabID === noteTab.id);
  check(noteRow.tabKind === "note" && noteRow.pinned && noteRow.title.includes("friction") && !noteRow.attachmentID &&
    !(await app.tabRows(win)).some(r => r.tabID === noteTab.id), "pinned note separate from open-document filter");
  win.Zotero_Tabs.setPinned(noteTab.id, false);
  win.Zotero_Tabs.close(noteTab.id); delete report.search; delete report.match;
  await stage("reader-only window");
  const reader = await Zotero.Reader.open(light.id, { pageIndex: 2 }, { openInWindow: true, allowDuplicate: true });
  await reader._initPromise;
  const other = reader._window, tabs = other.Zotero_Tabs, pane = other.ZoteroPane;
  const entry = await until(() => app.windows.get(other), "new window listener");
  await entry.ready;
  check(other !== win && !pane.libraryView && entry.views.size === 0 && entry.launcher, "reader-only window has launcher");
  const page = () => reader._internalReader?._state?.primaryViewStats?.pageIndex;
  await until(() => page() === 2, "reader page 3", 12000);
  const rows = await app.tabRows(other);
  check(rows.length === 1 && rows[0].current && rows[0].attachmentID === light.id &&
    rows[0].win === other && app.outline.context(other).reader === reader, "reader context and tab list");
  entry.launcher.showSwitch("tabs");
  entry.launcher.togglePreview(true);
  const sw = entry.launcher;
  await until(() => sw.ready, "switcher across windows");
  report.switcher = sw.rows.map(r => [r.tabKind, r.title, r.windowLabel, r.description, r.tabID, r.home]);
  check(sw.groupTabs && sw.list.querySelectorAll(".qs-window-heading").length === 2, "group windows by default");
  check(sw.list.querySelector(".qs-home .qs-window-name")?.textContent === "A" &&
    !sw.list.querySelector(".qs-tab-info") && sw.list.querySelector(".qs-result-tail .qs-tab-page")?.textContent.includes("3"),
    "group header is a library target, page number stays inline");
  check(sw.rows.some(r => r.win === win && r.tabKind === "collection") &&
    sw.rows.some(r => r.win === other && r.current && r.pageIndex === 2 && r.format === "PDF") &&
    !sw.tabOptions.hidden && sw.list.querySelector(".qs-window-name"), "window and page labels on reader and collection");
  sw.tabOptions.children[1].click();
  await until(() => sw.ready && sw.list.querySelectorAll(".qs-window-heading").length === 2, "group by window");
  check(sw.rows[0].windowNumber < sw.rows.at(-1).windowNumber, "ordered groups");
  await captureLauncher(sw, "groups");
  const hovered = sw.list.querySelector(".qs-result-main");
  sw.input.setSelectionRange(0, 0);
  const previous = sw.tabOptions.children[0];
  previous.focus();
  hovered.dispatchEvent(new other.PointerEvent("pointermove", { bubbles: true, movementX: 3, movementY: 2 }));
  report.focusReturn = [other.document.hasFocus(), other.document.activeElement?.className, sw.returning];
  check(other.document.activeElement === sw.input, "moving over a selected result restores typing focus");
  win.focus();
  await delay(60);
  report.focusReturn.push(win.document.hasFocus(), other.document.hasFocus(), sw.returning);
  other.focus();
  await delay(60);
  report.focusReturn.push(other.document.hasFocus(), other.document.activeElement?.className, sw.returning);
  check(sw.isOpen && other.document.activeElement === sw.input && sw.input.selectionEnd === 0,
    "window reactivation retains the search caret");
  win.focus();
  await delay(50);
  hovered.dispatchEvent(new other.PointerEvent("pointermove", { bubbles: true, movementX: 3, movementY: 2 }));
  await delay(60);
  report.focusReturn.push(other.document.hasFocus(), other.document.activeElement?.className, sw.returning);
  check(other.document.activeElement === sw.input && (!win.document.hasFocus() || other.document.hasFocus()),
    "moving back to a background result also returns focus to its window");
  sw.tabOptions.children[2].click();
  await until(() => sw.ready && sw.rows.length === 1, "only this window");
  check(sw.rows[0].current && !sw.moveTab.disabled, "move button enabled with two main windows");
  await preview(entry.launcher, alpha.id, 3, "current reader page");
  sw.tabOptions.children[2].click(); sw.tabOptions.children[0].click();
  await until(() => sw.ready && !sw.rows[0].current && !sw.list.querySelector(".qs-window-heading"), "most recent other tab");
  entry.launcher.hide();
  check(!pane.libraryView, "tab preview did not create a library");
  await stage("send from a reader");
  sw.show("items", false, null, false);
  sw.input.value = "by:Soto color:yellow";
  sw.schedule(0);
  await until(() => sw.ready && sw.itemIDs.join() === String(alpha.id), "query from PDF window");
  const toMain = app.resultTargets().find(e => e.target.win === win && e.target.type === "tab");
  check(toMain && await sw.applyAll(toMain.target), "send to a new tab in another window");
  const sent = win.ZoteroPane.libraryView;
  await verify(sent, "L" + lib, [alpha], "sent results from reader");
  check(sent !== first && !pane.libraryView && tabs.selectedID === reader.tabID && page() === 2, "reader and page unaffected by transfer");
  const details = app.nativeFor(win);
  await sent.itemsView.selectItem(alpha.id);
  details.details.open = true;
  await details.updateDetails();
  check(details.detailBody.querySelector(".qs-child-hit")?.dataset.qsChild === String(mark.id), "native details link directly to matching annotation");
  win.Zotero_Tabs.close(sent.tabID);
  await until(() => win.ZoteroPane.libraryView === first, "closed destination");
  other.focus();
  await stage("outline switcher");
  const commands = await app.commands.index(other);
  check(commands.some(row => row.key === "qs:outline"), "reader-only commands");
  app.commands.dispose(other);
  entry.launcher.showSwitch("outline");
  const bookmark = await until(() => entry.launcher.ready && entry.launcher.rows.find(row => row.title === "Results"), "PDF bookmark");
  check(bookmark.attachmentID === light.id && bookmark.pageIndex === 2, "outline in second window");
  entry.launcher.hide();
  await reader.navigate({ pageIndex: 0 });
  await until(() => page() === 0, "primary page");
  await stage("single outline");
  const location = () => {
    const internal = reader._internalReader, viewer = internal._primaryView._iframeWindow.PDFViewerApplication.pdfViewer;
    return [page(), viewer.currentPageNumber, viewer._location?.pageNumber, viewer._location?.top,
      internal._state.primary, !!internal._lastView, internal._lastViewPrimary, viewer.container.scrollTop];
  };
  report.single = [location()];
  await app.outline.open(bookmark, { reader });
  await until(() => { report.single[1] = location(); return page() === 2; }, "normal bookmark");
  check(tabs.selectedID === reader.tabID, "navigate to bookmark in place");
  await reader.navigate({ pageIndex: 0 });
  await until(() => page() === 0, "reset primary page");
  await delay(250);
  await stage("outline split");
  await app.outline.open(bookmark, { split: true, reader });
  const close = reader._iframeWindow.document.getElementById("qs-split-close");
  await until(() => {
    const internal = reader._internalReader;
    const info = view => {
      const viewer = view?._iframeWindow?.PDFViewerApplication?.pdfViewer;
      return [viewer?.currentPageNumber, viewer?._location?.pageNumber];
    };
    const state = internal._state;
    report.split = { primary: info(internal._primaryView), secondary: info(internal._secondaryView),
      p: page(), s: state?.secondaryViewStats?.pageIndex, close: !!close };
    return report.split.secondary[0] === 3 && report.split.s === 2;
  }, "split page three", 4000);
  check(close && page() === 0, "split preserves primary");
  close.click();
  await until(() => !reader._internalReader._secondaryView, "close split");
  report.afterClose = [location()];
  await app.outline.open(bookmark, { reader });
  await until(() => { report.afterClose[1] = location(); return page() === 2; }, "outline page three");
  check(!pane.libraryView && tabs.selectedID === reader.tabID, "navigate after closing split");
  await stage("duplicate an already open PDF");
  const current = (await app.tabRows(other)).find(r => r.tabID === reader.tabID);
  check(await app.openPDFWindow(current), "open PDF in a new window");
  const copy = await until(() => Zotero.getMainWindows().find(w => w !== win && w !== other &&
    Zotero.Reader.getByTabID(w.Zotero_Tabs?.selectedID)?.itemID === light.id), "new reader window");
  await until(() => Zotero.Reader.getByTabID(copy.Zotero_Tabs.selectedID)?._internalReader?._state?.primaryViewStats?.pageIndex === 2,
    "duplicate at selected page");
  check(page() === 2 && tabs.selectedID === current.tabID, "original reader intact");
  const stale = (await app.tabRows(other)).find(r => r.win === copy);
  sw.showSwitch("tabs");
  await until(() => sw.ready && sw.rows.some(r => r.win === copy), "two PDF copies");
  sw.select(sw.rows.findIndex(r => r.win === copy));
  sw.moveTab.click();
  const dest = [...sw.targets.children].find(btn => btn.textContent.startsWith(app.windowLabel(other)));
  check(dest && sw.rows.filter(r => r.attachmentID === light.id).length === 2, "move menu distinguishes two copies");
  dest.click();
  await until(() => !sw.isOpen, "move from switcher");
  const moved = app.resolveTab(stale).tab.id;
  tabs.select(current.tabID);
  check(moved && await app.openTab(stale) && tabs.selectedID === moved, "switch after transfer with duplicate copies");
  tabs.close(moved);
  if (!copy.closed && copy.Zotero_Tabs?._tabs.length) copy.close();
  await stage("open in owner window");
  check(await app.openItem({ itemID: beta.id }, { owner: other }), "open second PDF");
  const secondReader = await until(() => Zotero.Reader.getByTabID(tabs.selectedID)?.itemID === dense.id &&
    Zotero.Reader.getByTabID(tabs.selectedID), "second reader in correct window");
  await secondReader._initPromise;
  check(!pane.libraryView && secondReader._window === other, "PDF open preserves reader-only window");
  await stage("collection Ctrl+Enter from a reader-only window");
  const readerCount = tabs._tabs.length, sourceID = win.Zotero_Tabs.selectedID;
  sw.showSwitch("directories");
  const targetIndex = () => sw.rows.findIndex(row => row.collectionID === b.id);
  await until(() => sw.ready && targetIndex() >= 0, "reader collection list");
  sw.select(targetIndex());
  key(sw.input, "Enter", { ctrlKey: true });
  await until(() => !sw.isOpen && tabs.selectedIsLibrary, "reader opens a library tab");
  const openedID = tabs.selectedID;
  await verify(pane.libraryView, "C" + b.id, [beta], "reader collection tab");
  check(tabs._tabs.length === readerCount + 1 && win.Zotero_Tabs.selectedID === sourceID,
    "reader gains exactly one tab in its own window");
  tabs.select(secondReader.tabID); tabs.close(openedID);
  await until(() => !pane.libraryView && !entry.views.size, "reader-only state restored");
  await stage("create library on demand");
  check(await directory(b, other), "navigate from reader-only window");
  check(tabs.selectedIsLibrary && entry.views.size === 1 && pane.libraryView === app.nativeFor(other).pane, "one library created on demand");
  await verify(pane.libraryView, "C" + b.id, [beta], "new window selection");
  check(first !== pane.libraryView && app.nativeFor(win).pane === first && first.collectionsView.selectedTreeRow.id !== "C" + b.id,
    "original window unaffected");
  await stage("workspace snapshot");
  const savedID = "S" + saved.id;
  const savedTab = win.Zotero_Tabs.addLibraryTab({ state: { collections: [savedID], focusedCollection: savedID } });
  await verify(await win.ZoteroPane.waitForLibraryView(savedTab), savedID, [beta], "saved-search tab");
  const searchRow = (await app.tabRows(win, "", { includeLibrary: true })).find(r => r.win === win && r.tabID === savedTab);
  check(searchRow?.title.includes(saved.name) && searchRow.tabKind === "search", "named saved search in switcher");
  const noteID = noteTab.data.itemID;
  await Zotero.Notes.open(noteID, null, { window: win });
  const extraNote = await until(() => win.Zotero_Tabs._tabs.find(tab => tab.type === "note" && tab.data.itemID === noteID), "workspace note");
  win.Zotero_Tabs.select(first.tabID);
  const filter = ">title:Beta @(Soto) :(>=2019)";
  const ownerSearch = app.nativeFor(other);
  check(await ownerSearch.applyQuery(ownerSearch.spec(filter)), "workspace query applied");
  await verify(pane.libraryView, "C" + b.id, [beta], "before saving workspace");
  const source = app.nativeFor(win);
  const sourceQuery = "color:yellow #(target)";
  check(await source.applyQuery(source.spec(sourceQuery, "library")), "workspace active filter");
  await verify(first, "L" + lib, [alpha], "source workspace");
  tabs.select(reader.tabID);
  await reader.navigate({ pageIndex: 2 });
  await until(() => page() === 2, "page before workspace save");
  tabs.setPinned(reader.tabID, true);
  const space = app.workspaces;
  sw.showSwitch("tabs"); sw.input.value = "Alpha"; sw.schedule(0);
  await until(() => sw.ready && sw.rows.length, "filter tabs for quick save");
  const chosen = sw.rows[sw.selected].tabID;
  sw.tabOptions.querySelector(".qs-save-space").click();
  const manager = sw.workspacePage;
  check(manager.quick && !manager.open && sw.doc.activeElement === manager.input, "direct save form in tab switcher");
  manager.input.value = "Review";
  sw.list.querySelector(".qs-result-main").dispatchEvent(new other.PointerEvent("pointermove", { bubbles: true, movementX: 3 }));
  check(sw.doc.activeElement === manager.input, "hovering results respects quick save editor focus");
  await captureLauncher(sw, "workspace-quick-save");
  key(manager.input, "Enter");
  await until(() => !manager.quick && space.entries.length === 1, "quick workspace save");
  check(sw.input.value === "Alpha" && sw.rows[sw.selected].tabID === chosen && sw.doc.activeElement === sw.input,
    "quick save preserves filter and tab selection");
  sw.tabOptions.querySelector(".qs-workspaces-button").click();
  const action = name => manager.page.querySelector('[data-action="' + name + '"]').click();
  check(manager.open && manager.page.querySelectorAll(".qs-window-heading").length === 2 &&
    manager.page.querySelectorAll(".qs-space-tab small").length && manager.page.textContent.includes("3"), "preview saved windows and pages");
  await captureLauncher(sw, "workspaces");
  action("save");
  check(manager.page.querySelectorAll(".qs-window-heading").length === 2 && manager.snapshot.length === 2,
    "workspace save previews the layout being saved");
  await captureLauncher(sw, "workspace-preview");
  manager.input.value = "Review"; action("confirm");
  await until(() => !manager.busy && manager.notice.classList.contains("error"), "duplicate name error on workspace page");
  check(space.entries.length === 1 && manager.input.value === "Review", "duplicate save keeps typed name");
  action("cancel");
  action("update"); action("confirm");
  await until(() => !manager.busy && !manager.action, "update workspace");
  action("rename"); manager.input.value = "Review #1"; key(manager.input, "Enter");
  await until(() => !manager.busy && space.entries[0].name === "Review #1", "rename workspace");
  action("save"); manager.input.value = "Second"; action("confirm");
  await until(() => !manager.busy && space.entries.length === 2, "save second workspace");
  key(manager.focusTarget(), "ArrowDown");
  check(manager.name === "Review #1", "keyboard preview next workspace");
  key(manager.focusTarget(), "ArrowUp"); action("delete"); action("cancel");
  check(space.entries.length === 2, "delete requires confirmation");
  action("delete"); action("confirm");
  await until(() => !manager.busy && space.entries.length === 1, "delete selected workspace");
  action("back");
  check(!manager.open && sw.input.value === "Alpha" && sw.rows[sw.selected].tabID === chosen, "back to previous tab search");
  sw.hide();
  await space.init();
  report.workspace = space.entries;
  check(!space.unavailable && space.entries[0].windows.length === 2 && space.entries[0].name === "Review #1",
    "named workspace reloaded from disk");
  const palette = await app.commands.index(other);
  const restore = palette.find(row => row.key === "qs:workspace:Review #1");
  check(palette.some(row => row.key === "qs:workspace-save") && palette.some(row => row.key === "qs:workspace-manage")
    && restore, "workspace actions available through Alt+P");
  await reader.navigate({ pageIndex: 0 });
  await until(() => page() === 0, "change source page");
  await stage("restore workspace");
  await app.commands.execute(restore);
  app.commands.dispose(other);
  const copies = app.mainWindows().filter(w => w !== win && w !== other);
  const copyReaderWin = copies.find(w => Zotero.Reader.getByTabID(w.Zotero_Tabs.selectedID)?.itemID === light.id);
  const copyViewWin = copies.find(w => w !== copyReaderWin);
  check(copies.length === 2 && copyReaderWin && copyViewWin && page() === 0, "restore in new windows without replacing originals");
  const copyTabs = copyReaderWin.Zotero_Tabs;
  check(copyTabs._tabs.length === 3 && copyTabs._tabs[0].pinned, "restored pinned and background tabs");
  const restoredReader = Zotero.Reader.getByTabID(copyTabs.selectedID);
  await until(() => restoredReader._internalReader?._state?.primaryViewStats?.pageIndex === 2, "workspace PDF position");
  check(page() === 0, "independent reading positions");
  await verify(copyViewWin.ZoteroPane.libraryView, "L" + lib, [alpha], "restore active filtered library");
  check(app.nativeFor(copyViewWin).searchbox.value === sourceQuery, "active workspace query text retained");
  const mainTabs = copyViewWin.Zotero_Tabs;
  const restoredNote = mainTabs._tabs.find(tab => tab.type.startsWith("note") && tab.data.itemID === noteID);
  const restoredSearch = mainTabs._tabs.find(tab => tab.data.state?.collections?.includes(savedID));
  check(restoredNote && restoredSearch, "workspace restores background note and saved search");
  mainTabs.select(restoredSearch.id);
  await verify(await copyViewWin.ZoteroPane.waitForLibraryView(restoredSearch.id), savedID, [beta], "reactivate saved-search tab");
  mainTabs.select(restoredNote.id);
  await mainTabs.getLoadPromise(restoredNote.id);
  check(mainTabs.selectedID === restoredNote.id && restoredNote.type === "note", "restore note editor");
  copyTabs.selectLibraryTab();
  const lazy = await copyReaderWin.ZoteroPane.waitForLibraryView(copyTabs.selectedID);
  await app.registerLibraryView(copyReaderWin, lazy);
  await verify(lazy, "C" + b.id, [beta], "workspace collection in background");
  check(app.nativeFor(copyReaderWin).searchbox.value === filter, "lazy tab restores mixed query");
  for (const restored of copies) restored.close();
  await until(() => copies.every(w => !app.windows.has(w)), "close restored windows");
  await space.remove("Review #1");
  await space.init();
  check(!space.entries.length, "removed workspace stays deleted");
  delete report.workspace;
  // Closing a restored reader flushes lastRead. Wait for Zotero to commit
  // those notifications before disposing the original note context.
  await Zotero.DB.waitForTransaction();
  win.Zotero_Tabs.close(extraNote.id);
  await until(() => !win.document.querySelector('[data-tab-id="' + extraNote.id + '"]'), "note context disposed");
  win.Zotero_Tabs.close(savedTab);
  tabs.setPinned(reader.tabID, false);
  await source.applyText("");
  await stage("window closed");
  other.close();
  await until(() => !app.windows.has(other), "window unregister");
  check(entry.views.size === 0 && !entry.launcher.isOpen, "no listeners in closed window");
  await stage("outline cache after window close");
  await delay(500);
  const cached = await app.outline.load(light.id, win);
  check(cached.rows[0]?.title === "Results" && JSON.stringify(cached.rows[0].location) &&
    JSON.stringify(app.outline.records.get(light.id)).includes("Results"), "outline survives reader window");
}

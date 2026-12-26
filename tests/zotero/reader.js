// Synthetic documents only. Inspect the visible canvas as well as page metadata.
async function checkReader({ app, win, report, stage, check, until, delay, lib, first, alpha, beta, b, directory, verify }) {
  await stage("PDF fixtures");
  const attach = (parent, name) => Zotero.Attachments.importFromFile({
    file: PathUtils.join(QA.base, name + ".pdf"), libraryID: lib, parentItemID: parent.id
  });
  const light = await attach(alpha, "light"), dense = await attach(beta, "dense");
  const launcher = app.launcherFor(win);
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
  if (!QA.modern) return;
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
  await preview(entry.launcher, alpha.id, 3, "current reader page");
  entry.launcher.hide();
  check(!pane.libraryView, "tab preview did not create a library");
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
  await stage("open in owner window");
  check(await app.openItem({ itemID: beta.id }, { owner: other }), "open second PDF");
  const secondReader = await until(() => Zotero.Reader.getByTabID(tabs.selectedID)?.itemID === dense.id &&
    Zotero.Reader.getByTabID(tabs.selectedID), "second reader in correct window");
  await secondReader._initPromise;
  check(!pane.libraryView && secondReader._window === other, "PDF open preserves reader-only window");
  await stage("create library on demand");
  check(await directory(b, other), "navigate from reader-only window");
  check(tabs.selectedIsLibrary && entry.views.size === 1 && pane.libraryView === app.nativeFor(other).pane, "one library created on demand");
  await verify(pane.libraryView, "C" + b.id, [beta], "new window selection");
  check(first !== pane.libraryView && app.nativeFor(win).pane === first && first.collectionsView.selectedTreeRow.id !== "C" + b.id,
    "original window unaffected");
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

// Render the actual preference pane and retain a local screenshot for layout review.
async function checkPreferences({ app, win, report, stage, check, until, delay }) {
  await stage("preferences");
  app.prefs.set("language", "zh-CN");
  await app.openPreferences(win);
  const prefs = await until(() => Services.wm.getMostRecentWindow("zotero:pref"), "preferences window");
  const doc = prefs.document, root = await until(() => doc.querySelector(".qs-prefs .qs-pref-group")?.closest(".qs-prefs"), "preferences root");
  await delay(300);
  const rect = node => node.getBoundingClientRect();
  const badge = root.querySelector(".qs-pref-badge"), language = root.querySelector(".qs-pref-header menulist");
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  report.prefs = { badge: rect(badge).width, language: rect(language).width,
    group: prefs.getComputedStyle(root.querySelector(".qs-pref-group")).backgroundColor, tabs: tabs.length };
  check(rect(badge).width === 40 && rect(language).width >= 124 && tabs.length === 6, "preferences header");
  check(prefs.getComputedStyle(root).backgroundColor === "rgba(0, 0, 0, 0)" &&
    ["rgb(248, 248, 250)", "rgb(44, 44, 46)"].includes(report.prefs.group), "Suppl background and option colors");
  for (const lang of ["zh-CN", "en-US", "auto"]) {
    if (lang === "auto") prefs.resizeBy(800 - root.clientWidth, 200);
    app.prefs.set("language", lang);
    await delay(80);
    for (const tab of tabs) {
      tab.click();
      const panel = doc.getElementById(tab.getAttribute("aria-controls"));
      check(!panel.hidden && rect(panel).height > 0 && root.scrollWidth <= root.clientWidth + 1, lang + " " + tab.id);
    }
    tabs[0].click();
    await delay(80);
    const option = root.querySelector(".qs-pref-group .qs-pref-option");
    check(Math.abs(rect(option).width - rect(option.parentNode).width) < 3, lang + " full-width option");
    const content = doc.getElementById("prefs-content") || root;
    const area = rect(content);
    const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    canvas.width = Math.ceil(area.width); canvas.height = Math.ceil(Math.min(area.height, prefs.innerHeight - area.y));
    canvas.getContext("2d").drawWindow(prefs, area.x, area.y, canvas.width, canvas.height, "white");
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    await IOUtils.write(PathUtils.join(QA.base, lang + ".png"), new Uint8Array(await blob.arrayBuffer()));
  }
  prefs.close();
}

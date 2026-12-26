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
  check(rect(badge).width === 40 && rect(language).width >= 124 && tabs.length === 5, "preferences header");
  const general = doc.getElementById("qs-pref-general"), actions = root.querySelector(".qs-pref-actions");
  check(!general.hidden && tabs[0].id === "qs-tab-general" && general.contains(actions) &&
    actions.querySelectorAll("button").length === 3 && general.querySelector('[data-pref="theme"]') &&
    general.querySelector('[data-pref="davURL"]'), "General is first and contains appearance, WebDAV and config actions");
  const workspaceKey = root.querySelector('[data-pref="workspaceShortcut"]');
  check(QA.modern ? workspaceKey?.value === "Alt+Shift+;" : !workspaceKey, "workspace shortcut availability");
  check(prefs.getComputedStyle(root).backgroundColor === "rgba(0, 0, 0, 0)" &&
    ["rgb(248, 248, 250)", "rgb(44, 44, 46)"].includes(report.prefs.group), "Suppl background and option colors");
  for (const lang of ["zh-CN", "en-US", "auto"]) {
    if (lang === "auto") prefs.resizeBy(800 - root.clientWidth, 200);
    app.prefs.set("language", lang);
    await delay(80);
    const menu = key => root.querySelector('[data-qs-action="directories.' + key + '"]');
    const shift = menu("shift"), ctrl = menu("ctrl");
    check(shift.value === (QA.modern ? "newWindow" : "parent") && ctrl.value === (QA.modern ? "newTab" : "none") &&
      !!ctrl.querySelector('[value="newTab"]') === QA.modern && !!shift.querySelector('[value="newWindow"]') === QA.modern &&
      shift.querySelector('[value="parent"]'), lang + " collection action menus");
    if (QA.modern && lang !== "auto") {
      const labels = [shift, ctrl].map(m => m.selectedItem.getAttribute("label"));
      check(labels.join("/") === (lang === "zh-CN" ? "在新窗口打开/在新标签页打开" : "Open in New Window/Open in New Tab"),
        lang + " collection labels " + labels.join("/"));
    }
    for (const tab of tabs) {
      tab.click();
      const panel = doc.getElementById(tab.getAttribute("aria-controls"));
      check(!panel.hidden && rect(panel).height > 0 && root.scrollWidth <= root.clientWidth + 1 &&
        !!rect(actions).height === (panel === general), lang + " " + tab.id);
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

// Open the real manager before an optional in-place upgrade, as a user would.
async function openPluginManager(win, until) {
  win.document.getElementById("menu_addons").doCommand();
  const viewer = await until(() => Services.wm.getMostRecentWindow("zotero:basicViewer"), "plugin manager");
  const cardText = (id = QA.version ? QA.id : QA.probe) => viewer.document.querySelector("browser")?.contentDocument
    ?.querySelector('addon-card[addon-id="' + id + '"] .addon-description')?.textContent;
  await until(cardText, "rendered plugin card");
  return { viewer, cardText };
}

async function checkAddonDescription({ app, win, report, check, until, runtime, AddonManager, cardText }) {
  const host = Zotero.locale, chinese = /^zh-/i.test(host);
  const addon = await AddonManager.getAddonByID(app ? QA.id : QA.probe);
  report.locale = { requested: QA.descriptionLocale, host, description: addon.description, card: cardText() };
  check(host === QA.descriptionLocale, "requested Zotero language");
  check(report.locale.card === addon.description, "plugin card matches AddonManager");
  if (!app) return;

  const opposite = chinese ? "en-US" : "zh-CN";
  const matches = (text, zh) => zh ? /文献快切/u.test(text) : /Switch between items/.test(text);
  check(app.prefs.get("language") === opposite, "saved plugin language on startup");
  check(matches(cardText(), !chinese), "explicit language overrides Zotero on open");
  await app.openPreferences(win);
  const prefs = await until(() => Services.wm.getMostRecentWindow("zotero:pref"), "preferences");
  try {
    const menu = await until(() => prefs.document.querySelector('.qs-pref-header [data-pref="language"]'), "language menu");
    report.locale.changes = [];
    for (const choice of ["en-US", "zh-CN", "auto", opposite]) {
      menu.value = choice;
      menu.dispatchEvent(new prefs.Event("command", { bubbles: true }));
      const description = cardText();
      report.locale.changes.push([choice, description]);
      check(app.prefs.get("language") === choice && description === addon.description &&
        matches(description, choice === "auto" ? chinese : choice === "zh-CN"), "live description " + choice);
      check(cardText(QA.probe) === "Local tests", "other plugin unchanged " + choice);
    }
  } finally { prefs.close(); }

  await addon.disable();
  await until(() => !Zotero.QuickSwitcherRuntime && cardText() === addon.description, "disabled plugin card");
  check(!Object.hasOwn(addon, "description"), "native description restored on disable");
  report.locale.disabled = cardText();
  check(matches(cardText(), chinese), "localized manifest fallback");
  await addon.enable();
  const restored = await runtime(QA.version);
  await until(() => cardText() === report.locale.card, "reenabled plugin card");
  check(restored.prefs.get("language") === opposite && addon.description === cardText(), "restore plugin language on enable");
}

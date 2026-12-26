import test from "node:test";
import assert from "node:assert/strict";
import { renderPreferences } from "../src/prefs.mjs";
import { hotkeyFromShortcut } from "../src/global-hotkey.mjs";
import { preferenceFixture } from "./fixtures/preferences.mjs";

async function settings(t, isMac) {
  const fixture = preferenceFixture(t);
  await fixture.root.qsFlushCredential(true);
  Object.assign(globalThis.Zotero, { isMac, isWin: !isMac });
  renderPreferences(fixture.win, fixture.app);
  return fixture;
}

test("General owns appearance, WebDAV and file actions while the language menu stays in the header", t => {
  const { root, field, all, fire, app } = preferenceFixture(t);
  const [header] = root.querySelectorAll("header"), language = field("language");
  assert.deepEqual(all().filter(node => node.dataset.pref === "language"), [language]);
  assert.ok(header.querySelectorAll("menulist").includes(language));
  assert.equal(language.getAttribute("native"), "true");
  const tabs = all().filter(node => node.getAttribute("role") === "tab");
  assert.deepEqual(tabs.map(tab => tab.id), ["qs-tab-general", "qs-tab-search", "qs-tab-citations", "qs-tab-switch", "qs-tab-commands"]);
  const general = all().find(node => node.id === "qs-pref-general");
  assert.equal(general.hidden, false);
  for (const name of ["theme", "width", "preview", "syncEnabled", "davURL", "davUsername"]) assert.ok(general.contains(field(name)));
  const tools = root.querySelectorAll(".qs-pref-actions");
  assert.equal(tools.length, 1);
  assert.equal(tools[0].querySelectorAll("button").length, 3);
  assert.ok(general.contains(tools[0]));
  fire(tabs.at(-1), "click");
  assert.equal(general.hidden, true);
  language.value = "en-US"; fire(language, "command");
  assert.equal(app.prefs.get("language"), "en-US");
  assert.equal(tabs.at(-1).getAttribute("aria-selected"), "true");
});

test("workspace management has an independent local shortcut only on supported clients", async t => {
  const f = preferenceFixture(t);
  assert.equal(f.field("workspaceShortcut"), undefined);
  await f.root.qsFlushCredential(true);
  f.win.Zotero_Tabs = { addLibraryTab() {} };
  Zotero.getMainWindow = () => f.win;
  renderPreferences(f.win, f.app);
  const input = f.field("workspaceShortcut");
  assert.equal(input.value, "Alt+Shift+;");
  f.fire(input, "click");
  f.press(input, { key: ";", code: "Semicolon", altKey: true });
  assert.equal(input.dataset.recording, "true");
  f.press(input, { key: "w", code: "KeyW", altKey: true });
  assert.equal(f.app.prefs.get("workspaceShortcut"), "Alt+W");
  assert.equal(f.app.prefs.get("tabsPrefix"), ";");
  assert.throws(() => f.app.prefs.set("tabsShortcut", "Alt+W"), /重复/);
  f.fire(input, "click"); f.press(input, { key: "Backspace" });
  assert.equal(f.app.prefs.get("workspaceShortcut"), "");
  assert.equal(f.app.prefs.get("tabsShortcut"), "Alt+;");
});

test("settings tabs pair names with panels and move keyboard focus with selection", t => {
  const { all, win, press, fire } = preferenceFixture(t);
  const tabs = all().filter(node => node.getAttribute("role") === "tab");
  for (const tab of tabs) tab.focus = () => { win.document.activeElement = tab; };
  const check = active => {
    for (const tab of tabs) {
      const panel = win.document.getElementById(tab.getAttribute("aria-controls"));
      assert.ok(tab.id); assert.equal(panel.getAttribute("aria-labelledby"), tab.id);
      assert.equal(tab.getAttribute("aria-selected"), String(tab === active));
      assert.equal(tab.tabIndex, tab === active ? 0 : -1);
      assert.equal(!!panel.hidden, tab !== active);
    }
  };
  tabs[0].focus(); check(tabs[0]);
  for (const [key, index] of [["ArrowLeft", -1], ["ArrowRight", 0], ["End", -1], ["Home", 0], ["ArrowRight", 1]]) {
    assert.ok(press(win.document.activeElement, { key }).defaultPrevented);
    assert.equal(win.document.activeElement, tabs.at(index)); check(tabs.at(index));
  }
  fire(tabs[3], "click"); check(tabs[3]);
});

test("setting switches retain check state, descriptions and independent source checkboxes", t => {
  const { field, all, fire, app, win } = preferenceFixture(t);
  const recursive = field("recursive");
  assert.equal(recursive.getAttribute("role"), "switch");
  const help = win.document.getElementById(recursive.getAttribute("aria-describedby"));
  assert.ok(help?.textContent);
  recursive.checked = false; fire(recursive, "change");
  assert.equal(app.prefs.get("recursive"), false);
  const sources = all().filter(node => node.dataset.source || node.dataset.field);
  assert.equal(sources.length, 10);
  assert.ok(sources.every(node => node.getAttribute("type") === "checkbox" && !node.hasAttribute("role")));
});

test("the actual macOS global-shortcut recorder keeps physical Control and Command distinct", async t => {
  const fixture = await settings(t, true), input = fixture.field("globalShortcut");
  assert.ok(!input.disabled);
  for (const [modifier, stored, displayed, carbon] of [
    ["ctrlKey", "Control+Alt+O", "Ctrl+Alt+O", 4096 | 2048],
    ["metaKey", "Accel+Alt+O", "Cmd+Alt+O", 256 | 2048],
  ]) {
    fixture.fire(input, "click");
    const event = fixture.press(input, { key: "œ", code: "KeyO", ctrlKey: false, metaKey: false, altKey: true, shiftKey: false, [modifier]: true });
    assert.equal(event.defaultPrevented, true);
    assert.equal(fixture.app.prefs.get("globalShortcut"), stored);
    assert.equal(input.value, displayed);
    assert.equal(hotkeyFromShortcut(stored, true).modifiers, carbon);
    assert.equal(input.dataset.recording, undefined);
  }
});

test("the actual Windows global-shortcut recorder preserves Control recording and display", async t => {
  const fixture = await settings(t, false), input = fixture.field("globalShortcut");
  fixture.fire(input, "click");
  fixture.press(input, { key: "o", code: "KeyO", ctrlKey: true, metaKey: false, altKey: true, shiftKey: false });
  assert.equal(fixture.app.prefs.get("globalShortcut"), "Accel+Alt+O");
  assert.equal(input.value, "Ctrl+Alt+O");
  assert.equal(hotkeyFromShortcut(input.value, false).modifiers, 0x0002 | 0x0001 | 0x4000);
});

test("Citations is separate and optional font and size controls clear independently", async t => {
  const fixture = preferenceFixture(t, { citationStyle: "removed", citationSingleStyle: "slide", citationMultiStyle: "apa" });
  await fixture.root.qsFlushCredential(true);
  fixture.root.isConnected = true;
  fixture.app.clipboard = { styles: async () => [{ styleID: "slide", title: "Slides" }, { styleID: "apa", title: "APA" }] };
  renderPreferences(fixture.win, fixture.app);
  await Promise.resolve();
  const font = fixture.field("citationFont"), size = fixture.field("citationFontSize"), style = fixture.field("citationStyle");
  const set = (control, value, event = "command") => { control.value = value; fixture.fire(control, event); };
  assert.equal(font.value, ""); assert.equal(size.value, ""); assert.equal(style.value, "removed");
  assert.equal(fixture.field("citationSingleStyle"), undefined); assert.equal(fixture.field("citationMultiStyle"), undefined);
  assert.equal(font.getAttribute("placeholder"), null);
  assert.equal(size.getAttribute("placeholder"), null); assert.equal(size.getAttribute("inputmode"), "decimal");
  const citations = fixture.win.document.getElementById("qs-pref-citations"), search = fixture.win.document.getElementById("qs-pref-search");
  const contains = (node, control) => node === control || node.children.some(child => contains(child, control));
  assert.ok(fixture.all().some(node => node.getAttribute("role") === "tab" && node.getAttribute("aria-controls") === citations.id));
  for (const control of [font, size, style, fixture.field("citationLocale")]) {
    assert.ok(contains(citations, control)); assert.ok(!contains(search, control));
  }
  assert.deepEqual(style.children[0].children.map(item => item.getAttribute("value")), ["native", "slide", "apa", "removed"]);
  set(font, "Times New Roman", "change"); set(style, "apa");
  assert.equal(fixture.app.prefs.get("citationFont"), "Times New Roman");
  set(size, "20", "change"); assert.equal(fixture.app.prefs.get("citationFontSize"), "20");
  assert.equal(fixture.app.prefs.get("citationStyle"), "apa");
  set(style, "native"); set(font, "", "change");
  assert.equal(fixture.app.prefs.get("citationFont"), ""); assert.equal(fixture.app.prefs.get("citationStyle"), "");
  assert.equal(fixture.app.prefs.get("citationFontSize"), "20");
  set(size, "", "change"); assert.equal(fixture.app.prefs.get("citationFontSize"), "");
});

test("v0.2.9: an asynchronous CSL style refresh keeps the latest native, installed or missing selection", async t => {
  for (const choice of ["", "apa", "uninstalled"]) await t.test(choice || "native", async t => {
    const fixture = preferenceFixture(t, { citationStyle: "old" });
    await fixture.root.qsFlushCredential(true);
    fixture.root.isConnected = true;
    const pending = Promise.withResolvers();
    fixture.app.clipboard = { styles: () => pending.promise };
    renderPreferences(fixture.win, fixture.app);
    fixture.app.prefs.set("citationStyle", choice);
    pending.resolve([{ styleID: "apa", title: "APA" }]);
    await pending.promise;
    await Promise.resolve();
    const control = fixture.field("citationStyle");
    assert.equal(control.value, choice || "native");
    assert.deepEqual(control.children[0].children.map(option => option.getAttribute("value")), ["native", "apa", ...(choice === "uninstalled" ? [choice] : [])]);
    assert.equal(fixture.app.prefs.get("citationStyle"), choice);
  });
});

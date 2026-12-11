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

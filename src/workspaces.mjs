// SPDX-License-Identifier: AGPL-3.0-or-later
import { t } from "./i18n.mjs";
import { profileJSONStore } from "./layout.mjs";
import { libraryInfo, tabKind } from "./window-tabs.mjs";

const file = "quickswitcher-workspaces.json";
const maxBytes = 8 * 1024 * 1024;
const clone = value => JSON.parse(JSON.stringify(value));
const invalid = () => new Error(t("工作空间数据无效，已保留原文件"));
const id = value => Number.isSafeInteger(value) && value > 0;
const conditionsOK = conditions => !conditions || Array.isArray(conditions)
  && conditions.every(c => c && typeof c.condition === "string" && c.condition.split("/")[0] !== "tempTable" && typeof c.operator === "string");

export function parseWorkspaces(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw invalid(); }
  if (data?.schemaVersion !== 1 || !Array.isArray(data.entries)) throw invalid();
  const names = new Set();
  for (const entry of data.entries) {
    if (typeof entry?.name !== "string" || !entry.name.trim() || names.has(entry.name) || !Array.isArray(entry.windows)
      || !entry.windows.length) throw invalid();
    names.add(entry.name);
    for (const win of entry.windows) {
      if (!Array.isArray(win?.tabs) || !win.tabs.length || win.tabs.filter(tab => tab?.selected).length !== 1) throw invalid();
      for (const tab of win.tabs) {
        if (!["library", "reader", "note"].includes(tab?.type) || typeof tab.title !== "string") throw invalid();
        if (tab.type !== "library") {
          if (!id(tab.libraryID) || !/^[A-Z0-9]{8}$/u.test(tab.key)) throw invalid();
          continue;
        }
        const state = tab.state, query = tab.query;
        if (!state || !Array.isArray(state.collections) || state.collections.some(c => typeof c !== "string")
          || !conditionsOK(state.advancedSearch?.search?.conditions)) throw invalid();
        if (query && (!query.scope || typeof query.text !== "string" || !conditionsOK(query.nativeConditions))) throw invalid();
      }
    }
  }
  return data.entries;
}

// Keep the source query. Resolved filter rows and matched IDs can go stale
// while a workspace is closed, and can be far larger than the query itself.
export function workspaceQuery(spec) {
  if (!spec) return;
  const { text, rawText, fields, sources, scope, nativeText, nativeMode, nativeConditions, queryTree,
    filters, recursive, outlineSource, selectionIDs } = spec;
  return clone({ text, rawText, fields, sources, scope, nativeText, nativeMode, nativeConditions,
    queryTree, filters, recursive, outlineSource, selectionIDs });
}

// A transferred tab and a workspace both go through Zotero's tab-state
// loader. Don't let it parse just the native half of a mixed expression.
export function libraryStateWithQuery(state, spec) {
  if (!state || !spec) return state;
  return { ...state, quickSearch: "", qsQuery: workspaceQuery(spec) };
}

function captureTab(app, win, tab) {
  const type = tabKind(win, tab);
  const base = { type, title: tab.title || "", pinned: !!tab.pinned, selected: win.Zotero_Tabs.selectedID === tab.id };
  if (type === "library") {
    const view = win.ZoteroPane.getLibraryView(tab.id);
    const native = app.windows.get(win)?.views.get(view)?.native;
    const state = view ? view.captureLibraryTabState() : tab.data?.state || { collections: ["L" + Zotero.Libraries.userLibraryID] };
    if (!state) throw new Error(t("文库标签页仍在加载，请稍后再收藏"));
    const { qsQuery, ...rest } = state;
    const query = view ? native?.active && native.currentSpec : qsQuery;
    return { ...base, title: libraryInfo(win, tab).title, home: tab.id === "zotero-pane" && !!tab.pinned, state: clone(rest), query: workspaceQuery(query) };
  }
  if (type !== "reader" && type !== "note") return;
  const ref = tab.data?.itemID && Zotero.Items.getLibraryAndKeyFromID(tab.data.itemID);
  if (!ref?.key) return;
  const entry = { ...base, libraryID: ref.libraryID, key: ref.key };
  if (type === "reader") {
    const reader = Zotero.Reader.getByTabID(tab.id);
    const primary = reader?.getPrimaryViewState?.() || tab.data.primaryViewState;
    const page = reader?._internalReader?._state?.primaryViewStats?.pageIndex;
    // Reader state writes are debounced. A shortcut pressed just after
    // navigation must capture the visible page, even for duplicate readers.
    if (reader?._type === "pdf" && Number.isInteger(page) && page >= 0 && primary?.pageIndex !== page) {
      entry.primaryViewState = { ...primary, pageIndex: page };
    } else if (primary) entry.primaryViewState = primary;
    if (tab.data.secondViewState) entry.secondViewState = tab.data.secondViewState;
  }
  return clone(entry);
}

export function captureWorkspace(app, owner) {
  const windows = [];
  for (const win of app.mainWindows()) {
    const tabs = win.Zotero_Tabs._tabs.map(tab => captureTab(app, win, tab)).filter(Boolean);
    if (!tabs.length) continue;
    if (!tabs.some(tab => tab.selected)) tabs[0].selected = true;
    const mode = Zotero.Prefs.getForWindow(win, "search.quicksearch-mode");
    const geometry = { screenX: win.screenX, screenY: win.screenY, width: win.outerWidth, height: win.outerHeight,
      sizemode: win.document.documentElement.getAttribute("sizemode") };
    windows.push({ tabs, mode, geometry, active: owner === win });
  }
  if (!windows.length) throw new Error(t("没有可收藏的标签页"));
  return windows;
}

function liveRow(row) {
  const source = { C: Zotero.Collections, S: Zotero.Searches, L: Zotero.Libraries }[row[0]];
  if (!source) return true; // Virtual rows (e.g. Unfiled) belong to Zotero.
  if (!/^[CSL]\d+$/u.test(row)) return false;
  const target = source.get(Number(row.slice(1)));
  return !!target && !target.deleted;
}

export async function sessionForWorkspace(entry) {
  const windows = [];
  let skipped = 0;
  for (const saved of entry.windows) {
    const tabs = [];
    for (const tab of saved.tabs) {
      const { type, title, pinned, selected } = tab;
      const data = {};
      if (type === "library") {
        const state = data.state = clone(tab.state);
        state.collections = state.collections.filter(liveRow);
        if (state.collections.length !== tab.state.collections.length) {
          skipped++;
          if (!state.collections.length || tab.query) continue;
          if (!state.collections.includes(state.focusedCollection)) state.focusedCollection = state.collections[0];
        }
        if (tab.query) data.state = libraryStateWithQuery(state, tab.query);
      } else {
        if (!Zotero.Libraries.get(tab.libraryID)) { skipped++; continue; }
        const itemID = Zotero.Items.getIDFromLibraryAndKey(tab.libraryID, tab.key);
        const item = itemID && await Zotero.Items.getAsync(itemID);
        if (!item || item.deleted || (type === "note" ? !item.isNote() : !item.attachmentReaderType)) { skipped++; continue; }
        if (item.parentID) {
          const parent = await Zotero.Items.getAsync(item.parentID);
          if (!parent || parent.deleted) { skipped++; continue; }
        }
        data.itemID = item.id;
        if (tab.primaryViewState) data.primaryViewState = clone(tab.primaryViewState);
        if (tab.secondViewState) data.secondViewState = clone(tab.secondViewState);
      }
      tabs.push({ type, title, pinned, selected, data });
    }
    if (!tabs.length) continue;
    if (!tabs.some(tab => tab.selected)) tabs[0].selected = true;
    const settings = saved.mode ? { prefs: { "search.quicksearch-mode": saved.mode } } : {};
    windows.push({ active: saved.active, state: { type: "pane", geometry: saved.geometry, tabs, settings } });
  }
  return { windows, skipped };
}

export class Workspaces {
  constructor(app, io = profileJSONStore(file, maxBytes)) {
    this.app = app; this.io = io; this.entries = []; this.writing = Promise.resolve(); this.listeners = new Set();
  }
  async init() {
    try {
      const text = await this.io.read();
      this.entries = text == null ? [] : parseWorkspaces(text);
      this.unavailable = false;
    } catch { this.unavailable = true; }
  }
  change(edit, expected) {
    const job = this.writing.then(async () => {
      if (this.unavailable) throw invalid();
      if (expected && !this.entries.some(entry => entry.name === expected.name && entry.savedAt === expected.savedAt)) {
        throw new Error(t("工作空间已变更，请重新选择"));
      }
      const entries = edit([...this.entries]);
      const text = JSON.stringify({ schemaVersion: 1, entries });
      if (new TextEncoder().encode(text).length > maxBytes) throw new Error(t("工作空间文件过大，请先删除不需要的收藏"));
      const checked = parseWorkspaces(text);
      await this.io.write(text);
      this.entries = checked;
      for (const listener of this.listeners) {
        try { listener(); } catch (error) { this.app.logError(error); }
      }
    });
    this.writing = job.catch(() => {});
    return job;
  }
  save(name, owner, replace = false, expected) {
    return this.saveSnapshot(name, captureWorkspace(this.app, owner), replace, expected);
  }
  saveSnapshot(name, windows, replace = false, expected) {
    name = name.trim();
    if (!name) throw new Error(t("请输入工作空间名称"));
    return this.change(entries => {
      const index = entries.findIndex(w => w.name === name);
      if (index >= 0 && !replace) throw new Error(t("已有同名工作空间"));
      if (index < 0 && replace) throw new Error(t("工作空间已变更，请重新打开命令面板"));
      const previous = entries[index]?.savedAt;
      const savedAt = Math.max(Date.now(), Number.isSafeInteger(previous) ? previous + 1 : 0);
      entries.splice(index < 0 ? entries.length : index, index < 0 ? 0 : 1, { name, windows, savedAt });
      return entries;
    }, expected);
  }
  rename(name, next, expected) {
    next = next.trim();
    return this.change(entries => {
      if (!next) throw new Error(t("请输入工作空间名称"));
      if (!entries.some(w => w.name === name)) throw new Error(t("工作空间已变更，请重新打开命令面板"));
      if (name !== next && entries.some(w => w.name === next)) throw new Error(t("已有同名工作空间"));
      return entries.map(w => w.name === name ? { ...w, name: next } : w);
    }, expected);
  }
  remove(name, expected) { return this.change(entries => entries.filter(w => w.name !== name), expected); }
  async restore(name) {
    if (this.restoring) throw new Error(t("正在恢复工作空间"));
    this.restoring = true;
    try {
      await this.writing;
      const entry = this.entries.find(w => w.name === name);
      if (!entry) throw new Error(t("工作空间已变更，请重新打开命令面板"));
      const { windows, skipped } = await sessionForWorkspace(entry);
      if (!windows.length) throw new Error(t("收藏的标签页都已不可用"));
      if (this.app.stopped) return;
      const opened = windows.map(({ state }) => Zotero.openMainWindow({ sessionState: state }));
      // Each client window restores its own tab order and keeps background
      // readers unloaded. Wait for the selected tab, including plugin filters.
      await Promise.all(opened.map(async (win, i) => {
        const deadline = Date.now() + 30000;
        const count = windows[i].state.tabs.length;
        while (!this.app.stopped && !win.closed && Date.now() < deadline && !(win.Zotero_Tabs?._tabs?.length >= count && win.Zotero_Tabs.selectedID)) {
          await Zotero.Promise.delay(25);
        }
        if (this.app.stopped || win.closed) return;
        const tabs = win.Zotero_Tabs;
        if (!tabs?.selectedID || tabs._tabs.length < count) throw new Error(t("主窗口未能准备就绪，请重试"));
        const selected = tabs.selectedID;
        await tabs.getLoadPromise(selected);
        if (this.app.stopped || win.closed) return;
        await this.app.registerWindow(win);
        const view = win.ZoteroPane.getLibraryView(selected);
        if (view) await this.app.registerLibraryView(win, view);
      }));
      const active = opened[windows.findIndex(w => w.active)] || opened[0];
      if (!this.app.stopped && !active.closed) active.focus();
      return { windows: opened, skipped };
    } finally { this.restoring = false; }
  }
  commands(win) {
    if (!win.Zotero_Tabs?.addLibraryTab || !win.ZoteroPane?.getLibraryView) return [];
    const commands = [
      ["workspace-save", "收藏当前工作空间（所有窗口）…", () => this.app.launcherFor(win).showWorkspaces("save"), ""],
      ["workspace-manage", "管理工作空间…", () => this.app.launcherFor(win).showWorkspaces(), ""]
    ];
    for (const { name } of this.entries) commands.push(["workspace:" + name, t("恢复工作空间 · {name}", { name }), async () => {
      const result = await this.restore(name);
      if (result?.skipped) Services.prompt.alert(win, t("工作空间"), t("已跳过 {count} 个不可用的标签页或目录", { count: result.skipped }));
    }, ""]);
    return commands;
  }
}

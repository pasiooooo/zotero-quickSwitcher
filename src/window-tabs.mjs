// SPDX-License-Identifier: AGPL-3.0-or-later
import { t } from "./i18n.mjs";
import { plainText } from "./core.mjs";

export function tabKind(win, tab) {
  const type = tab.type?.replace(/-(?:unloaded|loading)$/u, "");
  if (type === "library" || tab.id === "zotero-pane") return "library";
  return type || (win.Zotero_Tabs.isLibraryTab?.(tab.id) ? "library" : "reader");
}

export function libraryInfo(win, tab) {
  const pane = win.ZoteroPane;
  const active = pane.getLibraryView ? pane.getLibraryView(tab.id) : pane;
  const view = active?.loaded === false ? null : active;
  const rows = view?.getCollectionTreeRows?.() || view?.collectionsView?.getSelectedRows?.() || [];
  const id = rows[0]?.id || tab.data?.state?.focusedCollection || tab.data?.state?.collections?.[0];
  const kind = id?.startsWith("S") ? "search" : id?.startsWith("C") ? "collection" : "library";
  const title = rows.map(row => row.getName?.() || row.ref?.name).filter(Boolean).join(", ")
    || plainText(tab.title || "") || t("文库");
  const libraryID = rows[0]?.ref?.libraryID || view?.collectionsView?.getSelectedLibraryIDs?.()[0];
  const library = libraryID && Zotero.Libraries.get(libraryID)?.name;
  const query = view?.getElement?.("zotero-tb-search")?.value ?? tab.data?.state?.qsQuery?.rawText ?? tab.data?.state?.quickSearch ?? "";
  return { kind, title, libraryID, searchText: typeof query === "string" ? query : "",
    detail: [library !== title && library, typeof query === "string" && query].filter(Boolean).join(" · ") };
}

// A default library is a real navigation target. Use it as the section
// heading, never consume user-created pinned searches or other library tabs.
export function windowContexts(windows) {
  const contexts = new Map(), counts = new Map();
  for (const win of windows) {
    const tabs = win.Zotero_Tabs?._tabs || [];
    const home = tabs.find(tab => tab.id === "zotero-pane" && tab.pinned)
      || tabs.find(tab => tab.pinned && tabKind(win, tab) === "library" && tab.closable === false);
    const info = home && libraryInfo(win, home);
    const label = info?.title || (tabs.some(tab => tabKind(win, tab) === "library") ? t("文库")
      : tabs.length && tabs.every(tab => tabKind(win, tab) === "note") ? t("笔记") : t("阅读器"));
    const number = (counts.get(label) || 0) + 1;
    counts.set(label, number);
    contexts.set(win, { home, info, label: number === 1 ? label : label + " · " + number });
  }
  return contexts;
}

export function tabDescription(row) {
  const kind = { library: "文库", collection: "文件夹", search: "已保存的搜索", note: "笔记" }[row.tabKind];
  return [row.pinned && t("已固定"), kind ? t(kind) : row.format, row.pageIndex != null && t("第 {page} 页", { page: row.pageIndex + 1 }),
    row.detail, row.current && t("当前标签页")].filter(Boolean).join(" · ");
}

export function orderTabs(rows, grouped) {
  return rows.sort((a, b) => grouped ? a.windowNumber - b.windowNumber || Number(!!b.home) - Number(!!a.home) || a.tabIndex - b.tabIndex
    : Number(a.current) - Number(b.current) || b.recent - a.recent || b.visitOrder - a.visitOrder);
}

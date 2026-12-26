// SPDX-License-Identifier: AGPL-3.0-or-later
import { element as h } from "./dom.mjs";
import { t, locale, localize } from "./i18n.mjs";

export async function localPDF(itemID, attachmentID) {
  const preferred = attachmentID && await Zotero.Items.getAsync(attachmentID);
  let hasPDF = !!preferred && preferred.isPDFAttachment();
  if (hasPDF) {
    const path = await preferred.getFilePathAsync();
    if (path) return { attachmentID, path };
  }
  const item = await Zotero.Items.getAsync(itemID), seen = new Set(hasPDF ? [attachmentID] : []);
  for (const attachment of item.isRegularItem() ? await item.getBestAttachments() : [item]) {
    if (seen.has(attachment.id) || !attachment.isPDFAttachment()) continue;
    seen.add(attachment.id); hasPDF = true;
    const path = await attachment.getFilePathAsync();
    if (path) return { attachmentID: attachment.id, path };
  }
  return { unavailable: hasPDF ? "PDF 不在本机" : "无 PDF 附件" };
}

export async function initialPDFPage(row, attachmentID) {
  if (row.kind === "outline" && row.attachmentID === attachmentID && Number.isSafeInteger(row.pageIndex) && row.pageIndex >= 0) return row.pageIndex;
  if (!["tab", "reader"].includes(row.kind) || row.attachmentID !== attachmentID) return 0;
  let pageIndex;
  try {
    const reader = row.kind === "reader" ? row.reader : Zotero.Reader?.getByTabID(row.tabID);
    if (reader?.itemID === attachmentID && !row.win?.closed) {
      const state = reader._internalReader?._state;
      pageIndex = (state?.primary === false ? state.secondaryViewStats : state?.primaryViewStats)?.pageIndex;
    }
    if (pageIndex == null && row.kind === "tab" && !row.win?.closed) {
      const tab = row.win?.Zotero_Tabs?._tabs?.find(t => t.id === row.tabID && t.data?.itemID === attachmentID);
      pageIndex = tab?.data?.primaryViewState?.pageIndex;
    }
  } catch { /* Unloaded readers can still have a stored reading position. */ }
  if (!Number.isSafeInteger(pageIndex) || pageIndex < 0) {
    try { pageIndex = (await Zotero.Items.getAsync(attachmentID)).getAttachmentLastPageIndex?.(); }
    catch { return 0; }
  }
  return Number.isSafeInteger(pageIndex) && pageIndex >= 0 ? pageIndex : 0;
}

// Each iframe has one session. Within it, only the latest request may publish.
class PDFFrame {
  constructor(win) { this.win = win; this.revision = 0; }
  queue(packet) {
    this.packet = { ...packet, request: this.revision };
    if (this.frameReady) return this.send();
    if (this.frame) return;
    const win = this.win, session = this.session = win.crypto.randomUUID();
    const frame = this.frame = h(win.document, "iframe", { src: `chrome://quickswitcher/content/pdf-preview.html?session=${session}`,
      ...(this.root ? { class: "qs-pdf-frame", l10n: { title: "PDF 页面预览" } } : { hidden: true }) });
    this.onMessage = event => {
      const data = event.data;
      // Gecko can hide the source for chrome messages. Still require our session and origin.
      if (frame !== this.frame || data?.channel !== "quickswitcher-pdf" || data.session !== session
        || (event.source !== frame.contentWindow && !(event.source === null && event.origin === "chrome://quickswitcher"))) return;
      if (data.type === "ready") { this.frameReady = true; win.clearTimeout(this.frameWait); this.send(); }
      else if (!this.frameReady && data.type === "error" && data.request === undefined) this.failedFrame();
      else if (this.frameReady && data.request === this.revision) this.receive(data);
    };
    win.addEventListener("message", this.onMessage);
    if (this.root) this.frameWait = win.setTimeout(() => this.failedFrame(), 10000);
    (this.root || win.document.documentElement).append(frame);
  }
  failedFrame() {
    const waiting = this.packet;
    this.detach();
    if (waiting) this.receive({ type: "error", message: "PDF 组件未能加载" });
  }
  send() {
    const packet = this.packet; this.packet = null;
    if (!packet) return;
    try { this.post(packet); }
    catch { this.receive({ type: "error", message: "PDF 暂不可预览" }); }
  }
  post(packet) {
    const target = this.frame?.contentWindow, data = { channel: "quickswitcher-pdf", session: this.session, ...packet };
    if (packet.bytes) {
      try { return target.postMessage(data, "*", [packet.bytes.buffer]); }
      catch { /* Some host buffers can be cloned but not transferred. */ }
    }
    target?.postMessage(data, "*");
  }
  detach() {
    this.win.clearTimeout(this.frameWait);
    if (this.onMessage) this.win.removeEventListener("message", this.onMessage);
    this.post({ type: "destroy" });
    this.frame?.remove(); this.frame = this.packet = null; this.frameReady = false;
  }
  destroy() { this.revision++; this.detach(); }
}

export class PDFOutlineLoader extends PDFFrame {
  async read(path) {
    this.finish(new Error("Outline loading cancelled"));
    const request = ++this.revision, bytes = await IOUtils.read(path);
    if (request !== this.revision) throw new Error("Outline loading cancelled");
    if (this.win.closed) throw new Error(t("主窗口已关闭，请重试"));
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.timeout = this.win.setTimeout(() => this.finish(new Error(t("PDF 大纲读取超时"))), 60000);
      this.queue({ type: "outline", bytes });
    });
  }
  receive(data) {
    if (data.type === "outline" && Array.isArray(data.rows)) this.finish(null, data.rows);
    else if (data.type === "error") this.finish(new Error(t(data.message)));
  }
  finish(error, value) {
    if (!this.pending) return;
    const { resolve, reject } = this.pending; this.pending = this.packet = null; this.win.clearTimeout(this.timeout);
    if (error) reject(error); else resolve(value);
  }
  destroy() { this.finish(new Error("Outline loading cancelled")); super.destroy(); }
}

export class PDFPreview extends PDFFrame {
  constructor(win, { onClose, onScroll } = {}) {
    super(win); this.onClose = onClose; this.onScroll = onScroll; this.recent = new Map();
    this.status = h(win.document, "p", { class: "qs-pdf-status", role: "status" });
    this.root = h(win.document, "section", { class: "qs-pdf-preview", l10n: { "aria-label": "PDF 预览" } }, [this.status]);
  }
  show(state, text) {
    this.root.dataset.state = state; this.status.hidden = !text;
    if (text) localize(this.status, { text });
  }
  receive({ type, page, message, delta }) {
    if (type === "rendered") {
      if (this.current?.stamp) {
        this.recent.delete(this.attachmentID); this.recent.set(this.attachmentID, this.current);
      }
      this.root.dataset.page = String(page); this.show("ready");
    } else if (type === "error") this.show("error", message);
    else if (type === "close") this.onClose?.();
    else if (type === "scroll" && Number.isFinite(delta)) this.onScroll?.(delta);
  }
  async load(row) {
    // The next attachment lookup can be slow or return no PDF at all.
    if (this.root.dataset.page) this.post({ type: "suspend", request: this.revision });
    const request = ++this.revision;
    this.row = row; this.attachmentID = row.attachmentID; this.current = null;
    this.packet = null; delete this.root.dataset.page; this.status.title = ""; this.show("loading", "读取 PDF…");
    try {
      const file = await localPDF(row.itemID, row.attachmentID);
      if (request !== this.revision) return;
      if (file.unavailable) return this.show("unavailable", file.unavailable);
      this.attachmentID = file.attachmentID;
      let stat;
      try { stat = await IOUtils.stat(file.path); } catch { /* Read normally without caching. */ }
      if (request !== this.revision) return;
      const stamp = Number.isSafeInteger(stat?.size) && stat.size > 0 && Number.isFinite(stat.lastModified)
        ? JSON.stringify([file.path, stat.size, stat.lastModified]) : null;
      const cached = this.recent.get(file.attachmentID);
      const hit = cached?.stamp === stamp, bytes = hit ? undefined : await IOUtils.read(file.path);
      if (request !== this.revision) return;
      const pageIndex = await initialPDFPage(row, file.attachmentID);
      if (request !== this.revision) return;
      // Retain at most two documents, or just the current one if it exceeds 8 MiB.
      if (!hit) {
        const large = bytes.byteLength > 8 * 1024 * 1024;
        this.recent.delete(file.attachmentID);
        if (large || this.large) this.recent.clear();
        if (this.recent.size === 2) this.recent.delete(this.recent.keys().next().value);
        this.large = large;
      }
      this.current = hit ? cached : { id: request, stamp: bytes.byteLength === stat?.size ? stamp : null };
      const keep = Array.from(this.recent.values(), doc => doc.id);
      this.queue({ type: "load", documentID: this.current.id, keep, bytes, pageIndex, ...this.language() });
    } catch (error) {
      if (request !== this.revision) return;
      this.status.title = error.message || String(error); this.show("error", "PDF 暂不可预览");
    }
  }
  language() {
    return { locale: locale(), labels: { title: t("PDF 预览"), navigation: t("PDF 翻页"), previous: t("上一页"), next: t("下一页"), page: t("PDF 第 {page} 页，共 {pages} 页") } };
  }
  refreshLanguage() {
    if (this.frameReady) this.post({ type: "language", ...this.language() });
    else if (this.packet) Object.assign(this.packet, this.language());
  }
  invalidate(ids = []) {
    const changed = ids.map(Number);
    for (const id of changed) this.recent.delete(id);
    if (this.row && changed.includes(this.attachmentID)) this.load(this.row);
  }
  destroy() { super.destroy(); this.recent.clear(); this.row = this.current = null; this.root.remove(); }
}

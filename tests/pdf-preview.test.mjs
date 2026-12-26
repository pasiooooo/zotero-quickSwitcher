import test from "node:test";
import assert from "node:assert/strict";
import { initialPDFPage, localPDF, PDFPreview, PDFOutlineLoader } from "../src/pdf-preview.mjs";

function attachment(id, path, isPDF = true) {
  return { id, isRegularItem: () => false, isPDFAttachment: () => isPDF, getFilePathAsync: async () => path };
}
function library(items) { globalThis.Zotero = { Items: { getAsync: async id => items.get(id) } }; }
test("opened tab previews read the current focused PDF pane rather than cached primary positions", async () => {
  library(new Map([[4, { getAttachmentLastPageIndex: () => 1 }]]));
  const state = { primary: true, primaryViewStats: { pageIndex: 12 }, secondaryViewStats: { pageIndex: 24 } };
  const reader = { itemID: 4, _internalReader: { _state: state } };
  Zotero.Reader = { getByTabID: id => id === "tab-4" ? reader : null };
  const row = { kind: "tab", tabID: "tab-4", attachmentID: 4 };
  assert.equal(await initialPDFPage(row, 4), 12);
  state.primary = false; assert.equal(await initialPDFPage(row, 4), 24);
  state.secondaryViewStats.pageIndex = 0; assert.equal(await initialPDFPage(row, 4), 0);
  assert.deepEqual(state.primaryViewStats, { pageIndex: 12 });
});
test("separate readers of one PDF keep their own live page and closed or unloaded tabs use the stored page", async () => {
  library(new Map([[4, { getAttachmentLastPageIndex: () => 7 }]]));
  const reader = index => ({ itemID: 4, _internalReader: { _state: { primary: true, primaryViewStats: { pageIndex: index } } } });
  const a = { kind: "reader", attachmentID: 4, reader: reader(2) }, b = { ...a, reader: reader(18) };
  assert.equal(await initialPDFPage(a, 4), 2); assert.equal(await initialPDFPage(b, 4), 18);
  a.win = { closed: true }; assert.equal(await initialPDFPage(a, 4), 7);
  assert.equal(await initialPDFPage({ kind: "tab", attachmentID: 4, tabID: "unloaded" }, 4), 7);
});
test("invalid or absent reading positions fall back safely and never apply an EPUB or another PDF position", async () => {
  let saved = 3;
  library(new Map([[4, { getAttachmentLastPageIndex: () => saved }]]));
  const state = { primary: true, primaryViewStats: { pageIndex: NaN } };
  const row = { kind: "reader", attachmentID: 4, reader: { itemID: 4, _internalReader: { _state: state } } };
  assert.equal(await initialPDFPage(row, 4), 3);
  for (const value of [-1, NaN, Infinity, 1.5, undefined, "4"]) { saved = value; assert.equal(await initialPDFPage(row, 4), 0); }
  assert.equal(await initialPDFPage(row, 5), 0);
  assert.equal(await initialPDFPage({ ...row, kind: "item" }, 4), 0);
  Object.defineProperty(row.reader, "_internalReader", { get: () => { throw new Error("unavailable"); } }); saved = 6;
  assert.equal(await initialPDFPage(row, 4), 6);
});
test("PDF preview prefers the selected reader attachment and otherwise the first available native PDF", async () => {
  const missing = attachment(2, false), available = attachment(3, "/paper.pdf"), reader = attachment(4, "/reader.pdf"), epub = attachment(5, "/book.epub", false);
  const parent = { isRegularItem: () => true, getBestAttachments: async () => [missing, epub, available] };
  library(new Map([[1, parent], [2, missing], [3, available], [4, reader], [5, epub], [6, false]]));
  assert.deepEqual(await localPDF(1, 4), { attachmentID: 4, path: "/reader.pdf" });
  assert.deepEqual(await localPDF(1, 5), { attachmentID: 3, path: "/paper.pdf" });
  assert.deepEqual(await localPDF(1, 6), { attachmentID: 3, path: "/paper.pdf" });
  assert.deepEqual(await localPDF(3), { attachmentID: 3, path: "/paper.pdf" });
  assert.deepEqual(await localPDF(2), { unavailable: "PDF 不在本机" });
  assert.deepEqual(await localPDF(5), { unavailable: "无 PDF 附件" });
});

function windowFixture() {
  const messages = [], listeners = new Map();
  class Node {
    constructor() { this.children = []; this.dataset = {}; this.style = {}; this.attributes = {}; }
    setAttribute(name, value) { this.attributes[name] = value; }
    append(...children) { this.children.push(...children); }
    remove() { this.removed = true; }
    addEventListener() {}
  }
  const win = { crypto: { randomUUID: () => "fixture-session" }, setTimeout, clearTimeout, document: { createElementNS: (_, name) => {
    const node = new Node(); if (name === "iframe") node.contentWindow = { postMessage: value => messages.push(value) }; return node;
  } }, addEventListener: (type, listener) => listeners.set(type, listener), removeEventListener: (type, listener) => { if (listeners.get(type) === listener) listeners.delete(type); } };
  return { win, messages, listeners };
}
test("preview creation does no PDF I/O and closing during attachment lookup prevents a later read or frame", async () => {
  const fixture = windowFixture(); let resolvePath, reads = 0;
  library(new Map([[1, { isRegularItem: () => false, isPDFAttachment: () => true, id: 1, getFilePathAsync: () => new Promise(resolve => { resolvePath = resolve; }) }]]));
  globalThis.IOUtils = { read: async () => { reads++; return new Uint8Array([1]); } };
  const preview = new PDFPreview(fixture.win);
  assert.equal(reads, 0); assert.equal(preview.frame, undefined);
  const pending = preview.load({ itemID: 1 });
  await new Promise(setImmediate); preview.destroy(); resolvePath("/late.pdf"); await pending;
  assert.equal(reads, 0); assert.equal(preview.frame, null); assert.equal(fixture.listeners.size, 0);
});
test("PDF data waits for its own frame, sends once, and destruction retires messages and resources", async () => {
  const fixture = windowFixture(); library(new Map([[1, attachment(1, "/preview.pdf")]]));
  globalThis.IOUtils = { read: async () => new Uint8Array([37, 80, 68, 70]) };
  let closed = 0, scroll = 0;
  const preview = new PDFPreview(fixture.win, { onClose: () => closed++, onScroll: delta => scroll += delta });
  await preview.load({ itemID: 1 });
  assert.equal(fixture.messages.length, 0);
  const notify = (type, values = {}, source = preview.frame.contentWindow, origin) => preview.onMessage({ source, origin, data: { channel: "quickswitcher-pdf", session: preview.session, request: preview.revision, type, ...values } });
  notify("ready", {}, {}); assert.equal(fixture.messages.length, 0);
  notify("ready", { session: "other" }, null, "chrome://quickswitcher"); notify("ready", {}, null, "chrome://other"); assert.equal(fixture.messages.length, 0);
  notify("ready", {}, null, "chrome://quickswitcher"); notify("ready"); assert.equal(fixture.messages.length, 1); assert.deepEqual([...fixture.messages[0].bytes], [37, 80, 68, 70]);
  assert.equal(fixture.messages[0].pageIndex, 0);
  assert.equal(preview.root.dataset.state, "loading"); assert.equal(preview.root.dataset.page, undefined);
  notify("height", { height: 640 }); assert.equal(preview.frame.style.height, undefined);
  notify("rendered", { page: 1 }); assert.equal(preview.root.dataset.state, "ready");
  assert.equal(preview.root.dataset.page, "1"); assert.equal(preview.status.hidden, true);
  notify("error", { message: "PDF 暂不可预览" });
  assert.equal(preview.root.dataset.page, "1"); assert.equal(preview.status.hidden, false);
  notify("rendered", { page: 3 }); assert.equal(preview.status.hidden, true); assert.equal(preview.root.dataset.page, "3");
  notify("scroll", { delta: 72 }); notify("close"); assert.equal(scroll, 72); assert.equal(closed, 1);
  const frame = preview.frame; preview.destroy(); assert.equal(frame.removed, true); assert.equal(fixture.messages.at(-1).type, "destroy"); assert.equal(fixture.listeners.size, 0);
});
test("lazy preview reads the latest tab page after file I/O and sends a zero-based starting page", async () => {
  const fixture = windowFixture(); library(new Map([[4, attachment(4, "/preview.pdf")]]));
  const state = { primary: true, primaryViewStats: { pageIndex: 1 } };
  Zotero.Reader = { getByTabID: () => ({ itemID: 4, _internalReader: { _state: state } }) };
  let releaseRead;
  globalThis.IOUtils = { read: () => new Promise(resolve => { releaseRead = resolve; }) };
  const preview = new PDFPreview(fixture.win);
  const pending = preview.load({ kind: "tab", tabID: "tab-4", itemID: 4, attachmentID: 4 });
  await new Promise(setImmediate); state.primaryViewStats.pageIndex = 9; releaseRead(new Uint8Array([1])); await pending;
  preview.onMessage({ source: preview.frame.contentWindow, data: { channel: "quickswitcher-pdf", session: preview.session, type: "ready" } });
  assert.equal(fixture.messages[0].pageIndex, 9); assert.equal(state.primaryViewStats.pageIndex, 9);
  preview.destroy();
});
test("missing and failed local PDFs keep a readable status without constructing a reader", async () => {
  const fixture = windowFixture(); library(new Map([[1, attachment(1, false)]]));
  const preview = new PDFPreview(fixture.win); await preview.load({ itemID: 1 });
  assert.equal(preview.root.dataset.state, "unavailable"); assert.equal(preview.status.textContent, "PDF 不在本机"); assert.equal(preview.frame, undefined);
  library(new Map([[2, attachment(2, "/failed.pdf")]])); globalThis.IOUtils = { read: async () => { throw new Error("locked"); } };
  await preview.load({ itemID: 2 }); assert.equal(preview.root.dataset.state, "error"); assert.equal(preview.status.title, "locked"); preview.destroy();
});

test("background outline batches reuse one iframe and reject responses from an earlier PDF request", async () => {
  const f = windowFixture(); f.win.document.documentElement = { append() {} };
  globalThis.IOUtils = { read: async () => new Uint8Array([37, 80, 68, 70]) };
  const loader = new PDFOutlineLoader(f.win), rows = [{ title: "Methods", outlineKey: "0" }];
  const first = loader.read("/one.pdf"); await new Promise(setImmediate);
  const frame = loader.frame;
  const notify = (type, request, source = frame.contentWindow, session = loader.session) => f.listeners.get("message")({ source, data: { channel: "quickswitcher-pdf", type, request, session, rows } });
  notify("ready"); assert.equal(f.messages.length, 1); const one = f.messages[0].request;
  notify("outline", one, {}); notify("outline", one, frame.contentWindow, "wrong-session"); assert.ok(loader.pending);
  notify("outline", one); assert.deepEqual(await first, rows); assert.equal(loader.frame, frame); assert.equal(frame.removed, undefined);
  const second = loader.read("/two.pdf"); await new Promise(setImmediate); const two = f.messages[1].request;
  assert.notEqual(one, two); assert.equal(loader.frame, frame);
  notify("outline", one); assert.ok(loader.pending); notify("outline", two); assert.deepEqual(await second, rows);
  const cancelled = loader.read("/cancelled.pdf"); await new Promise(setImmediate); loader.destroy();
  await assert.rejects(cancelled, /cancelled/); assert.equal(f.listeners.size, 0); assert.equal(frame.removed, true);
});

function* sequences(values, length) {
  if (!length) yield [];
  else for (const value of values) for (const rest of sequences(values, length - 1)) yield [value, ...rest];
}

test("local PDF preference is stable over missing, repeated and mixed attachments, without mutating the library", async () => {
  const choices = [attachment(1, false), attachment(2, "/a"), attachment(3, "/b"), attachment(4, "/c", false)];
  for (const list of sequences(choices, 3)) for (const first of [null, ...choices]) {
    let enumerated = 0;
    const parent = { isRegularItem: () => true, getBestAttachments: async () => { enumerated++; return Object.freeze(list); } };
    library(new Map([[5, parent], ...choices.map(a => [a.id, a])]));
    const ids = [first, ...list].filter(Boolean).map(a => a.id).filter(id => id !== 4);
    const id = ids.find(id => id !== 1);
    assert.deepEqual(await localPDF(5, first?.id), id ? { attachmentID: id, path: id === 2 ? "/a" : "/b" }
      : { unavailable: ids.length ? "PDF 不在本机" : "无 PDF 附件" });
    if (first?.id === id && id) assert.equal(enumerated, 0);
  }
});

test("reading positions depend only on matching attachment, focused pane, validity and window state", async () => {
  const indices = [undefined, -1, 0, 1, 7, 0.5, "1", NaN, Infinity, Number.MAX_SAFE_INTEGER, 2 ** 53];
  const valid = n => typeof n === "number" && n % 1 === 0 && n >= 0 && n <= 2 ** 53 - 1;
  for (const [live, saved] of sequences(indices, 2)) for (const [primary, closed, same] of sequences([false, true], 3)) {
    library(new Map([[1, { getAttachmentLastPageIndex: () => saved }]]));
    const state = { primary, primaryViewStats: { pageIndex: primary ? live : 9 }, secondaryViewStats: { pageIndex: primary ? 9 : live } };
    const reader = { itemID: 1, _internalReader: { _state: state } };
    Zotero.Reader = { getByTabID: () => reader };
    for (const kind of ["tab", "reader", "item", "outline"]) {
      const expected = !same || kind === "item" ? 0 : kind === "outline" ? (valid(live) ? live : 0)
        : !closed && valid(live) ? live : valid(saved) ? saved : 0;
      assert.equal(await initialPDFPage({ kind, reader, pageIndex: live, attachmentID: same ? 1 : 2, win: { closed } }, 1), expected);
    }
  }
});

function reply(preview, type, request = preview.revision, extra = {}) {
  preview.onMessage({ source: preview.frame.contentWindow, data: { channel: "quickswitcher-pdf", session: preview.session, type, request, ...extra } });
}

test("only acknowledged documents can hit; hovering, eviction and stale replies follow a two-entry LRU model", async () => {
  library(new Map([1, 2, 3].map(id => [id, attachment(id, String(id))])));
  globalThis.IOUtils = { stat: async () => ({ size: 1, lastModified: 1 }), read: async path => Uint8Array.of(+path) };
  for (const path of sequences([1, 2, 3], 5)) {
    const f = windowFixture(), model = [], p = new PDFPreview(f.win);
    for (const itemID of path) {
      await p.load({ itemID });
      if (!f.messages.length) reply(p, "ready");
      const packet = f.messages.at(-1), hit = model.find(d => d.itemID === itemID);
      assert.equal(packet.bytes?.[0], hit ? undefined : itemID);
      assert.equal(packet.documentID, hit?.id ?? packet.request);
      if (hit) model.splice(model.indexOf(hit), 1);
      else if (model.length === 2) model.shift();
      assert.deepEqual(new Set(packet.keep), new Set([...model.map(m => m.id), ...(hit ? [hit.id] : [])]));
      for (const type of ["rendered", "error"]) reply(p, type, packet.request - 1, { page: 99 });
      assert.equal(p.root.dataset.state, "loading"); assert.equal(p.root.dataset.page, undefined);
      reply(p, "rendered", packet.request, { page: 1 });
      model.push({ itemID, id: packet.documentID });
      assert.equal(p.root.dataset.page, "1"); assert.equal(p.recent.size, model.length);
    }
    assert.equal(p.root.children.length, 2); p.destroy(); assert.equal(p.recent.size, 0);
  }
});

test("each fingerprint component, failed stat/read, unconfirmed load and large document transition prevents stale reuse", async () => {
  for (const change of ["path", "id", "size", "time", "no stat", "short read", "unconfirmed", "error", "large"]) {
    const f = windowFixture(), p = new PDFPreview(f.win);
    let path = "/a", size = 1, lastModified = 1, id = 1;
    const setUp = () => library(new Map([[id, attachment(id, path)]]));
    globalThis.IOUtils = { stat: async () => ({ size, lastModified }), read: async () => new Uint8Array(change === "short read" ? 2 : size) };
    setUp(); await p.load({ itemID: id }); reply(p, "ready");
    if (change !== "unconfirmed") reply(p, change === "error" ? "error" : "rendered", 1, { page: 1, message: "PDF 暂不可预览" });
    if (change === "path") path = "/b";
    if (change === "id") id++;
    if (change === "size") size++;
    if (change === "time") lastModified++;
    if (change === "no stat") IOUtils.stat = async () => { throw Error("stat"); };
    if (change === "large") size = 8 * 1024 * 1024 + 1;
    setUp(); await p.load({ itemID: id }); assert.ok(f.messages.at(-1).bytes, change);
    if (change === "large") {
      assert.deepEqual(f.messages.at(-1).keep, []); reply(p, "rendered", 2, { page: 1 });
      await p.load({ itemID: id, kind: "outline", attachmentID: id, pageIndex: 7 });
      assert.equal(f.messages.at(-1).bytes, undefined); assert.equal(f.messages.at(-1).pageIndex, 7);
      size = 1; await p.load({ itemID: id }); assert.deepEqual(f.messages.at(-1).keep, []);
    }
    p.destroy();
  }
});

test("cancellation or replacement during any I/O stage never publishes an old result or error", async () => {
  library(new Map()); globalThis.IOUtils = {};
  for (const step of ["path", "stat", "read", "page"]) for (const [close, fail] of sequences([false, true], 2)) {
    const f = windowFixture(), p = new PDFPreview(f.win), gate = Promise.withResolvers();
    const a = attachment(1, "/a"); let lookups = 0;
    if (step === "path") a.getFilePathAsync = () => gate.promise;
    Zotero.Items.getAsync = async id => id === 2 ? attachment(2, "/b") : step === "page" && ++lookups === 2 ? gate.promise : a;
    IOUtils.stat = async path => path === "/a" && step === "stat" ? gate.promise : { size: 1, lastModified: 1 };
    IOUtils.read = async path => path === "/a" && step === "read" ? gate.promise : Uint8Array.of(path === "/a" ? 1 : 2);
    const request = p.load({ itemID: 1, attachmentID: 1, kind: "tab" }); await new Promise(setImmediate);
    if (close) p.destroy(); else { await p.load({ itemID: 2 }); reply(p, "ready"); reply(p, "rendered", 2, { page: 1 }); }
    if (fail) gate.reject(Error("stale")); else gate.resolve(({ path: "/a", stat: { size: 1 }, read: Uint8Array.of(1), page: a })[step]);
    await request;
    assert.deepEqual(f.messages.map(m => m.bytes?.[0]), close ? [] : [2]);
    if (!close) { assert.equal(p.root.dataset.state, "ready"); p.destroy(); }
    assert.equal(f.listeners.size, 0);
  }
});

test("only the newest queued PDF crosses the handshake, once, for all ready positions", async () => {
  library(new Map([1, 2, 3].map(id => [id, attachment(id, String(id))])));
  globalThis.IOUtils = { read: async path => Uint8Array.of(+path) };
  for (const readyAt of [1, 2, 3]) for (const gecko of [true, false]) {
    const f = windowFixture(), p = new PDFPreview(f.win);
    for (const itemID of [1, 2, 3]) {
      await p.load({ itemID });
      const ready = { source: gecko ? null : p.frame.contentWindow, origin: "chrome://quickswitcher", data: { channel: "quickswitcher-pdf", session: p.session, type: "ready" } };
      p.onMessage({ ...ready, source: {} }); p.onMessage({ ...ready, source: null, origin: "http://localhost" });
      p.onMessage({ ...ready, data: { ...ready.data, session: "other" } });
      if (itemID >= readyAt) { p.onMessage(ready); p.onMessage(ready); }
    }
    assert.deepEqual(f.messages.map(m => m.bytes[0]), [1, 2, 3].slice(readyAt - 1));
    assert.equal(f.messages.some(m => Object.hasOwn(m, "path")), false);
    p.destroy(); assert.equal(f.listeners.size, 0);
  }
});

test("outline replies, including errors, cannot settle a later request across any pair of successive reads", async () => {
  globalThis.IOUtils = { read: async () => Uint8Array.of(1) };
  for (const [late, current] of sequences(["error", "outline"], 2)) {
    const f = windowFixture(); f.win.document.documentElement = { append() {} };
    const loader = new PDFOutlineLoader(f.win);
    const old = assert.rejects(loader.read("a"), /cancelled/); await new Promise(setImmediate); reply(loader, "ready");
    const next = loader.read("b"); await old; await new Promise(setImmediate);
    reply(loader, late, 1, { rows: [1], message: "old" }); assert.ok(loader.pending);
    reply(loader, current, 2, { rows: [2], message: "new" });
    if (current === "outline") assert.deepEqual(await next, [2]); else await assert.rejects(next, /new/);
    loader.destroy(); assert.equal(f.listeners.size, 0);
  }
});

test("same-size, same-time file notifications invalidate only the affected current or background PDF", async () => {
  library(new Map([4, 5].map(id => [id, attachment(id, String(id))])));
  for (const id of [4, 5, 6]) {
    const f = windowFixture(), p = new PDFPreview(f.win); let version = 0;
    globalThis.IOUtils = { stat: async () => ({ size: 1, lastModified: 1 }), read: async () => Uint8Array.of(version) };
    for (const itemID of [4, 5]) {
      await p.load({ itemID }); reply(p, "ready"); reply(p, "rendered", p.revision, { page: 1 });
    }
    version++; p.invalidate([String(id)]); await new Promise(setImmediate);
    assert.equal(p.revision, id === 5 ? 3 : 2);
    assert.equal(f.messages.at(-1).bytes[0], id === 5 ? 1 : 0);
    await p.load({ itemID: 4 }); assert.equal(f.messages.at(-1).bytes?.[0], id === 4 ? 1 : undefined);
    p.destroy(); p.invalidate([4]); assert.equal(f.listeners.size, 0);
  }
});

test("handshake failures allow a fresh frame; stale listeners cannot republish, even with a repeated session in a fixture", async () => {
  library(new Map([[1, attachment(1, "/doc")]])); globalThis.IOUtils = { read: async () => Uint8Array.of(1) };
  for (const fault of ["timeout", "module"]) {
    const f = windowFixture(), p = new PDFPreview(f.win); let timeout;
    f.win.setTimeout = fn => { timeout = fn; return 1; }; f.win.clearTimeout = () => {};
    await p.load({ itemID: 1 }); const old = p.frame, listener = p.onMessage;
    if (fault === "timeout") timeout(); else reply(p, "error", 1, { request: undefined });
    assert.equal(p.root.dataset.state, "error"); assert.ok(old.removed);
    await p.load({ itemID: 1 }); assert.notEqual(p.frame, old);
    listener({ source: null, origin: "chrome://quickswitcher", data: { channel: "quickswitcher-pdf", session: p.session, type: "ready" } });
    assert.equal(f.messages.filter(m => m.type === "load").length, 0);
    reply(p, "ready"); assert.equal(f.messages.at(-1).type, "load"); p.destroy();
  }
});

test("changing selection suspends the visible PDF before the next lookup, even without a replacement PDF", async () => {
  const f = windowFixture(), p = new PDFPreview(f.win), gate = Promise.withResolvers();
  const missing = attachment(2, false); missing.getFilePathAsync = () => gate.promise;
  library(new Map([[1, attachment(1, "/first")], [2, missing]]));
  globalThis.IOUtils = { read: async () => Uint8Array.of(1) };
  await p.load({ itemID: 1 }); reply(p, "ready"); reply(p, "rendered", 1, { page: 5 });
  const load = p.load({ itemID: 2 });
  assert.equal(f.messages.at(-1).type, "suspend"); assert.equal(f.messages.at(-1).request, 1);
  reply(p, "rendered", 1, { page: 6 }); assert.equal(p.root.dataset.state, "loading");
  gate.resolve(false); await load; assert.equal(p.root.dataset.state, "unavailable"); p.destroy();
});

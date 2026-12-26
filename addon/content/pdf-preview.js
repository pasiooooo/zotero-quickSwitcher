// SPDX-License-Identifier: AGPL-3.0-or-later
import { getDocument, GlobalWorkerOptions, PDFWorker } from "resource://zotero/reader/pdf/build/pdf.mjs";
import { readPDFOutline } from "./pdf-outline-data.js";

GlobalWorkerOptions.workerSrc = "resource://zotero/reader/pdf/build/pdf.worker.mjs";
const session = new URL(location.href).searchParams.get("session"), documents = new Map();
const navigation = document.querySelector("nav"), number = document.getElementById("page-number");
const previous = document.getElementById("previous"), next = document.getElementById("next");
// Each document keeps two visited pages; only the active one can have predictions.
const predicted = new Map(), MAX_PAGE_PIXELS = 1500000;
let canvas = document.getElementById("page"), active, worker, rendering, cancelIdle, resizeTimer, lastSize;
let request = 0, page = 1, lastNavigationAt = 0, lastDirection = 0;
let labels = { title: "PDF 预览", navigation: "PDF 翻页", previous: "上一页", next: "下一页", page: "PDF 第 {page} 页，共 {pages} 页" };
const notify = (type, values = {}) => parent.postMessage({ channel: "quickswitcher-pdf", session, request, type, ...values }, "*");
const dimensions = () => [document.documentElement.clientWidth, document.documentElement.clientHeight - navigation.offsetHeight, Math.min(window.devicePixelRatio || 1, 2)];
const labelPage = () => canvas.setAttribute("aria-label", labels.page.replace("{page}", page).replace("{pages}", active.pdf.numPages));
function updateLanguage(message) {
  if (message.locale === document.documentElement.lang || !["zh-CN", "en-US"].includes(message.locale) || !message.labels
    || !Object.keys(labels).every(key => typeof message.labels[key] === "string" && message.labels[key].length < 256)) return;
  labels = message.labels; document.documentElement.lang = message.locale; document.title = labels.title;
  navigation.setAttribute("aria-label", labels.navigation);
  for (const [button, text] of [[previous, labels.previous], [next, labels.next]]) { button.title = text; button.setAttribute("aria-label", text); }
  if (active?.pdf) labelPage();
}
function cancelWork() {
  cancelIdle?.(); cancelIdle = null;
  const old = rendering; rendering = null;
  old?.task?.cancel();
}
function remember(cache, key, target) {
  if (target.width * target.height > MAX_PAGE_PIXELS) return;
  cache.delete(key); cache.set(key, target);
  if (cache.size > 2) cache.delete(cache.keys().next().value);
}

// The next prediction gets its own idle slot, never a loop through the PDF.
function predict({ index, direction, remaining, size }) {
  const nextPage = index + direction;
  if (!remaining || nextPage < 1 || nextPage > active.pdf.numPages) return;
  const idle = window.requestIdleCallback && window.cancelIdleCallback;
  const run = () => {
    if (cancelIdle !== cancel) return;
    cancelIdle = null;
    if (!active || document.hidden || dimensions().join(":") !== lastSize) return;
    draw(nextPage, size, direction, remaining - 1);
  };
  const id = idle ? window.requestIdleCallback(run, { timeout: remaining === 2 ? 50 : 180 }) : window.setTimeout(run, 16);
  const cancel = () => idle ? window.cancelIdleCallback(id) : window.clearTimeout(id);
  cancelIdle = cancel;
}

async function draw(index, size, direction, remaining) {
  const { pdf, pages } = active, key = `${index}:${lastSize}`;
  const job = rendering = { index, size, direction, remaining, key };
  try {
    let target = pages.get(key) || predicted.get(key);
    if (!target) {
      const sheet = await pdf.getPage(index);
      if (rendering !== job) return;
      const [width, height, ratio] = size, natural = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({ scale: Math.min(width / natural.width, height / natural.height) * ratio });
      const w = Math.ceil(viewport.width), h = Math.ceil(viewport.height);
      if (index !== page && w * h > MAX_PAGE_PIXELS) return;
      target = canvas.cloneNode(false);
      target.width = w; target.height = h;
      target.style.width = `${viewport.width / ratio}px`; target.style.height = `${viewport.height / ratio}px`;
      job.task = sheet.render({ canvasContext: target.getContext("2d"), viewport });
      await job.task.promise;
      if (rendering !== job) return;
    }
    if (index !== page) {
      if (!pages.has(key)) remember(predicted, key, target);
      return predict(job);
    }
    predicted.delete(key); remember(pages, key, target);
    if (target !== canvas) {
      const focused = document.activeElement === canvas;
      canvas.replaceWith(target); canvas = target;
      if (focused) canvas.focus({ preventScroll: true });
    }
    number.textContent = `${page} / ${pdf.numPages}`;
    labelPage(); notify("rendered", { page, pages: pdf.numPages });
    predict(job);
  } catch (error) {
    if (rendering === job && index === page && error.name !== "RenderingCancelledException") notify("error", { message: "PDF 暂不可预览" });
  } finally {
    if (rendering === job) rendering = null;
  }
}

function render(direction = 0, remaining = 0) {
  if (!active) return;
  window.clearTimeout(resizeTimer);
  const size = dimensions(); lastSize = size.join(":");
  previous.disabled = page <= 1; next.disabled = page >= active.pdf.numPages;
  // Promote an in-flight prediction, including one still waiting for getPage().
  if (rendering?.key === `${page}:${lastSize}`) {
    rendering.direction = direction; rendering.remaining = remaining;
    return;
  }
  cancelWork();
  if (size[0] > 0 && size[1] > 0) return draw(page, size, direction, remaining);
}
function navigate(delta) {
  if (!active || page + delta < 1 || page + delta > active.pdf.numPages) return;
  const now = window.performance.now(), rapid = lastDirection === delta && now - lastNavigationAt < 320;
  if (delta !== lastDirection) predicted.clear();
  lastNavigationAt = now; lastDirection = delta;
  page += delta; render(delta, rapid ? 2 : 1);
}
function suspend() {
  cancelWork(); predicted.clear(); window.clearTimeout(resizeTimer); active = lastSize = null;
}
function release(keep = []) {
  suspend();
  for (const [id, doc] of documents) if (!keep.includes(id)) {
    documents.delete(id); doc.task.destroy().catch(() => {});
  }
}
function destroy() { release(); worker?.destroy(); worker = null; request = Infinity; }
window.addEventListener("message", async ({ data, source }) => {
  // Chrome callers can hide both source and origin; the parent-created session authenticates them.
  if (!session || data?.channel !== "quickswitcher-pdf" || data.session !== session || (source !== parent && source !== null)) return;
  if (data.type === "destroy") return destroy();
  if (data.type === "language") return updateLanguage(data);
  if (data.type === "suspend" && data.request === request) return suspend();
  if (!["load", "outline"].includes(data.type) || !Number.isSafeInteger(data.request) || data.request <= request) return;
  const outline = data.type === "outline", id = data.documentID ?? data.request;
  if (data.keep !== undefined && (!Array.isArray(data.keep) || new Set([...data.keep, id]).size > 2)) return;
  release(data.keep); request = data.request; updateLanguage(data);
  let doc = documents.get(id);
  try {
    if (!doc) {
      if (!(data.bytes instanceof Uint8Array)) throw new Error("Missing PDF bytes");
      const task = getDocument({ data: data.bytes, worker: outline ? undefined : (worker ||= new PDFWorker()),
        cMapUrl: "resource://zotero/reader/pdf/web/cmaps/", cMapPacked: true,
        standardFontDataUrl: "resource://zotero/reader/pdf/web/standard_fonts/", wasmUrl: "resource://zotero/reader/pdf/web/wasm/",
        isEvalSupported: false, enableXfa: false });
      doc = { task, pages: new Map() }; documents.set(id, doc);
      task.onPassword = () => {
        if (request !== data.request || documents.get(id) !== doc) return;
        notify("error", { message: "PDF 已加密，请在阅读器中打开" }); release(data.keep);
      };
      const pdf = await task.promise;
      if (request !== data.request || documents.get(id) !== doc) return;
      doc.pdf = pdf;
    }
    if (outline) {
      const rows = await readPDFOutline(doc.pdf);
      if (documents.get(id) === doc) { notify("outline", { rows }); release(); }
    } else {
      active = doc; lastNavigationAt = 0; lastDirection = 0;
      page = Number.isSafeInteger(data.pageIndex) && data.pageIndex >= 0 ? Math.min(data.pageIndex + 1, doc.pdf.numPages) : 1;
      await render();
    }
  } catch {
    if (request === data.request && documents.get(id) === doc) { notify("error", { message: "PDF 暂不可预览" }); release(data.keep); }
  }
});
previous.addEventListener("click", () => navigate(-1));
next.addEventListener("click", () => navigate(1));
window.addEventListener("keydown", event => {
  if (event.isComposing) return;
  if (event.key === "Escape") { event.preventDefault(); notify("close"); }
  else if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); (event.key === "ArrowLeft" ? previous : next).click(); }
  else if (["ArrowUp", "ArrowDown", "PageUp", "PageDown"].includes(event.key)) {
    event.preventDefault(); notify("scroll", { delta: (event.key.endsWith("Up") ? -1 : 1) * (event.key.startsWith("Page") ? innerHeight : 40) });
  }
});
window.addEventListener("wheel", event => { event.preventDefault(); notify("scroll", { delta: event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1) }); }, { passive: false });
const observer = new ResizeObserver(() => {
  if (!active || dimensions().join(":") === lastSize) return;
  cancelWork(); predicted.clear(); lastSize = null;
  window.clearTimeout(resizeTimer); resizeTimer = window.setTimeout(render, 100);
});
observer.observe(document.documentElement);
window.addEventListener("pagehide", () => { observer.disconnect(); destroy(); });
notify("ready");

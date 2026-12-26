// Run locally with a baseline checkout and Zotero's extracted pdf.mjs + pdf.worker.mjs.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSync } from "esbuild";

const [baseline, pdfDir] = process.argv.slice(2);
if (!baseline || !pdfDir) throw new Error("node scripts/bench-pdf.mjs <baseline directory> <PDF.js directory>");
const library = new Map(["pdf.mjs", "pdf.worker.mjs"].map(name => [name, readFileSync(resolve(pdfDir, name))]));
function files(root, prefix) {
  const text = name => readFileSync(resolve(root, "addon/content", name), "utf8");
  const launcher = buildSync({ absWorkingDir: resolve(root), entryPoints: ["src/launcher.mjs"], bundle: true,
    write: false, format: "iife", globalName: "QS", target: "firefox128" }).outputFiles[0].text;
  return new Map([
    ["index.html", `<!DOCTYPE html><meta charset="utf-8"><title>Quick Switcher PDF ${prefix}</title>
      <style>${text("style.css")}</style><div class="qs-root"><div class="qs-dialog with-preview" style="--qs-width:840px;--qs-height:90vh">
      <input aria-label="Query" value="Paper"><div class="qs-body with-preview"><div class="qs-results"></div><aside class="qs-preview"></aside></div></div></div>
      <script src="launcher.js"></script><script>(${fixture})();</script>`],
    ["launcher.js", launcher.replaceAll("chrome://quickswitcher/content/pdf-preview.html", `/${prefix}/pdf-preview.html`)],
    ["pdf-preview.html", text("pdf-preview.html")], ["pdf-outline-data.js", text("pdf-outline-data.js")],
    ["pdf-preview.js", text("pdf-preview.js").replaceAll("resource://zotero/reader/pdf/build/", "/")],
  ]);
}
const port = Number(process.argv[4] || 39421);
const versions = new Map([["base", files(baseline, "base")], ["new", files(".", "new")]]);
createServer((req, res) => {
  const path = req.url.split("?")[0].slice(1), [version, name] = path.split("/");
  const body = library.get(path) || versions.get(version)?.get(name);
  if (!body) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": path.endsWith(".html") ? "text/html; charset=utf-8" : "text/javascript",
    "Cache-Control": "max-age=3600", "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" });
  res.end(body);
}).listen(port, "127.0.0.1", () => console.log(`Open http://127.0.0.1:${port}/{base,new}/index.html and await bench() in each console`));

function fixture() {
  // Different vector marks per document/page. No external fonts, attachments or artificial delays.
  function makePDF(id) {
    const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Count 3 /Kids [3 0 R 5 0 R 7 0 R] >>"];
    for (const [page, [w, h]] of [[595, 842], [842, 595], [400, 980]].entries()) {
      let drawing = `0.1 0.4 0.6 rg 20 ${h - 40} ${40 + id * 10} 20 re f\n`;
      for (let y = 30; y < h - 60; y += 12) for (let x = 24; x < w - 36; x += 16)
        drawing += `${x} ${y} ${(x + y + id + page) % 11 + 3} 5 re f\n`;
      // Two separate, dense scatter plots, kept out of the ordinary-paper measurements.
      if (id > 16 && page === 0) {
        for (let i = 0; i < 50000; i++) drawing += `${25 + i * 73 % 540} ${32 + (i * 971 + id) % 740} 1 1 re f\n`;
      }
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${objects.length + 2} 0 R /Resources << >> >>`,
        `<< /Length ${drawing.length} >>\nstream\n${drawing}endstream`);
    }
    let pdf = "%PDF-1.5\n", xref = "0000000000 65535 f \n";
    for (const [i, body] of objects.entries()) { xref += `${String(pdf.length).padStart(10, "0")} 00000 n \n`; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; }
    return new TextEncoder().encode(`${pdf}xref\n0 ${objects.length + 1}\n${xref}trailer\n<< /Root 1 0 R /Size ${objects.length + 1} >>\nstartxref\n${pdf.length}\n%%EOF`);
  }
  const files = Array.from({ length: 18 }, (_, i) => makePDF(i + 1));
  let reads = 0, frames = 0;
  const $ = selector => document.querySelector(selector), preview = $("aside");
  new MutationObserver(entries => { for (const e of entries) for (const n of e.addedNodes) if (n.tagName === "IFRAME") frames++; }).observe(preview, { childList: true, subtree: true });
  window.Zotero = { Items: { getAsync: async id => ({ id, isRegularItem: () => false, isPDFAttachment: () => true, getFilePathAsync: async () => String(id) }) } };
  window.IOUtils = { stat: async path => ({ size: files[path - 1].length, lastModified: 1 }), read: async path => { reads++; return files[path - 1].slice(); } };
  const view = window.view = Object.assign(Object.create(QS.Launcher.prototype), { doc: document, win: window, root: $(".qs-root"), input: $("input"), preview,
    isOpen: true, revision: 1, selected: 0, mode: "items", query: () => ({ text: "Paper" }), currentSpec: { text: "Paper" },
    app: { search: { evidenceForItem: async () => [] } }, resizeToContent() {}, message(msg) { throw Error(msg); },
    rows: files.map((_, i) => ({ itemID: i + 1, kind: "item", title: `Paper ${i + 1}`, abstract: `Abstract ${i + 1}`, locationResult: { status: "ready", locations: [] } })) });
  view.rows.push(...[0, 1, 2].map(pageIndex => ({ ...view.rows[0], kind: "outline", attachmentID: 1, outlineKey: String(pageIndex), pageIndex })));
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const measure = async (index, page, click, verify) => {
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { observer.disconnect(); reject(Error("preview timeout")); }, 12000);
      const observer = new MutationObserver(() => {
        const pdf = view.pdfPreview?.root.dataset;
        if (pdf?.state !== "error" && !(pdf?.state === "ready" && +pdf.page === page)) return;
        clearTimeout(timer); observer.disconnect();
        if (pdf.state === "error") reject(Error(view.pdfPreview.status.textContent)); else resolve();
      });
      observer.observe(preview, { childList: true, attributes: true, subtree: true });
    });
    const start = performance.now();
    if (click) $("iframe").contentDocument.getElementById(click).click(); else view.select(index, false);
    const anchor = verify && $(".qs-preview-locations").getBoundingClientRect().top;
    await ready;
    const ms = performance.now() - start;
    await frame(); const raf = performance.now() - start;
    if (!verify) return { ms, raf, page };
    const canvas = $("iframe").contentDocument.getElementById("page");
    if ($(".qs-preview-locations").getBoundingClientRect().top !== anchor || !$(".qs-abstract")) throw Error("metadata moved or missing");
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 0;
    for (const channel of pixels) hash = Math.imul(hash ^ channel, 16777619);
    return { ms, raf, page, width: canvas.width, height: canvas.height, hash };
  };
  window.bench = async (n = 12, verify = true) => {
    if (!Number.isInteger(n) || n < 1 || n > 15) throw new RangeError("n: 1..15");
    const results = {};
    for (const [name, steps] of Object.entries({ first: [[0]], unseen: Array.from({ length: n }, (_, i) => [i + 1]),
      prime: [[0], [1]], back: Array.from({ length: 2 * n }, (_, i) => [i % 2]),
      outline: Array.from({ length: 2 * n }, (_, i) => [18 + i % 2, 1 + i % 2]),
      flip: Array.from({ length: 2 * n }, (_, i) => [null, i % 2 ? 2 : 1, i % 2 ? "next" : "previous"]),
      denseFirst: [[16], [17]], denseBack: Array.from({ length: n }, (_, i) => [16 + i % 2]) })) {
      const records = [], startReads = reads, startFrames = frames;
      for (const [index, page = 1, click] of steps) records.push(await measure(index, page, click, verify));
      results[name] = { records, reads: reads - startReads, frames: frames - startFrames };
    }
    return results;
  };
}

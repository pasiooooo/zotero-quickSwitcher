import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

// Execute the shipped frame, replacing only its resource imports and host objects.
const source = readFileSync(new URL("../addon/content/pdf-preview.js", import.meta.url), "utf8").replace(/^import .*;$/gm, "");
const tick = () => new Promise(setImmediate);
function frame(numPages = 3) {
  const events = {}, messages = [], tasks = [], draws = [], workers = [], requested = [];
  const button = () => ({ addEventListener(name, fn) { this[name] = fn; }, setAttribute() {} });
  const elements = { previous: button(), next: button(), "page-number": {}, page: sheet() };
  function sheet() {
    return { style: {}, cloneNode: sheet, replaceWith(target) { elements.page = target; }, getContext() { return this; },
      focus() { document.activeElement = this; }, setAttribute(name, value) { this[name] = value; } };
  }
  const viewport = { clientWidth: 360, clientHeight: 540, lang: "zh-CN" };
  const document = { documentElement: viewport, querySelector: () => ({ offsetHeight: 34, setAttribute() {} }), getElementById: id => elements[id] };
  const parent = { postMessage: data => messages.push(data) };
  const idle = new Map(); let clock = 0, handle = 0;
  const window = { addEventListener(type, fn) { events[type] = fn; }, devicePixelRatio: 1, performance: { now: () => clock },
    requestIdleCallback(fn) { idle.set(++handle, fn); return handle; }, cancelIdleCallback(id) { idle.delete(id); },
    clearTimeout() {}, setTimeout(fn) { events.timer = fn; } };
  async function runIdle() {
    assert.equal(idle.size, 1);
    const [id, fn] = idle.entries().next().value; idle.delete(id); fn(); await tick();
  }
  function getDocument({ data, worker }) {
    if (!data.length) throw Error("invalid file");
    const gate = Promise.withResolvers(), task = { ...gate, worker, destroy: async () => { task.closed = true; },
      open(w = 600, h = 800) {
        gate.resolve({ numPages, async getPage(index) {
          requested.push(index); if (events.beforePage) await events.beforePage(index);
          return {
            getViewport({ scale }) { return { width: w * scale, height: h * scale }; },
            render({ canvasContext }) {
              assert.ok(canvasContext.width > 0 && canvasContext.height > 0);
              canvasContext.content = [data[0], index];
              const draw = { ...Promise.withResolvers(), cancel() { this.cancelled = true; } };
              draws.push(draw); return draw;
            },
          };
        } });
      } };
    tasks.push(task); return task;
  }
  runInNewContext(source, { URL, location: { href: "https://example.invalid/?session=test" }, document, window, parent, Uint8Array,
    getDocument, GlobalWorkerOptions: {}, readPDFOutline: async () => ["section"],
    PDFWorker: class { constructor() { workers.push(this); } destroy() { this.closed = true; } },
    ResizeObserver: class { constructor(fn) { events.resize = fn; } observe() {} disconnect() {} },
  });
  function send(request, data = {}) {
    const packet = { type: "load", request, channel: "quickswitcher-pdf", session: "test", bytes: Uint8Array.of(request), ...data };
    return events.message({ source: parent, data: packet });
  }
  return { events, send, messages, tasks, draws, elements, workers, viewport, window, document, requested, idle, runIdle,
    advance(ms) { clock += ms; } };
}

test("frame: arbitrary page proportions and device scales fit without moving the pager, ignoring any legacy height protocol", async () => {
  const f = frame(); let id = 0;
  for (const [w, h] of [[595, 842], [842, 595], [400, 980], [300, 300]]) for (const width of [190, 300, 480, 633]) {
    for (const ratio of [1, 1.25, 2, 3]) for (const start of [-1, 0, 1, 5, 0.5, NaN]) {
      const height = Math.round(width * 297 / 210);
      Object.assign(f.viewport, { clientWidth: width, clientHeight: height + 34 }); f.window.devicePixelRatio = ratio;
      const done = f.send(++id, { pageIndex: start }); f.tasks.at(-1).open(w, h); await tick(); f.draws.at(-1).resolve(); await done;
      const c = f.elements.page, x = parseFloat(c.style.width), y = parseFloat(c.style.height), page = start === 1 ? 2 : start === 5 ? 3 : 1;
      assert.ok(x <= width + 1e-6 && y <= height + 1e-6 && Math.abs(x / y - w / h) < 1e-6);
      assert.ok(Math.abs(x - width) < 1e-6 || Math.abs(y - height) < 1e-6);
      assert.equal(c.width, Math.ceil(x * Math.min(2, ratio))); assert.equal(c.height, Math.ceil(y * Math.min(2, ratio)));
      assert.equal(f.messages.at(-1).page, page); assert.equal(f.elements.previous.disabled, page === 1); assert.equal(f.elements.next.disabled, page === 3);
    }
  }
  assert.ok(f.messages.every(m => ["ready", "rendered"].includes(m.type))); assert.equal(f.workers.length, 1);
  assert.ok(f.tasks.slice(0, -1).every(t => t.closed)); f.events.pagehide(); assert.ok(f.workers[0].closed);
});

test("frame: superseded loads, encryption prompts, draws and errors cannot overwrite the current page", async () => {
  for (const when of ["loading", "drawing"]) for (const end of ["replace", "destroy"]) for (const result of ["resolve", "reject", "lockedFile"]) {
    const f = frame(), first = f.send(1), task = f.tasks[0];
    if (when === "drawing") { task.open(); await tick(); }
    if (end === "replace") {
      const second = f.send(2); f.tasks[1].open(); await tick(); f.draws.at(-1).resolve(); await second;
    } else f.events.pagehide();
    const previous = f.elements.page, count = f.messages.length;
    if (result === "lockedFile") task.onPassword();
    if (when === "drawing") {
      assert.ok(f.draws[0].cancelled); if (result === "reject") f.draws[0].reject(Error()); else f.draws[0].resolve();
    } else if (result === "reject") task.reject(Error()); else task.open();
    await first; assert.equal(f.messages.length, count); assert.equal(f.elements.page, previous); assert.ok(task.closed);
    if (end === "replace") assert.deepEqual(previous.content, [2, 1]);
  }
});

test("frame: page cache respects the file, page, geometry and DPI; navigation never reuses a failed or cancelled draw", async () => {
  const f = frame();
  const load = f.send(1); f.tasks[0].open(); await tick(); f.draws[0].resolve(); await load;
  const first = f.elements.page; f.document.activeElement = first;
  f.elements.next.click(); await tick(); f.elements.previous.click(); await tick();
  assert.equal(f.elements.page, first); assert.ok(f.draws[1].cancelled); f.draws[1].resolve(); await tick();
  f.elements.next.click(); await tick(); f.draws[2].reject(Error("page")); await tick(); assert.equal(f.messages.at(-1).type, "error");
  f.elements.previous.click(); f.elements.next.click(); await tick(); f.draws[3].resolve(); await tick();
  assert.equal(f.elements.page, f.document.activeElement); assert.deepEqual(f.elements.page.content, [1, 2]);
  let request = 1;
  for (const prop of ["clientWidth", "clientHeight", "devicePixelRatio"]) {
    if (prop === "devicePixelRatio") f.window[prop] = 2; else f.viewport[prop]++;
    const count = f.draws.length, next = f.send(++request, { documentID: 1, keep: [1], bytes: undefined, pageIndex: 1 });
    await tick(); assert.equal(f.draws.length, count + 1); f.draws.at(-1).resolve(); await next;
    await f.send(++request, { documentID: 1, keep: [1], bytes: undefined, pageIndex: 1 }); assert.equal(f.draws.length, count + 1);
  }
  const other = f.send(++request, { keep: [1], pageIndex: 1 }); f.tasks[1].open(); await tick(); f.draws.at(-1).resolve(); await other;
  assert.deepEqual(f.elements.page.content, [request, 2]); assert.equal(f.tasks.length, 2);
  f.events.pagehide(); assert.ok(f.tasks.every(t => t.closed));
});

test("frame: outline-only requests never draw; malformed files, encryption and opening failures give one terminal error", async () => {
  for (const type of ["outline", "load"]) for (const failure of ["invalid", "lockedFile", "reject"]) {
    const f = frame(), done = f.send(1, { type, bytes: failure === "invalid" ? new Uint8Array() : Uint8Array.of(1) });
    if (failure === "lockedFile") f.tasks[0].onPassword();
    f.tasks[0]?.reject(Error("open failed")); await done;
    assert.deepEqual(f.messages.map(m => m.type), ["ready", "error"]); assert.equal(f.draws.length, 0);
    if (failure === "lockedFile") assert.match(f.messages[1].message, /加密/);
    if (type === "outline") {
      const read = f.send(2, { type }); f.tasks.at(-1).open(); await read;
      assert.equal(f.messages.at(-1).type, "outline"); assert.ok(f.tasks.at(-1).closed); assert.equal(f.draws.length, 0);
    }
  }
});

test("frame: each document keeps two recently viewed rasters; oversized pages and evicted keys redraw", async () => {
  for (const side of [500, 1500]) {
    const f = frame(); f.viewport.clientWidth = side; f.viewport.clientHeight = side + 34;
    let request = 0;
    for (const [index, page] of [1, 2, 1, 3, 1, 2].entries()) {
      const done = f.send(++request, { documentID: 1, keep: index ? [1] : [], pageIndex: page - 1 });
      if (!index) f.tasks[0].open(500, 500);
      await tick(); f.draws.at(-1).resolve(); await done;
      assert.equal(f.messages.at(-1).page, page);
    }
    assert.equal(f.draws.length, side === 500 ? 4 : 6);
    const count = f.tasks.length;
    await f.send(++request, { keep: [1, 2] }); assert.equal(f.tasks.length, count);
    f.events.pagehide();
  }
});

async function opened(start = 1, count = 9) {
  const f = frame(count), initial = f.send(1, { pageIndex: start - 1 });
  f.tasks[0].open(); await tick(); f.draws[0].resolve(); await initial;
  assert.deepEqual(f.requested, [start]); assert.equal(f.idle.size, 0);
  return f;
}

async function turn(f, button = "next") {
  const count = f.draws.length;
  f.elements[button].click(); await tick();
  if (f.draws.length > count) { f.draws.at(-1).resolve(); await tick(); }
}

test("initial and restored pages render alone, including the ends of long documents", async () => {
  for (const count of [1, 2, 9, 1234]) for (const start of [1, Math.ceil(count / 2), count]) {
    const f = await opened(start, count);
    assert.equal(f.messages.at(-1).page, start);
    if (start === 1) await turn(f, "previous");
    if (start === count) await turn(f, "next");
    assert.deepEqual(f.requested, [start]); assert.equal(f.idle.size, 0);
  }
});

test("a manual turn queues one idle neighbor; a second same-direction turn predicts one or two, never publishes them", async () => {
  for (const sign of [1, -1]) for (const gap of [60, 319, 320, 900]) {
    const f = await opened(5), button = sign > 0 ? "next" : "previous";
    f.elements[button].click(); await tick(); assert.equal(f.idle.size, 0);
    f.draws.at(-1).resolve(); await tick();
    assert.deepEqual(f.requested, [5, 5 + sign]);
    const shown = f.elements.page, count = f.messages.length;
    await f.runIdle(); f.draws.at(-1).resolve(); await tick();
    assert.equal(f.idle.size, 0); assert.equal(f.elements.page, shown); assert.equal(f.messages.length, count);
    assert.equal(f.elements["page-number"].textContent, `${5 + sign} / 9`);
    f.advance(gap); f.events.keydown({ key: sign > 0 ? "ArrowRight" : "ArrowLeft", preventDefault() {} });
    const current = 5 + 2 * sign;
    assert.equal(f.messages.at(-1).page, current); assert.equal(f.draws.length, 3);
    const visible = f.elements.page, expected = gap < 320 ? 2 : 1;
    for (let i = 1; i <= expected; i++) {
      await f.runIdle(); assert.equal(f.requested.at(-1), current + i * sign);
      assert.equal(f.idle.size, 0); f.draws.at(-1).resolve(); await tick();
    }
    assert.equal(f.idle.size, 0); assert.equal(f.messages.length, count + 1); assert.equal(f.elements.page, visible);
    assert.equal(f.elements["page-number"].textContent, `${current} / 9`);
    await f.send(2, { keep: [1], documentID: 1, pageIndex: current - 1, bytes: undefined });
    assert.equal(f.elements.page, visible); assert.equal(f.idle.size, 0);
  }
});

test("turning into in-flight getPage or render promotes the same work without restarting it", async () => {
  for (const block of ["getPage", "draw"]) {
    const f = await opened(), gate = Promise.withResolvers(); await turn(f);
    if (block === "getPage") f.events.beforePage = () => gate.promise;
    await f.runIdle(); f.advance(100); f.elements.next.click(); gate.resolve(); await tick();
    assert.deepEqual(f.requested, [1, 2, 3]); assert.equal(f.draws.length, 3); assert.ok(!f.draws[2].cancelled);
    assert.deepEqual(f.elements.page.content, [1, 2]);
    f.draws[2].resolve(); await tick();
    assert.deepEqual(f.elements.page.content, [1, 3]); assert.equal(f.messages.at(-1).page, 3);
    assert.equal(f.idle.size, 1);
  }
});

test("queued and running predictions retire on reversal, selection, resize, suspension and close", async () => {
  for (const action of ["previous", "replace", "resize", "suspend", "close"]) for (const running of [false, true]) {
    const f = await opened(); await turn(f);
    const stale = f.idle.values().next().value;
    if (running) await f.runIdle();
    const job = f.draws.at(-1), visible = f.elements.page;
    if (action === "previous") f.elements.previous.click();
    if (action === "replace") {
      const done = f.send(2); f.tasks[1].open(); await tick(); f.draws.at(-1).resolve(); await done;
    }
    if (action === "resize") { f.viewport.clientWidth++; f.events.resize(); }
    if (action === "suspend") await f.send(1, { type: "suspend" });
    if (action === "close") f.events.pagehide();
    if (running) assert.ok(job.cancelled);
    const before = f.messages.length, count = f.requested.length;
    stale(); job.resolve(); await tick();
    assert.equal(f.idle.size, 0); assert.equal(f.messages.length, before); assert.equal(f.requested.length, count);
    if (action === "replace") assert.deepEqual(f.elements.page.content, [2, 1]);
    else if (action === "previous") assert.deepEqual(f.elements.page.content, [1, 1]);
    else assert.equal(f.elements.page, visible);
  }
});

test("failed predictions are silent and retry on demand; an idle-less host can cancel its timer", async () => {
  const f = await opened(); await turn(f); await f.runIdle();
  f.draws.at(-1).reject(Error("unavailable")); await tick();
  assert.equal(f.messages.at(-1).type, "rendered"); assert.equal(f.messages.at(-1).page, 2);
  await turn(f); assert.deepEqual(f.requested, [1, 2, 3, 3]); assert.equal(f.messages.at(-1).page, 3);
  const fallback = await opened(); delete fallback.window.requestIdleCallback;
  await turn(fallback); const timer = fallback.events.timer;
  await turn(fallback, "previous"); timer(); await tick(); assert.deepEqual(fallback.requested, [1, 2]);
});

test("even two completed predictions cannot evict the page needed for an instant reversal", async () => {
  for (const [forward, back] of [["next", "previous"], ["previous", "next"]]) {
    const f = await opened(5);
    await turn(f, forward); const prior = f.elements.page;
    f.advance(80); await turn(f, forward);
    for (let i = 0; i < 2; i++) { await f.runIdle(); f.draws.at(-1).resolve(); await tick(); }
    const count = f.requested.length; assert.equal(count, 5);
    f.elements[back].click();
    assert.equal(f.elements.page, prior); assert.equal(f.requested.length, count);
    assert.equal(f.messages.at(-1).page, prior.content[1]);
  }
});

test("a rapid burst skips intermediate draws and never prefetches past either end", async () => {
  for (const [start, button, end] of [[1, "next", 9], [9, "previous", 1]]) {
    const f = await opened(start);
    for (let i = 0; i < 12; i++) f.elements[button].click();
    await tick(); assert.equal(f.draws.length, 2);
    f.draws.at(-1).resolve(); await tick();
    assert.equal(f.idle.size, 0); assert.ok(f.requested.every(n => n >= 1 && n <= 9));
    assert.deepEqual(f.messages.filter(m => m.type === "rendered").map(m => m.page), [start, end]);
  }
});

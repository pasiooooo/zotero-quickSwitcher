import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

const roots = process.argv.slice(2);
if (roots.length !== 2) throw new Error("Usage: node scripts/bench-search.mjs BASELINE_DIR CANDIDATE_DIR");
const samples = 7;
const percentile = (values, probability) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * probability) - 1];
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

const ascii = Array.from({ length: 440 }, (_, index) =>
  `Observation ${index}\t  The fracture network was measured in the lab.\r\n${index % 97 === 0 ? "SLOW-\nSLIP at the rupture front after a pressure  drop.\n" : "The main interface was monitored from the borehole.\n"}`).join("");
const mixed = ascii.replaceAll("fracture network", "fracture network (réseau fissuré / 裂隙网络)");

async function fixture(root) {
  const url = file => pathToFileURL(path.resolve(root, "src", file));
  const [{ SearchService }, { matchRanges }] = await Promise.all([import(url("search.mjs")), import(url("core.mjs"))]);
  const library = { libraryID: 1, libraryType: "user", name: "Benchmark" };
  const records = Array.from({ length: 5000 }, (_, index) => {
    const id = index + 1;
    const fields = { title: `Fault mechanics observation ${id}`, abstractNote: "Slow slip at the rupture front", date: "2025" };
    return { id, libraryID: 1, key: String(id).padStart(8, "0"), getField: field => fields[field] || "", getTags: () => [{ tag: "geophysics" }] };
  });
  const ids = records.map(item => item.id), recent = ids.slice(100, 300).reverse();
  const attachment = { id: ids.length + 1, libraryID: 1, getField: () => "Appendix", isAttachment: () => true };
  records.push(attachment);
  let document = ascii, loads = 0;
  const zotero = {
    Notifier: { registerObserver() { return 1; } },
    Libraries: { userLibraryID: 1, getAll: () => [library], get: () => library },
    Items: {
      async getAsync(input) { return Array.isArray(input) ? input.map(id => records[id - 1]) : records[input - 1]; },
      async loadDataTypes() { loads++; },
    },
    Search: class { addCondition() {} async search() { return ids; } },
    Fulltext: { getItemCacheFile: () => ({ path: "fixture" }) },
    File: { getContentsAsync: async () => document }, Prefs: { get: () => document.length },
  };
  globalThis.Zotero = zotero;
  globalThis.IOUtils = { exists: async () => true };
  const service = new SearchService({ get: () => undefined });
  const scope = { type: "library", libraryID: 1 };
  const search = () => { globalThis.Zotero = zotero; return service.search({ scope, text: "fault", fields: ["title", "abstractNote"] }, { limit: 25, recent }); };
  const preview = text => {
    globalThis.Zotero = zotero; document = text;
    return service.evidenceForItem(attachment, { scope, text: '"slow slip" "rupture front" "pressure drop"', fields: [], sources: { fulltext: true } });
  };
  return {
    loadCount: () => loads,
    cases: {
      fulltextASCII: () => matchRanges(ascii, "slow slip", { fulltext: true }),
      fulltextMixed: () => matchRanges(mixed, "slow slip", { fulltext: true }),
      fulltextPreview: () => preview(ascii),
      fulltextPreviewMixed: () => preview(mixed),
      warmSearch: search,
      coldSearch: () => { service.metadataCache.clear(); return search(); },
    },
  };
}

const variants = await Promise.all(roots.map(fixture));
console.log(`${process.version} / ${process.platform}-${process.arch}; 5,000 candidates / 25 visible; ${ascii.length} ASCII, ${mixed.length} mixed UTF-16 units; ${samples} samples`);
for (const name of Object.keys(variants[0].cases)) {
  const calls = variants.map(variant => variant.cases[name]), durations = [[], []], loads = [], output = [];
  const reps = name === "warmSearch" ? 4 : 1;
  for (let i = 0; i < calls.length; i++) {
    await calls[i](); await calls[i]();
    const before = variants[i].loadCount();
    output.push(digest(await calls[i]()));
    loads.push(variants[i].loadCount() - before);
  }
  assert.equal(output[0], output[1], `${name}: output changed`);
  for (let sample = 0; sample < samples; sample++) {
    for (const i of sample % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now();
      for (let j = 0; j < reps; j++) await calls[i]();
      durations[i].push((performance.now() - start) / reps);
    }
  }
  const [from, to] = durations.map(times => percentile(times, 0.5));
  const [from90, to90] = durations.map(times => percentile(times, 0.9));
  console.log(`${name.padEnd(21)} median ${from.toFixed(3)} -> ${to.toFixed(3)} ms (${(from / to).toFixed(2)}x); p90 ${from90.toFixed(3)} -> ${to90.toFixed(3)} ms`);
  if (name.endsWith("Search")) console.log(`  loadDataTypes per query: ${loads[0]} -> ${loads[1]} calls`);
}

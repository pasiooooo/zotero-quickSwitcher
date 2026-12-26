// SPDX-License-Identifier: AGPL-3.0-or-later
import { normalize } from "./core.mjs";

// Native clauses keep their original spelling. Only the editing view changes
// while the caret is in the value. Never send a synthetic field to Search.
const pickers = { author: "authors", directory: "directories", year: "years", venue: "venues", type: "types", tag: "tags" };
const fields = new Map([
  ["creator", "author"], ["author", "author"], ["bookAuthor", "author"], ["editor", "author"],
  ["translator", "author"], ["contributor", "author"], ["itemType", "type"],
  ["tag", "tag"], ["publicationTitle", "venue"], ["publisher", "venue"], ["year", "year"]
]);
const aliases = new Map([["tag", "tag"], ["标签", "tag"], ["author", "author"], ["creator", "author"], ["作者", "author"],
  ["venue", "venue"], ["source", "venue"], ["来源", "venue"], ["期刊", "venue"], ["出版物", "venue"], ["publisher", "venue"], ["出版社", "venue"],
  ["年份", "year"], ["条目类型", "type"], ["collection", "directory"], ["folder", "directory"], ["目录", "directory"], ["文件夹", "directory"]]);

function pickerFor(key, def) {
  if (def?.level) return null;
  let type = fields.get(def?.condition);
  if (def?.condition === "date" && !def.operator) type = "year";
  if (!def) type = aliases.get(key);
  if (!type) return null;
  const field = def?.condition || (["publisher", "出版社"].includes(key) ? "publisher" : ["期刊", "出版物"].includes(key) ? "publicationTitle" : null);
  return { type, mode: pickers[type], field, alias: !def };
}

// SearchQuery exposes localized field labels, plus a few universal aliases.
// Resolve only known equivalents of a field that this client actually offers.
// Never borrow a child-specific name (e.g. "attachment title") for "title".
const fieldNames = new Map([
  ["title", "title"], ["标题", "title"], ["author", "author"], ["作者", "author"],
  ["editor", "editor"], ["编辑", "editor"], ["publisher", "publisher"], ["出版社", "publisher"],
  ["期刊", "publicationTitle"], ["出版物", "publicationTitle"], ["摘要", "abstractNote"],
  ["note", "note"], ["笔记", "note"], ["annotation text", "annotationText"], ["文本注释", "annotationText"],
  ["批注文本", "annotationText"], ["annotation comment", "annotationComment"], ["注释评论", "annotationComment"],
  ["批注评论", "annotationComment"]
]);
const localizedNames = new WeakMap();
const fieldLevels = new Map([["annotationText", "annotation"], ["annotationComment", "annotation"], ["note", "note"]]);
export function nativeFieldName(key, parser) {
  if (!fieldNames.has(key) || !parser?.getFieldNames || !parser.getField || parser.getField(key)) return key;
  if (!localizedNames.has(parser)) {
    const names = new Map();
    for (const name of parser.getFieldNames()) {
      const field = parser.getField(name);
      if (!field || field.operator || names.has(field.condition)) continue;
      if ((field.level || undefined) === fieldLevels.get(field.condition)) names.set(field.condition, name);
    }
    localizedNames.set(parser, names);
  }
  return localizedNames.get(parser).get(fieldNames.get(key)) || key;
}

// An explicit field:(...) owns its colon. Reuse the unquoted QS filters
// for the matching pickers. A narrower native field (editor, publisher,
// annotation text, etc.) must keep its own Zotero condition and level.
const groupTypes = new Map([["by", "author"], ["creator", "author"], ["year", "year"], ["type", "type"]]);
export function fieldGroupAt(value, start, parser = globalThis.Zotero?.SearchQuery) {
  const name = /^([\p{L}\p{N}_-]+(?: [\p{L}\p{N}_-]+){0,3}):\(/u.exec(value.slice(start))?.[1];
  if (!name) return null;
  const key = name.toLowerCase(), resolved = nativeFieldName(key, parser);
  const def = parser?.getField?.(resolved), picker = pickerFor(key, def);
  if (picker && resolved !== key) picker.keepGroup = true;
  const open = start + name.length + 1;
  const shared = !def || !def.level && ["creator", "tag", "itemType", "year"].includes(def.condition);
  const type = groupTypes.get(key) || (shared && picker?.type);
  if (type) return { type, open };
  if (!def && !["has", "empty", "notes", "added", "color"].includes(key)) return null;
  return { type: "native", open, condition: def?.condition, level: def?.level, picker };
}

// Tokenization can temporarily turn an incomplete year or item type into free
// text. Keep the chooser open for that fragment, including localized names.
export function nativePicker(value, caret, query, parser = globalThis.Zotero?.SearchQuery) {
  if (!parser?.getField || !caret || query.activeFilter || query.kind === "outline" || query.mode !== "items") return null;
  const group = query.nativeGroups?.find(g => caret > g.open && caret <= g.close);
  if (group) {
    if (!group.picker) return null;
    return { ...group.picker, native: true, start: group.start, marker: group.start, bodyStart: group.open,
      end: group.end, value: value.slice(group.open + 1, caret).trimStart().replace(/^"/u, "") };
  }
  const range = query.inlineRanges?.find(r => caret > r.start && caret <= r.end);
  // The group above owns its value. Just before '(' is outside the picker.
  if (range?.grouped) return null;
  const match = range
    ? /^([^:()"]+):("(?:\\.|[^"\\])*["\\]?|[^\s()"]*)$/u.exec(value.slice(range.start, caret))
    : /(?:^|[\s(>])([\p{L}\p{N}_-]+):("(?:\\.|[^"\\])*["\\]?|[^\s()"]*)$/u.exec(value.slice(0, caret));
  if (!match) return null;
  const [,name,typed] = match, bodyStart = caret - typed.length, start = bodyStart - name.length - 1;
  if (range && range.start !== start || query.scopes?.some(s => start > s.open && start <= s.close)) return null;
  if (!range && (parser.hasOpenQuote?.(value.slice(0, start)) ||
    query.filters?.some(f => f.marker <= start && start < f.end))) return null;
  const key = name.toLowerCase(), picker = pickerFor(key, parser.getField(key));
  if (!picker) return null;
  // At the gap immediately after the colon, the typed part is empty but
  // the existing value can still be a whole quoted phrase.
  const remainder = value.slice(bodyStart);
  const quoted = remainder.startsWith('"');
  if (quoted && typed.slice(1).replace(/\\./gu, "").endsWith('"')) return null;
  const body = (quoted ? /^"(?:\\.|[^"\\])*["\\]?/u : /^[^\s()"]*/u).exec(remainder)?.[0] || "";
  if (picker.type === "year" && /[<>=-]/u.test(body)) return null;
  return { native: true, ...picker, start, marker: start,
    end: bodyStart + body.length, bodyStart, quoted, value: typed.replace(/^"/u, "").replace(/\\(["\\])/gu, "$1") };
}

// The list has already applied library, field and wildcard restrictions.
// Pick a few names from it without sorting or querying the catalog again.
export function pickerChoices(filter, rows) {
  const needle = normalize(filter.value), best = [];
  if (!needle) return best;
  const word = " " + needle;
  for (const row of rows) {
    if (!row.title || row.contextOnly || row.isDocument || row.home ||
        (filter.type === "tabs" || filter.type === "outline") && !row.attachmentID) continue;
    const name = row.foldedTitle ?? normalize(row.title), key = filter.type === "type" ? normalize(row.key) : "";
    const aliases = filter.type === "author" ? row.aliases : null;
    const score = name === needle || key === needle || aliases?.includes(needle) ? 0
      : name.startsWith(needle) || key.startsWith(needle) ? 1
      : name.includes(word) ? 2
      : aliases && aliases.some(alias => alias.startsWith(needle)) ? 3
      : name.includes(needle) ? 4 : 5;
    // Preserve the panel order within a tier (frequency, newest year or tree order).
    if (best.length === 3 && score >= best[2].score) continue;
    const duplicate = best.findIndex(choice => choice.name === name);
    if (duplicate !== -1) {
      if (best[duplicate].score <= score) continue;
      best.splice(duplicate, 1);
    }
    const at = best.findIndex(choice => choice.score > score);
    best.splice(at < 0 ? best.length : at, 0, { name, score, label: row.title, description: row.path || row.authors, row });
    if (best.length > 3) best.pop();
    if (best[2]?.score === 0) break;
  }
  return best;
}

export function putField(value, from, to, clause) {
  const prefix = value.slice(0, from), tail = value.slice(to);
  if (!clause) {
    const suffix = !prefix || /\s$/u.test(prefix) ? tail.trimStart() : tail;
    return { value: prefix + suffix, caret: prefix.length };
  }
  const separator = /^\s/u.test(tail) ? "" : " ";
  return { value: prefix + clause + separator + tail, caret: from + clause.length + 1 };
}

export function chooseNativeField(value, filter, row, scope, parser = globalThis.Zotero?.SearchQuery) {
  if (filter.alias) return null;
  let label = row.title;
  if (filter.type === "author") {
    // The native creator field matches Zotero's own name order. A QS row
    // may group multiple variants, possibly from another library.
    const available = row.records?.filter(r => scope?.type === "all" || r.libraryID === scope?.libraryID);
    const rec = available?.find(r => [r.firstName, r.lastName].filter(Boolean).join(" ") === label ||
      (r.lastName || "") + (r.firstName || "") === label) || available?.[0];
    label = rec && [rec.firstName, rec.lastName].filter(Boolean).join(" ") || label;
  }
  if (filter.type === "type") {
    const choices = parser?.getValues?.("itemType");
    label = Object.keys(choices || {}).find(k => choices[k] === row.key && k === row.key)
      || Object.keys(choices || {}).find(k => choices[k] === row.key) || label;
  }
  // Literal quotes in catalog names cannot always be represented by
  // SearchQuery. Keep the plugin's lossless bound picker in that case.
  if (!label || /["\\]/u.test(label)) return null;
  const text = /[\s():]/u.test(label) || /^(?:and|or|not)$/iu.test(label) ? JSON.stringify(label) : label;
  return putField(value, filter.bodyStart, filter.end, filter.keepGroup ? "(" + text + ")" : text);
}

// When Tab commits an unfinished phrase, escape any trailing backslash
// before adding the quote so it cannot consume the next search term.
function finishPhrase(body, space) {
  const unescaped = body.replace(/\\./gu, "");
  if (!((unescaped.match(/"/gu)?.length || 0) % 2)) return body;
  if (space) return null;
  return body + (unescaped.endsWith("\\") ? "\\" : "") + '"';
}

// Tab is an explicit exit. Space exits a completed word at its right edge;
// mid-word spaces, quoted phrases and IME composition stay editable.
export function finishField(value, caret, query, scopes, prefixes, space = false) {
  const f = query.activeFilter;
  const explicit = scopes.explicitAt(caret, query);
  if (explicit) {
    if (space) return null;
    const { open, close } = explicit, end = Math.min(close + 1, value.length);
    const body = finishPhrase(value.slice(open + 1, close), false);
    if (!body.trim() || body.trim() === '""') return putField(value, explicit.negationStart ?? explicit.start ?? explicit.marker, end, "");
    return putField(value, open + 1, end, body.trimEnd() + ")");
  }
  if (f?.native) {
    if (space && (f.quoted || caret < f.end)) return null;
    let body = value.slice(f.bodyStart, f.end);
    if (body === "" || body === '""' || body === '"') return putField(value, f.start, f.end, "");
    if (f.quoted) body = finishPhrase(body, false);
    if (f.alias) return putField(value, f.start, f.end, prefixes[f.type] + "(" + body + ")");
    return putField(value, f.bodyStart, f.end, body);
  }
  const block = scopes.blockAt(caret, query);
  if (block && block.type !== "logic") {
    if (space && caret !== block.close) return null;
    const original = value.slice(block.open + 1, block.close);
    const body = finishPhrase(original, space);
    if (body === null) return null;
    if ((!body.trim() || body === '""') && !["current", "fulltext"].includes(block.type)) {
      const start = query.scopes?.find(s => s.open === block.open)?.start ?? block.start;
      return putField(value, start, block.end, "");
    }
    if (body !== original) return putField(value, block.open + 1, block.end, body + ")");
  }
  // A pasted shorthand has no protected delimiters. Keep the entire value
  // even when the caret is in the middle and the picker only sees a prefix.
  if (!block && f && f.start <= f.marker && f.bodyStart === f.marker + (f.quoted ? 2 : 1)) {
    if (space && caret !== f.end) return null;
    const body = finishPhrase(value.slice(f.marker + 1, f.end), space);
    if (body === null) return null;
    if (!body || body === '""') return putField(value, f.start, f.end, "");
    return putField(value, f.marker, f.end, prefixes[f.type] + "(" + body + ")");
  }
  if (space && (!block || block.type === "logic")) return null;
  const leave = scopes.leave(caret, query, block);
  if (leave) return leave;
  const native = query.inlineRanges?.find(r => caret > r.start && caret <= r.end);
  if (native && !space) return putField(value, native.start, native.end, value.slice(native.start, native.end));
  return null;
}

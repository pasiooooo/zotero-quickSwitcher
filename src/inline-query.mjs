// SPDX-License-Identifier: AGPL-3.0-or-later
import { DEFAULT_PREFIXES, parseLauncherInput, parseStructuredInput } from "./launcher-query.mjs";
import { nativeFieldName } from "./field-picker.mjs";
import { t } from "./i18n.mjs";

// Keep the native tokenizer's UTF-16 offsets. A multi-word clause (including
// the "and" of a range) is one operand in the launcher's Boolean grammar.
function nativeRanges(text, parser) {
  const tokens = parser?.tokenize?.(text) || [], ranges = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === "operator" && token.clause && tokens[i + 1]?.type === "field") i++;
    else if (token.type === "field") {
      if (tokens[i + 1]?.type === "operator") i++;
      if (tokens[i + 1]?.type === "value") i++;
    } else continue;
    // "year:2018 or 2020" inherits its field across the second value.
    while (tokens[i + 1]?.type === "space" && tokens[i + 2]?.type === "join" && tokens[i + 3]?.type === "value") {
      i += 3;
    }
    const field = parser?.getField?.(token.name);
    ranges.push({ start: token.start, end: tokens[i].end, pending: !!tokens[i].pending,
      ...(field && { condition: field.condition, level: field.level }) });
  }
  return ranges;
}

const shortcut = /^(?:has|empty|notes|added|color):[^\s()]*$/iu;
const comparisons = { ">": "isGreaterThan", "<": "isLessThan", "=": "is", "!=": "isNot" };
const colorValues = { yellow: "#ffd400", red: "#ff6666", green: "#5fb236", blue: "#2ea8e5", purple: "#a28ae5", magenta: "#e56eee", orange: "#f19837", gray: "#aaaaaa" };

export function parseSearchInput(value, mode = "items", caret = value.length, prefixes = DEFAULT_PREFIXES, parser = globalThis.Zotero?.SearchQuery) {
  const qs = parseLauncherInput(value, mode, caret, prefixes, parser);
  if (mode !== "items" || !value || qs.kind === "recent") return qs;
  const offset = qs.current || value.startsWith(prefixes.fulltext) ? 1 : 0;
  const source = value.slice(offset);
  // A repeated native value can run right up to the next parenthesis and
  // swallow the leading # in "year:2018 or 2019 #(tag)". Mask pickers as
  // empty groups before tokenizing, preserving offsets into the real input.
  const masks = (qs.scopes || []).concat(qs.nativeGroups || []).map(({ start, end }) => ({ start: start - offset, end: end - offset }));
  for (const f of qs.filters || []) {
    if (f.marker < offset || masks.some(m => m.start <= f.marker - offset && m.end > f.marker - offset)) continue;
    if (f.start === offset || /[\s()]/u.test(value[f.start - 1])) masks.push({ start: f.start - offset, end: f.end - offset });
  }
  // Exclude quoted strings and escaped literals. Never inspect the contents
  // of a QS picker, e.g. a tag named "color:red".
  const shortcuts = [];
  for (const match of source.matchAll(/"(?:\\.|[^"\\])*"?|[^\s()"]+/gu)) {
    if (!shortcut.test(match[0]) || masks.some(m => match.index >= m.start && match.index < m.end)) continue;
    const range = { start: match.index, end: match.index + match[0].length, pending: /[:<>=!]$/u.test(match[0]) };
    shortcuts.push(range);
    if (!/^(added|color):/iu.test(match[0])) masks.push(range);
  }
  const masked = masks.length ? source.split("") : null;
  for (const { start, end } of masks) {
    if (start < 0 || end <= start || end > source.length) continue;
    masked.fill(" ", start, end);
    masked[start] = "(";
    if (end > start + 1) masked[end - 1] = ")";
  }
  const ranges = nativeRanges(masked ? masked.join("") : source, parser);
  const extra = shortcuts.filter(s => !ranges.some(r => s.start >= r.start && s.start < r.end));
  const inlineRanges = ranges.concat(extra).map(r => ({ ...r, start: r.start + offset, end: r.end + offset }));
  for (const { start, end, condition, level } of qs.nativeGroups || []) inlineRanges.push({ start, end, condition, level, grouped: true });
  inlineRanges.sort((a, b) => a.start - b.start);
  if (!inlineRanges.length && !(qs.scopes?.some(s => s.named) && /\b(?:and|or)\b/u.test(source))) return qs;
  const plugins = qs.filters?.some(f => !inlineRanges.some(r => f.marker >= r.start && f.marker < r.end));
  let query;
  if (!plugins && !qs.nativeGroups && !extra.length && !/(?:^|[\s(])NOT(?:\s|\()/u.test(source)) {
    // Let Zotero handle localized field names, repeated values, grouping,
    // child types, and the owner's quick-search mode as a single query.
    query = { kind: qs.current ? "scoped" : offset ? "fulltext" : "global", mode: "items", text: "",
      ...(qs.current ? { current: true } : {}), nativeText: source };
  } else {
    const inline = new Map(inlineRanges.filter(r => !r.grouped).map(r => [r.start, r.end]));
    // Native joins can be lower case. Only promote them between conditions.
    const normalized = value.replace(/\b(?:and|or)\b/giu, (word, at) => {
      const left = value.slice(0, at).trimEnd().length, right = at + word.length + /^\s*/u.exec(value.slice(at + word.length))[0].length;
      if (inlineRanges.some(r => at >= r.start && at < r.end) || qs.scopes?.some(s => at > s.open && at < s.close)) return word;
      return (inlineRanges.some(r => r.end === left) || qs.filters?.some(f => f.end === left) || value[left - 1] === ")")
        && (inlineRanges.some(r => r.start === right) || qs.filters?.some(f => f.marker === right || f.start === right) || value[right] === "(") ? word.toUpperCase() : word;
    });
    query = parseStructuredInput(normalized, mode, caret, prefixes, { current: qs.current, fulltext: !!offset && !qs.current, inline, offset, parser });
  }
  if (inlineRanges.some(r => r.pending) || parser?.hasOpenQuote?.(source)) {
    query.complete = false;
    query.error = "请补全检索条件";
  }
  if (inlineRanges.length) query.inlineRanges = inlineRanges;
  return query;
}

export function nativeQuerySpec(query, win, scope) {
  if (!query.nativeText || query.complete === false) return {};
  const mode = query.kind === "fulltext" ? "everything" : Zotero.Prefs?.getForWindow?.(win, "search.quicksearch-mode") || "fields";
  const search = Zotero.SearchQuery.getSearch(query.nativeText, { mode, libraryID: scope.libraryID });
  if (!search) return { queryError: "无法识别检索条件" };
  return { nativeConditions: search.toJSON().conditions, nativeText: query.nativeText, nativeMode: mode };
}

export async function suggestions(text, caret, search, scope) {
  const result = globalThis.Zotero?.SearchQuery?.getCompletions?.(text, caret);
  if (!result) return null;
  let { start, end, completions, lookup, prefix } = result;
  if (lookup) {
    const rows = lookup.fieldName === "tag" ? await search.fieldRows("tag", prefix) : await search.authorRows(prefix);
    const names = new Set();
    for (const row of rows) {
      const records = row.records.filter(r => scope.type === "all" || r.libraryID === scope.libraryID);
      if (!records.length) continue;
      if (lookup.fieldName === "tag") names.add(row.title);
      else for (const r of records) names.add([r.firstName, r.lastName].filter(Boolean).join(" "));
      if (names.size >= 8) break;
    }
    completions = [...names].filter(name => name && !name.includes('"')).map(label => ({
      label, text: /[\s()]/u.test(label) ? JSON.stringify(label) : label
    }));
  }
  const choices = (completions || []).filter(c => c.text !== text.slice(start, end)).slice(0, 8);
  return choices.length ? { start, end, choices, text, caret } : null;
}

export function insertSuggestion({ start, end, text }, replacement) {
  const tail = text.slice(end);
  if (!tail && !/[:\s]$/u.test(replacement)) replacement += " ";
  return { text: text.slice(0, start) + replacement + tail, caret: start + replacement.length };
}

function clause(condition, operator, value = "") { return { condition, operator, value: String(value) }; }

export function yearComparison(text, negated = false) {
  const range = /^(\d{4})\s*[-–—]\s*(\d{4})$/u.exec(text);
  const compare = /^(>=|<=|>|<|=|!=|≥|≤)\s*(\d{4})$/u.exec(text);
  if (!range && !compare) return null;
  const parts = [];
  if (range) {
    if (+range[1] > +range[2]) throw new Error(t("年份区间的起始年份不能晚于结束年份"));
    parts.push([">=", +range[1]], ["<=", +range[2]]);
  } else parts.push([compare[1], +compare[2]]);
  return { join: negated ? "any" : "all", conditions: parts.map(([op, year]) => {
    if (op === "=" || op === "!=") return clause("year", (op === "=") !== negated ? "is" : "isNot", year);
    const after = [">", ">=", "≥"].includes(op);
    const boundary = year + (after ? -1 : 1) * Number(op.length > 1 || ["≤", "≥"].includes(op));
    return clause("date", after !== negated ? "isAfter" : "isBefore", boundary + (negated ? after ? 1 : -1 : 0));
  }) };
}

const inverse = { is: "isNot", isNot: "is", contains: "doesNotContain", doesNotContain: "contains", isEmpty: "isNotEmpty", isNotEmpty: "isEmpty" };
function invert(c) {
  if (inverse[c.operator]) return clause(c.condition, inverse[c.operator], c.value);
  const op = c.operator, number = Number(c.value);
  if (Number.isInteger(number)) {
    if (op === "isGreaterThan") return clause(c.condition, "isLessThan", number + 1);
    if (op === "isLessThan") return clause(c.condition, "isGreaterThan", number - 1);
    if (op === "isAfter") return clause(c.condition, "isBefore", number + 1);
    if (op === "isBefore") return clause(c.condition, "isAfter", number - 1);
  }
  throw new Error(t("不支持此条件的取反运算"));
}

function shortcutClause(text) {
  const colon = text.indexOf(":");
  if (colon < 0) return;
  const name = text.slice(0, colon).toLowerCase(), value = text.slice(colon + 1);
  if (name === "has") {
    const negative = value.startsWith("!"), kind = value.replace(/^!/u, "").toLowerCase().replace(/s$/u, "");
    if (kind === "pdf") return clause("fileTypeID", negative ? "isNot" : "is", Zotero.FileTypes.getID("pdf"));
    const count = { attachment: "numAttachments", annotation: "numAnnotations", note: "numNotes", tag: "numTags" }[kind];
    if (typeof count === "string") return clause(count, negative ? "is" : "isGreaterThan", 0);
    throw new Error(t("无法识别检索条件"));
  }
  if (name === "notes") {
    const parts = /^(>=|<=|>|<|=|!=)?(\d+)$/u.exec(value);
    if (parts && Number.isSafeInteger(Number(parts[2]) + 1)) {
      const op = parts[1] || "=", n = Number(parts[2]);
      if (op === ">=") return clause("numNotes", "isGreaterThan", n - 1);
      if (op === "<=") return clause("numNotes", "isLessThan", n + 1);
      return clause("numNotes", comparisons[op], n);
    }
    throw new Error(t("无法识别检索条件"));
  }
  if (name === "empty") {
    const condition = Zotero.SearchQuery?.getField?.(value.toLowerCase())?.condition ||
      (value.toLowerCase() === "doi" ? "DOI" : value);
    let supported = false;
    try { supported = Zotero.SearchConditions.hasOperator(condition, "isEmpty"); }
    catch (error) { if (error.name !== "ZoteroInvalidDataError") throw error; }
    if (!supported) throw new Error(t("没有对应的 Zotero 字段"));
    return clause(condition, "isEmpty");
  }
  if (name === "added" && /^\d{4}(-\d{2}){0,2}$/u.test(value)) return clause("dateAdded", "is", value);
  if (name === "color" && Object.hasOwn(colorValues, value.toLowerCase())) return clause("annotationColor", "is", colorValues[value.toLowerCase()]);
}

// Inline operands store just their source text. Reparse on execution so
// persisted dynamic searches cannot inject arbitrary search conditions.
export function usesMissingPDF(tree, negated = false) {
  if (!tree) return false;
  if (tree.inline) return (negated ? /^has:pdfs?$/iu : /^has:!pdfs?$/iu).test(tree.inline);
  return tree.children?.some(child => usesMissingPDF(child, negated !== (tree.op === "NOT"))) || false;
}

export function addInline(search, text, negated = false) {
  const emit = c => search.addCondition(c.condition, c.operator, c.value);
  if (usesMissingPDF({ inline: text }, negated)) return emit(clause("tempTable", "is", "qsWithoutPDF"));
  const simple = shortcutClause(text);
  if (simple) return emit(negated ? invert(simple) : simple);
  // Keep the original spelling in the input and saved query. Only the
  // native parser needs the field name in the current Zotero language.
  const parser = globalThis.Zotero?.SearchQuery, colon = text.indexOf(":");
  const key = colon > 0 ? text.slice(0, colon).toLowerCase() : "";
  const resolved = nativeFieldName(key, parser);
  const parsed = parser?.parse(resolved !== key ? resolved + text.slice(colon) : text);
  if (!parsed?.tree || parsed.text) throw new Error(t("无法识别检索条件"));
  const visit = node => {
    const group = !!node.children || !!node.level;
    if (group) emit(clause("groupStart", "true"));
    if (node.level) emit(clause("resultLevel", node.level));
    if (node.children) {
      emit(clause("joinMode", (node.joinMode === "any") !== negated ? "any" : "all"));
      node.children.forEach(visit);
    } else emit(negated ? invert(node) : node);
    if (group) emit(clause("groupEnd", "true"));
  };
  if (parsed.tree.children.length === 1) visit(parsed.tree.children[0]);
  else visit(parsed.tree);
}

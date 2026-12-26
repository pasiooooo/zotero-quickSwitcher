// SPDX-License-Identifier: AGPL-3.0-or-later
import { plainText, makeSnippet, rangeMatcher } from "./core.mjs";

// Zotero expands plain keywords across several fields. Only a child field,
// count, color or child type explicitly in the input should open the list.
export function expandChildHits(query, text, advanced) {
  const childField = condition => /^(?:annotation|note$|numNotes$|numAnnotations$)/u.test(condition);
  if (advanced) return advanced.some(c => childField(c.condition)
    || c.condition === "resultLevel" && ["annotation", "note"].includes(c.operator)
    || c.condition === "itemType" && c.operator === "is" && ["annotation", "note"].includes(c.value));
  return !!query?.inlineRanges?.some(({ start, end, condition, level }) =>
    level === "annotation" || level === "note" || childField(condition)
    || /^(?:has:!?(?:annotations?|notes?)\b|color:|notes:|(?:annotations?|notes?)\b|(?:批注|笔记)|type:(?:annotation|note)\b)/iu.test(text.slice(start, end)));
}

// The user may have required a tag *and* a phrase on the same note. Preserve
// that entire subtree when asking Zotero which children satisfied the query.
// Sibling blocks may match different children and contribute a union of IDs.
export function childPlan(conditions, level) {
  const groups = [], stack = [{ start: 0, end: conditions.length, children: [] }];
  for (let i = 0; i < conditions.length; i++) {
    const c = conditions[i], group = stack.at(-1);
    if (c.condition === "groupStart") {
      const nested = { start: i + 1, children: [] };
      group.children.push(nested); stack.push(nested);
    } else if (c.condition === "groupEnd") {
      group.end = i; stack.pop();
    } else if (c.condition === "resultLevel") group.level = c.operator;
    else group.children.push(c);
  }
  let all = false;
  const visit = node => {
    if (node.level === level) {
      const body = conditions.slice(node.start, node.end);
      // Remove only the level of this block, not a level in a nested group.
      let depth = 0;
      groups.push(body.filter(c => {
        if (c.condition === "groupStart") depth++;
        if (c.condition === "groupEnd") depth--;
        return depth || c.condition !== "resultLevel";
      }));
      return;
    }
    for (const c of node.children) {
      if (c.children) { visit(c); continue; }
      if (c.condition === (level === "note" ? "numNotes" : "numAnnotations")) all = true;
      if (c.condition === "itemType" && c.operator === "is" && c.value === level) all = true;
      if (level === "annotation" ? c.condition.startsWith("annotation") : c.condition === "note") groups.push([c]);
    }
  };
  visit(stack[0]);
  return groups.length ? groups : all ? [[]] : [];
}

export async function matchingChildren(groups, level, libraryID) {
  if (!groups.length) return null;
  if (groups.some(group => !group.length)) return { has: () => true };
  const search = new Zotero.Search();
  if (libraryID) search.libraryID = libraryID;
  search.addCondition("resultLevel", level, "");
  search.addCondition("joinMode", "any", "");
  for (const group of groups) {
    search.addCondition("groupStart", "true", "");
    for (const c of group) search.addCondition(c.condition, c.operator, c.value ?? "");
    search.addCondition("groupEnd", "true", "");
  }
  return new Set(await search.search());
}

function annotationPage(annotation) {
  try {
    const position = annotation.annotationPosition;
    const { pageIndex } = typeof position === "string" ? JSON.parse(position) : position || {};
    if (Number.isInteger(pageIndex) && pageIndex >= 0) return pageIndex;
  } catch { /* Position data may be absent for an imported annotation. */ }
}

export function childHit(child, level, conditions, matches) {
  if (child.deleted || matches && !matches.has(child.id)) return;
  const note = level === "note";
  const values = note ? [["note", "笔记", plainText(child.getNote())]]
    : [["annotationText", "批注", plainText(child.annotationText || "")],
      ["annotationComment", "批注评论", plainText(child.annotationComment || "")]];
  const entries = values.map(([field, label, source]) => {
    const text = source.replace(/\s+/gu, " ").trim();
    const find = rangeMatcher(text);
    const ranges = conditions.filter(c => c.condition === field && ["contains", "is", "beginsWith"].includes(c.operator) && c.value)
      .flatMap(c => find(c.value)).sort((a, b) => a.start - b.start);
    return { field, label, text, ranges, snippet: makeSnippet(text, ranges), sourceItemID: child.id };
  });
  const hit = entries.find(e => e.ranges.length) || (matches && (entries.find(e => e.text) || entries[0]));
  if (!hit) return;
  const pageIndex = note ? undefined : annotationPage(child);
  const target = { level, id: child.id, key: child.key, libraryID: child.libraryID, parentID: child.parentID };
  if (!note) Object.assign(target, { color: child.annotationColor, pageIndex,
    page: child.annotationPageLabel || (pageIndex !== undefined ? String(pageIndex + 1) : "") });
  return { ...hit, target, additional: entries.filter(e => e !== hit && e.ranges.length) };
}

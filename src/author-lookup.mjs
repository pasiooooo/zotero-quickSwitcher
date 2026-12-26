// SPDX-License-Identifier: AGPL-3.0-or-later
// Restrict the optimization to the creator expression we can reproduce
// exactly. Other clients/fields use ordinary native search conditions.
const creatorExpression = "TRIM(COALESCE(firstNameNormalized, firstName) || ' ' || COALESCE(lastNameNormalized, lastName))";
const minimum = 64;
export const liveCreatorTable = Symbol("liveCreatorTable");
const bindings = new WeakMap();

// Matched rows are immutable within a filter generation. Cache only the
// bound names, never DB rows or a table. Changes in the library produce
// a new array, so continuations cannot accidentally reuse old item IDs.
function boundNames(matches, libraryID) {
  let scopes = bindings.get(matches);
  if (!scopes) bindings.set(matches, scopes = new Map());
  if (!scopes.has(libraryID)) {
    const names = new Set();
    for (const match of matches) {
      if (libraryID == null || match.libraryID === libraryID) {
        names.add(Zotero.Utilities.Internal.normalizeForSearch(match.name.normalize()));
      }
    }
    scopes.set(libraryID, names.size < minimum ? null : JSON.stringify([...names]));
  }
  return scopes.get(libraryID);
}

// A wide wildcard can expand to thousands of "creator is ..." subqueries.
// Bind the names once and do one membership lookup. Only live results see
// this table. Saved searches, exports and native editors keep the clauses.
export async function searchWithCreators(spec, libraryID, execute) {
  const wide = filter => filter.type === "author" && !filter.negated && filter.matches?.length >= minimum;
  if (!spec.resolvedFilters?.some(wide) || !Zotero.Utilities?.Internal?.normalizeForSearch ||
    Zotero.SearchConditions?.get?.("creator")?.normalizedField !== creatorExpression) return execute(spec);
  const tables = [];
  try {
    const filters = [...spec.resolvedFilters];
    for (const [i, filter] of filters.entries()) {
      if (!wide(filter)) continue;
      const values = boundNames(filter.matches, libraryID);
      if (!values) continue;
      const table = "qsCreator_" + Zotero.randomString(12);
      if (!/^qsCreator_[a-zA-Z0-9]+$/u.test(table)) return await execute(spec);
      // Only the internal random identifier is interpolated. Catalog data
      // always remains a bound parameter, including punctuation and quotes.
      try {
        await Zotero.DB.queryAsync(`CREATE TEMP TABLE ${table} AS
          SELECT DISTINCT itemID AS id FROM itemCreators WHERE creatorID IN (
            SELECT creatorID FROM creators WHERE ${creatorExpression} COLLATE NOCASE IN
              (SELECT value FROM json_each(?)))`, [values], { noCache: true });
      } catch (error) {
        Zotero.debug?.("Quick Switcher: batch creator lookup unavailable, falling back to native search. " + error);
        return await execute(spec);
      }
      tables.push(table);
      filters[i] = { ...filter, [liveCreatorTable]: table };
    }
    return await execute(tables.length ? { ...spec, resolvedFilters: filters } : spec);
  } finally {
    for (const table of tables) await Zotero.DB.queryAsync("DROP TABLE IF EXISTS temp." + table, false, { noCache: true });
  }
}

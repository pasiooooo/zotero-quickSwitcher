import test from "node:test";
import assert from "node:assert/strict";
import { tokenize } from "../src/core.mjs";
import { DEFAULT_PREFIXES, PRE_TAG_PREFIXES, PRIOR_PREFIXES, migrateLauncherPrefixes, parseLauncherInput } from "../src/launcher-query.mjs";
import { SearchService } from "../src/search.mjs";
import { buildWosExpression } from "../src/wos-query.mjs";

const parse = (input, caret = -1, prefixes = DEFAULT_PREFIXES) => parseLauncherInput(input, "items", caret, prefixes);
const tokens = input => tokenize(input.text || "");
const cases = word => Array.from({ length: 2 ** word.length }, (_, mask) =>
  [...word].map((char, i) => mask & (1 << i) ? char.toLowerCase() : char).join(""));

test("v0.2.11: spelling, quotes and token boundaries determine Boolean syntax, including legacy pickers", () => {
  for (const operator of ["AND", "OR", "NOT"]) for (const word of cases(operator)) {
    for (const value of [`"${word}"`, word + "-based", word + ",", ...(word !== operator ? [word] : [])]) {
      const input = `Fault ${value} Transfer`, parsed = parse(input, input.length);
      assert.equal(parsed.queryTree, undefined, input);
      assert.deepEqual(tokens(parsed), ["Fault", value.replaceAll('"', ""), "Transfer"], input);
    }
    const raw = `@Alice ${word} @Bob `, legacy = parse(raw);
    if (operator === "OR") {
      assert.deepEqual(legacy.filters.map(({ join }) => join), ["and", word === "OR" ? "or" : "and"], raw);
      assert.deepEqual(tokens(legacy), word === "OR" ? [] : [word], raw);
    }
    if (word !== operator) {
      const input = `/Fault ${word} Transfer`;
      assert.equal(parse(input, input.length).activeFilter?.value, input.slice(1), input);
    }
    const quoted = `/Fault "Rock ${word} Soil"`;
    assert.equal(parse(quoted, quoted.length).activeFilter, undefined);
    assert.deepEqual(tokens(parse(quoted, quoted.length)), [`Rock ${word} Soil`]);
  }
  for (const [operator, expected] of [["AND", "AND"], ["OR", "OR"], ["NOT", "AND"]]) {
    for (const gap of [" ", "\t", "  "]) {
      assert.equal(parse(`Fault${gap}${operator}${gap}Transfer`).queryTree?.op, expected);
    }
  }
});

test("v0.2.7: migrating newly reserved tags keeps literal words and already bound filter types", () => {
  const meaning = (input, prefixes) => {
    const query = parse(input, -1, prefixes);
    return [tokens(query), query.filters?.map(({ type, value, join, negated }) => ({ type, value, join, negated }))];
  };
  for (const before of [PRE_TAG_PREFIXES, PRIOR_PREFIXES]) for (const name of ["slip", "样本", "R-23"]) {
    const literals = ['"#' + name + ' review"', "\\#" + name];
    if (before.directory !== "#") literals.push(name + "#review", "#" + name);
    for (const literal of literals) {
      const raw = `model ${literal} ${before.directory}(Core) :2025 `;
      const migrated = migrateLauncherPrefixes(raw, before, DEFAULT_PREFIXES);
      assert.deepEqual(meaning(migrated, DEFAULT_PREFIXES), meaning(raw, before), raw);
      assert.equal(migrateLauncherPrefixes(migrated, DEFAULT_PREFIXES, DEFAULT_PREFIXES), migrated);
    }
    if (before.directory === "#") {
      const raw = `#(${name}) @Roe `;
      assert.deepEqual(meaning(migrateLauncherPrefixes(raw, before, DEFAULT_PREFIXES), DEFAULT_PREFIXES), meaning(raw, before));
    }
  }
});

test("counterexample: a legacy inline directory marker cannot always be migrated by replacing the glyph", () => {
  const raw = "slip#review";
  assert.deepEqual(parse(raw, -1, PRIOR_PREFIXES).filters.map(({ type, value }) => [type, value]), [["directory", "review"]]);
  const migrated = migrateLauncherPrefixes(raw, PRIOR_PREFIXES, DEFAULT_PREFIXES);
  assert.equal(migrated, "slip/review");
  assert.equal(parse(migrated).filters, undefined);
  assert.deepEqual(tokens(parse(migrated)), ["slip/review"]);
});

test("v0.2.12: WoS compacts only positive same-field text and preserves per-occurrence quotes", () => {
  const exportText = (input, field) => buildWosExpression(parse(input), field ? { fields: [field] } : {}).copyText;
  for (const [field, tag] of [[undefined, "TS"], ["title", "TI"], ["abstractNote", "AB"], ["DOI", "DO"], ["creator", "AU"]]) {
    for (const [a, b, c] of [["Earthquakes", "Friction", "Slip"], ["Model", "Transfer", "Rock"]]) {
      const compact = ["TS", "TI", "AB"].includes(tag), atom = word => `${tag}=(${word})`;
      const pair = compact ? atom(`${a} ${b}`) : `(${atom(a)} AND ${atom(b)})`;
      assert.equal(exportText(`${a} ${b}`, field), pair);
      assert.equal(exportText(`(${a} ${b}) OR ${c}`, field), `(${pair} OR ${atom(c)})`);
      const repeated = compact ? atom(`${a} "${a}"`) : `(${atom(a)} AND ${atom(`"${a}"`)})`;
      assert.equal(exportText(`${a} "${a}"`, field), repeated);
      if (compact) {
        assert.equal(exportText(`${a} ${b} NOT ${c}`, field), `(${pair} NOT ${atom(c)})`);
        for (const word of ["岩石", "지진"]) assert.equal(exportText(`${a} ${word} ${b}`, field), atom(`${a} AND ${word} AND ${b}`));
      }
    }
  }
  for (const word of ["or", "Not", "same", "NEAR", "near/37"]) assert.equal(exportText(`Fault ${word} Slip`), `TS=(Fault "${word}" Slip)`);
  assert.equal(exportText("Fault and Slip"), "TS=(Fault and Slip)");
  for (const bad of ['Fault "Sl*"', 'Fault "Slip\\" rock"', 'Fault "unfinished']) assert.equal(exportText(bad), "");
});

function nativeTruth(conditions, fields) {
  const stack = [{ values: [], any: false }];
  const truth = ({ values, any }) => any ? values.some(Boolean) : values.every(Boolean);
  for (const { field, operator, value } of conditions) {
    if (field === "groupStart") stack.push({ values: [], any: false });
    else if (field === "groupEnd") { const group = stack.pop(); stack.at(-1).values.push(truth(group)); }
    else if (field === "joinMode") stack.at(-1).any = operator === "any";
    else if (field === "title" || field === "abstractNote") {
      const hit = fields[field].includes(value);
      stack.at(-1).values.push(operator === "contains" ? hit : operator === "doesNotContain" ? !hit : operator === "is" ? fields[field] === value : fields[field] !== value);
    }
  }
  assert.equal(stack.length, 1);
  return truth(stack[0]);
}

test("bounded Boolean trees compile to the truth table over native title and abstract leaves", t => {
  const previous = globalThis.Zotero;
  t.after(() => { globalThis.Zotero = previous; });
  globalThis.Zotero = { Search: class {
    conditions = [];
    addCondition(field, operator, value) { this.conditions.push({ field, operator, value }); }
  } };
  const spec = { text: "", scope: { type: "library", libraryID: 1 }, fields: ["title", "abstractNote"] };
  const a = { text: "alpha" }, b = { text: "beta" };
  const group = (op, ...children) => ({ op, children });
  const first = [a, b, group("NOT", a), group("NOT", b), group("AND", a, b), group("OR", a, b)];
  const trees = first.flatMap(x => [x, group("NOT", x), ...first.flatMap(y => [group("AND", x, y), group("OR", x, y)])]);
  const expected = (node, leaves) => node.op === "AND" ? node.children.every(child => expected(child, leaves))
    : node.op === "OR" ? node.children.some(child => expected(child, leaves)) : node.op === "NOT" ? !expected(node.children[0], leaves) : leaves[node.text];
  for (const tree of trees) {
    const search = SearchService.prototype.buildSearch({ ...spec, queryTree: tree });
    for (let mask = 0; mask < 16; mask++) {
      const inputs = { title: [mask & 1 ? "alpha" : "", mask & 2 ? "beta" : ""].join(" "),
        abstractNote: [mask & 4 ? "alpha" : "", mask & 8 ? "beta" : ""].join(" ") };
      assert.equal(nativeTruth(search.conditions, inputs), expected(tree, { alpha: !!(mask & 5), beta: !!(mask & 10) }), JSON.stringify({ tree, inputs }));
    }
  }
});

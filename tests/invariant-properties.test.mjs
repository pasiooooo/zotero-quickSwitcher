import test from "node:test";
import assert from "node:assert/strict";
import { matchRanges, mergeLayoutRecords, resolveSearchParents, validateLayoutRecord, wouldCycleSearch } from "../src/core.mjs";

function* assignments(choices, size, prefix = []) {
  if (!size) yield prefix;
  else for (const choice of choices) yield* assignments(choices, size - 1, [...prefix, choice]);
}

// A finite functional graph contains a cycle through start iff start is
// reached again within |V| steps. Paths feeding into a cycle aren't members.
function cycleThrough(graph, start) {
  const cycle = [start];
  for (let node = graph.get(start); graph.has(node) && cycle.length <= graph.size; node = graph.get(node)) {
    if (node === start) return cycle;
    cycle.push(node);
  }
  return [];
}

test("all parent graphs of up to four searches cut exactly the least key per cycle", () => {
  const keys = ["AAAA2222", "BBBB2222", "CCCC2222", "DDDD2222"];
  let checked = 0;
  for (let size = 0; size <= keys.length; size++) {
    const nodes = keys.slice(0, size);
    for (const values of assignments([...nodes, null, "MISSING1"], size)) {
      const graph = new Map(nodes.map((node, index) => [node, values[index]]));
      const parentOf = key => graph.get(key), actual = resolveSearchParents(nodes, parentOf);
      const expected = new Map(nodes.map(node => {
        const cycle = cycleThrough(graph, node).sort();
        return [node, cycle[0] === node || !graph.has(parentOf(node)) ? null : parentOf(node)];
      }));
      assert.deepEqual(actual, expected);
      assert.deepEqual(resolveSearchParents([...nodes].reverse(), parentOf), expected);
      assert.deepEqual(resolveSearchParents(nodes, key => actual.get(key)), expected);
      for (const node of nodes) {
        assert.deepEqual(cycleThrough(actual, node), []);
        for (const parent of [...nodes, null]) {
          const changed = new Map(actual).set(node, parent);
          assert.equal(wouldCycleSearch(node, parent, key => actual.get(key)), cycleThrough(changed, node).length > 0);
        }
      }
      checked++;
    }
  }
  assert.equal(checked, 1441);
});

const devices = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"];
const key = "u:AAAA2222";
const place = order => ({ parentCollectionKey: null, anchorCollectionKey: null, anchorSide: "after", order });
const envelope = (clock, device, placement) => ({ [key]: { libraryKey: "u", searchKey: "AAAA2222", placement, version: { clock, deviceID: devices[device] } } });

test("layout merge is an idempotent, commutative, associative pointwise maximum when versions identify payloads", () => {
  const maps = [{}, ...[0, 1, 2].flatMap(clock => devices.map((_, device) => envelope(clock, device, clock === 2 ? null : place(clock + device))))];
  // Ordered by independently assigned Lamport clock, then device suffix.
  for (const [i, j, k] of assignments(maps.map((_, i) => i), 3)) {
    const [a, b, c] = [maps[i], maps[j], maps[k]], winner = maps[Math.max(i, j, k)];
    assert.deepEqual(mergeLayoutRecords(a, a), a);
    assert.deepEqual(mergeLayoutRecords(a, b, c), winner);
    assert.deepEqual(mergeLayoutRecords(c, b, a), winner);
    assert.deepEqual(mergeLayoutRecords(mergeLayoutRecords(a, b), c), mergeLayoutRecords(a, mergeLayoutRecords(b, c)));
  }
  const other = { "g2:BBBB2222": { ...maps[1][key], libraryKey: "g2", searchKey: "BBBB2222" } };
  assert.deepEqual(mergeLayoutRecords(maps.at(-1), other), { ...maps.at(-1), ...other });
});

test("counterexample: two valid layout payloads with one version need not converge", () => {
  const a = envelope(7, 0, place(1)), b = envelope(7, 0, null);
  assert.ok(validateLayoutRecord(a[key]) && validateLayoutRecord(b[key]));
  assert.deepEqual(mergeLayoutRecords(a, b), a);
  assert.deepEqual(mergeLayoutRecords(b, a), b);
  assert.notDeepEqual(a, b);
});

test("counterexample: disjoint normalized hits can share an original UTF-16 range", () => {
  assert.deepEqual(matchRanges("ß", "s"), [{ start: 0, end: 1 }, { start: 0, end: 1 }]);
});

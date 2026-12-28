import assert from "node:assert/strict";
import { test } from "node:test";
import { diffText, hasChanges, versionDiff } from "./version-diff.ts";

test("cuenta las tomas nuevas, las que salieron y las que siguen", () => {
  assert.deepEqual(versionDiff(["a", "b", "c"], ["b", "c", "d", "e"]), { added: 2, removed: 1, kept: 2 });
  assert.deepEqual(versionDiff([], ["a", "b"]), { added: 2, removed: 0, kept: 0 });
  assert.deepEqual(versionDiff(["a", "b"], ["b", "a"]), { added: 0, removed: 0, kept: 2 }); // el orden no importa
});

test("hay cambios si entra o sale alguna toma", () => {
  assert.equal(hasChanges(versionDiff(["a"], ["a", "b"])), true);
  assert.equal(hasChanges(versionDiff(["a", "b"], ["a"])), true);
  assert.equal(hasChanges(versionDiff(["a", "b"], ["b", "a"])), false);
});

test("el cambio en texto", () => {
  assert.equal(diffText({ added: 12, removed: 2, kept: 5 }), "12 nuevas, 2 retiradas");
  assert.equal(diffText({ added: 1, removed: 0, kept: 5 }), "1 nueva");
  assert.equal(diffText({ added: 0, removed: 1, kept: 5 }), "1 retirada");
  assert.equal(diffText({ added: 0, removed: 0, kept: 5 }), "sin cambios");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { CAPABILITIES, canEnterStudio, homePath, permissionText, ROLES } from "./permissions.ts";

test("cada rol llega directo a su trabajo", () => {
  assert.deepEqual(
    ROLES.map((r) => [r, homePath(r)]),
    [
      ["admin", "/studio"],
      ["curator", "/studio"],
      ["interpreter_validator", "/studio/revision"],
      ["deaf_validator", "/studio/revision"],
      ["contributor", "/studio"],
      ["student", "/sim"],
    ],
  );
  assert.equal(homePath(null), "/studio");
  assert.deepEqual(ROLES.filter((r) => !canEnterStudio(r)), ["student"]);
});

test("la tabla de permisos en palabras", () => {
  assert.equal(permissionText("admin", "accounts.manage"), "Sí");
  assert.equal(permissionText("curator", "accounts.manage"), "No");
  assert.equal(permissionText("deaf_validator", "sample.view_others"), "Solo su bandeja");
  assert.equal(permissionText("contributor", "sample.view_others"), "No");
  assert.deepEqual(CAPABILITIES.filter((c) => permissionText("student", c) !== "No"), ["package.download"]);
});

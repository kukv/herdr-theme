import { test } from "node:test";
import assert from "node:assert/strict";
import { tabLabel } from "../tabs-model.js";

test("tabLabel", () => {
  assert.equal(tabLabel({ named: true, name: "fix login" }, { program: { name: "zsh" } }), "fix login");
  assert.equal(tabLabel({ named: false, name: "2" }, { program: { name: "Claude Code" } }), "Claude Code");
  assert.equal(tabLabel({ named: false, name: "2" }, undefined), "2");
});

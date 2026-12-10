import { test } from "node:test";
import assert from "node:assert/strict";
import { ageLabel, agentTitle, groupAgents } from "../agents-model.js";

test("groupAgents: スペースごと", () => {
  const a = [
    { space: "s1", space_name: "one", status: "idle", seq: 1 },
    { space: "s2", space_name: "two", status: "blocked", seq: 2 },
    { space: "s1", space_name: "one", status: "working", seq: 3 },
  ];
  assert.deepEqual(groupAgents(a, "space").map((g) => [g.name, g.rows.length]), [["one", 2], ["two", 1]]);
  assert.deepEqual(groupAgents(a, "space")[0].rows.map((r) => r.seq), [1, 3]);
});

test("groupAgents: 優先度順", () => {
  const a = [
    { space: "s1", space_name: "one", status: "idle", seq: 9 },
    { space: "s1", space_name: "one", status: "working", seq: 1 },
    { space: "s2", space_name: "two", status: "done", seq: 2 },
    { space: "s2", space_name: "two", status: "blocked", seq: 3 },
    { space: "s2", space_name: "two", status: "blocked", seq: 5 },
  ];
  const groups = groupAgents(a, "priority");
  assert.equal(groups.length, 1);
  assert.equal(groups[0].space, null);
  assert.deepEqual(groups[0].rows.map((r) => [r.status, r.seq]),
    [["blocked", 5], ["blocked", 3], ["done", 2], ["working", 1], ["idle", 9]]);
});

test("groupAgents: 0 件", () => {
  assert.deepEqual(groupAgents([], "space"), []);
  assert.deepEqual(groupAgents([], "priority"), []);
});

test("ageLabel", () => {
  assert.equal(ageLabel(null, 0), "");
  assert.equal(ageLabel(0, 30_000), "<1m");
  assert.equal(ageLabel(0, 19 * 60_000), "19m");
  assert.equal(ageLabel(0, 3 * 3_600_000), "3h");
  assert.equal(ageLabel(0, 2 * 86_400_000), "2d");
  assert.equal(ageLabel(100, 0), "<1m");
});

test("agentTitle", () => {
  const program = { name: "Claude Code" };
  assert.equal(agentTitle({ pane_name: "fix login", title: "t", program }), "fix login");
  assert.equal(agentTitle({ pane_name: "", title: "t", program }), "t");
  assert.equal(agentTitle({ pane_name: null, title: "", program }), "Claude Code");
});

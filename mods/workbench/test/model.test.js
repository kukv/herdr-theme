import { test } from "node:test";
import assert from "node:assert/strict";
import { agentsDot, findNode, machineCommand, panelState, prBadge, toggleCommands } from "../model.js";

const layout = (hidden, active) => ({
  id: "root",
  children: [{ id: "sidebar", hidden, children: [{ id: "sidebar-body", active, children: [] }] }],
});

test("閉じているときは選んで開く", () => {
  assert.deepEqual(toggleCommands(layout(true, "spaces"), "gh-prs"), [
    ["layout.select", { stack: "sidebar-body", child: "gh-prs" }],
    ["layout.show", { id: "sidebar" }],
  ]);
});

test("開いていて同じビューなら閉じる", () => {
  assert.deepEqual(toggleCommands(layout(false, "gh-prs"), "gh-prs"), [
    ["layout.hide", { id: "sidebar" }],
  ]);
});

test("開いていて別のビューなら切り替える", () => {
  assert.deepEqual(toggleCommands(layout(false, "spaces"), "agents"), [
    ["layout.select", { stack: "sidebar-body", child: "agents" }],
    ["layout.show", { id: "sidebar" }],
  ]);
});

test("sidebar が無いレイアウトでは何もしない", () => {
  assert.deepEqual(toggleCommands({ id: "root", children: [] }, "spaces"), []);
});

test("panelState", () => {
  assert.deepEqual(panelState(layout(false, "agents")), { open: true, active: "agents", present: true });
  assert.deepEqual(panelState(layout(true, "agents")), { open: false, active: "agents", present: true });
  assert.deepEqual(panelState({ id: "root", children: [] }), { open: false, active: null, present: false });
});

test("panelState は hidden が無い sidebar を開いているとみなす", () => {
  const tree = { id: "root", children: [{ id: "sidebar", children: [{ id: "sidebar-body", active: "spaces", children: [] }] }] };
  assert.deepEqual(panelState(tree), { open: true, active: "spaces", present: true });
});

test("findNode", () => {
  const tree = layout(false, "spaces");
  assert.equal(findNode(tree, "sidebar-body").active, "spaces");
  assert.equal(findNode(tree, "nope"), null);
  assert.equal(findNode(null, "sidebar"), null);
});

test("prBadge", () => {
  assert.equal(prBadge(3), "3");
  assert.equal(prBadge(0), null);
  assert.equal(prBadge(null), null);
  assert.equal(prBadge(undefined), null);
});

test("agentsDot は blocked がいるときだけ", () => {
  assert.equal(agentsDot([{ status: "working" }, { status: "done" }]), false);
  assert.equal(agentsDot([{ status: "idle" }, { status: "blocked" }]), true);
  assert.equal(agentsDot([]), false);
});

test("machineCommand は、そのマシンのスペースがあれば選び、無ければ作る", () => {
  const spaces = [
    { id: "s1", machine: null },
    { id: "s2", machine: "dev-box" },
  ];
  assert.deepEqual(machineCommand(spaces, "dev-box"), ["space.select", { id: "s2" }]);
  assert.deepEqual(machineCommand(spaces, null), ["space.select", { id: "s1" }]);
  assert.deepEqual(machineCommand(spaces, "other"), ["space.new", { machine: "other" }]);
  assert.deepEqual(machineCommand([], null), ["space.new", { machine: "" }]);
});

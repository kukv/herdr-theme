import { test } from "node:test";
import assert from "node:assert/strict";
import {
  agentsDot, dropMove, findNode, formatShortcut, machineCommand, panelState, prBadge, reviewCount, tabsStart, toggleCommands,
} from "../model.js";

const layout = (hidden, active) => ({
  id: "root",
  children: [{
    id: "sidebar", hidden,
    children: [{ id: "sidebar-body", active, children: ["spaces", "agents", "gh-prs"].map((id) => ({ id })) }],
  }],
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

test("sidebar-body が無いか、そのビューの子が無ければ何もしない", () => {
  const noBody = { id: "root", children: [{ id: "sidebar", hidden: true, children: [] }] };
  assert.deepEqual(toggleCommands(noBody, "spaces"), []);
  assert.deepEqual(toggleCommands(layout(true, "spaces"), "gh-issues"), []);
});

test("reviewCount: ok で件数が数のときだけ件数、それ以外は null", () => {
  assert.equal(reviewCount({ state: "ok", data: { search: { issueCount: 12 } } }), 12);
  assert.equal(reviewCount({ state: "ok", data: { search: { issueCount: 0 } } }), 0);
  assert.equal(reviewCount({ state: "ok", data: {} }), null);
  assert.equal(reviewCount({ state: "auth", stdout: "", message: "gh auth login" }), null);
  assert.equal(reviewCount({ state: "not-found", stdout: "", message: "" }), null);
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

test("formatShortcut", () => {
  assert.equal(formatShortcut("cmd-shift-p", true), "⇧⌘P");
  assert.equal(formatShortcut("ctrl-shift-p", false), "Ctrl+Shift+P");
  assert.equal(formatShortcut(undefined, true), null);
});

test("formatShortcut: mac 以外では cmd を Ctrl と書き、mac では ⌃⌥⇧⌘ の順に並べる", () => {
  assert.equal(formatShortcut("cmd-shift-p", false), "Ctrl+Shift+P");
  assert.equal(formatShortcut("cmd-alt-ctrl-k", true), "⌃⌥⌘K");
});

test("formatShortcut: キー名が取れない（cmd-- など）ときは null", () => {
  assert.equal(formatShortcut("cmd--", true), null);
});

test("dropMove", () => {
  assert.deepEqual(dropMove(["a", "b", "c"], "a", "c"), { id: "a", index: 3 });
  assert.deepEqual(dropMove(["a", "b", "c"], "c", "a"), { id: "c", index: 1 });
  assert.equal(dropMove(["a", "b"], "a", "a"), null);
  assert.equal(dropMove(["a", "b"], "a", null), null);
  assert.equal(dropMove(["a", "b"], "x", "b"), null);
});

const body = (sidebarHidden, sidebarPx) => ({
  id: "root",
  children: [{ id: "top-bar" }, {
    id: "body",
    children: [
      { id: "toolbar", size: { px: 44 } },
      { id: "sidebar", hidden: sidebarHidden, size: { px: sidebarPx } },
      { id: "work" },
    ],
  }],
});

test("タブは左パネルの右端から始まる", () => {
  assert.equal(tabsStart(body(false, 300)), 344);
  assert.equal(tabsStart(body(false, 520)), 564);
});

test("左パネルを閉じているときは検索ボックスの後ろから始まる", () => {
  assert.equal(tabsStart(body(true, 300)), 294);
});

test("左パネルが検索ボックスより狭いときも検索ボックスに重ならない", () => {
  assert.equal(tabsStart(body(false, 100)), 294);
});

test("左パネルが無いレイアウトでは検索ボックスの後ろから始まる", () => {
  assert.equal(tabsStart({ id: "root", children: [] }), 294);
  assert.equal(tabsStart(null), 294);
});

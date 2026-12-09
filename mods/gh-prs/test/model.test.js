import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ghCandidates,
  classifyGhError,
  graphqlArgs,
  parseCommand,
  relativeTime,
  findNode,
  isPanelOpen,
  togglePanelCommands,
  registerPanel,
} from "../model.js";

const body = (active, children = []) => ({ id: "panel-body", type: "stack", active, children });
const tree = (hidden, active) => ({
  id: "root",
  children: [
    { id: "main", children: [] },
    { id: "panel", hidden, children: [body(active, [{ id: "files" }, { id: "gh-prs" }])] },
  ],
});
const closedTree = tree(true, "files");
const filesOpenTree = tree(false, "files");
const selfOpenTree = tree(false, "gh-prs");

test("ghCandidates", () =>
  assert.deepEqual(ghCandidates("/h"), [
    "/opt/homebrew/bin/gh",
    "/usr/local/bin/gh",
    "/h/.local/share/mise/shims/gh",
    "/h/.local/bin/gh",
    "/usr/bin/gh",
  ]));

test("classifyGhError", () => {
  assert.equal(classifyGhError({ code: 0, stdout: "{}", stderr: "" }), "ok");
  assert.equal(
    classifyGhError({ code: 4, stdout: "", stderr: "To get started with GitHub CLI, please run:  gh auth login" }),
    "not-logged-in",
  );
  assert.equal(classifyGhError({ code: 1, stdout: "", stderr: "HTTP 502" }), "error");
});

test("graphqlArgs", () =>
  assert.deepEqual(graphqlArgs("query{x}", { q: "is:pr", n: 3 }), [
    "api", "graphql", "-f", "query=query{x}", "-f", "q=is:pr", "-F", "n=3",
  ]));

test("parseCommand", () => {
  assert.deepEqual(parseCommand("refresh"), { kind: "refresh" });
  assert.deepEqual(parseCommand("open:example-org/widgets#12"), { kind: "open", repo: "example-org/widgets", number: 12 });
  assert.deepEqual(parseCommand("tab:review"), { kind: "tab", name: "review" });
  assert.deepEqual(parseCommand("back"), { kind: "back" });
  assert.equal(parseCommand("open:nope"), null);
  assert.equal(parseCommand("rm -rf"), null);
});

test("parseCommand rejects malformed input", () => {
  assert.equal(parseCommand("tab:"), null);
  assert.equal(parseCommand("open:example-org/widgets#0"), null);
  assert.equal(parseCommand("open:example-org/widgets#-1"), null);
  assert.equal(parseCommand("open:example-org/widgets#1.5"), null);
  assert.equal(parseCommand("open:example-org/widgets#abc"), null);
  assert.equal(parseCommand("open:/widgets#1"), null);
  assert.equal(parseCommand("open:example-org/#1"), null);
  assert.equal(parseCommand("open:a/b/c#1"), null);
  assert.equal(parseCommand("bogus:x"), null);
  assert.equal(parseCommand(""), null);
});

test("relativeTime", () => {
  const now = Date.parse("2026-01-02T00:00:00Z");
  assert.equal(relativeTime("2026-01-01T23:59:30Z", now), "now");
  assert.equal(relativeTime("2026-01-01T23:15:00Z", now), "45m");
  assert.equal(relativeTime("2026-01-01T21:00:00Z", now), "3h");
  assert.equal(relativeTime("2025-12-30T00:00:00Z", now), "3d");
});

test("findNode searches depth-first", () => {
  assert.equal(findNode(filesOpenTree, "panel-body").id, "panel-body");
  assert.equal(findNode(filesOpenTree, "gh-prs").id, "gh-prs");
  assert.equal(findNode(filesOpenTree, "nope"), null);
});

test("isPanelOpen", () => {
  assert.equal(isPanelOpen(closedTree, "gh-prs"), false);
  assert.equal(isPanelOpen(filesOpenTree, "gh-prs"), false);
  assert.equal(isPanelOpen(selfOpenTree, "gh-prs"), true);
  assert.equal(isPanelOpen(tree(true, "gh-prs"), "gh-prs"), false);
  assert.equal(isPanelOpen({ id: "root", children: [] }, "gh-prs"), false);
});

test("togglePanelCommands opens when hidden", () =>
  assert.deepEqual(togglePanelCommands(closedTree, "gh-prs"), [
    ["layout.select", { stack: "panel-body", child: "gh-prs" }],
    ["layout.show", { id: "panel" }],
  ]));
test("togglePanelCommands switches when another child active", () =>
  assert.deepEqual(togglePanelCommands(filesOpenTree, "gh-prs"), [
    ["layout.select", { stack: "panel-body", child: "gh-prs" }],
    ["layout.show", { id: "panel" }],
  ]));
test("togglePanelCommands closes when self active", () =>
  assert.deepEqual(togglePanelCommands(selfOpenTree, "gh-prs"), [["layout.hide", { id: "panel" }]]));
test("togglePanelCommands without panel-body", () =>
  assert.deepEqual(togglePanelCommands({ id: "root", children: [] }, "gh-prs"), []));

test("registerPanel", () => {
  assert.deepEqual(registerPanel(null, "gh-prs"), ["files", "changes", "gh-prs"]);
  assert.deepEqual(registerPanel(undefined, "gh-prs"), ["files", "changes", "gh-prs"]);
  assert.deepEqual(registerPanel(["files"], "gh-prs"), ["files", "gh-prs"]);
  assert.equal(registerPanel(["files", "gh-prs"], "gh-prs"), null);
});

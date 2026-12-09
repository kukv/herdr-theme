import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  PR_TABS,
  searchQuery,
  LIST_QUERY,
  COUNT_QUERY,
  parseSearchPage,
  mergePages,
  repoOptions,
  filterByRepo,
  tabCounts,
  normalizeRepo,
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

const fx = JSON.parse(readFileSync(new URL("./fixtures/search.json", import.meta.url), "utf8"));
const W = "example-org/widgets";
const G = "example-org/gears";
const listsOf = () => ({
  mine: mergePages([parseSearchPage(fx.mine)]),
  assigned: mergePages([parseSearchPage(fx.assigned), parseSearchPage(fx.assignedPage2)]),
  review: mergePages([parseSearchPage(fx.review)]),
});

test("PR_TABS", () =>
  assert.deepEqual(PR_TABS, [
    { key: "mine", label: "Mine", qualifier: "author:@me" },
    { key: "assigned", label: "Assigned", qualifier: "assignee:@me" },
    { key: "review", label: "Review requested", qualifier: "review-requested:@me" },
  ]));

test("searchQuery", () =>
  assert.equal(
    searchQuery("review-requested:@me"),
    "is:pr is:open archived:false review-requested:@me",
  ));

test("LIST_QUERY / COUNT_QUERY text", () => {
  for (const s of ["$q", "$after", "first: 100", "pageInfo", "hasNextPage", "endCursor"]) {
    assert.ok(LIST_QUERY.includes(s), s);
  }
  assert.ok(COUNT_QUERY.includes("$q:String!"));
  assert.ok(COUNT_QUERY.includes("first: 0"));
  assert.ok(COUNT_QUERY.includes("issueCount"));
});

test("parseSearchPage: rows, count, next", () => {
  const a = parseSearchPage(fx.mine);
  assert.equal(a.count, 2);
  assert.equal(a.next, null);
  assert.deepEqual(a.rows[0], {
    repo: W,
    number: 1,
    title: "Fixture PR 1",
    url: `https://github.com/${W}/pull/1`,
    isDraft: false,
    updatedAt: "2026-12-01T00:00:00Z",
    author: "octo-user",
    reviewDecision: "APPROVED",
    checks: "success",
  });
  assert.equal(a.rows[1].checks, "failure");
  assert.equal(a.rows[1].isDraft, true);
  const b = parseSearchPage(fx.assigned);
  assert.equal(b.count, 87);
  assert.equal(b.next, "CUR1");
  assert.equal(b.rows[0].checks, "pending");
  assert.equal(b.rows[1].author, "ghost");
  assert.equal(b.rows[1].checks, null);
  assert.equal(parseSearchPage(fx.review).rows[0].checks, "pending");
  const c = parseSearchPage(fx.assignedPage2);
  assert.equal(c.next, null);
  assert.equal(c.rows.length, 1);
  assert.equal(c.rows[0].checks, "failure");
});

test("mergePages", () => {
  const m = mergePages([parseSearchPage(fx.assigned), parseSearchPage(fx.assignedPage2)]);
  assert.equal(m.count, 87);
  assert.equal(m.rows.length, 3);
  assert.equal(m.truncated, true);
  assert.deepEqual(m.rows.map((r) => r.number), [3, 4, 5]);
  assert.equal(mergePages([parseSearchPage(fx.mine)]).truncated, false);
  assert.deepEqual(mergePages([]), { count: 0, rows: [], truncated: false });
});

test("repoOptions", () => assert.deepEqual(repoOptions(listsOf()), [G, W]));

test("filterByRepo", () => {
  const { mine } = listsOf();
  assert.equal(filterByRepo(mine.rows, null), mine.rows);
  assert.deepEqual(filterByRepo(mine.rows, W).map((r) => r.number), [1]);
});

test("tabCounts", () => {
  assert.deepEqual(tabCounts(listsOf(), null), { mine: 2, assigned: 3, review: 1 });
  assert.deepEqual(tabCounts(listsOf(), W), { mine: 1, assigned: 1, review: 1 });
});

test("normalizeRepo", () => {
  assert.equal(normalizeRepo("gone/repo", ["a/b"]), null);
  assert.equal(normalizeRepo("a/b", ["a/b"]), "a/b");
  assert.equal(normalizeRepo(null, ["a/b"]), null);
});

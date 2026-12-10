import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ghCandidates,
  classifyGhError,
  graphqlArgs,
  fetchLists,
  parseCommand,
  relativeTime,
  avatarColor,
  tintBg,
  findNode,
  isPanelOpen,
  togglePanelCommands,
  registerPanel,
  ISSUE_TABS,
  searchQuery,
  excludeQualifiers,
  LIST_QUERY,
  parseSearchPage,
  mergePages,
  repoOptions,
  filterByRepo,
  tabCounts,
  repoCounts,
  matchRepos,
  updatedLabel,
  normalizeRepo,
  splitRepo,
  ISSUE_DETAIL_QUERY,
  parseIssueDetail,
  issueCloseArgs,
  issueCommentArgs,
  mentionReply,
  issueTimeline,
} from "../model.js";

const body = (active, children = []) => ({ id: "panel-body", type: "stack", active, children });
const tree = (hidden, active) => ({
  id: "root",
  children: [
    { id: "main", children: [] },
    { id: "panel", hidden, children: [body(active, [{ id: "files" }, { id: "gh-issues" }])] },
  ],
});
const closedTree = tree(true, "files");
const filesOpenTree = tree(false, "files");
const selfOpenTree = tree(false, "gh-issues");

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
  assert.equal(relativeTime("2025-12-26T00:00:01Z", now), "6d");
  assert.equal(relativeTime("2025-12-26T00:00:00Z", now), "1w");
  assert.equal(relativeTime("2025-12-19T00:00:00Z", now), "2w");
  assert.equal(relativeTime("2025-10-01T00:00:00Z", now), "13w");
});

test("avatarColor: one of the design's avatar colors, stable per login", () => {
  const palette = ["#3a4a63", "#5a4a3a", "#3d5a4a"];
  for (const login of ["octo-user", "octo-two", "reviewer-a", "reviewer-b", "ghost", ""]) {
    assert.ok(palette.includes(avatarColor(login)), login);
    assert.equal(avatarColor(login), avatarColor(login));
  }
  const used = new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map(avatarColor));
  assert.equal(used.size, 3);
});

test("tintBg: #rrggbbaa with a padded alpha byte", () => {
  assert.equal(tintBg("#6fcf8a", 0.14), "#6fcf8a24");
  assert.equal(tintBg("#f2777a", 0.06), "#f2777a0f");
  assert.equal(tintBg("d73a4a", 0.12), "#d73a4a1f");
  assert.equal(tintBg("#abc", 1), "#aabbccff");
  assert.equal(tintBg("#e5c07bff", 0.1), "#e5c07b1a");
  assert.equal(tintBg("#E5C07B", 0), "#e5c07b00");
});

test("findNode searches depth-first", () => {
  assert.equal(findNode(filesOpenTree, "panel-body").id, "panel-body");
  assert.equal(findNode(filesOpenTree, "gh-issues").id, "gh-issues");
  assert.equal(findNode(filesOpenTree, "nope"), null);
});

test("isPanelOpen", () => {
  assert.equal(isPanelOpen(closedTree, "gh-issues"), false);
  assert.equal(isPanelOpen(filesOpenTree, "gh-issues"), false);
  assert.equal(isPanelOpen(selfOpenTree, "gh-issues"), true);
  assert.equal(isPanelOpen(tree(true, "gh-issues"), "gh-issues"), false);
  assert.equal(isPanelOpen({ id: "root", children: [] }, "gh-issues"), false);
});

test("togglePanelCommands opens when hidden", () =>
  assert.deepEqual(togglePanelCommands(closedTree, "gh-issues"), [
    ["layout.select", { stack: "panel-body", child: "gh-issues" }],
    ["layout.show", { id: "panel" }],
  ]));
test("togglePanelCommands switches when another child active", () =>
  assert.deepEqual(togglePanelCommands(filesOpenTree, "gh-issues"), [
    ["layout.select", { stack: "panel-body", child: "gh-issues" }],
    ["layout.show", { id: "panel" }],
  ]));
test("togglePanelCommands closes when self active", () =>
  assert.deepEqual(togglePanelCommands(selfOpenTree, "gh-issues"), [["layout.hide", { id: "panel" }]]));
test("togglePanelCommands without panel-body", () =>
  assert.deepEqual(togglePanelCommands({ id: "root", children: [] }, "gh-issues"), []));

test("registerPanel", () => {
  assert.deepEqual(registerPanel(null, "gh-issues"), ["files", "changes", "gh-issues"]);
  assert.deepEqual(registerPanel(undefined, "gh-issues"), ["files", "changes", "gh-issues"]);
  assert.deepEqual(registerPanel(["files"], "gh-issues"), ["files", "gh-issues"]);
  assert.equal(registerPanel(["files", "gh-issues"], "gh-issues"), null);
});

const fx = JSON.parse(readFileSync(new URL("./fixtures/search.json", import.meta.url), "utf8"));
const W = "example-org/widgets";
const G = "example-org/gears";
const listsOf = () => ({
  created: mergePages([parseSearchPage(fx.created)]),
  assigned: mergePages([parseSearchPage(fx.assigned), parseSearchPage(fx.assignedPage2)]),
});

test("ISSUE_TABS", () =>
  assert.deepEqual(ISSUE_TABS, [
    { key: "created", label: "Created", qualifier: "author:@me" },
    { key: "assigned", label: "Assigned", qualifier: "assignee:@me" },
  ]));

test("searchQuery", () =>
  assert.equal(searchQuery("assignee:@me"), "is:issue is:open archived:false assignee:@me -user:bright-room-sandbox"));

test("LIST_QUERY text", () => {
  for (const s of ["$q:String!", "$after:String", "first: 100", "type: ISSUE", "pageInfo", "hasNextPage", "endCursor", "... on Issue"]) {
    assert.ok(LIST_QUERY.includes(s), s);
  }
  assert.ok(!LIST_QUERY.includes("PullRequest"));
  assert.ok(LIST_QUERY.includes("labels(first:1){nodes{name color}}"));
  assert.ok(LIST_QUERY.includes("comments{totalCount}"));
});

test("parseSearchPage: rows, count, next, null nodes skipped, ghost author", () => {
  const a = parseSearchPage(fx.created);
  assert.equal(a.count, 2);
  assert.equal(a.next, null);
  assert.equal(a.rows.length, 2);
  assert.deepEqual(a.rows[0], {
    repo: W,
    number: 1,
    title: "Fixture issue 1",
    url: `https://github.com/${W}/issues/1`,
    updatedAt: "2026-12-01T00:00:00Z",
    author: "octo-user",
    label: { name: "bug", color: "d73a4a" },
    commentCount: 3,
  });
  assert.equal(a.rows[1].label, null);
  assert.equal(a.rows[1].commentCount, 0);
  const b = parseSearchPage(fx.assigned);
  assert.equal(b.count, 87);
  assert.equal(b.next, "CUR1");
  assert.equal(b.rows[1].author, "ghost");
  assert.equal(b.rows[1].label, null);
  assert.equal(b.rows[1].commentCount, 0);
  assert.equal(parseSearchPage(fx.assignedPage2).next, null);
});

test("mergePages", () => {
  const m = mergePages([parseSearchPage(fx.assigned), parseSearchPage(fx.assignedPage2)]);
  assert.equal(m.count, 87);
  assert.deepEqual(m.rows.map((r) => r.number), [3, 4, 5]);
  assert.equal(m.truncated, true);
  assert.equal(mergePages([parseSearchPage(fx.created)]).truncated, false);
  assert.deepEqual(mergePages([]), { count: 0, rows: [], truncated: false });
});

test("repoOptions", () => assert.deepEqual(repoOptions(listsOf()), [G, W]));

test("filterByRepo", () => {
  const { created } = listsOf();
  assert.equal(filterByRepo(created.rows, null), created.rows);
  assert.deepEqual(filterByRepo(created.rows, W).map((r) => r.number), [1]);
});

test("tabCounts", () => {
  assert.deepEqual(tabCounts(listsOf(), null), { created: 2, assigned: 3 });
  assert.deepEqual(tabCounts(listsOf(), W), { created: 1, assigned: 1 });
});

test("repoCounts: rows of every tab, per repo", () =>
  assert.deepEqual(repoCounts(listsOf()), { [W]: 2, [G]: 3 }));

test("repoCounts: a PR or issue in two tabs counts once", () => {
  const row = (repo, number) => ({ repo, number });
  const lists = {
    a: { rows: [row(W, 1), row(W, 2)] },
    b: { rows: [row(W, 1), row(G, 1)] },
  };
  assert.deepEqual(repoCounts(lists), { [W]: 2, [G]: 1 });
});

test("matchRepos: case-insensitive substring, blank keeps all", () => {
  assert.deepEqual(matchRepos([G, W], ""), [G, W]);
  assert.deepEqual(matchRepos([G, W], "  "), [G, W]);
  assert.deepEqual(matchRepos([G, W], "WID"), [W]);
  assert.deepEqual(matchRepos([G, W], "nothing"), []);
});

test("updatedLabel", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  assert.equal(updatedLabel("2026-12-09T11:59:30Z", now), "Updated just now");
  assert.equal(updatedLabel("2026-12-09T11:59:00Z", now), "Updated 1m ago");
  assert.equal(updatedLabel("2026-12-09T10:00:00Z", now), "Updated 2h ago");
});

test("normalizeRepo", () => {
  assert.equal(normalizeRepo("gone/repo", ["a/b"]), null);
  assert.equal(normalizeRepo("a/b", ["a/b"]), "a/b");
  assert.equal(normalizeRepo(null, ["a/b"]), null);
});

test("splitRepo", () => assert.deepEqual(splitRepo("example-org/widgets"), { owner: "example-org", name: "widgets" }));

const dx = JSON.parse(readFileSync(new URL("./fixtures/issue-detail.json", import.meta.url), "utf8"));
const detail = (mut) => {
  const d = JSON.parse(JSON.stringify(dx));
  if (mut) mut(d.repository.issue);
  return parseIssueDetail(d, W);
};

test("ISSUE_DETAIL_QUERY has required fields", () => {
  for (const s of [
    "$owner:String!", "$name:String!", "$number:Int!", "issue(number:$number)", "state", "assignees(first:20)",
    "labels(first:20)", "milestone{title}", "closedByPullRequestsReferences(first:10)", "comments(first:100)",
    "createdAt", "nodes{number title state url", "timelineItems(first:50,itemTypes:[CONNECTED_EVENT,CROSS_REFERENCED_EVENT])",
    "... on ConnectedEvent{actor{login} createdAt subject{... on PullRequest{number} ... on Issue{number}}}",
    "... on CrossReferencedEvent{actor{login} createdAt source{... on PullRequest{number} ... on Issue{number}}}",
  ]) {
    assert.ok(ISSUE_DETAIL_QUERY.includes(s), s);
  }
});

test("parseIssueDetail basics", () => {
  assert.deepEqual(detail(), {
    id: "I_fixture1",
    repo: W,
    number: 7,
    title: "Fixture issue 7",
    url: `https://github.com/${W}/issues/7`,
    state: "OPEN",
    createdAt: "2026-12-01T00:00:00Z",
    author: "octo-user",
    body: "Something is broken.",
    assignees: ["octo-user", "octo-two"],
    labels: [{ name: "bug", color: "d73a4a" }],
    milestone: "v1.0",
    linkedPrs: [{ repo: G, number: 9, title: "Fix the broken widget", state: "OPEN", url: `https://github.com/${G}/pull/9` }],
    events: [
      { kind: "referenced", actor: "octo-two", number: 5, createdAt: "2026-12-01T12:00:00Z" },
      { kind: "linked", actor: "ghost", number: 9, createdAt: "2026-12-02T12:00:00Z" },
    ],
    comments: [
      { author: "octo-two", body: "Looking into it.", createdAt: "2026-12-02T00:00:00Z", url: `https://github.com/${W}/issues/7#issuecomment-1` },
      { author: "ghost", body: "Thanks", createdAt: "2026-12-03T00:00:00Z", url: `https://github.com/${W}/issues/7#issuecomment-2` },
    ],
  });
});

test("parseIssueDetail fallbacks", () => {
  const d = detail((i) => {
    i.milestone = null;
    i.body = "";
    i.author = null;
    i.state = "CLOSED";
    i.assignees.nodes = [];
    i.closedByPullRequestsReferences.nodes = [];
    i.timelineItems = null;
  });
  assert.equal(d.milestone, null);
  assert.equal(d.body, "No description provided.");
  assert.equal(d.author, "ghost");
  assert.equal(d.state, "CLOSED");
  assert.deepEqual(d.assignees, []);
  assert.deepEqual(d.linkedPrs, []);
  assert.deepEqual(d.events, []);
});

test("issueTimeline: comments and events in time order, comment first on a tie", () => {
  const c1 = { author: "octo-two", body: "a", createdAt: "2026-12-02T00:00:00Z", url: "" };
  const c2 = { author: "octo-user", body: "b", createdAt: "2026-12-03T00:00:00Z", url: "" };
  const e1 = { kind: "linked", actor: "octo-user", number: 9, createdAt: "2026-12-03T00:00:00Z" };
  const e0 = { kind: "referenced", actor: "octo-two", number: 5, createdAt: "2026-12-01T00:00:00Z" };
  assert.deepEqual(issueTimeline({ comments: [c1, c2], events: [e1, e0] }), [
    { type: "event", item: e0, index: 1 },
    { type: "comment", item: c1, index: 0 },
    { type: "comment", item: c2, index: 1 },
    { type: "event", item: e1, index: 0 },
  ]);
  assert.deepEqual(issueTimeline({ comments: [], events: [] }), []);
});

test("issueCloseArgs", () => {
  assert.deepEqual(issueCloseArgs({ repo: W, number: 7 }), ["issue", "close", "7", "-R", W]);
  assert.deepEqual(issueCloseArgs({ repo: W, number: 7, comment: "  \n" }), ["issue", "close", "7", "-R", W]);
  assert.deepEqual(issueCloseArgs({ repo: W, number: 7, comment: " done \n" }), ["issue", "close", "7", "-R", W, "--comment", " done \n"]);
});

test("issueCommentArgs passes a dash-leading body as its own element after --body", () =>
  assert.deepEqual(issueCommentArgs({ repo: W, number: 7, body: "- item" }), [
    "issue", "comment", "7", "-R", W, "--body", "- item",
  ]));

test("mentionReply: an empty box gets @login and a space", () => {
  assert.equal(mentionReply("", "octo"), "@octo ");
  assert.equal(mentionReply("  \n", "octo"), "@octo ");
});

test("mentionReply: existing text keeps it and appends the mention", () => {
  assert.equal(mentionReply("thanks", "octo"), "thanks @octo ");
  assert.equal(mentionReply("thanks \n", "octo"), "thanks @octo ");
});

test("graphqlArgs skips null and undefined vars", () =>
  assert.deepEqual(graphqlArgs("query{x}", { q: "is:pr", after: null, x: undefined }), [
    "api", "graphql", "-f", "query=query{x}", "-f", "q=is:pr",
  ]));

// fetchLists 用の偽の gh。呼び出しを記録し、script が返す結果を返す
function fakeGh(script) {
  const calls = [];
  return {
    calls,
    graphql: async (query, vars) => {
      calls.push({ query, vars });
      return script(vars, calls.length);
    },
  };
}
const fakePage = (count, n, next) => ({ count, rows: Array.from({ length: n }, (_, i) => ({ i })), next });
const fakeOpts = (tabs) => ({
  query: "Q", tabs, toQuery: (qualifier) => `is:x ${qualifier}`, parsePage: (data) => data,
});

test("fetchLists: pages until next is null and concatenates rows", async () => {
  const pages = { first: fakePage(250, 100, "c1"), c1: fakePage(250, 100, "c2"), c2: fakePage(250, 50, null) };
  const gh = fakeGh((vars) => ({ state: "ok", data: pages[vars.after ?? "first"] }));
  const r = await fetchLists(gh, fakeOpts([{ key: "a", qualifier: "author:@me" }]));
  assert.equal(r.state, "ok");
  assert.equal(r.lists.a.rows.length, 250);
  assert.equal(r.lists.a.count, 250);
  assert.equal(r.lists.a.truncated, false);
  assert.equal(gh.calls[0].query, "Q");
  assert.equal(gh.calls[0].vars.q, "is:x author:@me");
  assert.deepEqual(gh.calls.map((c) => c.vars.after ?? null), [null, "c1", "c2"]);
});

test("fetchLists: first call sends no after arg", async () => {
  const gh = fakeGh(() => ({ state: "ok", data: fakePage(1, 1, null) }));
  await fetchLists(gh, fakeOpts([{ key: "a", qualifier: "x" }]));
  assert.equal(gh.calls[0].vars.after ?? null, null);
  assert.deepEqual(graphqlArgs("Q", gh.calls[0].vars), ["api", "graphql", "-f", "query=Q", "-f", "q=is:x x"]);
});

test("fetchLists: stops after 5 pages and marks truncated", async () => {
  const gh = fakeGh((_vars, n) => ({ state: "ok", data: fakePage(900, 100, `c${n}`) }));
  const r = await fetchLists(gh, fakeOpts([{ key: "a", qualifier: "x" }]));
  assert.equal(gh.calls.length, 5);
  assert.equal(r.lists.a.rows.length, 500);
  assert.equal(r.lists.a.truncated, true);
});

test("fetchLists: a failing tab is returned as-is and stops", async () => {
  const fail = { state: "not-logged-in", stdout: "", message: "auth needed" };
  const gh = fakeGh((vars) => (vars.q.endsWith("second") ? fail : { state: "ok", data: fakePage(1, 1, null) }));
  const tabs = [{ key: "a", qualifier: "first" }, { key: "b", qualifier: "second" }, { key: "c", qualifier: "third" }];
  const r = await fetchLists(gh, fakeOpts(tabs));
  assert.equal(r, fail);
  assert.equal(gh.calls.length, 2);
});

test("excludeQualifiers", () => {
  assert.equal(excludeQualifiers(undefined), " -user:bright-room-sandbox");
  assert.equal(excludeQualifiers({ owners: ["a", "b"] }), " -user:a -user:b");
  assert.equal(excludeQualifiers({ owners: [] }), "");
  // herdr の shared() は未設定のキーに null を返す（setShared(key, null) で消したときも同じ）
  assert.equal(excludeQualifiers(null), " -user:bright-room-sandbox");
  assert.equal(excludeQualifiers({}), "");
  assert.equal(excludeQualifiers({ owners: "a" }), "");
  assert.equal(excludeQualifiers({ owners: ["", " a ", 3, "b c"] }), " -user:a");
});

test("searchQuery adds exclusions", () => {
  assert.equal(searchQuery("author:@me"), "is:issue is:open archived:false author:@me -user:bright-room-sandbox");
  assert.equal(searchQuery("author:@me", { owners: [] }), "is:issue is:open archived:false author:@me");
  assert.equal(searchQuery("author:@me", null), "is:issue is:open archived:false author:@me -user:bright-room-sandbox");
});

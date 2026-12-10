import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  splitDetails,
  ghCandidates,
  classifyGhError,
  graphqlArgs,
  fetchLists,
  parseCommand,
  detailTabName,
  detailTabProps,
  findDetailTab,
  detailTabShown,
  relativeTime,
  avatarColor,
  tintBg,
  PR_TABS,
  searchQuery,
  excludeQualifiers,
  LIST_QUERY,
  COUNT_QUERY,
  parseSearchPage,
  mergePages,
  repoOptions,
  filterByRepo,
  tabCounts,
  repoCounts,
  checkBadge,
  rowBadge,
  matchRepos,
  updatedLabel,
  normalizeRepo,
  splitRepo,
  PR_DETAIL_QUERY,
  parsePrDetail,
  failedRunIds,
  formatDuration,
  checkTotals,
  groupCommitsByDate,
  mergeBlockers,
  mergeBlocked,
  hunkDiffLines,
  threadWhere,
  parseThreads,
  tailLines,
  stripAnsi,
  mergeArgs,
  closeArgs,
  commentArgs,
  replyThreadMutation,
  resolveThreadMutation,
  rerunFailedArgs,
  jobLogArgs,
  mentionReply,
  parseRemote,
  parseRemotes,
  parseWorktreeList,
  fetchArgs,
  forkBranchName,
  worktreePlan,
  fetchErrorLine,
  prTimeline,
  opSettled,
  autoExpandJobs,
  logErrorMessage,
  commitArgs,
  parseCommitFiles,
  numberedPatchLines,
  DIFF_ALPHA,
  commitTabProps,
  parsePrFiles,
  reviewPosition,
  rangePosition,
  outdatedDrafts,
  reviewEvents,
  canSubmitReview,
  submitReviewMutation,
  prFilesArgs,
  draftKey,
  parseReviewHead,
  REVIEW_HEAD_QUERY,
  savedDrafts,
  putDraft,
  dropDraft,
  nextSavedDrafts,
  newDraftId,
  dropDrafts,
  fileTree,
  visibleTreeRows,
  diffRows,
  estimateTextHeight,
  contentWidth,
  scrollStepsForTop,
  commentCounts,
} from "../model.js";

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
  assert.equal(parseCommand("back"), null);
  assert.equal(parseCommand("open:nope"), null);
  assert.equal(parseCommand("rm -rf"), null);
});

test("detailTabName / detailTabProps", () => {
  assert.equal(detailTabName("o/r", 12), "o/r#12");
  assert.deepEqual(detailTabProps("o/r", 12), { view: "detail", repo: "o/r", number: 12 });
});

test("findDetailTab: a named tab with a pane of the mod, in any space", () => {
  const spaces = [
    { id: "s1", tabs: [{ id: "t1", name: "o/r#12", named: false }] },
    { id: "s2", tabs: [{ id: "t2", name: "o/r#12", named: true }, { id: "t3", name: "o/r#12", named: true }] },
  ];
  const panes = [
    { pane: "p1", tab: "t1", mod: "gh-prs" },
    { pane: "p2", tab: "t2", terminal: "x" },
    { pane: "p3", tab: "t3", mod: "gh-prs" },
  ];
  assert.deepEqual(findDetailTab(spaces, panes, "o/r#12", "gh-prs"), { spaceId: "s2", tabId: "t3" });
  assert.equal(findDetailTab(spaces, panes, "o/r#12", "gh-issues"), null);
  assert.equal(findDetailTab(spaces, panes, "o/r#13", "gh-prs"), null);
});

test("detailTabShown: the named tab is the active tab of the active space", () => {
  const spaces = (active, tabActive) => [
    { id: "s1", active: !active, tabs: [{ id: "t1", name: "o/r#12", named: true, active: true }] },
    { id: "s2", active, tabs: [{ id: "t2", name: "o/r#12", named: true, active: tabActive }] },
  ];
  assert.equal(detailTabShown(spaces(true, true), "o/r#12"), true);
  assert.equal(detailTabShown(spaces(true, false), "o/r#12"), false);
  assert.equal(detailTabShown([{ id: "s", active: true, tabs: [{ name: "o/r#12", named: false, active: true }] }], "o/r#12"), false);
  assert.equal(detailTabShown([], "o/r#12"), false);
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

const fx = JSON.parse(readFileSync(new URL("./fixtures/search.json", import.meta.url), "utf8"));
const W = "example-org/widgets";
const G = "example-org/gears";
const listsOf = () => ({
  created: mergePages([parseSearchPage(fx.mine)]),
  assigned: mergePages([parseSearchPage(fx.assigned), parseSearchPage(fx.assignedPage2)]),
  review: mergePages([parseSearchPage(fx.review)]),
});

test("PR_TABS", () =>
  assert.deepEqual(PR_TABS, [
    { key: "created", label: "Created", qualifier: "author:@me" },
    { key: "assigned", label: "Assigned", qualifier: "assignee:@me" },
    { key: "review", label: "Review requested", qualifier: "review-requested:@me" },
  ]));

test("searchQuery", () =>
  assert.equal(
    searchQuery("review-requested:@me"),
    "is:pr is:open archived:false review-requested:@me -user:bright-room-sandbox",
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
    checkSummary: { passed: 6, failed: 0, pending: 0, total: 6 },
    commentCount: 3,
  });
  assert.equal(a.rows[1].commentCount, 0);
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

test("parseSearchPage: checkSummary from the rollup counts", () => {
  const a = parseSearchPage(fx.mine);
  assert.deepEqual(a.rows[1].checkSummary, { passed: 3, failed: 2, pending: 0, total: 5 });
  const b = parseSearchPage(fx.assigned);
  assert.deepEqual(b.rows[0].checkSummary, { passed: 1, failed: 0, pending: 3, total: 4 });
  assert.equal(b.rows[1].checkSummary, null);
  assert.equal(parseSearchPage(fx.review).rows[0].checkSummary, null);
});

test("LIST_QUERY asks for the rollup counts", () => {
  assert.ok(
    LIST_QUERY.includes("statusCheckRollup{state contexts{totalCount checkRunCountsByState{state count} statusContextCountsByState{state count}}}"),
  );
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
  const { created } = listsOf();
  assert.equal(filterByRepo(created.rows, null), created.rows);
  assert.deepEqual(filterByRepo(created.rows, W).map((r) => r.number), [1]);
});

test("tabCounts", () => {
  assert.deepEqual(tabCounts(listsOf(), null), { created: 2, assigned: 3, review: 1 });
  assert.deepEqual(tabCounts(listsOf(), W), { created: 1, assigned: 1, review: 1 });
});

test("repoCounts: rows of every tab, per repo", () =>
  assert.deepEqual(repoCounts(listsOf()), { [W]: 3, [G]: 3 }));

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

const dx = JSON.parse(readFileSync(new URL("./fixtures/pr-detail.json", import.meta.url), "utf8"));
const clone = (v) => JSON.parse(JSON.stringify(v));
const detail = (mut) => {
  const d = clone(dx);
  if (mut) mut(d.repository, d.repository.pullRequest);
  return parsePrDetail(d, "example-org/widgets");
};
const setNodes = (nodes) => (r, pr) => (pr.commits.nodes[0].commit.statusCheckRollup.contexts.nodes = nodes);

test("splitRepo", () => assert.deepEqual(splitRepo("example-org/widgets"), { owner: "example-org", name: "widgets" }));

test("PR_DETAIL_QUERY has required fields", () => {
  for (const s of [
    "viewerPermission", "isCrossRepository", "headRepositoryOwner", "reviewThreads", "statusCheckRollup", "$number:Int!",
    "additions", "deletions", "mergeStateStatus", "commits(last:100){totalCount", "diffHunk", "startedAt", "completedAt",
    "assignees(first:20){nodes{login}}", "milestone{title}",
  ])
    assert.ok(PR_DETAIL_QUERY.includes(s), s);
  assert.ok(!PR_DETAIL_QUERY.includes("viewerCanMergeAsAdmin"));
});

test("parsePrDetail size, commit count and merge state", () => {
  const d = detail();
  assert.equal(d.additions, 412);
  assert.equal(d.deletions, 18);
  assert.equal(d.commitCount, 1);
  assert.equal(d.mergeStateStatus, "BLOCKED");
  assert.equal(detail((r, pr) => (pr.commits.totalCount = 57)).commitCount, 57);
});

test("canAdmin follows viewerPermission", () => {
  assert.equal(detail().canAdmin, true);
  assert.equal(detail((r) => (r.viewerPermission = "WRITE")).canAdmin, false);
  assert.equal(detail((r) => (r.viewerPermission = "MAINTAIN")).canAdmin, false);
  assert.equal(detail((r) => (r.viewerPermission = null)).canAdmin, false);
});

test("parsePrDetail basics", () => {
  const d = detail();
  assert.equal(d.id, "PR_example1");
  assert.equal(d.repo, "example-org/widgets");
  assert.equal(d.number, 42);
  assert.equal(d.author, "octo-user");
  assert.equal(d.canAdmin, true);
  assert.equal(d.isCrossRepository, true);
  assert.equal(d.headOwner, "fork-user");
  assert.deepEqual(d.labels, [{ name: "enhancement", color: "a2eeef" }]);
  assert.deepEqual(d.status, { checks: "failing", review: "changes_requested", conflicts: "clean" });
  assert.equal(d.body, "Adds a cache.");
});

test("parsePrDetail assignees and milestone", () => {
  const d = detail();
  assert.deepEqual(d.assignees, ["octo-user"]);
  assert.equal(d.milestone, "v1.2");
  const e = detail((r, pr) => {
    delete pr.assignees;
    pr.milestone = null;
  });
  assert.deepEqual(e.assignees, []);
  assert.equal(e.milestone, null);
});

test("parsePrDetail state", () => {
  assert.equal(detail().state, "OPEN");
  assert.equal(detail((r, pr) => { pr.state = "MERGED"; }).state, "MERGED");
  assert.equal(detail((r, pr) => { pr.state = "CLOSED"; }).state, "CLOSED");
});

test("parsePrDetail headOwner null and not cross-repo", () => {
  const d = detail((r, pr) => {
    pr.isCrossRepository = false;
    pr.headRepositoryOwner = null;
  });
  assert.equal(d.isCrossRepository, false);
  assert.equal(d.headOwner, null);
});

test("mergeMethods order", () => {
  assert.deepEqual(detail().mergeMethods, ["squash", "merge", "rebase"]);
  assert.deepEqual(
    detail((r) => {
      r.squashMergeAllowed = false;
      r.mergeCommitAllowed = false;
    }).mergeMethods,
    ["rebase"],
  );
});

test("status mappings", () => {
  assert.equal(detail((r, pr) => (pr.mergeable = "CONFLICTING")).status.conflicts, "conflicting");
  assert.equal(detail((r, pr) => (pr.mergeable = "UNKNOWN")).status.conflicts, "unknown");
  assert.equal(detail((r, pr) => (pr.reviewDecision = null)).status.review, "none");
  assert.equal(detail((r, pr) => (pr.reviewDecision = "APPROVED")).status.review, "approved");
  assert.equal(detail((r, pr) => (pr.reviewDecision = "REVIEW_REQUIRED")).status.review, "review_required");
  const roll = (state) => (r, pr) => (pr.commits.nodes[0].commit.statusCheckRollup.state = state);
  assert.equal(detail(roll("SUCCESS")).status.checks, "passing");
  assert.equal(detail(roll("ERROR")).status.checks, "failing");
  assert.equal(detail(roll("EXPECTED")).status.checks, "pending");
  assert.equal(detail((r, pr) => (pr.commits.nodes[0].commit.statusCheckRollup = null)).status.checks, "none");
});

test("body and author fallbacks", () => {
  const d = detail((r, pr) => {
    pr.body = "";
    pr.author = null;
  });
  assert.equal(d.body, "No description provided.");
  assert.equal(d.author, "ghost");
});

test("reviewers merge", () => {
  assert.deepEqual(detail().reviewers, [
    { login: "reviewer-a", state: "CHANGES_REQUESTED" },
    { login: "reviewer-c", state: "APPROVED" },
    { login: "ghost", state: "COMMENTED" },
    { login: "reviewer-b", state: "PENDING" },
    { login: "team:core-team", state: "PENDING" },
  ]);
});

test("checks mapping", () => {
  const c = detail().checks;
  assert.deepEqual(c[0], { kind: "run", name: "build", state: "failure", url: "https://github.com/example-org/widgets/actions/runs/900/job/1001", jobId: 1001, runId: 900, duration: "1m 12s" });
  assert.equal(c[1].duration, null);
  assert.equal(c[2].duration, "32s");
  assert.equal(c[3].duration, null);
  assert.equal(c[1].state, "failure");
  assert.equal(c[2].state, "success");
  assert.equal(c[3].state, "pending");
  assert.deepEqual(c[4], { kind: "status", name: "ci/legacy", state: "failure", url: "https://ci.example.com/legacy/1", jobId: null, runId: null, duration: null });
});

test("check conclusion mapping", () => {
  const conc = (conclusion) =>
    detail(setNodes([{ __typename: "CheckRun", name: "x", status: "COMPLETED", conclusion, detailsUrl: "u", databaseId: null, checkSuite: null }])).checks[0];
  assert.equal(conc("NEUTRAL").state, "neutral");
  assert.equal(conc("SKIPPED").state, "skipped");
  for (const k of ["FAILURE", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE", "ACTION_REQUIRED"]) assert.equal(conc(k).state, "failure");
  assert.equal(conc("STALE").state, "neutral");
  assert.equal(conc("SUCCESS").jobId, null);
  assert.equal(conc("SUCCESS").runId, null);
});

test("StatusContext state mapping", () => {
  const st = (state) => detail(setNodes([{ __typename: "StatusContext", context: "c", state, targetUrl: "u" }])).checks[0].state;
  assert.equal(st("SUCCESS"), "success");
  assert.equal(st("FAILURE"), "failure");
  assert.equal(st("PENDING"), "pending");
  assert.equal(st("EXPECTED"), "pending");
});

test("no rollup gives no checks", () => {
  assert.deepEqual(detail((r, pr) => (pr.commits.nodes[0].commit.statusCheckRollup = null)).checks, []);
});

test("commits", () => {
  const d = detail((r, pr) => {
    pr.commits.nodes.push({ commit: { oid: "abcdef1234567", messageHeadline: "Second", committedDate: "2026-01-05T00:00:00Z", author: { name: "No Login", user: null }, statusCheckRollup: null } });
    pr.commits.nodes.push({ commit: { oid: "fedcba9876543", messageHeadline: "Third", committedDate: "2026-01-06T00:00:00Z", author: null, statusCheckRollup: null } });
  });
  assert.deepEqual(d.commits[0], { oid: "0123456789abcdef0123456789abcdef01234567", short: "0123456", headline: "Add cache", author: "octo-user", committedAt: "2026-01-01T00:00:00Z" });
  assert.equal(d.commits[1].author, "No Login");
  assert.equal(d.commits[2].author, "ghost");
  assert.deepEqual(d.checks, []);
});

test("threads and comments", () => {
  const d = detail();
  assert.deepEqual(d.threads[0], {
    id: "RT_1",
    resolved: false,
    path: "src/cache.js",
    line: 10,
    startLine: null,
    side: "RIGHT",
    diffHunk: "@@ -1,3 +1,4 @@\n const a = 1;\n+const cache = {};",
    comments: [
      { author: "reviewer-a", body: "Why not a Map?", createdAt: "2026-01-02T00:00:00Z" },
      { author: "ghost", body: "Reply from deleted user", createdAt: "2026-01-02T01:00:00Z" },
    ],
  });
  assert.equal(d.threads[1].resolved, true);
  assert.equal(d.threads[1].line, null);
  assert.equal(d.threads[1].diffHunk, null);
  assert.deepEqual(d.comments, [
    { author: "reviewer-c", body: "Looks good overall.", createdAt: "2026-01-04T00:00:00Z", url: "https://github.com/example-org/widgets/pull/42#issuecomment-1" },
  ]);
});

test("failedRunIds", () => {
  assert.deepEqual(failedRunIds(detail().checks), [900]);
  assert.deepEqual(
    failedRunIds([
      { kind: "status", state: "failure", runId: null },
      { kind: "run", state: "success", runId: 5 },
      { kind: "run", state: "failure", runId: null },
      { kind: "run", state: "failure", runId: 7 },
      { kind: "run", state: "failure", runId: 3 },
      { kind: "run", state: "failure", runId: 7 },
    ]),
    [7, 3],
  );
});

test("formatDuration", () => {
  assert.equal(formatDuration("2026-01-01T00:00:00Z", "2026-01-01T00:00:32Z"), "32s");
  assert.equal(formatDuration("2026-01-01T00:00:00Z", "2026-01-01T00:00:09Z"), "9s");
  assert.equal(formatDuration("2026-01-01T00:00:00Z", "2026-01-01T00:01:12Z"), "1m 12s");
  assert.equal(formatDuration("2026-01-01T00:00:00Z", "2026-01-01T00:02:00Z"), "2m 0s");
  assert.equal(formatDuration("2026-01-01T00:00:00Z", "2026-01-01T01:05:30Z"), "1h 5m");
  assert.equal(formatDuration("2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z"), "0s");
  assert.equal(formatDuration("2026-01-01T00:00:00Z", null), null);
  assert.equal(formatDuration(null, "2026-01-01T00:00:00Z"), null);
  assert.equal(formatDuration(undefined, undefined), null);
});

test("checkTotals counts skipped and neutral as passed", () => {
  assert.deepEqual(checkTotals(detail().checks), { passed: 1, failed: 3, pending: 1, total: 5 });
  assert.deepEqual(
    checkTotals(["success", "skipped", "neutral", "failure", "pending", "success"].map((state) => ({ state }))),
    { passed: 4, failed: 1, pending: 1, total: 6 },
  );
  assert.deepEqual(checkTotals([]), { passed: 0, failed: 0, pending: 0, total: 0 });
});

test("groupCommitsByDate: oldest first, Mon D headings, input order kept", () => {
  const c = (oid, committedAt) => ({ oid, committedAt });
  const commits = [
    c("a", "2026-12-07T12:00:00Z"),
    c("b", "2026-12-08T10:00:00Z"),
    c("c", "2026-12-08T13:00:00Z"),
    c("d", "2026-01-03T12:00:00Z"),
  ];
  assert.deepEqual(groupCommitsByDate(commits), [
    { date: "Dec 7", commits: [commits[0]] },
    { date: "Dec 8", commits: [commits[1], commits[2]] },
    { date: "Jan 3", commits: [commits[3]] },
  ]);
  assert.deepEqual(groupCommitsByDate([]), []);
});

test("mergeBlockers: the sentence for the force-merge warning", () => {
  assert.equal(
    mergeBlockers({ checks: "failing", review: "review_required", conflicts: "clean" }, 1),
    "The failing check and the missing review will be skipped.",
  );
  assert.equal(
    mergeBlockers({ checks: "failing", review: "approved", conflicts: "clean" }, 2),
    "The failing checks will be skipped.",
  );
  assert.equal(
    mergeBlockers({ checks: "pending", review: "changes_requested", conflicts: "clean" }, 0),
    "The pending checks and the requested changes will be skipped.",
  );
  assert.equal(
    mergeBlockers({ checks: "none", review: "review_required", conflicts: "conflicting" }, 0),
    "The missing review will be skipped.",
  );
  assert.equal(mergeBlockers({ checks: "passing", review: "approved", conflicts: "clean" }, 0), null);
  assert.equal(mergeBlockers({ checks: "passing", review: "none", conflicts: "unknown" }, 0), null);
});

test("mergeBlockers: an out-of-date branch (BEHIND) is part of the sentence", () => {
  assert.equal(
    mergeBlockers({ checks: "passing", review: "approved", conflicts: "clean" }, 0, "BEHIND"),
    "The out-of-date branch will be skipped.",
  );
  assert.equal(
    mergeBlockers({ checks: "failing", review: "review_required", conflicts: "clean" }, 1, "BEHIND"),
    "The failing check and the missing review and the out-of-date branch will be skipped.",
  );
  assert.equal(
    mergeBlockers({ checks: "passing", review: "approved", conflicts: "clean" }, 0, "BLOCKED"),
    null,
  );
});

test("mergeBlocked: requirements unmet for BLOCKED, BEHIND and DIRTY only", () => {
  for (const s of ["BLOCKED", "BEHIND", "DIRTY"]) assert.equal(mergeBlocked(s), true, s);
  for (const s of ["CLEAN", "HAS_HOOKS", "UNSTABLE", "UNKNOWN", "DRAFT", null]) assert.equal(mergeBlocked(s), false, String(s));
});

test("hunkDiffLines: the last lines of a thread's hunk, numbered, without @@ or the no-newline marker", () => {
  const hunk = "@@ -1,5 +1,6 @@\n context\n-old line\n+const a = 1\n+  const b = 2\n end";
  assert.deepEqual(hunkDiffLines(hunk, 4).map((l) => [l.kind, l.oldLine, l.newLine, l.text]), [
    ["del", 2, null, "-old line"], ["add", null, 2, "+const a = 1"], ["add", null, 3, "+  const b = 2"], ["context", 3, 4, " end"],
  ]);
  assert.deepEqual(hunkDiffLines("@@ -1 +1 @@", 4), []);
  assert.deepEqual(hunkDiffLines(null, 4), []);
});

test("hunkDiffLines: drops the no-newline marker and a trailing empty line, keeps blank context lines", () => {
  const hunk = "@@ -1,3 +1,3 @@\n a\n \n-b\n+c\n\\ No newline at end of file\n";
  assert.deepEqual(hunkDiffLines(hunk, 4).map((l) => l.text), [" a", " ", "-b", "+c"]);
});

test("threadWhere: path, line, and a range when there is one", () => {
  assert.equal(threadWhere({ path: "a.js", line: 9, startLine: null }), "a.js:9");
  assert.equal(threadWhere({ path: "a.js", line: 9, startLine: 3 }), "a.js:3–9");
  assert.equal(threadWhere({ path: "a.js", line: null, startLine: null }), "a.js");
});

test("parseThreads", () => {
  const nodes = [{
    id: "T1", isResolved: false, path: "a.js", line: 9, startLine: 3, diffSide: "RIGHT",
    comments: { nodes: [{ author: { login: "kukv" }, body: "b", createdAt: "2026-12-09T00:00:00Z", diffHunk: "@@ -1 +1 @@\n+x" }] },
  }, { id: "T2", isResolved: true, path: "b.js", line: null, startLine: null, diffSide: "LEFT", comments: { nodes: [] } }];
  assert.deepEqual(parseThreads(nodes), [
    { id: "T1", resolved: false, path: "a.js", line: 9, startLine: 3, side: "RIGHT", diffHunk: "@@ -1 +1 @@\n+x",
      comments: [{ author: "kukv", body: "b", createdAt: "2026-12-09T00:00:00Z" }] },
    { id: "T2", resolved: true, path: "b.js", line: null, startLine: null, side: "LEFT", diffHunk: null, comments: [] },
  ]);
  assert.deepEqual(parseThreads(undefined), []);
});

test("stripAnsi", () => {
  assert.equal(stripAnsi("\x1b[31mFAIL\x1b[0m ok"), "FAIL ok");
  assert.equal(stripAnsi("\x1b[1;32mpass\x1b[m\x1b[2K\x1b[?25h done"), "pass done");
  assert.equal(stripAnsi("plain text\nline 2"), "plain text\nline 2");
});

test("tailLines", () => {
  assert.equal(tailLines("a\nb\nc\n", 2), "b\nc");
  assert.equal(tailLines("a\nb", 5), "a\nb");
});

const R = "example-org/widgets";

test("mergeArgs", () => {
  assert.deepEqual(mergeArgs({ repo: R, number: 12, method: "squash", admin: false }), [
    "pr", "merge", "12", "-R", R, "--squash",
  ]);
  assert.deepEqual(mergeArgs({ repo: R, number: 12, method: "rebase", admin: true }), [
    "pr", "merge", "12", "-R", R, "--rebase", "--admin",
  ]);
  assert.deepEqual(mergeArgs({ repo: R, number: 12, method: "merge" }), [
    "pr", "merge", "12", "-R", R, "--merge",
  ]);
  assert.throws(() => mergeArgs({ repo: R, number: 12, method: "force" }), Error);
});

test("closeArgs", () => {
  assert.deepEqual(closeArgs({ repo: R, number: 12, comment: "" }), ["pr", "close", "12", "-R", R]);
  assert.deepEqual(closeArgs({ repo: R, number: 12, comment: "  \n " }), ["pr", "close", "12", "-R", R]);
  assert.deepEqual(closeArgs({ repo: R, number: 12 }), ["pr", "close", "12", "-R", R]);
  assert.deepEqual(closeArgs({ repo: R, number: 12, comment: " bye " }), [
    "pr", "close", "12", "-R", R, "--comment", " bye ",
  ]);
});

test("commentArgs passes a dash-leading body as its own element after --body", () => {
  assert.deepEqual(commentArgs({ repo: R, number: 12, body: "hi" }), [
    "pr", "comment", "12", "-R", R, "--body", "hi",
  ]);
  const a = commentArgs({ repo: R, number: 12, body: "--admin -x" });
  assert.equal(a[a.length - 2], "--body");
  assert.equal(a[a.length - 1], "--admin -x");
});

test("replyThreadMutation", () => {
  const m = replyThreadMutation("T_1", "-- hi \"q\"");
  assert.deepEqual(m.vars, { threadId: "T_1", body: "-- hi \"q\"" });
  assert.ok(m.query.includes("addPullRequestReviewThreadReply"));
  assert.ok(m.query.includes("$threadId"));
  assert.ok(!m.query.includes("hi"));
});

test("resolveThreadMutation", () => {
  const m = resolveThreadMutation("T_1");
  assert.deepEqual(m.vars, { threadId: "T_1" });
  assert.ok(m.query.includes("resolveReviewThread"));
  assert.ok(m.query.includes("$threadId"));
});

test("rerunFailedArgs / jobLogArgs", () => {
  assert.deepEqual(rerunFailedArgs({ repo: R, runId: 987 }), ["run", "rerun", "987", "--failed", "-R", R]);
  assert.deepEqual(jobLogArgs({ repo: R, jobId: 555 }), [
    "api", "repos/example-org/widgets/actions/jobs/555/logs", "--allow-escape-sequences",
  ]);
});

test("mentionReply: an empty box gets @login and a space", () => {
  assert.equal(mentionReply("", "octo"), "@octo ");
  assert.equal(mentionReply("  \n", "octo"), "@octo ");
});

test("mentionReply: existing text keeps it and appends the mention", () => {
  assert.equal(mentionReply("thanks", "octo"), "thanks @octo ");
  assert.equal(mentionReply("thanks \n", "octo"), "thanks @octo ");
});

test("parseRemote", () => {
  assert.equal(parseRemote("https://github.com/example-org/widgets"), "example-org/widgets");
  assert.equal(parseRemote("https://github.com/example-org/widgets.git"), "example-org/widgets");
  assert.equal(parseRemote("https://github.com/example-org/widgets/"), "example-org/widgets");
  assert.equal(parseRemote("git@github.com:example-org/widgets.git"), "example-org/widgets");
  assert.equal(parseRemote("ssh://git@github.com/Example-Org/Widgets.git"), "Example-Org/Widgets");
  assert.equal(parseRemote("ssh://git@github.com/example-org/widgets"), "example-org/widgets");
  assert.equal(parseRemote("https://gitlab.com/example-org/widgets.git"), null);
  assert.equal(parseRemote("git@gitlab.com:example-org/widgets.git"), null);
  assert.equal(parseRemote("not a url"), null);
  assert.equal(parseRemote("https://github.com/only-owner"), null);
});

test("parseRemotes uses fetch lines only and skips unparseable", () => {
  const out = [
    "origin\tgit@github.com:example-org/widgets.git (fetch)",
    "origin\tgit@github.com:example-org/widgets.git (push)",
    "gl\thttps://gitlab.com/example-org/widgets.git (fetch)",
    "octo\thttps://github.com/octo-user/widgets (fetch)",
    "",
  ].join("\n");
  assert.deepEqual(parseRemotes(out), [
    { name: "origin", repo: "example-org/widgets" },
    { name: "octo", repo: "octo-user/widgets" },
  ]);
});

test("parseWorktreeList", () => {
  const out = [
    "worktree /work/widgets",
    "HEAD aaaa",
    "branch refs/heads/main",
    "",
    "worktree /work/widgets-feature",
    "HEAD bbbb",
    "branch refs/heads/feature/x",
    "",
    "worktree /work/widgets-detached",
    "HEAD cccc",
    "detached",
    "",
    "worktree /work/widgets-bare",
    "bare",
    "",
  ].join("\n");
  assert.deepEqual(parseWorktreeList(out), [
    { path: "/work/widgets", branch: "main" },
    { path: "/work/widgets-feature", branch: "feature/x" },
    { path: "/work/widgets-detached", branch: null },
    { path: "/work/widgets-bare", branch: null },
  ]);
});

test("fetchArgs / forkBranchName", () => {
  assert.deepEqual(fetchArgs("origin", 12, "feature-x"), ["fetch", "origin", "pull/12/head:feature-x"]);
  assert.ok(!fetchArgs("origin", 12, "feature-x")[2].startsWith("+"));
  assert.equal(forkBranchName(12), "pr-12");
});

const repoClone = {
  spaceId: "sp-main",
  folder: "/work/widgets",
  remotes: [{ name: "upstream", repo: "example-org/widgets" }],
  worktrees: [{ path: "/work/widgets", branch: "main" }],
};
const planBase = {
  prRepo: "example-org/widgets",
  number: 12,
  branch: "feature-x",
  isCrossRepository: false,
  headOwner: "example-org",
  clones: [repoClone],
  spaces: [{ id: "sp-main", folder: "/work/widgets", cwds: ["/work/widgets"] }],
};

test("worktreePlan: goto when a space is under the worktree path", () => {
  const input = {
    ...planBase,
    clones: [{ ...repoClone, worktrees: [...repoClone.worktrees, { path: "/work/widgets-fx", branch: "feature-x" }] }],
    spaces: [...planBase.spaces, { id: "sp-fx", folder: "/elsewhere", cwds: ["/work/widgets-fx/src"] }],
  };
  assert.deepEqual(worktreePlan(input), { kind: "goto", spaceId: "sp-fx" });
});

test("worktreePlan: open a new space on the worktree when it exists but no space shows it", () => {
  const input = {
    ...planBase,
    clones: [{ ...repoClone, worktrees: [...repoClone.worktrees, { path: "/work/widgets-fx", branch: "feature-x" }] }],
  };
  assert.deepEqual(worktreePlan(input), { kind: "open", folder: "/work/widgets-fx" });
});

test("worktreePlan: dialog with fetch when no worktree", () => {
  assert.deepEqual(worktreePlan(planBase), {
    kind: "dialog", space: "sp-main", folder: "/work/widgets", branch: "feature-x",
    fetch: ["-C", "/work/widgets", "fetch", "upstream", "pull/12/head:feature-x"],
  });
});

test("worktreePlan: missing when no clone has the repo", () => {
  assert.deepEqual(worktreePlan({ ...planBase, prRepo: "example-org/other" }), { kind: "missing" });
});

test("worktreePlan: repo match ignores case", () => {
  const input = { ...planBase, prRepo: "Example-Org/Widgets" };
  assert.deepEqual(worktreePlan(input), {
    kind: "dialog", space: "sp-main", folder: "/work/widgets", branch: "feature-x",
    fetch: ["-C", "/work/widgets", "fetch", "upstream", "pull/12/head:feature-x"],
  });
});

test("worktreePlan: fork PR on main does not goto main checkout", () => {
  const input = { ...planBase, branch: "main", isCrossRepository: true, headOwner: "octo-user" };
  assert.deepEqual(worktreePlan(input), {
    kind: "dialog", space: "sp-main", folder: "/work/widgets", branch: "pr-12",
    fetch: ["-C", "/work/widgets", "fetch", "upstream", "pull/12/head:pr-12"],
  });
});

test("fetchErrorLine: picks the rejection line over the From line", () => {
  const stderr = "From github.com:example-org/widgets\n ! [rejected]        refs/pull/12/head -> feature-x  (non-fast-forward)\n";
  assert.equal(fetchErrorLine(stderr), "! [rejected]        refs/pull/12/head -> feature-x  (non-fast-forward)");
});

test("fetchErrorLine: picks a fatal line", () => {
  assert.equal(fetchErrorLine("fatal: couldn't find remote ref pull/9/head\n"),
    "fatal: couldn't find remote ref pull/9/head");
});

test("fetchErrorLine: falls back to the last non-empty line, then a fixed message", () => {
  assert.equal(fetchErrorLine("first\nsecond\n\n"), "second");
  assert.equal(fetchErrorLine(""), "git fetch failed");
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

test("checkBadge: none without checks", () => {
  assert.equal(checkBadge(null), null);
  assert.equal(checkBadge({ passed: 0, failed: 0, pending: 0, total: 0 }), null);
});

test("checkBadge: failure wins, then pending, else success", () => {
  assert.deepEqual(checkBadge({ passed: 4, failed: 1, pending: 0, total: 5 }),
    { glyph: "✕", text: "✕ 4/5", tone: "failure" });
  assert.deepEqual(checkBadge({ passed: 1, failed: 1, pending: 1, total: 3 }),
    { glyph: "✕", text: "✕ 1/3", tone: "failure" });
  assert.deepEqual(checkBadge({ passed: 1, failed: 0, pending: 2, total: 3 }),
    { glyph: "●", text: "● 1/3", tone: "pending" });
  assert.deepEqual(checkBadge({ passed: 6, failed: 0, pending: 0, total: 6 }),
    { glyph: "✓", text: "✓ 6/6", tone: "success" });
});

test("rowBadge: Created shows Draft first, then the review decision", () => {
  const r = (isDraft, reviewDecision) => ({ isDraft, reviewDecision, author: "octo-user" });
  assert.deepEqual(rowBadge(r(true, "APPROVED"), "created"), { text: "Draft", tone: "mute" });
  assert.deepEqual(rowBadge(r(false, "REVIEW_REQUIRED"), "created"), { text: "Review required", tone: "warn" });
  assert.deepEqual(rowBadge(r(false, "CHANGES_REQUESTED"), "created"), { text: "Changes requested", tone: "warn" });
  assert.deepEqual(rowBadge(r(false, "APPROVED"), "created"), { text: "Approved", tone: "ok" });
  assert.equal(rowBadge(r(false, null), "created"), null);
});

test("rowBadge: other tabs show Draft first, then the author", () => {
  const r = (isDraft) => ({ isDraft, reviewDecision: "APPROVED", author: "octo-user" });
  assert.deepEqual(rowBadge(r(false), "assigned"), { text: "by octo-user", tone: "mute" });
  assert.deepEqual(rowBadge(r(false), "review"), { text: "by octo-user", tone: "mute" });
  assert.deepEqual(rowBadge(r(true), "review"), { text: "Draft", tone: "mute" });
});

test("LIST_QUERY asks for the comment count", () => {
  assert.ok(LIST_QUERY.includes("totalCommentsCount"));
});

test("prTimeline: threads and comments in one list, oldest first", () => {
  const pr = {
    comments: [
      { author: "a", body: "c1", createdAt: "2026-12-01T03:00:00Z" },
      { author: "b", body: "c2", createdAt: "2026-12-01T01:00:00Z" },
    ],
    threads: [
      { id: "T1", resolved: false, comments: [{ author: "c", body: "t1", createdAt: "2026-12-01T02:00:00Z" }] },
      { id: "T2", resolved: true, comments: [{ author: "d", body: "t2", createdAt: "2026-12-01T04:00:00Z" }] },
    ],
  };
  assert.deepEqual(prTimeline(pr).map((x) => [x.type, x.type === "thread" ? x.item.id : x.item.body, x.index]), [
    ["comment", "c2", 1],
    ["thread", "T1", 0],
    ["comment", "c1", 0],
    ["thread", "T2", 1],
  ]);
});

test("prTimeline: a thread without comments goes last; empty pr gives []", () => {
  const pr = {
    comments: [{ author: "a", body: "c", createdAt: "2026-12-01T00:00:00Z" }],
    threads: [{ id: "T", resolved: false, comments: [] }],
  };
  assert.deepEqual(prTimeline(pr).map((x) => x.type), ["comment", "thread"]);
  assert.deepEqual(prTimeline({ comments: [], threads: [] }), []);
});

test("autoExpandJobs: failed Actions jobs with a job and run id", () => {
  const checks = [
    { kind: "run", state: "failure", jobId: 1, runId: 10 },
    { kind: "run", state: "success", jobId: 2, runId: 10 },
    { kind: "run", state: "failure", jobId: null, runId: 10 },
    { kind: "status", state: "failure", jobId: null, runId: null },
    { kind: "run", state: "failure", jobId: 3, runId: 11 },
  ];
  assert.deepEqual(autoExpandJobs(checks), [1, 3]);
  assert.deepEqual(autoExpandJobs([]), []);
});

test("logErrorMessage: HTTP 410 means GitHub removed the log", () => {
  assert.equal(logErrorMessage("gh: Server Error (HTTP 410)"), "This log is no longer available on GitHub.");
  assert.equal(logErrorMessage("gh: Not Found (HTTP 404)"), "gh: Not Found (HTTP 404)");
  assert.equal(logErrorMessage(""), "Could not load the log.");
});

test("commitArgs", () =>
  assert.deepEqual(commitArgs({ repo: W, sha: "abc123" }), ["api", `repos/${W}/commits/abc123`]));

test("parseCommitFiles: files with status, counts and patch", () => {
  const json = JSON.stringify({
    sha: "abc1234567",
    html_url: `https://github.com/${W}/commit/abc1234567`,
    commit: { message: "Fix it\n\nbody", author: { name: "Octo", date: "2026-12-01T00:00:00Z" } },
    author: { login: "octo-user" },
    stats: { additions: 3, deletions: 1 },
    files: [
      { filename: "a.js", status: "modified", additions: 2, deletions: 1, patch: "@@ -1 +1,2 @@\n-x\n+y\n+z" },
      { filename: "img.png", status: "added", additions: 0, deletions: 0 },
      { filename: "new.js", previous_filename: "old.js", status: "renamed", additions: 1, deletions: 0, patch: "@@ -0,0 +1 @@\n+q" },
    ],
  });
  assert.deepEqual(parseCommitFiles(json), {
    sha: "abc1234567",
    short: "abc1234",
    url: `https://github.com/${W}/commit/abc1234567`,
    headline: "Fix it",
    author: "octo-user",
    date: "2026-12-01T00:00:00Z",
    additions: 3,
    deletions: 1,
    files: [
      { path: "a.js", previous: null, status: "modified", additions: 2, deletions: 1, patch: "@@ -1 +1,2 @@\n-x\n+y\n+z" },
      { path: "img.png", previous: null, status: "added", additions: 0, deletions: 0, patch: null },
      { path: "new.js", previous: "old.js", status: "renamed", additions: 1, deletions: 0, patch: "@@ -0,0 +1 @@\n+q" },
    ],
  });
});

test("parseCommitFiles: author falls back to the git name", () => {
  const json = JSON.stringify({ sha: "abc1234567", html_url: "u", commit: { message: "m", author: { name: "Git Name", date: "d" } }, author: null, files: [] });
  const c = parseCommitFiles(json);
  assert.equal(c.author, "Git Name");
  assert.equal(c.additions, 0);
  assert.deepEqual(c.files, []);
});

test("numberedPatchLines", () => {
  const p = "@@ -10,3 +10,4 @@ fn\n a\n-b\n+c\n+d\n e\n@@ -40,1 +41,1 @@\n-x\n+y\n\\ No newline at end of file";
  assert.deepEqual(numberedPatchLines(p).map((l) => [l.kind, l.oldLine, l.newLine]), [
    ["hunk", null, null], ["context", 10, 10], ["del", 11, null], ["add", null, 11], ["add", null, 12],
    ["context", 12, 13], ["hunk", null, null], ["del", 40, null], ["add", null, 41], ["note", null, null],
  ]);
  assert.deepEqual(numberedPatchLines(null), []);
  assert.deepEqual(numberedPatchLines(""), []);
  assert.deepEqual(numberedPatchLines("@@ -0,0 +1 @@\n+a").map((l) => l.newLine), [null, 1]);
});

test("numberedPatchLines: keeps the text of each line", () =>
  assert.deepEqual(numberedPatchLines("@@ -1 +1 @@\n-a\n+b").map((l) => l.text), ["@@ -1 +1 @@", "-a", "+b"]));

test("DIFF_ALPHA", () => assert.equal(DIFF_ALPHA, 0.35));

test("commitTabProps: the props of the herdr tab that shows a commit", () =>
  assert.deepEqual(commitTabProps(W, "abc1234567"), { view: "commit", repo: W, sha: "abc1234567" }));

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
  assert.equal(searchQuery("author:@me"), "is:pr is:open archived:false author:@me -user:bright-room-sandbox");
  assert.equal(searchQuery("author:@me", { owners: [] }), "is:pr is:open archived:false author:@me");
  assert.equal(searchQuery("author:@me", null), "is:pr is:open archived:false author:@me -user:bright-room-sandbox");
});
test("rowBadge uses review state on created", () => {
  assert.deepEqual(rowBadge({ isDraft: false, reviewDecision: "APPROVED", author: "x" }, "created"), { text: "Approved", tone: "ok" });
  assert.deepEqual(rowBadge({ isDraft: false, reviewDecision: "APPROVED", author: "x" }, "review"), { text: "by x", tone: "mute" });
});

test("opSettled", () => {
  assert.equal(opSettled("merge", "MERGED"), true);
  assert.equal(opSettled("merge", "OPEN"), false);
  assert.equal(opSettled("merge", "CLOSED"), false);
  assert.equal(opSettled("close", "CLOSED"), true);
  assert.equal(opSettled("close", "MERGED"), true);
  assert.equal(opSettled("close", "OPEN"), false);
});

const F = (path) => ({ path, additions: 1, deletions: 0 });
test("fileTree", () => {
  const t = fileTree([F("README.md"), F("mods/gh-prs/model.js"), F("mods/gh-prs/diff.js"), F("mods/gh-issues/x.js"), F("docs/a/b/c.md")]);
  assert.deepEqual(t.map((n) => [n.kind, n.name]), [["dir", "docs/a/b/"], ["dir", "mods/"], ["file", "README.md"]]);
  const mods = t[1];
  assert.deepEqual(mods.children.map((n) => n.name), ["gh-issues/", "gh-prs/"]);
  assert.deepEqual(mods.children[1].children.map((n) => [n.name, n.index]), [["diff.js", 2], ["model.js", 1]]);
  assert.equal(t[0].key, "docs/a/b/");
});
test("fileTree keeps a file and a dir with the same name apart", () => {
  const t = fileTree([F("a"), F("a/b")]);
  assert.deepEqual(t.map((n) => [n.kind, n.key]), [["dir", "a/"], ["file", "a"]]);
});
test("visibleTreeRows", () => {
  const t = fileTree([F("x/a.js"), F("x/y/b.js"), F("c.js")]);
  assert.deepEqual(visibleTreeRows(t, new Set()).map((r) => [r.node.name, r.depth]),
    [["x/", 0], ["y/", 1], ["b.js", 2], ["a.js", 1], ["c.js", 0]]);
  assert.deepEqual(visibleTreeRows(t, new Set(["x/"])).map((r) => r.node.name), ["x/", "c.js"]);
});

test("parsePrFiles flattens pages", () => {
  const files = parsePrFiles(readFileSync(new URL("./fixtures/pr-files.json", import.meta.url), "utf8"));
  assert.equal(files.length, 3);
  assert.equal(files[0].previous, "old/name.js");
  assert.equal(files[1].patch, null);
});
test("reviewPosition", () => {
  const ls = numberedPatchLines("@@ -1,2 +1,2 @@\n a\n-b\n+c");
  assert.deepEqual(ls.map(reviewPosition), [null, { line: 1, side: "RIGHT" }, { line: 2, side: "LEFT" }, { line: 2, side: "RIGHT" }]);
  assert.equal(reviewPosition({ kind: "note", text: "\\ x", oldLine: null, newLine: null }), null);
});
test("outdatedDrafts", () => {
  const files = [{ path: "a.js", patch: "@@ -1 +1 @@\n-x\n+y" }, { path: "bin", patch: null }];
  const drafts = [
    { id: "1", path: "a.js", line: 1, side: "RIGHT", body: "ok" },
    { id: "2", path: "a.js", line: 9, side: "RIGHT", body: "gone line" },
    { id: "3", path: "gone.js", line: 1, side: "RIGHT", body: "gone file" },
    { id: "4", path: "bin", line: 1, side: "RIGHT", body: "no patch" },
  ];
  assert.deepEqual([...outdatedDrafts(drafts, files)].sort(), ["2", "3", "4"]);
});
test("outdatedDrafts looks at every line of a large file", () => {
  const patch = "@@ -1,0 +1,400 @@\n" + Array.from({ length: 400 }, (_, i) => `+l${i}`).join("\n");
  const files = [{ path: "big.js", patch }];
  const drafts = [
    { id: "in", path: "big.js", line: 200, side: "RIGHT", body: "x" },
    { id: "far", path: "big.js", line: 350, side: "RIGHT", body: "x" },
    { id: "out", path: "big.js", line: 401, side: "RIGHT", body: "x" },
  ];
  assert.deepEqual([...outdatedDrafts(drafts, files)], ["out"]);
});
test("reviewEvents", () => {
  assert.deepEqual(reviewEvents(true), ["COMMENT"]);
  assert.deepEqual(reviewEvents(false), ["COMMENT", "APPROVE", "REQUEST_CHANGES"]);
});
test("canSubmitReview", () => {
  assert.equal(canSubmitReview({ event: "APPROVE", body: "", drafts: [] }), true);
  assert.equal(canSubmitReview({ event: "COMMENT", body: "  ", drafts: [] }), false);
  assert.equal(canSubmitReview({ event: "REQUEST_CHANGES", body: "fix", drafts: [] }), true);
  assert.equal(canSubmitReview({ event: "COMMENT", body: "", drafts: [{}] }), true);
});
test("submitReviewMutation escapes text", () => {
  const { query, vars } = submitReviewMutation({
    pullRequestId: "PR_1", commitOID: "abc", event: "COMMENT", body: "sum",
    drafts: [{ id: "1", path: 'a "q".js', line: 3, side: "LEFT", body: 'line1\nline2 "x" \\ 😀' }],
  });
  assert.deepEqual(vars, { pullRequestId: "PR_1", commitOID: "abc", event: "COMMENT", body: "sum" });
  assert.match(query, /path:"a \\"q\\".js"/);
  assert.match(query, /line:3,side:LEFT/);
  assert.ok(query.includes(JSON.stringify('line1\nline2 "x" \\ 😀')));
  assert.match(query, /addPullRequestReview\(input:\{pullRequestId:\$pullRequestId,commitOID:\$commitOID,event:\$event,body:\$body,threads:\[/);
  assert.match(query, /^mutation\(\$pullRequestId:ID!,\$commitOID:GitObjectID,\$event:PullRequestReviewEvent!,\$body:String\)\{/);
});
test("prFilesArgs and draftKey", () => {
  assert.deepEqual(prFilesArgs({ repo: "o/r", number: 3 }), ["api", "--paginate", "--slurp", "repos/o/r/pulls/3/files?per_page=100"]);
  assert.equal(draftKey("o/r", 3), "gh-prs.review.o/r#3");
});
test("parseReviewHead", () => {
  const pullRequest = { id: "PR_1", number: 3, title: "t", url: "u", state: "OPEN", headRefOid: "abc", viewerDidAuthor: false, additions: 4, deletions: 5 };
  assert.deepEqual(parseReviewHead({ repository: { pullRequest } }), { ...pullRequest, threads: [] });
  assert.match(REVIEW_HEAD_QUERY, /headRefOid viewerDidAuthor/);
  assert.match(REVIEW_HEAD_QUERY, /reviewThreads\(first:100\)\{nodes\{id isResolved path line startLine diffSide comments/);
});

test("savedDrafts keeps only well-formed comments", () => {
  assert.deepEqual(savedDrafts(null), { headRefOid: null, comments: [] });
  assert.deepEqual(savedDrafts("x"), { headRefOid: null, comments: [] });
  assert.deepEqual(savedDrafts({ headRefOid: "abc", comments: "x" }), { headRefOid: "abc", comments: [] });
  const ok = { id: "1", path: "a.js", line: 3, side: "RIGHT", body: "b" };
  const saved = {
    headRefOid: "abc",
    comments: [
      ok,
      { ...ok, id: "2", line: 1.5 },
      { ...ok, id: "3", line: "3" },
      { ...ok, id: "4", side: "right" },
      { ...ok, id: "5", path: undefined },
      { ...ok, id: "6", body: 1 },
      { ...ok, id: 7 },
      null,
      { ...ok, id: "8", side: "LEFT" },
    ],
  };
  assert.deepEqual(savedDrafts(saved), { headRefOid: "abc", comments: [ok, { ...ok, id: "8", side: "LEFT" }] });
  assert.equal(savedDrafts({ comments: [] }).headRefOid, null);
});
test("savedDrafts keeps the first comment of each id", () => {
  const a = { id: "1", path: "a.js", line: 3, side: "RIGHT", body: "first" };
  const b = { id: "2", path: "a.js", line: 4, side: "RIGHT", body: "other" };
  const saved = { headRefOid: "abc", comments: [a, b, { ...a, body: "second" }] };
  assert.deepEqual(savedDrafts(saved).comments, [a, b]);
});
test("putDraft replaces the same id or appends", () => {
  const a = { id: "a", body: "1" };
  const b = { id: "b", body: "2" };
  assert.deepEqual(putDraft([a, b], { id: "a", body: "x" }), [{ id: "a", body: "x" }, b]);
  assert.deepEqual(putDraft([a], b), [a, b]);
  assert.deepEqual(dropDraft([a, b], "a"), [b]);
  assert.deepEqual(dropDraft([a], "z"), [a]);
});
test("nextSavedDrafts keeps the saved head while older comments remain", () => {
  const c = [{ id: "a" }];
  assert.equal(nextSavedDrafts({ headRefOid: "old", comments: [] }, [], "new"), null);
  assert.deepEqual(nextSavedDrafts({ headRefOid: null, comments: [] }, c, "new"), { headRefOid: "new", comments: c });
  assert.deepEqual(nextSavedDrafts({ headRefOid: "old", comments: [{ id: "z" }] }, c, "new"), { headRefOid: "old", comments: c });
  assert.deepEqual(nextSavedDrafts({ headRefOid: "old", comments: [] }, c, "new"), { headRefOid: "new", comments: c });
});
test("newDraftId uses the time and a random part", () => {
  assert.equal(newDraftId(1000, 0.5), "rs-i");
  assert.notEqual(newDraftId(1000, 0.25), newDraftId(1000, 0.5));
});
test("dropDrafts removes only the given ids", () => {
  const cs = [{ id: "sent" }, { id: "old" }, { id: "new" }];
  assert.deepEqual(dropDrafts(cs, new Set(["sent", "old"])), [{ id: "new" }]);
  assert.deepEqual(dropDrafts(cs, new Set()), cs);
});

// --- 複数行の範囲コメント ---
const RANGE_PATCH = "@@ -1,3 +1,4 @@\n a\n-b\n+c\n+d\n e\n@@ -20,1 +21,1 @@\n-x\n+y";

test("rangePosition: same line is a single-line position", () => {
  const ls = numberedPatchLines(RANGE_PATCH);
  assert.deepEqual(rangePosition(ls, 3, 3), { line: 2, side: "RIGHT" });
});

test("rangePosition: start and end follow line order, whichever was clicked first", () => {
  const ls = numberedPatchLines(RANGE_PATCH);
  const want = { line: 3, side: "RIGHT", startLine: 1, startSide: "RIGHT" };
  assert.deepEqual(rangePosition(ls, 1, 4), want);
  assert.deepEqual(rangePosition(ls, 4, 1), want);
});

test("rangePosition: a range may start on a deleted line", () => {
  const ls = numberedPatchLines(RANGE_PATCH);
  assert.deepEqual(rangePosition(ls, 2, 3), { line: 2, side: "RIGHT", startLine: 2, startSide: "LEFT" });
});

test("rangePosition: null across hunks or on a hunk header", () => {
  const ls = numberedPatchLines(RANGE_PATCH);
  assert.equal(rangePosition(ls, 1, 7), null);
  assert.equal(rangePosition(ls, 0, 2), null);
});

test("savedDrafts keeps ranges only when start is well-formed", () => {
  const base = { path: "a", line: 3, side: "RIGHT", body: "x" };
  const { comments } = savedDrafts({ comments: [
    { ...base, id: "1", startLine: 1, startSide: "RIGHT" },
    { ...base, id: "2" },
    { ...base, id: "3", startLine: "1", startSide: "RIGHT" },
    { ...base, id: "4", startLine: 1 },
    { ...base, id: "5", startLine: 1, startSide: "UP" },
  ] });
  assert.deepEqual(comments.map((c) => c.id), ["1", "2"]);
});

test("outdatedDrafts checks the start line of a range too", () => {
  const files = [{ path: "a.js", patch: "@@ -1,2 +1,2 @@\n a\n+b" }];
  const drafts = [
    { id: "ok", path: "a.js", line: 2, side: "RIGHT", startLine: 1, startSide: "RIGHT", body: "" },
    { id: "gone", path: "a.js", line: 2, side: "RIGHT", startLine: 9, startSide: "RIGHT", body: "" },
  ];
  assert.deepEqual([...outdatedDrafts(drafts, files)], ["gone"]);
});

test("submitReviewMutation sends startLine and startSide for ranges", () => {
  const { query } = submitReviewMutation({
    pullRequestId: "P", commitOID: "c", event: "COMMENT", body: "",
    drafts: [
      { id: "1", path: "a", line: 3, side: "RIGHT", startLine: 1, startSide: "LEFT", body: "r" },
      { id: "2", path: "a", line: 5, side: "RIGHT", body: "s" },
    ],
  });
  assert.match(query, /\{path:"a",line:3,side:RIGHT,startLine:1,startSide:LEFT,body:"r"\}/);
  assert.match(query, /\{path:"a",line:5,side:RIGHT,body:"s"\}/);
});

// --- diff の仮想リスト ---
test("estimateTextHeight: 19px per line, 8px per half-width and 13px per full-width character, one spare line when it wraps", () => {
  assert.equal(estimateTextHeight("abc", 700), 19);
  assert.equal(estimateTextHeight("", 700), 19);
  // 87 文字 × 8px = 696px は 700px の幅に収まる（1 行）
  assert.equal(estimateTextHeight("a".repeat(87), 700), 19);
  // 88 文字 × 8px = 704px は 2 行に折り返すので、予備の 1 行を足して 3 行
  assert.equal(estimateTextHeight("a".repeat(88), 700), 57);
  // 全角 30 文字 × 13px = 390px は 200px の幅で 2 行、予備を足して 3 行
  assert.equal(estimateTextHeight("あ".repeat(30), 200), 57);
  // 段落ごとに数える（空の段落も 1 行）
  assert.equal(estimateTextHeight("a\n\nb", 700), 57);
});

test("contentWidth: the longest line plus the number and sign columns, at least the view width", () => {
  const patches = [numberedPatchLines("@@ -1 +1 @@\n-ab\n+abcdef"), numberedPatchLines("@@ -1 +1 @@\n+あい")];
  // 一番長いのは "@@ -1 +1 @@"（11 文字）。1 文字 0.64 × 11.5px、その 5% 増しを切り上げて 86px。
  // 番号と記号の欄 124px と余白 24px を足す
  assert.equal(contentWidth(patches, 0), 86 + 124 + 24);
  assert.equal(contentWidth(patches, 1000), 1000);
  // 全角は 2 文字、タブは 4 文字に数える（18 文字 → 140px）
  assert.equal(contentWidth([numberedPatchLines("@@ -1 +1 @@\n+あいうえおか\tx")], 0), 140 + 124 + 24);
  assert.equal(contentWidth([[]], 300), 300);
});

const ROW_FILES = [
  { path: "a.js", patch: "@@ -1,2 +1,2 @@\n a\n-b\n+c" },
  { path: "bin", patch: null },
  { path: "c.js", patch: "@@ -1 +1 @@\n-x\n+y" },
];
const rowsOf = (over = {}) => {
  const files = over.files ?? ROW_FILES;
  return diffRows({
    files, patches: files.map((f) => numberedPatchLines(f.patch)),
    collapsed: new Set(), drafts: [], outdated: new Set(), threads: [], width: 600, ...over,
  });
};

test("diffRows: a header per file, a gap between files, the notice for a file without a patch, a row per diff line", () => {
  const rows = rowsOf();
  assert.deepEqual(rows.map((r) => [r.key, r.kind, r.height]), [
    ["f:0", "file", 40], ["l:0:0", "hunk", 18], ["l:0:1", "line", 18], ["l:0:2", "line", 18], ["l:0:3", "line", 18],
    ["g:1", "gap", 10], ["f:1", "file", 40], ["n:1", "notice", 30],
    ["g:2", "gap", 10], ["f:2", "file", 40], ["l:2:0", "hunk", 18], ["l:2:1", "line", 18], ["l:2:2", "line", 18],
  ]);
  const line = rows.find((r) => r.key === "l:0:2");
  assert.equal(line.file, 0);
  assert.equal(line.index, 2);
  assert.equal(line.line.text, "-b");
  assert.equal(rows[0].open, true);
  assert.equal(rows.find((r) => r.key === "n:1").noPatch, true);
});

test("diffRows: a collapsed file keeps only its header", () => {
  const rows = rowsOf({ collapsed: new Set([0, 1]) });
  assert.deepEqual(rows.map((r) => r.key), ["f:0", "g:1", "f:1", "g:2", "f:2", "l:2:0", "l:2:1", "l:2:2"]);
  assert.equal(rows[0].open, false);
});

test("diffRows: posted threads, then drafts, under the line they are on", () => {
  const threads = [
    { id: "T1", path: "a.js", line: 2, side: "RIGHT", resolved: false, comments: [{ author: "u", body: "hi", createdAt: "" }] },
    { id: "T2", path: "a.js", line: 2, side: "LEFT", resolved: false, comments: [{ author: "u", body: "old", createdAt: "" }] },
  ];
  const drafts = [{ id: "d1", path: "a.js", line: 2, side: "RIGHT", body: "mine" }];
  const rows = rowsOf({ threads, drafts });
  assert.deepEqual(rows.slice(0, 7).map((r) => r.key), ["f:0", "l:0:0", "l:0:1", "l:0:2", "t:T2", "l:0:3", "t:T1"]);
  assert.equal(rows[7].key, "d:d1");
  assert.equal(rows[7].kind, "draft");
  assert.equal(rows[7].draft, drafts[0]);
  assert.equal(rows[7].outdated, false);
  assert.equal(rows[6].thread, threads[0]);
});

test("diffRows: outdated drafts and threads without a line go first in their file", () => {
  const threads = [{ id: "T", path: "c.js", line: null, side: "RIGHT", resolved: false, comments: [] }];
  const drafts = [{ id: "old", path: "c.js", line: 9, side: "RIGHT", body: "x" }];
  const rows = rowsOf({ threads, drafts, outdated: new Set(["old"]) });
  const at = rows.findIndex((r) => r.key === "f:2");
  assert.deepEqual(rows.slice(at, at + 4).map((r) => r.key), ["f:2", "t:T", "d:old", "l:2:0"]);
  assert.equal(rows[at + 2].outdated, true);
  // 閉じたファイルには出さない
  assert.equal(rowsOf({ threads, drafts, outdated: new Set(["old"]), collapsed: new Set([2]) }).some((r) => r.key === "d:old"), false);
});

test("diffRows: comment rows are tall enough for their text", () => {
  const long = "a".repeat(200);
  const threads = [{ id: "T", path: "a.js", line: 1, side: "RIGHT", resolved: false, comments: [
    { author: "u", body: long, createdAt: "" }, { author: "v", body: "ok", createdAt: "" },
  ] }];
  const drafts = [{ id: "d", path: "a.js", line: 1, side: "RIGHT", body: long }];
  const rows = rowsOf({ threads, drafts, width: 624 });
  // 本文の幅は 624 - 24 = 600px。200 文字 × 8px = 1600px は 3 行、予備を足して 4 行
  const body = estimateTextHeight(long, 600);
  assert.equal(body, 76);
  // スレッド: 上下の余白 16 + 枠 2 + 各コメント（見出し 18 + 間 2 + 本文）+ コメントの間 8
  assert.equal(rows.find((r) => r.key === "t:T").height, 16 + 2 + (18 + 2 + body) + 8 + (18 + 2 + 19));
  // 行のないスレッドは印の行 18 + 間 8 を足す
  const gone = [{ id: "G", path: "a.js", line: null, side: "RIGHT", resolved: false, comments: [{ author: "v", body: "ok", createdAt: "" }] }];
  assert.equal(rowsOf({ threads: gone, width: 624 }).find((r) => r.key === "t:G").height, 16 + 2 + 18 + 8 + (18 + 2 + 19));
  // 書き溜め: 上下の余白 16 + 枠 2 + 見出し 18 + 間 4 + 本文
  assert.equal(rows.find((r) => r.key === "d:d").height, 16 + 2 + 18 + 4 + body);
});

test("diffRows: keys are unique", () => {
  const threads = [{ id: "T", path: "a.js", line: 1, side: "RIGHT", resolved: false, comments: [] }];
  const drafts = [{ id: "d", path: "c.js", line: 1, side: "RIGHT", body: "" }];
  const keys = rowsOf({ threads, drafts }).map((r) => r.key);
  assert.equal(new Set(keys).size, keys.length);
});

test("scrollStepsForTop: the rows to reveal, frame by frame, so that the target row ends up at the top", () => {
  const heights = [40, 18, 18, 18, 18, 18, 18, 10, 40, 18, 18, 18, 18];
  // 上にある行（または今の上端の行）へは、その行をそのまま見せる（上の端に揃う）
  assert.deepEqual(scrollStepsForTop(heights, 1, 100, 50), [1]);
  assert.deepEqual(scrollStepsForTop(heights, 8, 158, 50), [8]);
  // 下にある行（8 番は上端 158）。下端が 158 + 60 = 218 以下の一番後ろの行（9 番、下端 216）を見せる
  assert.deepEqual(scrollStepsForTop(heights, 8, 0, 60), [9]);
  // 行が足りない（リストの終わりまで見えている）ときは、それ以上動かせないので最後の行
  assert.deepEqual(scrollStepsForTop(heights, 8, 0, 500), [12]);
  // 目的の行が表示の高さより高いときは、その行
  assert.deepEqual(scrollStepsForTop([10, 100, 10], 1, 0, 50), [1]);
  // 目的の行が見えていて次の行が高い（1 回では上端に揃えられない）ときは、表示の外の最初の行を見せて
  // 目的の行を上へ追い越させ、次のフレームで目的の行を見せる
  assert.deepEqual(scrollStepsForTop([100, 40, 300, 50, 50], 1, 0, 200), [2, 1]);
  // 目的の行が表示の外でも、1 回では上端から 18px より離れてしまう（次の行が高い）ときは 2 回に分ける
  assert.deepEqual(scrollStepsForTop([500, 40, 300, 50], 1, 0, 200), [2, 1]);
  // 1 回で上端から 18px 以内に来るなら 1 回（下端 594、揃えたい位置 600）
  assert.deepEqual(scrollStepsForTop([500, 40, 18, 18, 18, 300], 1, 0, 100), [4]);
});

test("diffRows: resolved threads are not shown", () => {
  const c = [{ author: "u", body: "x", createdAt: "" }];
  const threads = [
    { id: "R", path: "a.js", line: 2, side: "RIGHT", resolved: true, comments: c },
    { id: "U", path: "a.js", line: 2, side: "RIGHT", resolved: false, comments: c },
    { id: "RG", path: "c.js", line: null, side: "RIGHT", resolved: true, comments: c },
  ];
  assert.deepEqual(rowsOf({ threads }).filter((r) => r.kind === "thread").map((r) => r.key), ["t:U"]);
});

test("commentCounts: unresolved thread comments plus drafts, per file", () => {
  const files = [{ path: "a.js" }, { path: "b.js" }];
  const threads = [
    { path: "a.js", resolved: false, comments: [{}, {}] },
    { path: "a.js", resolved: true, comments: [{}] },
    { path: "gone.js", resolved: false, comments: [{}] },
  ];
  const drafts = [{ path: "b.js" }, { path: "a.js" }];
  assert.deepEqual(commentCounts(files, threads, drafts), [3, 1]);
  assert.deepEqual(commentCounts(files, [], []), [0, 0]);
});

test("splitDetails keeps plain markdown as one segment", () => {
  assert.deepEqual(splitDetails("Hello **world**"), [{ type: "md", text: "Hello **world**" }]);
  assert.deepEqual(splitDetails(""), []);
});

test("splitDetails cuts out details with its summary", () => {
  const md = "Intro\n\n<details>\n<summary>Logs <b>here</b></summary>\n\nbody\n</details>\n\nOutro";
  assert.deepEqual(splitDetails(md), [
    { type: "md", text: "Intro\n\n" },
    { type: "details", summary: "Logs here", body: "\n\nbody\n", open: false },
    { type: "md", text: "\n\nOutro" },
  ]);
});

test("splitDetails reads open, missing summary and nesting", () => {
  assert.deepEqual(splitDetails("<details open><summary>A</summary>x</details>"),
    [{ type: "details", summary: "A", body: "x", open: true }]);
  assert.deepEqual(splitDetails("<DETAILS>x</DETAILS>"),
    [{ type: "details", summary: "Details", body: "x", open: false }]);
  const nested = "<details><summary>A</summary><details><summary>B</summary>y</details></details>";
  assert.deepEqual(splitDetails(nested),
    [{ type: "details", summary: "A", body: "<details><summary>B</summary>y</details>", open: false }]);
});

test("splitDetails ignores details in code fences and unclosed details", () => {
  const fenced = "```html\n<details>x</details>\n```";
  assert.deepEqual(splitDetails(fenced), [{ type: "md", text: fenced }]);
  assert.deepEqual(splitDetails("a <details><summary>A</summary>x"),
    [{ type: "md", text: "a <details><summary>A</summary>x" }]);
});

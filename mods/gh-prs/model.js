// --- shared ---
export function ghCandidates(home) {
  return [
    "/opt/homebrew/bin/gh",
    "/usr/local/bin/gh",
    `${home}/.local/share/mise/shims/gh`,
    `${home}/.local/bin/gh`,
    "/usr/bin/gh",
  ];
}

export function classifyGhError(r) {
  if (r.code === 0) return "ok";
  if (/gh auth login|not logged in|authentication required/i.test(r.stderr)) return "not-logged-in";
  return "error";
}

export function graphqlArgs(query, vars) {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [k, v] of Object.entries(vars)) {
    if (v === null || v === undefined) continue;
    args.push(typeof v === "number" ? "-F" : "-f", `${k}=${v}`);
  }
  return args;
}

export function parseCommand(s) {
  if (s === "refresh") return { kind: "refresh" };
  if (s.startsWith("tab:")) {
    const name = s.slice(4);
    return name ? { kind: "tab", name } : null;
  }
  const m = /^open:([^/#\s]+\/[^/#\s]+)#(\d+)$/.exec(s);
  if (m) {
    const number = Number(m[2]);
    if (number > 0) return { kind: "open", repo: m[1], number };
  }
  return null;
}

export function relativeTime(iso, now) {
  const sec = Math.floor((now - Date.parse(iso)) / 1000);
  if (sec < 60) return "now";
  if (sec < 3600) return `${Math.floor(sec / 60)}m`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h`;
  const days = Math.floor(sec / 86400);
  return days < 7 ? `${days}d` : `${Math.floor(days / 7)}w`;
}

// アバターの丸の色。ログイン名から決まった 1 色を選ぶ
const AVATAR_COLORS = ["#3a4a63", "#5a4a3a", "#3d5a4a"];
export function avatarColor(login) {
  let h = 0;
  for (const ch of login) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

// 色を薄めた背景（#rrggbbaa）。ラベルの色のように # のない値も受け取る
export function tintBg(hex, alpha) {
  let h = hex.replace(/^#/, "").toLowerCase();
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return `#${h.slice(0, 6)}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
}

export function mergePages(pages) {
  const rows = pages.flatMap((p) => p.rows);
  const count = pages.length ? pages[0].count : 0;
  return { count, rows, truncated: rows.length < count };
}

const MAX_PAGES = 5;

// 1 タブ分をページ送りで取る。最大 5 ページ
async function fetchTab(gh, { query, toQuery, parsePage }, qualifier) {
  const pages = [];
  let after = null;
  do {
    const r = await gh.graphql(query, { q: toQuery(qualifier), after });
    if (r.state !== "ok") return r;
    const page = parsePage(r.data);
    pages.push(page);
    after = page.next;
  } while (after !== null && pages.length < MAX_PAGES);
  return { state: "ok", list: mergePages(pages) };
}

// tabs を順に取る。1 タブでも失敗したら、その結果をそのまま返す
export async function fetchLists(gh, opts) {
  const lists = {};
  for (const tab of opts.tabs) {
    const r = await fetchTab(gh, opts, tab.qualifier);
    if (r.state !== "ok") return r;
    lists[tab.key] = r.list;
  }
  return { state: "ok", lists };
}

export function repoOptions(lists) {
  const set = new Set();
  for (const l of Object.values(lists)) for (const r of l.rows) set.add(r.repo);
  return [...set].sort();
}

export function filterByRepo(rows, repo) {
  return repo === null ? rows : rows.filter((r) => r.repo === repo);
}

export function tabCounts(lists, repo) {
  const out = {};
  for (const [k, l] of Object.entries(lists)) out[k] = filterByRepo(l.rows, repo).length;
  return out;
}

export function normalizeRepo(selected, options) {
  return selected !== null && options.includes(selected) ? selected : null;
}
export function splitRepo(repo) {
  const i = repo.indexOf("/");
  return { owner: repo.slice(0, i), name: repo.slice(i + 1) };
}
// コメントへの返信: 入力欄に「@login 」を足す。書きかけの文字は残す
export function mentionReply(current, login) {
  const cur = current.trimEnd();
  return cur === "" ? `@${login} ` : `${cur} @${login} `;
}
// フィルターの候補ごとの件数。全タブの行をまとめ、複数のタブにある同じ番号は 1 件と数える
export function repoCounts(lists) {
  const seen = new Set();
  const out = {};
  for (const l of Object.values(lists)) for (const r of l.rows) {
    const key = `${r.repo}#${r.number}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out[r.repo] = (out[r.repo] ?? 0) + 1;
  }
  return out;
}

// フィルターの検索欄の文字で候補を絞る。大文字と小文字は区別しない
export function matchRepos(options, query) {
  const q = query.trim().toLowerCase();
  return q === "" ? options : options.filter((o) => o.toLowerCase().includes(q));
}

// パネルのヘッダに出す最終取得の時刻
export function updatedLabel(iso, now) {
  const r = relativeTime(iso, now);
  return r === "now" ? "Updated just now" : `Updated ${r} ago`;
}

// 一覧から外す owner。設定（shared の gh.exclude）がなければ既定を使う
export const DEFAULT_EXCLUDE = { owners: ["bright-room-sandbox"] };

// 検索に足す除外条件（先頭に空白付き）。owner は trim 後に空でなく空白を含まない文字列だけ使う。
// shared() は未設定のキーに null を返すので、null も undefined と同じく既定を使う
export function excludeQualifiers(exclude) {
  const owners = (exclude ?? DEFAULT_EXCLUDE).owners;
  if (!Array.isArray(owners)) return "";
  return owners
    .filter((o) => typeof o === "string")
    .map((o) => o.trim())
    .filter((o) => o !== "" && !/\s/.test(o))
    .map((o) => ` -user:${o}`)
    .join("");
}

// 詳細を開くメインのタブの名前。同じ PR / Issue のタブを探す鍵にもする
export function detailTabName(repo, number) {
  return `${repo}#${number}`;
}

export function detailTabProps(repo, number) {
  return { view: "detail", repo, number };
}

// 全スペースから、名前を付けた同じ名前のタブで、その mod のペインがあるものを探す
export function findDetailTab(spaces, panes, name, mod) {
  for (const s of spaces) {
    for (const tab of s.tabs) {
      if (!tab.named || tab.name !== name) continue;
      if (panes.some((p) => p.tab === tab.id && p.mod === mod)) return { spaceId: s.id, tabId: tab.id };
    }
  }
  return null;
}

// 名前を付けたそのタブが、表示中のスペースで選ばれているか（隠れている詳細のタブは取り直さない）
export function detailTabShown(spaces, name) {
  const space = spaces.find((s) => s.active);
  return space?.tabs.some((t) => t.active && t.named && t.name === name) ?? false;
}

// 開き終わりの組になったフェンス (``` か ~~~) の範囲。中の <details> は文字として残す
function fencedRanges(text) {
  const ranges = [];
  let pos = 0;
  let fence = null;
  let start = 0;
  for (const line of text.split("\n")) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (m && fence === null) {
      fence = m[1];
      start = pos;
    } else if (m && m[1][0] === fence[0] && m[1].length >= fence.length) {
      ranges.push([start, pos + line.length]);
      fence = null;
    }
    pos += line.length + 1;
  }
  if (fence !== null) ranges.push([start, text.length]);
  return ranges;
}

// Markdown を、ふつうの部分 ({type:"md"}) と一番外側の <details> ({type:"details"}) に分ける。
// 入れ子の <details> は body に残す。閉じていない <details> はそのまま Markdown として残す
export function splitDetails(md) {
  const text = md ?? "";
  const fences = fencedRanges(text);
  const tag = /<(\/?)details\b[^>]*>/gi;
  const out = [];
  const pushMd = (s) => { if (s.trim() !== "") out.push({ type: "md", text: s }); };
  let depth = 0;
  let last = 0;
  let openAt = 0;
  let start = 0;
  let open = false;
  let m;
  while ((m = tag.exec(text)) !== null) {
    const at = m.index;
    if (fences.some(([s, e]) => at >= s && at < e)) continue;
    if (m[1] === "") {
      if (depth === 0) {
        openAt = at;
        start = at + m[0].length;
        open = /\sopen\b/i.test(m[0]);
      }
      depth++;
    } else if (depth > 0 && --depth === 0) {
      pushMd(text.slice(last, openAt));
      const inner = text.slice(start, at);
      const s = /^\s*<summary\b[^>]*>([\s\S]*?)<\/summary>/i.exec(inner);
      const summary = s ? s[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() : "";
      out.push({ type: "details", summary: summary || "Details", body: s ? inner.slice(s[0].length) : inner, open });
      last = at + m[0].length;
    }
  }
  pushMd(text.slice(last));
  return out;
}
// --- end shared ---

export const PR_TABS = [
  { key: "created", label: "Created", qualifier: "author:@me" },
  { key: "assigned", label: "Assigned", qualifier: "assignee:@me" },
  { key: "review", label: "Review requested", qualifier: "review-requested:@me" },
];

export function searchQuery(qualifier, exclude = DEFAULT_EXCLUDE) {
  return "is:pr is:open archived:false " + qualifier + excludeQualifiers(exclude);
}

// 一覧の右の列に出すチェックの数値。失敗があれば ✕、保留があれば ●、ほかは ✓
export function checkBadge(summary) {
  if (!summary || summary.total === 0) return null;
  const [glyph, tone] = summary.failed > 0 ? ["✕", "failure"]
    : summary.pending > 0 ? ["●", "pending"] : ["✓", "success"];
  return { glyph, text: `${glyph} ${summary.passed}/${summary.total}`, tone };
}

const DECISION_BADGES = {
  REVIEW_REQUIRED: { text: "Review required", tone: "warn" },
  CHANGES_REQUESTED: { text: "Changes requested", tone: "warn" },
  APPROVED: { text: "Approved", tone: "ok" },
};

// 一覧の 2 行目のバッジ。Draft が先。Created ではレビューの状態、ほかのタブでは作成者
export function rowBadge(row, tab) {
  if (row.isDraft) return { text: "Draft", tone: "mute" };
  if (tab !== "created") return { text: `by ${row.author}`, tone: "mute" };
  return DECISION_BADGES[row.reviewDecision] ?? null;
}

export const LIST_QUERY = `query($q:String!,$after:String){search(type: ISSUE, first: 100, query: $q, after: $after){issueCount pageInfo{hasNextPage endCursor} nodes{... on PullRequest{number title url isDraft updatedAt repository{nameWithOwner} author{login} reviewDecision totalCommentsCount commits(last:1){nodes{commit{statusCheckRollup{state contexts{totalCount checkRunCountsByState{state count} statusContextCountsByState{state count}}}}}}}}}}`;

export const COUNT_QUERY = `query($q:String!){search(type: ISSUE, query: $q, first: 0){issueCount}}`;

const CHECKS = {
  SUCCESS: "success",
  FAILURE: "failure",
  ERROR: "failure",
  PENDING: "pending",
  EXPECTED: "pending",
};

export function parseSearchPage(data) {
  const s = data.search;
  const rows = s.nodes
    .filter((n) => n)
    .map((n) => ({
      repo: n.repository.nameWithOwner,
      number: n.number,
      title: n.title,
      url: n.url,
      isDraft: n.isDraft,
      updatedAt: n.updatedAt,
      author: n.author?.login ?? "ghost",
      reviewDecision: n.reviewDecision ?? null,
      checks: CHECKS[n.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state] ?? null,
      checkSummary: checkSummary(n.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts),
      commentCount: n.totalCommentsCount ?? 0,
    }));
  return { count: s.issueCount, rows, next: s.pageInfo.hasNextPage ? s.pageInfo.endCursor : null };
}

export const PR_DETAIL_QUERY = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){squashMergeAllowed mergeCommitAllowed rebaseMergeAllowed viewerPermission pullRequest(number:$number){id number title url state isDraft body author{login} headRefName baseRefName isCrossRepository headRepositoryOwner{login} headRepository{nameWithOwner} mergeable mergeStateStatus reviewDecision additions deletions reviewRequests(first:20){nodes{requestedReviewer{... on User{login} ... on Team{name}}}} latestReviews(first:20){nodes{author{login} state}} assignees(first:20){nodes{login}} labels(first:20){nodes{name color}} milestone{title} reviewThreads(first:50){nodes{id isResolved path line startLine diffSide comments(first:50){nodes{author{login} body createdAt diffHunk}}}} comments(first:100){nodes{author{login} body createdAt url}} commits(last:100){totalCount nodes{commit{oid messageHeadline committedDate author{name user{login}} statusCheckRollup{state contexts(first:100){nodes{__typename ... on CheckRun{name status conclusion startedAt completedAt detailsUrl databaseId checkSuite{workflowRun{databaseId}}} ... on StatusContext{context state targetUrl}}}}}}}}}}`;

const ROLLUP = { SUCCESS: "passing", FAILURE: "failing", ERROR: "failing", PENDING: "pending", EXPECTED: "pending" };
const REVIEW = { APPROVED: "approved", CHANGES_REQUESTED: "changes_requested", REVIEW_REQUIRED: "review_required" };
const CONFLICTS = { MERGEABLE: "clean", CONFLICTING: "conflicting" };
const RUN_FAILURES = ["FAILURE", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE", "ACTION_REQUIRED"];
const STATUS_STATES = { SUCCESS: "success", FAILURE: "failure", ERROR: "failure", PENDING: "pending", EXPECTED: "pending" };
const RUN_PENDING = ["QUEUED", "IN_PROGRESS", "PENDING", "WAITING", "REQUESTED"];

// 一覧の行の「✓ 6/6」用。skipped と neutral は passed に数える（checkTotals と同じ数え方）
function checkSummary(contexts) {
  if (!contexts) return null;
  const out = { passed: 0, failed: 0, pending: 0, total: 0 };
  for (const { state, count } of contexts.checkRunCountsByState ?? []) {
    const key = RUN_FAILURES.includes(state) ? "failed" : RUN_PENDING.includes(state) ? "pending" : "passed";
    out[key] += count;
  }
  for (const { state, count } of contexts.statusContextCountsByState ?? []) {
    const st = STATUS_STATES[state];
    out[st === "failure" ? "failed" : st === "pending" ? "pending" : "passed"] += count;
  }
  out.total = contexts.totalCount ?? out.passed + out.failed + out.pending;
  return out;
}

function runState(n) {
  if (n.status !== "COMPLETED") return "pending";
  if (n.conclusion === "SUCCESS") return "success";
  if (n.conclusion === "SKIPPED") return "skipped";
  if (RUN_FAILURES.includes(n.conclusion)) return "failure";
  return "neutral";
}

function parseCheck(n) {
  if (n.__typename === "StatusContext") {
    return { kind: "status", name: n.context, state: STATUS_STATES[n.state] ?? "neutral", url: n.targetUrl, jobId: null, runId: null, duration: null };
  }
  return {
    kind: "run",
    name: n.name,
    state: runState(n),
    url: n.detailsUrl,
    jobId: n.databaseId ?? null,
    runId: n.checkSuite?.workflowRun?.databaseId ?? null,
    duration: formatDuration(n.startedAt, n.completedAt),
  };
}

function mergeReviewers(reviews, requests) {
  const out = reviews.map((r) => ({ login: r.author?.login ?? "ghost", state: r.state }));
  const seen = new Set(out.map((r) => r.login));
  for (const q of requests) {
    const rr = q.requestedReviewer;
    const login = rr?.login ?? (rr?.name ? `team:${rr.name}` : null);
    if (login && !seen.has(login)) {
      seen.add(login);
      out.push({ login, state: "PENDING" });
    }
  }
  return out;
}

export function parsePrDetail(data, repo) {
  const r = data.repository;
  const pr = r.pullRequest;
  const last = pr.commits?.nodes?.at(-1)?.commit;
  const rollup = last?.statusCheckRollup;
  return {
    id: pr.id,
    repo,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    state: pr.state,
    isDraft: pr.isDraft,
    author: pr.author?.login ?? "ghost",
    body: pr.body || "No description provided.",
    headRefName: pr.headRefName,
    baseRefName: pr.baseRefName,
    isCrossRepository: pr.isCrossRepository === true,
    additions: pr.additions ?? 0,
    deletions: pr.deletions ?? 0,
    commitCount: pr.commits?.totalCount ?? (pr.commits?.nodes ?? []).length,
    mergeStateStatus: pr.mergeStateStatus ?? null,
    headOwner: pr.headRepositoryOwner?.login ?? null,
    status: {
      checks: ROLLUP[rollup?.state] ?? "none",
      review: REVIEW[pr.reviewDecision] ?? "none",
      conflicts: CONFLICTS[pr.mergeable] ?? "unknown",
    },
    mergeMethods: [
      r.squashMergeAllowed && "squash",
      r.mergeCommitAllowed && "merge",
      r.rebaseMergeAllowed && "rebase",
    ].filter(Boolean),
    canAdmin: r.viewerPermission === "ADMIN",
    reviewers: mergeReviewers(pr.latestReviews?.nodes ?? [], pr.reviewRequests?.nodes ?? []),
    assignees: (pr.assignees?.nodes ?? []).map((a) => a.login),
    labels: (pr.labels?.nodes ?? []).map((l) => ({ name: l.name, color: l.color })),
    milestone: pr.milestone?.title ?? null,
    threads: parseThreads(pr.reviewThreads?.nodes),
    comments: (pr.comments?.nodes ?? []).map((c) => ({
      author: c.author?.login ?? "ghost",
      body: c.body,
      createdAt: c.createdAt,
      url: c.url,
    })),
    commits: (pr.commits?.nodes ?? []).map(({ commit: c }) => ({
      oid: c.oid,
      short: c.oid.slice(0, 7),
      headline: c.messageHeadline,
      author: c.author?.user?.login ?? c.author?.name ?? "ghost",
      committedAt: c.committedDate,
    })),
    checks: (rollup?.contexts?.nodes ?? []).filter((n) => n).map(parseCheck),
  };
}

// 所要時間（「32s」「1m 12s」「1h 5m」）。どちらかの時刻がなければ null
export function formatDuration(startIso, endIso) {
  if (!startIso || !endIso) return null;
  const sec = Math.max(0, Math.round((Date.parse(endIso) - Date.parse(startIso)) / 1000));
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${sec % 60}s`;
  return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`;
}

// Checks のまとめと詳細のタブの件数。skipped と neutral は passed に数える
export function checkTotals(checks) {
  const out = { passed: 0, failed: 0, pending: 0, total: checks.length };
  for (const c of checks) {
    if (c.state === "failure") out.failed++;
    else if (c.state === "pending") out.pending++;
    else out.passed++;
  }
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// コミットをローカルの日付ごとにまとめる。並びは受け取った順（GitHub の古い順）のまま
export function groupCommitsByDate(commits) {
  const groups = [];
  for (const c of commits) {
    const d = new Date(c.committedAt);
    const date = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
    const last = groups.at(-1);
    if (last && last.date === date) last.commits.push(c);
    else groups.push({ date, commits: [c] });
  }
  return groups;
}

// 強制マージで飛ばす条件の警告文。飛ばすものがなければ null。
// コンフリクトは --admin でも飛ばせないので入れない
export function mergeBlockers(status, failedCount, mergeStateStatus = null) {
  const parts = [];
  if (status.checks === "failing") parts.push(failedCount === 1 ? "failing check" : "failing checks");
  if (status.checks === "pending") parts.push("pending checks");
  if (status.review === "review_required") parts.push("missing review");
  if (status.review === "changes_requested") parts.push("requested changes");
  if (mergeStateStatus === "BEHIND") parts.push("out-of-date branch");
  if (parts.length === 0) return null;
  return `The ${parts.join(" and the ")} will be skipped.`;
}

// 必須の条件（チェック、レビュー、最新化、コンフリクト）を満たしていないか。
// UNSTABLE は必須でないチェックの失敗なのでマージできる。UNKNOWN は計算中なので止めない
export function mergeBlocked(mergeStateStatus) {
  return ["BLOCKED", "BEHIND", "DIRTY"].includes(mergeStateStatus);
}

// スレッドの diff hunk の最後の n 行を、行番号付きの diff の行にする。@@ の見出し、
// 「\ No newline」の行、末尾の空行は除く
export function hunkDiffLines(diffHunk, n) {
  const lines = numberedPatchLines(diffHunk);
  if (lines.at(-1)?.text === "") lines.pop();
  return lines.filter((l) => l.kind !== "hunk" && l.kind !== "note").slice(-n);
}

// スレッドの場所。範囲のスレッドは「path:start–end」
export function threadWhere(th) {
  if (th.line == null) return th.path;
  return th.startLine == null ? `${th.path}:${th.line}` : `${th.path}:${th.startLine}–${th.line}`;
}

// GraphQL の reviewThreads の nodes を、詳細とレビューのタブで使う形にする
export function parseThreads(nodes) {
  return (nodes ?? []).map((t) => ({
    id: t.id,
    resolved: t.isResolved,
    path: t.path,
    line: t.line ?? null,
    startLine: t.startLine ?? null,
    side: t.diffSide,
    diffHunk: t.comments?.nodes?.[0]?.diffHunk ?? null,
    comments: (t.comments?.nodes ?? []).map((c) => ({
      author: c.author?.login ?? "ghost",
      body: c.body,
      createdAt: c.createdAt,
    })),
  }));
}

// コメントとレビュースレッドを 1 つの列にし、古い順に並べる。スレッドは最初のコメントの時刻で並べ、
// コメントのないスレッドは最後に置く。index は元の配列での位置
export function prTimeline(pr) {
  const at = (x) => {
    const iso = x.type === "thread" ? x.item.comments[0]?.createdAt : x.item.createdAt;
    return iso ? Date.parse(iso) : Infinity;
  };
  return [
    ...pr.comments.map((item, index) => ({ type: "comment", item, index })),
    ...pr.threads.map((item, index) => ({ type: "thread", item, index })),
  ].sort((a, b) => at(a) - at(b));
}

// ログを開ける失敗したジョブ（Actions の CheckRun で jobId と runId があるもの）
export function hasLog(c) {
  return c.kind === "run" && c.state === "failure" && c.jobId != null && c.runId != null;
}

// 詳細を開いたときに最初から開いておくジョブ（デザインでは失敗したジョブが開いている）
export function autoExpandJobs(checks) {
  return checks.filter(hasLog).map((c) => c.jobId);
}

// ログが取れなかったときの文言。410 は GitHub がログを消したもの
export function logErrorMessage(message) {
  if (/HTTP 410/.test(message)) return "This log is no longer available on GitHub.";
  return message || "Could not load the log.";
}

export function failedRunIds(checks) {
  const ids = checks
    .filter((c) => c.kind === "run" && c.state === "failure" && c.runId != null)
    .map((c) => c.runId);
  return [...new Set(ids)];
}

// ログに含まれる色などの CSI エスケープシーケンスを取り除く
export function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
}

export function tailLines(text, n) {
  return text.replace(/\n+$/, "").split("\n").slice(-n).join("\n");
}

export function mergeArgs({ repo, number, method, admin }) {
  if (!["squash", "merge", "rebase"].includes(method)) throw new Error(`invalid merge method: ${method}`);
  const args = ["pr", "merge", String(number), "-R", repo, `--${method}`];
  if (admin) args.push("--admin");
  return args;
}

export function closeArgs({ repo, number, comment }) {
  const args = ["pr", "close", String(number), "-R", repo];
  if (comment && comment.trim() !== "") args.push("--comment", comment);
  return args;
}

// Merge / Close のあと、GitHub の状態が変わったか。Close はマージ済みでも終わりとみなす
export const SETTLE_TRIES = 5;
export const SETTLE_MS = 2000;
export function opSettled(op, state) {
  if (op === "merge") return state === "MERGED";
  return state === "CLOSED" || state === "MERGED";
}

export function commentArgs({ repo, number, body }) {
  return ["pr", "comment", String(number), "-R", repo, "--body", body];
}

export function replyThreadMutation(threadId, body) {
  return {
    query: `mutation($threadId:ID!,$body:String!){addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:$threadId,body:$body}){comment{id}}}`,
    vars: { threadId, body },
  };
}

export function resolveThreadMutation(threadId) {
  return {
    query: `mutation($threadId:ID!){resolveReviewThread(input:{threadId:$threadId}){thread{id isResolved}}}`,
    vars: { threadId },
  };
}

export function rerunFailedArgs({ repo, runId }) {
  return ["run", "rerun", String(runId), "--failed", "-R", repo];
}

export function jobLogArgs({ repo, jobId }) {
  return ["api", `repos/${repo}/actions/jobs/${jobId}/logs`, "--allow-escape-sequences"];
}

// --- コミットのタブ ---
export function commitArgs({ repo, sha }) {
  return ["api", `repos/${repo}/commits/${sha}`];
}

export function commitTabProps(repo, sha) {
  return { view: "commit", repo, sha };
}

// REST のコミットを、タブに出す形にする
export function parseCommitFiles(stdout) {
  const c = JSON.parse(stdout);
  return {
    sha: c.sha,
    short: c.sha.slice(0, 7),
    url: c.html_url,
    headline: (c.commit?.message ?? "").split("\n")[0],
    author: c.author?.login ?? c.commit?.author?.name ?? "ghost",
    date: c.commit?.author?.date ?? null,
    additions: c.stats?.additions ?? 0,
    deletions: c.stats?.deletions ?? 0,
    files: (c.files ?? []).map((f) => ({
      path: f.filename,
      previous: f.previous_filename ?? null,
      status: f.status,
      additions: f.additions ?? 0,
      deletions: f.deletions ?? 0,
      patch: f.patch ?? null,
    })),
  };
}

// --- レビュー ---
export const REVIEW_HEAD_QUERY = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){id number title url state headRefOid viewerDidAuthor additions deletions reviewThreads(first:100){nodes{id isResolved path line startLine diffSide comments(first:50){nodes{author{login} body createdAt}}}}}}}`;

export function parseReviewHead(data) {
  const pr = data.repository.pullRequest;
  return {
    id: pr.id,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    state: pr.state,
    headRefOid: pr.headRefOid,
    viewerDidAuthor: pr.viewerDidAuthor,
    additions: pr.additions,
    deletions: pr.deletions,
    threads: parseThreads(pr.reviewThreads?.nodes),
  };
}

export function prFilesArgs({ repo, number }) {
  return ["api", "--paginate", "--slurp", `repos/${repo}/pulls/${number}/files?per_page=100`];
}

// --slurp のページの配列を、1 つのファイルの配列にする
export function parsePrFiles(stdout) {
  return JSON.parse(stdout).flat().map((f) => ({
    path: f.filename,
    previous: f.previous_filename ?? null,
    status: f.status,
    additions: f.additions ?? 0,
    deletions: f.deletions ?? 0,
    patch: f.patch ?? null,
  }));
}

// diff の行に付けられるコメントの位置。付けられない行（hunk 見出し・note）は null
export function reviewPosition(line) {
  if (line.kind === "add" || line.kind === "context") return { line: line.newLine, side: "RIGHT" };
  if (line.kind === "del") return { line: line.oldLine, side: "LEFT" };
  return null;
}

// 2 つの行の間を範囲にしたコメントの位置。クリックの順によらず、上の行が start、下の行が end。
// 同じ行なら 1 行の位置。間に hunk 見出しがある（hunk をまたぐ）か、コメントできない行なら null
export function rangePosition(lines, a, b) {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const end = reviewPosition(lines[to]);
  const start = reviewPosition(lines[from]);
  if (!end || !start) return null;
  if (from === to) return end;
  if (lines.slice(from, to + 1).some((l) => l.kind === "hunk")) return null;
  return { ...end, startLine: start.line, startSide: start.side };
}

export function draftKey(repo, number) {
  return `gh-prs.review.${repo}#${number}`;
}

// 今の diff に、下書きの行（同じ path・line・side）がない下書きの id
export function outdatedDrafts(drafts, files) {
  const positions = new Map();
  for (const f of files) {
    const set = new Set();
    for (const l of numberedPatchLines(f.patch)) {
      const p = reviewPosition(l);
      if (p) set.add(`${p.side}:${p.line}`);
    }
    positions.set(f.path, set);
  }
  const has = (d) => {
    const set = positions.get(d.path);
    return set !== undefined && set.has(`${d.side}:${d.line}`)
      && (d.startLine === undefined || set.has(`${d.startSide}:${d.startLine}`));
  };
  return new Set(drafts.filter((d) => !has(d)).map((d) => d.id));
}

export function reviewEvents(viewerDidAuthor) {
  return viewerDidAuthor ? ["COMMENT"] : ["COMMENT", "APPROVE", "REQUEST_CHANGES"];
}

export function canSubmitReview({ event, body, drafts }) {
  return event === "APPROVE" || body.trim() !== "" || drafts.length > 0;
}

// shared に保存した書き溜めを読む。送信のクエリに埋めるので、形の合わないコメントは捨てる。
// 同じ id が重なっていれば最初の 1 件だけを残す
export function savedDrafts(saved) {
  const headRefOid = typeof saved?.headRefOid === "string" ? saved.headRefOid : null;
  const list = Array.isArray(saved?.comments) ? saved.comments : [];
  const seen = new Set();
  const comments = list.filter((c) => c !== null && typeof c === "object"
    && typeof c.id === "string" && typeof c.path === "string" && typeof c.body === "string"
    && Number.isInteger(c.line) && (c.side === "LEFT" || c.side === "RIGHT")
    && ((c.startLine === undefined && c.startSide === undefined)
      || (Number.isInteger(c.startLine) && (c.startSide === "LEFT" || c.startSide === "RIGHT")))
    && !seen.has(c.id) && seen.add(c.id));
  return { headRefOid, comments };
}

// 同じ id の書き溜めを置き換える。なければ末尾に足す
export function putDraft(comments, draft) {
  return comments.some((c) => c.id === draft.id)
    ? comments.map((c) => (c.id === draft.id ? draft : c))
    : [...comments, draft];
}

export function dropDraft(comments, id) {
  return comments.filter((c) => c.id !== id);
}

// ids の書き溜めを消す。送信の成功後に、送った分と outdated の分だけを消すのに使う
// （送信中に足された書き溜めやほかのタブの書き溜めは残す）
export function dropDrafts(comments, ids) {
  return comments.filter((c) => !ids.has(c.id));
}

// 次に shared に書く値。空なら null（キーを消す）。
// 前の書き溜めが残っている間は保存時の headRefOid を保ち、push の知らせが消えないようにする
export function nextSavedDrafts(stored, comments, headRefOid) {
  if (comments.length === 0) return null;
  const keep = stored.comments.length > 0 && stored.headRefOid !== null;
  return { headRefOid: keep ? stored.headRefOid : headRefOid, comments };
}

export function newDraftId(now, random) {
  return `${now.toString(36)}-${random.toString(36).slice(2)}`;
}

// threads は gh api graphql に配列のオブジェクトを変数で渡す方法が確かでないため、
// JSON.stringify で文字列をエスケープしてクエリに埋める（side は enum なのでクォートなし）
export function submitReviewMutation({ pullRequestId, commitOID, event, body, drafts }) {
  const threads = drafts
    .map((d) => {
      const start = d.startLine === undefined ? "" : `startLine:${d.startLine},startSide:${d.startSide},`;
      return `{path:${JSON.stringify(d.path)},line:${d.line},side:${d.side},${start}body:${JSON.stringify(d.body)}}`;
    })
    .join(",");
  return {
    query: `mutation($pullRequestId:ID!,$commitOID:GitObjectID,$event:PullRequestReviewEvent!,$body:String){addPullRequestReview(input:{pullRequestId:$pullRequestId,commitOID:$commitOID,event:$event,body:$body,threads:[${threads}]}){pullRequestReview{id}}}`,
    vars: { pullRequestId, commitOID, event, body },
  };
}

// diff の追加行・削除行の背景の濃さ（tintBg の alpha）
export const DIFF_ALPHA = 0.35;

// diff の行に種類と旧・新の行番号を付ける。番号は hunk 見出しから数える。
// "\ No newline at end of file" は note（番号なし）
export function numberedPatchLines(patch) {
  if (!patch) return [];
  let oldLine = 0;
  let newLine = 0;
  return patch.split("\n").map((text) => {
    if (text.startsWith("@@")) {
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
      if (m) {
        oldLine = Number(m[1]);
        newLine = Number(m[2]);
      }
      return { kind: "hunk", text, oldLine: null, newLine: null };
    }
    if (text.startsWith("\\")) return { kind: "note", text, oldLine: null, newLine: null };
    if (text.startsWith("+")) return { kind: "add", text, oldLine: null, newLine: newLine++ };
    if (text.startsWith("-")) return { kind: "del", text, oldLine: oldLine++, newLine: null };
    return { kind: "context", text, oldLine: oldLine++, newLine: newLine++ };
  });
}

// --- diff の仮想リスト ---
// 見積もりは多めに取る（切れるより余白が出るほうがよい）。高さと幅の数は review.js / diff.js の描画と合わせる
// コメントの本文（12.5px の UI のフォント）の 1 行の高さと、1 文字の幅（半角は広めに 8px）
const TEXT_LINE = 19;
const HALF_PX = 8;
const FULL_PX = 13;
// diff の本文（11.5px の等幅のフォント）の 1 文字の幅。changes mod と同じく 0.64 × 文字の大きさで見積もる
const MONO_PX = 0.64 * 11.5;
// 一番長い行の幅に足す割合（フォントの差で行の終わりが届かなくならないように）
const DIFF_TAIL = 1.05;
// 番号（48px × 2）、記号（16px）、本文の右の余白（12px）
const DIFF_GUTTER = 124;
// 一番長い行の右に足す余白
const DIFF_SLACK = 24;
// コメントの行の左右の余白
const COMMENT_PAD = 24;

// 全角（2 文字分）に数える文字。CJK、ハングル、全角形、絵文字など
function isWide(ch) {
  const c = ch.codePointAt(0);
  return (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3)
    || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60)
    || (c >= 0xffe0 && c <= 0xffe6) || c > 0xffff;
}

// 文字数で数えた幅（全角 2、タブ 4、ほかは 1）
function columns(text) {
  let n = 0;
  for (const ch of text) n += ch === "\t" ? 4 : isWide(ch) ? 2 : 1;
  return n;
}

// コメントの本文を width の幅で折り返したときの高さ（px）。段落ごとに、全角 13px・半角 8px で数える。
// 単語の折り返しで行の終わりが余るので、折り返す段落には 1 行を足す
export function estimateTextHeight(text, width) {
  const w = Math.max(width, 1);
  let lines = 0;
  for (const para of text.split("\n")) {
    let px = 0;
    for (const ch of para) px += isWide(ch) ? FULL_PX : HALF_PX;
    const n = Math.max(1, Math.ceil(px / w));
    lines += n > 1 ? n + 1 : n;
  }
  return lines * TEXT_LINE;
}

// diff の中身の幅。一番長い行（全角 2・半角 1・タブ 4 の文字数 × MONO_PX）の 5% 増しに番号と記号の欄を足す。
// 表示幅より狭くはしない
export function contentWidth(patches, viewWidth) {
  let longest = 0;
  for (const lines of patches) for (const l of lines) longest = Math.max(longest, columns(l.text));
  if (longest === 0) return viewWidth;
  return Math.max(viewWidth, Math.ceil(longest * MONO_PX * DIFF_TAIL) + DIFF_GUTTER + DIFF_SLACK);
}

// 送信済みのスレッドの行の高さ。上下の余白 16、枠 2、outdated の印の行 18 と間 8（行のないスレッドだけ）、
// 各コメントは見出し 18、間 2、本文。コメントの間は 8
function threadHeight(th, width) {
  const mark = th.line == null ? 18 + 8 : 0;
  const comments = th.comments.reduce((sum, c) => sum + 18 + 2 + estimateTextHeight(c.body, width - COMMENT_PAD), 0);
  return 16 + 2 + mark + comments + 8 * Math.max(0, th.comments.length - 1);
}

// 書き溜めの行の高さ。上下の余白 16、枠 2、見出し 18、間 4、本文
function draftHeight(d, width) {
  return 16 + 2 + 18 + 4 + estimateTextHeight(d.body, width - COMMENT_PAD);
}

// diff の仮想リストに並べる行。patches は files ごとの numberedPatchLines、collapsed は閉じたファイルの番号、
// outdated は今の diff に行がない書き溜めの id、width はコメントの行の幅。
// 行の下には送信済みのスレッド、書き溜めの順に出す。行がなくなったスレッドと outdated の書き溜めはファイルの先頭に出す
export function diffRows({ files, patches, collapsed, drafts, outdated, threads, width }) {
  const rows = [];
  const thread = (th) => ({ key: `t:${th.id}`, kind: "thread", height: threadHeight(th, width), thread: th });
  const draft = (d, old) => ({ key: `d:${d.id}`, kind: "draft", height: draftHeight(d, width), draft: d, outdated: old });
  files.forEach((f, i) => {
    if (i > 0) rows.push({ key: `g:${i}`, kind: "gap", height: 10 });
    const open = !collapsed.has(i);
    rows.push({ key: `f:${i}`, kind: "file", height: 40, file: i, open });
    if (!open) return;
    // Resolved のスレッドは diff に出さない
    const fileThreads = threads.filter((th) => th.path === f.path && !th.resolved);
    const fileDrafts = drafts.filter((d) => d.path === f.path);
    for (const th of fileThreads) if (th.line == null) rows.push(thread(th));
    for (const d of fileDrafts) if (outdated.has(d.id)) rows.push(draft(d, true));
    const lines = patches[i];
    if (lines.length === 0) {
      rows.push({ key: `n:${i}`, kind: "notice", height: 30, file: i, noPatch: f.patch === null });
      return;
    }
    lines.forEach((l, li) => {
      rows.push({ key: `l:${i}:${li}`, kind: l.kind === "hunk" ? "hunk" : "line", height: 18, file: i, index: li, line: l });
      const p = reviewPosition(l);
      if (!p) return;
      const at = (x) => x.line === p.line && x.side === p.side;
      for (const th of fileThreads) if (at(th)) rows.push(thread(th));
      for (const d of fileDrafts) if (at(d) && !outdated.has(d.id)) rows.push(draft(d, false));
    });
  });
  return rows;
}

// ファイルごとのコメント数（ツリーに出す）: 未解決スレッドのコメント数と書き溜めの数の和。files と同じ並び
export function commentCounts(files, threads, drafts) {
  return files.map((f) => {
    const posted = threads.filter((th) => th.path === f.path && !th.resolved)
      .reduce((sum, th) => sum + th.comments.length, 0);
    return posted + drafts.filter((d) => d.path === f.path).length;
  });
}

// 1 回のスクロールで、目的の行が上端からこれだけ下に残るなら 1 回で済ませる（diff の 1 行分）
const SCROLL_SLACK = 18;

// 行 index を仮想リストの上端に揃えるために、フレームごとに scroll_to_item で見せる行の列。
// scroll_to_item は最小の移動で見せるだけなので、下にある行は下端に揃ってしまう。そこで、
// - 上にある行（今の上端より上）はそのまま見せる（上端に揃う）
// - 下にある行は「下端に揃えると index が上端に来る」行（下端が index の上端 + 表示の高さ以下の、一番後ろの行）を見せる。
//   ただし、それで index が上端から SCROLL_SLACK より下に残る（次の行が高い）か、その行がもう見えていて動かないときは、
//   下端が index の上端 + 表示の高さ以上の最初の行を見せて index を上へ追い越させ、次のフレームで index を見せる
//   （上にある行になるので上端に揃う）。そういう行がなければ（リストの終わり）最後の行まで動かす
// heights は行の高さ、offset と viewport は今の位置と表示の高さ
export function scrollStepsForTop(heights, index, offset, viewport) {
  let top = 0;
  for (let i = 0; i < index; i++) top += heights[i];
  if (top <= offset) return [index];
  const goal = top + viewport;
  let target = index;
  let targetBottom = top + heights[index];
  let bottom = top;
  for (let j = index; j < heights.length; j++) {
    bottom += heights[j];
    if (bottom > goal) break;
    target = j;
    targetBottom = bottom;
  }
  if (goal - targetBottom <= SCROLL_SLACK && targetBottom > offset + viewport) return [target];
  let end = top;
  for (let j = index; j < heights.length; j++) {
    end += heights[j];
    if (end >= goal) return [j, index];
  }
  return [heights.length - 1];
}

// 変更ファイルのツリー。key はフルパス（ディレクトリは末尾 /）、index は files での位置。
// 各階層はディレクトリ、ファイルの順に名前順。子がディレクトリ 1 つだけのディレクトリは a/b/ とまとめる
export function fileTree(files) {
  const root = { kind: "dir", key: "", name: "", children: [] };
  files.forEach((f, index) => {
    const parts = f.path.split("/");
    let dir = root;
    for (const part of parts.slice(0, -1)) {
      const key = `${dir.key}${part}/`;
      let next = dir.children.find((n) => n.kind === "dir" && n.key === key);
      if (!next) {
        next = { kind: "dir", key, name: `${part}/`, children: [] };
        dir.children.push(next);
      }
      dir = next;
    }
    dir.children.push({ kind: "file", key: f.path, name: parts.at(-1), index });
  });
  const order = (a, b) =>
    a.kind !== b.kind ? (a.kind === "dir" ? -1 : 1) : a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  const tidy = (n) => {
    if (n.kind === "file") return n;
    let d = n;
    let name = n.name;
    while (d.children.length === 1 && d.children[0].kind === "dir") {
      d = d.children[0];
      name += d.name;
    }
    return { kind: "dir", key: d.key, name, children: d.children.map(tidy).sort(order) };
  };
  return root.children.map(tidy).sort(order);
}

// ツリーで描画する行。閉じたディレクトリ（collapsed に key がある）の中身は出さない
export function visibleTreeRows(nodes, collapsed, depth = 0) {
  return nodes.flatMap((node) => [
    { node, depth },
    ...(node.kind === "dir" && !collapsed.has(node.key) ? visibleTreeRows(node.children, collapsed, depth + 1) : []),
  ]);
}

// --- Open in worktree (PR only) ---
export function parseRemote(url) {
  const m =
    /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url) ||
    /^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url) ||
    /^ssh:\/\/git@github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url);
  return m ? `${m[1]}/${m[2]}` : null;
}

export function parseRemotes(stdout) {
  const out = [];
  for (const line of stdout.split("\n")) {
    const m = /^(\S+)\s+(\S+)\s+\(fetch\)$/.exec(line.trim());
    if (!m) continue;
    const repo = parseRemote(m[2]);
    if (repo) out.push({ name: m[1], repo });
  }
  return out;
}

export function parseWorktreeList(stdout) {
  const out = [];
  for (const block of stdout.split(/\n\s*\n/)) {
    let path = null;
    let branch = null;
    for (const line of block.split("\n")) {
      if (line.startsWith("worktree ")) path = line.slice(9);
      else if (line.startsWith("branch ")) branch = line.slice(7).replace(/^refs\/heads\//, "");
    }
    if (path !== null) out.push({ path, branch });
  }
  return out;
}

export function forkBranchName(number) {
  return "pr-" + number;
}

export function fetchArgs(remote, number, branch) {
  return ["fetch", remote, `pull/${number}/head:${branch}`];
}

function underPath(p, root) {
  return p === root || p.startsWith(root + "/");
}

export function worktreePlan({ prRepo, number, branch, isCrossRepository, clones, spaces }) {
  const local = isCrossRepository ? forkBranchName(number) : branch;
  // GitHub の owner/name は大文字小文字を区別しない
  const want = prRepo.toLowerCase();
  const matches = (r) => r.repo.toLowerCase() === want;
  const clone = clones.find((c) => c.remotes.some(matches));
  if (!clone) return { kind: "missing" };
  const wt = clone.worktrees.find((w) => w.branch === local);
  if (wt) {
    const space = spaces.find((s) => [s.folder, ...s.cwds].some((p) => underPath(p, wt.path)));
    if (space) return { kind: "goto", spaceId: space.id };
    return { kind: "open", folder: wt.path };
  }
  const remote = clone.remotes.find(matches);
  return {
    kind: "dialog",
    space: clone.spaceId,
    folder: clone.folder,
    branch: local,
    fetch: ["-C", clone.folder, ...fetchArgs(remote.name, number, local)],
  };
}

// git fetch の stderr から、利用者に見せる 1 行を選ぶ。前後の空白は落とす
export function fetchErrorLine(stderr) {
  const lines = stderr.split("\n").filter((l) => l.trim() !== "");
  const hit = lines.find((l) => /^(fatal|error):|^\s*!\s/.test(l)) ?? lines.at(-1);
  return hit ? hit.trim() : "git fetch failed";
}

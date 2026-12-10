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

export const ISSUE_TABS = [
  { key: "created", label: "Created", qualifier: "author:@me" },
  { key: "assigned", label: "Assigned", qualifier: "assignee:@me" },
];

export function searchQuery(q, exclude = DEFAULT_EXCLUDE) {
  return "is:issue is:open archived:false " + q + excludeQualifiers(exclude);
}

export const LIST_QUERY = `query($q:String!,$after:String){search(type: ISSUE, first: 100, query: $q, after: $after){issueCount pageInfo{hasNextPage endCursor} nodes{... on Issue{number title url updatedAt repository{nameWithOwner} author{login} labels(first:1){nodes{name color}} comments{totalCount}}}}}`;

export function parseSearchPage(data) {
  const s = data.search;
  const rows = s.nodes
    .filter((n) => n)
    .map((n) => ({
      repo: n.repository.nameWithOwner,
      number: n.number,
      title: n.title,
      url: n.url,
      updatedAt: n.updatedAt,
      author: n.author?.login ?? "ghost",
      label: n.labels?.nodes?.[0] ? { name: n.labels.nodes[0].name, color: n.labels.nodes[0].color } : null,
      commentCount: n.comments?.totalCount ?? 0,
    }));
  return { count: s.issueCount, rows, next: s.pageInfo.hasNextPage ? s.pageInfo.endCursor : null };
}

export const ISSUE_DETAIL_QUERY = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){issue(number:$number){id number title url state createdAt body author{login} assignees(first:20){nodes{login}} labels(first:20){nodes{name color}} milestone{title} closedByPullRequestsReferences(first:10){nodes{number title state url repository{nameWithOwner}}} timelineItems(first:50,itemTypes:[CONNECTED_EVENT,CROSS_REFERENCED_EVENT]){nodes{__typename ... on ConnectedEvent{actor{login} createdAt subject{... on PullRequest{number} ... on Issue{number}}} ... on CrossReferencedEvent{actor{login} createdAt source{... on PullRequest{number} ... on Issue{number}}}}} comments(first:100){nodes{author{login} body createdAt url}}}}}`;

// タイムラインの出来事。{ kind: "linked" | "referenced", actor, number, createdAt }。番号の取れないものは落とす
function parseEvent(e) {
  const number = e.__typename === "ConnectedEvent" ? e.subject?.number : e.source?.number;
  if (number == null) return null;
  return {
    kind: e.__typename === "ConnectedEvent" ? "linked" : "referenced",
    actor: e.actor?.login ?? "ghost",
    number,
    createdAt: e.createdAt,
  };
}

export function parseIssueDetail(data, repo) {
  const i = data.repository.issue;
  return {
    id: i.id,
    repo,
    number: i.number,
    title: i.title,
    url: i.url,
    state: i.state,
    createdAt: i.createdAt,
    author: i.author?.login ?? "ghost",
    body: i.body || "No description provided.",
    assignees: (i.assignees?.nodes ?? []).map((a) => a.login),
    labels: (i.labels?.nodes ?? []).map((l) => ({ name: l.name, color: l.color })),
    milestone: i.milestone?.title ?? null,
    linkedPrs: (i.closedByPullRequestsReferences?.nodes ?? []).map((p) => ({
      repo: p.repository.nameWithOwner,
      number: p.number,
      title: p.title,
      state: p.state,
      url: p.url,
    })),
    events: (i.timelineItems?.nodes ?? []).filter((e) => e).map(parseEvent).filter((e) => e),
    comments: (i.comments?.nodes ?? []).map((c) => ({
      author: c.author?.login ?? "ghost",
      body: c.body,
      createdAt: c.createdAt,
      url: c.url,
    })),
  };
}

// コメントとタイムラインの出来事を時刻の順に並べる。同じ時刻ならコメントを先にする。index は元の配列での位置
export function issueTimeline(issue) {
  const items = [
    ...issue.comments.map((item, index) => ({ type: "comment", item, index })),
    ...issue.events.map((item, index) => ({ type: "event", item, index })),
  ];
  return items.sort((a, b) => Date.parse(a.item.createdAt) - Date.parse(b.item.createdAt));
}

export function issueCloseArgs({ repo, number, comment }) {
  const args = ["issue", "close", String(number), "-R", repo];
  if (comment && comment.trim() !== "") args.push("--comment", comment);
  return args;
}

export function issueCommentArgs({ repo, number, body }) {
  return ["issue", "comment", String(number), "-R", repo, "--body", body];
}

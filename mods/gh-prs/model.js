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
    args.push(typeof v === "number" ? "-F" : "-f", `${k}=${v}`);
  }
  return args;
}

export function parseCommand(s) {
  if (s === "refresh") return { kind: "refresh" };
  if (s === "back") return { kind: "back" };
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
  return `${Math.floor(sec / 86400)}d`;
}

export function findNode(tree, id) {
  if (!tree) return null;
  if (tree.id === id) return tree;
  for (const c of tree.children ?? []) {
    const n = findNode(c, id);
    if (n) return n;
  }
  return null;
}

export function isPanelOpen(tree, id) {
  const panel = findNode(tree, "panel");
  const body = findNode(tree, "panel-body");
  if (!panel || !body) return false;
  return !panel.hidden && body.active === id;
}

export function togglePanelCommands(tree, id) {
  if (!findNode(tree, "panel") || !findNode(tree, "panel-body")) return [];
  if (isPanelOpen(tree, id)) return [["layout.hide", { id: "panel" }]];
  return [
    ["layout.select", { stack: "panel-body", child: id }],
    ["layout.show", { id: "panel" }],
  ];
}

export function registerPanel(list, id) {
  const cur = list ?? ["files", "changes"];
  if (cur.includes(id)) return null;
  return [...cur, id];
}

export function mergePages(pages) {
  const rows = pages.flatMap((p) => p.rows);
  const count = pages.length ? pages[0].count : 0;
  return { count, rows, truncated: rows.length < count };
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
// --- end shared ---

export const PR_TABS = [
  { key: "mine", label: "Mine", qualifier: "author:@me" },
  { key: "assigned", label: "Assigned", qualifier: "assignee:@me" },
  { key: "review", label: "Review requested", qualifier: "review-requested:@me" },
];

export function searchQuery(qualifier) {
  return "is:pr is:open archived:false " + qualifier;
}

export const LIST_QUERY = `query($q:String!,$after:String){search(type: ISSUE, first: 100, query: $q, after: $after){issueCount pageInfo{hasNextPage endCursor} nodes{... on PullRequest{number title url isDraft updatedAt repository{nameWithOwner} author{login} reviewDecision commits(last:1){nodes{commit{statusCheckRollup{state}}}}}}}}`;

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
    }));
  return { count: s.issueCount, rows, next: s.pageInfo.hasNextPage ? s.pageInfo.endCursor : null };
}

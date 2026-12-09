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
// --- end shared ---

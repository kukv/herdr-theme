// workbench の純粋なロジック。herdr / gpui-kit には依存しない。

export function findNode(tree, id) {
  if (!tree) return null;
  if (tree.id === id) return tree;
  for (const child of tree.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

// 左パネル（sidebar）の状態。open は「在って、隠れていない」とき。
export function panelState(tree) {
  const sidebar = findNode(tree, "sidebar");
  if (!sidebar) return { open: false, active: null, present: false };
  const body = findNode(sidebar, "sidebar-body");
  return { open: !sidebar.hidden, active: body?.active ?? null, present: true };
}

// 上の帯でタブの列が始まる x。左パネルが開いていれば、その右端（メインの左端）にそろえる。
// 信号機（76）と検索ボックス（210）と間（8）より左には来ない。
export const SEARCH_END = 76 + 210 + 8;

export function tabsStart(tree) {
  const px = (node) => (typeof node?.size?.px === "number" ? node.size.px : 0);
  const sidebar = findNode(tree, "sidebar");
  if (!sidebar || sidebar.hidden) return SEARCH_END;
  return Math.max(SEARCH_END, px(findNode(tree, "toolbar")) + px(sidebar));
}

// ビュー view のボタンを押したときに実行する命令列。
export function toggleCommands(tree, view) {
  const { open, active, present } = panelState(tree);
  if (!present) return [];
  const body = findNode(findNode(tree, "sidebar"), "sidebar-body");
  if (!body?.children?.some((c) => c?.id === view)) return [];
  if (open && active === view) return [["layout.hide", { id: "sidebar" }]];
  return [
    ["layout.select", { stack: "sidebar-body", child: view }],
    ["layout.show", { id: "sidebar" }],
  ];
}

// Pull requests のバッジ。1 以上の整数のときだけ文字列を返す。
export function prBadge(count) {
  return Number.isInteger(count) && count >= 1 ? String(count) : null;
}

// gh の Review requested の件数（gh.graphql の結果）。ok で件数が数のときだけ件数、それ以外は null（バッジを消す）。
export function reviewCount(r) {
  const count = r?.data?.search?.issueCount;
  return r?.state === "ok" && typeof count === "number" ? count : null;
}

// Agents の点。blocked のエージェントが 1 つ以上いるとき。
export function agentsDot(agents) {
  return agents.some((a) => a.status === "blocked");
}

// machines メニューで name を選んだときの命令。そのマシンのスペースがあれば選び、無ければ作る。
// name === null は This computer（space.new では空文字で指す）。
export function machineCommand(spaces, name) {
  const found = spaces.find((s) => s.machine === name);
  return found ? ["space.select", { id: found.id }] : ["space.new", { machine: name ?? "" }];
}

// keys() の "cmd-shift-p" を表示用にする。mac は ⌃⌥⇧⌘ の順に記号で、それ以外は "Ctrl+Shift+P"（cmd は Ctrl）。
const MAC_MODS = [["ctrl", "⌃"], ["alt", "⌥"], ["shift", "⇧"], ["cmd", "⌘"]];
const PC_MODS = [["ctrl", "Ctrl"], ["cmd", "Ctrl"], ["alt", "Alt"], ["shift", "Shift"]];

export function formatShortcut(keys, mac) {
  if (typeof keys !== "string" || keys === "") return null;
  const parts = keys.split("-");
  const key = parts.pop();
  if (key === "") return null;
  const label = key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1);
  const mods = [...new Set((mac ? MAC_MODS : PC_MODS).filter(([m]) => parts.includes(m)).map(([, s]) => s))];
  return mac ? mods.join("") + label : [...mods, label].join("+");
}

// ids の中で from を to の位置へ動かす命令の引数。index は 1 始まり。動かす必要が無ければ null。
export function dropMove(ids, from, to) {
  if (to == null || from === to) return null;
  const index = ids.indexOf(to);
  if (index < 0 || !ids.includes(from)) return null;
  return { id: from, index: index + 1 };
}

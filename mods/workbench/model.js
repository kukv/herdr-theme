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

// ビュー view のボタンを押したときに実行する命令列。
export function toggleCommands(tree, view) {
  const { open, active, present } = panelState(tree);
  if (!present) return [];
  if (open && active === view) return [["layout.hide", { id: "sidebar" }]];
  return [
    ["layout.select", { stack: "sidebar-body", child: view }],
    ["layout.show", { id: "sidebar" }],
  ];
}

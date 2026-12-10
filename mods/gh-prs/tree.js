import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";
import { fileTree, visibleTreeRows } from "./model.js";

const TREE_WIDTH = 260;
const INDENT = 14;

function treeRow(state, { node, depth }, { idPrefix, onFile, counts }) {
  const t = theme();
  const row = h_flex().id(`${idPrefix}-tree-${node.key}`).h(26).pl(8 + depth * INDENT).pr(10).gap(6).items_center()
    .cursor_pointer().hover((s) => s.bg(t.hover));
  if (node.kind === "dir") {
    const open = !state.collapsed.has(node.key);
    return row
      .on_click((_e, cx) => {
        if (open) state.collapsed.add(node.key);
        else state.collapsed.delete(node.key);
        cx.notify();
      })
      .child(svg(`mods/gh-prs/${open ? "chevron-down" : "chevron-right"}.svg`).flex_none().size(12).text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(node.name));
  }
  const n = counts?.[node.index] ?? 0;
  return row
    .on_click((_e, cx) => onFile(node.index, cx))
    .child(div().flex_none().w(12))
    .child(div().flex_1().min_w(0).truncate().child(node.name))
    .when(n > 0, (el) => el.child(h_flex().flex_none().gap(4).items_center().text_color(t.muted)
      .child(svg("mods/gh-prs/comment.svg").size(12))
      .child(div().child(String(n)))));
}

// diff の左に置く変更ファイルのツリー。state は { collapsed: 閉じたディレクトリの key, hidden: ツリーを隠すか }。
// onFile(index, cx) はファイルの行のクリック（index は files での位置）。counts は files ごとのコメント数（省略すると出さない）
export function renderTree(state, files, { idPrefix, onFile, counts }) {
  const t = theme();
  const rows = visibleTreeRows(fileTree(files), state.collapsed);
  return v_flex().id(`${idPrefix}-tree`).flex_none().w(TREE_WIDTH).h_full().overflow_y_scrollbar().py(6)
    .border_r_1().border_color(t.border)
    .font_family(String(settings().font_family)).text_size(12)
    .children(rows.map((r) => treeRow(state, r, { idPrefix, onFile, counts })));
}

// ツリー全体を隠す・出すアイコン
export function treeToggle(state, idPrefix) {
  const t = theme();
  return h_flex().id(`${idPrefix}-tree-toggle`).flex_none().size(28).rounded(6).items_center().justify_center()
    .cursor_pointer().text_color(t.muted).hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => {
      state.hidden = !state.hidden;
      cx.notify();
    })
    .child(svg("mods/gh-prs/sidebar.svg").size(14));
}

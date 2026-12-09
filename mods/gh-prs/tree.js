import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";
import { fileTree, visibleTreeRows } from "./model.js";

const TREE_WIDTH = 260;
const INDENT = 14;
// 1 フレームの長さ。カードへ飛ぶとき、2 回目のスクロールを次のフレームまで待つ
const FRAME_MS = 16;

function treeRow(state, { node, depth }, { idPrefix, onFile }) {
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
  return row
    .on_click((_e, cx) => onFile(node.index, cx))
    .child(div().flex_none().w(12))
    .child(div().flex_1().min_w(0).truncate().child(node.name))
    .when(node.additions > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`+${node.additions}`)))
    .when(node.deletions > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`−${node.deletions}`)));
}

// diff の左に置く変更ファイルのツリー。state は { collapsed: 閉じたディレクトリの key, hidden: ツリーを隠すか }。
// onFile(index, cx) はファイルの行のクリック（index は files での位置）
export function renderTree(state, files, { idPrefix, onFile }) {
  const t = theme();
  const rows = visibleTreeRows(fileTree(files), state.collapsed);
  return v_flex().id(`${idPrefix}-tree`).flex_none().w(TREE_WIDTH).h_full().overflow_y_scrollbar().py(6)
    .border_r_1().border_color(t.border)
    .font_family(String(settings().font_family)).text_size(12)
    .children(rows.map((r) => treeRow(state, r, { idPrefix, onFile })));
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

// スクロールが終端に着いているか
function atEnd(handle) {
  return handle.offset().y + handle.viewport_size().height >= handle.content_size().height - 1;
}

// handle の付いた領域で、index のカードの見出しが上に来るまでスクロールする（count はカードの数）。
// ScrollHandle.scroll_to_item は最小の移動で見せるだけなので、下にあるカードは下端に揃ってしまう。
// いったん最後のカードまで送り、それが効いてから戻すと、上から近づくので見出しが上に揃う。
// 1 フレームで効いていなければ（位置が変わらず終端でもない）、もう 1 フレームだけ待つ
export function scrollToCard(handle, count, index, cx) {
  const before = handle.offset().y;
  handle.scroll_to_item(count - 1);
  cx.notify();
  const second = (cx, retried) => {
    if (!retried && handle.offset().y === before && !atEnd(handle)) {
      cx.timer.after(FRAME_MS, (cx) => second(cx, true));
      return;
    }
    handle.scroll_to_item(index);
    cx.notify();
  };
  cx.timer.after(FRAME_MS, (cx) => second(cx, false));
}

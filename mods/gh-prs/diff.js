import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, settings, theme } from "herdr";
import { DIFF_ALPHA, tintBg } from "./model.js";

// コメントを付けられる行（hunk 見出しと note は付けられない）
const COMMENTABLE = new Set(["add", "del", "context"]);

function numberCell(n, t) {
  return div().flex_none().w(48).px(8).text_right().text_color(t.muted).child(n === null ? "" : String(n));
}

function lineRow(id, l, i, onLineClick, selected) {
  const t = theme();
  const row = h_flex().items_start().min_w_full();
  if (l.kind === "hunk" || l.kind === "note") {
    return row.when(l.kind === "hunk", (el) => el.bg(t.raised))
      .child(numberCell(null, t)).child(numberCell(null, t)).child(div().flex_none().w(16))
      .child(div().pr(12).whitespace_nowrap().text_color(l.kind === "hunk" ? t.accent : t.muted).child(l.text));
  }
  const sign = { add: t.ansi2, del: t.ansi1 }[l.kind] ?? t.muted;
  const body = l.text.slice(1);
  return row
    .when(l.kind === "add", (el) => el.bg(tintBg(t.ansi2, DIFF_ALPHA)))
    .when(l.kind === "del", (el) => el.bg(tintBg(t.ansi1, DIFF_ALPHA)))
    .when(selected, (el) => el.bg(tintBg(t.accent, 0.3)))
    .when(onLineClick !== undefined && COMMENTABLE.has(l.kind), (el) => el.id(`${id}-line-${i}`).cursor_pointer()
      .on_click((e, cx) => onLineClick(l, i, cx, e)))
    .child(numberCell(l.oldLine, t))
    .child(numberCell(l.newLine, t))
    .child(div().flex_none().w(16).text_color(sign).child(l.text.slice(0, 1) || " "))
    .child(div().pr(12).whitespace_nowrap().text_color(t.foreground).child(body === "" ? " " : body));
}

// diff 1 ファイル分。行は [旧番号][新番号][記号][本文]。長い行は横にスクロールする。
// rowExtra は行の直後に差し込む要素（レビューの入力欄など）、onLineClick はコメントできる行のクリック、
// selected(i) が true の行は選択中の色にする（範囲コメント）
export function renderPatch({ id, lines, hidden, moreUrl, rowExtra, onLineClick, selected }) {
  const t = theme();
  if (lines.length === 0) {
    return div().px(12).py(8).text_size(12).text_color(t.muted).child("No diff to show (binary or too large).");
  }
  // 横にスクロールする行のまとまり。rowExtra の要素はまとまりの外に置き、長い行と一緒に横へ流れないようにする
  const scrolled = (rows, n) => h_flex().id(n === 0 ? id : `${id}-part-${n}`).items_start().overflow_x_scrollbar()
    .bg(t.background).font_family(String(settings().font_family)).text_size(11.5).line_height("18px")
    .child(v_flex().flex_none().min_w_full().children(rows));
  const parts = [];
  let rows = [];
  lines.forEach((l, i) => {
    rows.push(lineRow(id, l, i, onLineClick, selected?.(i) === true));
    const extra = rowExtra?.(l, i) ?? null;
    if (extra !== null) {
      parts.push(scrolled(rows, parts.length), extra);
      rows = [];
    }
  });
  if (rows.length > 0) parts.push(scrolled(rows, parts.length));
  return v_flex()
    .children(parts)
    .when(hidden > 0, (el) => el.child(div().px(12).py(8).text_size(12)
      .child(div().id(`${id}-more`).text_color(t.accent).cursor_pointer()
        .on_click(() => exec("open", [moreUrl]).catch(() => {}))
        .child(`${hidden} more lines — view on GitHub ↗`))));
}

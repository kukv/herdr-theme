import { div, svg } from "gpui-kit";
import { Scrollbar, h_flex, v_flex, v_virtual_list } from "gpui-base";
import { settings, theme } from "herdr";
import { DIFF_ALPHA, scrollStepsForTop, tintBg, topFileIndex } from "./model.js";

// 表示幅を測る前の最初のフレームで使う幅
const DEFAULT_WIDTH = 800;
// ツリーからの移動を 2 回に分けるときの、2 回目までの待ち（1 回目のスクロールが描かれてから）
const STEP_MS = 50;
// タブを描くときの空白（Text はタブを幅なしで描くため。幅の見積もりもタブを 4 文字に数える）
const TAB = "    ";

function expandTabs(text) {
  return text.replaceAll("\t", TAB);
}

function numberCell(n, t) {
  return div().flex_none().w(48).px(8).text_right().text_color(t.muted).child(n === null ? "" : String(n));
}

// diff の 1 行: [旧番号][新番号][記号][本文]。selected は選択中の色、pointer はクリックできる行の印
function lineRow(l, { selected = false, pointer = false } = {}) {
  const t = theme();
  const row = h_flex().items_start().min_w_full();
  if (l.kind === "hunk" || l.kind === "note") {
    return row.when(l.kind === "hunk", (el) => el.bg(t.raised))
      .child(numberCell(null, t)).child(numberCell(null, t)).child(div().flex_none().w(16))
      .child(div().pr(12).whitespace_nowrap().text_color(l.kind === "hunk" ? t.accent : t.muted).child(expandTabs(l.text)));
  }
  const sign = { add: t.ansi2, del: t.ansi1 }[l.kind] ?? t.muted;
  const body = expandTabs(l.text.slice(1));
  return row
    .when(l.kind === "add", (el) => el.bg(tintBg(t.ansi2, DIFF_ALPHA)))
    .when(l.kind === "del", (el) => el.bg(tintBg(t.ansi1, DIFF_ALPHA)))
    .when(selected, (el) => el.bg(tintBg(t.accent, 0.3)))
    .when(pointer, (el) => el.cursor_pointer())
    .child(numberCell(l.oldLine, t))
    .child(numberCell(l.newLine, t))
    .child(div().flex_none().w(16).text_color(sign).child(l.text.slice(0, 1) || " "))
    .child(div().pr(12).whitespace_nowrap().text_color(t.foreground).child(body === "" ? " " : body));
}

function monoLines(el) {
  return el.font_family(String(settings().font_family)).text_size(11.5).line_height("18px");
}

// 数行の diff（Overview の会話のスレッドの hunk）。長い行は横にスクロールする
export function renderPatch({ id, lines }) {
  const t = theme();
  if (lines.length === 0) {
    return div().px(12).py(8).text_size(12).text_color(t.muted).child("No diff to show (binary or too large).");
  }
  return monoLines(h_flex().id(id).items_start().overflow_x_scrollbar().bg(t.background))
    .child(v_flex().flex_none().min_w_full().children(lines.map((l) => lineRow(l))));
}

// ファイルの見出しの行（クリックで開閉）。中身は表示幅に収め、横にスクロールしても背景だけが続く
function fileRow(row, file, width) {
  const t = theme();
  const name = file.previous ? `${file.previous} → ${file.path}` : file.path;
  return h_flex().w_full().h(row.height).bg(t.raised).border_t_1().border_b_1().border_color(t.border).cursor_pointer()
    .child(h_flex().flex_none().w(width).h_full().px(12).gap(8).items_center()
      .child(svg(`mods/gh-prs/${row.open ? "chevron-down" : "chevron-right"}.svg`).flex_none().size(12).text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().font_family(String(settings().font_family)).text_size(12).child(name))
      .child(div().flex_none().text_size(11.5).text_color(t.muted).child(file.status))
      .child(div().flex_none().text_size(11.5).text_color(t.ansi2).child(`+${file.additions}`))
      .child(div().flex_none().text_size(11.5).text_color(t.ansi1).child(`−${file.deletions}`)));
}

// diff の表示幅（list.viewWidth）を返す。測る前は DEFAULT_WIDTH
export function diffViewWidth(list) {
  return list.viewWidth > 0 ? list.viewWidth : DEFAULT_WIDTH;
}

// 変更ファイルの diff を 1 つの仮想リストで描く（コミットのタブとレビューのタブ）。
// list は { viewWidth, shift, handle }（handle は VirtualListScrollHandle）で、表示幅と直前の押下の Shift をここに覚える。
// rows は diffRows の行、width は diff の中身の幅（contentWidth）。長い行は diff 全体の 1 つの横スクロールで読む。
// onClick(row, shift, cx) は行のクリック、onHeader(file, cx) は上端に固定した見出しのクリック、onResize(cx) は表示幅が変わったとき。
// noPatchText は diff のないファイルの文言、renderComment(row, width) は thread / draft の行の中身、
// selected(row) / pointer(row) は行の選択中の色とクリックできる印
export function renderDiffList({ id, list, files, rows, width, onClick, onHeader, onResize, noPatchText, renderComment, selected, pointer }) {
  const t = theme();
  const view = diffViewWidth(list);
  const renderRow = (row) => {
    if (row.kind === "gap") return div().w_full().h(row.height).bg(t.surface);
    if (row.kind === "file") return fileRow(row, files[row.file], view);
    if (row.kind === "notice") {
      return h_flex().w(view).h(row.height).px(12).items_center().text_size(12).text_color(t.muted)
        .child(noPatchText(row));
    }
    if (row.kind === "hunk" || row.kind === "line") {
      return monoLines(lineRow(row.line, { selected: selected?.(row) === true, pointer: pointer?.(row) === true })
        .w_full().h(row.height));
    }
    return div().w(view).h(row.height).overflow_hidden().child(renderComment(row, view));
  };
  const listId = `${id}-rows`;
  // 上端にあるファイルの見出しを、リストの上に重ねて固定する（横スクロールの外なので横に流れない）
  const top = topFileIndex(rows, list.handle.offset().y);
  const topRow = top === null ? null : rows.find((r) => r.key === `f:${top}`);
  return div().id(id).relative().flex_1().min_w(0).h_full().bg(t.background)
    .on_size_change((size, cx) => {
      const w = Math.floor(size.width / (Number(settings().zoom) || 1));
      if (w === list.viewWidth) return;
      list.viewWidth = w;
      onResize(cx);
      cx.notify();
    })
    // on_item_click には修飾キーが来ないので、押下の時点の Shift を覚えておく
    .on_mouse_down("left", (e) => {
      list.shift = e.modifiers.shift;
    })
    // 固定の見出しで押して外で離したときも、次の行のクリックを止めないよう戻す
    .on_mouse_up("left", (_e, cx) => {
      if (list.stickyPress) cx.timer.after(STEP_MS, () => {
        list.stickyPress = false;
      });
    })
    // スクロールの位置を知らせるイベントはないので、ホイールとスクロールバーのドラッグで描き直して固定の見出しを合わせる
    .on_scroll_wheel((_e, cx) => cx.notify())
    .on_mouse_move((e, cx) => {
      if (e.pressed_button === "left") cx.notify();
    })
    .child(h_flex().id(`${id}-x`).size_full().overflow_x_scrollbar()
      .child(v_flex().relative().flex_none().w(width).h_full()
        .child(v_virtual_list(listId, rows.length, rows.map((r) => r.height), (i) => rows[i].key,
          (range) => rows.slice(range.start, range.end).map(renderRow))
          .track_scroll(list.handle)
          .on_item_click((key, cx) => {
            // 固定の見出しのクリックが下の行にも届いたときは、行のクリックとして扱わない
            if (list.stickyPress) return;
            const row = rows.find((r) => r.key === key);
            if (row) onClick(row, list.shift === true, cx);
          })
          .size_full())))
    .when(topRow !== null, (el) => el.child(div().id(`${id}-sticky`).absolute().top(0).left(0).w(view)
      .on_mouse_down("left", () => {
        list.stickyPress = true;
      })
      .on_click((_e, cx) => {
        onHeader(topRow.file, cx);
        // 同じクリックで行の on_item_click が先でも後でも無視できるよう、少し待ってから戻す
        cx.timer.after(STEP_MS, () => {
          list.stickyPress = false;
        });
      })
      .child(fileRow(topRow, files[topRow.file], view))))
    // 縦のスクロールバーは横スクロールの外に置き、横に流しても見えるようにする。
    // リストの箱は中身の幅で広く、そこから表示の大きさを取ると画面の外に出るので、バーの箱から取る
    .child(Scrollbar.vertical(listId).viewport_from_layout().absolute().inset_0());
}

// ファイル index の見出しの行が仮想リストの上端に来るまでスクロールする（rows は次のフレームで描く行）。
// 1 回で揃えられないときは、次のフレームでもう 1 回動かす（scrollStepsForTop）
export function scrollToFile(list, rows, index, cx) {
  const h = list.handle;
  const i = rows.findIndex((r) => r.key === `f:${index}`);
  const [first, second] = scrollStepsForTop(rows.map((r) => r.height), i, h.offset().y, h.viewport_size().height);
  h.scroll_to_item(first, "top");
  // 動かしたあとの位置で固定の見出しを描き直す（scroll_to_item は次のレイアウトで効くため、少し待つ）
  cx.timer.after(STEP_MS, (cx) => {
    if (second !== undefined) h.scroll_to_item(second, "top");
    cx.notify();
    if (second !== undefined) cx.timer.after(STEP_MS, (cx) => cx.notify());
  });
}

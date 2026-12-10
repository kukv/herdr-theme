import { div, svg } from "gpui-kit";
import { Input, TextView, h_flex, v_flex } from "gpui-base";
import { panes, run, spaces, theme } from "herdr";
import {
  detailTabName, detailTabProps, findDetailTab, matchRepos, repoCounts, repoOptions, splitDetails, tintBg, updatedLabel,
} from "./model.js";

function markdownText(id, text) {
  return TextView.markdown(id, text).selectable(true).text_size(13).line_height("21px");
}

// Markdown の本文。<details> は「▸ summary」の行にたたみ、押すと開閉する。
// toggled は <details open> の初期状態から切り替えたものの id の Set
export function markdownView(id, text, toggled) {
  const t = theme();
  const segs = splitDetails(text);
  if (!segs.some((s) => s.type === "details")) return markdownText(id, text);
  return v_flex().gap(8).children(segs.map((s, i) => {
    const key = `${id}-${i}`;
    if (s.type === "md") return markdownText(key, s.text);
    const shown = s.open !== toggled.has(key);
    const row = h_flex().id(`${key}-summary`).gap(6).items_center().cursor_pointer().text_size(13)
      .hover((st) => st.opacity(0.85))
      .on_click((_e, cx) => {
        if (toggled.has(key)) toggled.delete(key);
        else toggled.add(key);
        cx.notify();
      })
      .child(div().flex_none().w(12).text_color(t.muted).child(shown ? "▾" : "▸"))
      .child(div().min_w(0).child(s.summary));
    return v_flex().gap(6).child(row)
      .when(shown, (el) => el.child(div().ml(5).pl(12).border_l_1().border_color(t.border)
        .child(markdownView(key, s.body, toggled))));
  }));
}

// タブの件数のタグ (角丸 4 の四角)
export function countTag(text, active) {
  const t = theme();
  return div().flex_none().px(5).rounded(4).text_size(11).line_height("16px")
    .bg(active ? t.selected : t.raised).text_color(active ? t.foreground : t.muted)
    .child(text);
}

// 文字のボタン。kind は outline / primary / ghost / danger。disabled のときはクリックを無視する。
// 高さ 32 のボタンは角丸 8
export function button(id, label, { onClick, disabled = false, kind = "outline", grow = false, h = 30, px = 12, rounded = h >= 32 ? 8 : 7 } = {}) {
  const t = theme();
  const look = {
    outline: (el) => el.border_1().border_color(t.input).text_color(t.foreground),
    primary: (el) => el.bg(t.solid).text_color(t.solid_foreground),
    ghost: (el) => el.text_color(t.muted),
    danger: (el) => el.border_1().border_color(tintBg(t.ansi1, 0.5)).bg(tintBg(t.ansi1, 0.1)).text_color(t.ansi1),
  }[kind];
  return look(h_flex().id(id).flex_none().h(h).px(px).rounded(rounded).items_center().justify_center()
    .text_size(12))
    .when(grow, (el) => el.flex_1())
    .when(disabled, (el) => el.opacity(0.5))
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)))
    .disabled(disabled)
    .on_click((e, cx) => { if (!disabled && onClick) onClick(e, cx); })
    .child(label);
}

function iconButton(id, icon, onClick, spinning = false) {
  const t = theme();
  const s = svg(icon).size(14);
  return h_flex().id(id).flex_none().size(28).rounded(6).items_center().justify_center()
    .cursor_pointer().text_color(t.muted).hover((st) => st.bg(t.hover))
    .on_click(onClick)
    .child(spinning ? s.spin(900) : s);
}

// フィルターを閉じる。検索欄の文字も消す
export function closeRepoMenu(view) {
  view.menuOpen = false;
  view.repoSearch?.set_value("");
}

// パネルのヘッダ: アイコン、タイトル、最終取得の時刻、Refresh、Close (パネルを閉じる)
export function panelHeader(view, { mod, icon, title }) {
  const t = theme();
  return h_flex().flex_none().h(42).pl(14).pr(10).gap(8).items_center()
    .border_b_1().border_color(t.border)
    .child(svg(`mods/${mod}/${icon}`).size(16).text_color(t.muted))
    .child(div().font_medium().child(title))
    .child(div().flex_1())
    .when(view.updatedAt != null, (el) => el.child(div().text_size(11).text_color(t.muted)
      .child(updatedLabel(view.updatedAt, Date.now()))))
    .child(iconButton(`${mod}-refresh`, `mods/${mod}/refresh.svg`,
      (_e, cx) => view.refresh(cx), view.loading))
    .child(iconButton(`${mod}-close`, `mods/${mod}/close.svg`,
      () => run("layout.hide", { id: "sidebar" })));
}

function repoChip(view, mod) {
  const t = theme();
  const repo = view.state.repo;
  const open = view.menuOpen;
  return h_flex().id(`${mod}-repo`).flex_none().h(26).px(9).gap(5).rounded(7).items_center()
    .cursor_pointer().text_size(12).border_1()
    .border_color(open ? t.accent : repo ? t.input : t.border)
    .when(repo !== null, (el) => el.bg(t.raised))
    .on_click((_e, cx) => {
      if (view.menuOpen) closeRepoMenu(view);
      else if (view.state.phase === "ready" && view.state.lists !== null) view.menuOpen = true;
      cx.notify();
    })
    .child(div().text_color(t.muted).child("Repository"))
    .child(div().max_w(140).truncate().child(repo === null ? "All" : repo.split("/")[1]))
    .child(svg(`mods/${mod}/chevron-down.svg`).flex_none().size(10).text_color(t.foreground));
}

// タブの下のフィルターの行: チップと、フィルター中だけ出る Clear
export function filterRow(view, mod) {
  const t = theme();
  return h_flex().flex_none().px(14).py(8).gap(6).items_center()
    .border_b_1().border_color(t.border)
    .child(repoChip(view, mod))
    .child(div().flex_1())
    .when(view.state.repo !== null, (el) => el.child(
      h_flex().id(`${mod}-clear`).flex_none().h(24).px(6).items_center().cursor_pointer()
        .text_size(12).text_color(t.muted)
        .on_click((_e, cx) => { view.state.repo = null; closeRepoMenu(view); cx.notify(); })
        .child("Clear")));
}

function menuItem(view, mod, label, value, count) {
  const t = theme();
  const on = view.state.repo === value;
  return h_flex().id(`${mod}-repo-${value ?? "*"}`).flex_none().w_full().h(30).px(8).gap(6).rounded(6)
    .items_center().cursor_pointer().text_size(12.5)
    .when(on, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      view.state.repo = value;
      closeRepoMenu(view);
      cx.notify();
    })
    .child(div().flex_none().w(14).child(on ? "✓" : ""))
    .child(div().flex_1().min_w(0).truncate().child(label))
    .child(div().flex_none().text_size(11).text_color(t.muted).child(count));
}

// リポジトリのフィルター: 一覧の上に重なるポップオーバー。パネルのルートの最後の子に置く
export function repoPopover(view, mod) {
  const t = theme();
  const lists = view.state.lists;
  const counts = repoCounts(lists);
  const options = matchRepos(repoOptions(lists), view.repoSearch.value());
  // max_h では縦にスクロールしないので、項目が収まらないときだけ高さを決める (項目 30 + 上下の余白 4)
  const tall = (options.length + 1) * 30 + 8 > 320;
  return v_flex().id(`${mod}-repo-menu`).absolute().top(122).left(14).w(250)
    .bg(t.popover).border_1().border_color(t.input).rounded(9).shadow_lg().overflow_hidden()
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => cx.stop_propagation())
    .child(div().p(8).border_b_1().border_color(t.input)
      .child(Input.new(view.repoSearch).h(28).px(8).rounded(6).border_1().border_color(t.input)
        .text_size(12)))
    .child(v_flex().id(`${mod}-repo-options`).when(tall, (el) => el.h(320)).overflow_y_scrollbar().p(4)
      .child(menuItem(view, mod, "All repositories", null, ""))
      .children(options.map((o) => menuItem(view, mod, o, o, String(counts[o])))));
}

// PR / Issue の詳細をメインのタブで開く。同じタブがあれば（別のスペースでも）そのタブを選ぶ
export function openDetailTab(mod, repo, number) {
  const name = detailTabName(repo, number);
  const found = findDetailTab(spaces(), panes(), name, mod);
  if (found) {
    run("space.select", { id: found.spaceId });
    run("tab.select", { id: found.tabId });
  } else {
    run("tab.new", { name, mod, props: detailTabProps(repo, number) });
  }
}

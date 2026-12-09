import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";
import { PR_TABS, checkBadge, filterByRepo, relativeTime, rowBadge, tabCounts, tintBg } from "./model.js";
import { closeRepoMenu, countTag, filterRow, panelHeader, repoPopover } from "./ui.js";

function tabBar(view) {
  const t = theme();
  const { lists, repo, tab } = view.state;
  const counts = lists ? tabCounts(lists, repo) : {};
  return h_flex().flex_none().gap(18).px(14).border_b_1().border_color(t.border).children(
    PR_TABS.map((pt) => {
      const active = pt.key === tab;
      const count = lists ? String(counts[pt.key]) + (lists[pt.key].truncated ? "+" : "") : null;
      return h_flex().id(`gh-prs-tab-${pt.key}`).h(38).px(1).gap(6).items_center().cursor_pointer()
        .text_size(12.5).border_b(2).border_color(active ? t.foreground : t.surface)
        .text_color(active ? t.foreground : t.muted)
        .on_click((_e, cx) => { view.state.tab = pt.key; closeRepoMenu(view); cx.notify(); })
        .child(pt.label)
        .when(count !== null, (el) => el.child(countTag(count, active)));
    }));
}

// 2 行目のバッジ (角丸 4、色を薄めた bg)
function badge(b) {
  const t = theme();
  const [fg, bg] = {
    ok: [t.ansi2, tintBg(t.ansi2, 0.12)],
    warn: [t.ansi3, tintBg(t.ansi3, 0.12)],
    mute: [t.muted, t.raised],
  }[b.tone];
  return div().flex_none().ml(2).px(6).rounded(4).text_size(11).line_height("16px")
    .bg(bg).text_color(fg).child(b.text);
}

function row(view, r, tab, now) {
  const t = theme();
  const b = rowBadge(r, tab);
  const chk = checkBadge(r.checkSummary);
  return h_flex().id(`gh-prs-row-${r.repo}#${r.number}`).flex_none().w_full().gap(10).items_start()
    .px(14).py(11).border_b_1().border_color(t.border)
    .cursor_pointer().hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => view.openDetail(r.repo, r.number, cx))
    .child(div().flex_none().pt(1)
      .child(svg("mods/gh-prs/pr.svg").size(16).text_color(r.isDraft ? t.muted : t.ansi2)))
    .child(v_flex().flex_1().min_w(0).gap(5)
      .child(div().min_w(0).text_size(13).line_height("18.2px").truncate().child(r.title))
      .child(h_flex().min_w(0).overflow_hidden().gap(6).items_center().text_size(11.5).text_color(t.muted)
        .child(div().flex_none().child(`#${r.number}`))
        .child(div().flex_none().child("·"))
        .child(div().min_w(0).truncate().child(r.repo))
        .when(b !== null, (el) => el.child(badge(b)))))
    .child(v_flex().flex_none().items_end().gap(5).text_size(11.5)
      .child(h_flex().gap(8).items_center()
        .child(h_flex().gap(4).items_center().text_color(t.muted)
          .child(svg("mods/gh-prs/comment.svg").size(12)).child(String(r.commentCount)))
        .when(chk !== null, (el) => el.child(div().text_color(
          { failure: t.ansi1, pending: t.ansi3, success: t.ansi2 }[chk?.tone]).child(chk?.text))))
      .child(div().text_color(t.muted).child(relativeTime(r.updatedAt, now))));
}

function message(lines) {
  const t = theme();
  return v_flex().flex_1().px(14).py(24).gap(8).text_size(12).text_color(t.muted).children(lines);
}

function body(view) {
  const t = theme();
  const s = view.state;
  if (s.phase === "loading") {
    return message([h_flex().gap(6)
      .child(div().frames(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], 90))
      .child("Loading pull requests…")]);
  }
  if (s.phase === "not-found") {
    return message([
      div().text_color(t.foreground).child("gh was not found."),
      div().child("Searched:"),
      v_flex().gap(2).font_family(String(settings().font_family)).children(
        (s.searched ?? []).map((p) => div().child(p))),
      div().child("Install the GitHub CLI and press refresh."),
    ]);
  }
  if (s.phase === "not-logged-in") {
    return message([
      div().text_color(t.foreground).child("gh is not logged in."),
      h_flex().gap(4).child("Run").child(div().font_family(String(settings().font_family))
        .text_color(t.foreground).child("gh auth login")).child("in a terminal, then refresh."),
    ]);
  }
  if (s.phase === "error") {
    return message([
      div().text_color(t.foreground).child("Could not load pull requests."),
      div().child(s.message || "Unknown error"),
      h_flex().child(h_flex().id("gh-prs-retry").h(28).px(12).rounded(7).items_center()
        .border_1().border_color(t.input).text_color(t.foreground).cursor_pointer()
        .hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => view.refresh(cx)).child("Retry")),
    ]);
  }
  const rows = filterByRepo(s.lists[s.tab].rows, s.repo);
  if (rows.length === 0) return message([div().child("No pull requests match these filters.")]);
  const now = Date.now();
  return v_flex().id("gh-prs-rows").flex_1().min_h(0).overflow_y_scrollbar()
    .children(rows.map((r) => row(view, r, s.tab, now)));
}

// パネル: ヘッダ、タブ、フィルターの行、一覧。フィルターを開いているときは一覧の上にポップオーバーを重ねる
export function renderList(view, cx) {
  const t = theme();
  const s = view.state;
  const showMenu = view.menuOpen && s.phase === "ready" && s.lists !== null;
  return v_flex().relative().size_full().bg(t.surface).text_size(13).text_color(t.foreground)
    .child(panelHeader(view, { mod: "gh-prs", icon: "pr.svg", title: "Pull requests" }))
    .child(tabBar(view))
    .child(filterRow(view, "gh-prs"))
    .child(body(view))
    .when(showMenu, (el) => el.child(repoPopover(view, "gh-prs")));
}

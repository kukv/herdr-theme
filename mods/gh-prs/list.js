import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";
import { PR_TABS, filterByRepo, relativeTime, tabCounts } from "./model.js";
import { closeRepoMenu, countTag, filterRow, panelHeader, pill, repoPopover } from "./ui.js";

function tabBar(view) {
  const t = theme();
  const { lists, repo, tab } = view.state;
  const counts = lists ? tabCounts(lists, repo) : {};
  return h_flex().flex_none().gap(18).px(14).border_b_1().border_color(t.border).children(
    PR_TABS.map((pt) => {
      const active = pt.key === tab;
      const count = lists ? String(counts[pt.key]) + (lists[pt.key].truncated ? "+" : "") : null;
      return h_flex().id(`gh-prs-tab-${pt.key}`).h(38).gap(6).items_center().cursor_pointer()
        .text_size(12.5).border_b(2).border_color(active ? t.foreground : t.surface)
        .text_color(active ? t.foreground : t.muted)
        .on_click((_e, cx) => { view.state.tab = pt.key; closeRepoMenu(view); cx.notify(); })
        .child(pt.label)
        .when(count !== null, (el) => el.child(countTag(count, active)));
    }));
}

function checkDot(checks) {
  const t = theme();
  const color = { success: t.ansi2, failure: t.ansi1, pending: t.ansi3 }[checks];
  return div().flex_none().size(7).rounded_full().bg(color);
}

function row(view, r, now) {
  const t = theme();
  return h_flex().id(`gh-prs-row-${r.repo}#${r.number}`).flex_none().w_full().gap(10).items_start()
    .px(14).py(11).border_b_1().border_color(t.border)
    .cursor_pointer().hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => view.openDetail(r.repo, r.number, cx))
    .child(svg("mods/gh-prs/pr.svg").flex_none().size(16).text_color(r.isDraft ? t.dim : t.ansi2))
    .child(v_flex().flex_1().min_w(0).gap(5)
      .child(h_flex().gap(6).items_center().min_w(0)
        .when(r.isDraft, (el) => el.child(pill("Draft", t.raised, t.muted)))
        .child(div().flex_1().min_w(0).truncate().child(r.title)))
      .child(h_flex().gap(6).items_center().text_size(11.5).text_color(t.muted)
        .child(div().truncate().child(`${r.repo}#${r.number}`))
        .child(div().flex_none().child("·"))
        .child(div().flex_none().child(relativeTime(r.updatedAt, now)))
        .when(r.checks !== null, (el) => el.child(checkDot(r.checks)))));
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
    .children(rows.map((r) => row(view, r, now)));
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

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";
import {
  LIST_QUERY, PR_TABS, filterByRepo, mergePages, parseSearchPage, relativeTime,
  repoOptions, searchQuery, tabCounts,
} from "./model.js";
import { pill } from "./ui.js";

const MAX_PAGES = 5;

// 1 タブ分をページ送りで取る。最大 5 ページ (500 件)
async function fetchTab(gh, qualifier) {
  const pages = [];
  let after = null;
  do {
    // graphqlArgs は null を文字列 "null" にするので、最初のページでは after を渡さない
    const vars = { q: searchQuery(qualifier) };
    if (after !== null) vars.after = after;
    const r = await gh.graphql(LIST_QUERY, vars);
    if (r.state !== "ok") return r;
    const page = parseSearchPage(r.data);
    pages.push(page);
    after = page.next;
  } while (after !== null && pages.length < MAX_PAGES);
  return { state: "ok", list: mergePages(pages) };
}

// 全タブを順に取る。1 タブでも失敗したら、その結果をそのまま返す
export async function fetchLists(gh) {
  const lists = {};
  for (const tab of PR_TABS) {
    const r = await fetchTab(gh, tab.qualifier);
    if (r.state !== "ok") return r;
    lists[tab.key] = r.list;
  }
  return { state: "ok", lists };
}

function iconButton(id, icon, onClick, spinning) {
  const t = theme();
  const s = svg(icon).size(14);
  return h_flex().id(id).flex_none().size(28).rounded(6).items_center().justify_center()
    .cursor_pointer().text_color(t.muted).hover((st) => st.bg(t.hover))
    .on_click(onClick)
    .child(spinning ? s.spin(900) : s);
}

function repoChip(view) {
  const t = theme();
  const repo = view.state.repo;
  const open = view.menuOpen;
  return h_flex().id("gh-prs-repo").flex_none().h(26).px(9).gap(5).rounded(7).items_center()
    .cursor_pointer().text_size(12).border_1()
    .border_color(open ? t.accent : repo ? t.input : t.border)
    .when(repo !== null, (el) => el.bg(t.raised))
    .on_click((_e, cx) => { view.menuOpen = !view.menuOpen; cx.notify(); })
    .child(div().text_color(t.muted).child("Repository"))
    .child(div().max_w(140).truncate().child(repo === null ? "All" : repo.split("/")[1]))
    .child(div().text_color(t.muted).text_size(10).child("▾"));
}

function header(view, cx) {
  const t = theme();
  return h_flex().flex_none().h(42).pl(14).pr(10).gap(8).items_center()
    .border_b_1().border_color(t.border)
    .child(svg("mods/gh-prs/pr.svg").size(16).text_color(t.muted))
    .child(div().font_medium().child("Pull requests"))
    .child(div().flex_1())
    .when(view.state.phase === "ready", (el) => el.child(repoChip(view)))
    .child(iconButton("gh-prs-refresh", "mods/gh-prs/refresh.svg",
      (_e, cx) => view.refresh(cx), view.loading));
}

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
        .on_click((_e, cx) => { view.state.tab = pt.key; cx.notify(); })
        .child(pt.label)
        .when(count !== null, (el) => el.child(
          pill(count, active ? t.selected : t.raised, active ? t.foreground : t.muted)));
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
  if (rows.length === 0) return message([div().child("No pull requests.")]);
  const now = Date.now();
  return v_flex().id("gh-prs-rows").flex_1().min_h(0).overflow_y_scrollbar()
    .children(rows.map((r) => row(view, r, now)));
}

function menuItem(view, label, value) {
  const t = theme();
  const on = view.state.repo === value;
  return h_flex().id(`gh-prs-repo-${value ?? "*"}`).flex_none().h(30).px(8).gap(6).rounded(6)
    .items_center().cursor_pointer().text_size(12.5)
    .when(on, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => { view.state.repo = value; view.menuOpen = false; cx.notify(); })
    .child(div().flex_none().w(14).child(on ? "✓" : ""))
    .child(div().flex_1().min_w(0).truncate().child(label));
}

function repoMenu(view) {
  const options = repoOptions(view.state.lists);
  return v_flex().id("gh-prs-repo-menu").flex_1().min_h(0).overflow_y_scrollbar().p(6)
    .child(menuItem(view, "All", null))
    .children(options.map((o) => menuItem(view, o, o)));
}

function detailPlaceholder(view) {
  const t = theme();
  const d = view.state.detail;
  return v_flex().flex_1()
    .child(h_flex().flex_none().h(38).px(10).gap(8).items_center().border_b_1().border_color(t.border)
      .child(h_flex().id("gh-prs-back").h(26).px(8).rounded(6).items_center().cursor_pointer()
        .text_color(t.muted).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { view.state.detail = null; cx.notify(); })
        .child("←"))
      .child(div().text_size(12).text_color(t.muted).child(`${d.repo}#${d.number}`)));
}

// パネル: ヘッダ、タブ、一覧 (フィルターを開いているときは候補の一覧、または詳細)
export function renderList(view, cx) {
  const t = theme();
  const s = view.state;
  const showMenu = view.menuOpen && s.detail === null && s.phase === "ready" && s.lists !== null;
  return v_flex().size_full().bg(t.surface).text_size(13).text_color(t.foreground)
    .child(header(view, cx))
    .when(s.detail !== null, (el) => el.child(detailPlaceholder(view)))
    .when(s.detail === null && showMenu, (el) => el.child(repoMenu(view)))
    .when(s.detail === null && !showMenu, (el) => el.child(tabBar(view)).child(body(view)));
}

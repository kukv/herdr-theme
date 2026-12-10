import { div } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { agents, checking, home, run, spaces, theme, window } from "herdr";
import { agentTitle, ageLabel, groupAgents } from "./agents-model.js";
import { displayName } from "./spaces-model.js";
import { programIcon, statusMark } from "./tabs.js";

const SORT_KEY = "agents.sort";
const TICK = 60_000;
const LABELS = { space: "By space", priority: "By priority" };
const NEXT = { space: "priority", priority: "space" };

export function initAgents(view, cx) {
  view.agentScroll = ScrollHandle.new();
  const stored = localStorage.getItem(SORT_KEY);
  view.sort = stored === "priority" ? "priority" : "space";
  if (checking()) return;
  // 経過時間の表示を進める。
  cx.timer.every(TICK, (cx) => {
    if (window()?.visible !== false) cx.notify();
  });
}

function sortButton(view, t) {
  const label = LABELS[view.sort];
  return div().id("agents-sort").flex_none().h(24).px(8).flex().items_center()
    .rounded(6).cursor_pointer().text_size(12).text_color(t.muted)
    .hover((s) => s.bg(t.hover))
    .tooltip("Change grouping").accessibility_label(`Grouping: ${label}`)
    .on_click((_e, cx) => {
      view.sort = NEXT[view.sort];
      if (!checking()) localStorage.setItem(SORT_KEY, view.sort);
      cx.notify();
    })
    .child(label);
}

function agentRow(a, now, t) {
  const title = agentTitle(a);
  const age = ageLabel(a.since, now);
  const mark = statusMark(a.status, t);
  const icon = programIcon(a, t.foreground);
  return h_flex().id(`agent-${a.address}`).flex_none().h(32).px(8).gap(8).items_center()
    .rounded(6).cursor_pointer().text_size(13).text_color(t.foreground)
    .hover((s) => s.bg(t.hover))
    .accessibility_label(title)
    .on_click(() => run("pane.focus", { pane: a.pane }))
    .when(icon, (el) => el.child(icon))
    .child(div().flex_1().min_w(0).truncate().child(title))
    .when(age !== "", (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child(age)))
    .when(mark, (el) => el.child(mark));
}

export function renderAgents(view, _cx) {
  const t = theme();
  const list = agents();
  const now = Date.now();
  const blocked = list.filter((a) => a.status === "blocked").length;

  const body = v_flex().id("agents-list").flex_1().min_h(0).px(6).pb(6).gap(1)
    .overflow_y_scroll().track_scroll(view.agentScroll);
  if (list.length === 0) {
    body.child(div().px(8).py(6).text_size(12).line_height("16px").text_color(t.dim)
      .child("Agents show up here once they report their status."));
  }
  // 見出しの名前は Spaces 一覧と同じく、作ったときのディレクトリ名で出す。
  const spaceById = new Map(spaces().map((s) => [s.id, s]));
  for (const g of groupAgents(list, view.sort)) {
    if (g.space !== null) {
      const space = spaceById.get(g.space);
      const name = space ? displayName(space, home()) : g.name;
      body.child(div().flex_none().px(8).pt(8).pb(2).text_size(11.5).text_color(t.dim).truncate().child(name));
    }
    for (const a of g.rows) body.child(agentRow(a, now, t));
  }

  return v_flex().size_full().bg(t.chrome)
    .child(h_flex().flex_none().h(40).pl(14).pr(8).gap(8).items_center()
      .child(div().text_size(13).font_medium().text_color(t.foreground).child("Agents"))
      .child(div().text_size(12).text_color(t.dim).child(String(list.length)))
      .when(blocked > 0, (el) => el.child(div().text_size(12).text_color(t.blocked)
        .child(blocked === 1 ? "1 needs you" : `${blocked} need you`)))
      .child(div().flex_1())
      .child(sortButton(view, t)))
    .child(body);
}

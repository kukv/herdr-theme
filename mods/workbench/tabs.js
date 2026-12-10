import { div, image, svg } from "gpui-kit";
import { ScrollHandle, h_flex } from "gpui-base";
import { keys, layout, openOverlay, panes, run, spaces, theme, window } from "herdr";
import { dropMove, formatShortcut, panelState, tabsStart, toggleCommands } from "./model.js";
import { tabLabel } from "./tabs-model.js";

const SPINNER = "mods/workspace-chrome/spinner.svg";
const icon = (file, size, color) => svg(`mods/workbench/${file}`).size(size).text_color(color);

export function initTop(view) {
  view.tabScroll = ScrollHandle.new();
  view.pressedTab = null;
  view.shownTab = null;
}

// 帯は window_drag なので、自前の部品は押下を止めて窓が動かないようにする。
const stopPress = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

function searchBox(t) {
  const binding = keys().find((k) => k.section === "global" && k.action === "app.palette");
  const shortcut = formatShortcut(binding?.keys, window()?.platform === "macos");
  return stopPress(h_flex().id("top-search").flex_none().w(210).h(28).px(8).gap(6).items_center()
    .rounded(6).bg(t.input).border_1().border_color(t.border).cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .accessibility_label("Search or run")
    .on_click(() => run("app.palette"))
    .child(icon("search.svg", 14, t.muted))
    .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.muted).child("Search or run"))
    .when(shortcut, (el) => el.child(div().flex_none().text_size(12).text_color(t.dim).child(shortcut))));
}

export function programIcon(pane, color) {
  const p = pane?.program;
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(14).text_color(color) : image(p.icon).size(14);
}

export function statusMark(status, t) {
  if (status === "working") return svg(SPINNER).size(12).text_color(t.working).spin(900);
  if (status === "blocked" || status === "done") return div().flex_none().size(6).rounded(3).bg(t[status]);
  return null;
}

// 閉じるボタンの押下はタブに届かないので、押していたタブの記憶はここで消す（離したときに並べ替えないように）。
function closeButton(view, tab, t) {
  return div().id(`tab-close-${tab.id}`).flex_none().size(20).flex().items_center().justify_center()
    .rounded(5).cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .tooltip("Close tab").accessibility_label("Close tab")
    .on_mouse_down("left", (_e, cx) => {
      view.pressedTab = null;
      cx.stop_propagation();
    })
    .on_click((_e, cx) => {
      cx.stop_propagation();
      run("tab.close", { id: tab.id });
    })
    .child(icon("close.svg", 12, t.muted));
}

function tabItem(view, tab, space, ids, tabPanes, t) {
  const selected = tab.active;
  const color = selected ? t.foreground : t.muted;
  const label = tabLabel(tab, tabPanes[0]);
  const shown = tabPanes.find((p) => p.program?.agent) ?? tabPanes[0];
  const programEl = programIcon(shown, color);
  const statusEl = statusMark(tab.status, t);
  return h_flex().id(`tab-${tab.id}`).flex_none().h(30).max_w(220).pl(10).pr(selected ? 5 : 10).gap(6)
    .items_center().rounded(8).cursor_pointer().text_size(13).text_color(color)
    .when(selected, (el) => el.bg(t.background).font_medium())
    .when(!selected, (el) => el.hover((s) => s.bg(t.hover)))
    .accessibility_label(label)
    .on_mouse_down("left", (_e, cx) => {
      view.pressedTab = tab.id;
      cx.stop_propagation();
    })
    .on_mouse_up("left", () => {
      const move = dropMove(ids, view.pressedTab, tab.id);
      view.pressedTab = null;
      if (move) run("tab.move", move);
    })
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: tab.id, space: space.id } } });
    })
    .on_click((e) => run(e.click_count === 2 ? "tab.rename" : "tab.select", { id: tab.id }))
    .when(programEl, (el) => el.child(programEl))
    .child(div().min_w(0).truncate().child(label))
    .when(statusEl, (el) => el.child(statusEl))
    .when(selected, (el) => el.child(closeButton(view, tab, t)));
}

function newButton(t) {
  return stopPress(div().id("top-new").flex_none().size(28).flex().items_center().justify_center()
    .rounded(6).cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .tooltip("New tab").accessibility_label("New tab")
    .on_click(() => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))
    .child(icon("plus.svg", 16, t.muted)));
}

function panelButton(name, label, state, t) {
  const selected = state.open && state.active === name;
  return stopPress(div().id(`top-${name}`).flex_none().h(28).px(10).flex().items_center()
    .rounded(6).cursor_pointer().text_size(13).text_color(selected ? t.foreground : t.muted)
    .when(selected, (el) => el.bg(t.selected))
    .hover((s) => s.bg(selected ? t.selected : t.hover))
    .accessibility_label(label)
    .on_click(() => {
      for (const [cmd, args] of toggleCommands(layout(), name)) run(cmd, args);
    })
    .child(label));
}

export function renderTop(view, _cx) {
  const t = theme();
  const space = spaces().find((s) => s.active);
  const all = space?.tabs ?? [];
  // tab.move の index はスペースの中の位置なので、隠したタブも含めて数える。
  const ids = all.map((tab) => tab.id);
  const shown = all.filter((tab) => !tab.settled);
  const everyPane = panes();

  // 押したタブを覚えるのは次の押下まで。タブ以外を押したら忘れる（タブは押下を止めるので、ここには来ない）。
  const forget = () => {
    view.pressedTab = null;
  };
  const strip = h_flex().id("top-tabs").min_w(0).h_full().gap(2).items_center()
    .overflow_x_scroll().track_scroll(view.tabScroll)
    .on_mouse_down("left", forget)
    .on_mouse_down_out(forget);
  for (const tab of shown) {
    strip.child(tabItem(view, tab, space, ids, everyPane.filter((p) => p.tab === tab.id), t));
  }

  const activeIndex = shown.findIndex((tab) => tab.active);
  const activeId = activeIndex >= 0 ? shown[activeIndex].id : null;
  if (activeId !== view.shownTab) {
    view.shownTab = activeId;
    if (activeIndex >= 0) view.tabScroll.scroll_to_item(activeIndex);
  }

  const tree = layout();
  const state = panelState(tree);
  // 検索ボックスの区画をタブの開始位置までのばす（後ろの gap 8 の分だけ短く）。
  const lead = h_flex().flex_none().w(tabsStart(tree) - 8).pl(76).items_center().child(searchBox(t));
  return h_flex().size_full().h(46).pr(10).gap(8).items_center().bg(t.chrome)
    .child(lead)
    .child(strip)
    .child(newButton(t))
    .child(div().flex_1())
    .child(panelButton("files", "Files", state, t))
    .child(panelButton("changes", "Changes", state, t));
}

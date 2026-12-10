import { div, svg } from "gpui-kit";
import { Input, InputState, ScrollHandle, h_flex, v_flex } from "gpui-base";
import {
  agents, checking, closeOverlay, exec, layoutOptions, openOverlay, panes, props, run, setShared, shared,
  spaces, theme, window,
} from "herdr";
import { makeGit } from "./git.js";
import { dropMove } from "./model.js";
import { gitFolder, gitTail, gitWatch, needsRefresh, spaceMark } from "./spaces-model.js";

const GIT_INTERVAL = 60_000;
const COLORS = [
  ["ansi1", "Red"], ["ansi2", "Green"], ["ansi3", "Yellow"],
  ["ansi4", "Blue"], ["ansi5", "Magenta"], ["ansi6", "Cyan"],
];

const icon = (file, size, color) => svg(`mods/workbench/${file}`).size(size).text_color(color);
// space.colors の値は theme の名前か、そのままの色。
const resolveColor = (t, value) => (Object.hasOwn(t, value) ? t[value] : value);

export function initSpaces(view, cx) {
  view.spaceScroll = ScrollHandle.new();
  view.pressedSpace = null;
  view.shownSpace = null;
  view.gitInfo = {};
  view.gitSeen = null;
  view.gitBusy = false;
  view.gitAgain = false;
  view.git = null;
  if (checking()) return;
  view.git = makeGit({ exec });
  cx.timer.every(GIT_INTERVAL, (cx) => {
    if (window()?.visible !== false) refreshGit(view, cx);
  });
}

// 全スペースの git 情報を取り直す。取得中に来た要求は、今の取得が終わってから 1 回だけ取り直す。
function refreshGit(view, cx) {
  if (!view.git) return;
  if (view.gitBusy) {
    view.gitAgain = true;
    return;
  }
  view.gitBusy = true;
  view.gitAgain = false;
  cx.spawn(async (cx) => {
    try {
      const all = panes();
      const next = {};
      await Promise.all(spaces().map(async (s) => {
        const folder = gitFolder(s, all);
        if (folder) next[s.id] = await view.git.info(folder);
      }));
      view.gitInfo = next;
    } finally {
      // 例外や中断でも次の取り直しを止めない。
      view.gitBusy = false;
    }
    cx.notify();
    if (view.gitAgain) refreshGit(view, cx);
  });
}

function newButton(t) {
  return div().id("spaces-new").flex_none().size(24).flex().items_center().justify_center()
    .rounded(6).cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .tooltip("New space").accessibility_label("New space")
    .on_click(() => run("space.new"))
    .child(icon("plus.svg", 14, t.muted));
}

function markBox(space, colors, letters, t) {
  const { color, letter } = spaceMark(space, colors, letters);
  const box = div().flex_none().rounded(4).bg(resolveColor(t, color));
  return letter
    ? box.size(16).flex().items_center().justify_center().text_size(10).font_semibold()
        .text_color(t.background).child(letter)
    : box.size(10);
}

function spaceRow(view, space, ids, { colors, letters, t }) {
  const tail = gitTail(space.name, view.gitInfo[space.id] ?? null);
  return h_flex().id(`space-${space.id}`).flex_none().h(32).px(8).gap(8).items_center()
    .rounded(6).cursor_pointer().text_size(13).text_color(t.foreground)
    .when(space.active, (el) => el.bg(t.selected).font_medium())
    .when(!space.active, (el) => el.hover((s) => s.bg(t.hover)))
    .accessibility_label(space.name)
    .on_mouse_down("left", (_e, cx) => {
      view.pressedSpace = space.id;
      cx.stop_propagation();
    })
    .on_mouse_up("left", () => {
      const move = dropMove(ids, view.pressedSpace, space.id);
      view.pressedSpace = null;
      if (move) run("space.move", move);
    })
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      openOverlay({ mod: "workbench", kind: "popup", width: 220, props: { menu: "space", space: space.id } });
    })
    .on_click(() => run("space.select", { id: space.id }))
    .child(markBox(space, colors, letters, t))
    .child(div().flex_1().min_w(0).truncate().child(space.name))
    .when(tail !== "", (el) => el.child(
      div().flex_none().max_w(140).truncate().text_size(12).text_color(t.muted).child(tail)))
    .when(space.status === "blocked", (el) => el.child(div().flex_none().size(6).rounded(3).bg(t.blocked)));
}

export function renderSpaces(view, cx) {
  const t = theme();
  const list = spaces();

  const watch = gitWatch(list, panes(), agents());
  if (view.git && needsRefresh(view.gitSeen, watch)) refreshGit(view, cx);
  view.gitSeen = watch;

  // 押した行を覚えるのは次の押下まで。行以外を押したら忘れる（行は押下を止めるので、ここには来ない）。
  const forget = () => {
    view.pressedSpace = null;
  };
  const ids = list.map((s) => s.id);
  const style = { colors: shared("space.colors"), letters: layoutOptions().space_marks === "letter", t };
  const rows = v_flex().id("spaces-list").flex_1().min_h(0).px(6).pb(6).gap(1)
    .overflow_y_scroll().track_scroll(view.spaceScroll)
    .on_mouse_down("left", forget)
    .on_mouse_down_out(forget);
  for (const space of list) rows.child(spaceRow(view, space, ids, style));

  const activeIndex = list.findIndex((s) => s.active);
  const activeId = activeIndex >= 0 ? list[activeIndex].id : null;
  if (activeId !== view.shownSpace) {
    view.shownSpace = activeId;
    if (activeIndex >= 0) view.spaceScroll.scroll_to_item(activeIndex);
  }

  return v_flex().size_full().bg(t.chrome)
    .child(h_flex().flex_none().h(40).pl(14).pr(8).items_center().justify_between()
      .child(div().text_size(13).font_medium().text_color(t.foreground).child("Spaces"))
      .child(newButton(t)))
    .child(rows);
}

// スペースのメニュー（右クリックで開く popup）。名前の入力欄は init で作る。
// 名付けていないスペースは Herdr の名前を placeholder にだけ出す（そのまま Enter で名前を固定しないため。空は Herdr の名前に戻す）。
export function initSpaceMenu(view) {
  const id = props().space;
  const space = spaces().find((s) => s.id === id);
  view.renameBox = InputState.new({
    placeholder: space?.name || "Space name",
    value: space?.named ? space.name : "",
  });
  view.renameBox.on("submit", () => {
    run("space.rename", { id, name: view.renameBox.value() });
    closeOverlay(props().overlay);
  });
  view.renameBox.focus();
}

function menuItem(id, label, on_click, t) {
  return h_flex().id(id).h(28).px(10).items_center().rounded(6).cursor_pointer().text_size(13)
    .text_color(t.foreground)
    .hover((s) => s.bg(t.hover))
    .accessibility_label(label)
    .on_click(on_click)
    .child(label);
}

export function renderSpaceMenu(view, _cx) {
  const t = theme();
  const id = props().space;
  const close = () => closeOverlay(props().overlay);
  const stored = shared("space.colors");
  const colors = stored && typeof stored === "object" ? stored : {};
  const swatches = h_flex().px(10).py(6).gap(6).items_center();
  for (const [name, label] of COLORS) {
    swatches.child(div().id(`space-color-${name}`).flex_none().size(18).rounded(4).cursor_pointer()
      .bg(t[name])
      .when(colors[id] === name, (el) => el.border_2().border_color(t.foreground))
      .tooltip(label).accessibility_label(label)
      .on_click(() => {
        setShared("space.colors", { ...colors, [id]: name });
        close();
      }));
  }
  return v_flex().size_full().p(6).gap(2).bg(t.popover)
    .child(Input.new(view.renameBox).h(28).px(8).rounded(6).border_1().border_color(t.input).text_size(13))
    .child(swatches)
    .child(div().h(1).my(4).bg(t.border))
    .child(menuItem("space-close", "Close space", () => {
      run("space.close", { id });
      close();
    }, t));
}

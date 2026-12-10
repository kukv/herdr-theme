import { div, svg } from "gpui-kit";
import { Input, InputState, ScrollHandle, h_flex, v_flex } from "gpui-base";
import {
  agents, checking, closeOverlay, exec, home, layoutOptions, openOverlay, panes, props, run, setShared, shared,
  spaces, theme, window,
} from "herdr";
import { makeGit } from "./git.js";
import {
  activeRow, addFolder, cleanFolders, displayName, dropFolder, dropSpace, folderOrder, folderRenameField, gitFolder, gitTail,
  gitWatch, needsRefresh, orderMoves, patchFolder, readFolders, removeFolder, spaceMark, visibleRows,
} from "./spaces-model.js";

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
  view.pressed = null;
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

// フォルダを保存する。閉じられたスペースの id はここで取り除く。
function saveFolders(folders) {
  setShared("space.folders", cleanFolders(folders, spaces().map((s) => s.id)));
}

const currentFolders = () => readFolders(shared("space.folders"));

// フォルダを書き換え、herdr 本体のスペースの並びを order にそろえる。
function applyFolders(folders, order) {
  saveFolders(folders);
  for (const move of orderMoves(spaces().map((s) => s.id), order)) run("space.move", move);
}

function openFolderMenu(id) {
  openOverlay({ mod: "workbench", kind: "popup", width: 220, props: { menu: "folder", folder: id } });
}

function newFolderButton(t) {
  return div().id("spaces-new-folder").flex_none().size(24).flex().items_center().justify_center()
    .rounded(6).cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .tooltip("New folder").accessibility_label("New folder")
    .on_click(() => {
      const id = `f${Date.now().toString(36)}`;
      saveFolders(addFolder(currentFolders(), id));
      openFolderMenu(id);
    })
    .child(icon("folder.svg", 14, t.muted));
}

function markBox(space, colors, letters, t) {
  const { color, letter } = spaceMark(space, colors, letters);
  const box = div().flex_none().rounded(4).bg(resolveColor(t, color));
  return letter
    ? box.size(16).flex().items_center().justify_center().text_size(10).font_semibold()
        .text_color(t.background).child(letter)
    : box.size(10);
}

// 押した行（スペースかフォルダの見出し）を離した先 target に落とす。
function drop(view, target) {
  const pressed = view.pressed;
  view.pressed = null;
  if (!pressed) return;
  const list = spaces();
  const folders = currentFolders();
  if (pressed.kind === "space") {
    const result = dropSpace(list, folders, pressed.id, target);
    if (result) applyFolders(result.folders, result.order);
  } else if (target.folder !== undefined) {
    const next = dropFolder(folders, pressed.id, target.folder);
    if (next) applyFolders(next, folderOrder(list, next));
  }
}

function folderRow(view, row, { t }) {
  const { folder, count, active, blocked } = row;
  const closed = folder.collapsed;
  return h_flex().id(`folder-${folder.id}`).flex_none().h(32).px(8).gap(8).items_center()
    .rounded(6).cursor_pointer().text_size(13).text_color(t.foreground)
    .when(closed && active, (el) => el.bg(t.selected).font_medium())
    .when(!(closed && active), (el) => el.hover((s) => s.bg(t.hover)))
    .accessibility_label(folder.name)
    .on_mouse_down("left", (_e, cx) => {
      view.pressed = { kind: "folder", id: folder.id };
      cx.stop_propagation();
    })
    .on_mouse_up("left", () => drop(view, { folder: folder.id }))
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      openFolderMenu(folder.id);
    })
    .on_click(() => saveFolders(patchFolder(currentFolders(), folder.id, { collapsed: !closed })))
    .child(div().flex_none().w(12).text_size(12).text_color(t.muted).child(closed ? "▸" : "▾"))
    .child(icon("folder.svg", 16, resolveColor(t, spaceMark(folder, { [folder.id]: folder.color }, false).color)))
    .child(div().min_w(0).truncate().child(folder.name))
    .when(closed, (el) => el.child(div().flex_none().text_size(12).text_color(t.muted).child(`(${count})`)))
    .child(div().flex_1())
    .when(closed && blocked, (el) => el.child(div().flex_none().size(6).rounded(3).bg(t.blocked)));
}

function spaceRow(view, space, inFolder, { colors, letters, t }) {
  const tail = gitTail(space.name, view.gitInfo[space.id] ?? null);
  return h_flex().id(`space-${space.id}`).flex_none().h(32).px(8).gap(8).items_center()
    .when(inFolder, (el) => el.pl(28))
    .rounded(6).cursor_pointer().text_size(13).text_color(t.foreground)
    .when(space.active, (el) => el.bg(t.selected).font_medium())
    .when(!space.active, (el) => el.hover((s) => s.bg(t.hover)))
    .accessibility_label(space.name)
    .on_mouse_down("left", (_e, cx) => {
      view.pressed = { kind: "space", id: space.id };
      cx.stop_propagation();
    })
    .on_mouse_up("left", () => drop(view, { space: space.id }))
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
    view.pressed = null;
  };
  const style = { colors: shared("space.colors"), letters: layoutOptions().space_marks === "letter", t };
  // 名前は作ったときのディレクトリ名で出す（displayName）。
  const shownList = list.map((s) => ({ ...s, name: displayName(s, home()) }));
  const visible = visibleRows(shownList, currentFolders());
  const rows = v_flex().id("spaces-list").flex_1().min_h(0).px(6).pb(6).gap(1)
    .overflow_y_scroll().track_scroll(view.spaceScroll)
    .on_mouse_down("left", forget)
    .on_mouse_down_out(forget);
  for (const row of visible) {
    rows.child(row.kind === "folder"
      ? folderRow(view, row, style)
      : spaceRow(view, row.space, row.folder !== null, style));
  }
  // 下の余白で離すと、フォルダの外の最後へ。
  rows.child(div().id("spaces-end").flex_1().min_h(32).on_mouse_up("left", () => drop(view, { end: true })));

  const activeIndex = activeRow(visible);
  const shown = activeIndex >= 0 ? `${activeIndex}` : null;
  if (shown !== view.shownSpace) {
    view.shownSpace = shown;
    if (activeIndex >= 0) view.spaceScroll.scroll_to_item(activeIndex);
  }

  return v_flex().size_full().bg(t.chrome)
    .child(h_flex().flex_none().h(40).pl(14).pr(8).items_center().justify_between()
      .child(div().text_size(13).font_medium().text_color(t.foreground).child("Spaces"))
      .child(h_flex().flex_none().gap(2).child(newFolderButton(t)).child(newButton(t))))
    .child(rows);
}

// スペースのメニュー（右クリックで開く popup）。名前の入力欄は init で作る。
// 名付けていないスペースは Herdr の名前を placeholder にだけ出す（そのまま Enter で名前を固定しないため。空は Herdr の名前に戻す）。
export function initSpaceMenu(view) {
  const id = props().space;
  const space = spaces().find((s) => s.id === id);
  view.renameBox = InputState.new({
    placeholder: (space && displayName(space, home())) || "Space name",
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

// 6 色の並び（スペースとフォルダのメニューで共通）。current の色に枠を付ける。
function colorSwatches(prefix, current, onPick, t) {
  const row = h_flex().px(10).py(6).gap(6).items_center();
  for (const [name, label] of COLORS) {
    row.child(div().id(`${prefix}-${name}`).flex_none().size(18).rounded(4).cursor_pointer()
      .bg(t[name])
      .when(current === name, (el) => el.border_2().border_color(t.foreground))
      .tooltip(label).accessibility_label(label)
      .on_click(() => onPick(name)));
  }
  return row;
}

export function renderSpaceMenu(view, _cx) {
  const t = theme();
  const id = props().space;
  const close = () => closeOverlay(props().overlay);
  const stored = shared("space.colors");
  const colors = stored && typeof stored === "object" ? stored : {};
  const swatches = colorSwatches("space-color", colors[id], (name) => {
    setShared("space.colors", { ...colors, [id]: name });
    close();
  }, t);
  return v_flex().size_full().p(6).gap(2).bg(t.popover)
    .child(Input.new(view.renameBox).h(28).px(8).rounded(6).border_1().border_color(t.input).text_size(13))
    .child(swatches)
    .child(div().h(1).my(4).bg(t.border))
    .child(menuItem("space-close", "Close space", () => {
      run("space.close", { id });
      close();
    }, t));
}

// フォルダのメニュー（見出しの右クリックと、作った直後に開く popup）。名前の入力欄は init で作る。空の名前は Folder に戻す。
export function initFolderMenu(view) {
  const id = props().folder;
  const folder = currentFolders().find((f) => f.id === id);
  view.renameBox = InputState.new(folderRenameField(folder));
  view.renameBox.on("submit", () => {
    const name = view.renameBox.value().trim();
    saveFolders(patchFolder(currentFolders(), id, { name: name || "Folder" }));
    closeOverlay(props().overlay);
  });
  view.renameBox.focus();
}

export function renderFolderMenu(view, _cx) {
  const t = theme();
  const id = props().folder;
  const close = () => closeOverlay(props().overlay);
  const folder = currentFolders().find((f) => f.id === id);
  const swatches = colorSwatches("folder-color", folder?.color, (name) => {
    saveFolders(patchFolder(currentFolders(), id, { color: name }));
    close();
  }, t);
  return v_flex().size_full().p(6).gap(2).bg(t.popover)
    .child(Input.new(view.renameBox).h(28).px(8).rounded(6).border_1().border_color(t.input).text_size(13))
    .child(swatches)
    .child(div().h(1).my(4).bg(t.border))
    .child(menuItem("folder-delete", "Delete folder", () => {
      // 中のスペースは閉じず、フォルダの外に出す。
      const next = removeFolder(currentFolders(), id);
      applyFolders(next, folderOrder(spaces(), next));
      close();
    }, t));
}

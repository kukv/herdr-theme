import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  agents, checking, closeOverlay, exec, home, layout, machines, openOverlay, props, run, setShared, shared,
  spaces, theme, updates, window,
} from "herdr";
import { makeGh } from "./gh.js";
import { COUNT_QUERY, searchQuery } from "./gh-model.js";
import { agentsDot, machineCommand, panelState, prBadge, reviewCount, toggleCommands } from "./model.js";

const COUNT_INTERVAL = 300_000;

const VIEWS = [
  { view: "spaces", label: "Spaces", icon: "spaces.svg" },
  { view: "agents", label: "Agents", icon: "agents.svg" },
  null,
  { view: "gh-prs", label: "Pull requests", icon: "pr.svg" },
  { view: "gh-issues", label: "Issues", icon: "issue.svg" },
];

// Pull requests のバッジの件数を自分で取り直す。gh-prs のブロックは最初に見えるまで動かないので、起動直後から 5 分ごとに。
// gh が失敗を返したら null にしてバッジを消し、例外（再読み込みでの中断など）のときは何も書かない。
export function initRail(_view, cx) {
  if (checking()) return;
  const gh = makeGh({ exec, home: home() });
  const fetchCount = (cx) => {
    if (window()?.visible === false) return;
    cx.spawn(async () => {
      try {
        const r = await gh.graphql(COUNT_QUERY, { q: searchQuery("review-requested:@me", shared("gh.exclude")) });
        setShared("gh-prs.reviewCount", reviewCount(r));
      } catch {}
    });
  };
  fetchCount(cx);
  cx.timer.every(COUNT_INTERVAL, fetchCount);}

const icon = (file, color) => svg(`mods/workbench/${file}`).size(18).text_color(color);

// 右上に重ねる小さな印。count があれば件数の丸バッジ、無ければ点。
// 件数のバッジはアイコンに重ならないよう、ボタンの右上の角の外へ寄せる。
function mark(t, count) {
  const m = div().absolute().rounded(8).bg(count ? t.ansi3 : t.blocked);
  return count
    ? m.top(-2).right(-4).min_w(15).h(15).px(3).flex().items_center().justify_center().text_size(10)
        .text_color(t.background).child(count)
    : m.top(2).right(2).size(7);
}

function button(id, label, file, { t, selected = false, badge = null, dot = false, on_click }) {
  const color = selected ? t.foreground : t.muted;
  return div().id(id).relative().flex_none().size(32).flex().items_center().justify_center()
    .rounded(8).cursor_pointer()
    .when(selected, (el) => el.bg(t.selected))
    .hover((s) => s.bg(selected ? t.selected : t.hover))
    .tooltip(label).accessibility_label(label)
    .on_click(on_click)
    .child(icon(file, color))
    .when(badge !== null, (el) => el.child(mark(t, badge)))
    .when(badge === null && dot, (el) => el.child(mark(t, null)));
}

// Machines のメニューの高さ。余白 6×2、行 28 と間 2、区切り 1 と上下 4、枠 2。
const machinesMenuHeight = (n) => 12 + (n + 2) * 30 + 9 + 2;

// Machines のメニューを、押したボタンの右に、下端をボタンの下端に揃えて開く。押した位置が分からなければ既定（ポインタ）。
function openMachinesMenu(bounds) {
  const height = machinesMenuHeight(machines().length);
  const at = bounds
    ? { x: bounds.x + bounds.width + 8, y: Math.max(0, bounds.y + bounds.height - height) }
    : undefined;
  openOverlay({ mod: "workbench", kind: "popup", width: 240, height, at, props: { menu: "machines" } });
}

export function renderRail(view, _cx) {
  const t = theme();
  const { open, active } = panelState(layout());
  const top = v_flex().flex_none().items_center().gap(4);
  for (const v of VIEWS) {
    if (!v) {
      top.child(div().w(20).h(1).my(4).bg(t.border));
      continue;
    }
    top.child(button(`rail-${v.view}`, v.label, v.icon, {
      t,
      selected: open && active === v.view,
      badge: v.view === "gh-prs" ? prBadge(shared("gh-prs.reviewCount")) : null,
      dot: v.view === "agents" && agentsDot(agents()),
      on_click: () => {
        for (const [name, args] of toggleCommands(layout(), v.view)) run(name, args);
      },
    }));
  }
  const u = updates().app;
  const bottom = v_flex().flex_none().items_center().gap(4)
    .child(button("rail-machines", "Machines", "monitor.svg", {
      t,
      on_click: () => openMachinesMenu(view.machinesBounds),
    }).on_mouse_down("left", (e) => {
      view.machinesBounds = e.bounds ?? null;
    }))
    .child(button("rail-settings", "Settings", "settings.svg", {
      t,
      dot: Boolean(u.available || u.ready),
      on_click: () => run("app.settings"),
    }));
  return v_flex().size_full().w(44).py(8).items_center().justify_between()
    .bg(t.chrome).border_r_1().border_color(t.border)
    .child(top).child(bottom);
}

function item(id, label, on_click, t, { muted = false } = {}) {
  return h_flex().id(id).h(28).px(10).items_center().rounded(6).cursor_pointer().text_size(13)
    .text_color(muted ? t.muted : t.foreground)
    .hover((s) => s.bg(t.hover))
    .accessibility_label(label)
    .on_click(on_click)
    .child(label);
}

export function renderMachinesMenu(_view, _cx) {
  const t = theme();
  const close = () => closeOverlay(props().overlay);
  const list = spaces();
  const menu = v_flex().size_full().p(6).gap(2).bg(t.popover);
  for (const m of machines()) {
    const name = m.name ?? "This computer";
    menu.child(item(`machine-${name}`, name, () => {
      const [cmd, args] = machineCommand(list, m.name);
      run(cmd, args);
      close();
    }, t));
  }
  return menu
    .child(div().h(1).my(4).bg(t.border))
    .child(item("machine-add", "Add machine", () => {
      run("mod.open", { name: "machine-add" });
      close();
    }, t, { muted: true }))
    .child(item("machine-manage", "Manage machines", () => {
      run("app.settings", { section: "machines" });
      close();
    }, t, { muted: true }));
}

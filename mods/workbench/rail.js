import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  agents, closeOverlay, layout, machines, openOverlay, props, run, shared, spaces, theme, updates,
} from "herdr";
import { agentsDot, machineCommand, panelState, prBadge, toggleCommands } from "./model.js";

const VIEWS = [
  { view: "spaces", label: "Spaces", icon: "spaces.svg" },
  { view: "agents", label: "Agents", icon: "agents.svg" },
  null,
  { view: "gh-prs", label: "Pull requests", icon: "pr.svg" },
  { view: "gh-issues", label: "Issues", icon: "issue.svg" },
];

const icon = (file, color) => svg(`mods/workbench/${file}`).size(18).text_color(color);

// 右上に重ねる小さな印。count があれば件数の丸バッジ、無ければ点。
function mark(t, count) {
  const m = div().absolute().top(2).right(2).rounded(8).bg(count ? t.ansi3 : t.blocked);
  return count
    ? m.min_w(14).h(14).px(3).flex().items_center().justify_center().text_size(10)
        .text_color(t.background).child(count)
    : m.size(7);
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

export function renderRail(_view, _cx) {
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
      on_click: () => openOverlay({
        mod: "workbench", kind: "popup", width: 240, props: { menu: "machines" },
      }),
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

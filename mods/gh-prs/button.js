import { svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, run, shared, theme } from "herdr";
import { isPanelOpen, togglePanelCommands } from "./model.js";
import { pill } from "./ui.js";

const PANEL_ID = "gh-prs";

// タブバーに置く「Pull requests」ボタン。クリックで右パネルの gh-prs を開閉する
export function renderButton(_view, _cx) {
  const t = theme();
  const open = isPanelOpen(layout(), PANEL_ID);
  const count = shared("gh-prs.reviewCount");
  const button = h_flex().id("gh-prs-button").flex_none().h(28).px(10).gap(6).rounded(7)
    .items_center().cursor_pointer().text_size(13)
    .text_color(open ? t.foreground : t.muted)
    .when(open, (el) => el.bg(t.raised))
    .hover((s) => s.bg(open ? t.raised : t.hover))
    .on_click(() => {
      for (const [name, args] of togglePanelCommands(layout(), PANEL_ID)) run(name, args);
    })
    .child(svg("mods/gh-prs/pr.svg").size(14))
    .child("Pull requests")
    .when(typeof count === "number" && count >= 1, (el) =>
      el.child(pill(String(count), t.ansi3, t.background)));
  // sheet-tabs の項目は 46px の行で少し下寄りに並ぶので、上に余白を足して高さをそろえる
  return h_flex().size_full().pt(11).items_center().child(button);
}

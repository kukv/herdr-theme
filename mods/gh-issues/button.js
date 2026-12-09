import { svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, run, theme } from "herdr";
import { isPanelOpen, togglePanelCommands } from "./model.js";

const PANEL_ID = "gh-issues";

// タブバーに置く「Issues」ボタン。クリックで右パネルの gh-issues を開閉する
export function renderButton(_view, _cx) {
  const t = theme();
  const open = isPanelOpen(layout(), PANEL_ID);
  const button = h_flex().id("gh-issues-button").flex_none().h(28).px(10).gap(6).rounded(7)
    .items_center().cursor_pointer().text_size(13)
    .text_color(open ? t.foreground : t.muted)
    .when(open, (el) => el.bg(t.raised))
    .hover((s) => s.bg(open ? t.raised : t.hover))
    .on_click(() => {
      for (const [name, args] of togglePanelCommands(layout(), PANEL_ID)) run(name, args);
    })
    .child(svg("mods/gh-issues/issue.svg").size(14))
    .child("Issues");
  // sheet-tabs の項目は 46px の行で少し下寄りに並ぶので、上に余白を足して高さをそろえる
  return h_flex().size_full().pt(11).items_center().child(button);
}

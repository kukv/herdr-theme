import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme } from "herdr";

// 件数などを載せる小さな丸いラベル
export function pill(text, bg, fg) {
  return div().flex_none().px(5).rounded_full().bg(bg).text_color(fg)
    .text_size(10.5).line_height("15px").font_semibold().child(text);
}

// 文字のボタン。kind は outline / primary / ghost / danger。disabled のときはクリックを無視する
export function button(id, label, { onClick, disabled = false, kind = "outline", grow = false, h = 30 } = {}) {
  const t = theme();
  const look = {
    outline: (el) => el.border_1().border_color(t.input).text_color(t.foreground),
    primary: (el) => el.bg(t.solid).text_color(t.solid_foreground),
    ghost: (el) => el.text_color(t.muted),
    danger: (el) => el.border_1().border_color(t.ansi1).text_color(t.ansi1),
  }[kind];
  return look(h_flex().id(id).flex_none().h(h).px(12).rounded(7).items_center().justify_center()
    .text_size(12))
    .when(grow, (el) => el.flex_1())
    .when(disabled, (el) => el.opacity(0.5))
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)))
    .disabled(disabled)
    .on_click((e, cx) => { if (!disabled && onClick) onClick(e, cx); })
    .child(label);
}

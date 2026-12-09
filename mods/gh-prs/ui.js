import { div } from "gpui-kit";

// 件数などを載せる小さな丸いラベル
export function pill(text, bg, fg) {
  return div().flex_none().px(5).rounded_full().bg(bg).text_color(fg)
    .text_size(10.5).line_height("15px").font_semibold().child(text);
}

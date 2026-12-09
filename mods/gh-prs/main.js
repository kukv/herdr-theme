import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { nextCommand, props, theme } from "herdr";

// 仮実装 (Task 8 で置き換える): 受け取ったコマンド文字列をそのまま表示する
export default class GhPrs extends View {
  init(_props, cx) {
    this.received = [];
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        this.received.push(JSON.stringify(c));
        cx.notify();
      }
    });
  }

  render(_cx) {
    const t = theme();
    return v_flex().size_full().bg(t.surface).p(10).gap(4).text_size(12).text_color(t.foreground)
      .child(div().child("gh-prs placeholder v3"))
      .child(div().child(`props: ${JSON.stringify(props())}`))
      .children(this.received.map((s, i) => div().child(`cmd ${i}: ${s}`)));
  }
}

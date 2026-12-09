import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { checking, exec, home, props, setShared, shared, theme, window } from "herdr";
import { makeGh } from "./gh.js";
import { COUNT_QUERY, registerPanel, searchQuery } from "./model.js";
import { renderButton } from "./button.js";

const COUNT_INTERVAL = 300000;

export default class GhPrs extends View {
  init(_props, cx) {
    if (checking()) return;
    const panels = registerPanel(shared("workspace.panels"), "gh-prs");
    if (panels) setShared("workspace.panels", panels);
    if (props()?.view === "button") {
      this.gh = makeGh({ exec, home: home() });
      this.fetchCount(cx);
      cx.timer.every(COUNT_INTERVAL, (cx) => this.fetchCount(cx));
    }
  }

  // Review requested の件数だけを取り、shared でボタンに渡す。失敗したときは書かない
  fetchCount(cx) {
    if (window()?.visible === false) return;
    cx.spawn(async (_cx) => {
      const r = await this.gh.graphql(COUNT_QUERY, { q: searchQuery("review-requested:@me") });
      const n = r.data?.search?.issueCount;
      if (r.state === "ok" && typeof n === "number") setShared("gh-prs.reviewCount", n);
    });
  }

  render(cx) {
    if (props()?.view === "button") return renderButton(this, cx);
    // 仮実装 (Task 9 で置き換える)
    const t = theme();
    return v_flex().size_full().bg(t.surface).p(10).text_size(12).text_color(t.foreground)
      .child(div().child("Pull requests"));
  }
}

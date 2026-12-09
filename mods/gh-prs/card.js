import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme } from "herdr";

// コミットのタブとレビューのタブで共通の部品

// 読み込み中の表示
export function loadingView(text) {
  const t = theme();
  return h_flex().px(16).py(24).gap(6).text_size(12).text_color(t.muted)
    .child(div().frames(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], 90))
    .child(text);
}

// 読み込みに失敗したときの表示。phase は gh の結果の state、onRetry(cx) は Retry のクリック
export function loadErrorView({ title, phase, message, retryId, onRetry }) {
  const t = theme();
  const text = {
    "not-found": "gh was not found.",
    "not-logged-in": "gh is not logged in. Run gh auth login in a terminal.",
  }[phase] ?? (message || "Unknown error");
  return v_flex().px(16).py(24).gap(8).text_size(12).text_color(t.muted)
    .child(div().text_color(t.foreground).child(title))
    .child(div().child(text))
    .child(h_flex().child(h_flex().id(retryId).h(28).px(12).rounded(7).items_center()
      .border_1().border_color(t.input).text_color(t.foreground).cursor_pointer()
      .on_click((_e, cx) => onRetry(cx)).child("Retry")));
}

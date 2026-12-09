import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";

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

// 変更ファイルのカードの見出し。クリックで開閉する（onToggle(cx)）
export function fileCardHeader({ id, file, open, onToggle }) {
  const t = theme();
  const name = file.previous ? `${file.previous} → ${file.path}` : file.path;
  return h_flex().id(id).h(36).px(12).gap(8).items_center().bg(t.raised).cursor_pointer()
    .when(open, (el) => el.border_b_1().border_color(t.border))
    .on_click((_e, cx) => onToggle(cx))
    .child(svg(`mods/gh-prs/${open ? "chevron-down" : "chevron-right"}.svg`).flex_none().size(12).text_color(t.muted))
    .child(div().flex_1().min_w(0).truncate().font_family(String(settings().font_family)).text_size(12).child(name))
    .child(div().flex_none().text_size(11.5).text_color(t.muted).child(file.status))
    .child(div().flex_none().text_size(11.5).text_color(t.ansi2).child(`+${file.additions}`))
    .child(div().flex_none().text_size(11.5).text_color(t.ansi1).child(`−${file.deletions}`));
}

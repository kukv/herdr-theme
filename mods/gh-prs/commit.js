import { div, svg } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { exec, settings, theme } from "herdr";
import { renderPatch } from "./diff.js";
import { renderTree, treeToggle } from "./tree.js";
import { MAX_FILE_LINES, collapsedFiles, commitArgs, limitPatch, numberedPatchLines, parseCommitFiles, relativeTime } from "./model.js";

const COMMIT_TIMEOUT = 60000;
// 大きなコミットで描画が止まらないよう、最初から開いておく行数の合計を抑える（1 ファイルの上限は MAX_FILE_LINES）
const OPEN_BUDGET = 1500;
// 1 フレームの長さ。ファイルへ飛ぶとき、2 回目のスクロールを次のフレームまで待つ
const FRAME_MS = 16;

// herdr のメインのタブに開くコミットの画面。props は commitTabProps(repo, sha)
export function initCommitTab(view, p, cx) {
  view.commit = {
    repo: p.repo, sha: p.sha, phase: "loading", data: null, message: "", collapsed: new Set(),
    tree: { collapsed: new Set(), hidden: false }, scroll: ScrollHandle.new(),
  };
  loadCommit(view, cx);
}

function loadCommit(view, cx) {
  const c = view.commit;
  c.phase = "loading";
  cx.notify();
  cx.spawn(async (cx) => {
    let r;
    try {
      r = await view.gh.run(commitArgs({ repo: c.repo, sha: c.sha }), { timeout: COMMIT_TIMEOUT });
    } catch (e) {
      r = { state: "error", message: String(e?.message ?? e) };
    }
    if (r.state === "ok") {
      try {
        c.data = parseCommitFiles(r.stdout);
        c.collapsed = collapsedFiles(c.data.files, OPEN_BUDGET, MAX_FILE_LINES);
        c.phase = "ready";
      } catch {
        c.phase = "error";
        c.message = "Could not read the commit.";
      }
    } else {
      c.phase = r.state;
      c.message = r.message ?? "";
    }
    cx.notify();
  });
}

function header(view) {
  const t = theme();
  const c = view.commit;
  const d = c.data;
  const mono = String(settings().font_family);
  return v_flex().flex_none().px(16).pt(14).pb(12).gap(6).border_b_1().border_color(t.border)
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().min_w(0).text_size(16).font_semibold().line_height("23px").truncate().child(d.headline))
      .child(h_flex().id("gh-prs-commit-browser").flex_none().size(28).rounded(6).items_center().justify_center()
        .cursor_pointer().text_color(t.muted).hover((s) => s.bg(t.hover))
        .on_click(() => exec("open", [d.url]).catch(() => {}))
        .child(svg("mods/gh-prs/external.svg").size(13)))
      .child(treeToggle(c.tree, "gh-prs-commit")))
    .child(h_flex().gap(6).items_center().text_size(12).text_color(t.muted)
      .child(div().child(d.author))
      .when(d.date !== null, (el) => el.child(div().child(`· ${relativeTime(d.date, Date.now())}`)))
      .child(div().child("·"))
      .child(div().font_family(mono).child(d.short))
      .child(div().child("·"))
      .child(div().min_w(0).truncate().font_family(mono).child(c.repo))
      .child(div().flex_1())
      .child(div().child(`${d.files.length} file${d.files.length === 1 ? "" : "s"}`))
      .child(div().text_color(t.ansi2).child(`+${d.additions}`))
      .child(div().text_color(t.ansi1).child(`−${d.deletions}`)));
}

function fileCard(view, f, i) {
  const t = theme();
  const c = view.commit;
  const open = !c.collapsed.has(i);
  const name = f.previous ? `${f.previous} → ${f.path}` : f.path;
  return v_flex().flex_none().rounded(8).border_1().border_color(t.border).overflow_hidden()
    .child(h_flex().id(`gh-prs-file-${i}`).h(36).px(12).gap(8).items_center().bg(t.raised).cursor_pointer()
      .when(open, (el) => el.border_b_1().border_color(t.border))
      .on_click((_e, cx) => {
        if (open) c.collapsed.add(i);
        else c.collapsed.delete(i);
        cx.notify();
      })
      .child(svg(`mods/gh-prs/${open ? "chevron-down" : "chevron-right"}.svg`).flex_none().size(12).text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().font_family(String(settings().font_family)).text_size(12).child(name))
      .child(div().flex_none().text_size(11.5).text_color(t.muted).child(f.status))
      .child(div().flex_none().text_size(11.5).text_color(t.ansi2).child(`+${f.additions}`))
      .child(div().flex_none().text_size(11.5).text_color(t.ansi1).child(`−${f.deletions}`)))
    .when(open, (el) => el.child(renderPatch({
      id: `gh-prs-patch-${i}`,
      ...limitPatch(numberedPatchLines(f.patch), MAX_FILE_LINES),
      moreUrl: c.data.url,
    })));
}

// ツリーで選んだファイルのカードを開き、その見出しが上に来るまでスクロールする。
// ScrollHandle.scroll_to_item は最小の移動で見せるだけなので、下にあるカードは下端に揃ってしまう。
// いったん最後のカードまで送り、次のフレームで戻すと、上から近づくので見出しが上に揃う
function showFile(c, i, cx) {
  c.collapsed.delete(i);
  c.scroll.scroll_to_item(c.data.files.length - 1);
  cx.notify();
  cx.timer.after(FRAME_MS, (cx) => {
    c.scroll.scroll_to_item(i);
    cx.notify();
  });
}

// コミットの画面: 見出しと、左にファイルのツリー、右に変更ファイルごとの diff
export function renderCommitTab(view, _cx) {
  const t = theme();
  const c = view.commit;
  const root = v_flex().size_full().bg(t.surface).text_size(13).text_color(t.foreground);
  if (!c || c.phase === "loading") {
    return root.child(h_flex().px(16).py(24).gap(6).text_size(12).text_color(t.muted)
      .child(div().frames(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], 90))
      .child("Loading commit…"));
  }
  if (c.phase !== "ready") {
    const text = {
      "not-found": "gh was not found.",
      "not-logged-in": "gh is not logged in. Run gh auth login in a terminal.",
    }[c.phase] ?? (c.message || "Unknown error");
    return root.child(v_flex().px(16).py(24).gap(8).text_size(12).text_color(t.muted)
      .child(div().text_color(t.foreground).child("Could not load the commit."))
      .child(div().child(text))
      .child(h_flex().child(h_flex().id("gh-prs-commit-retry").h(28).px(12).rounded(7).items_center()
        .border_1().border_color(t.input).text_color(t.foreground).cursor_pointer()
        .on_click((_e, cx) => loadCommit(view, cx)).child("Retry"))));
  }
  return root
    .child(header(view))
    .child(h_flex().flex_1().min_h(0).items_start()
      .when(!c.tree.hidden, (el) => el.child(renderTree(c.tree, c.data.files, {
        idPrefix: "gh-prs-commit",
        onFile: (i, cx) => showFile(c, i, cx),
      })))
      // scroll_to_item はカードの位置で数えるので、カードを直接の子にする
      .child(v_flex().id("gh-prs-commit-files").flex_1().min_w(0).h_full().track_scroll(c.scroll)
        .overflow_y_scrollbar().p(14).gap(10)
        .children(c.data.files.map((f, i) => fileCard(view, f, i)))));
}

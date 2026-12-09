import { div, svg } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { exec, settings, theme } from "herdr";
import { renderPatch } from "./diff.js";
import { renderTree, scrollToCard, treeToggle } from "./tree.js";
import { fileCardHeader, loadErrorView, loadingView } from "./card.js";
import { MAX_FILE_LINES, OPEN_BUDGET, collapsedFiles, openCard, commitArgs, limitPatch, numberedPatchLines, parseCommitFiles, relativeTime } from "./model.js";

const COMMIT_TIMEOUT = 60000;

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
        // diff の行は読み込み時に 1 回だけ作る
        c.patches = c.data.files.map((f) => limitPatch(numberedPatchLines(f.patch), MAX_FILE_LINES));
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
  return v_flex().flex_none().rounded(8).border_1().border_color(t.border).overflow_hidden()
    .child(fileCardHeader({
      id: `gh-prs-file-${i}`, file: f, open,
      onToggle: (cx) => {
        if (open) c.collapsed.add(i);
        else openCommitCard(c, i);
        cx.notify();
      },
    }))
    .when(open, (el) => el.child(renderPatch({
      id: `gh-prs-patch-${i}`,
      ...c.patches[i],
      moreUrl: c.data.url,
    })));
}

// カードを開く。開いている行の合計が OPEN_BUDGET を超えるなら、遠いカードを閉じる（描画の時間切れを防ぐ）
function openCommitCard(c, i) {
  c.collapsed = openCard(c.patches.map((p) => p.lines.length), c.collapsed, i, OPEN_BUDGET);
}

// ツリーで選んだファイルのカードを開き、その見出しが上に来るまでスクロールする
function showFile(c, i, cx) {
  openCommitCard(c, i);
  scrollToCard(c.scroll, c.data.files.length, i, cx);
}

// コミットの画面: 見出しと、左にファイルのツリー、右に変更ファイルごとの diff
export function renderCommitTab(view, _cx) {
  const t = theme();
  const c = view.commit;
  const root = v_flex().size_full().bg(t.surface).text_size(13).text_color(t.foreground);
  if (!c || c.phase === "loading") return root.child(loadingView("Loading commit…"));
  if (c.phase !== "ready") {
    return root.child(loadErrorView({
      title: "Could not load the commit.", phase: c.phase, message: c.message,
      retryId: "gh-prs-commit-retry", onRetry: (cx) => loadCommit(view, cx),
    }));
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

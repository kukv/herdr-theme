import { div, svg } from "gpui-kit";
import { VirtualListScrollHandle, h_flex, v_flex } from "gpui-base";
import { exec, settings, theme } from "herdr";
import { diffViewWidth, renderDiffList, scrollToFile } from "./diff.js";
import { renderTree, treeToggle } from "./tree.js";
import { loadErrorView, loadingView } from "./card.js";
import { commitArgs, contentWidth, diffRows, numberedPatchLines, parseCommitFiles, relativeTime } from "./model.js";

const COMMIT_TIMEOUT = 60000;

// herdr のメインのタブに開くコミットの画面。props は commitTabProps(repo, sha)
export function initCommitTab(view, p, cx) {
  view.commit = {
    repo: p.repo, sha: p.sha, phase: "loading", data: null, message: "", collapsed: new Set(),
    tree: { collapsed: new Set(), hidden: false },
    // diff の仮想リスト。rows は diffRows の行（開閉で作り直す）
    list: { viewWidth: 0, shift: false, handle: VirtualListScrollHandle.new() }, rows: null,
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
        c.collapsed = new Set();
        // diff の行と中身の幅は読み込み時に 1 回だけ作る
        c.patches = c.data.files.map((f) => numberedPatchLines(f.patch));
        c.textWidth = contentWidth(c.patches, 0);
        c.rows = null;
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

function commitRows(c) {
  if (c.rows === null) {
    c.rows = diffRows({
      files: c.data.files, patches: c.patches, collapsed: c.collapsed,
      drafts: [], outdated: new Set(), threads: [], width: diffViewWidth(c.list),
    });
  }
  return c.rows;
}

// ツリーで選んだファイルを開き、その見出しが上に来るまでスクロールする
function showFile(c, i, cx) {
  c.collapsed.delete(i);
  c.rows = null;
  scrollToFile(c.list, commitRows(c), i, cx);
  cx.notify();
}

// ファイルの diff を開閉する（見出しの行と固定の見出しのクリック）
function toggleFile(c, file, cx) {
  if (c.collapsed.has(file)) c.collapsed.delete(file);
  else c.collapsed.add(file);
  c.rows = null;
  cx.notify();
}

function clickRow(c, row, cx) {
  if (row.kind === "file") toggleFile(c, row.file, cx);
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
      .child(renderDiffList({
        id: "gh-prs-commit-diff", list: c.list, files: c.data.files, rows: commitRows(c),
        width: Math.max(diffViewWidth(c.list), c.textWidth),
        onClick: (row, _shift, cx) => clickRow(c, row, cx),
        // 開閉で上の行の高さが変わるので、そのファイルの見出しを上端に戻す
        onHeader: (file, cx) => {
          toggleFile(c, file, cx);
          scrollToFile(c.list, commitRows(c), file, cx);
        },
        onResize: () => {
          c.rows = null;
        },
        noPatchText: () => "No diff to show (binary or too large).",
      })));
}

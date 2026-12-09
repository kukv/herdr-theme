import { div, svg } from "gpui-kit";
import { InputState, Textarea, h_flex, v_flex } from "gpui-base";
import { exec, settings, theme } from "herdr";
import { PR_DETAIL_QUERY, commentArgs, parsePrDetail, splitRepo } from "./model.js";
import { renderOverview } from "./overview.js";
import { button } from "./ui.js";

const DETAIL_TABS = [
  { key: "overview", label: "Overview" },
  { key: "commits", label: "Commits" },
  { key: "checks", label: "Checks" },
];
const CONFIRM_MS = 5000;

export function openDetail(view, repo, number, cx) {
  closeDetail(view);
  view.state.detail = {
    repo, number, phase: "loading", pr: null, message: "", gen: 0,
    busy: null, opError: "", confirm: null, confirmGen: 0,
    method: null, admin: false, closing: false, showResolved: false,
  };
  view.state.detailTab = "overview";
  view.commentBox.set_value("");
  view.closeBox.set_value("");
  loadDetail(view, cx);
}

export function closeDetail(view) {
  view.state.detail = null;
  for (const s of view.replies.values()) s.release();
  view.replies.clear();
}

// 入力欄をスレッドごとに用意し、なくなったスレッドの分は解放する
function syncReplies(view, pr) {
  const ids = new Set(pr.threads.filter((t) => !t.resolved).map((t) => t.id));
  for (const [id, s] of view.replies) {
    if (!ids.has(id)) {
      s.release();
      view.replies.delete(id);
    }
  }
  for (const id of ids) {
    if (!view.replies.has(id)) view.replies.set(id, InputState.new({ placeholder: "Reply…" }));
  }
}

// 詳細を取り直す。古い取得の結果は捨てる
export function loadDetail(view, cx) {
  const d = view.state.detail;
  if (!d) return;
  const gen = ++d.gen;
  cx.notify();
  cx.spawn(async (cx) => {
    const { owner, name } = splitRepo(d.repo);
    let r;
    try {
      r = await view.gh.graphql(PR_DETAIL_QUERY, { owner, name, number: d.number });
    } catch (e) {
      r = { state: "error", message: String(e?.message ?? e) };
    }
    if (view.state.detail !== d || d.gen !== gen) return;
    let pr = null;
    if (r.state === "ok") {
      try {
        pr = parsePrDetail(r.data, d.repo);
      } catch {
        r = { state: "error", message: "Pull request not found." };
      }
    }
    if (pr) {
      d.pr = pr;
      d.phase = "ready";
      if (!pr.mergeMethods.includes(d.method)) d.method = pr.mergeMethods[0] ?? null;
      syncReplies(view, pr);
    } else if (d.pr) {
      d.opError = r.message || "Could not reload the pull request.";
    } else {
      d.phase = r.state;
      d.message = r.message ?? "";
    }
    cx.notify();
  });
}

// 書き込み操作を 1 つずつ実行する。成功したら取り直し、失敗したら message を出す
export function runOp(view, cx, key, task, onOk) {
  const d = view.state.detail;
  if (!d || d.busy) return;
  d.busy = key;
  d.opError = "";
  d.confirm = null;
  cx.notify();
  cx.spawn(async (cx) => {
    let r;
    try {
      r = await task();
    } catch (e) {
      r = { state: "error", message: String(e?.message ?? e) };
    }
    if (view.state.detail !== d) return;
    d.busy = null;
    if (r.state === "ok") {
      if (onOk) onOk();
      loadDetail(view, cx);
    } else {
      d.opError = r.message || "The command failed.";
    }
    cx.notify();
  });
}

// Merge と Close の確認。5 秒たつか、ほかの操作をすると元に戻る
export function askConfirm(view, cx, what) {
  const d = view.state.detail;
  d.confirm = what;
  const gen = ++d.confirmGen;
  cx.timer.after(CONFIRM_MS, (cx) => {
    if (view.state.detail === d && d.confirmGen === gen && d.confirm === what) {
      d.confirm = null;
      cx.notify();
    }
  });
  cx.notify();
}

// ほかの操作のクリック。確認中の状態を解く
export function act(view, fn) {
  return (e, cx) => {
    const d = view.state.detail;
    if (d) d.confirm = null;
    fn(e, cx);
    cx.notify();
  };
}

function topBar(view) {
  const t = theme();
  const d = view.state.detail;
  return h_flex().flex_none().h(36).px(8).items_center().justify_between()
    .child(h_flex().id("gh-prs-back").flex_none().h(28).px(6).gap(4).rounded(6).items_center().cursor_pointer()
      .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover))
      .on_click(act(view, () => closeDetail(view)))
      .child("←").child("Pull requests"))
    .child(h_flex().flex_1().min_w(0).justify_end().pr(6).text_size(11.5).text_color(t.muted)
      .font_family(String(settings().font_family))
      .child(div().min_w(0).truncate().child(d.repo))
      .child(div().flex_none().child(`#${d.number}`)));
}

function titleBlock(pr) {
  const t = theme();
  const mono = String(settings().font_family);
  const [label, color] = {
    MERGED: ["Merged", t.ansi5],
    CLOSED: ["Closed", t.ansi1],
  }[pr.state] ?? (pr.isDraft ? ["Draft", t.muted] : ["Open", t.ansi2]);
  return v_flex().flex_none().px(16).pt(2).pb(14).gap(8)
    .child(h_flex().gap(8).items_center()
      .child(div().h(20).px(8).rounded_full().text_size(11.5).font_medium()
        .bg(t.raised).text_color(color).child(label))
      .child(div().text_size(12).text_color(t.muted).child(`#${pr.number}`)))
    .child(div().text_size(16).font_semibold().line_height("23px").child(pr.title))
    .child(h_flex().flex_wrap().gap(4).text_size(12).text_color(t.muted)
      .child(`${pr.author} wants to merge into`)
      .child(div().font_family(mono).text_color(t.foreground).child(pr.baseRefName))
      .child("from")
      .child(div().font_family(mono).text_color(t.foreground).child(pr.headRefName)));
}

function tabs(view) {
  const t = theme();
  const cur = view.state.detailTab;
  return h_flex().flex_none().gap(18).px(14).border_b_1().border_color(t.border).children(
    DETAIL_TABS.map((dt) => {
      const on = dt.key === cur;
      return h_flex().id(`gh-prs-dtab-${dt.key}`).h(38).items_center().cursor_pointer()
        .text_size(12.5).border_b(2).border_color(on ? t.foreground : t.surface)
        .text_color(on ? t.foreground : t.muted)
        .on_click(act(view, () => { view.state.detailTab = dt.key; }))
        .child(dt.label);
    }));
}

function stateMessage(view) {
  const t = theme();
  const d = view.state.detail;
  if (d.phase === "loading") {
    return h_flex().px(14).py(24).gap(6).text_size(12).text_color(t.muted)
      .child(div().frames(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], 90))
      .child("Loading pull request…");
  }
  const text = {
    "not-found": "gh was not found.",
    "not-logged-in": "gh is not logged in. Run gh auth login in a terminal.",
  }[d.phase] ?? (d.message || "Unknown error");
  return v_flex().px(14).py(24).gap(8).text_size(12).text_color(t.muted)
    .child(div().text_color(t.foreground).child("Could not load the pull request."))
    .child(div().child(text))
    .child(h_flex().child(button("gh-prs-detail-retry", "Retry",
      { h: 28, onClick: (_e, cx) => loadDetail(view, cx) })));
}

function commentBar(view) {
  const t = theme();
  const d = view.state.detail;
  const submit = (_e, cx) => {
    const body = view.commentBox.value();
    if (body.trim() === "") return;
    runOp(view, cx, "comment",
      () => view.gh.run(commentArgs({ repo: d.repo, number: d.number, body })),
      () => view.commentBox.set_value(""));
  };
  return h_flex().flex_none().gap(8).px(10).pt(10).items_end().border_t_1().border_color(t.border)
    .child(Textarea.new(view.commentBox).flex_1().min_w(0).px(10).py(6).rounded(8)
      .border_1().border_color(t.input).text_size(12))
    .child(button("gh-prs-comment", d.busy === "comment" ? "Commenting…" : "Comment",
      { h: 32, disabled: d.busy !== null, onClick: act(view, submit) }));
}

function footer(view) {
  const t = theme();
  const d = view.state.detail;
  const pr = d.pr;
  return v_flex().flex_none()
    .when(d.opError !== "", (el) => el.child(div().px(12).py(6).text_size(12).text_color(t.ansi1)
      .border_t_1().border_color(t.border).child(d.opError)))
    .when(view.state.detailTab === "overview", (el) => el.child(commentBar(view)))
    .child(h_flex().gap(8).p(10)
      .child(button("gh-prs-open-browser", "Open in browser", {
        grow: true, h: 32,
        onClick: act(view, () => { exec("open", [pr.url]).catch(() => {}); }),
      }))
      .child(button("gh-prs-open-worktree", h_flex().gap(6).items_center()
        .child(svg("mods/gh-prs/pr.svg").size(13)).child("Open in worktree"),
      { grow: true, h: 32, kind: "primary", onClick: act(view, () => {}) })));
}

// PR の詳細: 戻る、タイトル、タブ、中身、下部の操作
export function renderDetail(view, cx) {
  const t = theme();
  const d = view.state.detail;
  const root = v_flex().size_full().bg(t.surface).text_size(13).text_color(t.foreground)
    .child(topBar(view));
  if (!d.pr) return root.child(stateMessage(view));
  return root
    .child(titleBlock(d.pr))
    .child(tabs(view))
    .child(v_flex().id("gh-prs-detail-body").flex_1().min_h(0).overflow_y_scrollbar().p(14)
      .when(view.state.detailTab === "overview", (el) => el.child(renderOverview(view, cx))))
    .child(footer(view));
}

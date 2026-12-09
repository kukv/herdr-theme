import { div, svg } from "gpui-kit";
import { TextView, Textarea, h_flex, v_flex } from "gpui-base";
import { exec, settings, theme } from "herdr";
import {
  ISSUE_DETAIL_QUERY, avatarColor, issueCloseArgs, issueCommentArgs, issueTimeline, parseIssueDetail, quote,
  relativeTime, splitRepo, tintBg,
} from "./model.js";
import { labelTag } from "./list.js";
import { button, panelHeader } from "./ui.js";

const CONFIRM_MS = 5000;

export function openDetail(view, repo, number, cx) {
  closeDetail(view);
  view.state.detail = {
    repo, number, phase: "loading", issue: null, message: "", gen: 0,
    busy: null, opError: "", confirm: null, confirmGen: 0, closing: false,
  };
  view.commentBox.set_value("");
  view.closeBox.set_value("");
  loadDetail(view, cx);
}

export function closeDetail(view) {
  view.state.detail = null;
}

// 詳細を取り直す。古い取得の結果は捨てる
function loadDetail(view, cx) {
  const d = view.state.detail;
  if (!d) return;
  const gen = ++d.gen;
  cx.notify();
  cx.spawn(async (cx) => {
    const { owner, name } = splitRepo(d.repo);
    let r;
    try {
      r = await view.gh.graphql(ISSUE_DETAIL_QUERY, { owner, name, number: d.number });
    } catch (e) {
      r = { state: "error", message: String(e?.message ?? e) };
    }
    if (view.state.detail !== d || d.gen !== gen) return;
    let issue = null;
    if (r.state === "ok") {
      try {
        issue = parseIssueDetail(r.data, d.repo);
      } catch {
        r = { state: "error", message: "Issue not found." };
      }
    }
    if (issue) {
      d.issue = issue;
      d.phase = "ready";
      d.opError = "";
    } else if (d.issue) {
      d.opError = r.message || "Could not reload the issue.";
    } else {
      d.phase = r.state;
      d.message = r.message ?? "";
    }
    cx.notify();
  });
}

// 書き込み操作を 1 つずつ実行する。成功したら取り直し、失敗したら message を出す
function runOp(view, cx, key, task, onOk) {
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
      if (onOk) onOk(cx);
      loadDetail(view, cx);
    } else {
      d.opError = r.message || "The command failed.";
    }
    cx.notify();
  });
}

// Close の確認。5 秒たつか、ほかの操作をすると元に戻る
function askConfirm(view, cx, what) {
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
function act(view, fn) {
  return (e, cx) => {
    const d = view.state.detail;
    if (d) d.confirm = null;
    fn(e, cx);
    cx.notify();
  };
}

// URL をブラウザで開く。開けなかったら opError に出す
function openUrl(view, cx, url) {
  const d = view.state.detail;
  cx.spawn(async (cx) => {
    let ok;
    try {
      ok = (await exec("open", [url])).code === 0;
    } catch {
      ok = false;
    }
    if (ok || view.state.detail !== d) return;
    d.opError = "Could not open the browser.";
    cx.notify();
  });
}

function topBar(view) {
  const t = theme();
  const d = view.state.detail;
  return h_flex().flex_none().h(36).px(8).items_center().justify_between()
    .child(h_flex().id("gh-issues-back").flex_none().h(28).px(6).gap(4).rounded(6).items_center().cursor_pointer()
      .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover))
      .on_click(act(view, () => closeDetail(view)))
      .child(svg("mods/gh-issues/chevron-left.svg").size(14)).child("Issues"))
    .child(h_flex().flex_1().min_w(0).gap(4).items_center().justify_end()
      .child(div().min_w(0).truncate().text_size(11.5).text_color(t.muted)
        .font_family(String(settings().font_family)).child(d.repo))
      .when(d.issue !== null, (el) => el.child(h_flex().id("gh-issues-open-browser").flex_none().size(28)
        .rounded(6).items_center().justify_center().cursor_pointer().text_color(t.muted)
        .hover((s) => s.bg(t.hover))
        .on_click(act(view, (_e, cx) => openUrl(view, cx, d.issue.url)))
        .child(svg("mods/gh-issues/external.svg").size(13)))));
}

function titleBlock(issue) {
  const t = theme();
  const [label, color] = issue.state === "OPEN" ? ["Open", t.ansi2] : ["Closed", t.ansi5];
  const n = issue.comments.length;
  const age = relativeTime(issue.createdAt, Date.now());
  return v_flex().flex_none().px(16).pt(2).pb(14).gap(8).border_b_1().border_color(t.border)
    .child(h_flex().gap(8).items_center()
      .child(h_flex().h(20).px(8).rounded_full().items_center().text_size(11.5).font_medium()
        .bg(tintBg(color, 0.14)).text_color(color).child(label))
      .child(div().text_size(12).text_color(t.muted).child(`#${issue.number}`)))
    .child(div().text_size(16).font_semibold().line_height("23px").child(issue.title))
    .child(div().text_size(12).text_color(t.muted)
      .child(`${issue.author} opened this ${age === "now" ? "just now" : `${age} ago`} · ${n} comment${n === 1 ? "" : "s"}`));
}

function stateMessage(view) {
  const t = theme();
  const d = view.state.detail;
  if (d.phase === "loading") {
    return h_flex().px(14).py(24).gap(6).text_size(12).text_color(t.muted)
      .child(div().frames(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], 90))
      .child("Loading issue…");
  }
  const text = {
    "not-found": "gh was not found.",
    "not-logged-in": "gh is not logged in. Run gh auth login in a terminal.",
  }[d.phase] ?? (d.message || "Unknown error");
  return v_flex().px(14).py(24).gap(8).text_size(12).text_color(t.muted)
    .child(div().text_color(t.foreground).child("Could not load the issue."))
    .child(div().child(text))
    .child(h_flex().child(button("gh-issues-detail-retry", "Retry",
      {
        h: 28,
        onClick: (_e, cx) => {
          d.phase = "loading";
          loadDetail(view, cx);
        },
      })));
}

function heading(text) {
  return div().text_size(12).font_medium().text_color(theme().muted).child(text);
}

// ユーザーごとに色を付けた丸。担当者は 18 (9.5px の文字)、コメントは 20 (10px)
function avatar(login, size = 20) {
  return div().flex_none().size(size).rounded_full().bg(avatarColor(login)).flex().items_center().justify_center()
    .text_size(size === 18 ? 9.5 : 10).child((login[0] ?? "?").toUpperCase());
}

function markdown(id, text) {
  return TextView.markdown(id, text).selectable(true).text_size(13).line_height("21px");
}

function none() {
  return div().text_color(theme().dim).child("None");
}

function metaRow(label, value) {
  const t = theme();
  return h_flex().items_center()
    .child(div().flex_none().w(96).text_color(t.muted).child(label))
    .child(div().flex_1().min_w(0).child(value));
}

// Assignees、Labels、Milestone、Linked PR。Linked PR を押すとブラウザで開く
function meta(view) {
  const t = theme();
  const issue = view.state.detail.issue;
  const assignees = issue.assignees.length === 0 ? none()
    : h_flex().flex_wrap().gap(10).children(issue.assignees.map((login) =>
      h_flex().gap(6).items_center().child(avatar(login, 18)).child(login)));
  const labels = issue.labels.length === 0 ? none()
    : h_flex().flex_wrap().gap(6).children(issue.labels.map(labelTag));
  const milestone = issue.milestone === null ? none() : div().child(issue.milestone);
  const linked = issue.linkedPrs.length === 0 ? none()
    : v_flex().gap(4).children(issue.linkedPrs.map((p, i) =>
      h_flex().id(`gh-issues-linked-${i}`).min_w(0).gap(6).items_center().cursor_pointer()
        .hover((s) => s.opacity(0.85))
        .on_click(act(view, (_e, cx) => openUrl(view, cx, p.url)))
        .child(svg("mods/gh-issues/pr.svg").flex_none().size(13)
          .text_color({ MERGED: t.ansi5, CLOSED: t.ansi1 }[p.state] ?? t.ansi2))
        .child(div().min_w(0).truncate()
          .child(`${p.repo === issue.repo ? "" : p.repo}#${p.number} ${p.title}`))));
  return v_flex().gap(10).text_size(12.5)
    .child(metaRow("Assignees", assignees))
    .child(metaRow("Labels", labels))
    .child(metaRow("Milestone", milestone))
    .child(metaRow("Linked PR", linked));
}

function comments(view) {
  const t = theme();
  const issue = view.state.detail.issue;
  const now = Date.now();
  const quoteReply = (c) => act(view, () => {
    const cur = view.commentBox.value();
    view.commentBox.set_value(cur.trim() === "" ? quote(c.body) : `${cur.replace(/\n+$/, "")}\n\n${quote(c.body)}`);
    view.commentBox.focus();
  });
  const comment = (c, i) => h_flex().gap(8).items_start()
    .child(avatar(c.author))
    .child(v_flex().flex_1().min_w(0).gap(3)
      .child(h_flex().gap(4).text_size(12)
        .child(div().font_medium().child(c.author))
        .child(div().text_color(t.muted).child(`· ${relativeTime(c.createdAt, now)}`)))
      .child(markdown(`gh-issues-c-${i}`, c.body))
      .child(h_flex().child(button(`gh-issues-quote-${i}`, "Quote reply",
        { kind: "ghost", h: 22, px: 0, onClick: quoteReply(c) }))));
  // タイムラインの出来事: 「↗ {user} linked #N · 1h」
  const event = (e) => h_flex().gap(6).items_center().text_size(12).text_color(t.muted)
    .child(div().flex_none().w(20).flex().justify_center().child("↗"))
    .child(div().min_w(0).truncate()
      .child(`${e.actor} ${e.kind} #${e.number} · ${relativeTime(e.createdAt, now)}`));
  return v_flex().gap(12)
    .child(heading("Comments"))
    .children(issueTimeline(issue).map((x) => x.type === "comment" ? comment(x.item, x.index) : event(x.item)));
}

function commentBar(view) {
  const t = theme();
  const d = view.state.detail;
  const submit = (_e, cx) => {
    const body = view.commentBox.value();
    if (body.trim() === "") return;
    runOp(view, cx, "comment",
      () => view.gh.run(issueCommentArgs({ repo: d.repo, number: d.number, body })),
      () => view.commentBox.set_value(""));
  };
  const open = d.issue.state === "OPEN";
  return h_flex().flex_none().gap(8).p(10).items_end().border_t_1().border_color(t.border)
    .child(Textarea.new(view.commentBox).flex_1().min_w(0).min_h(32).px(10).py(6).rounded(8)
      .border_1().border_color(t.border).text_size(12))
    .when(open, (el) => el.child(button("gh-issues-close-open", "Close issue", {
      h: 32, disabled: d.busy !== null,
      onClick: act(view, () => { d.closing = !d.closing; }),
    })))
    .child(button("gh-issues-comment", d.busy === "comment" ? "Commenting…" : "Comment",
      { h: 32, px: 14, kind: "primary", disabled: d.busy !== null, onClick: act(view, submit) }));
}

function closeBox(view) {
  const t = theme();
  const d = view.state.detail;
  const busy = d.busy !== null;
  const close = (_e, cx) => {
    if (d.confirm !== "close") return askConfirm(view, cx, "close");
    const comment = view.closeBox.value();
    runOp(view, cx, "close", () => view.gh.run(issueCloseArgs({ repo: d.repo, number: d.number, comment })),
      (cx) => { view.closeBox.set_value(""); d.closing = false; view.refresh(cx); });
  };
  return v_flex().flex_none().gap(8).px(10).pt(10).border_t_1().border_color(t.border)
    .child(div().text_size(12).text_color(t.muted).child("Close comment (optional)"))
    .child(Textarea.new(view.closeBox).w_full().px(10).py(8).rounded(8)
      .border_1().border_color(t.input).text_size(12))
    .child(h_flex().gap(8).justify_end()
      .child(button("gh-issues-close-cancel", "Cancel", {
        kind: "ghost", disabled: busy, onClick: act(view, () => { d.closing = false; }),
      }))
      .child(button("gh-issues-close", d.busy === "close" ? "Closing…"
        : d.confirm === "close" ? "Confirm close" : "Close issue",
      { kind: "danger", disabled: busy, onClick: close })));
}

function footer(view) {
  const t = theme();
  const d = view.state.detail;
  const open = d.issue.state === "OPEN";
  return v_flex().flex_none()
    .when(d.opError !== "", (el) => el.child(div().px(12).py(6).text_size(12).text_color(t.ansi1)
      .border_t_1().border_color(t.border).child(d.opError)))
    .when(open && d.closing, (el) => el.child(closeBox(view)))
    .child(commentBar(view));
}

// Issue の詳細: 戻る、タイトル、メタ情報、本文、コメント、下部の操作
export function renderDetail(view, _cx) {
  const t = theme();
  const d = view.state.detail;
  const root = v_flex().size_full().bg(t.surface).text_size(13).text_color(t.foreground)
    .child(panelHeader(view, { mod: "gh-issues", icon: "issue.svg", title: "Issues" }))
    .child(topBar(view));
  if (!d.issue) return root.child(stateMessage(view));
  const issue = d.issue;
  return root
    .child(titleBlock(issue))
    .child(v_flex().id("gh-issues-detail-body").flex_1().min_h(0).overflow_y_scrollbar().p(14).gap(18)
      .child(meta(view))
      .child(v_flex().gap(8).child(heading("Description")).child(markdown("gh-issues-desc", issue.body)))
      .when(issue.comments.length + issue.events.length > 0, (el) => el.child(comments(view))))
    .child(footer(view));
}

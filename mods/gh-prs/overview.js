import { div, svg } from "gpui-kit";
import { Checkbox, Input, Popover, Textarea, h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";
import {
  avatarColor, closeArgs, hunkDiffLines, mentionReply, mergeArgs, mergeBlocked, mergeBlockers, prTimeline, relativeTime,
  replyThreadMutation, resolveThreadMutation, threadWhere, tintBg,
} from "./model.js";
import { act, askConfirm, runOp } from "./detail.js";
import { button, markdownView } from "./ui.js";
import { renderPatch } from "./diff.js";

const METHOD_LABELS = { squash: "Squash", merge: "Merge commit", rebase: "Rebase" };
const MERGE_LABELS = { squash: "Squash and merge", merge: "Create a merge commit", rebase: "Rebase and merge" };
const HUNK_LINES = 4;

function heading(text) {
  return div().text_size(12).font_medium().text_color(theme().muted).child(text);
}

// ユーザーごとに色を付けた丸。メタ情報は 18 (9.5px の文字)、コメントは 20 (10px)
function avatar(login, size = 20) {
  return div().flex_none().size(size).rounded_full().bg(avatarColor(login)).flex().items_center().justify_center()
    .text_size(size === 18 ? 9.5 : 10).child((login[0] ?? "?").toUpperCase());
}

function statusRow(icon, color, label, note, last) {
  const t = theme();
  return h_flex().h(36).px(12).gap(10).items_center()
    .when(!last, (el) => el.border_b_1().border_color(t.border))
    .child(div().w(14).text_color(color).child(icon))
    .child(div().flex_1().min_w(0).truncate().child(label))
    .when(note !== "", (el) => el.child(div().flex_none().text_size(11.5).text_color(t.muted).child(note)));
}

function statusBox(pr) {
  const t = theme();
  const failing = pr.checks.filter((c) => c.state === "failure");
  const checks = {
    passing: ["✓", t.ansi2, "All checks passed", ""],
    failing: ["✕", t.ansi1, `${failing.length} failing check${failing.length === 1 ? "" : "s"}`,
      failing[0]?.name ?? ""],
    pending: ["●", t.ansi3, "Checks pending", ""],
    none: ["–", t.muted, "No checks", ""],
  }[pr.status.checks];
  const approved = pr.reviewers.filter((r) => r.state === "APPROVED").length;
  // レビューが要らないときは「N of M approved」を出さない
  const ofReviewers = pr.reviewers.length > 0 && pr.status.review !== "none"
    ? `${approved} of ${pr.reviewers.length} approved` : "";
  const review = {
    approved: ["✓", t.ansi2, "Approved", ofReviewers],
    changes_requested: ["✕", t.ansi1, "Changes requested", ofReviewers],
    review_required: ["●", t.ansi3, "Review required", ofReviewers],
    none: ["–", t.muted, "No review required", ofReviewers],
  }[pr.status.review];
  const conflicts = {
    clean: ["✓", t.ansi2, `No conflicts with ${pr.baseRefName}`, ""],
    conflicting: ["✕", t.ansi1, `Conflicts with ${pr.baseRefName}`, ""],
    unknown: ["●", t.muted, "Checking for conflicts", ""],
  }[pr.status.conflicts];
  return v_flex().rounded(8).border_1().border_color(t.border).bg(t.raised).overflow_hidden()
    .child(statusRow(...checks, false))
    .child(statusRow(...review, false))
    .child(statusRow(...conflicts, true));
}

function markdown(view, id, text) {
  return markdownView(id, text, view.state.detail.openDetails);
}

const REVIEW_STATES = {
  APPROVED: ["✓ Approved", "ansi2"],
  CHANGES_REQUESTED: ["✕ Changes requested", "ansi1"],
  COMMENTED: ["Commented", "muted"],
  DISMISSED: ["Dismissed", "muted"],
  PENDING: ["Pending", "muted"],
};

function none() {
  return div().text_color(theme().dim).child("None");
}

function metaRow(label, value) {
  const t = theme();
  return h_flex().items_center()
    .child(div().flex_none().w(96).text_color(t.muted).child(label))
    .child(div().flex_1().min_w(0).child(value));
}

function labelTag(l) {
  return div().flex_none().px(6).rounded(4).text_size(11).line_height("16px")
    .bg(tintBg(l.color, 0.12)).text_color(`#${l.color}`).child(l.name);
}

// Reviewers、Assignees、Labels、Milestone。Issue の詳細と同じ並び
function meta(pr) {
  const t = theme();
  const reviewers = pr.reviewers.length === 0 ? none()
    : v_flex().gap(6).children(pr.reviewers.map((r) => {
      const [label, color] = REVIEW_STATES[r.state] ?? [r.state, "muted"];
      return h_flex().gap(6).items_center()
        .child(avatar(r.login, 18))
        .child(div().min_w(0).truncate().child(r.login))
        .child(div().flex_none().text_size(12).text_color(t[color]).child(label));
    }));
  const assignees = pr.assignees.length === 0 ? none()
    : h_flex().flex_wrap().gap(10).children(pr.assignees.map((login) =>
      h_flex().gap(6).items_center().child(avatar(login, 18)).child(login)));
  const labels = pr.labels.length === 0 ? none()
    : h_flex().flex_wrap().gap(6).children(pr.labels.map(labelTag));
  const milestone = pr.milestone === null ? none() : div().child(pr.milestone);
  return v_flex().gap(10).text_size(12.5)
    .child(metaRow("Reviewers", reviewers))
    .child(metaRow("Assignees", assignees))
    .child(metaRow("Labels", labels))
    .child(metaRow("Milestone", milestone));
}

// Merge の見出しの右の「Method {方法} ⌄」。押すと許可された方法だけのメニューを開く
function methodMenu(view) {
  const t = theme();
  const d = view.state.detail;
  const trigger = h_flex().id("gh-prs-method").flex_none().h(26).px(9).gap(6).rounded(7).items_center()
    .border_1().border_color(t.input).text_size(12).text_color(t.foreground).cursor_pointer()
    .child(div().text_color(t.muted).child("Method"))
    .child(METHOD_LABELS[d.method])
    .child(svg("mods/gh-prs/chevron-down.svg").flex_none().size(10).text_color(t.foreground));
  const item = (m) => h_flex().id(`gh-prs-method-${m}`).h(30).px(8).gap(6).rounded(6).items_center()
    .cursor_pointer().text_size(12.5).text_color(t.foreground)
    .when(m === d.method, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => { d.method = m; d.methodOpen = false; d.confirm = null; cx.notify(); })
    .child(div().flex_none().w(14).child(m === d.method ? "✓" : ""))
    .child(METHOD_LABELS[m]);
  return Popover.new("gh-prs-method-menu").anchor("top_right").open(d.methodOpen)
    .on_open_change((open, cx) => { d.methodOpen = open; d.confirm = null; cx.notify(); })
    .trigger(trigger)
    .content(v_flex().w(180).mt(4).p(4).bg(t.popover).border_1().border_color(t.input).rounded(9)
      .shadow_lg().children(d.pr.mergeMethods.map(item)));
}

// Merge のボタン。条件を満たしていなければ無効、強制のときは ansi3 の色。
// コンフリクトは強制しても飛ばせないので、常に無効
function mergeButton(label, { blocked, conflicting, forcing, busy, onClick }) {
  const t = theme();
  const off = conflicting || (blocked && !forcing);
  return h_flex().id("gh-prs-merge").flex_1().h(32).rounded(8).items_center().justify_center().text_size(12)
    .bg(off ? t.raised : forcing ? t.ansi3 : t.solid)
    .text_color(off ? t.muted : forcing ? t.background : t.solid_foreground)
    .when(busy, (el) => el.opacity(0.5))
    .when(!off && !busy, (el) => el.cursor_pointer().hover((s) => s.opacity(0.85)).on_click(onClick))
    .child(label);
}

function mergeBox(view) {
  const t = theme();
  const d = view.state.detail;
  const pr = d.pr;
  const busy = d.busy !== null;
  const canMerge = !pr.isDraft && pr.mergeMethods.length > 0;
  const blocked = mergeBlocked(pr.mergeStateStatus);
  const conflicting = pr.status.conflicts === "conflicting";
  const forcing = pr.canAdmin && d.admin;
  const warning = forcing
    ? mergeBlockers(pr.status, pr.checks.filter((c) => c.state === "failure").length, pr.mergeStateStatus) : null;
  const merge = (_e, cx) => {
    if (conflicting || (blocked && !forcing)) return;
    if (d.confirm !== "merge") return askConfirm(view, cx, "merge");
    runOp(view, cx, "merge", () => view.gh.run(
      mergeArgs({ repo: d.repo, number: d.number, method: d.method, admin: pr.canAdmin && d.admin })),
    (cx) => view.refresh(cx), "merge");
  };
  const close = (_e, cx) => {
    if (d.confirm !== "close") return askConfirm(view, cx, "close");
    const comment = view.closeBox.value();
    runOp(view, cx, "close", () => view.gh.run(closeArgs({ repo: d.repo, number: d.number, comment })),
      (cx) => { view.closeBox.set_value(""); view.refresh(cx); }, "close");
  };
  const mergeLabel = d.busy === "merge" || d.settling === "merge" ? "Merging…"
    : d.confirm === "merge" ? "Confirm merge" : MERGE_LABELS[d.method];
  return v_flex().p(12).gap(10).rounded(8).border_1().border_color(t.border)
    .child(h_flex().items_center().justify_between()
      .child(heading("Merge"))
      .when(canMerge, (el) => el.child(methodMenu(view))))
    .when(pr.isDraft, (el) => el.child(div().text_size(12).text_color(t.muted)
      .child("Draft — mark ready for review on GitHub to merge")))
    .when(canMerge && pr.canAdmin, (el) => el.child(Checkbox.new("gh-prs-admin").checked(d.admin)
      .on_change((v, cx) => { d.confirm = null; d.admin = v; cx.notify(); })
      .flex().gap(8).items_start().cursor_pointer().text_size(12.5).line_height("19px")
      .child(div().flex_none().mt(3).size(14).rounded(3).border_1().items_center().justify_center()
        .flex().text_size(10)
        .border_color(d.admin ? t.ansi3 : t.input).bg(d.admin ? t.ansi3 : t.surface)
        .text_color(t.surface).child(d.admin ? "✓" : ""))
      .child(v_flex().min_w(0)
        .child("Merge without waiting for requirements")
        .child(div().text_size(11.5).line_height("17px").text_color(t.muted)
          .child("Bypass branch rules (admin only)")))))
    .when(warning !== null, (el) => el.child(div().px(8).py(6).rounded(6).bg(tintBg(t.ansi3, 0.1))
      .text_size(11.5).line_height("17px").text_color(t.ansi3).child(warning)))
    .child(h_flex().gap(8)
      .when(canMerge, (el) => el.child(mergeButton(mergeLabel, { blocked, conflicting, forcing, busy, onClick: merge })))
      .child(button("gh-prs-close-open", "Close…", {
        h: 32, px: 14, disabled: busy, onClick: act(view, () => { d.closing = !d.closing; }),
      })))
    .when(d.closing, (el) => el.child(v_flex().gap(8).pt(10).border_t_1().border_color(t.border)
      .child(v_flex().gap(6)
        .child(div().text_size(12).text_color(t.muted).child("Comment (optional)"))
        .child(Textarea.new(view.closeBox).w_full().h(60).px(10).py(8).rounded(8)
          .border_1().border_color(t.input).focus((s) => s.border_color(t.accent)).text_size(12)))
      .child(h_flex().gap(8).justify_end()
        .child(button("gh-prs-close-cancel", "Cancel", {
          kind: "ghost", disabled: busy, onClick: act(view, () => { d.closing = false; }),
        }))
        .child(button("gh-prs-close", d.busy === "close" || d.settling === "close" ? "Closing…"
          : d.confirm === "close" ? "Confirm close" : "Close pull request",
        { kind: "danger", disabled: busy, onClick: close })))));
}

function commentItem(view, id, c, now, extra) {
  const t = theme();
  return h_flex().gap(8).items_start()
    .child(avatar(c.author))
    .child(v_flex().flex_1().min_w(0).gap(3)
      .child(h_flex().gap(4).text_size(12)
        .child(div().font_medium().child(c.author))
        .child(div().text_color(t.muted).child(`· ${relativeTime(c.createdAt, now)}`)))
      .child(markdown(view, id, c.body))
      .when(extra !== null, (el) => el.child(extra)));
}

function thread(view, th, now) {
  const t = theme();
  const d = view.state.detail;
  const busy = d.busy !== null;
  const reply = view.replies.get(th.id);
  const sendReply = (_e, cx) => {
    const body = reply.value();
    if (body.trim() === "") return;
    const m = replyThreadMutation(th.id, body);
    runOp(view, cx, `reply:${th.id}`, () => view.gh.graphql(m.query, m.vars), () => reply.set_value(""));
  };
  const resolve = (_e, cx) => {
    const m = resolveThreadMutation(th.id);
    runOp(view, cx, `resolve:${th.id}`, () => view.gh.graphql(m.query, m.vars));
  };
  const mono = String(settings().font_family);
  // 範囲のスレッドは範囲の行がすべて入るように出す
  const span = th.startLine != null && th.line != null ? th.line - th.startLine + 1 : 0;
  const hunk = hunkDiffLines(th.diffHunk, Math.max(HUNK_LINES, span));
  return v_flex().rounded(8).border_1().border_color(t.border).overflow_hidden()
    .child(div().px(10).py(6).bg(t.raised).border_b_1().border_color(t.border).text_size(11)
      .text_color(t.muted).font_family(mono).truncate().child(threadWhere(th)))
    .when(hunk.length > 0, (el) => el.child(div().border_b_1().border_color(t.border)
      .child(renderPatch({ id: `gh-prs-thread-hunk-${th.id}`, lines: hunk }))))
    .child(v_flex().p(10).gap(10)
      .children(th.comments.map((c, i) => commentItem(view, `gh-prs-t-${th.id}-${i}`, c, now, null)))
      .when(!th.resolved && reply !== undefined, (el) => el
        .child(h_flex().gap(6).pl(28)
          .child(Input.new(reply).flex_1().min_w(0).h(30).px(10).rounded(7)
            .border_1().border_color(t.input).text_size(12))
          .child(button(`gh-prs-reply-${th.id}`, d.busy === `reply:${th.id}` ? "Replying…" : "Reply",
            { kind: "primary", disabled: busy, onClick: act(view, sendReply) })))
        .child(h_flex().pl(28).child(button(`gh-prs-resolve-${th.id}`,
          d.busy === `resolve:${th.id}` ? "Resolving…" : "Resolve conversation",
          { kind: "ghost", h: 24, px: 0, disabled: busy, onClick: act(view, resolve) })))));
}

// 解決済みのスレッドは 1 件ずつ折りたたんだ行にし、クリックで開く
function resolvedThread(view, th, now) {
  const t = theme();
  const d = view.state.detail;
  const shown = d.openResolved.has(th.id);
  const row = h_flex().id(`gh-prs-resolved-${th.id}`).flex_none().h(34).px(10).gap(8).items_center()
    .rounded(8).border_1().border_color(t.border).text_size(12).text_color(t.muted).cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(act(view, () => {
      if (shown) d.openResolved.delete(th.id);
      else d.openResolved.add(th.id);
    }))
    .child(svg(`mods/gh-prs/${shown ? "chevron-down" : "chevron-right"}.svg`).flex_none().size(12))
    .child(div().min_w(0).truncate().font_family(String(settings().font_family)).text_size(11)
      .child(threadWhere(th)))
    .child(div().flex_1())
        .child(div().flex_none().child(`Resolved · ${th.comments.length}`));
  return shown ? v_flex().gap(8).child(row).child(thread(view, th, now)) : row;
}

// コードへのコメント（スレッド）と通常のコメントを分けず、古い順に 1 列で並べる
function conversation(view, now) {
  const d = view.state.detail;
  const reply = (c) => act(view, () => {
    view.commentBox.set_value(mentionReply(view.commentBox.value(), c.author));
    view.commentBox.focus();
  });
  return v_flex().gap(12)
    .child(heading("Conversation"))
    .children(prTimeline(d.pr).map((x) => {
      if (x.type === "thread") return x.item.resolved ? resolvedThread(view, x.item, now) : thread(view, x.item, now);
      return commentItem(view, `gh-prs-c-${x.index}`, x.item, now,
        h_flex().child(button(`gh-prs-reply-c-${x.index}`, "Reply",
          { kind: "ghost", h: 22, px: 0, onClick: reply(x.item) })));
    }));
}

// Overview: メタ情報、説明、会話（スレッドとコメントを時系列で）、状態、Merge
export function renderOverview(view, _cx) {
  const pr = view.state.detail.pr;
  const now = Date.now();
  return v_flex().gap(18)
    .child(meta(pr))
    .child(v_flex().gap(8).child(heading("Description")).child(markdown(view, "gh-prs-desc", pr.body)))
    .when(pr.threads.length + pr.comments.length > 0, (el) => el.child(conversation(view, now)))
    .when(pr.state === "OPEN", (el) => el.child(statusBox(pr)))
    .when(pr.state === "OPEN", (el) => el.child(mergeBox(view)));
}

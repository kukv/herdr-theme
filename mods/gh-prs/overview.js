import { div } from "gpui-kit";
import { Checkbox, Input, TextView, Textarea, h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";
import {
  closeArgs, mergeArgs, quote, relativeTime, replyThreadMutation, resolveThreadMutation,
} from "./model.js";
import { act, askConfirm, runOp } from "./detail.js";
import { button } from "./ui.js";

const METHOD_LABELS = { squash: "Squash", merge: "Merge commit", rebase: "Rebase" };
const MERGE_LABELS = { squash: "Squash and merge", merge: "Create a merge commit", rebase: "Rebase and merge" };

function heading(text) {
  return div().text_size(12).font_medium().text_color(theme().muted).child(text);
}

function avatar(login) {
  const t = theme();
  return div().flex_none().size(20).rounded_full().bg(t.raised).flex().items_center().justify_center()
    .text_size(10).child((login[0] ?? "?").toUpperCase());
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
  const ofReviewers = pr.reviewers.length > 0 ? `${approved} of ${pr.reviewers.length} approved` : "";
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
  return v_flex().rounded(8).border_1().border_color(t.border).bg(t.raised)
    .child(statusRow(...checks, false))
    .child(statusRow(...review, false))
    .child(statusRow(...conflicts, true));
}

function markdown(id, text) {
  return TextView.markdown(id, text).selectable(true).text_size(13).line_height("21px");
}

const REVIEW_STATES = {
  APPROVED: ["✓ Approved", "ansi2"],
  CHANGES_REQUESTED: ["✕ Changes requested", "ansi1"],
  COMMENTED: ["Commented", "muted"],
  DISMISSED: ["Dismissed", "muted"],
  PENDING: ["Pending", "muted"],
};

function people(pr) {
  const t = theme();
  return v_flex().gap(18)
    .when(pr.reviewers.length > 0, (el) => el.child(v_flex().gap(8).child(heading("Reviewers"))
      .children(pr.reviewers.map((r) => {
        const [label, color] = REVIEW_STATES[r.state] ?? [r.state, "muted"];
        return h_flex().gap(8).items_center()
          .child(avatar(r.login))
          .child(div().flex_1().min_w(0).truncate().child(r.login))
          .child(div().flex_none().text_size(12).text_color(t[color]).child(label));
      }))))
    .when(pr.labels.length > 0, (el) => el.child(v_flex().gap(8).child(heading("Labels"))
      .child(h_flex().flex_wrap().gap(6).children(pr.labels.map((l) =>
        h_flex().gap(5).px(8).py(2).rounded_full().border_1().border_color(t.input).items_center()
          .text_size(11.5).text_color(t.foreground)
          .child(div().size(7).rounded_full().bg(`#${l.color}`))
          .child(l.name))))));
}

function mergeBox(view) {
  const t = theme();
  const d = view.state.detail;
  const pr = d.pr;
  const busy = d.busy !== null;
  const merge = (_e, cx) => {
    if (d.confirm !== "merge") return askConfirm(view, cx, "merge");
    runOp(view, cx, "merge", () => view.gh.run(
      mergeArgs({ repo: d.repo, number: d.number, method: d.method, admin: pr.canAdmin && d.admin })),
    (cx) => view.refresh(cx));
  };
  const close = (_e, cx) => {
    if (d.confirm !== "close") return askConfirm(view, cx, "close");
    const comment = view.closeBox.value();
    runOp(view, cx, "close", () => view.gh.run(closeArgs({ repo: d.repo, number: d.number, comment })),
      (cx) => { view.closeBox.set_value(""); d.closing = false; view.refresh(cx); });
  };
  const mergeLabel = d.busy === "merge" ? "Merging…"
    : d.confirm === "merge" ? "Confirm merge" : MERGE_LABELS[d.method];
  return v_flex().p(12).gap(10).rounded(8).border_1().border_color(t.border)
    .child(heading("Merge"))
    .when(pr.isDraft, (el) => el.child(div().text_size(12).text_color(t.muted)
      .child("Draft — mark ready for review on GitHub to merge")))
    .when(!pr.isDraft && pr.mergeMethods.length > 0, (el) => el
      .child(h_flex().gap(2).p(2).rounded(7).bg(t.raised).children(pr.mergeMethods.map((m) =>
        h_flex().id(`gh-prs-method-${m}`).flex_1().h(24).rounded(5).items_center().justify_center()
          .text_size(12).cursor_pointer()
          .when(m === d.method, (el) => el.bg(t.selected).text_color(t.foreground))
          .when(m !== d.method, (el) => el.text_color(t.muted))
          .on_click(act(view, () => { d.method = m; }))
          .child(METHOD_LABELS[m]))))
      .when(pr.canAdmin, (el) => el.child(Checkbox.new("gh-prs-admin").checked(d.admin)
        .on_change((v, cx) => { d.confirm = null; d.admin = v; cx.notify(); })
        .flex().gap(8).items_center().cursor_pointer().text_size(12.5)
        .child(div().flex_none().size(14).rounded(3).border_1().items_center().justify_center()
          .flex().text_size(10)
          .border_color(d.admin ? t.ansi3 : t.input).bg(d.admin ? t.ansi3 : t.surface)
          .text_color(t.surface).child(d.admin ? "✓" : ""))
        .child("Merge without waiting for requirements (--admin)"))))
    .child(h_flex().gap(8)
      .when(!pr.isDraft && pr.mergeMethods.length > 0, (el) => el.child(button("gh-prs-merge", mergeLabel,
        { grow: true, h: 32, kind: "primary", disabled: busy, onClick: merge })))
      .child(button("gh-prs-close-open", "Close…", {
        h: 32, disabled: busy, onClick: act(view, () => { d.closing = !d.closing; }),
      })))
    .when(d.closing, (el) => el.child(v_flex().gap(8).pt(10).border_t_1().border_color(t.border)
      .child(div().text_size(12).text_color(t.muted).child("Comment (optional)"))
      .child(Textarea.new(view.closeBox).w_full().px(10).py(8).rounded(8)
        .border_1().border_color(t.input).text_size(12))
      .child(h_flex().gap(8).justify_end()
        .child(button("gh-prs-close-cancel", "Cancel", {
          kind: "ghost", disabled: busy, onClick: act(view, () => { d.closing = false; }),
        }))
        .child(button("gh-prs-close", d.busy === "close" ? "Closing…"
          : d.confirm === "close" ? "Confirm close" : "Close pull request",
        { kind: "danger", disabled: busy, onClick: close })))));
}

function commentItem(id, c, now, extra) {
  const t = theme();
  return h_flex().gap(8).items_start()
    .child(avatar(c.author))
    .child(v_flex().flex_1().min_w(0).gap(3)
      .child(h_flex().gap(4).text_size(12)
        .child(div().font_medium().child(c.author))
        .child(div().text_color(t.muted).child(`· ${relativeTime(c.createdAt, now)}`)))
      .child(markdown(id, c.body))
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
  const where = th.line == null ? th.path : `${th.path}:${th.line}`;
  return v_flex().rounded(8).border_1().border_color(t.border)
    .child(div().px(10).py(6).bg(t.raised).border_b_1().border_color(t.border).text_size(11)
      .text_color(t.muted).font_family(String(settings().font_family)).truncate().child(where))
    .child(v_flex().p(10).gap(10)
      .children(th.comments.map((c, i) => commentItem(`gh-prs-t-${th.id}-${i}`, c, now, null)))
      .when(!th.resolved && reply !== undefined, (el) => el
        .child(h_flex().gap(6).pl(28)
          .child(Input.new(reply).flex_1().min_w(0).h(30).px(10).rounded(7)
            .border_1().border_color(t.input).text_size(12))
          .child(button(`gh-prs-reply-${th.id}`, d.busy === `reply:${th.id}` ? "Replying…" : "Reply",
            { kind: "primary", disabled: busy, onClick: act(view, sendReply) })))
        .child(h_flex().pl(28).child(button(`gh-prs-resolve-${th.id}`,
          d.busy === `resolve:${th.id}` ? "Resolving…" : "Resolve conversation",
          { kind: "ghost", h: 24, disabled: busy, onClick: act(view, resolve) })))));
}

function threads(view, now) {
  const t = theme();
  const d = view.state.detail;
  const open = d.pr.threads.filter((th) => !th.resolved);
  const resolved = d.pr.threads.filter((th) => th.resolved);
  return v_flex().gap(12)
    .child(heading("Review threads"))
    .children(open.map((th) => thread(view, th, now)))
    .when(resolved.length > 0, (el) => el
      .child(h_flex().id("gh-prs-resolved").h(34).px(10).gap(8).items_center().rounded(8)
        .border_1().border_color(t.border).text_size(12).text_color(t.muted).cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click(act(view, () => { d.showResolved = !d.showResolved; }))
        .child(d.showResolved ? "▾" : "▸")
        .child(`${resolved.length} resolved`))
      .when(d.showResolved, (el) => el.children(resolved.map((th) => thread(view, th, now)))));
}

function conversation(view, now) {
  const d = view.state.detail;
  const quoteReply = (c) => act(view, () => {
    const cur = view.commentBox.value();
    view.commentBox.set_value(cur.trim() === "" ? quote(c.body) : `${cur.replace(/\n+$/, "")}\n\n${quote(c.body)}`);
    view.commentBox.focus();
  });
  return v_flex().gap(12)
    .child(heading("Conversation"))
    .children(d.pr.comments.map((c, i) => commentItem(`gh-prs-c-${i}`, c, now,
      h_flex().child(button(`gh-prs-quote-${i}`, "Quote reply",
        { kind: "ghost", h: 22, onClick: quoteReply(c) })))));
}

// Overview: 状態、説明、レビュアーとラベル、Merge、スレッド、会話
export function renderOverview(view, _cx) {
  const pr = view.state.detail.pr;
  const now = Date.now();
  return v_flex().gap(18)
    .child(statusBox(pr))
    .child(v_flex().gap(8).child(heading("Description")).child(markdown("gh-prs-desc", pr.body)))
    .child(people(pr))
    .when(pr.state === "OPEN", (el) => el.child(mergeBox(view)))
    .when(pr.threads.length > 0, (el) => el.child(threads(view, now)))
    .when(pr.comments.length > 0, (el) => el.child(conversation(view, now)));
}

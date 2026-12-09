import { div, svg } from "gpui-kit";
import { Radio, Textarea, TextareaState, VirtualListScrollHandle, h_flex, v_flex } from "gpui-base";
import { exec, settings, setShared, shared, theme } from "herdr";
import { diffViewWidth, renderDiffList, scrollToFile } from "./diff.js";
import { renderTree, treeToggle } from "./tree.js";
import { loadErrorView, loadingView } from "./card.js";
import { button } from "./ui.js";
import {
  REVIEW_HEAD_QUERY, canSubmitReview, commentCounts, contentWidth, diffRows, draftKey, dropDraft, dropDrafts, newDraftId,
  nextSavedDrafts, numberedPatchLines, outdatedDrafts, parsePrFiles, parseReviewHead, prFilesArgs, putDraft,
  rangePosition, relativeTime, replyThreadMutation, reviewEvents, reviewPosition, savedDrafts, threadWhere, splitRepo, submitReviewMutation, tintBg,
} from "./model.js";

const FILES_TIMEOUT = 60000;
const CONFIRM_MS = 5000;
const EVENT_LABELS = { COMMENT: "Comment", APPROVE: "Approve", REQUEST_CHANGES: "Request changes" };

// herdr のメインのタブに開く PR のレビューの画面。props は reviewTabProps(repo, number)
export function initReviewTab(view, p, cx) {
  view.review = {
    repo: p.repo, number: p.number, phase: "loading", message: "", gen: 0,
    head: null, files: [], collapsed: new Set(), tree: { collapsed: new Set(), hidden: false },
    // diff の仮想リスト。rows は diffRows の行（開閉・書き溜め・スレッド・表示幅が変わったら作り直す）
    list: { viewWidth: 0, shift: false, handle: VirtualListScrollHandle.new() }, rows: null,
    // drafts は書き溜め、outdated は今の diff に行がない書き溜めの id、pushed は保存後に push されたか
    drafts: [], outdated: new Set(), pushed: false,
    // compose は下部の入力欄の位置（id は編集中の書き溜め、新しいコメントなら null）
    // reply はスレッドへの返信のモード（スレッドの id）で、replying は送信中、replyError は失敗の文言
    compose: null, replying: false, replyError: "",
    event: "COMMENT", confirm: false, confirmGen: 0, busy: false, error: "", submitted: false,
    // discard は Discard review の確認中か
    discard: false, discardGen: 0,
  };
  view.lineBox = TextareaState.new({ placeholder: "Leave a comment…", rows: 3 });
  view.bodyBox = TextareaState.new({ placeholder: "Leave a review summary…", rows: 3 });
  view.bodyBox.on("change", (_e, cx) => {
    view.review.confirm = false;
    cx.notify();
  });
  loadReview(view, cx);
}

async function fetchHead(view, r) {
  const { owner, name } = splitRepo(r.repo);
  const res = await view.gh.graphql(REVIEW_HEAD_QUERY, { owner, name, number: r.number });
  if (res.state !== "ok") return { res };
  try {
    return { head: parseReviewHead(res.data) };
  } catch {
    return { res: { state: "error", message: "Pull request not found." } };
  }
}

// 見出し → 変更ファイル → 見出し の順に取る。取得中に push されて headRefOid が変わったら 1 回だけ取り直す
async function fetchReview(view, r) {
  for (let attempt = 0; ; attempt++) {
    const a = await fetchHead(view, r);
    if (a.res) return a.res;
    const f = await view.gh.run(prFilesArgs({ repo: r.repo, number: r.number }), { timeout: FILES_TIMEOUT });
    if (f.state !== "ok") return f;
    let files;
    try {
      files = parsePrFiles(f.stdout);
    } catch {
      return { state: "error", message: "Could not read the changed files." };
    }
    const b = await fetchHead(view, r);
    if (b.res) return b.res;
    if (a.head.headRefOid === b.head.headRefOid || attempt >= 1) return { state: "ok", head: b.head, files };
  }
}

function loadReview(view, cx) {
  const r = view.review;
  const gen = ++r.gen;
  r.phase = "loading";
  cx.notify();
  cx.spawn(async (cx) => {
    let res;
    try {
      res = await fetchReview(view, r);
    } catch (e) {
      res = { state: "error", message: String(e?.message ?? e) };
    }
    if (r.gen !== gen) return;
    if (res.state === "ok") {
      r.head = res.head;
      r.files = res.files;
      // diff の行と中身の幅は読み込み時に 1 回だけ作る（描画のたびに作ると、大きな PR で描画が遅くなる）
      r.patches = res.files.map((f) => numberedPatchLines(f.patch));
      r.textWidth = contentWidth(r.patches, 0);
      r.collapsed = new Set();
      const saved = savedDrafts(shared(draftKey(r.repo, r.number)));
      if (!reviewEvents(res.head.viewerDidAuthor).includes(r.event)) r.event = "COMMENT";
      useDrafts(r, saved);
      r.phase = "ready";    } else {
      r.phase = res.state;
      r.message = res.message ?? "";
    }
    cx.notify();
  });
}

// GitHub にあるレビュースレッドだけを取り直す（diff や開閉の状態はそのまま）
function refreshThreads(view, cx) {
  const r = view.review;
  const gen = r.gen;
  cx.spawn(async (cx) => {
    let a;
    try {
      a = await fetchHead(view, r);
    } catch {
      return;
    }
    if (r.gen !== gen || !a.head) return;
    r.head = { ...r.head, threads: a.head.threads };
    r.rows = null;
    cx.notify();
  });
}

function useDrafts(r, saved) {
  r.drafts = saved.comments;
  r.outdated = outdatedDrafts(saved.comments, r.files);
  r.pushed = saved.comments.length > 0 && saved.headRefOid !== null && saved.headRefOid !== r.head.headRefOid;
  r.rows = null;
}

function reviewRows(r) {
  if (r.rows === null) {
    r.rows = diffRows({
      files: r.files, patches: r.patches, collapsed: r.collapsed,
      drafts: r.drafts, outdated: r.outdated, threads: r.head.threads, width: diffViewWidth(r.list),
    });
  }
  return r.rows;
}

// 書き溜めを変えて保存する。ほかのタブが書いた分を消さないよう、shared を読み直してから change をかける
function saveDrafts(view, change) {
  const r = view.review;
  const key = draftKey(r.repo, r.number);
  const stored = savedDrafts(shared(key));
  const next = nextSavedDrafts(stored, change(stored.comments), r.head.headRefOid);
  setShared(key, next);
  useDrafts(r, savedDrafts(next));
  r.confirm = false;
  r.discard = false;
  r.submitted = false;
}

// 下部の入力欄を開く。pos は行の位置（範囲なら startLine / startSide も）。file / from / to は選んだ行のファイルの番号と
// 行の番号（ファイルの diff の中の位置）で、Shift クリックで範囲を広げるときの起点と、選択中の色に使う。編集で開いたときは null
function openCompose(view, pos, draft, cx, file = null, from = null, to = from) {
  const r = view.review;
  r.compose = { ...pos, id: draft?.id ?? null, reply: null, file, from, to };
  r.replyError = "";
  r.confirm = false;
  view.lineBox.set_value(draft?.body ?? "");
  view.lineBox.focus();
  cx.notify();
}

function closeCompose(view, cx) {
  view.review.compose = null;
  view.review.replyError = "";
  view.lineBox.set_value("");
  cx.notify();
}

function addComment(view, cx) {
  const r = view.review;
  const c = r.compose;
  const body = view.lineBox.value();
  if (!c || body.trim() === "") return;
  const draft = { id: c.id ?? newDraftId(Date.now(), Math.random()), path: c.path, line: c.line, side: c.side, body };
  if (c.startLine !== undefined) Object.assign(draft, { startLine: c.startLine, startSide: c.startSide });
  saveDrafts(view, (comments) => putDraft(comments, draft));
  closeCompose(view, cx);
}

// スレッドへの返信の欄を開く（返信は押した時点で GitHub に送る）
function openReply(view, th, cx) {
  const r = view.review;
  r.compose = { path: th.path, line: th.line, startLine: th.startLine, id: null, reply: th.id, file: null, from: null, to: null };
  r.replyError = "";
  view.lineBox.set_value("");
  view.lineBox.focus();
  cx.notify();
}

function sendReply(view, cx) {
  const r = view.review;
  const c = r.compose;
  const body = view.lineBox.value();
  if (!c?.reply || r.replying || body.trim() === "") return;
  r.replying = true;
  r.replyError = "";
  cx.notify();
  cx.spawn(async (cx) => {
    let res;
    try {
      const m = replyThreadMutation(c.reply, body);
      res = await view.gh.graphql(m.query, m.vars);
    } catch (e) {
      res = { state: "error", message: String(e?.message ?? e) };
    }
    r.replying = false;
    if (res.state === "ok") {
      if (r.compose === c) closeCompose(view, cx);
      refreshThreads(view, cx);
    } else if (r.compose === c) {
      r.replyError = res.message || "Could not send the reply.";
    }
    cx.notify();
  });
}

function deleteDraft(view, id, cx) {
  const r = view.review;
  saveDrafts(view, (comments) => dropDraft(comments, id));
  if (r.compose?.id === id) closeCompose(view, cx);
  cx.notify();
}

function draftPos(d) {
  const p = { path: d.path, line: d.line, side: d.side };
  return d.startLine === undefined ? p : { ...p, startLine: d.startLine, startSide: d.startSide };
}

// 行のクリック（file はファイルの番号、i はその diff の中の行の番号）。Shift を押しながらなら、
// 開いている入力欄（新しいコメント）の起点からその行までを範囲にする。
// 範囲にできない（別のファイル、hunk をまたぐ）ときや Shift なしは、その行だけを選び直す
function clickLine(view, file, i, shift, cx) {
  const r = view.review;
  const f = r.files[file];
  const lines = r.patches[file];
  const c = r.compose;
  if (shift && c !== null && c.id === null && c.file === file && c.from !== null) {
    const pos = rangePosition(lines, c.from, i);
    if (pos) {
      r.compose = { path: f.path, ...pos, id: null, file, from: c.from, to: i };
      cx.notify();
      return;
    }
  }
  openCompose(view, { path: f.path, ...reviewPosition(lines[i]) }, null, cx, file, i);
}

// ファイルの diff を開閉する（見出しの行と固定の見出しのクリック）
function toggleFile(r, file, cx) {
  if (r.collapsed.has(file)) r.collapsed.delete(file);
  else r.collapsed.add(file);
  r.rows = null;
  cx.notify();
}

// 仮想リストの行のクリック: 見出しは開閉、diff の行は入力欄、書き溜めはその編集
function clickRow(view, row, shift, cx) {
  const r = view.review;
  if (row.kind === "file") {
    toggleFile(r, row.file, cx);
  } else if (row.kind === "line") {
    // 閉じた PR には送れないので、行のクリックで入力欄を開かない
    if (r.head.state === "OPEN" && reviewPosition(row.line)) clickLine(view, row.file, row.index, shift, cx);
  } else if (row.kind === "draft") {
    openCompose(view, draftPos(row.draft), row.draft, cx);
  } else if (row.kind === "thread") {
    // 閉じた PR には返信しない
    if (r.head.state === "OPEN") openReply(view, row.thread, cx);
  }
}

// ツリーで選んだファイルを開き、その見出しが上に来るまでスクロールする
function showFile(r, i, cx) {
  r.collapsed.delete(i);
  r.rows = null;
  scrollToFile(r.list, reviewRows(r), i, cx);
  cx.notify();
}

function header(view) {
  const t = theme();
  const r = view.review;
  const h = r.head;
  const n = r.files.length;
  return v_flex().flex_none().px(16).pt(14).pb(12).gap(6).border_b_1().border_color(t.border)
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().min_w(0).text_size(16).font_semibold().line_height("23px").truncate()
        .child(`#${h.number} ${h.title}`))
      .child(h_flex().id("gh-prs-review-browser").flex_none().size(28).rounded(6).items_center().justify_center()
        .cursor_pointer().text_color(t.muted).hover((s) => s.bg(t.hover))
        .on_click(() => exec("open", [h.url]).catch(() => {}))
        .child(svg("mods/gh-prs/external.svg").size(13)))
      .child(treeToggle(r.tree, "gh-prs-review")))
    .child(h_flex().gap(6).items_center().text_size(12).text_color(t.muted)
      .child(div().min_w(0).truncate().font_family(String(settings().font_family)).child(r.repo))
      .child(div().flex_1())
      .child(div().child(`${n} file${n === 1 ? "" : "s"}`))
      .child(div().text_color(t.ansi2).child(`+${h.additions}`))
      .child(div().text_color(t.ansi1).child(`−${h.deletions}`)));
}

function notice(text, color) {
  return div().flex_none().mx(14).mt(10).px(10).py(6).rounded(6).bg(tintBg(color, 0.1))
    .text_size(12).line_height("18px").text_color(color).child(text);
}

// 書き溜め 1 件。outdated のときは印と行を出す。editing は下部の欄で編集中か、action は見出しの右に置くボタン。
// 高さは model.js の draftHeight と合わせる（見出し 18、間 4、本文の行の高さ 19）
function draftView(d, outdated, { editing = false, action = null } = {}) {
  const t = theme();
  return v_flex().gap(4).px(12).py(8).border_t_1().border_b_1().border_color(editing ? t.accent : t.border).bg(t.surface)
    .child(h_flex().h(18).gap(6).items_center().text_size(11.5).text_color(t.muted)
      .child(svg("mods/gh-prs/comment.svg").flex_none().size(12))
      .child(div().child("Pending"))
      .when(d.startLine !== undefined, (el) => el.child(div().child(`Lines ${d.startLine}–${d.line}`)))
      .when(outdated, (el) => el
        .child(div().px(5).rounded(4).bg(tintBg(t.ansi3, 0.15)).text_color(t.ansi3).child("outdated"))
        .child(div().font_family(String(settings().font_family)).child(`${d.path}:${d.line}`)))
      .child(div().flex_1())
      .when(action !== null, (el) => el.child(action)))
    .child(div().text_size(12.5).line_height("19px").child(d.body));
}

// 送信済みのスレッド。高さは model.js の threadHeight と合わせる（印の行と見出しは 18、本文の行の高さ 19）
// Resolved のスレッドは diff に出さない（diffRows）。replying は下部の欄で返信中か
function postedThread(th, replying) {
  const t = theme();
  const now = Date.now();
  return v_flex().gap(8).px(12).py(8).border_t_1().border_b_1().border_color(replying ? t.accent : t.border).bg(t.surface)
    .when(th.line == null, (el) => el.child(h_flex().h(18).gap(6).items_center().text_size(11.5).text_color(t.muted)
      .child(div().child(threadWhere(th)))
      .child(div().px(5).rounded(4).bg(tintBg(t.ansi3, 0.15)).text_color(t.ansi3).child("outdated"))))
    .children(th.comments.map((c) => v_flex().gap(2)
      .child(h_flex().h(18).gap(4).items_center().text_size(11.5).text_color(t.muted)
        .child(svg("mods/gh-prs/comment.svg").flex_none().size(12))
        .child(div().font_medium().text_color(t.foreground).child(c.author))
        .child(div().child(`· ${relativeTime(c.createdAt, now)}`)))
      .child(div().text_size(12.5).line_height("19px").child(c.body))));
}

// 下部の入力欄: 選んだ行（範囲）の見出し、入力欄、ボタン。書き溜めの編集では Delete と Save。
// outdated の書き溜めと OPEN でない PR の書き溜めは、本文を出して Delete だけにする（送信に含めないため）
function composePanel(view) {
  const t = theme();
  const r = view.review;
  const c = r.compose;
  if (c.reply) return replyPanel(view);
  const draft = c.id === null ? null : r.drafts.find((d) => d.id === c.id) ?? null;
  const outdated = draft !== null && r.outdated.has(draft.id);
  const editable = !outdated && r.head.state === "OPEN";
  const where = threadWhere({ path: c.path, line: c.line, startLine: c.startLine ?? null });
  const title = outdated ? `Outdated comment on ${where}` : draft !== null ? `Edit comment on ${where}` : `Comment on ${where}`;
  return v_flex().flex_none().px(14).py(10).gap(8).border_t_1().border_color(t.border)
    .child(div().text_size(12).text_color(t.muted).font_family(String(settings().font_family)).truncate().child(title))
    .child(editable
      ? Textarea.new(view.lineBox).w_full().px(10).py(6).rounded(8)
        .border_1().border_color(t.input).focus((s) => s.border_color(t.accent)).text_size(12)
      : div().text_size(12.5).line_height("19px").child(draft?.body ?? ""))
    .child(h_flex().gap(8).justify_end()
      .child(button("gh-prs-review-cancel", "Cancel", { kind: "ghost", onClick: (_e, cx) => closeCompose(view, cx) }))
      .when(draft !== null, (el) => el.child(button("gh-prs-review-delete", "Delete", {
        kind: "ghost", onClick: (_e, cx) => deleteDraft(view, draft.id, cx),
      })))
      .when(editable, (el) => el.child(button("gh-prs-review-add", draft !== null ? "Save" : "Add comment", {
        kind: "primary", onClick: (_e, cx) => addComment(view, cx),
      }))));
}

// 下部の欄の返信のモード: スレッドの場所、入力欄、Cancel と Reply（押した時点で GitHub に送る）
function replyPanel(view) {
  const t = theme();
  const r = view.review;
  const c = r.compose;
  return v_flex().flex_none().px(14).py(10).gap(8).border_t_1().border_color(t.border)
    .child(div().text_size(12).text_color(t.muted).font_family(String(settings().font_family)).truncate()
      .child(`Reply to ${threadWhere({ path: c.path, line: c.line, startLine: c.startLine ?? null })}`))
    .child(Textarea.new(view.lineBox).w_full().px(10).py(6).rounded(8)
      .border_1().border_color(t.input).focus((s) => s.border_color(t.accent)).text_size(12))
    .when(r.replyError !== "", (el) => el.child(div().text_size(12).text_color(t.ansi1).child(r.replyError)))
    .child(h_flex().gap(8).justify_end()
      .child(button("gh-prs-review-cancel", "Cancel", { kind: "ghost", onClick: (_e, cx) => closeCompose(view, cx) }))
      .child(button("gh-prs-review-reply", r.replying ? "Replying…" : "Reply", {
        kind: "primary", disabled: r.replying, onClick: (_e, cx) => sendReply(view, cx),
      })));
}

// 書き溜めのうち、ファイルごと PR から消えたもの（カードがないので上にまとめる）
function orphanDrafts(view) {
  const r = view.review;
  const paths = new Set(r.files.map((f) => f.path));
  const orphans = r.drafts.filter((d) => !paths.has(d.path));
  if (orphans.length === 0) return null;
  return v_flex().flex_none().mx(14).mt(10).rounded(8).border_1().border_color(theme().border).overflow_hidden()
    .children(orphans.map((d) => draftView(d, true, {
      action: button(`gh-prs-review-delete-${d.id}`, "Delete", {
        // 見出しの行（高さ 18）に収める
        kind: "ghost", h: 18, px: 6, rounded: 4, onClick: (_e, cx) => deleteDraft(view, d.id, cx),
      }),
    })));
}

function radio(r, event) {
  const t = theme();
  const on = r.event === event;
  return Radio.new(`gh-prs-review-event-${event}`).checked(on)
    .on_change((_v, cx) => {
      r.event = event;
      r.confirm = false;
      cx.notify();
    })
    .flex().gap(6).items_center().cursor_pointer()
    .child(div().flex_none().size(14).rounded_full().border_1().flex().items_center().justify_center()
      .border_color(on ? t.accent : t.input)
      .child(on ? div().size(6).rounded_full().bg(t.accent) : div()))
    .child(EVENT_LABELS[event]);
}

// 2 回目のクリックで確定するボタンの確認中にする（key は "confirm"＝Submit か "discard"）。CONFIRM_MS で戻す
function askConfirm(r, cx, key = "confirm") {
  r.confirm = false;
  r.discard = false;
  r[key] = true;
  const gen = ++r[`${key}Gen`];
  cx.timer.after(CONFIRM_MS, (cx) => {
    if (r[`${key}Gen`] === gen && r[key]) {
      r[key] = false;
      cx.notify();
    }
  });
  cx.notify();
}

// 書き溜めを全部取り下げる（shared のキーを null にする）
function discardReview(view, cx) {
  const r = view.review;
  saveDrafts(view, () => []);
  if (r.compose !== null && r.compose.id !== null) closeCompose(view, cx);
  cx.notify();
}

function submitReview(view, active, cx) {
  const r = view.review;
  const body = view.bodyBox.value();
  // 成功したら消す書き溜め: 送った分と、送らなかった outdated の分。送信中に足された分は残す
  const done = new Set([...active.map((d) => d.id), ...r.outdated]);
  r.busy = true;
  r.confirm = false;
  r.error = "";
  r.submitted = false;
  cx.notify();
  cx.spawn(async (cx) => {
    let res;
    try {
      const { query, vars } = submitReviewMutation({
        pullRequestId: r.head.id, commitOID: r.head.headRefOid, event: r.event, body, drafts: active,
      });
      res = await view.gh.graphql(query, vars);
    } catch (e) {
      res = { state: "error", message: String(e?.message ?? e) };
    }
    r.busy = false;
    if (res.state === "ok") {
      saveDrafts(view, (comments) => dropDrafts(comments, done));
      if (r.compose !== null && done.has(r.compose.id)) closeCompose(view, cx);
      view.bodyBox.set_value("");
      r.submitted = true;
      refreshThreads(view, cx);
    } else {
      r.error = res.message || "Could not submit the review.";
    }
    cx.notify();
  });
}

// 下部の送信バー: 件数、判定、本文、Submit review。OPEN でない PR では状態だけ出す
function submitBar(view) {
  const t = theme();
  const r = view.review;
  const bar = v_flex().flex_none().px(14).py(10).gap(8).border_t_1().border_color(t.border);
  if (r.head.state !== "OPEN") {
    return bar.child(div().text_size(12).text_color(t.muted)
      .child(`This pull request is ${r.head.state.toLowerCase()}.`));
  }
  const active = r.drafts.filter((d) => !r.outdated.has(d.id));
  const can = canSubmitReview({ event: r.event, body: view.bodyBox.value(), drafts: active });
  const submit = (_e, cx) => {
    if (r.busy || !can) return;
    if (!r.confirm) return askConfirm(r, cx);
    submitReview(view, active, cx);
  };
  const discard = (_e, cx) => {
    if (r.busy) return;
    if (!r.discard) return askConfirm(r, cx, "discard");
    discardReview(view, cx);
  };
  const label = r.busy ? "Submitting…" : r.confirm ? "Confirm submit" : "Submit review";
  const n = active.length;
  return bar
    .when(r.error !== "", (el) => el.child(div().text_size(12).text_color(t.ansi1).child(r.error)))
    .when(r.submitted, (el) => el.child(div().text_size(12).text_color(t.ansi2).child("Review submitted")))
    .child(h_flex().gap(16).items_center().text_size(12)
      .child(div().text_color(t.muted).child(`${n} pending comment${n === 1 ? "" : "s"}`))
      .children(reviewEvents(r.head.viewerDidAuthor).map((e) => radio(r, e))))
    .child(h_flex().gap(8).items_end()
      .child(Textarea.new(view.bodyBox).flex_1().min_w(0).px(10).py(6).rounded(8)
        .border_1().border_color(t.input).focus((s) => s.border_color(t.accent)).text_size(12))
      .when(r.drafts.length > 0, (el) => el.child(button("gh-prs-review-discard", r.discard ? "Confirm discard" : "Discard review", {
        kind: "ghost", h: 32, px: 14, disabled: r.busy, onClick: discard,
      })))
      .child(button("gh-prs-review-submit", label, { kind: "primary", h: 32, px: 14, disabled: r.busy || !can, onClick: submit })));
}

// 書き溜めの行が下部の欄で編集中か、diff の行が選んだ範囲に入るか
function isEditing(r, row) {
  return r.compose !== null && r.compose.id !== null && r.compose.id === row.draft.id;
}

function inSelection(r, row) {
  const c = r.compose;
  if (row.kind !== "line" || c === null || c.file !== row.file || c.from === null) return false;
  return row.index >= Math.min(c.from, c.to) && row.index <= Math.max(c.from, c.to);
}

// レビューの画面: 見出し、左にファイルのツリー、右に変更ファイルの diff（仮想リスト）、下に入力欄と送信バー
export function renderReviewTab(view, _cx) {
  const t = theme();
  const r = view.review;
  const root = v_flex().size_full().bg(t.surface).text_size(13).text_color(t.foreground);
  if (!r || r.phase === "loading") return root.child(loadingView("Loading pull request…"));
  if (r.phase !== "ready") {
    return root.child(loadErrorView({
      title: "Could not load the pull request.", phase: r.phase, message: r.message,
      retryId: "gh-prs-review-retry", onRetry: (cx) => loadReview(view, cx),
    }));
  }
  return root
    .child(header(view))
    .when(r.pushed, (el) => el.child(notice("New commits were pushed. Pending comments may point to changed lines.", t.ansi3)))
    .child(orphanDrafts(view) ?? div())
    .child(h_flex().flex_1().min_h(0).items_start()
      .when(!r.tree.hidden, (el) => el.child(renderTree(r.tree, r.files, {
        idPrefix: "gh-prs-review",
        onFile: (i, cx) => showFile(r, i, cx),
        counts: commentCounts(r.files, r.head.threads, r.drafts),
      })))
      // 下部の入力欄は diff の列に収め、ツリーの下には伸ばさない
      .child(v_flex().flex_1().min_w(0).h_full()
      .child(renderDiffList({
        id: "gh-prs-review-diff", list: r.list, files: r.files, rows: reviewRows(r),
        width: Math.max(diffViewWidth(r.list), r.textWidth),
        onClick: (row, shift, cx) => clickRow(view, row, shift, cx),
        // 開閉で上の行の高さが変わるので、そのファイルの見出しを上端に戻す
        onHeader: (file, cx) => {
          toggleFile(r, file, cx);
          scrollToFile(r.list, reviewRows(r), file, cx);
        },
        onResize: () => {
          r.rows = null;
        },
        noPatchText: (row) => (row.noPatch ? "Can't comment on this file here." : "No diff to show (binary or too large)."),
        renderComment: (row) => (row.kind === "thread"
          ? postedThread(row.thread, r.compose?.reply === row.thread.id)
          : draftView(row.draft, row.outdated, { editing: isEditing(r, row) })),
        selected: (row) => inSelection(r, row),
        pointer: (row) => r.head.state === "OPEN" && reviewPosition(row.line) !== null,
      }))
      .when(r.compose !== null, (el) => el.child(composePanel(view)))))
    .child(submitBar(view));
}

import { div, svg } from "gpui-kit";
import { Radio, ScrollHandle, Textarea, TextareaState, h_flex, v_flex } from "gpui-base";
import { exec, settings, setShared, shared, theme } from "herdr";
import { renderPatch } from "./diff.js";
import { renderTree, scrollToCard, treeToggle } from "./tree.js";
import { OPEN_BUDGET } from "./commit.js";
import { button } from "./ui.js";
import {
  MAX_FILE_LINES, REVIEW_HEAD_QUERY, canSubmitReview, collapsedFiles, draftKey, dropDraft, limitPatch, newDraftId,
  nextSavedDrafts, numberedPatchLines, outdatedDrafts, parsePrFiles, parseReviewHead, prFilesArgs, putDraft,
  reviewEvents, reviewPosition, savedDrafts, splitRepo, submitReviewMutation, tintBg,
} from "./model.js";

const FILES_TIMEOUT = 60000;
const CONFIRM_MS = 5000;
const EVENT_LABELS = { COMMENT: "Comment", APPROVE: "Approve", REQUEST_CHANGES: "Request changes" };

// herdr のメインのタブに開く PR のレビューの画面。props は reviewTabProps(repo, number)
export function initReviewTab(view, p, cx) {
  view.review = {
    repo: p.repo, number: p.number, phase: "loading", message: "", gen: 0,
    head: null, files: [], collapsed: new Set(), tree: { collapsed: new Set(), hidden: false }, scroll: ScrollHandle.new(),
    // drafts は書き溜め、outdated は今の diff に行がない書き溜めの id、pushed は保存後に push されたか
    drafts: [], outdated: new Set(), pushed: false,
    // compose は開いている入力欄の位置（id は編集中の書き溜め、新しいコメントなら null）
    compose: null,
    event: "COMMENT", confirm: false, confirmGen: 0, busy: false, error: "", submitted: false,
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
      r.collapsed = collapsedFiles(res.files, OPEN_BUDGET, MAX_FILE_LINES);
      if (!reviewEvents(res.head.viewerDidAuthor).includes(r.event)) r.event = "COMMENT";
      useDrafts(r, savedDrafts(shared(draftKey(r.repo, r.number))));
      r.phase = "ready";
    } else {
      r.phase = res.state;
      r.message = res.message ?? "";
    }
    cx.notify();
  });
}

function useDrafts(r, saved) {
  r.drafts = saved.comments;
  r.outdated = outdatedDrafts(saved.comments, r.files);
  r.pushed = saved.comments.length > 0 && saved.headRefOid !== null && saved.headRefOid !== r.head.headRefOid;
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
  r.submitted = false;
}

function openCompose(view, pos, draft, cx) {
  const r = view.review;
  r.compose = { ...pos, id: draft?.id ?? null };
  r.confirm = false;
  view.lineBox.set_value(draft?.body ?? "");
  view.lineBox.focus();
  cx.notify();
}

function closeCompose(view, cx) {
  view.review.compose = null;
  view.lineBox.set_value("");
  cx.notify();
}

function addComment(view, cx) {
  const r = view.review;
  const c = r.compose;
  const body = view.lineBox.value();
  if (!c || body.trim() === "") return;
  const draft = { id: c.id ?? newDraftId(Date.now(), Math.random()), path: c.path, line: c.line, side: c.side, body };
  saveDrafts(view, (comments) => putDraft(comments, draft));
  closeCompose(view, cx);
}

function deleteDraft(view, id, cx) {
  const r = view.review;
  saveDrafts(view, (comments) => dropDraft(comments, id));
  if (r.compose?.id === id) closeCompose(view, cx);
  cx.notify();
}

function samePos(a, b) {
  return a.path === b.path && a.line === b.line && a.side === b.side;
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

// 書き溜め 1 件。outdated のときは印と行を出し、編集はさせない（送信に含めないため）
function draftItem(view, d, outdated) {
  const t = theme();
  return v_flex().gap(4).px(12).py(8).border_t_1().border_b_1().border_color(t.border).bg(t.surface)
    .child(h_flex().gap(6).items_center().text_size(11.5).text_color(t.muted)
      .child(svg("mods/gh-prs/comment.svg").flex_none().size(12))
      .child(div().child("Pending"))
      .when(outdated, (el) => el
        .child(div().px(5).rounded(4).bg(tintBg(t.ansi3, 0.15)).text_color(t.ansi3).child("outdated"))
        .child(div().font_family(String(settings().font_family)).child(`${d.path}:${d.line}`)))
      .child(div().flex_1())
      .when(!outdated, (el) => el.child(button(`gh-prs-review-edit-${d.id}`, "Edit", {
        kind: "ghost", h: 22, px: 6, rounded: 5,
        onClick: (_e, cx) => openCompose(view, { path: d.path, line: d.line, side: d.side }, d, cx),
      })))
      .child(button(`gh-prs-review-delete-${d.id}`, "Delete", {
        kind: "ghost", h: 22, px: 6, rounded: 5, onClick: (_e, cx) => deleteDraft(view, d.id, cx),
      })))
    .child(div().text_size(12.5).line_height("19px").child(d.body));
}

function composeBox(view) {
  const t = theme();
  const editing = view.review.compose.id !== null;
  return v_flex().gap(8).px(12).py(10).border_t_1().border_b_1().border_color(t.border).bg(t.surface)
    .child(Textarea.new(view.lineBox).w_full().px(10).py(6).rounded(8)
      .border_1().border_color(t.input).focus((s) => s.border_color(t.accent)).text_size(12))
    .child(h_flex().gap(8).justify_end()
      .child(button("gh-prs-review-cancel", "Cancel", { kind: "ghost", onClick: (_e, cx) => closeCompose(view, cx) }))
      .child(button("gh-prs-review-add", editing ? "Save" : "Add comment", {
        kind: "primary", onClick: (_e, cx) => addComment(view, cx),
      })));
}

// diff の行の下に出すもの: その行の書き溜めと、開いている入力欄
function rowExtra(view, f) {
  return (l) => {
    const r = view.review;
    const p = reviewPosition(l);
    if (!p) return null;
    const pos = { path: f.path, ...p };
    const here = r.drafts.filter((d) => samePos(d, pos) && !r.outdated.has(d.id));
    const c = r.compose;
    const composing = c !== null && samePos(c, pos);
    if (here.length === 0 && !composing) return null;
    return v_flex()
      .children(here.map((d) => (composing && c.id === d.id ? composeBox(view) : draftItem(view, d, false))))
      .when(composing && c.id === null, (el) => el.child(composeBox(view)));
  };
}

function fileCard(view, f, i) {
  const t = theme();
  const r = view.review;
  const open = !r.collapsed.has(i);
  const name = f.previous ? `${f.previous} → ${f.path}` : f.path;
  const stale = r.drafts.filter((d) => d.path === f.path && r.outdated.has(d.id));
  return v_flex().flex_none().rounded(8).border_1().border_color(t.border).overflow_hidden()
    .child(h_flex().id(`gh-prs-review-file-${i}`).h(36).px(12).gap(8).items_center().bg(t.raised).cursor_pointer()
      .when(open, (el) => el.border_b_1().border_color(t.border))
      .on_click((_e, cx) => {
        if (open) r.collapsed.add(i);
        else r.collapsed.delete(i);
        cx.notify();
      })
      .child(svg(`mods/gh-prs/${open ? "chevron-down" : "chevron-right"}.svg`).flex_none().size(12).text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().font_family(String(settings().font_family)).text_size(12).child(name))
      .child(div().flex_none().text_size(11.5).text_color(t.muted).child(f.status))
      .child(div().flex_none().text_size(11.5).text_color(t.ansi2).child(`+${f.additions}`))
      .child(div().flex_none().text_size(11.5).text_color(t.ansi1).child(`−${f.deletions}`)))
    .when(open, (el) => el
      .children(stale.map((d) => draftItem(view, d, true)))
      .child(f.patch === null
        ? div().px(12).py(8).text_size(12).text_color(t.muted).child("Can't comment on this file here.")
        : renderPatch({
          id: `gh-prs-review-patch-${i}`,
          ...limitPatch(numberedPatchLines(f.patch), MAX_FILE_LINES),
          moreUrl: `${r.head.url}/files`,
          rowExtra: rowExtra(view, f),
          onLineClick: (l, _i, cx) => openCompose(view, { path: f.path, ...reviewPosition(l) }, null, cx),
        })));
}

// 書き溜めのうち、ファイルごと PR から消えたもの（カードがないので上にまとめる）
function orphanDrafts(view) {
  const r = view.review;
  const paths = new Set(r.files.map((f) => f.path));
  const orphans = r.drafts.filter((d) => !paths.has(d.path));
  if (orphans.length === 0) return null;
  return v_flex().flex_none().mx(14).mt(10).rounded(8).border_1().border_color(theme().border).overflow_hidden()
    .children(orphans.map((d) => draftItem(view, d, true)));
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

function askConfirm(r, cx) {
  r.confirm = true;
  const gen = ++r.confirmGen;
  cx.timer.after(CONFIRM_MS, (cx) => {
    if (r.confirmGen === gen && r.confirm) {
      r.confirm = false;
      cx.notify();
    }
  });
  cx.notify();
}

function submitReview(view, active, cx) {
  const r = view.review;
  const body = view.bodyBox.value();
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
      setShared(draftKey(r.repo, r.number), null);
      useDrafts(r, savedDrafts(null));
      r.compose = null;
      view.bodyBox.set_value("");
      r.submitted = true;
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
      .child(button("gh-prs-review-submit", label, { kind: "primary", h: 32, px: 14, disabled: r.busy || !can, onClick: submit })));
}

// レビューの画面: 見出し、左にファイルのツリー、右に変更ファイルごとの diff、下に送信バー
export function renderReviewTab(view, _cx) {
  const t = theme();
  const r = view.review;
  const root = v_flex().size_full().bg(t.surface).text_size(13).text_color(t.foreground);
  if (!r || r.phase === "loading") {
    return root.child(h_flex().px(16).py(24).gap(6).text_size(12).text_color(t.muted)
      .child(div().frames(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], 90))
      .child("Loading pull request…"));
  }
  if (r.phase !== "ready") {
    const text = {
      "not-found": "gh was not found.",
      "not-logged-in": "gh is not logged in. Run gh auth login in a terminal.",
    }[r.phase] ?? (r.message || "Unknown error");
    return root.child(v_flex().px(16).py(24).gap(8).text_size(12).text_color(t.muted)
      .child(div().text_color(t.foreground).child("Could not load the pull request."))
      .child(div().child(text))
      .child(h_flex().child(h_flex().id("gh-prs-review-retry").h(28).px(12).rounded(7).items_center()
        .border_1().border_color(t.input).text_color(t.foreground).cursor_pointer()
        .on_click((_e, cx) => loadReview(view, cx)).child("Retry"))));
  }
  return root
    .child(header(view))
    .when(r.pushed, (el) => el.child(notice("New commits were pushed. Pending comments may point to changed lines.", t.ansi3)))
    .child(orphanDrafts(view) ?? div())
    .child(h_flex().flex_1().min_h(0).items_start()
      .when(!r.tree.hidden, (el) => el.child(renderTree(r.tree, r.files, {
        idPrefix: "gh-prs-review",
        onFile: (i, cx) => {
          r.collapsed.delete(i);
          scrollToCard(r.scroll, r.files.length, i, cx);
        },
      })))
      // scroll_to_item はカードの位置で数えるので、カードを直接の子にする
      .child(v_flex().id("gh-prs-review-files").flex_1().min_w(0).h_full().track_scroll(r.scroll)
        .overflow_y_scrollbar().p(14).gap(10)
        .children(r.files.map((f, i) => fileCard(view, f, i)))))
    .child(submitBar(view));
}

import { div, svg } from "gpui-kit";
import { InputState, ScrollHandle, Textarea, TextareaState, h_flex, v_flex } from "gpui-base";
import { exec, openOverlay, panes, run, settings, spaces, theme, window } from "herdr";
import {
  PR_DETAIL_QUERY, autoExpandJobs, checkTotals, commentArgs, commitTabProps, detailTabName, detailTabShown, failedRunIds, fetchErrorLine,
  groupCommitsByDate, hasLog, jobLogArgs, logErrorMessage, opSettled, parsePrDetail, parseRemotes, parseWorktreeList, relativeTime,
  rerunFailedArgs, SETTLE_MS, SETTLE_TRIES, splitRepo, stripAnsi, tailLines, tintBg, worktreePlan,
} from "./model.js";
import { renderOverview } from "./overview.js";
import { initReviewTab, renderReviewBody } from "./review.js";
import { button, countTag } from "./ui.js";

export const DETAIL_TABS = [
  { key: "overview", label: "Overview" },
  { key: "commits", label: "Commits" },
  { key: "checks", label: "Checks" },
  { key: "review", label: "Review" },
];
const CONFIRM_MS = 5000;
const LOG_TIMEOUT = 60000;
const LOG_LINES = 200;
const LOG_LINE_PX = 18;
const LOG_MAX_PX = 320;
const FETCH_TIMEOUT = 60000;
const DETAIL_INTERVAL = 300000;

// メインのタブに開いた PR の詳細。props は detailTabProps(repo, number)。古いレビューのタブ（view: "review"）は Review タブで始める
export function initDetailTab(view, p, cx) {
  view.state.detail = null;
  view.commentBox = TextareaState.new({ placeholder: "Leave a comment…", rows: 4 });
  view.closeBox = TextareaState.new({ placeholder: "Why is this being closed?", rows: 3 });
  view.replies = new Map();
  openDetail(view, p.repo, p.number, cx);
  if (p.view === "review") selectDetailTab(view, "review", cx);
  cx.timer.every(DETAIL_INTERVAL, (cx) => {
    if (window()?.visible === false || !detailTabShown(spaces(), detailTabName(p.repo, p.number))) return;
    if (view.state.detail?.busy === null) loadDetail(view, cx);
  });
}

// Review タブは OPEN の PR だけに出す（読み込み前は出しておき、読めてから決める）
function hasTab(pr, key) {
  return key !== "review" || pr === null || pr.state === "OPEN";
}

export function selectDetailTab(view, key, cx) {
  if (!DETAIL_TABS.some((t) => t.key === key) || !hasTab(view.state.detail?.pr ?? null, key)) return;
  view.state.detailTab = key;
  if (key === "review" && !view.review) initReviewTab(view, { repo: view.state.detail.repo, number: view.state.detail.number }, cx);
}

function openDetail(view, repo, number, cx) {
  view.state.detail = {
    repo, number, phase: "loading", pr: null, message: "", gen: 0,
    busy: null, settling: null, opError: "", confirm: null, confirmGen: 0,
    method: null, methodOpen: false, admin: false, closing: false, openResolved: new Set(), openDetails: new Set(),
    expanded: new Set(), logs: new Map(),
  };
  view.state.detailTab = "overview";
  loadDetail(view, cx);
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

// 詳細を取り直す。古い取得の結果は捨てる。取り直しが終わると resolve する
export function loadDetail(view, cx) {
  const d = view.state.detail;
  if (!d) return Promise.resolve();
  const gen = ++d.gen;
  cx.notify();
  return new Promise((resolve) => cx.spawn(async (cx) => {
    try {
      await fetchDetail(view, cx, d, gen);
    } finally {
      resolve();
    }
  }));
}

async function fetchDetail(view, cx, d, gen) {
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
    // 初めて読めたときは、デザインどおり失敗したジョブのログを開いておく
    if (!d.pr) for (const id of autoExpandJobs(pr.checks)) openLog(view, cx, id);
    d.pr = pr;
    d.phase = "ready";
    d.opError = "";
    if (!pr.mergeMethods.includes(d.method)) d.method = pr.mergeMethods[0] ?? null;
    syncReplies(view, pr);
  } else if (d.pr) {
    d.opError = r.message || "Could not reload the pull request.";
  } else {
    d.phase = r.state;
    d.message = r.message ?? "";
  }
  cx.notify();
}

// 書き込み操作を 1 つずつ実行する。成功したら取り直し、失敗したら message を出す。
// settle を渡すと、PR の状態が変わるまで間をおいて取り直す。その間 busy は "settling"、settling は settle のまま。
// Close の入力欄は Closing… を見せるため、取り直しが終わるまで閉じない
export function runOp(view, cx, key, task, onOk, settle) {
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
    if (r.state === "ok" && settle) {
      d.busy = "settling";
      d.settling = settle;
      if (onOk) onOk(cx);
      cx.notify();
      await settleDetail(view, cx, d, settle);
      return;
    }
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

// 直後の GraphQL は古い状態を返すことがあるので、変わるまで SETTLE_MS おきに最大 SETTLE_TRIES 回取り直す
async function settleDetail(view, cx, d, settle) {
  for (let i = 0; i < SETTLE_TRIES; i++) {
    if (i > 0) await cx.sleep(SETTLE_MS);
    if (view.state.detail !== d) return;
    await loadDetail(view, cx);
    if (view.state.detail !== d) return;
    if (opSettled(settle, d.pr.state)) {
      d.busy = null;
      d.settling = null;
      d.closing = false;
      view.refresh(cx);
      cx.notify();
      return;
    }
  }
  d.busy = null;
  d.settling = null;
  d.closing = false;
  d.opError = "GitHub has not updated yet. Reload to check.";
  view.refresh(cx);
  cx.notify();
}

// このマシンのスペースと、そのフォルダにある clone を集める。git は読むだけ。失敗したフォルダは飛ばす
async function localClones() {
  const local = spaces().filter((s) => s.machine == null);
  const paneList = panes();
  const list = local.map((s) => {
    const tabIds = new Set(s.tabs.map((t) => t.id));
    return {
      id: s.id,
      folder: s.folder,
      cwds: paneList.filter((p) => tabIds.has(p.tab)).map((p) => p.cwd).filter(Boolean),
    };
  });
  const clones = [];
  const seen = new Set();
  for (const s of list) {
    if (!s.folder || seen.has(s.folder)) continue;
    seen.add(s.folder);
    try {
      const remotes = await exec("git", ["-C", s.folder, "remote", "-v"]);
      const wts = await exec("git", ["-C", s.folder, "worktree", "list", "--porcelain"]);
      if (remotes.code !== 0 || wts.code !== 0) continue;
      clones.push({
        spaceId: s.id, folder: s.folder,
        remotes: parseRemotes(remotes.stdout), worktrees: parseWorktreeList(wts.stdout),
      });
    } catch {
      // git が動かないフォルダは飛ばす
    }
  }
  return { clones, spaces: list };
}

// PR のブランチを worktree で開く。あれば移動するかスペースを作り、なければ取得してから worktree のダイアログを開く
function openWorktree(view, cx) {
  const d = view.state.detail;
  if (!d || !d.pr || d.busy) return;
  const pr = d.pr;
  d.busy = "worktree";
  d.opError = "";
  cx.notify();
  cx.spawn(async (cx) => {
    let error = "";
    try {
      const { clones, spaces: list } = await localClones();
      const plan = worktreePlan({
        prRepo: pr.repo, number: pr.number, branch: pr.headRefName,
        isCrossRepository: pr.isCrossRepository, headOwner: pr.headOwner, clones, spaces: list,
      });
      if (plan.kind === "goto") {
        run("space.select", { id: plan.spaceId });
      } else if (plan.kind === "open") {
        run("space.new", { folder: plan.folder });
      } else if (plan.kind === "missing") {
        error = `No local clone of ${pr.repo} is open in a space on this machine.`;
      } else {
        let ok = true;
        if (plan.fetch) {
          const r = await exec("git", plan.fetch, { timeout: FETCH_TIMEOUT });
          if (r.code !== 0) {
            ok = false;
            error = fetchErrorLine(r.stderr);
          }
        }
        if (ok) {
          openOverlay({
            mod: "worktree", kind: "dialog", width: 480, height: 300,
            props: { space: plan.space, folder: plan.folder, branch: plan.branch },
          });
        }
      }
    } catch (e) {
      error = String(e?.message ?? e);
    }
    if (view.state.detail !== d) return;
    d.busy = null;
    d.opError = error;
    cx.notify();
  });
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
    .child(h_flex().flex_1().min_w(0).gap(4).items_center().justify_end()
      .child(div().min_w(0).truncate().text_size(11.5).text_color(t.muted)
        .font_family(String(settings().font_family)).child(d.repo))
      .when(d.pr !== null, (el) => el.child(h_flex().id("gh-prs-open-browser").flex_none().size(28)
        .rounded(6).items_center().justify_center().cursor_pointer().text_color(t.muted)
        .hover((s) => s.bg(t.hover))
        .on_click(act(view, (_e, cx) => openUrl(view, cx, d.pr.url)))
        .child(svg("mods/gh-prs/external.svg").size(13)))));
}

function titleBlock(view, pr) {
  const t = theme();
  const d = view.state.detail;
  const mono = String(settings().font_family);
  const [label, color] = {
    MERGED: ["Merged", t.ansi5],
    CLOSED: ["Closed", t.ansi1],
  }[pr.state] ?? (pr.isDraft ? ["Draft", t.muted] : ["Open", t.ansi2]);
  return v_flex().flex_none().px(16).pt(2).pb(14).gap(8)
    .child(h_flex().gap(8).items_center()
      .child(h_flex().h(20).px(8).rounded_full().items_center().text_size(11.5).font_medium()
        .bg(tintBg(color, 0.14)).text_color(color).child(label))
      .child(div().text_size(12).text_color(t.muted).child(`#${pr.number}`))
      .child(div().flex_1())
      .child(div().text_size(11.5).text_color(t.ansi2).child(`+${pr.additions}`))
      .child(div().text_size(11.5).text_color(t.ansi1).child(`\u2212${pr.deletions}`)))
    .child(div().text_size(16).font_semibold().line_height("23px").child(pr.title))
    .child(h_flex().flex_wrap().gap(4).text_size(12).line_height("19px").text_color(t.muted)
      .child(`${pr.author} wants to merge ${pr.commitCount} commit${pr.commitCount === 1 ? "" : "s"} into`)
      .child(div().font_family(mono).text_color(t.foreground).child(pr.baseRefName))
      .child("from")
      .child(div().font_family(mono).text_color(t.foreground).child(pr.headRefName)))
    .child(h_flex().gap(8)
      .child(button("gh-prs-open-worktree", h_flex().gap(6).items_center()
        .child(svg("mods/gh-prs/branch.svg").size(13)).child("Open in worktree"),
      { h: 28, px: 10, kind: "primary", disabled: d.busy !== null, onClick: act(view, (_e, cx) => openWorktree(view, cx)) })));
}

// タブの件数: Commits はコミット数、Checks は passed/total（失敗があれば赤）
function tabCount(pr, key, on) {
  const t = theme();
  if (key === "commits") return countTag(String(pr.commitCount), on);
  if (key !== "checks") return null;
  const c = checkTotals(pr.checks);
  if (c.total === 0) return null;
  const text = `${c.passed}/${c.total}`;
  if (c.failed === 0) return countTag(text, on);
  return div().flex_none().px(5).rounded(4).text_size(11).line_height("16px")
    .bg(tintBg(t.ansi1, 0.14)).text_color(t.ansi1).child(text);
}

function tabs(view) {
  const t = theme();
  const cur = view.state.detailTab;
  const pr = view.state.detail.pr;
  return h_flex().flex_none().gap(18).px(14).border_b_1().border_color(t.border).children(
    DETAIL_TABS.filter((dt) => hasTab(pr, dt.key)).map((dt) => {
      const on = dt.key === cur;
      const count = tabCount(pr, dt.key, on);
      return h_flex().id(`gh-prs-dtab-${dt.key}`).h(38).px(1).gap(6).items_center().cursor_pointer()
        .text_size(12.5).border_b(2).border_color(on ? t.foreground : t.surface)
        .text_color(on ? t.foreground : t.muted)
        .on_click(act(view, (_e, cx) => selectDetailTab(view, dt.key, cx)))
        .child(dt.label)
        .when(count !== null, (el) => el.child(count));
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
      {
        h: 28,
        onClick: (_e, cx) => {
          d.phase = "loading";
          loadDetail(view, cx);
        },
      })));
}

function emptyNote(text) {
  return div().py(8).text_size(12).text_color(theme().muted).child(text);
}

// コミットを herdr のメインのタブで開く。中身は gh-prs のコミットの画面
function openCommitTab(repo, c) {
  run("tab.new", { name: c.short, mod: "gh-prs", props: commitTabProps(repo, c.oid) });
}

// コミットは古いものを上にし、日付ごとに見出しを付ける。クリックするとタブで変更ファイルを開く
function renderCommits(pr) {
  const t = theme();
  const mono = String(settings().font_family);
  const now = Date.now();
  if (pr.commits.length === 0) return emptyNote("No commits.");
  return v_flex().children(groupCommitsByDate(pr.commits).map((g, gi) => v_flex().when(gi > 0, (el) => el.pt(14))
    .child(div().pb(6).text_size(11.5).text_color(t.muted).child(g.date))
    .children(g.commits.map((c) =>
      h_flex().id(`gh-prs-commit-${c.oid}`).gap(12).py(10).items_start().border_b_1().border_color(t.border)
        .cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click(() => openCommitTab(pr.repo, c))
        .child(div().flex_none().size(7).mt(6).rounded_full().border_1().border_color(t.muted))
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().line_height("19.5px").child(c.headline))
          .child(div().text_size(11.5).text_color(t.muted)
            .child(`${c.author} · ${relativeTime(c.committedAt, now)}`)))
        .child(div().flex_none().pt(2).text_size(11.5).text_color(tintBg(t.foreground, 0.7))
          .font_family(mono).child(c.short))))));
}

function checkIcon(state) {
  const t = theme();
  const [icon, color] = {
    success: ["✓", t.ansi2],
    failure: ["✕", t.ansi1],
    pending: ["●", t.ansi3],
  }[state] ?? ["–", t.muted];
  return div().flex_none().w(14).text_color(color).child(icon);
}

// 失敗したジョブのログを開く・閉じる
function toggleLog(view, cx, check) {
  const d = view.state.detail;
  if (d.expanded.has(check.jobId)) {
    d.expanded.delete(check.jobId);
    return;
  }
  openLog(view, cx, check.jobId);
}

// ログを開き、まだなければ取得する。取得したログはこの詳細を閉じるまで持つ
function openLog(view, cx, id) {
  const d = view.state.detail;
  d.expanded.add(id);
  const cached = d.logs.get(id);
  if (cached && cached.phase !== "error") return;
  d.logs.set(id, { phase: "loading", lines: [], message: "" });
  cx.spawn(async (cx) => {
    let r;
    try {
      r = await view.gh.run(jobLogArgs({ repo: d.repo, jobId: id }), { timeout: LOG_TIMEOUT });
    } catch (e) {
      r = { state: "error", message: String(e?.message ?? e) };
    }
    if (view.state.detail !== d) return;
    if (r.state === "ok") {
      // エラーは末尾にあるので、末尾の目印（2 番目の子）が見える位置から表示する
      const lines = tailLines(stripAnsi(r.stdout), LOG_LINES).split("\n");
      const scroll = ScrollHandle.new();
      scroll.scroll_to_item(1);
      d.logs.set(id, { phase: "ready", lines, message: "", scroll });
    } else {
      d.logs.set(id, { phase: "error", lines: [], message: logErrorMessage(r.message ?? "") });
    }
    cx.notify();
  });
}

function logArea(view, check) {
  const t = theme();
  const log = view.state.detail.logs.get(check.jobId);
  const box = div().mx(12).mb(10);
  if (!log || log.phase === "loading") {
    return box.child(h_flex().gap(6).text_size(12).text_color(t.muted)
      .child(div().frames(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], 90))
      .child("Loading log…"));
  }
  if (log.phase === "error") return box.text_size(12).text_color(t.ansi1).child(log.message);
  // 両方向のスクロールを 1 つの要素にすると縦の大きさが測れないので、縦と横を分ける。
  // max_h では縦にスクロールしないので、長いログだけ高さを決める
  const tall = log.lines.length * LOG_LINE_PX + 16 > LOG_MAX_PX;
  return box.child(v_flex().id(`gh-prs-log-${check.jobId}`).when(tall, (el) => el.h(LOG_MAX_PX)).overflow_y_scrollbar()
    .track_scroll(log.scroll).px(10).py(8).rounded(6).bg(t.background).text_color(t.foreground)
    .font_family(String(settings().font_family)).text_size(11).line_height(`${LOG_LINE_PX}px`)
    .child(h_flex().id(`gh-prs-log-x-${check.jobId}`).flex_none().items_start().overflow_x_scrollbar()
      .child(v_flex().flex_none()
        .children(log.lines.map((l) => div().whitespace_nowrap().child(l === "" ? " " : l)))))
    .child(div().flex_none().h(0)));
}

function checkRow(view, c, i, last) {
  const t = theme();
  const d = view.state.detail;
  const row = h_flex().h(36).px(12).gap(10).items_center()
    .child(checkIcon(c.state))
    .child(div().flex_1().min_w(0).truncate().child(c.name))
    .when(c.duration != null, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.muted).child(c.duration)));
  if (c.kind === "status") {
    return row.when(c.state === "failure", (el) => el.bg(tintBg(t.ansi1, 0.06)))
      .when(!last, (el) => el.border_b_1().border_color(t.border))
      .when(Boolean(c.url), (el) => el.child(div().id(`gh-prs-check-link-${i}`).flex_none()
        .text_size(11.5).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground))
        .on_click(act(view, (_e, cx) => openUrl(view, cx, c.url)))
        .child("Details ↗")));
  }
  if (!hasLog(c)) {
    return row.when(c.state === "failure", (el) => el.bg(tintBg(t.ansi1, 0.06)))
      .when(!last, (el) => el.border_b_1().border_color(t.border));
  }
  const open = d.expanded.has(c.jobId);
  return v_flex().bg(tintBg(t.ansi1, 0.06)).when(!last, (el) => el.border_b_1().border_color(t.border))
    .child(row.id(`gh-prs-check-${c.jobId}`).cursor_pointer()
      .on_click(act(view, (_e, cx) => toggleLog(view, cx, c)))
      .child(svg(`mods/gh-prs/${open ? "chevron-down" : "chevron-right"}.svg`).flex_none().size(12)
        .text_color(t.muted)))
    .when(open, (el) => el.child(logArea(view, c)))
    .when(open && Boolean(c.url), (el) => el.child(div().px(12).pb(10).text_size(12)
      .child(div().id(`gh-prs-check-log-link-${c.jobId}`).text_color(t.accent).cursor_pointer()
        .on_click(act(view, (_e, cx) => openUrl(view, cx, c.url)))
        .child("View full log in browser ↗"))));
}

// 並びは GitHub の順のまま
function renderChecks(view) {
  const d = view.state.detail;
  const t = theme();
  const checks = d.pr.checks;
  if (checks.length === 0) return emptyNote("No checks.");
  const totals = checkTotals(checks);
  const runIds = failedRunIds(checks);
  const rerun = (_e, cx) => runOp(view, cx, "rerun", async () => {
    for (const runId of runIds) {
      const r = await view.gh.run(rerunFailedArgs({ repo: d.repo, runId }));
      if (r.state !== "ok") return r;
    }
    return { state: "ok" };
  });
  return v_flex().gap(10)
    .child(h_flex().gap(10).items_center()
      .child(h_flex().flex_1().min_w(0).text_size(12).text_color(tintBg(t.foreground, 0.7))
        .child(div().text_color(t.ansi2).child(`${totals.passed} passed`))
        .child(" · ")
        .child(div().text_color(t.ansi1).child(`${totals.failed} failed`))
        .when(totals.pending > 0, (el) => el.child(" · ")
          .child(div().text_color(t.ansi3).child(`${totals.pending} pending`))))
      .when(runIds.length > 0, (el) => el.child(button("gh-prs-rerun",
        d.busy === "rerun" ? "Re-running…" : "Re-run failed jobs",
        { h: 26, px: 10, rounded: 6, disabled: d.busy !== null, onClick: act(view, rerun) }))))
    .child(v_flex().rounded(8).border_1().border_color(t.border).overflow_hidden()
      .children(checks.map((c, i) => checkRow(view, c, i, i === checks.length - 1))));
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
    .child(Textarea.new(view.commentBox).flex_1().min_w(0).h(80).px(10).py(6).rounded(8)
      .border_1().border_color(t.border).text_size(12))
    .child(button("gh-prs-comment", d.busy === "comment" ? "Commenting…" : "Comment",
      { h: 32, px: 14, disabled: d.busy !== null, onClick: act(view, submit) }));
}

function footer(view) {
  const t = theme();
  const d = view.state.detail;
  return v_flex().flex_none()
    .when(d.opError !== "", (el) => el.child(div().px(12).py(6).text_size(12).text_color(t.ansi1)
      .border_t_1().border_color(t.border).child(d.opError)))
    .when(view.state.detailTab === "overview", (el) => el.child(commentBar(view)));
}

// PR の詳細（メインのタブ）: リポジトリ、タイトル、タブ、中身、下部の操作
export function renderDetail(view, cx) {
  const t = theme();
  const d = view.state.detail;
  const root = v_flex().size_full().bg(t.surface).text_size(13).text_color(t.foreground)
    .child(topBar(view));
  if (!d.pr) return root.child(stateMessage(view));
  // merge / close されて Review タブが消えたら Overview に戻す
  if (!hasTab(d.pr, view.state.detailTab)) view.state.detailTab = "overview";
  const cur = view.state.detailTab;
  root.child(titleBlock(view, d.pr)).child(tabs(view));
  if (cur === "review") {
    return root
      .child(v_flex().flex_1().min_h(0).child(renderReviewBody(view, cx)))
      .child(footer(view));
  }
  return root
    .child(v_flex().id("gh-prs-detail-body").flex_1().min_h(0).overflow_y_scrollbar().p(14)
      .when(cur === "overview", (el) => el.child(renderOverview(view, cx)))
      .when(cur === "commits", (el) => el.child(renderCommits(d.pr)))
      .when(cur === "checks", (el) => el.child(renderChecks(view))))
    .child(footer(view));
}

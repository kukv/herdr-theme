import { View } from "gpui-kit";
import { InputState, TextareaState } from "gpui-base";
import { checking, exec, home, nextCommand, props, setShared, shared, window } from "herdr";
import { makeGh } from "./gh.js";
import {
  COUNT_QUERY, LIST_QUERY, PR_TABS, fetchLists, normalizeRepo, parseCommand, parseSearchPage,
  registerPanel, repoOptions, searchQuery,
} from "./model.js";
import { renderButton } from "./button.js";
import { renderList } from "./list.js";
import { closeRepoMenu } from "./ui.js";
import { DETAIL_TABS, closeDetail, loadDetail, openDetail, renderDetail } from "./detail.js";
import { initCommitTab, renderCommitTab } from "./commit.js";
import { initReviewTab, renderReviewTab } from "./review.js";

const COUNT_INTERVAL = 300000;
const RETRY_DELAY = 30000;
const LIST_INTERVAL = 300000;
const LABEL_INTERVAL = 60000;

export default class GhPrs extends View {
  init(_props, cx) {
    this.state = {
      phase: "loading", tab: PR_TABS[0].key, repo: null, lists: null,
      message: "", searched: [], detail: null, detailTab: "overview",
    };
    this.loading = false;
    this.pending = false;
    this.menuOpen = false;
    this.updatedAt = null;
    if (checking()) return;
    if (props()?.view === "commit") {
      this.gh = makeGh({ exec, home: home() });
      initCommitTab(this, props(), cx);
      return;
    }
    if (props()?.view === "review") {
      this.gh = makeGh({ exec, home: home() });
      initReviewTab(this, props(), cx);
      return;
    }
    const panels = registerPanel(shared("workspace.panels"), "gh-prs");
    if (panels) setShared("workspace.panels", panels);
    this.gh = makeGh({ exec, home: home() });
    if (props()?.view === "button") {
      this.fetchCount(cx);
      cx.timer.every(COUNT_INTERVAL, (cx) => this.fetchCount(cx));
      return;
    }
    this.commentBox = TextareaState.new({ placeholder: "Leave a comment…", rows: 4 });
    this.closeBox = TextareaState.new({ placeholder: "Why is this being closed?", rows: 3 });
    this.repoSearch = InputState.new({ placeholder: "Filter repositories…" });
    this.repoSearch.on("change", (_e, cx) => cx.notify());
    this.replies = new Map();
    this.refresh(cx);
    cx.timer.every(LIST_INTERVAL, (cx) => {
      if (window()?.visible !== false) this.refresh(cx);
    });
    // 「Updated …」の表示を進める
    cx.timer.every(LABEL_INTERVAL, (cx) => {
      if (window()?.visible !== false) cx.notify();
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        try {
          this.handleCommand(c, cx);
        } catch {}
        cx.notify();
      }
    });
  }

  // Review requested の件数だけを取り、shared でボタンに渡す。gh が失敗を返したときは null にしてバッジを消す。
  // 例外 (再読み込みでの中断など) のときは何も書かない。失敗したら 30 秒後に 1 度だけ取り直す
  fetchCount(cx, retry = true) {
    if (window()?.visible === false) return;
    cx.spawn(async (cx) => {
      let ok = false;
      try {
        const r = await this.gh.graphql(COUNT_QUERY, { q: searchQuery("review-requested:@me", shared("gh.exclude")) });
        const count = r.data?.search?.issueCount;
        ok = r.state === "ok" && typeof count === "number";
        setShared("gh-prs.reviewCount", ok ? count : null);
      } catch {}
      if (!ok && retry && !checking()) cx.timer.after(RETRY_DELAY, (cx) => this.fetchCount(cx, false));
    });
  }

  // 一覧を取り直す。取得中に来た更新は、今の取得が終わってから 1 回だけ取り直す（古い結果で終わらないため）
  refresh(cx) {
    // 詳細を開いている間は詳細も取り直す（他で merge された PR の表示を更新するため）。書き込みや settle の最中は触らない
    const d = this.state.detail;
    if (d && d.busy === null) loadDetail(this, cx);
    if (this.loading) {
      this.pending = true;
      return;
    }
    this.loading = true;
    this.pending = false;
    if (this.state.phase !== "ready") this.state.phase = "loading";
    cx.notify();
    cx.spawn(async (cx) => {
      const s = this.state;
      try {
        let r;
        let thrown = false;
        try {
          r = await fetchLists(this.gh, {
            query: LIST_QUERY, tabs: PR_TABS, toQuery: (q) => searchQuery(q, shared("gh.exclude")), parsePage: parseSearchPage,
          });
        } catch (e) {
          r = { state: "error", message: String(e?.message ?? e) };
          thrown = true;
        }
        if (r.state === "ok") {
          s.lists = r.lists;
          s.repo = normalizeRepo(s.repo, repoOptions(r.lists));
          s.phase = "ready";
          this.updatedAt = new Date().toISOString();
          setShared("gh-prs.reviewCount", r.lists.review.count);
        } else {
          s.phase = r.state;
          s.message = r.message ?? "";
          s.searched = r.searched ?? [];
          closeRepoMenu(this);
          if (!thrown) setShared("gh-prs.reviewCount", null);
        }
      } finally {
        this.loading = false;
        cx.notify();
        if (this.pending) this.refresh(cx);
      }
    });
  }

  openDetail(repo, number, cx) {
    closeRepoMenu(this);
    openDetail(this, repo, number, cx);
  }

  handleCommand(s, cx) {
    const c = parseCommand(s);
    if (!c) return;
    if (c.kind === "refresh") this.refresh(cx);
    else if (c.kind === "tab") {
      // 詳細を開いているときは詳細のタブ、そうでなければ一覧のタブを切り替える
      if (this.state.detail && DETAIL_TABS.some((t) => t.key === c.name)) {
        this.state.detailTab = c.name;
      } else if (PR_TABS.some((t) => t.key === c.name)) {
        this.state.tab = c.name;
        closeDetail(this);
      }
    } else if (c.kind === "open") this.openDetail(c.repo, c.number, cx);
    else if (c.kind === "back") closeDetail(this);
  }

  render(cx) {
    if (props()?.view === "button") return renderButton(this, cx);
    if (props()?.view === "commit") return renderCommitTab(this, cx);
    if (props()?.view === "review") return renderReviewTab(this, cx);
    if (this.state.detail !== null) return renderDetail(this, cx);
    return renderList(this, cx);
  }
}

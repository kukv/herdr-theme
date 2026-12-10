import { View } from "gpui-kit";
import { InputState } from "gpui-base";
import { checking, exec, home, nextCommand, props, run, setShared, shared, window } from "herdr";
import { makeGh } from "./gh.js";
import {
  COUNT_QUERY, LIST_QUERY, PR_TABS, fetchLists, normalizeRepo, parseCommand, parseSearchPage,
  repoOptions, searchQuery,
} from "./model.js";
import { renderList } from "./list.js";
import { closeRepoMenu, openDetailTab } from "./ui.js";
import { DETAIL_TABS, initDetailTab, loadDetail, renderDetail, selectDetailTab } from "./detail.js";
import { initCommitTab, renderCommitTab } from "./commit.js";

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
    // 詳細のタブ（古いレビューのタブ view: "review" も詳細のタブとして開く）
    if (props()?.view === "detail" || props()?.view === "review") {
      this.isDetail = true;
      this.gh = makeGh({ exec, home: home() });
      initDetailTab(this, props(), cx);
      this.listen(cx);
      return;
    }
    this.gh = makeGh({ exec, home: home() });
    this.repoSearch = InputState.new({ placeholder: "Filter repositories…" });
    this.repoSearch.on("change", (_e, cx) => cx.notify());
    this.refresh(cx);
    // 左ツールバーのバッジ用の件数。パネルが閉じていてもインスタンスは生きているので、5 分ごとに取り直す
    this.fetchCount(cx);
    cx.timer.every(COUNT_INTERVAL, (cx) => this.fetchCount(cx));
    cx.timer.every(LIST_INTERVAL, (cx) => {
      if (window()?.visible !== false) this.refresh(cx);
    });
    // 「Updated …」の表示を進める
    cx.timer.every(LABEL_INTERVAL, (cx) => {
      if (window()?.visible !== false) cx.notify();
    });
    this.listen(cx);
  }

  listen(cx) {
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

  // Review requested の件数だけを取り、shared で左ツールバーに渡す。gh が失敗を返したときは null にしてバッジを消す。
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
    // 詳細のタブでは、merge / close のあとに一覧へ取り直しを頼む（表示中のコピーに届き、このタブ自身にも届く）
    if (this.isDetail) {
      // 自分にも届く分は読み飛ばす（取り直すと settle の「GitHub has not updated yet」が消えるため）
      this.skipRefresh = true;
      run("gh-prs.refresh");
      return;
    }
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

  // 一覧の行から、詳細をメインのタブで開く（同じタブがあればそれを選ぶ）
  openDetail(repo, number, _cx) {
    closeRepoMenu(this);
    openDetailTab("gh-prs", repo, number);
  }

  handleCommand(s, cx) {
    const c = parseCommand(s);
    if (!c) return;
    if (this.isDetail) {
      // refresh は取り直すだけにする（ここで run("gh-prs.refresh") を送ると自分に届き続ける）
      const d = this.state.detail;
      if (c.kind === "refresh") {
        if (this.skipRefresh) this.skipRefresh = false;
        else if (d?.busy === null) loadDetail(this, cx);
      } else if (c.kind === "tab" && DETAIL_TABS.some((t) => t.key === c.name)) selectDetailTab(this, c.name, cx);
      return;
    }
    if (c.kind === "refresh") this.refresh(cx);
    else if (c.kind === "tab") {
      if (PR_TABS.some((t) => t.key === c.name)) this.state.tab = c.name;
    } else if (c.kind === "open") this.openDetail(c.repo, c.number, cx);
  }

  render(cx) {
    if (props()?.view === "commit") return renderCommitTab(this, cx);
    if (this.isDetail) return renderDetail(this, cx);
    return renderList(this, cx);
  }
}

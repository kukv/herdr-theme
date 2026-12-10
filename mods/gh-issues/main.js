import { View } from "gpui-kit";
import { InputState } from "gpui-base";
import { checking, exec, home, nextCommand, props, run, shared, window } from "herdr";
import { makeGh } from "./gh.js";
import {
  ISSUE_TABS, LIST_QUERY, fetchLists, normalizeRepo, parseCommand, parseSearchPage,
  repoOptions, searchQuery,
} from "./model.js";
import { renderList } from "./list.js";
import { closeRepoMenu, openDetailTab } from "./ui.js";
import { initDetailTab, loadDetail, renderDetail } from "./detail.js";

const LIST_INTERVAL = 300000;
const LABEL_INTERVAL = 60000;

export default class GhIssues extends View {
  init(_props, cx) {
    this.state = {
      phase: "loading", tab: ISSUE_TABS[0].key, repo: null, lists: null,
      message: "", searched: [], detail: null,
    };
    this.loading = false;
    this.menuOpen = false;
    this.updatedAt = null;
    if (checking()) return;
    this.gh = makeGh({ exec, home: home() });
    if (props()?.view === "detail") {
      this.isDetail = true;
      initDetailTab(this, props(), cx);
      this.listen(cx);
      return;
    }
    this.repoSearch = InputState.new({ placeholder: "Filter repositories…" });
    this.repoSearch.on("change", (_e, cx) => cx.notify());
    this.refresh(cx);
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

  // 一覧を取り直す。取得中に来た更新は無視する
  refresh(cx) {
    // 詳細のタブでは、close のあとに一覧へ取り直しを頼む（表示中のコピーに届き、このタブ自身にも届く）
    if (this.isDetail) {
      run("gh-issues.refresh");
      return;
    }
    if (this.loading) return;
    this.loading = true;
    if (this.state.phase !== "ready") this.state.phase = "loading";
    cx.notify();
    cx.spawn(async (cx) => {
      const s = this.state;
      try {
        let r;
        try {
          r = await fetchLists(this.gh, {
            query: LIST_QUERY, tabs: ISSUE_TABS, toQuery: (q) => searchQuery(q, shared("gh.exclude")), parsePage: parseSearchPage,
          });
        } catch (e) {
          r = { state: "error", message: String(e?.message ?? e) };
        }
        if (r.state === "ok") {
          s.lists = r.lists;
          s.repo = normalizeRepo(s.repo, repoOptions(r.lists));
          s.phase = "ready";
          this.updatedAt = new Date().toISOString();
        } else {
          s.phase = r.state;
          s.message = r.message ?? "";
          s.searched = r.searched ?? [];
          closeRepoMenu(this);
        }
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  // 一覧の行から、詳細をメインのタブで開く（同じタブがあればそれを選ぶ）
  openDetail(repo, number, _cx) {
    closeRepoMenu(this);
    openDetailTab("gh-issues", repo, number);
  }

  handleCommand(s, cx) {
    const c = parseCommand(s);
    if (!c) return;
    if (this.isDetail) {
      // refresh は取り直すだけにする（ここで run("gh-issues.refresh") を送ると自分に届き続ける）
      if (c.kind === "refresh" && this.state.detail.busy === null) loadDetail(this, cx);
      return;
    }
    if (c.kind === "refresh") this.refresh(cx);
    else if (c.kind === "tab") {
      if (ISSUE_TABS.some((t) => t.key === c.name)) this.state.tab = c.name;
    } else if (c.kind === "open") this.openDetail(c.repo, c.number, cx);
  }

  render(cx) {
    if (this.isDetail) return renderDetail(this, cx);
    return renderList(this, cx);
  }
}

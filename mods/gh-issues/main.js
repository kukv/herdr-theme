import { View } from "gpui-kit";
import { InputState, TextareaState } from "gpui-base";
import { checking, exec, home, nextCommand, props, setShared, shared, window } from "herdr";
import { makeGh } from "./gh.js";
import {
  ISSUE_TABS, LIST_QUERY, fetchLists, normalizeRepo, parseCommand, parseSearchPage,
  registerPanel, repoOptions, searchQuery,
} from "./model.js";
import { renderButton } from "./button.js";
import { renderList } from "./list.js";
import { closeRepoMenu } from "./ui.js";
import { closeDetail, openDetail, renderDetail } from "./detail.js";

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
    const panels = registerPanel(shared("workspace.panels"), "gh-issues");
    if (panels) setShared("workspace.panels", panels);
    if (props()?.view === "button") return;
    this.gh = makeGh({ exec, home: home() });
    this.commentBox = TextareaState.new({ placeholder: "Leave a comment…", rows: 4 });
    this.closeBox = TextareaState.new({ placeholder: "Why is this being closed?", rows: 3 });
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

  openDetail(repo, number, cx) {
    closeRepoMenu(this);
    openDetail(this, repo, number, cx);
  }

  handleCommand(s, cx) {
    const c = parseCommand(s);
    if (!c) return;
    if (c.kind === "refresh") this.refresh(cx);
    else if (c.kind === "tab") {
      if (ISSUE_TABS.some((t) => t.key === c.name)) {
        this.state.tab = c.name;
        closeDetail(this);
      }
    } else if (c.kind === "open") this.openDetail(c.repo, c.number, cx);
    else if (c.kind === "back") closeDetail(this);
  }

  render(cx) {
    if (props()?.view === "button") return renderButton(this, cx);
    if (this.state.detail !== null) return renderDetail(this, cx);
    return renderList(this, cx);
  }
}

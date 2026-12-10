# PR / Issue の詳細をメインのタブで開く Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 一覧（左パネル）で押した PR / Issue の詳細を、メインの領域のタブ（名前 `owner/repo#N`）で開く。同じタブがあればそれを選ぶ。PR の詳細には Review タブを足す。

**Architecture:** 同じ mod の 2 つ目のコピーを `tab.new {mod, props: {view: "detail", repo, number}}` で開き、そのコピーが詳細を描く（今のコミット・レビューのタブと同じ仕組み）。既存タブの探索とタブ名・props は model.js の shared 部の純粋な関数、`tab.new` / `tab.select` を呼ぶのは shared の ui.js の `openDetailTab`。詳細の状態（`view.state.detail`）と描画関数は今のものをそのまま使い、左パネル用の見出しと戻るボタンを外す。

**Tech Stack:** herdr-app mod（gpui-kit / gpui-base / herdr）、Node の `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-11-detail-tabs-design.md`

## Global Constraints

- タブ名は `owner/repo#N`。探す範囲は全スペース。見つからなければ今表示しているスペースに開く。
- 探す条件: `named` で名前が一致し、そのタブに `mod === "gh-prs"`（Issue は `"gh-issues"`）のペインがある。
- 詳細のタブの props は `{ view: "detail", repo, number }`。古い `{ view: "review", repo, number }` のタブは詳細のタブとして開き、Review タブを選んだ状態で始める。
- 詳細のタブの背景は `t.surface`。左パネル用の見出し（`panelHeader`）と戻るボタンは出さない。リポジトリ名とブラウザで開くボタンの行は残す。
- Review タブは `pr.state === "OPEN"` のときだけ。変更ファイルの取得は Review タブを最初に開いたとき。
- 書き溜めの shared キー `gh-prs.review.<owner>/<repo>#<N>` は変えない。
- `back` コマンドはなくす。
- gh-prs と gh-issues の `ui.js` と model.js の shared 部は同一に保つ（`scripts/check-shared.sh`）。
- 実機で確かめるときは symlink をこの worktree に向け、`herdr-app do app.restart` してから撮り、終わったら main のチェックアウトに戻す。

## Review Focus

1. 詳細のタブが `refresh` コマンドを受けたときに `run("gh-prs.refresh")` を送り返すと、自分にも届いて無限に回る。コマンドで受けた `refresh` は詳細を取り直すだけにする（Task 2, 3 で確認）。
2. Review タブを開いている間に PR が merge / close された: Review タブが消えるので Overview に戻す（Task 2）。
3. 同じ名前のタブが別のスペースにある: そのスペースを選んでからタブを選ぶ（Task 1 のテスト）。
4. 名前を付けていないタブ（`named: false`）がたまたま同じ名前: 対象にしない（Task 1 のテスト）。
5. `gh-prs.tab:review` は一覧（Review requested）と詳細のタブ（Review）の両方に届く。それぞれ自分の役割で解釈すればよい（Task 2）。

---

### Task 1: タブ名・props・既存タブの探索と、タブを開く関数

**Files:**
- Modify: `mods/gh-prs/model.js`（shared 部 1–168 行）、`mods/gh-issues/model.js`（同じ内容）
- Modify: `mods/gh-prs/ui.js`、`mods/gh-issues/ui.js`（同じ内容）
- Modify: `mods/gh-prs/model.js:536-538`（`reviewTabProps` を消す）
- Test: `mods/gh-prs/test/model.test.js`、`mods/gh-issues/test/model.test.js`

**Interfaces:**
- Produces（model.js shared 部）:
  - `detailTabName(repo: string, number: number): string` → `"owner/repo#N"`
  - `detailTabProps(repo: string, number: number): {view: "detail", repo, number}`
  - `findDetailTab(spaces: SpaceInfo[], panes: PaneInfo[], name: string, mod: string): {spaceId: string, tabId: string} | null`
  - `parseCommand` は `"back"` で `null` を返す。
- Produces（ui.js）: `openDetailTab(mod: string, repo: string, number: number): void` — 見つかれば `run("space.select", {id: spaceId})` と `run("tab.select", {id: tabId})`、なければ `run("tab.new", {name, mod, props})`。

- [ ] **Step 1: 失敗するテストを書く**（両方の test ファイルに同じもの。gh-prs の `reviewTabProps` のテストと import は消す）

```js
test("detailTabName / detailTabProps", () => {
  assert.equal(detailTabName("o/r", 12), "o/r#12");
  assert.deepEqual(detailTabProps("o/r", 12), { view: "detail", repo: "o/r", number: 12 });
});

test("findDetailTab: a named tab with a pane of the mod, in any space", () => {
  const spaces = [
    { id: "s1", tabs: [{ id: "t1", name: "o/r#12", named: false }] },
    { id: "s2", tabs: [{ id: "t2", name: "o/r#12", named: true }, { id: "t3", name: "o/r#12", named: true }] },
  ];
  const panes = [
    { pane: "p1", tab: "t1", mod: "gh-prs" },
    { pane: "p2", tab: "t2", terminal: "x" },
    { pane: "p3", tab: "t3", mod: "gh-prs" },
  ];
  assert.deepEqual(findDetailTab(spaces, panes, "o/r#12", "gh-prs"), { spaceId: "s2", tabId: "t3" });
  assert.equal(findDetailTab(spaces, panes, "o/r#12", "gh-issues"), null);
  assert.equal(findDetailTab(spaces, panes, "o/r#13", "gh-prs"), null);
});
```

`parseCommand` のテストの `assert.deepEqual(parseCommand("back"), { kind: "back" })` を `assert.equal(parseCommand("back"), null)` に変える。

- [ ] **Step 2: 失敗を確かめる** — `npm test` → `detailTabName is not a function` などで FAIL。
- [ ] **Step 3: 実装する** — 3 つの関数を両方の model.js の shared 部に同じ内容で足し、`parseCommand` の `back` の行を消す。gh-prs の `reviewTabProps` を消す（使っている detail.js の import は Task 2 で外す。この時点で import を外してもよい）。`openDetailTab` を両方の ui.js に同じ内容で足す（`spaces`, `panes` を herdr から import）。
- [ ] **Step 4: 通ることを確かめる** — `npm test` → 全部 PASS、check-shared のエラーなし。
- [ ] **Step 5: Commit** — `feat(gh): 詳細のタブの名前・props・既存タブの探索を足す`

### Task 2: gh-prs の詳細をタブで開き、Review をタブにする

**Files:**
- Modify: `mods/gh-prs/main.js`、`mods/gh-prs/detail.js`、`mods/gh-prs/review.js`、`mods/gh-prs/README.md`、`mods/gh-prs/RECIPE.md`（必要なら）
- Delete: `mods/gh-prs/chevron-left.svg`、`mods/gh-issues/chevron-left.svg`、`scripts/check-shared.sh` の一覧から `chevron-left.svg`（戻るボタンがなくなり使われなくなるため。gh-issues 側も Task 3 で戻るボタンを消すが、shared の一致のため両方をここで消す）

**Interfaces:**
- Consumes: Task 1 の `openDetailTab`, `detailTabProps`。
- Produces:
  - `DETAIL_TABS` に `{ key: "review", label: "Review" }` を足す（描くのは `pr.state === "OPEN"` のときだけ）。
  - `initDetailTab(view, p: {view, repo, number}, cx)`（detail.js）: `commentBox`, `closeBox`, `replies` を用意して `openDetail` を呼ぶ。`p.view === "review"` なら `detailTab = "review"`。表示中は 5 分ごとに `d.busy === null` なら `loadDetail`。
  - `renderReviewBody(view, cx)`（review.js）: 今の `renderReviewTab` から、見出しのタイトル行とブラウザのボタンを外したもの。リポジトリ・ファイル数・+N −N・ツリーのボタンの 1 行は残す。`initReviewTab` は Review タブを初めて選んだときに呼ぶ（`view.review` が未定義なら）。

- [ ] **Step 1: main.js の分岐を変える**
  - `props()?.view === "detail" || "review"` → `this.gh` を作って `initDetailTab`、`nextCommand` のループを始める。一覧用のタイマー（件数・一覧の取得・ラベル）は始めない。`render` は `renderDetail`。
  - 詳細のタブでのコマンド: `refresh` → `d.busy === null` なら `loadDetail`（**`run` は呼ばない**）。`tab:<DETAIL_TABS のキー>` → 切り替え（`review` は OPEN のときだけ）。`open` は無視。
  - 詳細のタブの `refresh(cx)` メソッド（overview.js と settleDetail が呼ぶ）: `run("gh-prs.refresh")` を送る（一覧と自分に届く）。
  - 一覧: `openDetail(repo, number, cx)` メソッドは `closeRepoMenu` のあと `openDetailTab("gh-prs", repo, number)`。`open` コマンドも同じ。`tab:` は `PR_TABS` だけ。`back` と `closeDetail` の呼び出し、`refresh` 内の詳細の取り直し、`view: "review"` の分岐を消す。
- [ ] **Step 2: detail.js を直す** — `renderDetail` の背景を `t.surface` に、`panelHeader` を外し、`topBar` から戻るボタンを外す（リポジトリ名とブラウザのボタンは右寄せで残す）。`titleBlock` の Review ボタンを消す。`tabs()` は Review を OPEN のときだけ出す。`detailTab === "review"` で PR が OPEN でなくなったら `"overview"` に戻す（描画の前に）。Review のときは中身を、スクロールと余白のある本体ではなく `flex_1 min_h(0)` の箱に `renderReviewBody` を入れて描き、下部のコメント欄は出さない（今も overview だけ）。Review タブを押したら、`view.review` が未定義なら `initReviewTab(view, {repo: d.repo, number: d.number}, cx)`。不要になった `closeDetail` の export と `reviewTabProps` の import を消す。
- [ ] **Step 3: 確かめる** — `npm test` が PASS、`herdr-app check mods/gh-prs` がエラーなし。
- [ ] **Step 4: README を直す** — 「詳細は Overview / Commits / Checks の 3 画面」を、一覧の行で `owner/repo#N` のタブを開く（あればそれを選ぶ）こと、Overview / Commits / Checks / Review の 4 タブ（Review は OPEN のときだけ）に書き換える。「レビュー: … Review を押すと」を Review タブに直す。コマンドの `gh-prs.back` を消し、`open` がタブを開くこと、`tab:` が一覧と詳細のタブの両方に届くことを書く。
- [ ] **Step 5: Commit** — `feat(gh-prs): PR の詳細をメインのタブで開き、Review をタブにする`

### Task 3: gh-issues の詳細をタブで開く

**Files:**
- Modify: `mods/gh-issues/main.js`、`mods/gh-issues/detail.js`、`mods/gh-issues/README.md`

**Interfaces:**
- Consumes: Task 1 の `openDetailTab`。
- Produces: `initDetailTab(view, p, cx)`（gh-issues の detail.js）— Task 2 と同じ役割（Review はない）。

- [ ] **Step 1: main.js** — Task 2 Step 1 と同じ分け方（`view === "detail"`、`refresh` コマンドは取り直しだけ、一覧の `openDetail` は `openDetailTab("gh-issues", …)`、`back` を消す）。`init` の `checking()` の扱いは今と同じ。
- [ ] **Step 2: detail.js** — 背景を `t.surface`、`panelHeader` と戻るボタンを外す。Close の成功後に `run("gh-issues.refresh")` を送る（今は送っていないので、`runOp` の `onOk` で送る）。`closeDetail` を消す。
- [ ] **Step 3: 確かめる** — `npm test` PASS、`herdr-app check mods/gh-issues` エラーなし。
- [ ] **Step 4: README** — 詳細がタブで開くこと、`gh-issues.back` の削除。
- [ ] **Step 5: Commit** — `feat(gh-issues): Issue の詳細をメインのタブで開く`

### Task 4: 実機で確かめる

- [ ] **Step 1:** `~/.config/herdr-app/mods/{gh-prs,gh-issues}` の symlink をこの worktree の `mods/` に向け、`herdr-app do app.restart`。
- [ ] **Step 2:** `herdr-app do gh-prs.open:<実在の open な PR>` と `herdr-app shot` で、タブ名 `owner/repo#N`、背景、4 つのタブ、左パネルの一覧が残っていることを見る。`herdr-app do gh-prs.tab:review` で Review タブを撮る。
- [ ] **Step 3:** 同じ `open` をもう一度送り、タブが増えずに選ばれることを `spaces()` 相当（`herdr-app` の状態の出力）か撮影で確かめる。
- [ ] **Step 4:** Issue も同じ（`gh-issues.open:…`）。
- [ ] **Step 5:** symlink を main のチェックアウトに戻し、`app.restart`。クリック（一覧の行・タブ）は Claude からは押せないので、未確認として PR に書く。

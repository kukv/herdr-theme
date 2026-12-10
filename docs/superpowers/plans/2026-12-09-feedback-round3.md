# フィードバック 3 回目 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** gh-prs / gh-issues にフィードバック 3 回目の 7 件（マージ後の表示、ファイルツリー、ボタン位置、除外設定、Created、diff の色、レビュー）を入れる。

**Architecture:** 判断はすべて `model.js` の純粋関数に置き、`node --test` で確かめる。描画は gpui-kit の既存のやり方に合わせる。diff の描画は `diff.js`、ツリーは `tree.js` に切り出し、コミットのタブ（`commit.js`）と新しいレビューのタブ（`review.js`）で共有する。レビューのタブはコミットのタブと同じく `run("tab.new", { mod: "gh-prs", props })` で開き、`main.js` が `props().view` で振り分ける。

**Tech Stack:** herdr-app mod API（`herdr`, `gpui-kit`, `gpui-base`）、`gh` CLI（`gh api`, `gh api graphql`）、Node の `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-09-feedback-round3-design.md`

## Global Constraints

- 本物の PR / Issue に書き込み操作をしない（merge、review 送信、コメントは実行しない。実機の確認はユーザーにお願いする）
- spec と違う見た目・動きを入れない。spec にない判断は「こちらで決めたこと」として README か plan に書く
- 参照リポジトリのコードをコピーしない
- `model.js` の `// --- shared ---` 〜 `// --- end shared ---` は gh-prs と gh-issues で一字一句同じにする（`scripts/check-shared.sh`）
- UI 文言は英語、コメントとドキュメントは日本語（既存どおり）
- 除外の既定値：`{ owners: ["bright-room-sandbox"] }`、shared のキー `gh.exclude`、検索条件は `-user:<owner>`
- diff の上限：1 ファイル 300 行（`MAX_FILE_LINES`）、最初から開く合計 1500 行（`OPEN_BUDGET`）
- 取り直し：2 秒間隔、最大 5 回
- ツリーの幅 260px
- 書き溜めの shared のキー `gh-prs.review.<repo>#<N>`、形 `{ headRefOid, comments }`
- 実機確認の前に `herdr-app do app.restart`（symlink の mod は再起動まで読み直されない）

## Review Focus

1. 除外の設定が壊れた値（`null`、`{}`、`owners` が配列でない、空文字を含む）でも一覧が出ること → Task 1 の `excludeQualifiers` のテスト
2. 改行・引用符・バックスラッシュ・絵文字を含むレビューコメントが、そのまま GitHub に届く形の GraphQL になること → Task 6 の `submitReviewMutation` のテスト
3. hunk が複数ある patch、`\ No newline at end of file` の行、空の patch で行番号がずれないこと → Task 4 の `numberedPatchLines` のテスト
4. ルート直下のファイルとディレクトリの混在、同名のファイルとディレクトリ、名前の変わったファイルでツリーが崩れないこと → Task 5 の `fileTree` のテスト
5. push 後に行がなくなった書き溜めが送信に入らないこと → Task 6 の `outdatedDrafts` のテスト

---

### Task 1: 除外設定と Created

**Files:**
- Modify: `mods/gh-prs/model.js`（shared 部に追加、`PR_TABS`、`searchQuery`、`rowBadge`）
- Modify: `mods/gh-issues/model.js`（shared 部に同じものを追加、`searchQuery`）
- Modify: `mods/gh-prs/main.js`、`mods/gh-issues/main.js`（`searchQuery` に `shared("gh.exclude")` を渡す）
- Modify: `mods/gh-prs/README.md`、`mods/gh-issues/README.md`（タブ名、コマンド例 `tab:created`、除外の説明）
- Test: `mods/gh-prs/test/model.test.js`、`mods/gh-issues/test/model.test.js`

**Interfaces:**
- Produces（shared 部）: `DEFAULT_EXCLUDE = { owners: ["bright-room-sandbox"] }`、`excludeQualifiers(exclude: unknown) => string`（先頭に空白付き、なければ `""`）
- Produces: gh-prs `searchQuery(qualifier: string, exclude?: unknown) => string`、gh-issues `searchQuery(q: string, exclude?: unknown) => string`。`exclude` が `undefined` なら `DEFAULT_EXCLUDE` を使う
- Produces: `PR_TABS[0] = { key: "created", label: "Created", qualifier: "author:@me" }`

- [ ] **Step 1: 失敗するテストを書く**（両 mod の test に同じ `excludeQualifiers` のテスト）

```js
test("excludeQualifiers", () => {
  assert.equal(excludeQualifiers(undefined), " -user:bright-room-sandbox");
  assert.equal(excludeQualifiers({ owners: ["a", "b"] }), " -user:a -user:b");
  assert.equal(excludeQualifiers({ owners: [] }), "");
  assert.equal(excludeQualifiers(null), "");
  assert.equal(excludeQualifiers({}), "");
  assert.equal(excludeQualifiers({ owners: "a" }), "");
  assert.equal(excludeQualifiers({ owners: ["", " a ", 3, "b c"] }), " -user:a");
});
```

gh-prs のみ：

```js
test("searchQuery adds exclusions", () => {
  assert.equal(searchQuery("author:@me"), "is:pr is:open archived:false author:@me -user:bright-room-sandbox");
  assert.equal(searchQuery("author:@me", { owners: [] }), "is:pr is:open archived:false author:@me");
});
test("PR_TABS starts with Created", () => assert.deepEqual(PR_TABS[0], { key: "created", label: "Created", qualifier: "author:@me" }));
test("rowBadge uses review state on created", () => {
  assert.deepEqual(rowBadge({ isDraft: false, reviewDecision: "APPROVED", author: "x" }, "created"), { text: "Approved", tone: "ok" });
  assert.deepEqual(rowBadge({ isDraft: false, reviewDecision: "APPROVED", author: "x" }, "review"), { text: "by x", tone: "mute" });
});
```

gh-issues は `searchQuery("author:@me")` が `"is:issue is:open archived:false author:@me -user:bright-room-sandbox"`。既存テストの `mine` キー・`"Mine"` は `created` / `"Created"` に直す（fixture のキー名 `fx.mine` はそのままでよい）。

- [ ] **Step 2: `npm test` が新しいテストで落ちることを確かめる**
- [ ] **Step 3: 実装する。** owner は文字列で、trim 後に空でなく空白を含まないものだけ使う（trim した値を使う）。main.js では `toQuery: (q) => searchQuery(q, shared("gh.exclude"))`、件数取得も同じ。refresh のたびに読む
- [ ] **Step 4: `npm test` が通ることを確かめる**（check-shared も通る）
- [ ] **Step 5: コミット** `feat: bright-room-sandbox を一覧から除外し、Mine を Created にする`

### Task 2: Merge / Close のあと状態が変わるまで取り直す

**Files:**
- Modify: `mods/gh-prs/model.js`、`mods/gh-prs/detail.js`（`runOp`、`loadDetail`）、`mods/gh-prs/overview.js`（merge / close の `runOp` 呼び出し）
- Test: `mods/gh-prs/test/model.test.js`

**Interfaces:**
- Produces: `opSettled(op: "merge" | "close", state: string) => boolean`、`SETTLE_TRIES = 5`、`SETTLE_MS = 2000`
- Produces: `runOp(view, cx, key, task, onOk, settle?: "merge" | "close")`。`loadDetail(view, cx) => Promise<void>`（取り直しが終わるまで待てるようにする）

- [ ] **Step 1: テスト**

```js
test("opSettled", () => {
  assert.equal(opSettled("merge", "MERGED"), true);
  assert.equal(opSettled("merge", "OPEN"), false);
  assert.equal(opSettled("merge", "CLOSED"), false);
  assert.equal(opSettled("close", "CLOSED"), true);
  assert.equal(opSettled("close", "MERGED"), true);
  assert.equal(opSettled("close", "OPEN"), false);
});
```

- [ ] **Step 2: 落ちることを確かめる**
- [ ] **Step 3: 実装する。** `settle` があるときは、成功後に `d.busy` を `"settling"` のままにして、`loadDetail` → `opSettled(settle, d.pr.state)` を最大 `SETTLE_TRIES` 回、`SETTLE_MS` 間隔で繰り返す（`cx.timer.after` か `await` の sleep）。変わったら `d.busy = null`。変わらなければ `d.busy = null`、`d.opError = "GitHub has not updated yet. Reload to check."`、`view.refresh(cx)`。詳細が閉じられたら（`view.state.detail !== d`）やめる。merge / close の呼び出しで `settle` を渡す
- [ ] **Step 4: `npm test` と `herdr-app check mods/gh-prs` が通ることを確かめる**
- [ ] **Step 5: コミット** `fix(gh-prs): マージ後に状態が変わるまで詳細を取り直す`

### Task 3: Open in worktree と Review をタイトルブロックへ

**Files:**
- Modify: `mods/gh-prs/detail.js`（`titleBlock`、`footer`、`openReviewTab` を追加）、`mods/gh-prs/model.js`
- Test: `mods/gh-prs/test/model.test.js`

**Interfaces:**
- Produces: `reviewTabProps(repo: string, number: number) => { view: "review", repo, number }`
- Consumes（Task 7 が実装）：`main.js` が `props().view === "review"` を描画する。Task 3 の時点では開いたタブは空でよい

- [ ] **Step 1: テスト** `assert.deepEqual(reviewTabProps("o/r", 3), { view: "review", repo: "o/r", number: 3 })`
- [ ] **Step 2: 落ちることを確かめる**
- [ ] **Step 3: 実装する。** `titleBlock(view, pr)` の「… into main from xxx」の行の下に `h_flex().gap(8)` で 2 つのボタン：`button("gh-prs-open-worktree", <branch.svg + "Open in worktree">, { h: 28, px: 10, kind: "primary", disabled: d.busy !== null, onClick: openWorktree })`（状態によらず出す）と、`pr.state === "OPEN"` のときだけ `button("gh-prs-review", "Review", { h: 28, px: 10, onClick: () => run("tab.new", { name: `#${pr.number} review`, mod: "gh-prs", props: reviewTabProps(d.repo, pr.number) }) })`。`grow` は付けない。`footer` から Open in worktree の行を消す（opError とコメント欄は残す。コメント欄がないタブでは footer に何も出さない）
- [ ] **Step 4: テストと check が通ることを確かめる**
- [ ] **Step 5: コミット** `feat(gh-prs): Open in worktree と Review をタイトルの下に置く`

### Task 4: 行番号付きの diff と濃い色（diff.js）

**Files:**
- Create: `mods/gh-prs/diff.js`
- Modify: `mods/gh-prs/model.js`、`mods/gh-prs/commit.js`（`patchView` を `diff.js` に移す）
- Test: `mods/gh-prs/test/model.test.js`

**Interfaces:**
- Produces: `numberedPatchLines(patch: string | null) => { kind: "hunk" | "add" | "del" | "context" | "note", text: string, oldLine: number | null, newLine: number | null }[]`。`"\ No newline…"` の行は `note`（行番号なし、コメント不可）。既存の `patchLines` はこれに置き換えて消す（`collapsedFiles` も新しい関数を使う）
- Produces: `DIFF_ALPHA = 0.35`
- Produces（diff.js）: `renderPatch({ id: string, lines, hidden: number, moreUrl: string, rowExtra?: (line, index) => Element | null, onLineClick?: (line, index, cx) => void }) => Element`。行は `[旧番号 48px][新番号 48px][記号 16px][本文]`。add/del の背景は `tintBg(ansi2|ansi1, DIFF_ALPHA)`、記号の色は ansi2 / ansi1、hunk の行は `t.raised` 背景と `t.accent` の文字。`rowExtra` は行の直後に差し込む要素（レビューの入力欄・書き溜め用）

- [ ] **Step 1: テスト**

```js
test("numberedPatchLines", () => {
  const p = "@@ -10,3 +10,4 @@ fn\n a\n-b\n+c\n+d\n e\n@@ -40,1 +41,1 @@\n-x\n+y\n\\ No newline at end of file";
  assert.deepEqual(numberedPatchLines(p).map((l) => [l.kind, l.oldLine, l.newLine]), [
    ["hunk", null, null], ["context", 10, 10], ["del", 11, null], ["add", null, 11], ["add", null, 12],
    ["context", 12, 13], ["hunk", null, null], ["del", 40, null], ["add", null, 41], ["note", null, null],
  ]);
  assert.deepEqual(numberedPatchLines(null), []);
  assert.deepEqual(numberedPatchLines(""), []);
  assert.deepEqual(numberedPatchLines("@@ -0,0 +1 @@\n+a").map((l) => l.newLine), [null, 1]);
});
```

- [ ] **Step 2: 落ちることを確かめる**
- [ ] **Step 3: 実装する。** hunk 見出しは `/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/`。commit.js は `renderPatch` を使う形にする
- [ ] **Step 4: テストと check が通ることを確かめる。** `app.restart` 後に任意の PR のコミットのタブを開いて shot を撮り、行番号と前より濃い色を見る。読みにくければ `DIFF_ALPHA` を 0.30〜0.40 で調整
- [ ] **Step 5: コミット** `feat(gh-prs): diff に行番号を付け、色を濃くする`

### Task 5: ファイルツリー（tree.js）とコミットのタブへの組み込み

**Files:**
- Create: `mods/gh-prs/tree.js`
- Modify: `mods/gh-prs/model.js`、`mods/gh-prs/commit.js`
- Test: `mods/gh-prs/test/model.test.js`

**Interfaces:**
- Produces: `fileTree(files: { path: string, additions: number, deletions: number }[]) => Node[]`。`Node = { kind: "dir", key: string, name: string, children: Node[] } | { kind: "file", key: string, name: string, index: number, additions, deletions }`。`key` はフルパス（dir は末尾 `/`）、`index` は `files` での位置。各階層はディレクトリが先、次にファイル、それぞれ名前順。子が 1 つのディレクトリだけのディレクトリは `a/b/` のように名前をまとめる
- Produces: `visibleTreeRows(nodes: Node[], collapsed: Set<string>) => { node: Node, depth: number }[]`
- Produces（tree.js）: `renderTree(state: { collapsed: Set<string>, hidden: boolean }, files, { idPrefix: string, onFile: (index, cx) => void }) => Element` と `treeToggle(state, idPrefix) => Element`（ツリー全体を隠すアイコン）
- 画面：`h_flex()` に、`state.hidden` でなければ幅 260px のツリー（右に境界線、縦スクロール）、残りに diff のカード列。カード列は `ScrollHandle` を持つ縦スクロールで、カードを直接の子にする（`scroll_to_item(index)` のため）。ファイルをクリックしたら、閉じていたカードを開き、次のフレームで `scroll_to_item(index, "top")`

- [ ] **Step 1: テスト**

```js
const F = (path) => ({ path, additions: 1, deletions: 0 });
test("fileTree", () => {
  const t = fileTree([F("README.md"), F("mods/gh-prs/model.js"), F("mods/gh-prs/diff.js"), F("mods/gh-issues/x.js"), F("docs/a/b/c.md")]);
  assert.deepEqual(t.map((n) => [n.kind, n.name]), [["dir", "docs/a/b/"], ["dir", "mods/"], ["file", "README.md"]]);
  const mods = t[1];
  assert.deepEqual(mods.children.map((n) => n.name), ["gh-issues/", "gh-prs/"]);
  assert.deepEqual(mods.children[1].children.map((n) => [n.name, n.index]), [["diff.js", 2], ["model.js", 1]]);
  assert.equal(t[0].key, "docs/a/b/");
});
test("fileTree keeps a file and a dir with the same name apart", () => {
  const t = fileTree([F("a"), F("a/b")]);
  assert.deepEqual(t.map((n) => [n.kind, n.key]), [["dir", "a/"], ["file", "a"]]);
});
test("visibleTreeRows", () => {
  const t = fileTree([F("x/a.js"), F("x/y/b.js"), F("c.js")]);
  assert.deepEqual(visibleTreeRows(t, new Set()).map((r) => [r.node.name, r.depth]),
    [["x/", 0], ["y/", 1], ["b.js", 2], ["a.js", 1], ["c.js", 0]]);
  assert.deepEqual(visibleTreeRows(t, new Set(["x/"])).map((r) => r.node.name), ["x/", "c.js"]);
});
```

- [ ] **Step 2: 落ちることを確かめる**
- [ ] **Step 3: 実装する**（tree.js とコミットのタブへの組み込み。ヘッダの右に `treeToggle`）
- [ ] **Step 4: テストと check が通ることを確かめる。** `app.restart` 後、コミットのタブで shot：ツリーが出る、ディレクトリを閉じられる、ツリーを隠せる、ファイルのクリックでその diff まで飛ぶ
- [ ] **Step 5: コミット** `feat(gh-prs): コミットのタブにファイルツリーを付ける`

**こちらで決めたこと（Task 5）**
- ツリーを隠すアイコン（`sidebar.svg`）は spec の「ツリー上部」ではなく、brief どおりヘッダの右（↗ の右）に置く。ツリーを隠したあとも押して戻せるようにするため
- `ScrollHandle.scroll_to_item` は引数が index だけで、最小の移動で見せる（下にあるカードは下端に揃う）。見出しを上に揃えるため、いったん最後のカードへ送り、次のフレーム（16ms 後）に目的のカードへ戻す
- ツリーのファイルの行は、0 の +N / −N を出さない（spec の画面の図に合わせる）

### Task 6: レビューの純粋関数

**Files:**
- Modify: `mods/gh-prs/model.js`
- Test: `mods/gh-prs/test/model.test.js`

**Interfaces:**
- Produces:
  - `REVIEW_HEAD_QUERY`（`repository(owner,name){pullRequest(number){id number title url state headRefOid viewerDidAuthor additions deletions}}`）と `parseReviewHead(data) => { id, number, title, url, state, headRefOid, viewerDidAuthor, additions, deletions }`
  - `prFilesArgs({ repo, number }) => ["api", "--paginate", "--slurp", "repos/<repo>/pulls/<number>/files?per_page=100"]`
  - `parsePrFiles(stdout) => { path, previous, status, additions, deletions, patch }[]`（`--slurp` のページの配列を平らにする。`patch` がなければ `null`）
  - `reviewPosition(line) => { line: number, side: "RIGHT" | "LEFT" } | null`（add / context は新番号で RIGHT、del は旧番号で LEFT、hunk / note は null）
  - `draftKey(repo, number) => "gh-prs.review.<repo>#<number>"`
  - `Draft = { id: string, path: string, line: number, side: "RIGHT" | "LEFT", body: string }`
  - `outdatedDrafts(drafts: Draft[], files) => Set<string>`（ファイルがない、patch がない、または 300 行の上限内の `numberedPatchLines` に同じ line/side の行がない draft の id）
  - `reviewEvents(viewerDidAuthor: boolean) => ("COMMENT" | "APPROVE" | "REQUEST_CHANGES")[]`
  - `canSubmitReview({ event, body, drafts }) => boolean`（APPROVE は常に true。ほかは本文が空白だけでなく、または drafts が 1 件以上）
  - `submitReviewMutation({ pullRequestId, commitOID, event, body, drafts }) => { query: string, vars: Record<string,string> }`。`pullRequestId` `commitOID` `event` `body` は変数で渡し（`event` は `PullRequestReviewEvent!` 型）、`threads` は `JSON.stringify` で文字列をエスケープしたインラインの値として query に埋める（`gh api graphql` で配列のオブジェクトを変数に渡す方法が確かでないため）。`side` は enum としてクォートなし、`line` は整数

- [ ] **Step 1: テスト**（fixture `mods/gh-prs/test/fixtures/pr-files.json` を 2 ページ分の `--slurp` 形式で作る：1 ページ目に名前の変わったファイル 1 件と patch のないファイル 1 件、2 ページ目に 1 件）

```js
test("parsePrFiles flattens pages", () => {
  const files = parsePrFiles(readFileSync(new URL("./fixtures/pr-files.json", import.meta.url), "utf8"));
  assert.equal(files.length, 3);
  assert.equal(files[0].previous, "old/name.js");
  assert.equal(files[1].patch, null);
});
test("reviewPosition", () => {
  const ls = numberedPatchLines("@@ -1,2 +1,2 @@\n a\n-b\n+c");
  assert.deepEqual(ls.map(reviewPosition), [null, { line: 1, side: "RIGHT" }, { line: 2, side: "LEFT" }, { line: 2, side: "RIGHT" }]);
});
test("outdatedDrafts", () => {
  const files = [{ path: "a.js", patch: "@@ -1 +1 @@\n-x\n+y" }, { path: "bin", patch: null }];
  const drafts = [
    { id: "1", path: "a.js", line: 1, side: "RIGHT", body: "ok" },
    { id: "2", path: "a.js", line: 9, side: "RIGHT", body: "gone line" },
    { id: "3", path: "gone.js", line: 1, side: "RIGHT", body: "gone file" },
    { id: "4", path: "bin", line: 1, side: "RIGHT", body: "no patch" },
  ];
  assert.deepEqual([...outdatedDrafts(drafts, files)].sort(), ["2", "3", "4"]);
});
test("reviewEvents", () => {
  assert.deepEqual(reviewEvents(true), ["COMMENT"]);
  assert.deepEqual(reviewEvents(false), ["COMMENT", "APPROVE", "REQUEST_CHANGES"]);
});
test("canSubmitReview", () => {
  assert.equal(canSubmitReview({ event: "APPROVE", body: "", drafts: [] }), true);
  assert.equal(canSubmitReview({ event: "COMMENT", body: "  ", drafts: [] }), false);
  assert.equal(canSubmitReview({ event: "REQUEST_CHANGES", body: "fix", drafts: [] }), true);
  assert.equal(canSubmitReview({ event: "COMMENT", body: "", drafts: [{}] }), true);
});
test("submitReviewMutation escapes text", () => {
  const { query, vars } = submitReviewMutation({
    pullRequestId: "PR_1", commitOID: "abc", event: "COMMENT", body: "sum",
    drafts: [{ id: "1", path: 'a "q".js', line: 3, side: "LEFT", body: 'line1\nline2 "x" \\ 😀' }],
  });
  assert.deepEqual(vars, { pullRequestId: "PR_1", commitOID: "abc", event: "COMMENT", body: "sum" });
  assert.match(query, /path:"a \\"q\\".js"/);
  assert.match(query, /line:3,side:LEFT/);
  assert.ok(query.includes(JSON.stringify('line1\nline2 "x" \\ 😀')));
  assert.match(query, /addPullRequestReview\(input:\{pullRequestId:\$pullRequestId,commitOID:\$commitOID,event:\$event,body:\$body,threads:\[/);
});
test("prFilesArgs and draftKey", () => {
  assert.deepEqual(prFilesArgs({ repo: "o/r", number: 3 }), ["api", "--paginate", "--slurp", "repos/o/r/pulls/3/files?per_page=100"]);
  assert.equal(draftKey("o/r", 3), "gh-prs.review.o/r#3");
});
```

- [ ] **Step 2: 落ちることを確かめる**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: `npm test` が通ることを確かめる。** 読み取りだけの確認として、`gh api --paginate --slurp repos/kukv/herdr-theme/pulls/3/files?per_page=100` の出力を `parsePrFiles` に通して件数が `changedFiles` と一致することを見る
- [ ] **Step 5: コミット** `feat(gh-prs): レビューの純粋関数を追加`

### Task 7: レビューのタブ（review.js）

**Files:**
- Create: `mods/gh-prs/review.js`
- Modify: `mods/gh-prs/main.js`（`props().view === "review"` で `initReviewTab` / `renderReviewTab`）
- Modify: `mods/gh-prs/README.md`（レビューの説明、自分の PR では Comment だけ、書き溜めの保存先）

**Interfaces:**
- Consumes: Task 4 `renderPatch`、`numberedPatchLines`、Task 5 `renderTree` / `treeToggle`、Task 6 のすべて、Task 3 `reviewTabProps`
- Produces: `initReviewTab(view, props, cx)`、`renderReviewTab(view, cx)`

- [ ] **Step 1: 読み込み。** `REVIEW_HEAD_QUERY` → `prFilesArgs` → もう一度 `REVIEW_HEAD_QUERY`。2 回の `headRefOid` が違えば 1 回だけ全体をやり直す。読み込み中・失敗の表示はコミットのタブと同じ形（Retry ボタン付き）。書き溜めは `shared(draftKey(...))` から読み、保存時の `headRefOid` と今のものが違えば「New commits were pushed. Pending comments may point to changed lines.」を上部に出す
- [ ] **Step 2: 画面。** 上部：`#N title`、repo、`N files +A −D`、↗（ブラウザ）、`treeToggle`。中央：Task 5 と同じツリー＋カード。カードの diff は `renderPatch` で、`reviewPosition` が null でない行をクリックすると、その行の下に `TextareaState`（rows 3）と Cancel / Add comment を出す（同時に開くのは 1 つ）。書き溜めはその行の下に本文と Edit / Delete で出す。outdated の書き溜めはカードの先頭にまとめ、`outdated` の印を付ける。patch のないファイルは「Can't comment on this file here.」、上限で切れたファイルは既存の「N more lines — view on GitHub ↗」
- [ ] **Step 3: 保存。** Add / Edit / Delete のたびに、`shared(draftKey)` を読み直し、同じ id を置き換えたうえで `setShared(draftKey, { headRefOid, comments })`。id は `Date.now()` と乱数から作る
- [ ] **Step 4: 送信バー。** 書き溜めの件数（outdated を除く）、判定は `reviewEvents(viewerDidAuthor)` のラジオ（ラベル Comment / Approve / Request changes）、本文の `TextareaState`（rows 3）、Submit review。押せるのは `canSubmitReview` が true のときだけ。1 回目で「Confirm submit」になり 5 秒で戻る（Merge と同じ）。送信は `view.gh.graphql(query, vars)` で `submitReviewMutation({ ..., drafts: outdated を除いたもの })`。成功したら `setShared(draftKey, null)`、本文を空にし、「Review submitted」を出す。失敗したら書き溜めはそのままにしてエラー文を出す。状態が OPEN でない PR では送信バーの代わりに「This pull request is <state>.」
- [ ] **Step 5: `npm test` と `herdr-app check mods/gh-prs` が通ることを確かめる**
- [ ] **Step 6: 実機。** `app.restart` 後、my-main の右パネルで PR を開き Review を押す。shot でツリー、行番号付きの diff、行の入力欄（行をクリック）、書き溜め、送信バーを見る。Add comment で書き溜めたあと `herdr-app do app.restart` して残っていることを見る。最後に書き溜めを Delete して shared を空に戻す。**Submit は押さない**
- [ ] **Step 7: コミット** `feat(gh-prs): PR の diff を見ながらレビューするタブを追加`

### Task 8: 仕上げの確認

**Files:**
- Modify: `mods/gh-prs/README.md`、`mods/gh-issues/README.md`（まだ反映していないものがあれば）

- [ ] **Step 1:** `npm test`、`herdr-app check mods/gh-prs`、`herdr-app check mods/gh-issues` がすべて通る
- [ ] **Step 2:** `app.restart` 後、my-main で shot を撮り spec の完了条件を 1 項目ずつ見る：PR / Issue の一覧に bright-room-sandbox が出ない、タブが Created、PR 詳細のタイトル下に Open in worktree と Review、下部に全幅ボタンがない、コミットのタブのツリーと色、レビューのタブ
- [ ] **Step 3:** spec と実装を項目ごとに突き合わせ、違いがあれば直す
- [ ] **Step 4:** ユーザーに実機で確かめてもらうことを列挙して渡す：パネルでマージしたあと Merged 表示になる、レビューの送信
- [ ] **Step 5: コミット**（変更があれば） `docs: README を 3 回目の対応に合わせる`

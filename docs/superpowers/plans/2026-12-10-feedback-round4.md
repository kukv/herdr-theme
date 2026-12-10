# gh-prs 4 回目の対応 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** レビュー・コミットのタブに、Resolved の非表示、見出しの固定、スレッドへの返信、ツリーのコメント数、diff の列に収めた入力欄、Discard review を足す。

**Architecture:** 純粋な計算は `mods/gh-prs/model.js` に足して `node --test` で確かめる。描画は `diff.js`（共通の仮想リストと固定の見出し）、`tree.js`（数の表示）、`review.js`（返信・Discard・入力欄の位置）、`commit.js`（ツリーの数をなくす）。

**Tech Stack:** herdr mod（gpui-kit / gpui-base / herdr）、node:test。

**Spec:** `docs/superpowers/specs/2026-12-10-feedback-round4-design.md`

## Global Constraints

- 返信は押した時点で GitHub に送る（`replyThreadMutation`）。Pending に溜めない。
- コメント数 = 未解決スレッドのコメント数 + 書き溜めの数（outdated も含む）。0 は出さない。コミットのタブのツリーは数を出さない。
- 入力欄（返信も）は diff の列の中。送信バーは全幅。
- Discard review は書き溜めが 1 件以上のときだけ、Submit review の左、2 回目で確定（5 秒で戻る）。
- 実機の確認で返信・Discard・Submit を確定しない（実データに書き込むため）。

## Review Focus

- ファイルが閉じているときの固定の見出し: 上端が閉じたファイルの見出しの行にあれば、そのファイルの見出し（chevron-right）を出す → `topFileIndex` のテストで閉じたファイルを含める。
- 上端が gap の行（ファイルの間 10px）にあるとき: 直前のファイルの見出しを出す（次のファイルに切り替えるのは次の見出しの行に入ってから）→ テストで押さえる。
- 行の上端ちょうど（offset が見出しの行の始まり）: そのファイル → テスト。
- スレッドの path が PR の files にない（ファイルごと消えた）: コメント数に数えない → `commentCounts` のテスト。
- 返信の欄を開いている間にスレッドが resolved になって取り直された: 欄はそのまま、送信は GitHub に任せる（エラーなら赤字）。コードで特別扱いしない。

---

### Task 1: model.js の純粋関数（Resolved の除外、コメント数、上端のファイル）

**Files:**
- Modify: `mods/gh-prs/model.js`（`diffRows` の近く）
- Test: `mods/gh-prs/test/model.test.js`

**Interfaces:**
- Produces:
  - `diffRows(...)` は `threads` のうち `resolved` のものを並べない（引数は変えない）。
  - `commentCounts(files, threads, drafts) => number[]` — files と同じ長さ。i 番目は path が一致する未解決スレッドの `comments.length` の和 + path が一致する drafts の数。
  - `topFileIndex(rows, offset) => number | null` — rows の高さを上から足し、`offset` を含む行（行の始まり ≤ offset < 終わり）より前にある最後の `kind: "file"` の行の `file`。gap の行なら直前のファイル。rows が空、またはそれより前に見出しがなければ null。

- [ ] **Step 1: 失敗するテストを書く**

```js
test("diffRows: resolved threads are not shown", () => {
  // 既存の diffRows のテストの組み立て（1329 行あたりのヘルパー）を使い、同じ行に resolved: true と false のスレッドを置く
  // → kind "thread" の行は未解決の 1 つだけ
});
test("commentCounts: unresolved thread comments plus drafts, per file", () => {
  const files = [{ path: "a.js" }, { path: "b.js" }];
  const threads = [
    { path: "a.js", resolved: false, comments: [{}, {}] },
    { path: "a.js", resolved: true, comments: [{}] },
    { path: "gone.js", resolved: false, comments: [{}] },
  ];
  const drafts = [{ path: "b.js" }, { path: "a.js" }];
  assert.deepEqual(commentCounts(files, threads, drafts), [3, 1]);
});
test("topFileIndex: the file whose section holds the offset", () => {
  const rows = [
    { kind: "file", file: 0, height: 40 }, { kind: "line", height: 18 },
    { kind: "gap", height: 10 }, { kind: "file", file: 1, height: 40 },
  ];
  assert.equal(topFileIndex([], 0), null);
  assert.equal(topFileIndex(rows, 0), 0);
  assert.equal(topFileIndex(rows, 57), 0);   // line
  assert.equal(topFileIndex(rows, 60), 0);   // gap は直前のファイル
  assert.equal(topFileIndex(rows, 68), 1);   // 見出しの行の始まり
  assert.equal(topFileIndex(rows, 500), 1);  // 末尾より先は最後のファイル
});
```

- [ ] **Step 2: `npm test` で 3 つが落ちることを確かめる**
- [ ] **Step 3: 実装する**（diffRows の `fileThreads` を `!th.resolved` で絞る、2 関数を export）
- [ ] **Step 4: `npm test` が全部通る**
- [ ] **Step 5: Commit** `feat(gh-prs): Resolved のスレッドを diff から外し、コメント数と上端のファイルを求める関数を足す`

### Task 2: diff.js に固定の見出し

**Files:**
- Modify: `mods/gh-prs/diff.js`（`fileRow`、`renderDiffList`）

**Interfaces:**
- Consumes: `topFileIndex(rows, offset)`
- Produces: `renderDiffList` に引数 `onHeader(fileIndex, cx)` を足す（固定の見出しのクリック）。コミット・レビューとも、行の `kind: "file"` のクリックと同じ開閉をこれに渡す。

- [ ] **Step 1:** `renderDiffList` の外側の `div` に `.on_scroll_wheel((_e, cx) => cx.notify())` と、左ボタンを押している間の `.on_mouse_move((e, cx) => { if (e.pressed_button === "left") cx.notify(); })`（イベントの形は gpui-kit.d.ts で確かめる。押下中が分からなければ `on_mouse_down` で `list.dragging = true`、`on_window_mouse_up` で false にして、その間だけ notify）。
- [ ] **Step 2:** 描画のたびに `topFileIndex(rows, list.handle.offset().y)` を求め、null でなければ `fileRow` と同じ見た目の行を `absolute().top(0).left(0)`、幅は表示幅で重ねる（横スクロールの外、縦のスクロールバーより下の層）。`id(`${id}-sticky`)` と `on_click` で `onHeader(file, cx)`。`fileRow` に `open` を渡せるようにして共用する。
- [ ] **Step 3:** commit.js と review.js で `onHeader` を渡す（既存の file の行のクリックの処理を関数に出して両方から呼ぶ）。
- [ ] **Step 4:** `npm test` が通る。`herdr-app do app.restart` のあと、コミットのタブでスクロールして見出しが上に残り、次のファイルで切り替わる shot を撮る。
- [ ] **Step 5: Commit** `feat(gh-prs): diff のファイルの見出しを上端に固定する`

### Task 3: ツリーのコメント数

**Files:**
- Modify: `mods/gh-prs/tree.js`、`mods/gh-prs/review.js`、`mods/gh-prs/model.js`（`fileTree` のファイルの節から additions / deletions を外す）

**Interfaces:**
- Consumes: `commentCounts`
- Produces: `renderTree(state, files, { idPrefix, onFile, counts })` — `counts` は省略可の `number[]`。`counts?.[node.index] > 0` のとき、`comment.svg`（12px、muted）と数字を右に出す。+/− は出さない。

- [ ] **Step 1:** `fileTree` のテストで additions / deletions を期待しているなら、その期待を外す（節に残っていても害はないので、テストが通るならそのまま）。
- [ ] **Step 2:** tree.js を直し、review.js で `counts: commentCounts(r.files, r.head.threads, r.drafts)` を渡す。commit.js は渡さない。
- [ ] **Step 3:** `npm test`、restart、レビューのタブのツリーの shot。
- [ ] **Step 4: Commit** `feat(gh-prs): ファイルのツリーに変更行数ではなくコメント数を出す`

### Task 4: review.js — 入力欄を diff の列へ、返信、Discard review

**Files:**
- Modify: `mods/gh-prs/review.js`、`mods/gh-prs/README.md`

**Interfaces:**
- Consumes: `replyThreadMutation(threadId, body)`（既存）、`refreshThreads`（既存）
- Produces: `r.compose` に返信のモード `{ reply: threadId, path, line, startLine }`（id / file / from / to は null）。`r.replying`（bool）、`r.replyError`（string）、`r.discard`（確認中か）、`r.discardGen`。

- [ ] **Step 1: 入力欄の位置。** `renderReviewTab` で `h_flex` の右側を `v_flex().flex_1().min_w(0).h_full()` にし、その中に `renderDiffList`（flex_1）と `composePanel` を縦に置く。root 直下の `composePanel` は消す。diff は `flex_1` で残りの高さを取る（仮想リストに高さが要る点に注意）。
- [ ] **Step 2: 返信。** `clickRow` で `row.kind === "thread"` かつ `r.head.state === "OPEN"` なら `openCompose` で返信のモードを開く。`composePanel` は返信のモードで見出し `Reply to ${threadWhere(th)}`、Textarea（lineBox）、Cancel と Reply（送信中は `Replying…`、disabled）。Reply は `view.gh.graphql` に `replyThreadMutation`、成功で欄を閉じて `refreshThreads`、失敗は `r.replyError` を欄に `t.ansi1` で出す。空の本文では送らない。スレッドの行に `pointer` を付ける必要はない（diff の行だけが pointer の対象）。
- [ ] **Step 3: Discard review。** `submitBar` で、active か outdated を含む書き溜めが 1 件以上のときだけ、Submit の左に `button("gh-prs-review-discard", r.discard ? "Confirm discard" : "Discard review", { kind: "ghost", h: 32, disabled: r.busy })`。1 回目は確認（`askConfirm` と同じく 5 秒で戻す。共通にするなら `askConfirm` に状態名を渡す）、2 回目で `saveDrafts(view, () => [])`（`nextSavedDrafts` が null にする）、書き溜めの編集中なら欄を閉じる。
- [ ] **Step 4:** README の「こちらで決めたこと（レビュー）」に 6 点を足し、古くなった記述（ツリーの +/−、下部の欄、Resolved を出す）を直す。
- [ ] **Step 5:** `npm test`、restart、my-main でレビューのタブを開き、(a) 行を選んで欄がツリーの右だけにある、(b) スレッドをクリックして返信の欄、(c) 書き溜めがあるとき Discard review が出る、の shot（確定は押さない）。Resolved のスレッドが出ないことも同じ PR で見る。
- [ ] **Step 6: Commit** `feat(gh-prs): 入力欄を diff の列に収め、スレッドへの返信と Discard review を足す`

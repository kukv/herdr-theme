# フィードバック 3 回目の設計（gh-prs / gh-issues）

作成日：2026-12-09。ユーザーの指摘 7 件と、そのあとの回答（レビューは B、作る場所は案 1）をもとにする。

## 目的

gh-prs / gh-issues を、ユーザーが日常の PR 確認とレビューに使える状態にする。マージ後の表示の不整合を直し、テスト用の org のノイズを消し、PR のレビューを herdr の中で完結できるようにする。

## ユーザーの指摘と決めたこと

| # | 指摘 | 決めたこと |
|---|------|-----------|
| 1 | #3 をパネルでマージしたのに Open 表示と Merge ブロックが残る | 原因を確かめて直す（下記） |
| 2 | diff にファイルツリーを付け、ツリーは折りたためるように | コミットのタブとレビューのタブの両方に付ける |
| 3 | Open in worktree を `main from xxx` の下へ。全幅にしない | タイトルブロックの「… into main from xxx」の行の下に、内容幅のボタンを置く。下部の全幅ボタンは消す |
| 4 | `bright-room-sandbox` を Issue と PR から除外。将来の設定画面から変えられるように | 下記「除外設定」 |
| 5 | `Mine` → `Created` | PR のタブだけ（Issue はすでに Created）。キーも `created` にする |
| 6 | diff の色をもっと発色よく | 追加行と削除行の背景を濃くし、+/− の行頭記号に色を付ける |
| 7 | レビューできる仕組み | B 案：PR 全体の diff を見ながら行コメントを書き溜め、判定と一緒に送る。作る場所は案 1（メインのタブ） |

## 1. マージ後も Open のまま残る件

### 分かっていること

- #3 は GitHub 上で 2026-12-09T12:07:23Z に kukv がマージ済み。パネルの一覧（`is:open`）からは消えている
- マージ成功後の流れ：`runOp` → `onOk`（一覧の取り直し）→ `loadDetail` を 1 回だけ呼ぶ。その後、詳細は自動では取り直さない
- 推定原因：マージ直後の GraphQL は `state: OPEN` を返すことがある（反映の遅れ）。1 回しか取り直さないので、古い状態のまま固まる

### 直し方

- Merge / Close が成功したら、詳細の `state` が期待した値（MERGED / CLOSED）になるまで取り直す。間隔 2 秒、最大 5 回
- 取り直しが終わるまでも、ボタンは押せない状態のままにする（二重マージを防ぐ）
- 5 回たっても変わらなければ、取り直しをやめて opError に「GitHub has not updated yet. Reload to check.」を出し、一覧ももう一度取り直す
- 純粋関数 `opSettled(op, state)`（merge なら MERGED、close なら CLOSED で true）にテストを付ける

## 2. ファイルツリー（コミットのタブとレビューのタブで共有）

- 左にツリー、右に diff。ツリーの幅は 260px 固定
- ディレクトリはクリックで開閉する。最初はすべて開いている。1 つしか子がないディレクトリは `a/b/c/` のようにまとめる
- ファイルの行：ファイル名、+N（緑）、−N（赤）。クリックすると右の diff をそのファイルのカードまでスクロールする（`ScrollHandle.scroll_to_item`）。閉じているカードは開く
- ツリー全体も折りたためる：ツリー上部のアイコンで隠し、diff を全幅にする
- 純粋関数：`fileTree(paths)`（ネスト＋単独の子のまとめ）、`visibleTreeRows(tree, collapsedDirs)`（描画する行の平らな列）。テストを付ける
- 置き場所：gh-prs の `tree.js`（描画）と `model.js`（純粋関数）。gh-issues には diff がないので入れない

## 3. Open in worktree の位置

- タイトルブロックの 3 行目（「X wants to merge N commits into main from xxx」）の下に、高さ 28px・内容幅の `primary` ボタンとして置く
- 下部（footer）の Open in worktree の行は消す。footer には Overview のときのコメント欄だけが残る
- 詳細の状態が MERGED / CLOSED でも出す（ブランチが残っていれば開ける）

## 4. 除外設定

- 保存先：`shared("gh.exclude")`。全 mod から読める永続領域。形は `{ owners: string[] }`
- 未設定（undefined）のときの既定値：`{ owners: ["bright-room-sandbox"] }`。これを model.js の shared 部に定数で置く（両 mod で同じ値）
- 検索条件に `-user:<owner>` を足す（org にも個人アカウントにも効く）。一覧、件数、ボタンのバッジがすべて除外後の値になる
- 将来の設定画面は `setShared("gh.exclude", {...})` を書くだけで反映される。今回は設定画面は作らない。mod は一覧を取るたびに `shared("gh.exclude")` を読み直す
- 純粋関数 `excludeQualifiers(exclude)` と、それを使う `searchQuery` にテストを付ける
- 確認済み（2026-12-09）：`author:@me` の open PR は 5 件、`-org:` でも `-user:` でも bright-room-sandbox（Organization）を足すと 2 件

## 5. Mine → Created

- `PR_TABS` の 1 つ目を `{ key: "created", label: "Created", qualifier: "author:@me" }` にする
- `rowBadge` の `tab !== "mine"` を `"created"` に、`parseCommand` / README のコマンド例も合わせる

## 6. diff の色

- 追加行：背景 `tintBg(t.ansi2, 0.35)`、削除行：`tintBg(t.ansi1, 0.35)`（今は 0.22）
- 行頭の `+` / `−` 記号と、hunk 見出しの `@@ … @@` 部分を、それぞれ ansi2 / ansi1 / accent の文字色にする
- 実機の shot で読みやすさを確かめ、0.30〜0.40 の範囲で調整する。コミットのタブとレビューのタブで同じ部品を使う

## 7. レビュー（B 案・メインのタブ）

### 入口

- PR 詳細のタイトルブロック（Open in worktree の横）に「Review」ボタンを置く。状態が OPEN のときだけ出す
- 押すと `run("tab.new", { name: "#<N> review", mod: "gh-prs", props: { view: "review", repo, number } })`

### 画面

```
┌ #3 fix: …                       repo · 12 files +120 −40   [↗] ┐
├──────────────────────┬─────────────────────────────────────────┤
│ ▾ mods/gh-prs/       │ ▾ mods/gh-prs/detail.js  modified +12 −4 │
│     detail.js +12 −4 │   @@ -240,7 +240,9 @@                    │
│     model.js  +30    │ 240 240   const d = …                    │
│ ▸ docs/              │     241 + …           [💬 1]             │
│                      │   ┌ comment box ─────────────┐           │
│                      │   └ [Cancel] [Add comment] ──┘           │
├──────────────────────┴─────────────────────────────────────────┤
│ 3 pending comments   ( ) Comment ( ) Approve ( ) Request changes│
│ [summary textarea ……………………………………]          [Submit review]   │
└────────────────────────────────────────────────────────────────┘
```

- diff の各行に旧・新の行番号を出す
- 行をクリックするとその下に入力欄が開き、「Add comment」で書き溜める。書き溜めたコメントはその行の下に表示し、Edit / Delete できる
- 下部の送信バー：書き溜めた件数、判定（Comment / Approve / Request changes）、本文、Submit review
  - 自分の PR では Comment だけ（GitHub が自分の PR の Approve / Request changes を拒否するため）
  - Request changes と Comment は、本文も行コメントも空なら送れない。Approve は空でも送れる
  - Submit は Merge と同じく 2 回目のクリックで確定する
- 送信が成功したら、書き溜めを消し、タブ内に「Review submitted」と出す

### データ

- 見出し：GraphQL で `id title url headRefOid viewerDidAuthor state additions deletions`
- 変更ファイル：`gh api --paginate --slurp repos/<repo>/pulls/<N>/files`。ページの配列を平らにし、既存の `parseCommitFiles` のファイル部分と同じ形（path, previous, status, additions, deletions, patch）にする
- 行番号：`patchLines` を拡張し、各行に `oldLine` / `newLine` を付ける（hunk 見出しから計算）。テストを付ける
- 行コメントの位置：追加行と文脈行は `{ line: newLine, side: "RIGHT" }`、削除行は `{ line: oldLine, side: "LEFT" }`。hunk 見出しの行にはコメントできない
- 送信：GraphQL `addPullRequestReview(input: { pullRequestId, commitOID: headRefOid, event, body, threads: [{ path, line, side, body }] })` を 1 回。引数を作る純粋関数 `submitReviewArgs(...)` にテストを付ける。配列の変数を `gh api graphql` に渡す方法（`-F 'threads[][path]=…'` か一時ファイルと `--input`）は実装時に確かめる
- 取得の順序：files を取ったあとに GraphQL で `headRefOid` を取り、files の前にも取っておいた値と違えば 1 回だけ全体を取り直す（取得中の push で、コメントの行と commitOID がずれないように）
- 名前の変わったファイルは新しい path でコメントする。patch のないファイル（バイナリ、大きすぎる）は「Can't comment on this file here.」を出し、行コメントはできない
- 送信に失敗したら書き溜めは消さず、GitHub のエラー文を出す。送信前に、書き溜めのうち今の patch に行が見つからないものは「outdated」と印を付け、送信に含めない
- 大きな PR：コミットのタブと同じ上限（1 ファイル 300 行、最初から開くのは合計 1500 行まで）。上限より後の行にはコメントできない（GitHub で開くリンクを出す）

### 書き溜めの保存

- `setShared("gh-prs.review.<repo>#<N>", { headRefOid, comments })` に保存し、タブを閉じても herdr を再起動しても残す
- 読み込んだ PR の `headRefOid` が保存時と違う（push された）ときは、書き溜めを残したまま「New commits were pushed. Pending comments may point to changed lines.」を出す
- 送信が成功したら消す
- 保存するのは「Add comment」したコメントだけ。入力中の文や本文は保存しない。同じ PR のタブを 2 つ開いたときは後から書いた方が勝つ（書く前に shared を読み直してから足す）

## 目標・非目標・やってはいけないこと

- 目標：上の 7 件がユーザーの my-main で見た目と動きどおりになる
- 非目標（今回は作らない）
  - 設定画面そのもの
  - レビュー画面に既存のレビュースレッドを重ねて出すこと（Overview で見られる）
  - suggestion、ファイルごとの viewed
  - （複数行の範囲コメントは、2026-12-09 のユーザーの依頼で追加した：行を選んだあと Shift を押しながら別の行をクリックすると、その間を範囲にする）
  - Issue 側の diff やツリー
- やってはいけないこと
  - 本物の PR に書き込み操作をする（Merge / Review 送信の確認は、ユーザーに実機で押してもらう）
  - デザインや決めたことからの無断の変更
  - 参照リポジトリのコードのコピー

## 完了条件

- `npm test` が通る。次にテストがある：`opSettled`、`excludeQualifiers`、`searchQuery`（除外付き）、`PR_TABS` の created、`rowBadge`、`fileTree`、`visibleTreeRows`、行番号付きの `patchLines`、`reviewPosition`（行 → line/side）、`parsePrFiles`、`submitReviewArgs`、`reviewEvents`（自分の PR では Comment だけ）、`canSubmitReview`
- `herdr-app check` が両方の mod で通る
- `herdr-app do app.restart` のあと、my-main で `herdr-app shot` を撮って目視で確かめる
  - PR 一覧と Issue 一覧に bright-room-sandbox が出ない。タブは Created / Assigned / Review requested
  - PR 詳細：`main from xxx` の下に Open in worktree と Review。下部に全幅ボタンがない
  - コミットのタブ：左にツリー、ディレクトリが開閉でき、ツリーを隠せる。diff の色が前より濃い
  - レビューのタブ：ツリー、行番号付きの diff、行コメントの入力欄、送信バー
- ユーザーに実機で確かめてもらうこと：パネルでのマージ後に Merged 表示になる、レビューの送信

## こちらで決めたこと（違っていれば直す）

- ツリーの幅 260px、単独の子ディレクトリをまとめる、最初はすべて開く
- 取り直しは 2 秒間隔で最大 5 回
- Review ボタンは PR 詳細だけ（コミットのタブには置かない）、OPEN のときだけ。Open in worktree は状態によらず出す
- diff の背景は 0.35 から始めて実機で調整
- 除外は `-user:` の検索条件で行う（クライアント側で消すのではなく、件数も合わせるため）
- 書き溜めは shared に永続化する

# フィードバック 2 回目の対応（gh-prs / gh-issues）

作成日：2026-12-09。ユーザーの指摘と、そのあと確認した回答をもとにする。

## ユーザーが決めたこと（デザインより優先する）

1. PR のコメントは、コードへのコメント（レビュースレッド）と通常のコメントを分けず、1 つの列に古い順で並べる。スレッドは最初のコメントの時刻で並べ、解決済みは今どおり 1 件ずつ折りたたむ
2. 失敗したチェックのログはデザインどおり最初から開いて見せる
3. Commits タブのコミットをクリックすると、herdr のメインのタブバー（ターミナルと同じ場所）に新しいタブを開き、gh-prs の画面でそのコミットの変更ファイル（+/−）と diff を出す
4. PR 一覧の行の右の列に、コメントの件数（吹き出しのアイコンと数）を出す。件数は `totalCommentsCount`（通常のコメントとコードへのコメントの合計。2026-12-09 に実データで確認）
5. コメントの入力欄は複数行にする（PR と Issue）
6. コメントへの返信は引用ではなく、入力欄に `@<login> ` を入れるだけにする（PR と Issue）
7. Open in browser は Issue の形（詳細の上部の ↗ アイコン）にそろえる。PR の下部の Open in browser ボタンは消す

## こちらで決めたこと（違っていれば直す）

- 返信ボタンの文言は「Reply」
- コメント欄の高さは 80px（4 行ぶん）
- 一覧の右の列では、コメント数をチェックの数値の左に置く
- コミットのタブの見た目（見出し、ファイルごとのカード、diff の色）。1 ファイル 300 行まで出し、残りは「N more lines — view on GitHub」。上から 1500 行を超えたファイルは閉じた状態で始める（5 万行のコミットで描画が止まったため）
- 410 のときの文言は「This log is no longer available on GitHub.」
- `herdr-app do gh-prs.tab:<name>` は、詳細を開いているときは詳細のタブを切り替える（実機確認用）

## 原因（ログが見えない件）

- 失敗した行が閉じた状態で出ていた（デザインでは開いている）
- 古いジョブ（90 日を過ぎたラン）のログは GitHub が消していて（`gh run view --log-failed` でも 410）、`gh: Server Error (HTTP 410)` がそのまま出ていた
- 別件：herdr は symlink 先のファイルの変更では mod を読み直さない。ウィンドウを再起動するまで古いコードが動く。前回の修正が見えなかったのはこのためと思われる

## 完了条件

- `npm test` が通る。次の純粋関数にテストがある：`prTimeline`、`mentionReply`、`autoExpandJobs`、`logErrorMessage`、`commitArgs`、`parseCommitFiles`、`patchLines`、`commitTabProps`、`limitPatch`、`collapsedFiles`、`parseSearchPage` の `commentCount`
- `herdr-app check` が両方の mod で通る
- my-main の右パネルで `herdr-app shot` を撮り、次を目視で確かめる
  - Checks：失敗した行が開いていてログの末尾が見える。410 のときは「期限切れ」の文と View full log のリンク
  - Overview：スレッドと会話のコメントが古い順に 1 列で並ぶ
  - Reply を押すと入力欄に `@login ` が入る（送信はしない。クリックはこちらでは操作できないため、ユーザーに確かめてもらう）
  - 入力欄が複数行の高さになっている（PR と Issue）
  - PR 詳細の上部に ↗ があり、下部は Open in worktree だけ
  - PR 一覧の右の列にコメント数
  - コミットのタブが開き、変更ファイルと diff が出る
- 本物の PR や Issue に書き込み操作をしない

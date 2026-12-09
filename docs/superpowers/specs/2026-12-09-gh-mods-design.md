# gh-prs / gh-issues mod 設計

日付: 2026-12-09

## 目的と背景

herdr-app の右パネルで、自分に関係する GitHub の PR と Issue を見て、その場で操作できるようにする。エージェントの作業と PR のレビューやマージを同じ画面で行い、ブラウザとの行き来を減らすのが目的。

このリポジトリでは今後も複数の mod を扱うため、`mods/<name>/` に 1 mod 1 フォルダで置く。PR 用と Issue 用は別々の mod（`gh-prs`、`gh-issues`）にし、片方だけ入れても動くようにする。

## ゴール

- `gh-prs`：自分の PR（Mine / Assigned / Review requested）の一覧、詳細（Overview / Commits / Checks）、マージなどの操作
- `gh-issues`：自分の Issue（Created / Assigned）の一覧、詳細、コメントと Close
- 各 mod はタブバーの右端に置くボタン（`props.view = "button"`）と、右パネルに置く本体（`props.bare = true`）を持つ
- スペースを切り替えたときに、開いていたパネルが記憶されて戻る

## 非ゴール

- Owner / State フィルター（Repository フィルターだけにする）
- Closed / Merged の PR、アーカイブされたリポジトリの表示
- 独立した Comments タブ（中身は Overview に統合する）
- sheet-tabs やほかの同梱 mod、同梱レイアウトの改造
- 通知、自動マージ、PR や Issue の新規作成
- 書き込み操作の実機確認（完成後にユーザーがサンドボックスで行う）

## やってはいけないこと（技術的に動いても失敗とみなす）

- 参考リポジトリ（munza/herdr-mods、VladTemp27/herdr-orca、herdrdev/herdr-layout-examples）や Herdr 同梱 mod のコード・文章をコピーする、または少し変えて使う。API の使い方は `~/.config/herdr-app/AGENTS.md`、`herdr.d.ts`、`gpui-kit.d.ts` だけを根拠にする
  - 申告：設計の下調べで、Herdr 同梱の `mods/sheet-tabs/main.js` の一部（スペースごとのパネル記憶とパネル開閉）を読み、`worktree` / `new-menu` / `menu` を grep した。設計に使ったのは、公開されているコマンドの名前と引数（`herdr-app commands` で確認できるもの）という事実だけで、コードや文章は写していない。実装中は同梱 mod のコードを開かない
- 非公開リポジトリ名、PR や Issue のタイトル、ログイン名、トークンをファイルに書く。テストデータは `example-org/…` などの架空のものにする
- 本物の画面のスクリーンショットをコミットする（撮影先はスクラッチパッド）
- 本物の PR や Issue に書き込み操作（merge、close、comment、reply、resolve、rerun）を実行する
- LICENSE ファイルを追加する（ライセンスはユーザーが決める）

## 制約

- 実行環境は gpui-kit の JavaScript。DOM、Node API、`setTimeout` は使えない。時間の処理は `cx.timer`、外部コマンドは `exec` で行う
- herdr-app を起動した環境の PATH に gh があるとは限らない。gh の絶対パスを探す必要がある
- `line_height` は `"16px"` のような文字列で渡す（数値は倍率として扱われる）
- 等幅にする箇所は `settings().font_family` を使う（`font_family("monospace")` は効かない）
- 最初の一覧取得には数秒かかる

## 検討した作り方

| 案 | 内容 | トレードオフ |
|---|---|---|
| **A（採用）** | mod ごとに完結させ、gh の検出などの共通コードは両方の mod に持たせる | 数十行が重複する。その代わり、フォルダを 1 つ symlink するだけで動き、ビルドの工程がない |
| B | 共通部分を `lib/` に置き、インストール時に各 mod へコピーする | 重複はなくなるが、インストール用スクリプトと 2 段階の作業が必要になる。コピーを忘れると check が古いコードを検査する |
| C | mod から `../../lib/` を import する | herdr が mod フォルダの外を読めるか不明（symlink を経由するとさらに不確か）。片方だけ入れる使い方とも合わない |

ユーザーが A を選んだ。

## 構成

```
package.json                 {"type":"module"} と test スクリプト（node --test）
mods/gh-prs/
  mod.json                   {"place":"none"}
  main.js                    View。props.view で button と panel を出し分ける
  model.js                   純粋関数（herdr / gpui-kit を import しない）
  gh.js                      gh の検出と実行（exec を使う薄い層）
  test/model.test.js         node --test
  README.md                  機能、必要なもの、インストール
  RECIPE.md                  レイアウトへの組み込み手順
mods/gh-issues/              （同じ構成）
docs/superpowers/specs/      この設計書
docs/superpowers/plans/      実装計画
```

インストール：`ln -s <repo>/mods/gh-prs ~/.config/herdr-app/mods/gh-prs`（gh-issues も同様）。herdr が symlink の mod を読み込めることは、計画の最初のステップで確かめる。読み込めなければ作業を止めて相談する。

## 決定済み事項（ユーザーが決めたもの）

### ボタンとパネル

- Files / Changes のボタンは sheet-tabs にハードコードされていて、外から追加できない。そのため、各 mod が `props.view = "button"` でタブバー用のボタンを自分で描く
- main を clone した自分用のレイアウトで、`tabs` block を row に組み替える。並びは `[sheet-tabs | gh-prs ボタン | gh-issues ボタン]` で、ボタンは右端に置く
- `panel-body` スタックの子として、mod の block を `id` = mod 名、`props: {"bare": true}` で追加する
- 自分の id を shared の `"workspace.panels"` に登録する。sheet-tabs は、スペースごとに `panel-body` の active な子を覚えるが、復元するのはこのリストに載っている id だけだから
- 組み込み手順は各 mod の RECIPE / README に書く

### PR 一覧（gh-prs）

- タブは Mine（`author:@me`）/ Assigned（`assignee:@me`）/ Review requested（`review-requested:@me`）。どれにも `is:pr is:open archived:false` を付ける
- フィルターは Repository だけ。タブの件数はフィルターをかけたあとの数
- ボタンのバッジは Review requested の件数
- 一覧の行の右の列にコメントの件数（`totalCommentsCount`）を出す（2026-12-09 にユーザーが決定）

### PR 詳細

- タブは Overview / Commits / Checks
- Overview の中身は上から次の順にする
  1. 状態ボックス（checks / review / conflicts）
  2. Description（Markdown）
  3. Reviewers、Labels
  4. Merge：リポジトリで許可されている方法だけを選べる。admin のときだけ強制マージ（`--admin`）を出す。Close はコメントを付けられる
  5. Conversation：レビュースレッドと通常のコメントを分けず、古い順に 1 列で並べる。スレッドは Reply と Resolve ができ、解決済みは折りたたむ。通常のコメントの返信は入力欄に `@<login> ` を入れる（2026-12-09 にユーザーが変更。ボタンの文言「Reply」はこちらで決めた）
  6. 下部：コメント欄（複数行）、Open in worktree。Open in browser は上部の ↗ アイコン（Issue と同じ形。2026-12-09 にユーザーが変更）
- Commits：コミットをクリックすると、herdr のメインのタブに gh-prs の画面（`props.view = "commit"`）を開き、変更ファイルと diff を出す（2026-12-09 にユーザーが決定）
- Checks：失敗したジョブはログの末尾を最初から開いて見せる（デザインどおり）。GitHub がログを消していた（HTTP 410）ときはその旨と View full log のリンクを出す。失敗したジョブの再実行（Re-run failed jobs）ボタンを付ける
- Open in worktree の流れ
  1. スペースのリモート URL から、PR のリポジトリのローカル clone を探す
  2. `pull/N/head` を fetch する
  3. herdr の worktree ダイアログを props `{space, folder, branch}` で開く
  4. そのブランチの worktree が既にあれば、対応するスペースへ移動する

### Issue（gh-issues）

- 一覧のタブは Created（`author:@me`）/ Assigned（`assignee:@me`）。どちらも `is:issue is:open archived:false`。フィルターは Repository だけ
- 詳細：メタ情報（Assignees、Labels、Milestone、Linked PR）、本文、コメント（Reply で入力欄に `@<login> ` を入れる）。下部にコメント欄（複数行）と Close issue

### データ

- gh CLI（`gh api graphql`）で取得する
- デザイン：ユーザーが共有したデザインキャンバス（URL はリポジトリに書かない）の Panel、IssuePanel、Main。デザインのメモに残っている Owner/State フィルターと Comments タブは、上の決定を優先する

## 設計の詳細（こちらで決めたこと。違っていれば直してほしい）

### model.js の純粋関数（テストを先に書く対象）

PR と Issue の両方で使うもの（両方の mod に同じものを持たせる）：

- `ghCandidates(home)`：gh を探すパスの一覧。`/opt/homebrew/bin/gh`、`/usr/local/bin/gh`、`~/.local/share/mise/shims/gh`、`~/.local/bin/gh`、`/usr/bin/gh` の順
- `classifyGhError(result)`：exec の結果を `not-found` / `not-logged-in` / `error` / `ok` に分類する
- `graphqlArgs(query, variables)`：`gh api graphql -f query=… -F name=value` の引数配列
- `searchQuery(kind, tab)`：検索文字列（例：`is:pr is:open archived:false review-requested:@me`）
- `parseSearch(json)`：一覧のレスポンスを、行の配列 `{repo, number, title, url, updatedAt, …}` と件数に変換する
- `repoOptions(lists)`、`filterByRepo(rows, repo)`：フィルターの候補と、フィルターの適用
- `parseRemote(url)`：https / ssh / `.git` 付きのリモート URL から `owner/name` を取り出す
- `mentionReply(current, login)`：Reply 用に、入力欄の文字の後ろに `@login ` を足す
- `tailLines(text, n)`：ログの末尾 n 行を返す
- `relativeTime(iso, now)`：「3h」のような相対時刻
- `togglePanelCommands(layoutTree, id)`：パネルを開閉するための `run` 呼び出しの列（開くときは `layout.select` と `layout.show`、閉じるときは `layout.hide`）
- `registerPanel(list, id)`：`workspace.panels` に id を足した新しいリスト（既にあればそのまま。null のときは `["files","changes"]` を土台にする）
- `parseCommand(str)`：`nextCommand()` の文字列（`refresh`、`open:owner/repo#N`、`tab:<name>`、`back`）を解釈する

gh-prs だけのもの：

- `parsePrDetail(json)`：状態ボックス、許可されたマージ方法、admin かどうか、レビュアー、ラベル、スレッド（解決済みかどうか）、コメント、コミット、チェックに変換する
- `mergeArgs({repo, number, method, admin})` → `["pr","merge",N,"-R",repo,"--squash"|"--merge"|"--rebase",("--admin")]`
- `closeArgs({repo, number, comment})`、`commentArgs({repo, number, body})`
- `replyThreadMutation(threadId, body)`、`resolveThreadMutation(threadId)`：GraphQL の mutation と変数
- `rerunFailedArgs({repo, runId})` → `["run","rerun",runId,"--failed","-R",repo]`
- `jobLogArgs({repo, jobId})` → `["api","repos/<repo>/actions/jobs/<id>/logs","--allow-escape-sequences"]`（ログに含まれる制御文字のため。表示前に `stripAnsi` で除去する）
- `worktreePlan({prRepo, number, branch, remotes, worktrees})`：既存の worktree があればそこへ移動、clone が見つかれば fetch してダイアログを開く、見つからなければメッセージを出す、のどれにするかを決める
- `fetchArgs(remote, number, branch)` → `["fetch", remote, "pull/N/head:<branch>"]`（強制はしない）

gh-issues だけのもの：

- `parseIssueDetail(json)`：Assignees、Labels、Milestone、Linked PR（`closedByPullRequestsReferences`）、本文、コメントに変換する
- `issueCloseArgs`、`issueCommentArgs`

### レイアウトとパネル開閉の仕組み（AGENTS.md と `herdr-app commands` で確認済み）

- レイアウトは `~/.config/herdr-app/layouts/<name>.json`。`herdr-app do layout.clone '{"name":"main","as":"<name>"}'` で clone すると、表示もその clone に切り替わる。元に戻すには `layout.switch {name:"main"}` を使う
- main の該当ノード
  - `tabs`：タブバーの block。中身は sheet-tabs。これを row に組み替え、sheet-tabs の block の右に各 mod のボタンの block を並べる
  - `panel`：column で、既定は hidden
  - `panel-body`：stack で、子は `files` と `changes`
- RECIPE には手順の文章と、各 mod が足す block（ボタンの block と、`panel-body` に足す子の block）の JSON だけを新しく書いて載せる。同梱の main.json のノードは写さない。レイアウトのファイルそのものはリポジトリに置かない
- パネルが開いているかの判定：`layout()` の木から `panel` が hidden でなく、かつ `panel-body.active === id`
- 開く：`run("layout.select",{stack:"panel-body",child:id})` と `run("layout.show",{id:"panel"})`。閉じる：`run("layout.hide",{id:"panel"})`。`togglePanelCommands` は `[[name,args],…]` を返し、木の形はテストで固定する
- `registerPanel`：`shared("workspace.panels")` を読み、id がなければ足して `setShared` する。`checking()` が true のときは何もしない
- 開発用 clone は `gh-dev` にする。作業前にユーザーへ一言伝え、終わったら main に戻す
- symlink が読み込まれなかった場合：作業を止めて相談する（勝手にコピーへ切り替えない）

### 一覧の取得と更新

- 1 回の GraphQL 呼び出しで、エイリアスを使って全タブ分を取得する（`search(type: ISSUE, first: 50)`）
- パネルを最初に表示したときに取得し、その後は 5 分ごとに取得する。ウィンドウが非表示（`window()?.visible` が false）のあいだは取得しない。更新ボタンと `refresh` コマンドでも取得する
- ボタンのコピーは、パネルとは別に Review requested の件数だけを取る軽いクエリを 5 分ごとに実行する。パネルが更新したときは `setShared("gh-prs.reviewCount", n)` で件数をボタンに伝える（パネルのコピーは、一度表示されるまで動き始めないため）
- 件数を定期的に取りに行くのはボタンのコピーだけにする。パネルのコピーは、自分が取得したときにだけ shared を書き換える。件数が届く前と取得エラーのときは、バッジを出さない
- 詳細は、行をクリックしたときに取得する。一覧に戻る「←」ボタンを付ける
- `nextCommand()` のコマンドは、`herdr-app do gh-prs.<command>` で送られてくる（実機確認用）。解釈できないコマンドは無視する

### 保存してよい情報（非公開情報の扱い）

- shared、localStorage、`console.log` に書いてよいのは、件数（`gh-prs.reviewCount`）、UI の状態（選んでいるタブ、フィルター）、`workspace.panels` への登録だけにする
- gh の出力、gh の絶対パス、ログイン名、`gh auth status` の内容、リポジトリ名、タイトルは、どこにも保存しない。ログにも出さない
- gh のパスはキャッシュしない。起動のたびに探す
- README と RECIPE のパスは `<repo>` や `~` で書き、絶対パスを書かない

### 状態の表示

読み込み中、gh が見つからない（パスの候補を示す）、未ログイン（`gh auth login` を案内する）、取得エラー（stderr の 1 行目と再試行ボタン）、0 件、のそれぞれを表示する。

### 書き込み操作の確認

Merge と Close は、1 回目のクリックで「Confirm …」に変わり、2 回目のクリックで実行する。コメント、Reply、Resolve、Re-run は確認なしで実行する。実行後は詳細を取り直す。

### 判定の細部（こちらで決めたこと）

- 強制マージを出すのは、`repository.viewerPermission` が ADMIN のときだけ（`viewerCanMergeAsAdmin` は rulesets のリポジトリでは常に false で使えないため。2026-12-09 に修正）
- 許可されているマージ方法は、`repository.{squashMergeAllowed, mergeCommitAllowed, rebaseMergeAllowed}` から決める
- Checks のうち、Actions の CheckRun はジョブ ID（`databaseId`）とラン ID（`checkSuite.workflowRun.databaseId`）を持つので、ログと Re-run を出す。外部の StatusContext は、名前、状態、詳細リンクだけを出す
- PR の Close は `gh pr close -c`。Merge と同じく、2 回クリックで確定する

### Open in worktree の細部

- 対象は、このマシンのスペースだけ（`machine` が null のもの）。見つからなければメッセージを出す
- fetch に失敗したときは、ダイアログを開かない

- ローカルマシンのスペースについて、`git -C <folder> remote -v` で clone を探し、PR のベースリポジトリに一致するリモートを使う
- `git worktree list --porcelain` で、そのブランチの worktree があるか確かめる。あれば、そのパスを folder か cwd に持つスペースを `space.select` する
- ブランチ名は `headRefName` を使う。ただし、フォークから来た PR（`isCrossRepository`）は `pr-<番号>` にする（ユーザーが決定）。Open in worktree は実機では確かめず、テストだけで確かめる（ユーザーが決定）。fetch が非 fast-forward で失敗したときは、強制せずにエラーを表示する

### 見た目

`theme()` の色を使い、ヘッダ 42px と角丸はデザイン（Changes パネルの寸法）に合わせる。Markdown は `TextView.markdown` で描く。

## 完成条件

1. 両方の mod で `npm test`（`node --test`）が通る。上に挙げた model.js の関数ごとに、正常系と境界のテストがある
2. 両方の mod で `herdr-app check ~/.config/herdr-app/mods/<name>` が通る
3. 開発用に clone したレイアウトで `herdr-app shot` を撮り、次の画面を目視で確認する。撮影は読み込みが終わってから行い、画像はスクラッチパッドに置く
   - PR ボタンのバッジ
   - PR 一覧の 3 タブと Repository フィルター
   - PR 詳細の Overview / Commits / Checks
   - Issue 一覧の 2 タブ
   - Issue 詳細
   - スペースを切り替えたときに、パネルが記憶されて戻ること
4. 本物のデータに対しては読み取り操作だけを行う
5. コミットするファイルに、実在の非公開リポジトリ名、ログイン名、トークン、本物のタイトル、ホームの絶対パス、claude.ai の URL が入っていないことを grep で確かめる。また、mod のコードで shared / localStorage / `console.log` に書いている箇所が、上の「保存してよい情報」に収まっていることを確かめる
6. 各 mod の README と RECIPE を、参考リポジトリを見ずに書く

## 決まったこと（2026-12-09 にユーザーが回答）

- `shared.json` に残っている前回のキー（`gh-prs.badge`、`.opened`、`.review`、`.tempprobe`、`.debug`、`gh-issues.opened`）は消す。`workspace.panels` は残す。herdr が `shared.json` を書き戻すので、ファイルを直接は編集しない。消すタイミングと方法は、実装計画で決める
- 開発用のレイアウト `gh-dev` は、検証が終わって main に戻したあとに消す

## 実装側に任せること

- GraphQL のフィールドの細かい選び方、行の見た目の細部、ログの末尾として出す行数（既定は 200 行）

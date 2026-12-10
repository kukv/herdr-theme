# gh-prs

GitHub の Pull Request を、herdr の左パネルで扱う mod です。データは `gh api graphql` で取得します。

## 機能

- 一覧: Created / Assigned / Review requested の 3 タブ。open で archived でないものだけを出します。絞り込みは Repository のみです。
- 除外: 既定で `bright-room-sandbox` の owner を一覧と件数から外します（検索に `-user:bright-room-sandbox` を足します）。変える場合は shared の `gh.exclude`（`{ "owners": ["owner1", "owner2"] }`）を設定します。空の `owners` なら除外しません。未設定や `null` のときは既定の除外を使います。
- バッジ: Review requested の件数を shared の `gh-prs.reviewCount` に書きます。左ツールバーのボタンが読んで表示します。パネルが閉じていても 5 分ごとに更新します。
- 詳細は Overview / Commits / Checks の 3 画面です。
  - Overview: メタ情報、本文、会話、レビュースレッド、コメント入力。
  - マージ: リポジトリが許可している方式から選べます。`--admin` は権限があるときだけ使えます。
  - Close: コメントを付けて閉じられます。
  - レビュースレッド: 返信と resolve。
  - 会話: 引用返信。
  - ブラウザで開く。
  - Open in worktree: タイトルの下（「… into main from xxx」の行の下）のボタンで、PR のブランチを worktree で開きます。状態によらず出します。fork の PR は `pr-<N>` として fetch します。
  - Commits: コミットを押すと、herdr のメインのタブにそのコミットの diff を開きます。左に変更ファイルのツリー（ディレクトリは開閉でき、ヘッダのアイコンでツリーごと隠せます）、右に行番号付きの diff です。ファイルの見出しは、横にスクロールしても動きません。
  - Checks: 失敗したジョブのログを末尾から表示し、失敗したジョブだけ再実行できます。
- レビュー: OPEN の PR の詳細で Review を押すと、herdr のメインのタブにレビューの画面を開きます。
  - 左に変更ファイルのツリー（ファイルごとのコメント数を出します）、右に行番号付きの diff。行をクリックすると diff の列の下（送信バーの上）に入力欄が開き、Add comment で書き溜めます。書き溜めは行の下に出て、クリックすると下部の欄で編集（Save）・削除（Delete）できます。
  - 下部の送信バーで、判定（Comment / Approve / Request changes）と本文を付けて Submit review で送ります。自分の PR では Comment だけです（GitHub が自分の PR の Approve / Request changes を受け付けないため）。書き溜めがあるときは Discard review で全部取り下げられます（2 回目のクリックで確定）。
  - 送信済みのスレッドをクリックすると、下部の欄から返信できます。返信は Reply を押した時点で GitHub に送ります。
  - 書き溜めは shared の `gh-prs.review.<owner>/<repo>#<N>` に `{ headRefOid, comments }` で保存し、タブを閉じても herdr を再起動しても残ります。送信が成功すると消えます。最後の 1 件を Delete したときもキーを null にします。
  - 書き溜めたあとに push されると「New commits were pushed. …」を出します。今の diff に行が見つからない書き溜めは `outdated` の印を付けてファイルの先頭に出し、送信には含めません（クリックして下部の欄から Delete だけできます）。ファイルごと PR から消えた書き溜めは画面の上部にまとめて出します。

## 注意

merge、close、コメント、返信、resolve、再実行、レビューの送信は、実際の GitHub のデータに書き込みます。Merge、Close、Submit review、Discard review は、2 回目のクリックで確定します。

## こちらで決めたこと（マージ後の取り直し・ツリー）

- Merge / Close の成功後、GitHub の状態が変わるのを待って取り直している間も、ボタンの文言は Merging… / Closing… のままにする。
- Close の入力欄は、取り直しが終わるまで閉じずに Closing… を見せる。
- マージ済み・クローズ済みの PR では、Overview の状態の箱（チェック・レビュー・コンフリクト）を出さない。開いている PR のための情報で、閉じたあとは「Review required」などが残って紛らわしいため。
- ツリーを隠すアイコンは、spec の「ツリー上部」ではなくタブのヘッダの右に置く。ツリーを隠したあとも押して戻せるようにするため。
- ツリーのファイルを押したら、そのファイルを開き、見出しが diff の上端に来るまでスクロールする。`VirtualListScrollHandle.scroll_to_item(i, "top")` は最小の移動で見せるだけで、下にある行は下端に揃うため、下にある見出しへは「下端に揃えると見出しが上端に来る」行を渡す。見出しがもう見えていて次の行が高く 1 回では揃わないときは、表示の外の行を見せて見出しを上へ追い越させ、次のフレームで見出しを見せる（`scrollStepsForTop`）。

## こちらで決めたこと（レビュー）

- GitHub にあるレビューのコメント（送信済み）は、その行の下に出す。解決済み（Resolved）のスレッドは diff に出さない。行がなくなったものは「outdated」の印を付けてファイルの先頭に出す。送信が成功したら取り直して、送ったコメントがすぐ見えるようにする。
- Overview の会話では、コードへのコメントの diff を行番号と色付きで出す（範囲のコメントは範囲の行がすべて入るように）。会話は Merge のブロックより上に置く（GitHub と同じ順）。

- 複数行のコメント：行をクリックしてから、Shift を押しながら同じファイルの別の行をクリックすると、その間を範囲にする（クリックの順によらず上の行が始まり）。選んだ行は色を付ける。hunk をまたぐ範囲は GitHub が受け付けないので、そのときはクリックした行だけを選び直す。書き溜めには「Lines N–M」と出す。編集で開いた書き溜めは範囲を保ち、Shift での広げ直しはしない。

- レビューのタブの見出しは 2 行にする（1 行目に #N とタイトル、2 行目にリポジトリとファイル数・+N −N）。
- 書き溜めは、spec の図の [💬 1] のバッジではなく、その行の下に「Pending」と本文をそのまま出す。
- ファイルごと PR から消えた書き溜めは、diff に場所がないので、ツリーと diff の上にまとめて出す（ここには Delete のボタンを置く）。
- 書き溜めの編集では、入力欄のボタンを Add comment ではなく Save にする。
- 保存時の `headRefOid` は、前の書き溜めが残っている間は保ったままにする（新しいコメントを足しても push の知らせを消さないため）。
- OPEN でない PR の送信バーの文言は状態を小文字にする（例: This pull request is merged.）。

## こちらで決めたこと（diff の仮想リスト）

- レビューのタブとコミットのタブの diff は、全ファイルを 1 つの仮想リスト（`v_virtual_list`）で描き、見えている行だけを描画する。最初から全ファイルを開く。1 ファイルの行数の上限や、遠いファイルを閉じる処理、「view on GitHub」への逃げ道はない。
- 長い行は、diff 全体を 1 つの横スクロールにして読む。中身の幅は一番長い行（全角 2・半角 1・タブ 4 の文字数 × 0.64 × 11.5px）の 5% 増しに番号と記号の欄を足して見積もり、足りないより余るほうに寄せる。タブは Text が幅なしで描くので、空白 4 つにして描く。縦のスクロールバーは横スクロールの外に置く。
- 仮想リストの行にはボタンを置けない（クリックはリスト全体で 1 つ）ため、行ごとの Edit / Delete をやめ、入力欄を画面下部に移した（4 回目から diff の列の下）。行を選ぶと「Comment on <path>:<行>」と入力欄、Cancel と Add comment が出る。書き溜めの行をクリックすると、その書き溜めを下部の欄で編集する（Cancel / Delete / Save）。outdated の書き溜めと OPEN でない PR の書き溜めは本文を出して Cancel / Delete だけにする。
- 範囲コメントの Shift は、リストの外側の要素の押下（`on_mouse_down`）で覚え、直後の行のクリックで使う（行のクリックには修飾キーが来ないため）。
- 送信済みのスレッドと書き溜めの行の高さは、本文の文字数（全角 13px・半角 8px）と表示幅から折り返しの行数を見積もり、折り返す段落には 1 行を足して決める。切れるより余白が出るほうに寄せる。これらの行とファイルの見出しは表示幅で描く。コメントの行は横にスクロールすると diff の行と一緒に流れ、ファイルの見出しは流れない（4 回目）。

## こちらで決めたこと（4 回目）

- ツリーのコメント数は、そのファイルの未解決スレッドのコメント数と書き溜めの数（outdated も含む）の和。0 なら出さない。コミットのタブのツリーは数を出さない（変更行数も出さない）。
- ファイルの見出しは、横スクロールの量（`ScrollHandle.offset().x`）だけ右にずらして描き、横に流れないようにする。横スクロールの量を知らせるイベントがないため、横のホイールとスクロールバーのドラッグで描き直す。
- 返信の欄は「Reply to <path>:<行>」と入力欄、Cancel / Reply。送れたら欄を閉じてスレッドを取り直す。失敗は欄に赤字で出す。OPEN でない PR では開かない。返信中のスレッドは枠を強調する。
- 入力欄（返信も）は diff の列の中に置き、ツリーは下まで伸ばす。送信バーは全幅のまま。
- Discard review は OPEN の PR で書き溜めが 1 件以上のときだけ Submit review の左に出す。確定で shared のキーを null にする。

## 必要なもの

- `gh` CLI。`gh auth login` でログイン済みであること。
- macOS。ブラウザで開く操作は macOS の `open` コマンドを使います。

mod は次の場所から `gh` を探し、見つからなければログインシェル経由でも探します。

- `/opt/homebrew/bin/gh`
- `/usr/local/bin/gh`
- `~/.local/share/mise/shims/gh`
- `~/.local/bin/gh`
- `/usr/bin/gh`

見つからないときは "gh was not found."、未ログインのときは "gh is not logged in." と表示します。前者は `gh` を上のいずれかに置くかインストールし、後者は `gh auth login` を実行してください。

## インストール

```sh
ln -s <repo>/mods/gh-prs ~/.config/herdr-app/mods/gh-prs
```

リポジトリ側のファイルを更新したら、パネルを開き直してください（レイアウトを切り替えるか開き直す）。symlink 経由ではライブリロードが効かないことがあります。レイアウトへの組み込みは [RECIPE.md](RECIPE.md) を見てください。

## コマンド

```sh
herdr-app do gh-prs.refresh
herdr-app do gh-prs.tab:created       # created | assigned | review
herdr-app do gh-prs.open:<owner>/<repo>#<number>
herdr-app do gh-prs.back
```

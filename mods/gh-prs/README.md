# gh-prs

GitHub の Pull Request を、herdr のタブバーのボタンと右パネルで扱う mod です。データは `gh api graphql` で取得します。

## 機能

- 一覧: Created / Assigned / Review requested の 3 タブ。open で archived でないものだけを出します。絞り込みは Repository のみです。
- 除外: 既定で `bright-room-sandbox` の owner を一覧と件数から外します（検索に `-user:bright-room-sandbox` を足します）。変える場合は shared の `gh.exclude`（`{ "owners": ["owner1", "owner2"] }`）を設定します。空の `owners` なら除外しません。未設定や `null` のときは既定の除外を使います。
- ボタンのバッジ: Review requested の件数を表示します。
- 詳細は Overview / Commits / Checks の 3 画面です。
  - Overview: メタ情報、本文、会話、レビュースレッド、コメント入力。
  - マージ: リポジトリが許可している方式から選べます。`--admin` は権限があるときだけ使えます。
  - Close: コメントを付けて閉じられます。
  - レビュースレッド: 返信と resolve。
  - 会話: 引用返信。
  - ブラウザで開く。
  - Open in worktree: タイトルの下（「… into main from xxx」の行の下）のボタンで、PR のブランチを worktree で開きます。状態によらず出します。fork の PR は `pr-<N>` として fetch します。
  - Commits: コミットを押すと、herdr のメインのタブにそのコミットの diff を開きます。左に変更ファイルのツリー（ディレクトリは開閉でき、ヘッダのアイコンでツリーごと隠せます）、右に行番号付きの diff です。
  - Checks: 失敗したジョブのログを末尾から表示し、失敗したジョブだけ再実行できます。
- レビュー: OPEN の PR の詳細で Review を押すと、herdr のメインのタブにレビューの画面を開きます。
  - 左に変更ファイルのツリー、右に行番号付きの diff。行をクリックするとその下に入力欄が開き、Add comment で書き溜めます。書き溜めは行の下に出て、Edit / Delete できます。
  - 下部の送信バーで、判定（Comment / Approve / Request changes）と本文を付けて Submit review で送ります。自分の PR では Comment だけです（GitHub が自分の PR の Approve / Request changes を受け付けないため）。
  - 書き溜めは shared の `gh-prs.review.<owner>/<repo>#<N>` に `{ headRefOid, comments }` で保存し、タブを閉じても herdr を再起動しても残ります。送信が成功すると消えます。最後の 1 件を Delete したときもキーを null にします。
  - 書き溜めたあとに push されると「New commits were pushed. …」を出します。今の diff に行が見つからない書き溜めは `outdated` の印を付けてカードの先頭に出し、送信には含めません（Delete だけできます）。ファイルごと PR から消えた書き溜めは画面の上部にまとめて出します。

## 注意

merge、close、コメント、返信、resolve、再実行、レビューの送信は、実際の GitHub のデータに書き込みます。Merge、Close、Submit review は、2 回目のクリックで確定します。

## こちらで決めたこと（マージ後の取り直し・ツリー）

- Merge / Close の成功後、GitHub の状態が変わるのを待って取り直している間も、ボタンの文言は Merging… / Closing… のままにする。
- Close の入力欄は、取り直しが終わるまで閉じずに Closing… を見せる。
- マージ済み・クローズ済みの PR では、Overview の状態の箱（チェック・レビュー・コンフリクト）を出さない。開いている PR のための情報で、閉じたあとは「Review required」などが残って紛らわしいため。
- ツリーを隠すアイコンは、spec の「ツリー上部」ではなくタブのヘッダの右に置く。ツリーを隠したあとも押して戻せるようにするため。
- ツリーのファイルを押したら、そのファイルのカードの見出しが diff の上端に来るまでスクロールする（`scroll_to_item` は最小の移動で見せるため、いったん最後のカードへ送ってから目的のカードへ戻す）。

## こちらで決めたこと（レビュー）

- GitHub にあるレビューのコメント（送信済み）は、その行の下に常に出す。解決済みは「Resolved」、行がなくなったものは「outdated」の印を付けてカードの先頭に出す。送信が成功したら取り直して、送ったコメントがすぐ見えるようにする。
- Overview の会話では、コードへのコメントの diff を行番号と色付きで出す（範囲のコメントは範囲の行がすべて入るように）。会話は Merge のブロックより上に置く（GitHub と同じ順）。

- 複数行のコメント：行をクリックしてから、Shift を押しながら同じファイルの別の行をクリックすると、その間を範囲にする（クリックの順によらず上の行が始まり）。選んだ行は色を付け、入力欄は範囲の最後の行の下に開く。hunk をまたぐ範囲は GitHub が受け付けないので、そのときはクリックした行だけを選び直す。書き溜めには「Lines N–M」と出す。編集で開いた書き溜めは範囲を保ち、Shift での広げ直しはしない。

- レビューのタブの見出しは 2 行にする（1 行目に #N とタイトル、2 行目にリポジトリとファイル数・+N −N）。
- 書き溜めは、spec の図の [💬 1] のバッジではなく、その行の下に「Pending」と本文をそのまま出す。
- ファイルごと PR から消えた書き溜めは、カードがないので、ツリーと diff の上にまとめて出す。
- 書き溜めの編集では、入力欄のボタンを Add comment ではなく Save にする。
- 保存時の `headRefOid` は、前の書き溜めが残っている間は保ったままにする（新しいコメントを足しても push の知らせを消さないため）。
- 行の下の入力欄と書き溜めは、diff の横スクロールの外に置く（長い行と一緒に横へ流れないよう、diff をそこで区切る）。
- OPEN でない PR の送信バーの文言は状態を小文字にする（例: This pull request is merged.）。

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

リポジトリ側のファイルを更新したら、パネルとボタンを開き直してください（レイアウトを切り替えるか開き直す）。symlink 経由ではライブリロードが効かないことがあります。レイアウトへの組み込みは [RECIPE.md](RECIPE.md) を見てください。

## コマンド

```sh
herdr-app do gh-prs.refresh
herdr-app do gh-prs.tab:created       # created | assigned | review
herdr-app do gh-prs.open:<owner>/<repo>#<number>
herdr-app do gh-prs.back
```

# gh-prs

GitHub の Pull Request を、herdr のタブバーのボタンと右パネルで扱う mod です。データは `gh api graphql` で取得します。

## 機能

- 一覧: Created / Assigned / Review requested の 3 タブ。open で archived でないものだけを出します。絞り込みは Repository のみです。
- 除外: 既定で `bright-room-sandbox` の owner を一覧と件数から外します（検索に `-user:bright-room-sandbox` を足します）。変える場合は shared の `gh.exclude`（`{ "owners": ["owner1", "owner2"] }`）を設定します。空の `owners` なら除外しません。
- ボタンのバッジ: Review requested の件数を表示します。
- 詳細は Overview / Commits / Checks の 3 画面です。
  - Overview: メタ情報、本文、会話、レビュースレッド、コメント入力。
  - マージ: リポジトリが許可している方式から選べます。`--admin` は権限があるときだけ使えます。
  - Close: コメントを付けて閉じられます。
  - レビュースレッド: 返信と resolve。
  - 会話: 引用返信。
  - ブラウザで開く。
  - Open in worktree: PR のブランチを worktree で開きます。fork の PR は `pr-<N>` として fetch します。
  - Checks: 失敗したジョブのログを末尾から表示し、失敗したジョブだけ再実行できます。

## 注意

merge、close、コメント、返信、resolve、再実行は、実際の GitHub のデータに書き込みます。Merge と Close は、2 回目のクリックで確定します。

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

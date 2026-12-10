# gh-issues

GitHub の Issue を、herdr の左パネルで扱う mod です。データは `gh api graphql` で取得します。

## 機能

- 一覧: Created / Assigned の 2 タブ。
- 除外: 既定で `bright-room-sandbox` の owner を一覧と件数から外します（検索に `-user:bright-room-sandbox` を足します）。変える場合は shared の `gh.exclude`（`{ "owners": ["owner1", "owner2"] }`）を設定します。空の `owners` なら除外しません。未設定や `null` のときは既定の除外を使います。
- 詳細: 一覧の行を押すと、herdr のメインの領域（ターミナルと同じ）に `owner/repo#N` という名前のタブで、メタ情報、本文、コメントを表示します。左パネルは一覧のままです。同じ名前で中身が gh-issues のタブがあれば（別のスペースでも）、新しく開かずにそのタブを選びます。詳細のタブは表示中は 5 分ごとに取り直します。
- コメントの投稿。
- Issue を閉じる。

## 注意

close とコメントは、実際の GitHub のデータに書き込みます。Close は、2 回目のクリックで確定します。

古い版の標準レイアウトは、共有の `workspace.panels` にまだ `gh-issues` を並べていることがあります。そこでの × は、今は左パネル（`sidebar`）を隠します。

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
ln -s <repo>/mods/gh-issues ~/.config/herdr-app/mods/gh-issues
```

リポジトリ側のファイルを更新したら、パネルを開き直してください（レイアウトを切り替えるか開き直す）。symlink 経由ではライブリロードが効かないことがあります。レイアウトへの組み込みは [RECIPE.md](RECIPE.md) を見てください。

## コマンド

```sh
herdr-app do gh-issues.refresh
herdr-app do gh-issues.tab:created    # created | assigned
herdr-app do gh-issues.open:<owner>/<repo>#<number>   # 詳細のタブを開く（あれば選ぶ）
```

コマンドは表示中のコピーに届きます。詳細のタブは `refresh` で詳細を取り直します。

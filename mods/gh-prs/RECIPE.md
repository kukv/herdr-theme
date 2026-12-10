# gh-prs をレイアウトに組み込む

左パネルに一覧を出すための手順です。左パネルは id が `sidebar` の column で、中身は id が `sidebar-body` の stack です。左ツールバーとパネルの枠は `workbench` mod が描くので、ここでは stack に block を足すだけです。以下の `<your-layout>` は任意の名前に読み替えてください。例の JSON は、この mod が新しく足すブロックだけです。

## 1. レイアウトを複製する

```sh
herdr-app do layout.clone '{"name":"main","as":"<your-layout>"}'
```

複製すると、ウィンドウは複製したレイアウトに切り替わります。以降は `~/.config/herdr-app/layouts/<your-layout>.json` を編集します。

## 2. `sidebar-body` スタックに block を足す

id が `sidebar-body` の stack の `children` に、次の block を足します。block の id は mod 名と同じにします。

```json
{
  "id": "gh-prs",
  "type": "block",
  "content": { "mod": "gh-prs", "props": { "bare": true } }
}
```

左ツールバーのボタンが `layout.select` でこの id を選び、`sidebar` を開閉します。パネル内の閉じるボタンは `layout.hide { "id": "sidebar" }` を呼びます。

## 3. 確認する

- 保存後に `~/.config/herdr-app/layouts/layout.error` が存在しないことを確認します。あればレイアウトの JSON に誤りがあります。
- 壊れたときは `ctrl-alt-shift-escape` で既定のレイアウトに戻せます。
- リポジトリ側のファイルを更新したあとは、レイアウトを切り替えるかパネルを開き直してください。symlink 経由ではライブリロードが効かないことがあります。

## 補足

Review requested の件数は、パネルの mod インスタンスが 5 分ごとに取り、shared の `gh-prs.reviewCount` に書きます。インスタンスはパネルが最初に表示されたときに始まるので、起動してから一度も開いていない間は取りません。そのため workbench の左ツールバーも、起動直後から 5 分ごとに同じ検索で件数を取って同じキーに書きます。

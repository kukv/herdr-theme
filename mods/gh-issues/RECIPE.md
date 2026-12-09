# gh-issues をレイアウトに組み込む

タブバーの右端にボタンを置き、右パネルに一覧を出すための手順です。以下の `<your-layout>` は任意の名前に読み替えてください。例の JSON は、この mod が新しく足すブロックだけです。

## 1. レイアウトを複製する

```sh
herdr-app do layout.clone '{"name":"main","as":"<your-layout>"}'
```

複製すると、ウィンドウは複製したレイアウトに切り替わります。以降は `~/.config/herdr-app/layouts/<your-layout>.json` を編集します。

## 2. タブバーにボタンを置く

id が `tabs` のノード（sheet-tabs を表示する block）を `row` に組み替えます。gh-prs のボタンも置く場合は、同じ row に並べます。

- row の id は `tabs` のままにし、高さは元の `tabs` ノードの `size` と同じにします。
- row の最初の子に、元の sheet-tabs の block を置きます。id は `tabs-sheet` など新しいものにして、`size` 以外の設定（`window_drag` など）はそのまま引き継ぎます。`size` を付けなければ、ボタンを除いた残りの幅に広がります。
- row の右端に、次のボタンの block を足します。

```json
{
  "id": "gh-issues-button",
  "type": "block",
  "size": { "px": 100 },
  "content": { "mod": "gh-issues", "props": { "view": "button" } }
}
```

`px` の 100 は出発点の値です。ラベルとバッジの見え方に合わせて調整してください。

## 3. 右パネルに一覧を足す

id が `panel-body` の stack の `children` に、次の block を足します。block の id は mod 名と同じにします。

```json
{
  "id": "gh-issues",
  "type": "block",
  "content": { "mod": "gh-issues", "props": { "bare": true } }
}
```

## 4. パネルの記憶

mod が自分で共有の `workspace.panels` に id を登録します。スペースごとに選んだパネルは、タブバー側が覚えます。追加の設定は要りません。

## 5. 確認する

- 保存後に `~/.config/herdr-app/layouts/layout.error` が存在しないことを確認します。あればレイアウトの JSON に誤りがあります。
- 壊れたときは `ctrl-alt-shift-escape` で既定のレイアウトに戻せます。
- リポジトリ側のファイルを更新したあとは、レイアウトを切り替えるかパネルとボタンを開き直してください。symlink 経由ではライブリロードが効かないことがあります。

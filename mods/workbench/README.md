# workbench

herdr のウィンドウに、上端の帯、左端のツールバー、Spaces / Agents の一覧を描く mod です。左ツールバーで、その右の 1 枚の左パネル（id `sidebar`）の中身を Spaces / Agents / Pull requests / Issues に切り替えます。上端の帯の Files / Changes も同じパネルを使います。

## 機能

- 上端の帯（`role: "top"`）: 信号機ボタン用の空き、Search or run（`app.palette`）、今のスペースのタブ（選択・閉じる・ダブルクリックで名前変更・ドラッグで並べ替え・右クリックで標準の `menu`）、「+」（標準の `new-menu`）、右端に Files / Changes。
- 左ツールバー（`role: "rail"`）: Spaces / Agents /（区切り線）/ Pull requests / Issues と、下にマシン切り替えと設定。Pull requests には Review requested の件数のバッジ（`gh-prs.reviewCount`。ツールバー自身も起動直後から 5 分ごとに `gh` で取ります）、Agents には blocked のエージェントがいるときの点、設定には更新があるときの点を出します。
- Spaces 一覧（`role: "spaces"`）: スペースの色の四角、名前（名前を付けていないスペースは、作ったときのディレクトリ名。`claude -w` などで worktree に移っても変わらない）、git の情報（リポジトリ名・ブランチ・↑ahead ↓behind）。クリックで選択、ドラッグで並べ替え、右クリックで名前・色・閉じるのメニュー、見出しの「+」で新しいスペース。スペースは 1 階層のフォルダにまとめられます: 見出しのフォルダのボタンで作り、見出しのクリックで開け閉め、スペースをドラッグしてフォルダに出し入れし、フォルダの見出しの右クリックで名前・色・削除のメニュー（フォルダは `shared` の `space.folders` に保存）。
- Agents 一覧（`role: "agents"`）: スペースごと / 優先度順に並べたエージェント。クリックでそのペインへ移動。
- 左パネルの開閉: 選んでいないビューのボタンはそのビューでパネルを開き、選んでいるビューのボタンはパネルを閉じます。パネルで何を開いているかは全スペース共通で、スペースを切り替えても変わりません。`cmd-b`（`layout.toggle:sidebar`）でも開閉できます。

## インストール

```sh
ln -s <repo>/mods/workbench ~/.config/herdr-app/mods/workbench
```

レイアウトへの組み込み（ノードの木と id）は [RECIPE.md](RECIPE.md) を見てください。Pull requests / Issues のパネルには [gh-prs](../gh-prs/README.md) と [gh-issues](../gh-issues/README.md) を使います。

リポジトリ側のファイルを更新したら、`herdr-app do app.restart` で読み直してください。symlink 経由ではライブリロードが効かないことがあります。

## テスト

```sh
npm test
herdr-app check mods/workbench
```

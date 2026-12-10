# workbench

ウィンドウ上端に横いっぱいの帯（Search or run、今のスペースのタブ、Files / Changes）、左端に縦のツールバー、その右に 1 枚の左パネルを置くレイアウトです。ツールバーで左パネルの中身を Spaces / Agents / Pull requests / Issues に切り替え、選んでいるアイコンをもう一度押すとパネルを閉じます。パネルで何を開いているかは全スペース共通です。

## What you see

上から下、左から右の順です。色はすべて `theme()` の名前です。

- **上端の帯**（高さ 46px、背景 `chrome`、ウィンドウのドラッグ領域）
  - 左 76px は macOS の信号機ボタン用の空き（レイアウトの `traffic_lights: [12, 16]`）。
  - Search or run: 幅 210px・高さ 28px、角丸 6px、背景 `input`、1px の枠 `border`。虫眼鏡アイコン 14px と「Search or run」（13px、`muted`）、右に `app.palette` のショートカット（12px、`dim`、macOS は `⇧⌘P` の形）。
  - タブ: 今のスペースの、`settled` でないタブ。高さ 30px、最大幅 220px、角丸 8px、13px。左にプログラムのアイコン（14px）、名前、状態の印。選択中は背景 `background`、文字 `foreground`・太め、右に 20px の閉じるボタン（× 12px）。それ以外は文字 `muted`、ホバーで `hover`。はみ出したら横スクロールし、選択中のタブが見える位置までスクロールします。
  - 「+」: 28px 角、アイコン 16px。
  - 右端に Files / Changes: 高さ 28px、13px のラベル。パネルでそのビューを開いているときは背景 `selected`・文字 `foreground`、それ以外は `muted`。
- **左ツールバー**（幅 44px、背景 `chrome`、右に 1px の線 `border`）
  - 上段: Spaces、Agents、区切り線（幅 20px・1px、`border`）、Pull requests、Issues。下段: マシン、設定。
  - ボタンは 32px 角・角丸 8px、アイコン 18px。選択中は背景 `selected`・アイコン `foreground`、それ以外はアイコン `muted`、ホバーで `hover`。
  - Pull requests の右上に件数の丸バッジ（最小幅 15px・高さ 15px、10px の数字、背景 `ansi3`、文字 `background`。アイコンに重ならないよう、ボタンの上へ 2px、右へ 4px はみ出す）。Agents と設定の右上には 7px の点（`blocked`）。
- **左パネル**（id `sidebar`、初期幅 300px、280〜900px でドラッグで変えられる）
  - Spaces: 見出し行 40px に「Spaces」（13px）と右端にフォルダのボタン（24px、アイコン 14px、`muted`）と「+」（24px）。行は高さ 32px・角丸 6px・13px で、色の四角（10px、角丸 4px。`space_marks` が `letter` なら 16px で頭文字入り）、名前、右に git の情報（12px、`muted`、最大 140px）、対応が必要なら 6px の点（`blocked`）。選択中の行は背景 `selected`・太め。
    - フォルダ: 一覧の上にまとめ、その下にフォルダの外のスペースを並べる。見出しは行と同じ寸法で、「▾」（開）/「▸」（閉）（12px、`muted`、幅 12px）、フォルダのアイコン（`folder.svg` 16px、フォルダの色。未設定は `accent`。スペースの行と見分けるため四角は使わない）、名前、閉じているときは「(N)」（12px、`muted`）。閉じていて中に選択中のスペースがあれば背景 `selected`・太め、blocked があれば 6px の点。フォルダの中のスペースの行は左の余白 28px。
  - Agents: 見出し行 40px に「Agents」、件数（12px、`dim`）、blocked がいれば「N need you」（`blocked`）、右端に並べ方の切り替え（「By space」/「By priority」、12px、`muted`）。スペースごとの見出し（11.5px、`dim`）の下に、高さ 32px の行: プログラムのアイコン、タイトル、経過時間（`<1m` / `5m` / `2h` / `3d`、12px、`dim`）、状態の印。エージェントがいないときは「Agents show up here once they report their status.」。
  - Pull requests / Issues / Files / Changes: それぞれ `gh-prs` / `gh-issues` / `files` / `changes` mod の表示（`bare: true`）。
- **作業面**: 今までどおりの `sheet`（角丸 11px のペイン群）と、右・下の 8px の余白。

## How it behaves

- 状態の印（タブと Agents の行で共通）: working は `mods/workspace-chrome/spinner.svg` を 12px・`working` で 900ms で回す。blocked / done は 6px の点（`blocked` / `done`）。idle は印なし。
- 左パネルの開閉: ビュー `v` のボタンを押すと、パネルが開いていて `sidebar-body` の `active` が `v` なら `layout.hide {id: "sidebar"}`、それ以外なら `layout.select {stack: "sidebar-body", child: v}` と `layout.show {id: "sidebar"}`。上端の Files / Changes も同じ。スペースを切り替えてもパネルは変わらない（開閉と選択はレイアウト全体の状態）。`cmd-b` は `layout.toggle:sidebar`。
- タブ: クリックで `tab.select`、ダブルクリックで `tab.rename`、閉じるボタンで `tab.close`、右クリックで標準の `menu` を popup で開く（props `{tab: "tab", target: {id, space}}`）。タブを押したまま別のタブの上で離すと `tab.move`（index は隠したタブも含めた 1 始まりの位置）。「+」は標準の `new-menu` を popup（250×512）で開く。
- タブの名前: 名前を付けたタブはその名前、それ以外は先頭ペインのプログラム名、それも無ければ Herdr の番号。
- Search or run: `app.palette`。
- マシン: 幅 240px の popup。`machines()` の各マシン（This computer など）を押すと、そのマシンのスペースを選び、無ければ作る。Add machine は `mod.open {name: "machine-add"}`、Manage machines は `app.settings {section: "machines"}`。
- 設定: `app.settings`。`updates().app` に `available` か `ready` があれば点を出す。
- Pull requests のバッジ: shared の `gh-prs.reviewCount` が 1 以上の整数のとき。件数はツールバー自身も、起動直後から 5 分ごと（ウィンドウが見えているときだけ）に gh-prs と同じ検索で取って書く（gh-prs のパネルは最初に表示されるまで動かないため）。gh が失敗を返したら null、例外のときは何も書かない。gh の呼び方と検索は `gh.js` と `gh-model.js` に gh-prs から写し、`scripts/check-shared.sh` で元と同じかを確かめる。Agents の点: blocked のエージェントが 1 つ以上いるとき。
- スペースの名前（Spaces 一覧と Agents の見出し）: 名前を付けたスペースはその名前。付けていないスペースは `folder`（作ったときのディレクトリ）の最後のフォルダ名で、`folder` が空かホーム（`home()`）なら `~`。Herdr の名前はターミナルの今の場所に付いていき、worktree に移ると worktree 名になるため。スペースのメニューの名前の欄の placeholder もこの名前。
- Spaces: クリックで `space.select`、押したまま別の行の上で離すと `space.move`、「+」で `space.new`。右クリックで幅 220px の popup: 名前の入力欄（開いた時点でフォーカス。Enter で `space.rename`。名付けていないスペースは Herdr の名前を placeholder にだけ出す）、6 色（`ansi1`〜`ansi6`。押すと shared の `space.colors` に書く）、Close space（`space.close`）。選択中の行が見える位置までスクロールする。
- フォルダ: shared の `space.folders`（`[{id, name, color, collapsed, spaces: [スペースの id]}]`）。フォルダのボタンで `Folder` という名前で作り、そのメニューを開く。見出しのクリックで開け閉め（閉じたフォルダの中に選択中のスペースがあれば、スクロールは見出しへ）。ドラッグ: スペースを見出しで離すとそのフォルダの最後へ、同じグループのスペースで離すとその位置へ（下へは後ろ、上へは前）、別のグループのスペースで離すとその後ろへ、一覧の下の余白で離すとフォルダの外の最後へ。フォルダの見出しを別の見出しで離すとフォルダの順を変える。フォルダを書き換えたら `space.move` で herdr 本体の並びを「フォルダ順に中のスペース、その後に外のスペース」にそろえる。見出しの右クリックで幅 220px の popup: 名前の入力欄（空は `Folder`）、6 色、Delete folder（中のスペースは外に出るだけ）。
- git の情報: 先頭のタブから見て最初のターミナルの今の cwd（無ければスペースの folder。folder は作ったときのフォルダで古いことがある）で `git rev-parse` と `git rev-list --left-right --count @{u}...HEAD` を実行する。リポジトリ名がスペース名と同じなら省き、main / master とスペース名を含むブランチ名も省く。取り直すのは、最初、スペースの並びやフォルダが変わったとき、タブかエージェントが working から変わったとき、60 秒ごと（ウィンドウが見えているときだけ）。同時に走らせる git は 4 つまで。別のマシンのスペースは見ない。
- Agents: クリックで `pane.focus`。並べ方の切り替えは「By space」（`agents()` の順でスペースごと）と「By priority」（blocked → done → working → idle、同じなら新しい順）。選んだ並べ方は `localStorage` の `agents.sort` に残る。経過時間は 60 秒ごとに描き直す。

## Built from

レイアウト（`~/.config/herdr-app/layouts/my-main.json`。`main` を複製したもの）の木:

```
root  column  titlebar "none", traffic_lights [12, 16], background "chrome", resizable false
├─ top-bar      block  {px: 46}, window_drag: true     workbench {role: "top"}
└─ body         row
   ├─ toolbar   block  {px: 44}, min 44, max 44        workbench {role: "rail"}
   ├─ sidebar   column {px: 300}, min 280, max 900, background "chrome"（どのパネルを開いても Spaces / Agents と同じ背景にする）
   │  └─ sidebar-body  stack, active "spaces"
   │     ├─ spaces     block  workbench {role: "spaces"}
   │     ├─ agents     block  workbench {role: "agents"}
   │     ├─ gh-prs     block  gh-prs {bare: true}
   │     ├─ gh-issues  block  gh-issues {bare: true}
   │     ├─ files      block  files {bare: true}
   │     └─ changes    block  changes {bare: true}
   └─ work      column resizable false
      ├─ work-body  row resizable false
      │  ├─ sheet-left-margin   row {px: 8}, hidden
      │  ├─ sheet               row, background "background", corners 11 (outside "chrome"), divider 1px "border"
      │  │  └─ main             block {tab: "active"}（ペインの見出しは sheet-pane）
      │  └─ sheet-right-margin  row {px: 8}
      └─ work-bottom  row {px: 8}
```

- `options` は `pane_gaps`（`sheet` と `main` への指定だけ）、`space_marks`、`helpers`。
- mod `workbench`（`mod.json` は `{"place": "none"}`）: `main.js` が `props().role`（`top` / `rail` / `spaces` / `agents`）と `props().menu`（`machines` / `space` / `folder`、自分で開く popup）で描き分ける。`tabs.js`（上端の帯）、`rail.js`（ツールバーとマシンの popup）、`spaces.js`（Spaces 一覧とスペース・フォルダの popup）、`agents.js`、`git.js`、`gh.js` と `gh-model.js`（PR のバッジの件数を取る。gh-prs からの写し）。判定は `model.js` / `tabs-model.js` / `spaces-model.js` / `agents-model.js` の純粋関数。
- 使う標準 mod: `menu`（タブの右クリック）、`new-menu`（「+」）、`machine-add`、`files`、`changes`、`sheet-pane`（ペインの見出し）。スピナーの絵は `mods/workspace-chrome/spinner.svg`。
- `herdr` の関数: `spaces`、`panes`、`agents`、`layout`、`layoutOptions`、`keys`、`machines`、`updates`、`shared` / `setShared`（`space.colors`、`gh-prs.reviewCount`）、`theme`、`window`、`run`、`openOverlay` / `closeOverlay`、`exec`（`git`、`gh`）、`home`、`checking`。
- コマンド: `layout.select`、`layout.show`、`layout.hide`、`tab.select` / `tab.rename` / `tab.close` / `tab.move`、`space.select` / `space.move` / `space.new` / `space.rename` / `space.close`、`pane.focus`、`app.palette`、`app.settings`、`mod.open`。
- アイコンは mod の中の SVG（`spaces` `agents` `pr` `issue` `monitor` `settings` `search` `plus` `close`）。

## Watch out

- 標準のタブバー（`sheet-tabs` / `tabs`）は使わない。右パネル `panel` をスペースごとに開閉し直し、Files / Changes が `panel` を操作し、`sidebar` の幅から信号機の余白を計算するため、この形と合わない。標準の `sheet-side` の Spaces も、macOS では自前の Search or run を必ず出すので使わない。
- 左パネルの id は `sidebar`、スタックは `sidebar-body`、子の id は `spaces` / `agents` / `gh-prs` / `gh-issues` / `files` / `changes`。ツールバーと gh mod の閉じるボタンがこの id を直接使う。`cmd-b` も `sidebar` を開閉する。
- 行と列は既定でドラッグで大きさを変えられる。root に `resizable: false` を付けて上端の帯の高さを固定し、ツールバーは `min` / `max` を 44 にして幅を固定する。`body` は左パネルの幅を変えるために resizable のまま。
- 上端の帯は `window_drag` なので、自前のボタンとタブは `on_mouse_down("left")` で `cx.stop_propagation()` する。タブの並べ替えは押したタブを覚えておき、別のタブの上で離したときに `tab.move` する（ドラッグの見た目はない）。
- スペースの popup はポインタの位置に開く。マシンの popup は、押したボタンの右（8px 空ける）に、下端をボタンの下端に揃えて開く。高さはマシンの数から中身の高さを計算して渡す。押した位置が分からない（キーボードで押した）ときはポインタの位置。
- `init()` の中では `checking()` が true なら `exec` もタイマーも始めない。
- symlink した mod は編集しても読み直されないことがある。`herdr-app do app.restart` のあとで確かめる。
- 作らないもの: はみ出したタブの一覧、ホイールでのタブ切り替え、全画面プログラムに合わせたタブの色、狭いときのコンパクト表示、worktree のスペースの並べ替えと worktree 作成、複数マシン向けの表示、エージェントのピン留め、helper の折りたたみ。
- detached HEAD のスペースは、ブランチの位置に `HEAD` と出る。

## Done when

- `npm test` と `herdr-app check mods/workbench` が通る。
- レイアウトを保存しても `~/.config/herdr-app/layouts/layout.error` ができず、`herdr-app status` の `errors` が空。
- `herdr-app shot` で、上端の帯（46px、左 76px の空き、210×28 の Search or run、タブ、「+」、右端の Files / Changes）、44px のツールバー（Spaces / Agents / 区切り / Pull requests / Issues、下にマシンと設定）、300px の左パネルが見える。
- ツールバーの各ビューでパネルの中身が変わり、選んでいるボタンに選択色が付く。同じボタンをもう一度押すとパネルが閉じる。`herdr-app do layout.toggle '{"id":"sidebar"}'`（`cmd-b`）でも開閉する。
- `space.select` で別のスペースに移っても、パネルの中身と開閉が変わらない。
- Spaces 一覧に git の情報が出て、選択中の行に選択色が付く。`gh-prs.reviewCount` が 1 以上なら Pull requests にバッジが出る。
- タブの選択・閉じる・名前変更・並べ替えが上端の帯に反映される。右クリックで標準の `menu` のタブメニュー（Rename / New tab / Close）が開く。

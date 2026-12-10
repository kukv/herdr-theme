# 左ツールバーと左パネル 設計

## 目的

JetBrains の IDE のように、ウィンドウの左端に縦のツールバーを置き、その右の 1 枚の左パネルの中身をツールバーで切り替えたい。今は左のサイドバー（Spaces / Agents）と右パネル（Files / Changes / PR / Issue）が分かれており、PR / Issue の開閉ボタンはタブバーの右端にある。これを 1 か所にまとめる。

見た目と動きの正は、ユーザーが承認したモック（claude.ai の非公開 Artifact）。モックと違う実装は、この文書に書いた決定以外はすべて不具合として扱う。

## ゴール

- 左端にツールバー（幅 44px）。上段に Spaces / Agents /（区切り線）/ Pull requests / Issues、下段にマシン切り替えと設定。
- ツールバーの右に左パネル（幅 300px）。中身は Spaces / Agents / Pull requests / Issues / Files / Changes のどれか 1 つ。
- ツールバーのアイコンを押すと、そのビューで左パネルを開く。選択中のアイコンをもう一度押すとパネルを閉じる。
- パネルで何を開いているかは全スペース共通。スペースを切り替えてもパネルは変わらない。
- ウィンドウ上端は横いっぱいの帯: 信号機ボタン → Search or run → 現在のスペースのタブ → 右端に Files / Changes。
- 右パネルと、今の左サイドバー（`sidebar` 列の sheet-side top / spaces / agents / foot）はなくなる。
- タブバー右端の Pull requests / Issues ボタンはなくなり、ツールバーのアイコン（＋バッジ）になる。

## ゴールでないもの

- Files / Changes の廃止（いずれ廃止したいが、今回は上端の帯のボタンとして残す。ツールバーには入れない）。
- 複数マシン（リモート）向けの表示（マシンごとの見出し、ログイン案内、再接続）。今の利用は This computer のみ。
- macOS 以外のウィンドウボタン（最小化・最大化・閉じる）の描画。今の利用環境は macOS のみ。
- JetBrains のような右側・下側のツールバー。

## やってはいけないこと

- 標準 mod（`sheet-tabs`、`tabs`、`sheet-side` など）のコードを複製・改変してこのリポジトリに入れること。ライセンスが確認できていない。
- 標準 mod の内部の動きに依存した回り込み（id を偽装してタブバーの処理を避ける等）。
- 参考リポジトリ（`herdrdev/herdr-layout-examples` など）のコードの複製。読むのは自由、コードは独自に書く。
- モックにない動きや見た目の追加・変更を黙って入れること。

## 制約（調査結果）

- 標準の layout と mod は読み取り専用。コードを変えるなら `mod.clone` で複製するのが公式の手順（`~/.config/herdr-app/AGENTS.md`）。今回は複製せず、自前の mod を書く。
- 標準のタブバー（`sheet-tabs` / `tabs`）は 2 つとも、
  1. 右パネル（id `panel` / `panel-body`）をスペースごとに覚えて、スペース切り替えで開閉し直す
  2. Files / Changes ボタンが id `panel` / `panel-body` を操作する
  3. id `sidebar` のノードの幅から信号機ボタン用の左余白を計算する
  
  という動きを持つ。どれも新しい形と合わないため、タブバーは使わない。
- 標準の `sheet-side` の `spaces` パートは、macOS で通常表示かつ全画面でないとき、一覧の上に自前の「Search or run」欄を必ず出す。消す設定（props）はない。左パネルに入れると上端の帯の Search or run と二重になるため、ユーザーは Spaces / Agents の一覧も自前で書くことを選んだ。
- `keys.json` の `cmd-b` は `layout.toggle:sidebar`。左パネルの id を `sidebar` にすれば、`cmd-b` でパネルを開閉できる状態が保たれる。
- `herdrdev/herdr-layout-examples`（Apache-2.0）の 7 つの例は、どれも標準のタブバーやサイドバーを使わず、`spaces()` / `agents()` / `run("tab.select")` などで自前の mod を書いている。流用しているのは `pane`（ペインの見出し）と `workspace-chrome` の SVG だけ。今回の作り方はこれに倣う。
- レイアウトノードの開閉（`hidden`）とスタックの選択（`active`）はスペースごとではなくレイアウト全体の状態。パネルの選択を全スペース共通にするために、別途の保存は要らない。

## 作り方の候補

| 案 | 内容 | 長所 | 短所 |
|---|---|---|---|
| A. 標準を使って回り込む | 標準のタブバーを残し、新しい mod 側で id の付け替えや標準ボタンの非表示で衝突を避ける | 書く量が最小 | 標準 mod の内部の動きに依存し、herdr の更新で崩れやすい |
| B. 標準タブバーを複製して改造 | `mod.clone` で `sheet-tabs` を複製し、3 か所を書き換える | 動きを完全に制御できる。公式の手順どおり | 標準 mod のライセンスが不明でリポジトリに入れられない。標準側の更新を取り込めない |
| **C. 自前で書く（採用）** | 上端の帯、ツールバー、Spaces / Agents の一覧を新しい mod として書く | 複製も回り込みもない。公式の例と同じやり方。全スペース共通が素直に書け、検索欄の二重も起きない | タブバーと Spaces / Agents 一覧の機能を作り直す必要がある |

ユーザーは C を選んだ。当初は Spaces / Agents だけ標準の `sheet-side` を使う予定だったが、検索欄が二重になるため、一覧も自前で書くことにした。

## 設計

### レイアウト（`my-main`）

```
root  column（今は row。上端の帯を横いっぱいにするため column にする）
├─ top-bar        block 46px, window_drag   mod: workbench {role: "top"}
└─ body           row
   ├─ toolbar     block 44px                mod: workbench {role: "rail"}
   ├─ sidebar     column 300px（=左パネル、cmd-b で開閉）
   │  └─ sidebar-body  stack
   │     ├─ spaces     workbench {role: "spaces"}
   │     ├─ agents     workbench {role: "agents"}
   │     ├─ gh-prs     gh-prs {bare: true}
   │     ├─ gh-issues  gh-issues {bare: true}
   │     ├─ files      files {bare: true}
   │     └─ changes    changes {bare: true}
   └─ sheet       今の sheet（main ブロックなど。右パネル panel は削除）
```

- 左パネル `sidebar` は今の右パネルと同じくドラッグで幅を変えられる（判断: PR の diff や詳細画面は狭いと使いにくいため）。初期幅はモックの 300px、最小 280px、最大 900px（今の右パネルの値）。
- 起動時の初期状態はモックと同じく Spaces を開いた状態（判断）。以後はレイアウトが覚えている状態に従う。
- `options`（判断）: `sidebar_button` は対象の sheet-side top がなくなるので削除する。`pane_gaps` の各値に含まれる `panel` 向けの指定は削除し、`main` / `sheet` 向けの指定は残す。`space_marks` / `helpers` はそのまま。`work-body` / `sheet-left-margin` / `sheet-right-margin` / `work-bottom` の余白ノードと `sheet` の角丸は、見た目を今と同じに保つため残す（`sheet-left-margin` は左パネルを閉じたときだけ見せる制御を `workbench` が持つかは実装者が見た目で判断）。
- レイアウトの置き場所（判断）: これまでと同じく、リポジトリには組み込み方を `RECIPE.md` に書き、ユーザーの `~/.config/herdr-app/layouts/my-main.json` を直接書き換える。書き換える前にバックアップを取る。
- ルートの `titlebar: "none"` と `traffic_lights` は今の値（`[12, 16]`）を引き継ぐ。上端の帯の左 76px は信号機ボタン用に空ける。
- 今の `sidebar` 列（sheet-side top / spaces / agents / foot）、`tabs` 行（sheet-tabs、gh-prs-button、gh-issues-button）、右パネル `panel` は削除する。
- 新しい mod の名前は `workbench`（ユーザー決定）。1 つの mod を `props().role` で `top` / `rail` / `spaces` / `agents` に分ける（公式の例と同じ形）。

### 左パネルの開閉（`rail` と `top` の Files / Changes で共通）

ビュー `v` のボタンを押したとき:

- パネルが開いていて、`sidebar-body` の `active` が `v` → `layout.hide {id: "sidebar"}`
- それ以外 → `layout.select {stack: "sidebar-body", child: v}` と `layout.show {id: "sidebar"}`

ボタンの選択表示は「パネルが開いていて `active` が自分」のとき。この判定と命令列は純粋関数にしてテストする。スペース切り替え時には何もしない（全スペース共通）。

### ツールバー（`role: "rail"`）

モックどおり:

- 幅 44px、背景はクロム色、右に 1px の境界線。
- 上段: Spaces、Agents、区切り線、Pull requests、Issues。32px 角のボタン、アイコン 18px。
- 選択中はボタン背景を選択色、アイコンを前景色。非選択はミュート色、ホバーで背景がホバー色。
- Pull requests のバッジ: `shared("gh-prs.reviewCount")` が 1 以上のとき、右上に件数の丸バッジ（今のタブバーのボタンと同じ値）。
- Agents の点: モックでは常に表示しているが、実装では「blocked のエージェントが 1 つ以上いるとき」に表示する（判断: 意味のない常時表示は避ける。要確認）。
- 下段: マシン切り替え（`machines()` を使った自前の popup。This computer の選択と、Add machine（`mod.open {name: "machine-add"}`）、Manage machines（`app.settings {section: "machines"}`））、設定（`app.settings`、更新があれば今の sheet-side と同じく小さな点）。
- 各ボタンに tooltip とアクセシビリティラベル。

### 上端の帯（`role: "top"`）

- 高さ 46px、`window_drag: true`。自前のボタンは `on_mouse_down` で伝播を止める。
- 左 76px は信号機ボタン用の空き。
- Search or run: 幅 210px、`app.palette` を実行。ショートカット表示は今の sheet-side と同じく `keys()` から引く。
- タブ: 現在のスペース（`spaces()` の active）のタブを並べる。下の「タブの機能」参照。
- 右端: Files / Changes ボタン（ラベル付き）。左パネルの開閉は上と同じ規則。

### タブの機能（作り直す範囲）

今の `sheet-tabs` の機能のうち、作るもの:

- タブごとにプログラムのアイコン（`panes()` の `program.icon`）と名前。
- 選択中のタブは背景を作業面の色に、太字。選択中のタブにだけ閉じるボタン（`tab.close`）。
- 状態表示: working はスピナー、blocked / done は小さな色付きの点。
- クリックで選択（`tab.select`）、ダブルクリックで名前変更（`tab.rename`）。
- 右クリックで標準の `menu` mod のタブメニューを popup で開く。
- ドラッグで並べ替え（`tab.move`）。
- 「+」で標準の `new-menu` を popup で開く。
- タブがはみ出したら横スクロール、選択中のタブが見える位置までスクロール。

作らないもの（判断: 使用頻度が低く、後から足せる）:

- はみ出したタブの一覧ポップアップ（左右の「…」ボタン）
- 全画面プログラムの背景色に選択中のタブの色を合わせる処理
- ホイールでのタブ切り替え
- 幅が狭いときのコンパクト表示

### Spaces 一覧（`role: "spaces"`）

今の `sheet-side` の Spaces 一覧の見た目（モックの Spaces 表示）に合わせる。作るもの:

- 見出し「Spaces」と右端の「+」（`space.new`）。
- `spaces()` の順に 1 行ずつ: 色付きの四角（色は `shared("space.colors")` の今の値をそのまま使う。`space_marks` が `letter` なら頭文字入り）、スペース名、右に git の情報（リポジトリ名・ブランチ・↑ahead ↓behind。今と同じく、名前と同じなら省き、main / master は出さない）。
- git の情報を取るフォルダは、先頭のタブから順に見て最初のターミナルの今の cwd、無ければスペースの folder（別のマシンのスペースは取らない）。
- git の情報は `exec` で `git` を実行して取る。取り直すのは、スペースの作成・移動時、エージェントのターンやコマンドの終了時、一定間隔（ウィンドウが前面のときだけ）。
- 選択中のスペースの行は背景を選択色に。選択中の行が見える位置までスクロール。
- 対応が必要なエージェントがいるスペースは、行に目印（今の一覧と同じ blocked 色）。
- クリックで選択（`space.select`）、ドラッグで並べ替え（`space.move`）。
- 右クリックでスペースのメニュー（名前変更、色、閉じる）を自前の popup で開く。

作らないもの（判断: 今の利用で使っていない、または後から足せる）:

- worktree のスペースをチェックアウト元の下に並べ替える処理（`spaces()` の順のまま並べる）
- 右クリックメニューの worktree 作成
- 複数マシン向けの表示（ゴールでないもの参照）

### Agents 一覧（`role: "agents"`）

今の `sheet-side` の Agents 一覧（スペースごとにまとめた表示）に合わせる。作るもの:

- 見出し「Agents」と件数、blocked がいれば「N need you」。右端に並べ方の切り替え（スペースごと / 優先度順）。
- スペースごとの見出しの下に、エージェントの行: プログラムのアイコン、タイトル、経過時間、状態の印（working はスピナー、blocked / done は色付きの点）。
- クリックでそのペインへ移動（`pane.focus`）。
- エージェントがいないときの案内文。

作らないもの（判断）:

- ピン留め（`terminal.pin`）
- helper エージェントの折りたたみ表示（helper は親の下に常に表示する）

### gh-prs / gh-issues の変更

- `props().view === "button"` の表示（`button.js`）と、それ専用の関数（`isPanelOpen`、`togglePanelCommands`）を削除する。
- パネル内の閉じるボタン（`ui.js`）は `layout.hide {id: "sidebar"}` にする。
- `registerPanel`（`workspace.panels` への登録）は、標準タブバーを使わなくなるので不要になる。削除する。
- PR のバッジ用の件数（`gh-prs.reviewCount`）は、今はボタン表示のインスタンスが 5 分ごとに取っている。ボタン表示をなくしても件数が更新され続けるよう、件数取得をパネル側のインスタンスに移す。ただしインスタンスは最初に表示されたときに始まる（AGENTS.md）ので、起動してから PR のパネルを一度も開いていないと動かない。そのため workbench のツールバー（`role: "rail"`）も、起動直後から 5 分ごと（ウィンドウが見えているときだけ）に同じ検索で件数を取り、`gh-prs.reviewCount` に書く。
- 各 `RECIPE.md` と `README.md` を新しい組み込み方に書き直す。

## 実装者に任せること

- `workbench` 内のファイル分割、アイコン SVG の用意（`workspace-chrome` の SVG を参照で使うか、自前で描くか）。
- テーマ色の割り当て（モックの色は見本。実装は `theme()` の色を使い、今の sheet 系と同じトーンに合わせる）。
- タブの名前の決め方（タブ名 → プログラム名 → 番号の順など、今のタブバーと同じ見え方になるように）。
- エージェントのタイトルの決め方、経過時間の表記、git 情報の省略規則の細部（今の sheet-side の見え方に合わせる。コードは複製しない）。

## 完了の条件

- 左パネルの開閉の判定と命令列、PR バッジの表示条件、Agents の点の表示条件、タブの名前の決め方、git 情報の表示文字列、Agents のまとめ方と並べ方を `node --test` で確かめるテストがあり、通る。
- `herdr-app check` が新しい mod と変更した mod で通る。
- ユーザーの `my-main` レイアウトで `herdr-app shot` を撮り、モックと項目ごとに比べて差がない（ポップアップではなく実際のレイアウトで確認する）。
- 確認する操作: ツールバーの 4 ビューの切り替えと閉じる、Files / Changes、スペースを切り替えてもパネルが変わらない、`cmd-b`、タブの選択・閉じる・名前変更・並べ替え・右クリック・「+」、Search or run、マシン切り替え、設定、PR バッジ、スペースの選択・並べ替え・右クリックメニュー・追加、エージェントへの移動と並べ方の切り替え。

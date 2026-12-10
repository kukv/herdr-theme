# 左ツールバーと左パネル 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新しい mod `workbench` で、上端の帯・左ツールバー・Spaces / Agents 一覧を描き、`my-main` レイアウトを「ツールバー → 左パネル 1 枚 → ターミナル」の形に組み替える。

**Architecture:** `mods/workbench` は 1 つの mod を `props().role`（`top` / `rail` / `spaces` / `agents`）と `props().menu`（オーバーレイ用）で描き分ける。判定や文字列の組み立ては herdr / gpui-kit を import しない `model.js` などの純粋関数に置き、`node --test` で確かめる。描画は `herdr-app check` と、ユーザーの `my-main` での `herdr-app shot` で確かめる。左パネルは id `sidebar` の列と id `sidebar-body` のスタックで、開閉と選択はレイアウトの状態だけで持つ（全スペース共通）。

**Tech Stack:** gpui-kit JavaScript（herdr-app 内蔵）、git CLI（`exec` 経由）、Node の `node --test`

**Spec:** `docs/superpowers/specs/2026-12-10-left-toolbar-design.md`（見た目の正はモック https://claude.ai/artifact/Bq4N4ctJMQzW1p4ZFZcDy8 。モックと違えば、spec に書いた決定以外は不具合）

## Global Constraints

- 標準 mod（`sheet-tabs`、`tabs`、`sheet-side`、`spaces`、`agents` など）と参考リポジトリ（`herdrdev/herdr-layout-examples` など）のコードを写さない。根拠にしてよいのは `~/.config/herdr-app/AGENTS.md`、`herdr.d.ts`、`gpui-kit.d.ts`、`herdr-app commands` の出力、spec、モック
- 標準 mod を `mod.clone` しない。標準 mod の内部に依存した回り込み（id の偽装など）をしない
- 標準のオーバーレイとして使ってよいのは、公式ドキュメントにある `menu`（タブの右クリック）、`new-menu`（「+」）、`machine-add` だけ
- LICENSE と NOTICE を追加しない
- テストデータは架空のもの（`example-org/widgets`、`octo-user` など）。実在のリポジトリ名、ログイン名、ホームの絶対パス、claude.ai の URL をテストやコードにコミットしない
- 寸法（spec / モックの値）: 上端の帯 46px、信号機ボタン用の空き 76px、Search or run 幅 210px・高さ 28px、ツールバー幅 44px、ツールバーのボタン 32px 角・アイコン 18px、左パネル初期 300px・最小 280px・最大 900px
- 左パネルの id は `sidebar`、スタックの id は `sidebar-body`、スタックの子の id は `spaces` / `agents` / `gh-prs` / `gh-issues` / `files` / `changes`
- mod の名前は `workbench`（ユーザー決定）
- 色は `theme()` の値を使う（モックの 16 進値は見本）
- `init()` の中では、`checking()` が true なら `exec` と shared / localStorage の書き込みをしない
- `line_height` は `"16px"` のような文字列で渡す
- スクリーンショットはスクラッチパッド（`/private/tmp/claude-501/s/182281448767/scratchpad/`）に保存し、コミットしない
- `~/.config/herdr-app/layouts/my-main.json` を書き換える前に、スクラッチパッドへバックアップを取る
- herdr は symlink した mod の編集を自動で読み直さないことがある。描画を確かめる前に `herdr-app do app.restart` などで新しいコードが動いていることを確かめる

## Review Focus

1. **スペースが git リポジトリでない、git が無い、`@{u}` が無い**：git の情報を出さずに名前だけ表示し、例外を出さない。→ Task 4 の `parseGitInfo` / `gitTail` のテスト
2. **エージェントが 0 件、またはスペースに 1 つもいない**：Agents は案内文を出し、空のスペース見出しは出さない。→ Task 5 の `groupAgents` のテスト
3. **ドラッグを自分自身の上で離す、または一覧の外で離す**：並べ替えの命令を出さず、クリック扱い（選択）になる。→ Task 3 の `dropMove` のテスト（タブとスペースで共通に使う）
4. **左パネルの id が見つからない古いレイアウト**：ツールバーのボタンを押しても命令を出さず、例外を出さない。→ Task 1 の `toggleCommands` のテスト
5. **PR の件数が null（gh 失敗）や 0**：バッジを出さない。→ Task 2 の `prBadge` のテスト

---

## ファイル構成

```
mods/workbench/
  mod.json          {"place":"none","title":"Workbench"}
  main.js           View。init で role / menu を見て各描画ファイルに振り分ける
  model.js          純粋関数: findNode, panelState, toggleCommands, prBadge, agentsDot, formatShortcut, dropMove
  tabs.js           上端の帯の描画（role: top）
  tabs-model.js     純粋関数: tabLabel
  rail.js           ツールバーの描画（role: rail）と machines メニュー（menu: machines）
  spaces.js         Spaces 一覧の描画（role: spaces）とスペースのメニュー（menu: space）
  spaces-model.js   純粋関数: parseGitInfo, gitTail, gitArgs, spaceMark
  git.js            makeGit({exec}): 1 スペース分の git 情報を取る
  agents.js         Agents 一覧の描画（role: agents）
  agents-model.js   純粋関数: groupAgents, ageLabel, agentTitle
  *.svg             アイコン（自前で描く）
  test/*.test.js
  README.md, RECIPE.md
mods/gh-prs/, mods/gh-issues/   ボタン表示と panel 依存の削除（Task 6）
```

`~/.config/herdr-app/mods/workbench` は、リポジトリの `mods/workbench` への symlink にする（gh-prs と同じ）。

---

### Task 1: workbench の土台と左パネルの開閉

**Files:**
- Create: `mods/workbench/mod.json`, `mods/workbench/main.js`, `mods/workbench/model.js`, `mods/workbench/test/model.test.js`
- Modify: `package.json`（`test` が `mods/**/test/*.test.js` を拾うので変更不要か確認だけ）

**Interfaces:**
- Produces:
  - `findNode(tree, id) -> node | null`
  - `panelState(tree) -> { open: boolean, active: string | null, present: boolean }`（`sidebar` の `hidden` と `sidebar-body` の `active` から）
  - `toggleCommands(tree, view) -> [name, args][]`
  - `main.js` の `Workbench extends View`。`props().menu` があればメニュー、なければ `props().role` で描き分ける。未知の role は空の `div`

- [ ] **Step 1: 失敗するテストを書く**（`test/model.test.js`）

```js
test("閉じているときは選んで開く", () => {
  const tree = { id: "root", children: [{ id: "sidebar", hidden: true, children: [{ id: "sidebar-body", active: "spaces", children: [] }] }] };
  assert.deepEqual(toggleCommands(tree, "gh-prs"), [
    ["layout.select", { stack: "sidebar-body", child: "gh-prs" }],
    ["layout.show", { id: "sidebar" }],
  ]);
});
test("開いていて同じビューなら閉じる", () => { /* hidden:false, active:"gh-prs" → [["layout.hide",{id:"sidebar"}]] */ });
test("開いていて別のビューなら切り替える", () => { /* hidden:false, active:"spaces", view "agents" → select + show */ });
test("sidebar が無いレイアウトでは何もしない", () => { assert.deepEqual(toggleCommands({ id: "root", children: [] }, "spaces"), []); });
test("panelState", () => { /* open / active / present の 3 値を確かめる。present:false のとき open:false, active:null */ });
```

- [ ] **Step 2: `npm test` を実行し、import できずに落ちることを確かめる**

- [ ] **Step 3: `model.js` に `findNode` / `panelState` / `toggleCommands` を書く。`mod.json` と、role を振り分けるだけの `main.js` を書く**

- [ ] **Step 4: `npm test` が通ることを確かめる**

- [ ] **Step 5: `ln -s <repo>/mods/workbench ~/.config/herdr-app/mods/workbench` を作り、`herdr-app check mods/workbench` が通ることを確かめる**

- [ ] **Step 6: コミット** `feat(workbench): 土台と左パネルの開閉の判定を足す`

### Task 2: ツールバー（role: rail）

**Files:**
- Create: `mods/workbench/rail.js`, アイコン SVG（spaces / agents / pr / issue / monitor / settings）
- Modify: `mods/workbench/model.js`, `mods/workbench/main.js`, `mods/workbench/test/model.test.js`

**Interfaces:**
- Consumes: `panelState`, `toggleCommands`
- Produces:
  - `prBadge(count) -> string | null`（1 以上の整数なら `String(count)`、それ以外は null）
  - `agentsDot(agents) -> boolean`（`status === "blocked"` が 1 つ以上）
  - `renderRail(view, cx)`、`renderMachinesMenu(view, cx)`（`props().menu === "machines"`）

- [ ] **Step 1: 失敗するテストを書く**

```js
test("prBadge", () => {
  assert.equal(prBadge(3), "3");
  assert.equal(prBadge(0), null);
  assert.equal(prBadge(null), null);
  assert.equal(prBadge(undefined), null);
});
test("agentsDot は blocked がいるときだけ", () => {
  assert.equal(agentsDot([{ status: "working" }, { status: "done" }]), false);
  assert.equal(agentsDot([{ status: "idle" }, { status: "blocked" }]), true);
  assert.equal(agentsDot([]), false);
});
```

- [ ] **Step 2: テストが落ちることを確かめる**

- [ ] **Step 3: `prBadge` / `agentsDot` を書き、`rail.js` を書く**
  - 上段: Spaces / Agents / 区切り線（幅 20px・高さ 1px）/ Pull requests / Issues。各ボタンは `toggleCommands` の命令を順に `run` する
  - 選択中は背景 `t.selected`・アイコン `t.foreground`、非選択は `t.muted`、ホバーで `t.hover`
  - PR のバッジは `shared("gh-prs.reviewCount")` を `prBadge` に通す。Agents の点は `agentsDot(agents())`
  - 下段: マシン（`openOverlay({ mod: "workbench", kind: "popup", props: { menu: "machines" } })`）、設定（`run("app.settings")`。`updates()` に更新があれば小さな点）
  - machines メニュー: `machines()` を並べ、`name === null` は「This computer」。選ぶと、そのマシンのスペースがあれば `space.select`、無ければ `space.new {machine}`。下に Add machine（`mod.open {name:"machine-add"}`）と Manage machines（`app.settings {section:"machines"}`）
  - すべてのボタンに `tooltip` と `accessibility_label`

- [ ] **Step 4: `npm test` と `herdr-app check mods/workbench` が通ることを確かめる**

- [ ] **Step 5: コミット** `feat(workbench): 左ツールバーを足す`

### Task 3: 上端の帯とタブ（role: top）

**Files:**
- Create: `mods/workbench/tabs.js`, `mods/workbench/tabs-model.js`, `mods/workbench/test/tabs-model.test.js`
- Modify: `mods/workbench/model.js`, `mods/workbench/main.js`, `mods/workbench/test/model.test.js`

**Interfaces:**
- Consumes: `panelState`, `toggleCommands`
- Produces:
  - `formatShortcut(keys, mac) -> string | null`（`"cmd-shift-p"` → mac なら `"⇧⌘P"`、それ以外は `"Ctrl+Shift+P"`。修飾キーの順は ⌃⌥⇧⌘）
  - `dropMove(ids, from, to) -> { id, index } | null`（`from` を `to` の位置へ。同じ id、どちらかが `ids` に無い、`to` が null なら null。`index` は 1 始まり）
  - `tabLabel(tab, lead) -> string`（`tab.named` ならタブ名、そうでなければ先頭ペインのプログラム名（`lead?.program?.name`）、それも無ければ `tab.name`）

- [ ] **Step 1: 失敗するテストを書く**

```js
test("formatShortcut", () => {
  assert.equal(formatShortcut("cmd-shift-p", true), "⇧⌘P");
  assert.equal(formatShortcut("ctrl-shift-p", false), "Ctrl+Shift+P");
  assert.equal(formatShortcut(undefined, true), null);
});
test("dropMove", () => {
  assert.deepEqual(dropMove(["a", "b", "c"], "a", "c"), { id: "a", index: 3 });
  assert.deepEqual(dropMove(["a", "b", "c"], "c", "a"), { id: "c", index: 1 });
  assert.equal(dropMove(["a", "b"], "a", "a"), null);
  assert.equal(dropMove(["a", "b"], "a", null), null);
  assert.equal(dropMove(["a", "b"], "x", "b"), null);
});
test("tabLabel", () => {
  assert.equal(tabLabel({ named: true, name: "fix login" }, { program: { name: "zsh" } }), "fix login");
  assert.equal(tabLabel({ named: false, name: "2" }, { program: { name: "Claude Code" } }), "Claude Code");
  assert.equal(tabLabel({ named: false, name: "2" }, undefined), "2");
});
```

- [ ] **Step 2: テストが落ちることを確かめる**

- [ ] **Step 3: 3 つの関数を書き、`tabs.js` を書く**
  - 帯全体: 高さ 46px（レイアウト側で `window_drag: true`）。自前のボタンはすべて `on_mouse_down("left", (_e, cx) => cx.stop_propagation())`
  - 左から: 76px の空き → Search or run（幅 210px、`app.palette`、右端に `formatShortcut` の結果。`keys()` の `section === "global" && action === "app.palette"`）→ タブ列 → 「+」→ 余白 → Files / Changes
  - タブ: `spaces()` の active のタブを並べる（`settled` は除く）。アイコンは `panes()` のうちそのタブの agent のペイン、無ければ先頭のペインの `program.icon`（`tint` なら `svg`、それ以外は `image`）。名前は `tabLabel`
  - 選択中のタブ: 背景 `t.background`、`font_medium`、閉じるボタン（`tab.close {id}`）
  - 状態: `working` はスピナー（`workspace-chrome` の SVG を `.spin(900)`）、`blocked` / `done` は 6px の点（`t.blocked` / `t.done`）
  - クリックで `tab.select {id}`、ダブルクリック（`click_count === 2`）で `tab.rename {id}`（名前入力が開かないなら、自前の入力 popup を `menu: "rename-tab"` で足す）
  - 右クリック: `openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id, space } } })`
  - ドラッグ: 押したタブを覚え、別のタブの上で離したら `dropMove` の結果で `tab.move`
  - 「+」: `openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })`
  - はみ出したら横スクロール（`overflow_x_scroll` + `track_scroll`）。選択中のタブが変わったらそこまでスクロール
  - Files / Changes: ラベル付きボタン。`toggleCommands(layout(), "files" | "changes")`。選択表示は `panelState`

- [ ] **Step 4: `npm test` と `herdr-app check mods/workbench` が通ることを確かめる**

- [ ] **Step 5: コミット** `feat(workbench): 上端の帯とタブを足す`

### Task 4: Spaces 一覧（role: spaces）

**Files:**
- Create: `mods/workbench/spaces.js`, `mods/workbench/spaces-model.js`, `mods/workbench/git.js`, `mods/workbench/test/spaces-model.test.js`, `mods/workbench/test/git.test.js`

**Interfaces:**
- Consumes: `dropMove`
- Produces:
  - `gitArgs(folder) -> string[][]`（実行する git コマンドの引数列。`rev-parse --show-toplevel --git-common-dir --abbrev-ref HEAD` と `rev-list --left-right --count @{u}...HEAD`）
  - `parseGitInfo(results) -> { repo, branch, ahead, behind } | null`（`results` は `gitArgs` の順の `ExecResult`。最初が失敗なら null。`@{u}` が無く 2 つ目が失敗なら ahead / behind は 0。`repo` は `--git-common-dir` の親フォルダの名前（worktree でも元のリポジトリ名になる））
  - `gitTail(spaceName, info) -> string`（`info` が null なら `""`。`repo` がスペース名と同じなら省く。`branch` が `main` / `master` か、スペース名を含むなら省く。`ahead > 0` なら `↑N`、`behind > 0` なら `↓N`。残りを `" "` でつなぐ）
  - `spaceMark(space, colors, letters) -> { color, letter | null }`（`colors` は `shared("space.colors")`。無ければ既定色。`letters` は `layoutOptions().space_marks === "letter"`）
  - `makeGit({ exec }) -> { info(folder): Promise<info | null> }`

- [ ] **Step 1: 失敗するテストを書く**

```js
test("gitTail: worktree はブランチを省き、ahead を出す", () => {
  assert.equal(gitTail("sorted-raven", { repo: "widgets", branch: "worktree-sorted-raven", ahead: 8, behind: 0 }), "widgets ↑8");
});
test("gitTail: main は省く / repo がスペース名なら省く", () => {
  assert.equal(gitTail("widgets", { repo: "widgets", branch: "main", ahead: 0, behind: 2 }), "↓2");
  assert.equal(gitTail("~", null), "");
});
test("parseGitInfo: リポジトリでない", () => {
  assert.equal(parseGitInfo([{ state: "error", stdout: "", stderr: "fatal: not a git repository" }]), null);
});
test("parseGitInfo: upstream が無い", () => {
  const r = parseGitInfo([{ state: "ok", stdout: "/src/widgets\n/src/widgets/.git\nfeature\n" }, { state: "error", stdout: "" }]);
  assert.deepEqual(r, { repo: "widgets", branch: "feature", ahead: 0, behind: 0 });
});
test("makeGit は偽の exec で git を呼び、例外を投げない", async () => { /* exec が reject しても info() は null */ });
```

`ExecResult` の正確な形は `herdr.d.ts` の `exec` を見て、テストの値をそれに合わせる。

- [ ] **Step 2: テストが落ちることを確かめる**

- [ ] **Step 3: 関数と `git.js` を書き、`spaces.js` を書く**
  - 見出し「Spaces」と右端の「+」（`space.new`）
  - 行: 色付きの四角（`spaceMark`）、名前、右に `gitTail`（ミュート色、12px）。選択中の行は背景 `t.selected`。`space.status === "blocked"` の行は `t.blocked` の目印
  - git 情報: スペースごとに `folder`（無ければ `panes()` で先頭のターミナルの `cwd`）で `makeGit().info` を呼ぶ。取り直すのは、スペース一覧の変化、エージェントやタブの状態が working から変わったとき、60 秒ごと（`window()?.visible !== false` のときだけ）。同時に走る git は 4 つまで
  - クリックで `space.select`、ドラッグで `dropMove` → `space.move`
  - 右クリック: `openOverlay({ mod: "workbench", kind: "popup", props: { menu: "space", space: id } })`。メニューは名前変更（入力欄 → `space.rename {id, name}`）、色（`shared("space.colors")` の該当 id を書き換え）、閉じる（`space.close {id}`）
  - 選択中の行が見える位置までスクロール

- [ ] **Step 4: `npm test` と `herdr-app check mods/workbench` が通ることを確かめる**

- [ ] **Step 5: コミット** `feat(workbench): Spaces 一覧を足す`

### Task 5: Agents 一覧（role: agents）

**Files:**
- Create: `mods/workbench/agents.js`, `mods/workbench/agents-model.js`, `mods/workbench/test/agents-model.test.js`

**Interfaces:**
- Produces:
  - `groupAgents(agents, mode) -> { space, name, rows }[]`（`mode` は `"space"` か `"priority"`。`"space"` は `agents()` の順のままスペースごとにまとめる。`"priority"` は 1 つのグループ（`space: null`）で、blocked → done → working → idle、同じ状態なら `seq` の大きい順）
  - `ageLabel(since, now) -> string`（null は `""`、60 秒未満は `"<1m"`、60 分未満は `"Nm"`、24 時間未満は `"Nh"`、それ以上は `"Nd"`）
  - `agentTitle(agent) -> string`（`pane_name` → `title` → `program.name` の順で、空でない最初のもの）

- [ ] **Step 1: 失敗するテストを書く**

```js
test("groupAgents: スペースごと", () => {
  const a = [{ space: "s1", space_name: "one", status: "idle", seq: 1 }, { space: "s2", space_name: "two", status: "blocked", seq: 2 }, { space: "s1", space_name: "one", status: "working", seq: 3 }];
  assert.deepEqual(groupAgents(a, "space").map((g) => [g.name, g.rows.length]), [["one", 2], ["two", 1]]);
});
test("groupAgents: 優先度順", () => { /* blocked, working, idle の順 */ });
test("groupAgents: 0 件", () => { assert.deepEqual(groupAgents([], "space"), []); });
test("ageLabel", () => {
  assert.equal(ageLabel(null, 0), "");
  assert.equal(ageLabel(0, 30_000), "<1m");
  assert.equal(ageLabel(0, 19 * 60_000), "19m");
  assert.equal(ageLabel(0, 3 * 3_600_000), "3h");
});
test("agentTitle", () => { /* pane_name 優先、空文字は飛ばす */ });
```

- [ ] **Step 2: テストが落ちることを確かめる**

- [ ] **Step 3: 関数を書き、`agents.js` を書く**
  - 見出し: 「Agents」、件数（`t.dim`）、blocked が 1 以上なら「N need you」（`t.blocked`、1 のとき「1 needs you」）。右端に並べ方の切り替えボタン（`localStorage` の `agents.sort` に `"space"` / `"priority"`。既定は `"space"`）
  - グループ見出し（11.5px、`t.dim`）の下に行: アイコン、`agentTitle`、`ageLabel(a.since, Date.now())`、状態の印（working はスピナー、blocked / done は点、idle は無し）
  - クリックで `pane.focus {pane}`
  - 0 件のとき: 「Agents show up here once they report their status.」
  - 経過時間の表示を進めるため 60 秒ごとに `cx.notify()`

- [ ] **Step 4: `npm test` と `herdr-app check mods/workbench` が通ることを確かめる**

- [ ] **Step 5: コミット** `feat(workbench): Agents 一覧を足す`

### Task 6: gh-prs / gh-issues を左パネルに合わせる

**Files:**
- Delete: `mods/gh-prs/button.js`, `mods/gh-issues/button.js`
- Modify: `mods/gh-prs/main.js`, `mods/gh-issues/main.js`, `mods/gh-prs/model.js`, `mods/gh-issues/model.js`, `mods/gh-prs/ui.js`, `mods/gh-issues/ui.js`, 両方の `test/model.test.js`, `README.md`, `RECIPE.md`

**Interfaces:**
- Produces: `shared("gh-prs.reviewCount")` はパネル側のインスタンスが書く（Task 2 の rail が読む）

- [ ] **Step 1: テストを直す**: `isPanelOpen` / `togglePanelCommands` / `registerPanel` のテストを削除する

- [ ] **Step 2: コードを直す**
  - `props().view === "button"` の分岐、`renderButton`、`isPanelOpen` / `togglePanelCommands` / `registerPanel`、`workspace.panels` への書き込みを削除
  - `ui.js` の閉じるボタンを `run("layout.hide", { id: "sidebar" })` に（gh-prs と gh-issues で同じ内容のまま。`scripts/check-shared.sh` が通ること）
  - gh-prs: 件数取得（`fetchCount`、5 分ごと）をパネル側の `init` に移す（一覧の取得が成功したときにも今どおり書く）
  - `findNode` が共通部で他から使われていなければ削除、使われていれば残す

- [ ] **Step 3: `npm test` と `herdr-app check mods/gh-prs`、`herdr-app check mods/gh-issues` が通ることを確かめる**

- [ ] **Step 4: README / RECIPE を書き直す**: タブバーのボタンの手順を削除し、「`sidebar-body` スタックに block を足す」手順にする

- [ ] **Step 5: コミット** `refactor(gh): タブバーのボタンをやめ、左パネルに合わせる`

### Task 7: レイアウトを組み替えて、実際の画面で確かめる

**Files:**
- Modify: `~/.config/herdr-app/layouts/my-main.json`（リポジトリ外。先にバックアップ）
- Create: `mods/workbench/README.md`, `mods/workbench/RECIPE.md`
- Modify: `README.md`（mods の一覧に workbench を足す）

- [ ] **Step 1: `cp ~/.config/herdr-app/layouts/my-main.json /private/tmp/claude-501/s/182281448767/scratchpad/my-main.backup.json`**

- [ ] **Step 2: `my-main.json` を spec の木に組み替える**
  - root を `column` に。子は `top-bar`（block、`{px:46}`、`window_drag: true`、`workbench {role:"top"}`）と `body`（row）
  - `body`: `toolbar`（block、`{px:44}`、`workbench {role:"rail"}`）、`sidebar`（column、`{px:300}`、`min: 280`、`max: 900`、リサイズ可）、今の `work-body` 以下（`sheet` など）
  - `sidebar` の中に `sidebar-body`（stack、`active: "spaces"`）。子は `spaces` / `agents`（workbench）、`gh-prs` / `gh-issues`（`{bare:true}`）、`files` / `changes`（`{bare:true}`）
  - 削除: 旧 `sidebar` 列、`tabs` 行、`panel` 列、`options.sidebar_button`、`pane_gaps` の `panel` 向けの指定
  - 残す: `titlebar: "none"`、`traffic_lights`、`space_marks`、`helpers`、余白ノード、`sheet` の角丸

- [ ] **Step 3: `~/.config/herdr-app/layouts/layout.error` が無いことを確かめる。あれば直す**

- [ ] **Step 4: 新しいコードが動いていることを確かめてから、`herdr-app shot` で次の状態を撮る（スクラッチパッドへ）**: Spaces / Agents / PR / Issue / Files / Changes それぞれを開いた状態、パネルを閉じた状態

- [ ] **Step 5: モックと項目ごとに比べる**: 上端の帯の並び、ツールバーの並びと選択表示、バッジ、パネルの中身。差は spec の決定（Agents の点、作らない機能）以外はすべて直す

- [ ] **Step 6: 操作を確かめる**: spec の「確認する操作」をすべて実際に行う（ツールバーの切り替えと閉じる、Files / Changes、スペースを切り替えてもパネルが変わらない、`cmd-b`、タブの選択・閉じる・名前変更・並べ替え・右クリック・「+」、Search or run、マシン、設定、PR バッジ、スペースの選択・並べ替え・右クリック・追加、エージェントへの移動と並べ方の切り替え）。本物の PR / Issue への書き込みはしない

- [ ] **Step 7: workbench の README / RECIPE を書く**（RECIPE は AGENTS.md の順: What you see / How it behaves / Built from / Watch out / Done when。レイアウトの木を含める）

- [ ] **Step 8: コミット** `docs(workbench): 組み込み方と RECIPE を書く`

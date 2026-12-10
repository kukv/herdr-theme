# Spaces のフォルダ分け Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** workbench の Spaces 一覧で、スペースを 1 階層のフォルダにまとめ、開け閉め・ドラッグでの出し入れ・フォルダのメニュー（名前・色・削除）を使えるようにする。

**Architecture:** フォルダは `shared("space.folders")` の配列に保存する。並び・ドラッグの結果・herdr 本体の並びにそろえる `space.move` の列は `spaces-model.js` の純粋な関数で計算し、`spaces.js` はそれを描いて `run` / `setShared` を呼ぶだけにする。フォルダのメニューはスペースのメニューと同じく popup（`menu: "folder"`）。

**Tech Stack:** herdr-app mod（gpui-kit / gpui-base / herdr）、Node の `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-11-space-folders-design.md`

## Global Constraints

- フォルダは 1 階層。保存形式は `shared("space.folders")` = `[{ id, name, color, collapsed, spaces: [spaceId…] }]`。値が無いと null が返るので `?? []`（壊れた値も空として扱う）。
- 並び: フォルダ（保存順）→ 各フォルダの中のスペース（`spaces` の順）→ フォルダの外のスペース（herdr 本体の順）。
- herdr 本体の並びは「フォルダ順に中のスペース、その後に外のスペース」にそろえる。`space.move { id, index }` の index は 1 から数えた移動先の位置（`dropMove` と同じ）。そろえるのはフォルダを書き換えたときだけ。
- 新しいフォルダの名前は `Folder`。色はスペースと同じ 6 色（`ansi1`〜`ansi6`）、未設定は既定色（`accent`）。
- フォルダを削除しても中のスペースは閉じない（外に出るだけ）。
- 色はすべて `theme()` の名前。行の寸法は今のスペースの行（高さ 32px、角丸 6px、13px）に合わせる。
- 実機で確かめるときは `~/.config/herdr-app/mods/workbench` の symlink をこの worktree に向け、`herdr-app do app.restart` してから撮る。見えているのが新しいコードかを先に確かめる。終わったら main のチェックアウトに戻す。popup ではなく、ユーザーの左パネル（`my-main`）で確かめる。

## Review Focus

1. フォルダに入れていたスペースを閉じた: 一覧にも数にも出さず、次の書き込みで id を取り除く（Task 1 `visibleRows` / `cleanFolders` のテスト）。
2. `space.folders` が null・配列でない・要素が壊れている: 落ちずに空として扱う（Task 1 `readFolders` のテスト）。
3. 選択中のスペースが閉じたフォルダの中にある: 見出しを選択中の色にし、スクロールはその見出しへ（Task 1 `visibleRows` / `activeRow` のテスト）。
4. 自分自身・同じフォルダの見出しの上で離した: 何もしない、または中で最後へ（Task 2 `dropSpace` のテスト）。
5. herdr の並びがすでに目標どおり: `space.move` を 1 つも出さない（Task 2 `orderMoves` のテスト）。

---

### Task 1: フォルダの読み取りと、描く行の並び

**Files:**
- Modify: `mods/workbench/spaces-model.js`
- Test: `mods/workbench/test/spaces-model.test.js`

**Interfaces:**
- Produces:
  - `readFolders(value: unknown): Folder[]` — `Folder = { id: string, name: string, color: string|null, collapsed: boolean, spaces: string[] }`。配列でなければ `[]`。`id` が文字列でない要素は捨てる。他の欠けた値は既定（name `"Folder"`、color `null`、collapsed `false`、spaces `[]`）で埋める。2 つのフォルダに同じスペースがあれば先のフォルダだけに残す。
  - `cleanFolders(folders: Folder[], spaceIds: string[]): Folder[]` — 閉じられたスペースの id を取り除く。
  - `visibleRows(spaces: Space[], folders: Folder[]): Row[]` — `Row = { kind: "folder", folder, count, active, blocked } | { kind: "space", space, folder: string|null }`。閉じたフォルダの中のスペースは行にしない。`count` は存在する中のスペースの数、`active` / `blocked` は中に選択中 / blocked のスペースがあるか（開閉に関係なく計算し、描く側が閉じているときだけ使う）。
  - `activeRow(rows: Row[]): number` — 選択中のスペースの行、それが閉じたフォルダの中ならその見出しの行の添字。無ければ -1。

- [ ] **Step 1: 失敗するテストを書く**

```js
const S = (id, extra = {}) => ({ id, name: id, active: false, status: "idle", tabs: [], ...extra });

test("readFolders: null や配列以外は空、壊れた要素は捨てて既定で埋める", () => {
  assert.deepEqual(readFolders(null), []);
  assert.deepEqual(readFolders({ a: 1 }), []);
  assert.deepEqual(readFolders([{ name: "x" }, { id: "f1" }]),
    [{ id: "f1", name: "Folder", color: null, collapsed: false, spaces: [] }]);
});

test("readFolders: 同じスペースが 2 つのフォルダにあれば先のフォルダだけ", () => {
  const r = readFolders([{ id: "a", spaces: ["s1"] }, { id: "b", spaces: ["s1", "s2"] }]);
  assert.deepEqual(r.map((f) => f.spaces), [["s1"], ["s2"]]);
});

test("cleanFolders: 閉じたスペースの id を取り除く", () => {
  const f = readFolders([{ id: "a", spaces: ["s1", "gone"] }]);
  assert.deepEqual(cleanFolders(f, ["s1"])[0].spaces, ["s1"]);
});

test("visibleRows: フォルダ → 中 → 外（herdr 順）。閉じたフォルダの中は描かない", () => {
  const spaces = [S("s1"), S("s2", { active: true }), S("s3", { status: "blocked" }), S("s4")];
  const folders = readFolders([
    { id: "a", spaces: ["s3", "s1", "gone"] },
    { id: "b", collapsed: true, spaces: ["s2"] },
  ]);
  const rows = visibleRows(spaces, folders);
  assert.deepEqual(rows.map((r) => r.kind === "folder" ? `F:${r.folder.id}` : r.space.id),
    ["F:a", "s3", "s1", "F:b", "s4"]);
  assert.equal(rows[0].count, 2);
  assert.equal(rows[0].blocked, true);
  assert.equal(rows[3].active, true);
  assert.equal(rows[1].folder, "a");
  assert.equal(rows[4].folder, null);
});

test("activeRow: 選択中のスペース、閉じたフォルダの中なら見出し", () => {
  const spaces = [S("s1"), S("s2", { active: true })];
  const open = visibleRows(spaces, readFolders([{ id: "a", spaces: ["s2"] }]));
  assert.equal(activeRow(open), 1);
  const closed = visibleRows(spaces, readFolders([{ id: "a", collapsed: true, spaces: ["s2"] }]));
  assert.equal(activeRow(closed), 0);
  assert.equal(activeRow(visibleRows([S("s1")], [])), -1);
});
```

- [ ] **Step 2: 失敗を確かめる**

Run: `node --test mods/workbench/test/spaces-model.test.js`
Expected: FAIL（`readFolders` などが export されていない）

- [ ] **Step 3: `spaces-model.js` に上の 4 関数を実装し、export する**

- [ ] **Step 4: 通ることを確かめる**

Run: `npm test`
Expected: すべて PASS

- [ ] **Step 5: Commit**

```bash
git add mods/workbench/spaces-model.js mods/workbench/test/spaces-model.test.js
git commit -m "feat(workbench): Spaces のフォルダの読み取りと行の並びを計算する"
```

---

### Task 2: ドラッグの結果と herdr の並び

**Files:**
- Modify: `mods/workbench/spaces-model.js`
- Test: `mods/workbench/test/spaces-model.test.js`

**Interfaces:**
- Consumes: Task 1 の `Folder`、`readFolders`。
- Produces:
  - `Target = { folder: string } | { space: string } | { end: true }`（フォルダの見出し / スペースの行 / 一覧の下の余白）
  - `dropSpace(spaces: Space[], folders: Folder[], from: string, target: Target): { folders: Folder[], order: string[] } | null` — `order` は herdr 本体の並びの目標（全スペースの id）。何も変わらない操作（自分自身の上で離した、`from` が無い）は `null`。
    - `{ folder }`: 今のフォルダから抜いて、そのフォルダの最後へ。
    - `{ space }` で同じグループ（同じフォルダ、または両方とも外）: 離した行の位置へ（下へ動かすときは後ろ、上へは前）。
    - `{ space }` で別のグループ: そのグループの、離した行の後ろへ。外のスペースなら、フォルダから出る。
    - `{ end }`: フォルダから出して、外の最後へ。
  - `dropFolder(folders: Folder[], from: string, to: string): Folder[] | null` — 離した見出しの位置へ（下へ動かすときは後ろ、上へは前）。同じ・見つからないなら `null`。
  - `folderOrder(spaces: Space[], folders: Folder[]): string[]` — 並びの規則どおりの herdr の目標の並び（フォルダの削除や並べ替えのあとに使う）。
  - `orderMoves(current: string[], desired: string[]): { id: string, index: number }[]` — `current` を `desired` にする `space.move` の列。index は 1 から数えた移動先。前から順に、位置 i の id が違えば `desired[i]` を i+1 へ動かす（動かした結果を次の比較に使う）。
  - `addFolder(folders, id: string): Folder[]`（最後に `{ id, name: "Folder", color: null, collapsed: false, spaces: [] }`）、`patchFolder(folders, id, patch: Partial<Folder>): Folder[]`、`removeFolder(folders, id): Folder[]`

- [ ] **Step 1: 失敗するテストを書く**

```js
const ids = (xs) => xs.map((s) => s.id);
const base = () => ({
  spaces: [S("s1"), S("s2"), S("s3"), S("s4"), S("s5")],
  folders: readFolders([{ id: "a", spaces: ["s1", "s2"] }, { id: "b", spaces: ["s3"] }]),
});

test("dropSpace: 見出しで離すとそのフォルダの最後へ", () => {
  const { spaces, folders } = base();
  const r = dropSpace(spaces, folders, "s4", { folder: "a" });
  assert.deepEqual(r.folders[0].spaces, ["s1", "s2", "s4"]);
  assert.deepEqual(r.order, ["s1", "s2", "s4", "s3", "s5"]);
});

test("dropSpace: 同じフォルダの中は今の並べ替えと同じ位置へ", () => {
  const { spaces, folders } = base();
  assert.deepEqual(dropSpace(spaces, folders, "s2", { space: "s1" }).folders[0].spaces, ["s2", "s1"]);
  assert.deepEqual(dropSpace(spaces, folders, "s1", { space: "s2" }).folders[0].spaces, ["s2", "s1"]);
});

test("dropSpace: 別のグループのスペースで離すとその後ろへ", () => {
  const { spaces, folders } = base();
  const r = dropSpace(spaces, folders, "s5", { space: "s1" });
  assert.deepEqual(r.folders[0].spaces, ["s1", "s5", "s2"]);
  const out = dropSpace(spaces, folders, "s1", { space: "s4" });
  assert.deepEqual(out.folders[0].spaces, ["s2"]);
  assert.deepEqual(out.order, ["s2", "s3", "s4", "s1", "s5"]);
});

test("dropSpace: 下の余白で離すと外の最後へ", () => {
  const { spaces, folders } = base();
  const r = dropSpace(spaces, folders, "s3", { end: true });
  assert.deepEqual(r.folders[1].spaces, []);
  assert.deepEqual(r.order, ["s1", "s2", "s4", "s5", "s3"]);
});

test("dropSpace: 自分の上で離すか、知らない id なら null", () => {
  const { spaces, folders } = base();
  assert.equal(dropSpace(spaces, folders, "s1", { space: "s1" }), null);
  assert.equal(dropSpace(spaces, folders, "zz", { folder: "a" }), null);
});

test("dropFolder: 離した見出しの位置へ。先頭へも動かせる", () => {
  const f = readFolders([{ id: "a" }, { id: "b" }, { id: "c" }]);
  assert.deepEqual(ids(dropFolder(f, "c", "a")), ["c", "a", "b"]);
  assert.deepEqual(ids(dropFolder(f, "a", "b")), ["b", "a", "c"]);
  assert.equal(dropFolder(f, "a", "a"), null);
});

test("folderOrder: フォルダ順に中、その後に外（herdr 順）", () => {
  const { spaces, folders } = base();
  assert.deepEqual(folderOrder(spaces, folders), ["s1", "s2", "s3", "s4", "s5"]);
  assert.deepEqual(folderOrder(spaces, removeFolder(folders, "a")), ["s3", "s1", "s2", "s4", "s5"]);
});

test("orderMoves: 目標どおりなら空、違えば 1 始まりの位置で動かす", () => {
  assert.deepEqual(orderMoves(["a", "b", "c"], ["a", "b", "c"]), []);
  assert.deepEqual(orderMoves(["a", "b", "c"], ["c", "a", "b"]), [{ id: "c", index: 1 }]);
  assert.deepEqual(orderMoves(["a", "b", "c", "d"], ["b", "d", "a", "c"]),
    [{ id: "b", index: 1 }, { id: "d", index: 2 }]);
});

test("addFolder / patchFolder / removeFolder", () => {
  const f = addFolder([], "f1");
  assert.deepEqual(f, [{ id: "f1", name: "Folder", color: null, collapsed: false, spaces: [] }]);
  assert.equal(patchFolder(f, "f1", { collapsed: true })[0].collapsed, true);
  assert.deepEqual(removeFolder(f, "f1"), []);
});
```

- [ ] **Step 2: 失敗を確かめる**

Run: `node --test mods/workbench/test/spaces-model.test.js`
Expected: FAIL（`dropSpace` などが export されていない）

- [ ] **Step 3: `spaces-model.js` に上の関数を実装し、export する**

同じグループ内の移動は `dropMove` と同じ「離した行の位置を取る」動き（抜いてから、離した行の元の添字へ差し込む）。

- [ ] **Step 4: 通ることを確かめる**

Run: `npm test`
Expected: すべて PASS

- [ ] **Step 5: Commit**

```bash
git add mods/workbench/spaces-model.js mods/workbench/test/spaces-model.test.js
git commit -m "feat(workbench): フォルダへのドラッグと herdr の並びにそろえる手順を計算する"
```

---

### Task 3: 一覧にフォルダを描き、開け閉め・作成・ドラッグをつなぐ

**Files:**
- Modify: `mods/workbench/spaces.js`
- Create: `mods/workbench/folder.svg`（18×18、`plus.svg` と同じ stroke の書き方で、自作のフォルダの形。他のアイコン集から写さない）

**Interfaces:**
- Consumes: Task 1・2 の関数すべて。
- Produces: `saveFolders(folders: Folder[]): void`（`spaces.js` の中。`cleanFolders` してから `setShared("space.folders", …)`）、popup の props `{ menu: "folder", folder: id }`（Task 4 が使う）。

- [ ] **Step 1: 一覧をフォルダ付きで描く**
  - `renderSpaces` は `visibleRows(spaces(), readFolders(shared("space.folders")))` の行を順に描く。スクロールは `activeRow(rows)` を使う（今の `activeIndex` の代わり）。
  - フォルダの見出し: 高さ 32px・角丸 6px・13px・`px(8)`・`gap(8)`。左から「▾」（開）/「▸」（閉）（12px、`muted`、幅 12px）、`markBox`（色は `{ [folder.id]: folder.color }` を `spaceMark` に渡して決める。color が null なら既定色）、名前、閉じているときは名前の後ろに `(count)`（12px、`muted`）。閉じていて `active` なら背景 `selected`・太め、`blocked` なら 6px の点（`blocked`）。ホバーで `hover`。
  - フォルダの中のスペースの行は今の行と同じで、左の余白を `pl(28)` にする（▾ の幅 12px + gap 8px の分だけ下げる）。
  - 見出しのクリックで `saveFolders(patchFolder(folders, id, { collapsed: !collapsed }))`。
  - 見出し行「Spaces」の右に、「+」の左へフォルダのボタン（24px 角、`folder.svg` 14px、`muted`、tooltip / accessibility_label `New folder`）。押すと id `f` + `Date.now().toString(36)` で `addFolder` して保存し、そのフォルダのメニューを開く（Task 4 の popup）。

- [ ] **Step 2: ドラッグをつなぐ**
  - 押したものを `view.pressed = { kind: "space" | "folder", id }` で覚える（`view.pressedSpace` を置き換える）。見出しも行も `on_mouse_down("left")` で `stop_propagation` する。
  - 離した先:
    - スペースを見出しで離す → `dropSpace(…, { folder: id })`
    - スペースをスペースの行で離す → `dropSpace(…, { space: id })`
    - スペースを一覧の下の余白で離す → `dropSpace(…, { end: true })`
    - フォルダを見出しで離す → `dropFolder`
  - 一覧の行の下に `flex_1().min_h(32)` の余白の div を置き、`on_mouse_up("left")` で `{ end: true }` を受ける。
  - 結果が null でなければ `saveFolders(result.folders)` のあと、`orderMoves(spaces().map((s) => s.id), result.order)` の各要素を `run("space.move", m)` する（フォルダの並べ替えでは `folderOrder` で目標を作る）。
  - フォルダが 1 つも無い状態でスペースどうしを離したときも同じ経路を通す（外どうしの並べ替えとして今と同じ動きになる）。

- [ ] **Step 3: テストと実機で確かめる**

Run: `npm test` → すべて PASS。
実機（Global Constraints の手順）で、`my-main` の左パネルの Spaces を撮って確かめる: フォルダを作れる・見出しで開け閉めでき、閉じると `(N)` が出る・スペースをフォルダへ出し入れでき、herdr の `space.next` 系の順も見た目と同じになる・フォルダの順を先頭へも動かせる。

- [ ] **Step 4: Commit**

```bash
git add mods/workbench/spaces.js mods/workbench/folder.svg
git commit -m "feat(workbench): Spaces の一覧にフォルダを描き、開け閉めとドラッグで出し入れする"
```

---

### Task 4: フォルダのメニュー（名前・色・削除）と説明

**Files:**
- Modify: `mods/workbench/spaces.js`、`mods/workbench/main.js:5-26`、`mods/workbench/README.md`、`mods/workbench/RECIPE.md`

**Interfaces:**
- Consumes: Task 2 の `patchFolder` / `removeFolder` / `folderOrder`、Task 3 の `saveFolders` と props `{ menu: "folder", folder: id }`。
- Produces: `initFolderMenu(view): void`、`renderFolderMenu(view, cx)`（`spaces.js` から export。`main.js` の `MENUS` に `folder` として足し、`init` で `p?.menu === "folder"` のとき `initFolderMenu` を呼ぶ）。

- [ ] **Step 1: メニューを作る**
  - 見出しの右クリックで `openOverlay({ mod: "workbench", kind: "popup", width: 220, props: { menu: "folder", folder: id } })`。
  - 中身はスペースのメニューと同じ形: 名前の入力欄（開いた時点でフォーカス、placeholder `Folder name`、値は今の名前。Enter で `patchFolder(…, { name })` を保存して閉じる。空なら `Folder`）、6 色（押すと `patchFolder(…, { color })` を保存して閉じる。今の色に枠）、区切り線、`Delete folder`（`removeFolder` を保存し、`folderOrder` と `orderMoves` で herdr の並びをそろえて閉じる）。
  - 色の並び（`COLORS`）と `menuItem` はスペースのメニューと共有する。

- [ ] **Step 2: README と RECIPE を書き足す**
  - `README.md` の Spaces 一覧の行に、フォルダ（作成・開閉・ドラッグでの出し入れ・右クリックで名前 / 色 / 削除）を足す。
  - `RECIPE.md` の左パネル Spaces と How it behaves の Spaces に、見出しの寸法・印・ドラッグの規則・`space.folders` の形・herdr の並びにそろえることを足す。

- [ ] **Step 3: テストと実機で確かめる**

Run: `npm test` → すべて PASS。
実機で: 見出しを右クリックして名前を変えられる・色が見出しの四角に出る・削除すると中のスペースが外に出て閉じない。確かめたら symlink を main のチェックアウトに戻す。

- [ ] **Step 4: Commit**

```bash
git add mods/workbench/spaces.js mods/workbench/main.js mods/workbench/README.md mods/workbench/RECIPE.md
git commit -m "feat(workbench): フォルダの右クリックメニューで名前・色・削除を扱う"
```

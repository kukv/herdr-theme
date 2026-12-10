import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeRow, cleanFolders, gitFolder, gitTail, gitWatch, needsRefresh, readFolders, spaceMark, visibleRows,
} from "../spaces-model.js";

test("gitTail: worktree はブランチを省き、ahead を出す", () => {
  assert.equal(gitTail("sorted-raven", { repo: "widgets", branch: "worktree-sorted-raven", ahead: 8, behind: 0 }), "widgets ↑8");
});

test("gitTail: main は省く / repo がスペース名なら省く", () => {
  assert.equal(gitTail("widgets", { repo: "widgets", branch: "main", ahead: 0, behind: 2 }), "↓2");
  assert.equal(gitTail("~", null), "");
});

test("gitTail: master も省き、ahead と behind を両方出す", () => {
  assert.equal(gitTail("work", { repo: "widgets", branch: "master", ahead: 1, behind: 3 }), "widgets ↑1 ↓3");
  assert.equal(gitTail("widgets", { repo: "widgets", branch: "feature", ahead: 0, behind: 0 }), "feature");
});

test("gitTail: スペース名が空ならブランチを省かない", () => {
  assert.equal(gitTail("", { repo: "widgets", branch: "feature", ahead: 0, behind: 0 }), "widgets feature");
});

test("spaceMark: 色は space.colors、無ければ既定色", () => {
  const space = { id: "s1", name: "widgets" };
  assert.deepEqual(spaceMark(space, { s1: "ansi2" }, false), { color: "ansi2", letter: null });
  assert.deepEqual(spaceMark(space, { s2: "ansi2" }, false), { color: "accent", letter: null });
  assert.deepEqual(spaceMark(space, null, false), { color: "accent", letter: null });
  assert.deepEqual(spaceMark(space, { s1: 3 }, false), { color: "accent", letter: null });
});

test("spaceMark: letters なら頭文字（大文字）か先頭の絵文字", () => {
  assert.equal(spaceMark({ id: "s1", name: "widgets" }, {}, true).letter, "W");
  assert.equal(spaceMark({ id: "s1", name: "🦊 fox" }, {}, true).letter, "🦊");
  assert.equal(spaceMark({ id: "s1", name: "" }, {}, true).letter, null);
});

const space = (id, folder, tabs, machine = null) => ({ id, folder, machine, tabs: tabs.map((t) => ({ id: t })) });

test("gitFolder: 先頭のタブの先頭のターミナルの今の cwd、無ければ folder、リモートは null", () => {
  const panes = [
    { pane: "p0", terminal: null, tab: "t1", cwd: null },
    { pane: "p2", terminal: "a2", tab: "t2", cwd: "/src/gizmos" },
    { pane: "p1", terminal: "a1", tab: "t1", cwd: "/src/widgets" },
  ];
  // folder はスペースを作ったときのフォルダで古いことがあるので、ターミナルの今の cwd を先に見る。
  assert.equal(gitFolder(space("s1", "/src/gadgets", ["t1", "t2"]), panes), "/src/widgets");
  assert.equal(gitFolder(space("s1", "", ["t2", "t1"]), panes), "/src/gizmos");
  assert.equal(gitFolder(space("s1", "/src/gadgets", ["t9"]), panes), "/src/gadgets");
  assert.equal(gitFolder(space("s1", "", ["t9"]), panes), null);
  assert.equal(gitFolder(space("s1", "/src/gadgets", ["t1"], "build-box"), panes), null);
});

test("needsRefresh: 最初、一覧の変化、working から変わったとき", () => {
  const spaces = [
    { ...space("s1", "/src/widgets", ["t1"]), tabs: [{ id: "t1", status: "working" }] },
    { ...space("s2", "/src/gadgets", ["t2"]), tabs: [{ id: "t2", status: null }] },
  ];
  const agents = [{ address: "a1", status: "working" }];
  const a = gitWatch(spaces, [], agents);
  assert.equal(needsRefresh(null, a), true);
  assert.equal(needsRefresh(a, gitWatch(spaces, [], agents)), false);
  // 並べ替え
  assert.equal(needsRefresh(a, gitWatch([spaces[1], spaces[0]], [], agents)), true);
  // エージェントのターンが終わった
  assert.equal(needsRefresh(a, gitWatch(spaces, [], [{ address: "a1", status: "idle" }])), true);
  // タブが working から変わった
  const done = [{ ...spaces[0], tabs: [{ id: "t1", status: "done" }] }, spaces[1]];
  assert.equal(needsRefresh(a, gitWatch(done, [], agents)), true);
  // working になっただけでは取り直さない
  const idle = gitWatch(spaces, [], []);
  assert.equal(needsRefresh(idle, gitWatch(spaces, [], agents)), false);
});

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

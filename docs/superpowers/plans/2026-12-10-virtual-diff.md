# diff を仮想リストにする（設計と計画）

作成日：2026-12-10。ユーザーの依頼「仮想リストに作り替えて」「横スクロールで作って」による。

## なぜ

レビューのタブとコミットのタブは、diff の全行を毎回組み立てている。PR #4（約 2200 行）を全部開くと、描画が時間切れ（interrupted）で止まる。応急処置（遠いカードを自動で閉じる、1 ファイル 300 行で切って GitHub に逃がす）はやめ、見えている行だけを描画する。

## ユーザーが決めたこと

- 仮想リストにする
- 長い行は、diff 全体を 1 つの横スクロールにして読めるようにする（GitHub で開く逃げ道は使わない）。2026-12-10 に試作で確認済み：横スクロール、5000 行の縦スクロール、行のクリック（`on_item_click`）が動く

## 仮想リストの制約（herdr の仕様）

- 行の中の要素にクリック処理を付けられない。クリックはリスト全体の `on_item_click(key)` の 1 つだけ
- 行の中で状態（`TextareaState.new()` など）を作れない
- ツリーからの移動（`VirtualListScrollHandle.scroll_to_item(index, "top")`）を使うには `v_virtual_list` で行の高さを渡す必要がある

## 設計

### 行のモデル（model.js の純粋関数）

`diffRows({ files, patches, collapsed, drafts, outdated, threads, width })` が、リストに並べる行の配列を返す。各行は `{ key, kind, height, ... }`。

| kind | 内容 | 高さ | key | クリック |
|------|------|------|-----|---------|
| `file` | ファイルの見出し（今のカードの見出しと同じ見た目） | 40 | `f:<i>` | 開閉 |
| `notice` | 「Can't comment on this file here.」など | 30 | `n:<i>` | なし |
| `hunk` | `@@` の行 | 18 | `l:<i>:<li>` | なし |
| `line` | diff の 1 行（旧番号・新番号・記号・本文） | 18 | `l:<i>:<li>` | 行の選択（Shift で範囲） |
| `thread` | 送信済みのスレッド（行の下。行がなくなったものはファイルの先頭） | 文字数から見積もる | `t:<id>` | なし |
| `draft` | 書き溜め（行の下。outdated はファイルの先頭） | 文字数から見積もる | `d:<id>` | 下部の欄で編集 |
| `gap` | ファイルの間のすき間 | 10 | `g:<i>` | なし |

- 1 ファイル 300 行の上限、最初に開く行数の上限（OPEN_BUDGET）、遠いカードを閉じる処理はなくす。最初は全部開く
- コメントの高さ：`estimateTextHeight(text, width)`。本文を改行で分け、1 段落の幅を「全角 13px、半角 7px」で見積もって折り返しの行数を出し、多めに取る（切れるより余白が出るほうがよい）。見出しの行の分を足す
- 横幅：`contentWidth = max(表示幅, 一番長い行の見積もり幅 + 番号と記号の幅)`。一番長い行の幅は「全角 2、半角 1 の文字数 × 7px」で見積もる

### 画面

- diff 部分：外側に縦のスクロールバー（`Scrollbar.vertical(<listId>)`、横スクロールの外に置く）。中に横スクロールの枠、その中に `w(contentWidth)` の枠、その中に `v_virtual_list`
- 表示幅は外側の枠の `on_size_change` で取る
- コメントの行（thread / draft）は表示幅の幅で描く
- 行の選択の Shift：リストの外側の要素の `on_mouse_down("left", e)` で `e.modifiers.shift` を覚え、直後の `on_item_click` で使う
- 選んだ行には今と同じ色を付ける
- **コメントの入力欄は画面下部に移す**（送信バーの上）。行を選ぶと「Comment on <path>:<行>」の見出し、入力欄、Cancel と Add comment（編集中は Delete と Save）が出る。2026-12-09 に提案した形
- 書き溜めの行をクリックすると、下部の欄でその書き溜めを編集する
- ツリーのファイルをクリック：閉じていれば開き、`scroll_to_item(見出しの行の位置, "top")`。今の `scrollToCard` の回避策はなくす
- コミットのタブも同じ部品で描く（書き溜めとスレッドはない、行のクリックもない）

### 残すもの

- 書き溜めの保存、範囲コメント、送信、送信後のスレッドの取り直し、outdated の判定（上限がなくなるので、全行が対象）
- Overview の会話のスレッドの diff（数行なので今の `renderPatch` のまま）

## 完了条件

- `npm test` が通る。`diffRows`（各 kind の並び、閉じたファイル、行の下のスレッドと書き溜め、outdated の先頭表示、key の一意性）、`estimateTextHeight`、`contentWidth` の見積もり、`outdatedDrafts`（上限なし）にテストがある
- `herdr-app check mods/gh-prs` が通る
- 実機：PR #4 のレビューのタブを全部開いた状態で表示でき、interrupted が出ない。コミットのタブも同じ。shot で、行番号・色・ツリー・下部の入力欄・送信済みコメントの表示を確かめる
- 本物の PR に書き込まない

## タスク

1. model.js：`diffRows`、`estimateTextHeight`、`contentWidth` をテスト駆動で足す。`outdatedDrafts` の上限をなくす。使わなくなる `openCard`、`collapsedFiles` の予算、`limitPatch`、`MAX_FILE_LINES`、`OPEN_BUDGET` を消す（呼び出し元を直すまで残してよい）
2. diff.js に仮想リストの描画（`renderDiffList`）を作り、コミットのタブを置き換える。`tree.js` の `scrollToCard` をなくし、ツリーからの移動を `scroll_to_item` にする
3. review.js を仮想リストにし、入力欄を下部に移す
4. README の「こちらで決めたこと」を更新し、実機で確認する

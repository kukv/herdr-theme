# デザイン忠実化 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** gh-prs / gh-issues の見た目と振る舞いを、ユーザーのデザイン（Main / Panel / IssuePanel）どおりに戻す。監査で見つかった B（無断の変更）59 件をすべて解消する。

**Architecture:** データの追加と純粋関数は model.js に置き、node --test で TDD する。描画は既存のファイル（list.js、detail.js、overview.js、ui.js）を直す。共通の UI 部品（パネルのヘッダ、フィルターの行とポップオーバー、タグ、アイコン）は ui.js に置き、両方の mod で同じ内容にする（check-shared が ui.js を照合する）。

**Spec:** `docs/superpowers/specs/2026-12-09-gh-mods-design.md`（決定済み事項 = 監査の A）と `docs/superpowers/plans/2026-12-09-design-audit.md`（項目番号つきの B の一覧。各項目の「直し方」が要件）。

## Global Constraints

- **デザインが正**。サイズ、色、文言、並び、アイコンは、デザインの HTML の値をそのまま使う。色の hex は監査の対応どおり theme() の名前に置き換える。デザインにない要素を足さない。デザインにある要素を省かない。A（ユーザーの決定）だけはデザインと違ってよい
- 監査に「任意」とある項目（12.11 のタイムライン）も実装する。B は 1 件も残さない
- 判断が要る箇所は、勝手に決めずに報告に書く（controller が裁定する）
- 強制マージの判定は `repository.viewerPermission === "ADMIN"`（監査 6.3）
- 以前の計画（2026-12-09-gh-mods.md）の Global Constraints はすべて引き続き有効（秘密情報、書き込み禁止、ライセンス、スクリーンショットの置き場所）
- デザインのファイル：`/private/tmp/claude-501/s/052083416689/scratchpad/claude-0/a/00000000-0000-0000-0000-000000000000/scratchpad/artifact-files/5c293152-836c-4f49-981b-6789ab0aeb10/project/`（Panel.dc.html、IssuePanel.dc.html、Main.dc.html。公開版とハッシュ一致）
- 確認は、ユーザーのレイアウト `my-main` の右パネルで行う（ポップアップは使わない）。パネルの開閉は `layout.select` / `layout.show` / `layout.hide`

## Review Focus

1. デザインと実装の並べ比べで、位置、文言、色、サイズの違いが残っていないか
2. 追加した GraphQL の項目が実データで取れるか（読み取りで確認）
3. 強制マージ：ADMIN のときにチェックボックスが出て、Merge ボタンが黄色になり、警告の帯が出るか
4. 共通の ui.js が両 mod で同一か（check-shared）
5. 既存の機能（書き込みの引数、2 回クリック、worktree）を壊していないか

---

### Task R1: データの追加と純粋関数（両 mod、TDD）

監査の「データを足す必要があるもの」と、次の純粋関数を model.js に足す。テストを先に書く。

- 共通部（両 mod 同一）：`relativeTime` に週（7 日以上は `Nw`）（2.11）、`avatarColor(login)`（5.4、決まった色の配列からハッシュで選ぶ）、`tintBg(hex, alpha)`（色を薄めた背景。4.3 / 9.4 / 11.6 用）
- gh-prs：LIST_QUERY に rollup の件数（`checkRunCountsByState`、`statusContextCountsByState`、`contexts{totalCount}`）。Row に `checkSummary {passed, failed, pending, total}`（2.10）。PR_DETAIL_QUERY に `additions deletions commits{totalCount} mergeStateStatus repository{viewerPermission}`、スレッドのコメントの `diffHunk`、CheckRun の `startedAt completedAt`。PrDetail に `additions, deletions, commitCount, mergeStateStatus, canAdmin(=viewerPermission==="ADMIN")`、thread の `diffHunk`、check の `duration`。新しい関数 `formatDuration(startIso, endIso)`（`32s`、`1m 12s`）、`checkTotals(checks)`、`groupCommitsByDate(commits)`（古い順、`Mon D` の見出し）、`mergeBlockers(status)`（6.4 の警告文の部品）
- gh-issues：LIST_QUERY に `labels(first:1){nodes{name color}} comments{totalCount}`。ISSUE_DETAIL_QUERY に `createdAt`、linked PR の `title state`、`timelineItems(itemTypes:[CONNECTED_EVENT, CROSS_REFERENCED_EVENT])`。parseIssueDetail に `createdAt, linkedPrs[].title/state, events[]`
- 各クエリは controller が実データで読み取り確認する
- [ ] テスト（RED）→ 実装（GREEN）→ `npm test` → commit `feat: デザインに必要なデータと純粋関数を追加`

### Task R2: 共通 UI（両 mod の ui.js、アイコン）

- パネルのヘッダ（2.1：アイコン、タイトル、`Updated {relativeTime} ago`、Refresh、Close ×。Close はパネルを閉じる）。詳細でも出す（4.1 / 12.1）
- タブの件数タグ（2.3）、フィルターの行と Clear（2.4）、チップ（2.5）、浮いたポップオーバー（3.2–3.5：検索欄、All repositories、件数）
- svg アイコン：chevron-down / chevron-left / chevron-right / close / branch / comment / external（形はデザインの svg から）
- [ ] 実装 → check（両 mod）→ my-main で一覧とポップオーバーを撮影し、デザインと並べて確認 → commit `feat: パネルのヘッダとフィルターをデザインどおりにする`

### Task R3: PR 一覧の行（2.6–2.12）
- [ ] 実装 → my-main で 3 タブを撮影して比較 → commit

### Task R4: PR 詳細のヘッダ、タブ、Overview、Merge、スレッド（4.x、5.x、6.x、7.x、10.x）
- [ ] 実装 → my-main で Overview（ADMIN の PR で強制マージのチェックを入れた状態は、一時的な編集で既定オンにして撮影し、元に戻す）、Close の欄を撮影して比較 → commit

### Task R5: Commits と Checks（8.x、9.x）
- [ ] 実装 → 撮影して比較 → commit

### Task R6: Issue 一覧と詳細（11.x、12.x）
- [ ] 実装 → 撮影して比較 → commit

### Task R7: 最終の並べ比べ
- 監査の全 59 項目を 1 行ずつ確認した表を作る（項目番号、直したファイル:行、撮影したファイル）。残りがあれば直す
- [ ] `npm test`、check（両 mod）、秘密情報の grep、ブランチ全体のレビュー

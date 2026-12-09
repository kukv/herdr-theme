# デザインと実装の差分の監査（gh-prs / gh-issues）

作成日：2026-12-09。読み取りのみの監査（読み取り用の GraphQL 確認を除き、何も実行していない）。

## 情報源

- デザイン：ユーザーのデザインキャンバス（公開版とハッシュが一致する写し）の Main.dc.html、Panel.dc.html、IssuePanel.dc.html、canvas.json と各ボード。
- 仕様：`docs/superpowers/specs/2026-12-09-gh-mods-design.md`（決定済み事項）。
- 実装：`mods/gh-prs/{button,list,detail,overview,ui,model,main}.js`、`mods/gh-issues/{button,list,detail,ui,model}.js`。

## 各ボードが Panel / IssuePanel に渡す props

| ボード | props |
|---|---|
| Main | `Panel`（既定：view=list, list=mine）を 1440×892 の画面に埋め込み |
| Panel（PR list: Mine） | 既定値 |
| ListReview | `list="review"` |
| ListAssigned | `list="assigned"` |
| FilterOpen | `menu="owner"` |
| StateFilter | `menu="state"` |
| Overview | `view="detail" tab="overview"` |
| Commits | `view="detail" tab="commits"` |
| Comments | `view="detail" tab="comments"` |
| Checks | `view="detail" tab="checks"` |
| OverviewClose | `view="detail" tab="overview" force=true closing=true` |
| IssuePanel（Issue list: Created） | 既定値 |
| IssueDetail | `IssuePanel view="detail"` |
| IssueFilter | `IssuePanel menu="owner"` |
| Issues.dc.html | 中身は「removed」 |

## キャンバスのメモ（挙動）

- n1：PR と Issue は別の mod。graphite の配色、Changes パネルの寸法（ヘッダ 42px、角丸 10）。gh CLI を使う。**PR ボタンのバッジ = レビュー依頼の件数**。
- n3（PR）：タブは Mine / Assigned / Review requested。フィルターは Owner / Repository / State で、タブの件数はフィルター後の数。**Merge：方法（Squash / Merge / Rebase）を選ぶ。必須チェックやレビューが未達のときはボタンが無効。“Merge without waiting for requirements” にチェックすると強制マージ（管理者のみ）**。Close… を押すとコメント欄が開く。Comments：スレッドは Reply / Resolve、通常コメントは Quote reply。下部に新規コメント欄と Open in browser / Open in worktree。Open in worktree は、既にあればそのスペースへ移動する。
- n2（Issue）：タブは Created / Assigned。フィルターは PR と同じ。詳細はメタ情報、本文、コメント。下部でコメントと Close issue。

## 色の対応（デザインの hex → 一番近い theme() の名前）

graphite の hex はこのマシンの theme ファイルから読めなかったので、意味で対応させた。実装のときに `themes()` で確認すること。

| デザインの hex | 使われ方 | theme() |
|---|---|---|
| #141518 | ウィンドウ、ログの背景、プライマリボタンの文字 | background（ボタン上では solid_foreground） |
| #1b1c20 | パネルのカード | surface |
| #202126 | 状態ボックス、スレッドのヘッダ | raised |
| #17181b | diff hunk の背景 | background |
| #24262b | 行の区切り線、メニューの背景 | border（区切り線）、popover（メニュー） |
| #2a2c31 | パネルの枠、セクションの区切り線 | border |
| #2f3136、#3a3c42 | チップの枠、outline ボタンの枠 | input |
| #4a4d55 | フィルター中のチップの枠 | input（より強く） |
| #25272c、#26282d | 件数の背景（非アクティブ）、アクティブなボタンの背景 | raised / hover |
| #34363c、#2e3036 | 件数の背景（アクティブ）、メニューの選択中 | selected |
| #e4e5e7 | 文字、プライマリボタンの背景 | foreground / solid |
| #d3d4d7、#c9cace | 本文、ラベルの文字 | foreground |
| #a3a5ab | 補助の文字（見出し、ボタンのアイコン、sha） | muted（もっと明るい名前があればそちら） |
| #8b8d94 | 薄い文字 | muted |
| #8ab4f8 | フォーカス、リンク、開いているチップの枠 | accent |
| #6fcf8a | open、成功 | ansi2（または done） |
| #f2777a | 失敗、closed | ansi1 |
| #e5c07b | 保留中、バッジ、強制マージ | ansi3 |
| #b392f0 | merged | ansi5 |
| #1f1a1c | 失敗した check 行の背景 | ansi1 を約 6% の alpha で |

色を薄めたもの（rgba …0.10–0.14）：状態の pill（Open）、check の件数、警告の帯、danger ボタンの背景。いずれも元の色に低い alpha をかけたもの。

---

## 1. タブバーのボタン（Main.dc.html）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 1.1 | ボタンは h28、px10、gap6、角丸 7、13px。アクティブは bg #26282d、文字 #e4e5e7。非アクティブは文字 #a3a5ab | gh-prs/button.js:14-18、gh-issues/button.js:12-16。非アクティブは t.muted、アクティブは t.raised | 一致（非アクティブの色は muted 対 #a3a5ab で、明るさが少し違う） | 任意：同梱の Files/Changes ボタンと同じ色にそろえる |
| 1.2 | PR のアイコン（14px）、ラベル「Pull requests」、バッジは 10.5px、line 15、px5、角丸 full、bg #e5c07b、文字 #141518、weight 600 | button.js:22-25、ui.js:6-9（ansi3 / background） | 一致 | – |
| 1.3 | バッジ = レビュー依頼の件数 | button.js:13、main.js:52-64 | 一致 | – |
| 1.4 | Issues ボタンは丸のアイコン、バッジなし | gh-issues/button.js:20-21 | 一致 | – |
| 1.5 | パネルは右の独立したカード。幅 440、枠 1px #2a2c31、角丸 10、端末のカードとの gap 8、右下の余白 8 | list.js:154 は `v_flex().size_full().bg(t.surface)` だけで、枠も角丸もない | 要確認（レイアウトのコンテナ側で付いているかもしれない） | 枠と角丸を同梱のパネルのコンテナが付けていないなら、ルートに `.rounded(10).border_1().border_color(t.border)` を足す |

B の件数：0（1.5 は要確認）

## 2. PR 一覧（Panel.dc.html、view=list）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 2.1 | ヘッダは 42px、pl14、pr10、gap8。アイコン 16（#a3a5ab）、「Pull requests」（500）、spacer、**「Updated 1m ago」（11px、muted）**、Refresh（28×28）、**Close ×（28×28）** | gh-prs/list.js:30-40。Updated の文字と Close ボタンがない。Repository チップがヘッダに入っている | B | 最終取得時刻を持たせて `Updated {relativeTime} ago` を出す。Close ボタンは `run("layout.hide",{id:"panel"})`（または togglePanelCommands）を呼ぶ。チップはヘッダから外す |
| 2.2 | 一覧のタブ：gap18、px14、h38、12.5px、アクティブは下線 2px（#e4e5e7） | list.js:42-57 | 一致 | – |
| 2.3 | タブの件数は**角丸 4 の四角いタグ**。11px、line 16、px5、**weight は標準**。bg はアクティブ #34363c、非アクティブ #25272c | `pill()` ui.js:6-9 は rounded_full、10.5px、line 15、semibold | B | タブ用のタグを別に作る：`.rounded(4).text_size(11).line_height("16px").px(5)`、太字にしない。色は selected / raised |
| 2.4 | **フィルターは独立した行。タブの下**、padding 8 14、gap 6、下に区切り線 #24262b。チップの右に spacer と「Clear」（12px、muted、フィルター中だけ） | チップがヘッダに入っている（list.js:37）。フィルターの行も Clear もない | B（チップが Repository だけなのは A） | list.js:157 で tabBar の下に行を足す：`h_flex().px(14).py(8).gap(6).border_b_1()` に repoChip、flex_1、`state.repo!==null` のときだけ Clear を置く |
| 2.5 | チップ：h26、px9、gap5、角丸 7、12px。枠は 開いている #8ab4f8 / フィルター中 #4a4d55 / それ以外 #2f3136。フィルター中は bg #26282d。シェブロンは **svg**（10px、stroke 1.8） | list.js:16-28。色の対応は合っている。シェブロンは文字の「▾」 | B（軽微） | chevron-down の svg を足して使う |
| 2.6 | 一覧の行：px14、py11、gap10、下に区切り線 #24262b。アイコン 16。**色は状態ごと（open #6fcf8a、draft #8b8d94）** | list.js:66-72。open は ansi2、draft は t.dim | 一致（draft は dim 対 muted） | 任意：draft を muted にする |
| 2.7 | **1 行目：タイトルだけ**（13px、line 1.4、truncate） | list.js:74-76。draft のとき、タイトルの前に「Draft」の pill が付く | B | Draft の pill を外し、2 行目のバッジに入れる（2.9） |
| 2.8 | **2 行目：`#num · owner/repo` とバッジ**（11.5px、muted） | list.js:77-81 は `owner/repo#num · <時刻> <check の点>` | B | `#${number}`、`·`、repo、バッジ の順にする。時刻と点はここから外す |
| 2.9 | **2 行目のバッジ**（11px、line 16、px6、角丸 4、色を薄めた bg）。Mine のタブでは reviewDecision を出す：Review required / Changes requested（ansi3）、Approved（ansi2）、Draft（muted、bg raised）。Assigned / Review requested のタブでは `by <author>`（muted） | ない。`reviewDecision` と `author` は parseSearchPage（model.js:176-177）で取っているのに描いていない | B | badge(row, tab) を作る。isDraft なら Draft、tab が mine なら REVIEW_REQUIRED/CHANGES_REQUESTED/APPROVED、それ以外は `by ${author}` |
| 2.10 | **右の列**（flex none、column、右寄せ、gap 5、11.5px）：上が**チェックの数値**で色付き（例「✕ 4/5」「● 1/3」「✓ 6/6」、色は 成功 / 失敗 / 保留中）、下が**時刻**（muted） | ない。時刻は 2 行目に、チェックは 7px の点だけ（list.js:60-64, 80-81） | B（**ユーザーの指摘**） | 右に `v_flex().flex_none().items_end().gap(5).text_size(11.5)` の列を足し、`{icon} {passed}/{total}` と relativeTime を出す。そのために LIST_QUERY（model.js:153）の rollup に `contexts{totalCount}` と `checkRunCountsByState{state count}`、`statusContextCountsByState{state count}` を足し、parseSearchPage で `{state, passed, total}` を計算する |
| 2.11 | 相対時刻の単位：`2h`、`1d`、**`1w`、`2w`** | model.js:42-48 は日数（「33d」）で止まる | B（軽微） | 7 日以上なら `${Math.floor(d/7)}w` にする（4 つの model.js すべてで） |
| 2.12 | 0 件：「No pull requests match these filters.」（padding 24 14、12px、muted） | list.js:124 は「No pull requests.」 | B（軽微） | 文言をデザインに合わせる |
| 2.13 | 行の hover はデザインにない | list.js:70 は hover で bg t.hover | 足しただけ（害はない） | そのまま |
| 2.14 | 読み込み中 / gh なし / 未ログイン / エラーの表示はデザインにない | list.js:89-122 | A（仕様の「状態の表示」） | そのまま |
| 2.15 | タブの件数に「+」（取得の上限を超えたとき） | list.js:49 | 足しただけ（仕様の「実装に任せる」範囲） | そのまま |

B の件数：10（2.1、2.3、2.4、2.5、2.7、2.8、2.9、2.10、2.11、2.12。2.5 と 2.11–2.12 は軽微）

## 3. フィルター（FilterOpen / StateFilter のボード）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 3.1 | チップは Owner、Repository、State | Repository だけ | A | – |
| 3.2 | **メニューは浮いたポップオーバー**。absolute、top 122、left 112（repo）、幅 250、bg #24262b、枠 #33353b、角丸 9、shadow `0 12px 28px rgba(0,0,0,.45)`。下の一覧は見えたまま | list.js:142-157 は**本体（タブと一覧）を候補の一覧で置き換える** | B | 本体の上に重ねる絶対配置の要素として描く（`.absolute().top(..).left(..).w(250)`、bg popover、border、rounded 9、shadow）。ルートを `.relative()` にする。gpui に shadow がなければ、枠と popover の bg だけでよい |
| 3.3 | メニューの上に検索欄。h28、枠 #3a3c42、placeholder「Filter repositories…」、下に区切り線 #33353b | ない | B | InputState で候補を絞る |
| 3.4 | 先頭の項目は「**All repositories**」 | list.js:145 は「All」 | B（軽微） | 文言を変える |
| 3.5 | 項目：h30、px8、gap6、角丸 6、12.5px。チェック ✓ の列は 14px。選択中は bg #2e3036。**右に件数**（11px、muted） | list.js:130-140。件数がない | B | 項目ごとに `rows.filter(r=>r.repo===o).length` を（全タブをまとめて）出す |
| 3.6 | Owner を選ぶと repo の候補が絞られる。State の既定は Open | – | A（Owner と State は使わない） | – |

B の件数：4

## 4. PR 詳細のヘッダとタブ（Overview / Commits / Checks のボード）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 4.1 | パネルのヘッダ（42px、「Pull requests」、Updated、Refresh、Close）は**詳細でも残る** | detail.js:492-497 は topBar だけ。パネルのヘッダがない | B | renderDetail で一覧と同じ `header()` を（チップなしで）上に描く |
| 4.2 | 戻る行：h36、px8。ボタンは **svg のシェブロン（14）** と「Pull requests」（12px、#a3a5ab）。右に **repo だけ**（等幅 11.5、muted） | detail.js:244-256 は「←」の文字。右は `repo` と `#num` | B（軽微） | chevron-left の svg を使う。右の `#num` を外す（タイトルの行にあるため） |
| 4.3 | 状態の pill：h20、px8、角丸 full、11.5、500。**bg は状態の色を薄めたもの**（rgba(111,207,138,.14)） | detail.js:267-268 は bg t.raised | B（軽微） | bg を状態の色に約 14% の alpha をかけたものにする |
| 4.4 | 状態の行の右に **`+412`（ansi2）と `−18`（ansi1）**（11.5px） | ない。additions / deletions を取っていない | B | PR_DETAIL_QUERY（model.js:183）に `additions deletions` を足し、parsePrDetail で通して、flex_1 のあとに描く |
| 4.5 | タイトル：16px、600、line 1.45 | detail.js:270 | 一致 | – |
| 4.6 | サブタイトル：「`{author} wants to merge **N commits** into` base `from` head」（12px、muted、ブランチ名は等幅で #c9cace） | detail.js:271-275 には「N commits」がない | B | `commits{totalCount}` を足すか、取得済みの commits の数を使う |
| 4.7 | 詳細のタブ：Overview、Commits **「5」**、Comments「4」、Checks **「4/5」**。失敗があるときの checks の件数は赤（bg rgba(242,119,122,.14)、文字 #f2777a）。タブの見た目は一覧のタブと同じ | detail.js:278-290 はラベルだけで件数がない | B（Comments のタブがないのは A） | Commits の件数と Checks の `passed/total` を足す。失敗があれば ansi1 の色合いにし、ほかは 2.3 のタグにする |

B の件数：6

## 5. PR の Overview（Overview のボード、仕様の順番）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 5.1 | 並び：状態ボックス、Description、Reviewers、ラベル、Merge（そのあとに、仕様で決めたスレッドと Conversation） | overview.js:227-237 | A / 一致 | – |
| 5.2 | 状態ボックス：角丸 8、枠 #2a2c31、bg #202126、行は h36、px12、gap10。アイコンは 14 幅。文言は「1 failing check」と失敗した check 名、「Review required」と「1 of 2 approved」、「No conflicts with main」 | overview.js:23-59 | 一致 | –（ただし実機では、reviewDecision が null のときに「No review required」と「0 of 1 approved」が並ぶ。理屈が合わないので、review が none のときは「of」を出さない） |
| 5.3 | Description の見出し（12px、#a3a5ab、500）と本文（line 1.7、#d3d4d7） | overview.js:232、markdown は 13px / line 21px | 一致 | – |
| 5.4 | Reviewers：アバターは 20px、**ユーザーごとに色を付けた丸**、名前、状態（12px、Approved は ansi2、Pending は muted） | overview.js:76-83。アバターの bg はすべて t.raised | B（軽微） | ログイン名のハッシュで、落ち着いた色の小さなパレットから選ぶ |
| 5.5 | **ラベルは見出しなし**で pill を並べる（11.5px、px8、py2、角丸 full、枠 #3a3c42、文字 #c9cace、**色の点なし**） | overview.js:84-89 は「Labels」の見出しを付け、色の点も付ける | B（軽微） | 見出しと色の点を外す |

B の件数：2

## 6. Merge、Close、強制マージ（OverviewClose のボード、force=true、closing=true）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 6.1 | 枠：角丸 8、枠 #2a2c31、p12、gap10、背景なし | overview.js:111 | 一致 | – |
| 6.2 | **見出しの行**：左に「Merge」、**右に Method のドロップダウンボタン**（h26、px9、角丸 7、枠 #2f3136、12px。「Method」は muted、値、シェブロン） | overview.js:112-122 は見出しの下に**セグメント**（方法ごとのボタン）を置く | B（方法をリポジトリで許可されたものに絞るのは A） | 見出しを `justify_between` の行にし、右に「Method {label} ⌄」のボタンを置く。クリックで、許可された方法だけの小さなポップオーバー（3.2 と同じ書き方）を開く |
| 6.3 | **チェックボックスは常に出す**（デザインの props `force` で切り替えるだけ。メモでは「管理者のみ」）。ラベルは「Merge without waiting for requirements」（12.5px、line 1.5）。**その下に「Bypass branch rules (admin only)」**（11.5px、muted）。accent は #e5c07b | overview.js:123-130 は `pr.canAdmin`（= `viewerCanMergeAsAdmin`）が true のときだけ。ラベルは「…requirements (--admin)」で、下の行がない | B（**ユーザーの指摘**。仕様では admin だけに出すのは A なので、直すのは判定の項目と文言） | 判定を `repository.viewerPermission === "ADMIN"` に変える（下の分析を参照）。ラベルからは「(--admin)」を外し、muted の 2 行目「Bypass branch rules (admin only)」を足す。チェック時の色は ansi3 のまま |
| 6.4 | **チェック中の警告の帯**：「The failing check and the missing review will be skipped.」（11.5px、ansi3、bg ansi3 の 10%、px8、py6、角丸 6）。文言は、実際に満たしていない条件から作る | ない | B | `d.admin` のとき、status から文言を作って描く（失敗している check、足りないレビュー、コンフリクト） |
| 6.5 | **条件を満たしていないときは Merge ボタンを無効にする**（bg #26282d、文字 muted、cursor default）。**強制のときはボタンを ansi3 の色にする**（bg #e5c07b、文字 #141518）。満たしているときは通常のプライマリ | overview.js:132-133 は busy でない限り常にプライマリで有効。条件を見ていない | B | `mergeStateStatus` を取得する。`blocked = mergeStateStatus ∉ {CLEAN, HAS_HOOKS, UNSTABLE}`（または状態ボックスで、checks が failing/pending、review が required/changes、conflicting のどれか）。blocked で `!d.admin` なら無効のスタイルにする。`d.admin` なら ansi3 の bg、文字は background |
| 6.6 | Merge ボタンの文言は「Squash and merge」 | MERGE_LABELS（overview.js:11）に Squash and merge / Create a merge commit / Rebase and merge | 一致（ほかの方法の文言は足しただけ） | – |
| 6.7 | 「Close…」は outline（h32、px14、角丸 8、枠 #3a3c42） | ui.js の button は px12、角丸 7 | B（ごく軽微） | button() で 32 の高さのときは px 14 / 角丸 8 を使えるようにする |
| 6.8 | Close の欄：区切り線、「Comment (optional)」（12px、#a3a5ab）、textarea は**高さ 60**、placeholder「Why is this being closed?」、フォーカス時の枠は accent。右寄せで Cancel（ghost）と **Close pull request**（枠は ansi1 の 50%、**bg は ansi1 の 10%**、文字 ansi1） | overview.js:137-147。danger ボタン（ui.js:18）は枠が ansi1 全体で、bg の色がない | B（軽微） | danger の見た目に色を薄めた bg と、alpha をかけた枠を足す |
| 6.9 | 2 回クリックで確定（Confirm merge / Confirm close） | detail.js:221-232 | A（仕様） | – |
| 6.10 | Draft の PR では Merge を出さず、メモを出す | overview.js:113-114 | 足しただけ（理にかなう） | そのまま |

B の件数：6（6.2、6.3、6.4、6.5、6.7、6.8）

### 強制マージの判定の分析

- デザイン：チェックボックスは Merge の欄に常にある。2 行目の文字とメモ n3 に「管理者のみ」とある。チェックすると Merge ボタンが ansi3 の色になって有効になり、警告の帯が出る。
- 仕様（決定済み事項）：「admin のときだけ強制マージ（`--admin`）を出す」。これはユーザーの決定（A）。そのうえで、実装する側が「判定の細部（こちらで決めたこと）」で「admin」を **`viewerCanMergeAsAdmin`** と解釈した。この解釈はユーザーの決定ではない。
- 確認した事実（このマシンで読み取り専用の GraphQL を実行し、件数だけを見た）：
  - Mine のタブの open な PR 5 件：すべて `repository.viewerPermission = ADMIN` で `viewerCanAdminister = true`。**`viewerCanMergeAsAdmin` は 5 件すべて false**（mergeStateStatus は BLOCKED が 3 件、CLEAN が 2 件。従来のブランチ保護ルールはなし）。
  - Review requested のタブの PR 40 件：すべて ADMIN で、**`viewerCanMergeAsAdmin` はすべて false**。39 件は BLOCKED。
  - つまり、リポジトリの管理者で、マージがブロックされている（おそらく rulesets による）場合でも、`viewerCanMergeAsAdmin` は false になる。この項目は、従来のブランチ保護ルールを迂回できるときにだけ true になるようだ。そのため、今の判定では**ユーザーにチェックボックスが一度も出ない**。これがユーザーの「強制マージのチェックボックスが出ない」という不満の原因。
- 推奨：判定を **`repository.viewerPermission == "ADMIN"`**（または `viewerCanAdminister`）にする。PR_DETAIL_QUERY の `repository{…}` にこの項目を足し、parsePrDetail で `canAdmin = r.viewerPermission === "ADMIN"` にする。仕様の言葉（「admin のとき」）とデザインの文字（「admin only」）にそのまま合う。rulesets の迂回を許していない管理者の場合、`gh pr merge --admin` は失敗するが、そのエラーは既存の opError の帯に出る。そのため、実際に迂回できるかどうかで隠す必要はない。
- 読み取り専用のチェックで区別できるか：**できる**。上の 1 回の検索クエリ（`viewerCanMergeAsAdmin`、`repository{viewerPermission}`、`mergeStateStatus`）で、両者が実際のデータで食い違っていることが分かった。テストの fixture として固定しておくべき組み合わせは、ADMIN、canMergeAsAdmin=false、BLOCKED。
- 関連：6.5 のために `mergeStateStatus` も PR_DETAIL_QUERY に足す。

## 7. レビュースレッドと Conversation（Comments のボード。仕様で Overview に移した）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 7.1 | 置き場所：Comments のタブ | Overview の Merge の下 | A | – |
| 7.2 | 「Review threads」の見出し、スレッドの枠（角丸 8、枠 border）、**path:line のヘッダ**（等幅 11、#a3a5ab、bg #202126） | overview.js:178-180 | 一致 | – |
| 7.3 | **diff hunk の抜粋**：ヘッダの下に、コードの行を等幅 11、line 1.6、bg #17181b、文字 #c9cace で出す | ない | B | reviewThreads の最初のコメントに `diffHunk` を足す（または thread の `comments{diffHunk}`）。最後の 3〜4 行を `.bg(t.background).font_family(mono)` で描く |
| 7.4 | コメント：アバター 20（ユーザーごとの色）、名前（500）と「· 3h」（muted）、本文（line 1.6、#d3d4d7） | overview.js:150-160 | 一致（アバターの色は 5.4 と同じ） | – |
| 7.5 | 返信の行は pl28。入力欄は h30 で角丸 7、**Reply は solid のボタン**、その下に「Resolve conversation」（ghost、h24） | overview.js:183-191 | 一致 | – |
| 7.6 | **解決済みのスレッドは 1 件ずつ折りたたんだ行**にする：h34、枠、角丸 8、シェブロンの svg、**path:line（等幅 11）**、spacer、「Resolved · N」（N はコメントの数） | overview.js:202-209 はまとめて 1 つの切り替え「▸ N resolved」にしている | B | 解決済みのスレッドを 1 件ずつ折りたたみの行にする（path:line と「Resolved · {comments.length}」）。クリックでそのスレッドだけを開く。開閉の状態はスレッドの id で持つ |
| 7.7 | 「Conversation」の見出し（pt6）、コメントと Quote reply（ghost、12px、muted） | overview.js:212-224 | 一致 | – |

B の件数：2

## 8. Commits（Commits のボード）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 8.1 | **日付ごとの見出し**（「Dec 8」、11.5px、muted、pb6） | detail.js:322-335 にはない | B | committedAt のローカルの日付でまとめ、`Mon D` の見出しを出す |
| 8.2 | **並びは古いものが上**（5h、5h、4h、3h、2h） | detail.js:321,327 で逆順にしている（新しいものが上） | B | `.reverse()` を外す |
| 8.3 | 行：7px の丸（枠 1.5 muted、mt6）、本文（line 1.5、**折り返す**）、「author · time」（11.5、muted）、sha（等幅 11.5、**#a3a5ab**、pt2） | detail.js:328-334 は本文を truncate する。sha は muted | B（軽微） | truncate を外して `line_height` を約 19.5px にする。sha の色をもう少し明るくする |

B の件数：3

## 9. Checks（Checks のボード）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 9.1 | **まとめの行**：左に「**4 passed**（ansi2）· **1 failed**（ansi1）」（12px、#a3a5ab）、右に「Re-run failed jobs」（h26、px10、角丸 6、枠 #3a3c42） | detail.js:445-448 は、失敗があるときに右寄せのボタンだけを出す。まとめの文字がない | B | 状態ごとに数え、flex_1 の文字（「N passed · N failed」と、あれば「· N pending」）を左に、ボタン（失敗があるときだけ）を右に置く |
| 9.2 | 行：h36、px12、gap10、アイコン、名前、**右に所要時間**（「32s」「1m 12s」、11.5、muted） | detail.js:409-429 に所要時間がない | B | CheckRun の `startedAt completedAt` を取得し、`1m 12s` の形にする |
| 9.3 | 並びは GitHub の順（失敗が中ほどにある） | detail.js:431-435 で失敗を上に並べ替える | B（軽微。仕様には書いていない） | 並べ替えをやめる（または残すかをユーザーに聞く） |
| 9.4 | 失敗した行のブロックは **bg #1f1a1c**（赤み） | detail.js:424 は bg t.raised | B（軽微） | ansi1 に約 6% の alpha をかけた bg にする |
| 9.5 | 開閉は**シェブロンの svg**（12、muted）。開いたときは下向き | detail.js:427 は「▸/▾」の文字 | B（軽微） | chevron の svg を使う |
| 9.6 | ログの箱：mx12、mb10、px10、py8、角丸 6、**bg #141518（background）**、等幅 **11px**、line 1.65 | detail.js:400-402 は bg t.surface、11.5px、line 16px | B（軽微） | bg を t.background、11px、line_height を約 18px にする |
| 9.7 | ログの下に **「View full log in browser ↗」**（12px、accent、pb10） | ない | B | check.url（detailsUrl）を openUrl で開くリンクを足す |
| 9.8 | 外部の StatusContext は Details のリンクだけ | detail.js:415-420 | A（仕様） | – |

B の件数：7

## 10. 詳細の下部（PR）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 10.1 | コメントの行は Comments のタブだけ | Overview のときに出す（detail.js:477） | A（Comments を Overview にまとめたため） | – |
| 10.2 | コメントの入力は **1 行の input、h32**、枠 #2a2c31（border）、placeholder「Leave a comment…」。**Comment は outline**（h32、px14） | detail.js:463-467 は 2 行の Textarea で、枠は input | B（軽微） | 1 行のときと同じ高さに見えるよう、Textarea の rows を 1 にするか h32 にする（複数行の入力は残してよい）。枠を t.border にする |
| 10.3 | ボタンの行：p10。**ほかのタブでは上に区切り線**（footerBorder）。Open in browser（outline、flex 1、h32、角丸 8）、Open in worktree（solid、**ブランチのアイコン**：丸 (4,4)(12,6) と曲線） | detail.js:478-488 は区切り線がない。アイコンは pr.svg | B（軽微） | コメントの行がないとき（Commits / Checks）に border_t を足す。`branch.svg` をデザインの形で作る |
| 10.4 | Open in worktree の流れ | detail.js:157-202 | A（仕様） | – |
| 10.5 | 操作のエラーの帯（ansi1） | detail.js:475-476 | 足しただけ（仕様） | – |

B の件数：2

## 11. Issue 一覧（IssuePanel.dc.html、view=list）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 11.1 | ヘッダに Updated、Refresh、Close × | gh-issues/list.js:30-40（Updated も Close もなく、チップがある） | B | 2.1 と同じ |
| 11.2 | タブ Created / Assigned と、件数のタグ（角丸 4、11px） | list.js:42-58 は pill を使う | B | 2.3 と同じ |
| 11.3 | タブの下にフィルターの行と Clear。ポップオーバー、検索、「All repositories」、件数 | ヘッダのチップ。本体を置き換える | B | 2.4、3.2–3.5 と同じ |
| 11.4 | アイコン：open は ansi2 の丸（closed は ansi5 のチェック付きの丸） | list.js:66 | 一致（closed は出さないので A） | – |
| 11.5 | 1 行目：タイトルだけ | list.js:68 | 一致 | – |
| 11.6 | **2 行目：`#num · owner/repo` と、最初のラベルのタグ**（11px、角丸 4、ラベルの色の文字と、その色を薄めた bg） | list.js:69-72 は `owner/repo#num · <時刻>`。ラベルがない | B | 並びを `#num`、·、repo、ラベルのタグ にする。LIST_QUERY（gh-issues/model.js:152）に `labels(first:1){nodes{name color}}` を足す。タグの文字は `#color`、bg はその約 12% の alpha |
| 11.7 | **右の列：コメントの吹き出しアイコン（12）と件数、その下に時刻**（11.5、muted） | ない。時刻は 2 行目 | B | `comments{totalCount}` を足し、PR と同じ右の列を作る（吹き出しの svg：`M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z`） |
| 11.8 | 0 件：「No issues match these filters.」 | list.js:115 は「No issues.」 | B（軽微） | 文言を合わせる |
| 11.9 | 相対時刻の 1w / 2w | model.js の relativeTime | B（軽微） | 2.11 と同じ |

B の件数：7

## 12. Issue 詳細（IssueDetail のボード）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 12.1 | パネルのヘッダは詳細でも残る | detail.js:318-323 は topBar だけ | B | 4.1 と同じ |
| 12.2 | 戻る行：シェブロンの svg と「Issues」。右に **repo（等幅）と、外部リンクのアイコンボタン（28×28、ブラウザで開く）** | detail.js:130-142 は「←」と、repo と `#num`。アイコンボタンがない | B | `#num` を外し、外部リンクの svg のボタン（openUrl(issue.url)）を足す |
| 12.3 | 状態の pill の bg を色で薄める | detail.js:150-151 は bg raised | B（軽微） | 4.3 と同じ |
| 12.4 | サブタイトル：「`{author} opened this {time} ago · {n} comments`」 | detail.js:154-155 は「opened this · n comments」で、**時刻がない** | B | ISSUE_DETAIL_QUERY に `createdAt` を足し、`${relativeTime} ago` を入れる |
| 12.5 | メタの格子：ラベルの列 96px、row-gap 10、12.5px。Assignees のアバターは **18px**（9.5px の文字） | detail.js:201-233 は w84 と gap12（約 96）、アバターは 20 | B（ごく軽微） | 担当者のアバターを 18 にする |
| 12.6 | Labels の値は**色付きのタグ**（2.9 / 11.6 と同じ。角丸 4、色の文字、色を薄めた bg） | detail.js:215-220 は、枠と色の点を付けた中立の pill | B（軽微） | 色付きのタグにする |
| 12.7 | Linked PR：**PR のアイコン（13、ansi2）と `#142 <PR のタイトル>`** | detail.js:222-227 は `#N ↗`（ansi2 の文字）で、タイトルとアイコンがない | B | closedByPullRequestsReferences に `title state` を足し、アイコン、#N、タイトルを描く。クリックで開く動作は残す |
| 12.8 | 値がないとき：デザインにない | 「None」（dim） | 足しただけ | そのまま |
| 12.9 | Description の見出しと本文 | detail.js:329 | 一致 | – |
| 12.10 | Comments の見出しとコメント（Quote reply はデザインにないが、仕様にある） | detail.js:235-255 | A | – |
| 12.11 | **タイムラインの出来事**の行：「↗ {user} linked #142 · 1h」（12px、muted、20px のアイコン列） | ない | B（軽微） | 任意：`timelineItems(itemTypes:[CONNECTED_EVENT, CROSS_REFERENCED_EVENT])` を取得して、1 行の出来事として出す |
| 12.12 | **下部は 1 行**（p10、上に区切り線）：入力欄（h32）、**Close issue**（outline、px12）、**Comment**（solid、px14）。**Open in browser のボタンはない**（12.2 のアイコンに移っている） | detail.js:297-315 は 2 行。コメントの行（Textarea と Comment）の下に、Open in browser と Close issue の行がある | B | 1 行にまとめる：`[Textarea flex_1 | Close issue (outline) | Comment (primary)]`。Open in browser のボタンを外す（12.2）。Close issue は今のように、上にコメント付きの closeBox を開く（仕様のコメント付きの Close。2 回クリックで確定） |

B の件数：10

## 13. 全体に関わること（タイポグラフィと状態）

| # | デザイン | 実装 | 区分 | 戻し方 |
|---|---|---|---|---|
| 13.1 | フォント Geist / Noto Sans JP 13px。等幅は Geist Mono | settings().font_family を等幅に使う | A（仕様の制約） | – |
| 13.2 | hover の状態はデザインにない（cursor だけ） | 行、ボタン、メニューの項目に hover を付けた | 足しただけ | そのまま |
| 13.3 | デザインのアイコンは svg（シェブロン 下 / 左、閉じる ×、ブランチ、吹き出し、外部リンク） | 「▾ ▸ ← ↗」の文字を使っている | B（軽微。上の各項目に含めて数えた） | 小さな svg ファイルを足す（形はデザインから。ユーザー自身のデザインなので、仕様の Ruling G と同じ扱いで問題ない） |

---

## B の件数（画面ごと）

| 画面 | B |
|---|---|
| タブバーのボタン | 0（パネルのカードの枠と角丸は要確認） |
| PR 一覧 | 10 |
| フィルター | 4 |
| PR 詳細のヘッダとタブ | 6 |
| Overview の中身 | 2 |
| Merge、Close、強制マージ | 6 |
| スレッドと Conversation | 2 |
| Commits | 3 |
| Checks | 7 |
| 下部（PR） | 2 |
| Issue 一覧 | 7 |
| Issue 詳細（下部を含む） | 10 |
| **合計** | **59** |

## 目立つ B の上位 10 件

1. 強制マージのチェックボックスが出ない：判定が `viewerCanMergeAsAdmin` で、ユーザーのリポジトリではいつも false（6.3）
2. PR 一覧の行：チェックの数値（✕ 4/5）と時刻が、右の列ではなく 2 行目の左にある（2.8、2.10）
3. PR 一覧の 2 行目にレビュー状態や作成者のバッジがない。Draft の pill がタイトルの前に移っている（2.7、2.9）
4. Merge ボタンが条件未達でも無効にならず、強制のときの黄色の見た目も警告の帯もない（6.4、6.5）
5. Repository のフィルターがタブの下の行ではなくヘッダにあり、開くとポップオーバーではなく一覧を置き換える（検索も件数も Clear もない）（2.4、3.2–3.5）
6. Merge の方法が、見出しの横の「Method ▾」ドロップダウンではなくセグメントになっている（6.2）
7. Issue 一覧の行：ラベルのタグ、コメント数、右の時刻の列がない（11.6、11.7）
8. Issue 詳細の下部が 2 行になり、Open in browser のボタンが増え、上部の外部リンクのアイコンがない（12.2、12.12）
9. パネルのヘッダに「Updated … ago」と Close × がない。詳細ではヘッダそのものがない（2.1、4.1）
10. 詳細のタブに件数がない（Commits の N、Checks の 4/5 と赤）。+/− の行数と「N commits」がない（4.4、4.6、4.7）。Checks にまとめの行、所要時間、「View full log」のリンクがない（9.1、9.2、9.7）

## データを足す必要があるもの（GraphQL、すべて読み取り）

- PR 一覧：rollup の `contexts{totalCount}`、`checkRunCountsByState{state count}`、`statusContextCountsByState{state count}`
- PR 詳細：`additions deletions`、`commits{totalCount}`、`mergeStateStatus`、`repository{viewerPermission}`、スレッドのコメントの `diffHunk`、CheckRun の `startedAt completedAt`
- Issue 一覧：`labels(first:1){nodes{name color}}`、`comments{totalCount}`
- Issue 詳細：`createdAt`、closedByPullRequestsReferences の `title`、任意で timelineItems

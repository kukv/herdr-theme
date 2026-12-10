// タブの表示に使う純粋なロジック。herdr / gpui-kit には依存しない。

// 名前を付けたタブはその名前、そうでなければ先頭ペインのプログラム名、それも無ければ番号。
export function tabLabel(tab, lead) {
  if (tab.named) return tab.name;
  return lead?.program?.name || tab.name;
}

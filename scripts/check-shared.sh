#!/bin/sh
# gh-prs と gh-issues で複製している共通部が一致していることを確かめる。
cd "$(dirname "$0")/.." || exit 1

status=0

for f in gh.js ui.js refresh.svg chevron-down.svg chevron-left.svg close.svg; do
  if ! cmp -s "mods/gh-prs/$f" "mods/gh-issues/$f"; then
    echo "check-shared: $f differs between mods/gh-prs and mods/gh-issues" >&2
    status=1
  fi
done

tmp=$(mktemp -d) || exit 1
trap 'rm -rf "$tmp"' EXIT
for mod in gh-prs gh-issues; do
  sed -n '/^\/\/ --- shared ---$/,/^\/\/ --- end shared ---$/p' "mods/$mod/model.js" > "$tmp/$mod.txt"
done
if [ ! -s "$tmp/gh-prs.txt" ] || ! diff "$tmp/gh-prs.txt" "$tmp/gh-issues.txt" > "$tmp/diff.txt"; then
  echo "check-shared: shared section of model.js differs between mods/gh-prs and mods/gh-issues" >&2
  cat "$tmp/diff.txt" >&2
  status=1
fi

# workbench は PR のバッジの件数を自分で取るため、gh-prs の gh.js と model.js の一部を写している（mod の外は import できない）。
if ! sed 's#"./model.js"#"./gh-model.js"#' mods/gh-prs/gh.js | cmp -s - mods/workbench/gh.js; then
  echo "check-shared: mods/workbench/gh.js differs from mods/gh-prs/gh.js" >&2
  status=1
fi
# 名前の宣言から、1 行で終わる const ならその行まで、関数なら行頭の } まで。
extract() {
  awk -v n="$1" '
    !on && $0 ~ ("^export (function|const) " n "[ (]") { on = 1; print; if ($0 ~ /;$/) exit; next }
    on { print; if ($0 ~ /^}/) exit }
  ' "$2"
}
for name in ghCandidates classifyGhError graphqlArgs DEFAULT_EXCLUDE excludeQualifiers searchQuery COUNT_QUERY; do
  extract "$name" mods/gh-prs/model.js > "$tmp/prs.txt"
  extract "$name" mods/workbench/gh-model.js > "$tmp/wb.txt"
  if [ ! -s "$tmp/prs.txt" ] || ! diff "$tmp/prs.txt" "$tmp/wb.txt" > "$tmp/diff.txt"; then
    echo "check-shared: $name differs between mods/gh-prs/model.js and mods/workbench/gh-model.js" >&2
    cat "$tmp/diff.txt" >&2
    status=1
  fi
done

exit $status

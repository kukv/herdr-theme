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

exit $status

#!/bin/sh
# SPDX-License-Identifier: MPL-2.0
#
# Adds this unpacked Hune to the current user's desktop: an applications menu
# entry, its icon and the `hune` command (~/.local/bin). No sudo, nothing
# outside the home folder, and the profile (~/.hune) is never touched. A file
# this script did not create is left as it is. uninstall.sh undoes it.
set -eu

id=app.hunebrowser.Hune
dir=$(dirname -- "$(readlink -f -- "$0")")
data=${XDG_DATA_HOME:-$HOME/.local/share}
# What was created, one "stamp<tab>path" line each.
receipt=$data/$id.installed
tab=$(printf '\t')

case $dir in
  *[\"\`\$\\%]*)
    echo "Move Hune to a folder without \" \` \$ \\ or % in its path: $dir" >&2
    exit 1
    ;;
esac
[ -x "$dir/hune" ] || { echo "hune not found in $dir" >&2; exit 1; }

stamp() {
  if [ -L "$1" ]; then
    printf 'link:%s' "$(readlink -- "$1")"
  elif [ -f "$1" ]; then
    cksum <"$1"
  else
    echo other
  fi
}

# Whether the path is still what an earlier run made.
ours() {
  [ -f "$receipt" ] && grep -qxF -- "$(stamp "$1")$tab$1" "$receipt"
}

mkdir -p "$data/applications" "$HOME/.local/bin"
entry=$(mktemp)
tmp=
trap 'rm -f "$entry" ${tmp:+"$tmp"}' EXIT

# Written down before the file is there, so that a run cut short leaves
# nothing that neither this script nor uninstall.sh would touch.
record() {
  grep -qxF -- "$1$tab$2" "$receipt" 2>/dev/null ||
    printf '%s\t%s\n' "$1" "$2" >>"$receipt"
}

# put <path> link <target> | put <path> file (content on standard input)
put() {
  if { [ -e "$1" ] || [ -L "$1" ]; } && ! ours "$1"; then
    echo "kept: $1 (not made by this script)"
    return 0
  fi
  if [ "$2" = link ]; then
    record "link:$3" "$1"
    rm -f -- "$1"
    ln -s -- "$3" "$1"
  else
    tmp=$(mktemp "$1.XXXXXX")
    cat >"$tmp"
    chmod 644 "$tmp"
    record "$(stamp "$tmp")" "$1"
    mv -f -- "$tmp" "$1"
    tmp=
  fi
}

# The package's desktop entry, its commands pointed at this folder. Quoted only
# if it must be: GIO takes the quotes as part of the program's name when Gecko
# looks for the entry of the default browser.
case $dir in
  *[[:space:]\'\<\>\~\|\&\;\*\?\#\(\)]*) command="\"$dir/hune\"" ;;
  *) command=$dir/hune ;;
esac
while IFS= read -r line; do
  case $line in
    "Exec=hune "*)
      printf 'Exec=%s %s\n' "$command" "${line#Exec=hune }"
      ;;
    *) printf '%s\n' "$line" ;;
  esac
done <"$dir/$id.desktop" >"$entry"
put "$data/applications/$id.desktop" file <"$entry"

for icon in "$dir"/browser/chrome/icons/default/default*.png; do
  size=${icon##*/default}
  size=${size%.png}
  mkdir -p "$data/icons/hicolor/${size}x$size/apps"
  put "$data/icons/hicolor/${size}x$size/apps/$id.png" file <"$icon"
done

put "$HOME/.local/bin/hune" link "$dir/hune"

echo "Hune is in the applications menu. Remove it with $dir/uninstall.sh"

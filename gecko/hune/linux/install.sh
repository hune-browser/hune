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
[ -x "$dir/hune-bin" ] || { echo "hune-bin not found in $dir" >&2; exit 1; }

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
made=$(mktemp)
trap 'rm -f "$made" "$made.file"' EXIT

# put <path> link <target> | put <path> file (content on standard input)
put() {
  if [ -e "$1" ] || [ -L "$1" ]; then
    if ! ours "$1"; then
      echo "kept: $1 (not made by this script)"
      return 0
    fi
    rm -f -- "$1"
  fi
  if [ "$2" = link ]; then
    ln -s -- "$3" "$1"
  else
    cat >"$1"
  fi
  printf '%s\t%s\n' "$(stamp "$1")" "$1" >>"$made"
}

# The package's desktop entry, its commands pointed at this folder.
while IFS= read -r line; do
  case $line in
    "Exec=hune "*)
      printf 'Exec="%s/hune-bin" --name %s --class %s %s\n' \
        "$dir" "$id" "$id" "${line#Exec=hune }"
      ;;
    *) printf '%s\n' "$line" ;;
  esac
done <"$dir/$id.desktop" >"$made.file"
put "$data/applications/$id.desktop" file <"$made.file"

for icon in "$dir"/browser/chrome/icons/default/default*.png; do
  size=${icon##*/default}
  size=${size%.png}
  mkdir -p "$data/icons/hicolor/${size}x$size/apps"
  put "$data/icons/hicolor/${size}x$size/apps/$id.png" file <"$icon"
done

put "$HOME/.local/bin/hune" link "$dir/hune-bin"

cp -- "$made" "$receipt"
echo "Hune is in the applications menu. Remove it with $dir/uninstall.sh"

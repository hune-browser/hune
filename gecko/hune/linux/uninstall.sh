#!/bin/sh
# SPDX-License-Identifier: MPL-2.0
#
# Removes what install.sh added for the current user, and only that: a file
# changed or replaced since is kept. Hune's folder and the profile (~/.hune)
# stay.
set -eu

data=${XDG_DATA_HOME:-$HOME/.local/share}
receipt=$data/app.hunebrowser.Hune.installed
tab=$(printf '\t')

[ -f "$receipt" ] || { echo "Nothing to remove: install.sh did not run here."; exit 0; }

stamp() {
  if [ -L "$1" ]; then
    printf 'link:%s' "$(readlink -- "$1")"
  elif [ -f "$1" ]; then
    cksum <"$1"
  else
    echo other
  fi
}

# A path may have several lines (several installs): any of them will do.
while IFS="$tab" read -r made path; do
  [ -e "$path" ] || [ -L "$path" ] || continue
  if [ "$(stamp "$path")" = "$made" ]; then
    rm -f -- "$path"
  fi
done <"$receipt"
cut -f2- "$receipt" | sort -u | while IFS= read -r path; do
  if [ -e "$path" ] || [ -L "$path" ]; then
    echo "kept: $path (changed since install.sh)"
  fi
done
rm -f -- "$receipt"
echo "Removed. Your profile (~/.hune) and Hune's folder are still there."

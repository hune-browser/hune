#!/bin/sh
# SPDX-License-Identifier: MPL-2.0
#
# Hune's command inside the Flatpak (/app/bin/hune).
#
# --name and --class give the windows the application id, so the desktop
# shows Hune's icon and name from app.hunebrowser.Hune.desktop (Wayland app
# id, X11 WM_CLASS). TMPDIR: /tmp is private to each sandbox instance, so
# files handed to other programs (a download opened from the panel) go to
# the application's cache folder, which the host can read.

TMPDIR="${XDG_CACHE_HOME:-$HOME/.cache}/tmp"
export TMPDIR
mkdir -p "$TMPDIR"

exec /app/lib/hune/hune-bin --name app.hunebrowser.Hune --class app.hunebrowser.Hune "$@"

# SPDX-License-Identifier: MPL-2.0
#
# Renders the app icon (icon-small.svg for 16 to 32 px, icon.svg above) and
# the private browsing icon (icon-private-small.svg, icon-private.svg) to
# hune/branding/icons/ (iconNN.png, hune.ico) and hune/branding/icons/private/
# (iconNN.png, private.ico), with a headless Chromium and Pillow:
#
#   python -I hune/branding/render-icons.py [path to chrome.exe]
#
# The mark takes 56 to 62 % of the tile (hune/icon_test.ts checks it).

import os
import subprocess
import sys
import tempfile

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SIZES = (16, 24, 32, 48, 64, 128, 256)
CHROME = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    os.environ.get("LOCALAPPDATA", ""), "ms-playwright", "chromium-1255", "chrome-win64", "chrome.exe")


def render(small: str, large: str, out: str, ico: str) -> None:
    os.makedirs(out, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for s in SIZES:
            svg = open(os.path.join(HERE, small if s <= 32 else large), encoding="utf8").read()
            svg = svg.replace('width="256" height="256"', f'width="{s}" height="{s}"', 1)
            page = os.path.join(tmp, f"p{s}.html")
            shot = os.path.join(tmp, f"i{s}.png")
            with open(page, "w", encoding="utf8") as f:
                f.write(f"<html><body style='margin:0;background:transparent'>{svg}</body></html>")
            subprocess.run([CHROME, "--headless", "--disable-gpu", "--hide-scrollbars",
                            "--default-background-color=00000000", "--force-device-scale-factor=1",
                            "--window-size=600,600", f"--screenshot={shot}", "file:///" + page.replace("\\", "/")],
                           check=True, capture_output=True)
            Image.open(shot).convert("RGBA").crop((0, 0, s, s)).save(os.path.join(out, f"icon{s}.png"))
    Image.open(os.path.join(out, "icon256.png")).save(ico, sizes=[(s, s) for s in SIZES])


render("icon-small.svg", "icon.svg", os.path.join(HERE, "icons"), os.path.join(HERE, "icons", "hune.ico"))
render("icon-private-small.svg", "icon-private.svg", os.path.join(HERE, "icons", "private"),
       os.path.join(HERE, "icons", "private", "private.ico"))

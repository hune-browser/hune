# SPDX-License-Identifier: MPL-2.0
#
# Renders the two document icons Explorer shows for the files Hune opens, a
# PDF page and an HTML page, to hune/branding/icons/documents/ (pdf.ico,
# html.ico and their PNGs), with a headless Chromium and Pillow:
#
#   python -I hune/branding/render-documents.py [path to chrome.exe]
#
# One drawing per pixel size (design/refonte, #153): a light page with a
# folded corner and an ink outline, a band in the colour of the type (PDF
# sunset orange, HTML sage). Under 48 px there is no text and no mark and
# the outline gets thicker, so it stays a page at 16 px; from 48 px the band
# says PDF or HTML and the mark of Hune sits at the bottom right. The mark is
# the one of mark-ink.svg.

import os
import re
import subprocess
import sys
import tempfile

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SIZES = (16, 24, 32, 48, 64, 128, 256)
CHROME = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    os.environ.get("LOCALAPPDATA", ""), "ms-playwright", "chromium-1255", "chrome-win64", "chrome.exe")
FONT = os.path.join(HERE, "..", "chrome", "fonts", "RedHatDisplay.ttf")
TYPES = {"pdf": ("PDF", "#C0602C", 40), "html": ("HTML", "#5E6B45", 34)}
PAGE = "M60 16h104l44 44v164a20 20 0 0 1-20 20H60a20 20 0 0 1-20-20V36a20 20 0 0 1 20-20z"
FOLD = "M164 16v32a12 12 0 0 0 12 12h32"
INK = "#2B2118"


def mark_paths() -> list[str]:
    svg = open(os.path.join(HERE, "mark-ink.svg"), encoding="utf8").read()
    return re.findall(r'<path[^>]* d="([^"]+)"', svg)


def drawing(kind: str, size: int) -> str:
    label, ink, label_size = TYPES[kind]
    sw = 18 if size <= 16 else 13 if size <= 24 else 10 if size <= 32 else 7
    small = size <= 24
    text = size >= 48
    band = (f'<rect x="{40 if small else 24}" y="{150 if small else 140}" '
            f'width="{168 if small else 132}" height="{74 if small else 58}" '
            f'rx="{6 if small else 12}" fill="{ink}"/>')
    words = (f'<text x="90" y="182" text-anchor="middle" font-family="Red Hat Display" '
             f'font-weight="700" font-size="{label_size}" fill="#FFFFFF" letter-spacing="1">{label}</text>'
             if text else "")
    mark = ""
    if text:
        mark = (f'<g transform="translate(158 200) scale({34 / 408})" fill="{INK}">'
                + "".join(f'<path d="{d}"/>' for d in mark_paths()) + "</g>")
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 256 256">'
            f'<path d="{PAGE}" fill="#FBF6EE" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round"/>'
            f'<path d="{FOLD}" fill="#F3E7D6" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round"/>'
            f'{band}{words}{mark}</svg>')


def main() -> None:
    if not os.path.exists(CHROME):
        sys.exit(f"no Chromium at {CHROME}: pass the path to chrome.exe as the argument")
    out = os.path.join(HERE, "icons", "documents")
    os.makedirs(out, exist_ok=True)
    font = "file:///" + os.path.abspath(FONT).replace("\\", "/")
    with tempfile.TemporaryDirectory() as tmp:
        for kind in TYPES:
            frames = []
            for s in SIZES:
                page = os.path.join(tmp, f"{kind}{s}.html")
                shot = os.path.join(tmp, f"{kind}{s}.png")
                with open(page, "w", encoding="utf8") as f:
                    f.write("<html><head><style>@font-face{font-family:'Red Hat Display';"
                            f"src:url('{font}');font-weight:100 900}}</style></head>"
                            f"<body style='margin:0;background:transparent'>{drawing(kind, s)}</body></html>")
                subprocess.run([CHROME, "--headless", "--disable-gpu", "--hide-scrollbars",
                                "--default-background-color=00000000", "--force-device-scale-factor=1",
                                "--window-size=600,600", f"--screenshot={shot}",
                                "file:///" + page.replace("\\", "/")], check=True, capture_output=True)
                im = Image.open(shot).convert("RGBA").crop((0, 0, s, s))
                im.save(os.path.join(out, f"{kind}{s}.png"))
                frames.append(im)
            frames[-1].save(os.path.join(out, f"{kind}.ico"), sizes=[(s, s) for s in SIZES],
                            append_images=frames[:-1])


main()

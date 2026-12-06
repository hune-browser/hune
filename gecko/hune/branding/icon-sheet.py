# SPDX-License-Identifier: MPL-2.0
#
# Draws _dist/icon-sheet.png (not committed: it holds Windows icon pixels): Hune's icon at 16, 24, 32 and 48 px
# beside three Windows icons (a folder, Edge, Settings), on a light and a dark
# background, each size once at 1x and once enlarged 4x. The Windows icons are
# read from this PC at run time (PrivateExtractIcons); nothing of theirs is
# kept in the repository: the sheet is a local comparison aid.
#
#   python -I hune/branding/icon-sheet.py
#
# Needs Windows and Pillow. Run after hune/branding/icons/ was rendered.

import ctypes
import os
from ctypes import wintypes

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
SIZES = (16, 24, 32, 48)
WINDIR = os.environ.get("WINDIR", r"C:\Windows")
SOURCES = [
    ("Folder", os.path.join(WINDIR, "System32", "imageres.dll"), 3),
    ("Edge", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", 0),
    ("Settings", os.path.join(WINDIR, "ImmersiveControlPanel", "SystemSettings.exe"), 0),
]
BACKGROUNDS = [("light", (243, 243, 243, 255), (32, 32, 32, 255)),
               ("dark", (32, 32, 32, 255), (230, 230, 230, 255))]

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32
user32.PrivateExtractIconsW.argtypes = [
    wintypes.LPCWSTR, ctypes.c_int, ctypes.c_int, ctypes.c_int,
    ctypes.POINTER(wintypes.HICON), ctypes.POINTER(wintypes.UINT),
    wintypes.UINT, wintypes.UINT,
]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [("biSize", wintypes.DWORD), ("biWidth", wintypes.LONG),
                ("biHeight", wintypes.LONG), ("biPlanes", wintypes.WORD),
                ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
                ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", wintypes.LONG),
                ("biYPelsPerMeter", wintypes.LONG), ("biClrUsed", wintypes.DWORD),
                ("biClrImportant", wintypes.DWORD)]


def system_icon(path: str, index: int, size: int) -> Image.Image | None:
    if not os.path.exists(path):
        return None
    handle = wintypes.HICON()
    found = wintypes.UINT()
    n = user32.PrivateExtractIconsW(path, index, size, size,
                                    ctypes.byref(handle), ctypes.byref(found), 1, 0)
    if n < 1 or not handle:
        return None
    try:
        return hicon_to_image(handle, size)
    finally:
        user32.DestroyIcon(handle)


def hicon_to_image(hicon: int, size: int) -> Image.Image:
    hdc = user32.GetDC(0)
    mem = gdi32.CreateCompatibleDC(hdc)
    header = BITMAPINFOHEADER(ctypes.sizeof(BITMAPINFOHEADER), size, -size, 1, 32, 0)
    bits = ctypes.c_void_p()
    bmp = gdi32.CreateDIBSection(hdc, ctypes.byref(header), 0, ctypes.byref(bits), None, 0)
    old = gdi32.SelectObject(mem, bmp)
    user32.DrawIconEx(mem, 0, 0, hicon, size, size, 0, 0, 3)
    raw = ctypes.string_at(bits, size * size * 4)
    gdi32.SelectObject(mem, old)
    gdi32.DeleteObject(bmp)
    gdi32.DeleteDC(mem)
    user32.ReleaseDC(0, hdc)
    return Image.frombuffer("RGBA", (size, size), raw, "raw", "BGRA", 0, 1)


def main() -> None:
    vp = ctypes.c_void_p
    gdi32.CreateDIBSection.restype = vp
    gdi32.CreateDIBSection.argtypes = [vp, vp, wintypes.UINT, ctypes.POINTER(vp), vp, wintypes.DWORD]
    gdi32.CreateCompatibleDC.restype = vp
    gdi32.CreateCompatibleDC.argtypes = [vp]
    gdi32.SelectObject.restype = vp
    gdi32.SelectObject.argtypes = [vp, vp]
    gdi32.DeleteObject.argtypes = [vp]
    gdi32.DeleteDC.argtypes = [vp]
    user32.GetDC.restype = vp
    user32.GetDC.argtypes = [vp]
    user32.ReleaseDC.argtypes = [vp, vp]
    user32.DrawIconEx.argtypes = [vp, ctypes.c_int, ctypes.c_int, vp, ctypes.c_int, ctypes.c_int, wintypes.UINT, vp, wintypes.UINT]
    user32.DestroyIcon.argtypes = [vp]
    columns = [("Hune", None, 0)] + SOURCES
    pad, label_h, zoom = 14, 18, 4
    cell = 48 * zoom + pad
    panel_w = pad + len(columns) * cell
    rows = [(s, 1) for s in SIZES] + [(s, zoom) for s in SIZES]
    panel_h = label_h + pad + sum(s * z + pad for s, z in rows)
    sheet = Image.new("RGBA", (panel_w * 2, panel_h))
    for p, (name, bg, fg) in enumerate(BACKGROUNDS):
        panel = Image.new("RGBA", (panel_w, panel_h), bg)
        draw = ImageDraw.Draw(panel)
        for c, (label, _, _) in enumerate(columns):
            draw.text((pad + c * cell, 4), f"{label} ({name})", fill=fg)
        y = label_h + pad
        for size, z in rows:
            for c, (label, path, index) in enumerate(columns):
                if path is None:
                    icon = Image.open(os.path.join(HERE, "icons", f"icon{size}.png")).convert("RGBA")
                else:
                    icon = system_icon(path, index, size)
                if icon is None:
                    draw.text((pad + c * cell, y), "n/a", fill=fg)
                    continue
                if z > 1:
                    icon = icon.resize((size * z, size * z), Image.NEAREST)
                panel.alpha_composite(icon, (pad + c * cell, y))
            y += size * z + pad
        sheet.paste(panel, (p * panel_w, 0))
    out = os.path.join(HERE, "..", "..", "_dist")
    os.makedirs(out, exist_ok=True)
    sheet.convert("RGB").save(os.path.join(out, "icon-sheet.png"), optimize=True)


if __name__ == "__main__":
    main()

"""Generate the extension's PNG icons (teal rounded square with a white funnel). Stdlib only.

Usage: python tools/make_icons.py
"""
import os
import struct
import zlib

BG = (15, 118, 110)  # #0f766e
FG = (255, 255, 255)
SS = 4  # supersampling factor per axis


def inside_rounded(x, y, r):
    # unit square [0,1]^2 with corner radius r
    cx = min(max(x, r), 1 - r)
    cy = min(max(y, r), 1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def inside_funnel(x, y):
    # top bar
    top, mid, bot = 0.24, 0.50, 0.78
    if top <= y <= top + 0.08 and 0.20 <= x <= 0.80:
        return True
    # cone: from width 0.60 at y=top+0.08 down to width 0.14 at y=mid
    if top + 0.08 <= y <= mid:
        t = (y - (top + 0.08)) / (mid - (top + 0.08))
        half = 0.30 + (0.07 - 0.30) * t
        return abs(x - 0.5) <= half
    # stem
    if mid <= y <= bot:
        return abs(x - 0.5) <= 0.07
    return False


def render(size):
    rows = []
    for py in range(size):
        row = bytearray([0])  # filter type 0
        for px in range(size):
            bg_hits = fg_hits = 0
            for sy in range(SS):
                for sx in range(SS):
                    x = (px + (sx + 0.5) / SS) / size
                    y = (py + (sy + 0.5) / SS) / size
                    if inside_rounded(x, y, 0.22):
                        bg_hits += 1
                        if inside_funnel(x, y):
                            fg_hits += 1
            n = SS * SS
            a = bg_hits / n
            if bg_hits:
                f = fg_hits / bg_hits
                rgb = [round(BG[i] * (1 - f) + FG[i] * f) for i in range(3)]
            else:
                rgb = [0, 0, 0]
            row += bytes(rgb + [round(a * 255)])
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


if __name__ == "__main__":
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
    os.makedirs(out, exist_ok=True)
    for s in (16, 32, 48, 128):
        with open(os.path.join(out, f"icon{s}.png"), "wb") as fh:
            fh.write(render(s))
        print("wrote", f"icons/icon{s}.png")

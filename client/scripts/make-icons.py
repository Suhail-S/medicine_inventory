#!/usr/bin/env python3
"""Generate the PWA icons (rounded square + first-aid cross) without any imaging library.

    python3 client/scripts/make-icons.py client/public            # default accent (green)
    python3 client/scripts/make-icons.py client/public '#F28C28'  # any hex colour
"""
import os
import struct
import sys
import zlib

DARK = (16, 17, 19)


def hex_to_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def png(width, height, rows):
    raw = b"".join(b"\x00" + bytes(row) for row in rows)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def make(size, path, bg):
    s = size
    r = s * 0.22  # corner radius
    arm = 0.115  # half width of each bar of the cross
    reach = 0.31  # half length of each bar
    rows = []
    for y in range(s):
        row = bytearray()
        for x in range(s):
            u, v = (x + 0.5) / s - 0.5, (y + 0.5) / s - 0.5
            px = min(max(x, r), s - r)
            py = min(max(y, r), s - r)
            if (x - px) ** 2 + (y - py) ** 2 > r * r:
                row += bytes((0, 0, 0, 0))
                continue
            color = bg
            if (abs(u) <= arm and abs(v) <= reach) or (abs(v) <= arm and abs(u) <= reach):
                color = DARK
            row += bytes(color + (255,))
        rows.append(row)
    with open(path, "wb") as f:
        f.write(png(s, s, rows))


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "client/public"
    bg = hex_to_rgb(sys.argv[2] if len(sys.argv) > 2 else "#3DBE8B")
    os.makedirs(out, exist_ok=True)
    make(512, os.path.join(out, "icon-512.png"), bg)
    make(192, os.path.join(out, "icon-192.png"), bg)
    make(180, os.path.join(out, "apple-touch-icon.png"), bg)
    print("icons written to", out, "with", sys.argv[2] if len(sys.argv) > 2 else "#3DBE8B")

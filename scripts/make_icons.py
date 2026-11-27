"""Generate the minimal Waraq icons without any third-party Python packages."""

from pathlib import Path
import struct
import zlib

OUT = Path(__file__).resolve().parent.parent / "src-tauri" / "icons"


def chunk(kind: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + kind
        + data
        + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    )


def png(size: int) -> bytes:
    bg = (28, 25, 23)
    fg = (250, 250, 249)
    radius = size * 0.22
    rows = []

    for y in range(size):
        row = bytearray(b"\x00")  # PNG filter: none
        for x in range(size):
            cx = min(max(x, radius), size - 1 - radius)
            cy = min(max(y, radius), size - 1 - radius)
            dx, dy = x - cx, y - cy
            if dx * dx + dy * dy > radius * radius:
                row += bytes((0, 0, 0, 0))
                continue

            color = bg
            left = int(size * 0.30)
            for top, bottom, end in (
                (0.30, 0.37, 0.70),
                (0.46, 0.53, 0.70),
                (0.62, 0.69, 0.58),
            ):
                if int(size * top) <= y < int(size * bottom) and left <= x < int(size * end):
                    color = fg
            row += bytes((*color, 255))
        rows.append(bytes(row))

    raw = b"".join(rows)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def ico(sizes: list[int]) -> bytes:
    images = [(size, png(size)) for size in sizes]
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    entries = b""
    data = b""
    for size, blob in images:
        entries += struct.pack(
            "<BBBBHHII",
            0 if size == 256 else size,
            0 if size == 256 else size,
            0,
            0,
            1,
            32,
            len(blob),
            offset,
        )
        data += blob
        offset += len(blob)
    return header + entries + data


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    targets = {
        "32x32.png": 32,
        "128x128.png": 128,
        "128x128@2x.png": 256,
        "icon.png": 512,
    }
    for name, size in targets.items():
        (OUT / name).write_bytes(png(size))
    (OUT / "icon.ico").write_bytes(ico([16, 32, 48, 64, 128, 256]))
    print(f"Wrote {len(targets) + 1} icons to {OUT}")


if __name__ == "__main__":
    main()

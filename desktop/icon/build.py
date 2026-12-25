"""Build launcher icons using Python 3 + Pillow. No downloaded artwork or fonts."""
import io
import struct
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageOps


def render():
    # The even-odd outline and three apertures from public/logo.svg, 48-unit grid.
    paths = [
        [(5, 9), (18, 2), (43, 2), (43, 39), (30, 46), (5, 46)],
        [(13, 15), (13, 38), (17, 38), (17, 14), (30, 8), (21, 8)],
        [(23, 18), (23, 38), (27, 36), (27, 16)],
        [(33, 13), (33, 33), (36, 32), (36, 12)],
    ]
    canvas = (2048, 2048)
    mask = Image.new("L", canvas)
    for index, path in enumerate(paths):
        ImageDraw.Draw(mask).polygon([(352 + 28*x, 352 + 28*y) for x, y in path],
                                     fill=0 if index else 255)
    icon = Image.new("RGBA", canvas)
    ramp = Image.linear_gradient("L").resize(canvas)

    def paint(fill, shape, dy=0):
        layer = Image.new("RGBA", canvas, fill) if isinstance(fill, str) else fill.convert("RGBA")
        layer.putalpha(shape)
        icon.alpha_composite(layer, (0, dy))

    def tile(inset):
        shape = Image.new("L", canvas)
        ImageDraw.Draw(shape).rounded_rectangle((inset, inset, 2048-inset, 2048-inset),
                                                radius=550-inset, fill=255)
        return shape

    base = tile(138)
    paint("#020919", base.filter(ImageFilter.GaussianBlur(36)).point(lambda x: x * .38), 42)
    paint(ImageOps.colorize(ramp, "#6784a3", "#0a1424"), base)
    paint(ImageOps.colorize(ramp, "#263f5b", "#091120"), tile(151))
    paint("#050b17", mask.filter(ImageFilter.GaussianBlur(35)), 46)
    paint("#bc4225", mask, 22)
    paint("#ffe0aa", mask)
    paint(ImageOps.colorize(ramp, "#ffb465", "#ff512e", "#ff7541"), mask, 7)
    return icon


def win_resources(image):
    # RT_GROUP_ICON #1 is the entry point for LoadIconW(instance, MAKEINTRESOURCE(1)).
    sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
    group = struct.pack("<HHH", 0, 1, len(sizes))
    icons = {}
    for number, size in enumerate(sizes, 1):
        png = io.BytesIO()
        image.resize((size, size), Image.Resampling.LANCZOS).save(png, "PNG")
        data = png.getvalue()
        dimension = size % 256
        group += struct.pack("<BBBBHHIH", dimension, dimension, 0, 0, 1, 32, len(data), number)
        icons[number] = {0: data}
    manifest = Path(__file__).with_name("launcher.manifest").read_bytes()
    return {3: icons, 14: {1: {0: group}}, 24: {1: {0: manifest}}}


def resource_object(resources):
    """One read-only COFF .rsrc section with RVA relocations for the Go linker."""
    section = bytearray()
    leaves = []

    def directory(branch):
        # The three levels of integer keys are type, resource ID and language.
        start = len(section)
        section.extend(struct.pack("<12xHH", 0, len(branch)) + bytes(8 * len(branch)))
        for i, (key, child) in enumerate(sorted(branch.items())):
            offset = len(section)
            if isinstance(child, dict):
                directory(child)
                offset |= 0x80000000
            else:
                leaves.append((offset, child))
                section.extend(bytes(16))
            struct.pack_into("<II", section, start + 16 + 8*i, key, offset)

    directory(resources)
    relocations = bytearray()
    for offset, data in leaves:
        struct.pack_into("<IIII", section, offset, len(section), len(data), 0, 0)
        relocations.extend(struct.pack("<IIH", offset, 0, 3))  # AMD64_ADDR32NB
        section.extend(data + bytes(-len(data) % 4))

    raw = 20 + 40
    reloc = raw + len(section)
    header = struct.pack("<HHIIIHH", 0x8664, 1, 0, reloc + len(relocations), 1, 0, 0)
    header += struct.pack("<8sIIIIIIHHI", b".rsrc", 0, 0, len(section), raw, reloc, 0,
                          len(leaves), 0, 0x40300040)
    symbol = struct.pack("<8sIHHBB", b".rsrc", 0, 1, 0, 3, 0)
    return header + section + relocations + symbol + struct.pack("<I", 4)


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    art = render()
    art.resize((1024, 1024), Image.Resampling.LANCZOS).save(out / "AppIcon.icns")
    (out / "icon_amd64.syso").write_bytes(resource_object(win_resources(art)))

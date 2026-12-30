"""Prepares the painted works for the pieces they stand on, and draws the card frames.

    python apps/web/tools/grade_art.py

Every work is cut out of its slate ground with a soft edge and graded once: its middle tones and its lit
planes are lifted apart, while the dark outline stays. The frames are carved from shapes, not from a photo.
"""
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ASSETS = Path(__file__).resolve().parents[1] / 'public' / 'assets'

# Where each painting ends and its ground begins, on a 256 grid.
CONTOURS = {
    'coal': '132 23 143 29 151 37 159 34 168 42 177 49 186 48 196 56 220 63 228 68 227 79 223 83 220 112 212 124 218 130 217 142 211 151 222 159 233 157 244 175 229 184 195 207 142 235 103 245 86 240 54 223 37 214 17 198 43 185 52 177 42 168 40 156 48 147 38 125 36 98 30 90 29 79 63 66 75 54 89 49 92 40 110 40 119 29',
    'cotton': '176 30 194 30 194 82 196 105 204 109 219 126 222 153 246 171 128 238 113 233 7 173 28 161 43 145 43 90 41 79 65 54 66 49 74 44 89 52 102 51 110 62 123 68 132 61 133 56 152 57 164 70 163 86 170 92 175 87',
    'iron': '97 46 114 46 115 68 117 79 134 89 134 97 140 104 160 115 165 110 150 95 153 88 179 107 195 107 197 118 188 128 233 153 232 162 124 221 22 163 22 155 66 131 74 123 74 111 83 103 81 91 96 82',
    'manufacturer': '124 17 234 62 231 78 229 94 231 124 228 172 233 190 128 245 28 198 25 165 26 128 22 92 21 61',
    'pottery': '107 11 117 6 127 5 140 7 147 12 145 38 148 88 166 115 177 137 181 165 185 206 180 215 163 224 140 228 114 227 90 224 74 211 73 194 77 139 86 119 98 104 105 87 108 52',
}
# The light each work catches, and how far its middle and its high tones are raised.
LIGHT = {
    'cotton': ('#e4d5c5', 1.30, 0.50),
    'coal': ('#aab4ba', 1.62, 0.62),
    'pottery': ('#dd8e78', 1.40, 0.46),
    'iron': ('#e2c3a0', 1.62, 0.46),
    'manufacturer': ('#efd9ac', 1.22, 0.42),
}


def rgb(code):
    return np.array([int(code[i:i + 2], 16) for i in (1, 3, 5)], float) / 255


def smooth(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def cutout(name):
    size = 256
    art = Image.open(ASSETS / 'industries' / f'{name}.webp').convert('RGB').resize((size, size), Image.LANCZOS)
    pixels = np.asarray(art, float) / 255
    light, middle, high = LIGHT[name]
    lum = pixels @ [0.2126, 0.7152, 0.0722]
    # Middle tones by a gain that leaves the outline alone; high tones by leaning toward the light itself.
    gain = 1 + (middle - 1) * smooth(0.05, 0.22, lum)
    out = pixels * gain[..., None]
    out += (rgb(light) - out) * (high * smooth(0.30, 0.78, lum * gain))[..., None]
    mask = Image.new('L', (size * 4, size * 4))
    numbers = [int(v) * 4 for v in CONTOURS[name].split()]
    ImageDraw.Draw(mask).polygon(list(zip(numbers[::2], numbers[1::2])), fill=255)
    image = Image.fromarray((np.clip(out, 0, 1) * 255).astype('uint8')).convert('RGBA')
    image.putalpha(mask.resize((size, size), Image.LANCZOS))
    # Every work fills its square alike, whatever room its painting left around it.
    left, top, right, bottom = image.getbbox()
    side = max(right - left, bottom - top) + 6
    x, y = (left + right - side) // 2, (top + bottom - side) // 2
    image = image.crop((x, y, x + side, y + side)).resize((size, size), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.0, 45, 3))
    image.save(ASSETS / 'industries' / f'cut-{name}.webp', quality=90, method=6)


W, H, X = 416, 604, 2  # A frame, and how much larger it is carved.


def carve(paint):
    mask = Image.new('L', (W * X, H * X))
    paint(ImageDraw.Draw(mask), mask)
    return mask


def scaled(points):
    return [(x * X, y * X) for x, y in points]


def both(points):
    return [scaled(points), scaled([(W - x, y) for x, y in points])]


def spiral(cx, cy, r0, r1, start, turn, steps=40):
    t = np.linspace(0, 1, steps)
    r = r0 + (r1 - r0) * t
    a = np.radians(start + turn * t)
    return list(zip(cx + r * np.cos(a), cy + r * np.sin(a)))


def bezier(a, b, c, d, steps=28):
    t = np.linspace(0, 1, steps)[:, None]
    a, b, c, d = map(np.array, (a, b, c, d))
    return [tuple(p) for p in (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d]


def tapered(draw, points, width):
    """A chased stroke, thick in the middle and drawn out at both ends."""
    points = np.array(points, float)
    along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(points, axis=0).T))])
    n = int(along[-1] * X)
    even = np.linspace(0, along[-1], n)
    points = list(zip(np.interp(even, along, points[:, 0]), np.interp(even, along, points[:, 1])))
    for line in both(points):
        for i, (x, y) in enumerate(line):
            r = width * X / 2 * (0.22 + 0.78 * abs(np.sin(np.pi * i / (n - 1))) ** 0.7)
            draw.ellipse((x - r, y - r, x + r, y + r), fill=255)


def relief(mask, colors, depth=2.2):
    """Light falls on the carving from the upper left: a thin warm edge there, a dark one opposite."""
    height = np.asarray(mask.filter(ImageFilter.GaussianBlur(depth * X / 2)), float) / 255
    dy, dx = np.gradient(height)
    lit = np.clip((dx + dy) * depth * X * 1.25, -1, 1)
    dark, base, bright = map(rgb, colors)
    up, down = np.clip(lit, 0, 1)[..., None], np.clip(-lit, 0, 1)[..., None]
    out = base + (bright - base) * up ** 1.3 * 0.95 + (dark - base) * down ** 0.8 * 0.9
    image = Image.fromarray((np.clip(out, 0, 1) * 255).astype('uint8')).convert('RGBA')
    image.putalpha(mask)
    return image


def shadow(mask, blur, shift, alpha):
    soft = ImageChops.offset(mask, shift * X, shift * X).filter(ImageFilter.GaussianBlur(blur * X))
    image = Image.new('RGBA', mask.size, (4, 3, 2, 0))
    image.putalpha(soft.point(lambda v: int(v * alpha)))
    return image


def window(kind, grow=0):
    """The opening: a tall arch for a town, a broad one with heavy shoulders for a trade, and one cut at the corners for a Wild card."""
    rail = 23 - grow
    wild = kind.startswith('wild')
    top = (38 if kind == 'location' else 32 if wild else 27) - grow
    foot = H - (30 if kind == 'location' else 26 if wild else 24) + grow
    arch = 152 if kind == 'location' else 138 if wild else 122

    def paint(draw, _):
        if wild:
            cut = 52 - grow * 0.4
            draw.polygon(scaled([(rail, top + arch), (W - rail, top + arch), (W - rail, foot - cut), (W - rail - cut, foot), (rail + cut, foot), (rail, foot - cut)]), fill=255)
            across = np.linspace(rail, W - rail, 160)
            # An arch of straight cuts, eight to the round.
            crown = [(W / 2 - (W / 2 - rail) * np.cos(v), top + arch - arch * np.sin(v)) for v in np.linspace(0, np.pi, 9)]
            crown = [(x, np.interp(x, *np.array(crown).T)) for x in across]
            draw.polygon(scaled([*crown, (W - rail, top + arch + 2), (rail, top + arch + 2)]), fill=255)
            return
        draw.rounded_rectangle([v * X for v in (rail, top + arch, W - rail, foot)], radius=(5 if kind == 'location' else 46) * X, fill=255)
        draw.rectangle([v * X for v in (rail, top + arch - 1, W - rail, foot - 80)], fill=255)
        t = np.linspace(0, np.pi, 160)
        a, b = (W - 2 * rail) / 2, arch
        # A flatter crown than a circle, so the ribbon and the medallions have room.
        curve = [(W / 2 - a * np.sign(np.cos(v)) * abs(np.cos(v)) ** 0.82, top + b - b * np.sin(v) ** 0.82) for v in t]
        draw.polygon(scaled([*curve, (W - rail, top + arch + 2), (rail, top + arch + 2)]), fill=255)
    return carve(paint)


def seal(kind):
    """The brass star at the foot of a Wild card: a roof stands for any town, a chimney for any trade."""
    cx, cy = W / 2, H - 44
    star = [(cx + r * np.sin(a), cy - r * np.cos(a)) for i in range(16) for r, a in [((39 if i % 2 == 0 else 28), i * np.pi / 8)]]
    if kind == 'wild-location':
        sign = [[(cx - 15, cy), (cx, cy - 14), (cx + 15, cy)], [(cx - 11, cy), (cx + 11, cy), (cx + 11, cy + 12), (cx + 3.5, cy + 12), (cx + 3.5, cy + 4), (cx - 3.5, cy + 4), (cx - 3.5, cy + 12), (cx - 11, cy + 12)]]
    else:
        sign = [[(cx - 14, cy + 12), (cx - 14, cy), (cx - 5, cy - 6), (cx - 5, cy), (cx + 4, cy - 6), (cx + 5, cy - 16), (cx + 12, cy - 16), (cx + 14, cy + 12)]]
    plate = carve(lambda d, _: d.polygon(scaled(star), fill=255))
    well = carve(lambda d, _: d.ellipse([v * X for v in (cx - 22, cy - 22, cx + 22, cy + 22)], fill=255))
    mark = carve(lambda d, _: [d.polygon(scaled(part), fill=255) for part in sign])
    return plate, well, mark


def frame(kind):
    wild = kind.startswith('wild')
    gold = ('#2c1d0c', '#8d6c3d', '#f0d08c') if not wild else ('#38230b', '#a7803f', '#ffe6a6')
    metal = ('#1b1a1a', '#232120') if not wild else ('#3a2b16', '#4b381d')
    outer = carve(lambda d, _: d.rounded_rectangle((0, 0, W * X - 1, H * X - 1), radius=9 * X, fill=255))
    opening = window(kind)
    # The iron itself: a slow fall of light across it and a very fine cast grain.
    y, x = np.mgrid[0:H * X, 0:W * X]
    fall = np.clip(1.25 - (x / (W * X) * 0.4 + y / (H * X) * 0.65), 0.35, 1.25)[..., None]
    rng = np.random.default_rng(7)
    grain = np.asarray(Image.fromarray(rng.integers(0, 255, (H, W), 'uint8')).filter(ImageFilter.GaussianBlur(0.7)).resize((W * X, H * X)), float) / 255 - 0.5
    body = (rgb(metal[0]) + (rgb(metal[1]) - rgb(metal[0])) * fall) * (1 + grain[..., None] * 0.35)
    plate = Image.fromarray((np.clip(body, 0, 1) * 255).astype('uint8')).convert('RGBA')
    plate.putalpha(ImageChops.subtract(outer, opening))
    # The painting lies deeper than the frame, whose edge throws a shadow on it.
    art = Image.new('RGBA', plate.size, (0, 0, 0, 0))
    inside = shadow(ImageChops.subtract(outer, opening), 5, 2, 0.62)
    inside.putalpha(ImageChops.multiply(inside.getchannel('A'), opening))
    art.alpha_composite(inside)
    art.alpha_composite(plate)

    lip = ImageChops.subtract(window(kind, 5.2), opening)

    def ornament(draw, _):
        if kind == 'location':
            # Quiet sides: two slim pilasters with their capitals, and one tendril over either shoulder.
            for side in both([(11.5, 190), (11.5, 540)]):
                draw.line(side, fill=255, width=int(3.2 * X))
            for at in (190, 540):
                for (cx, cy), in [s for s in both([(11.5, at)])]:
                    draw.rounded_rectangle((cx - 6 * X, cy - 5 * X, cx + 6 * X, cy + 5 * X), radius=2 * X, fill=255)
            tapered(draw, bezier((20, 150), (22, 84), (66, 38), (142, 25)), 5.4)
            tapered(draw, spiral(35, 74, 17, 4, 120, -400), 4.4)
        elif wild:
            # Straight chased lines that follow the cut corners, above and below.
            for line in ([(12, 190), (12, 84), (84, 12), (176, 12)], [(12, 330), (12, H - 74), (72, H - 13), (150, H - 13)]):
                for side in both(line):
                    draw.line(side, fill=255, width=int(4.2 * X), joint='curve')
            for side in both([(28, 28)]):
                (cx, cy), = side
                draw.regular_polygon((cx, cy, 13 * X), 4, rotation=45, fill=255)
            return
        else:
            # Heavy carved shoulders: one broad acanthus scroll and the leaf that springs from it.
            tapered(draw, bezier((14, 196), (10, 104), (58, 26), (168, 14)), 8.5)
            tapered(draw, spiral(47, 60, 25, 5, 150, -470), 7)
            tapered(draw, bezier((62, 40), (84, 20), (116, 34), (134, 24)), 6)
            tapered(draw, bezier((12, 430), (10, 520), (40, 570), (132, 589)), 6.4)
        # The foot of a town and of a trade carries the same boss.
        for reach in (62, 40):
            tapered(draw, bezier((W / 2 - 14, H - 14), (W / 2 - 30, H - 8), (W / 2 - reach, H - 20), (W / 2 - reach - 26, H - 13)), 3.6)
        draw.ellipse([v * X for v in (W / 2 - 17, H - 23, W / 2 + 17, H - 5)], fill=255)
    carved = ImageChops.multiply(carve(ornament), ImageChops.subtract(outer, opening))

    rivets = None
    if kind == 'location':
        def corners(draw, _):
            for px in (17, W - 17):
                for py in (17, H - 17):
                    draw.rounded_rectangle([v * X for v in (px - 10, py - 10, px + 10, py + 10)], radius=3 * X, fill=255)
        plates = carve(corners)
        art.alpha_composite(shadow(plates, 2, 1, 0.7))
        art.alpha_composite(relief(plates, ('#20160a', '#6c5230', '#d9b878'), 2))
        rivets = carve(lambda d, _: [d.ellipse([v * X for v in (px - 5, py - 5, px + 5, py + 5)], fill=255) for px in (17, W - 17) for py in (17, H - 17)])
    for mask, depth in ((carved, 2.6), (lip, 2.4), *(((rivets, 2.4),) if rivets else ())):
        art.alpha_composite(shadow(mask, 2.2, 2, 0.75))
        art.alpha_composite(relief(mask, gold, depth))
    if wild:
        plate, well, mark = seal(kind)
        art.alpha_composite(shadow(plate, 4, 2, 0.8))
        art.alpha_composite(relief(plate, ('#4a3010', '#b8904c', '#ffeab4'), 3))
        art.alpha_composite(relief(well, ('#2c0a06', '#6e2016', '#93372a'), 2))
        art.alpha_composite(shadow(mark, 1, 1, 0.8))
        art.alpha_composite(relief(mark, ('#7a5420', '#e8c67e', '#fff3c8'), 1.6))
    draw = ImageDraw.Draw(art)
    if not wild:
        draw.ellipse([v * X for v in (W / 2 - 7, H - 18, W / 2 + 7, H - 10)], fill=(18, 13, 9, 255))

    # A clean dark cut around the card, and inside it an amber line that comes and goes.
    draw.rounded_rectangle((X, X, W * X - X, H * X - X), radius=8 * X, outline=(9, 7, 6, 255), width=int(6 * X))
    line = Image.new('L', art.size)
    ImageDraw.Draw(line).rounded_rectangle((7 * X, 7 * X, (W - 7) * X, (H - 7) * X), radius=5 * X, outline=255, width=int(3.0 * X))
    worn = 0.5 + 0.5 * np.sin(x / X * 0.021 + np.sin(y / X * 0.013) * 2.2 + 0.6)
    warmth = np.clip(0.18 + worn * 0.8 - (x / (W * X) + y / (H * X)) * 0.22, 0, 1)
    edge = Image.new('RGBA', art.size, (214, 170, 100, 0))
    edge.putalpha(Image.fromarray((np.asarray(line, float) * warmth).astype('uint8')))
    art.alpha_composite(edge)
    art.putalpha(ImageChops.multiply(art.getchannel('A'), outer))
    art.resize((W, H), Image.LANCZOS).save(ASSETS / 'cards' / f'frame-{kind}.webp', quality=90, method=6)


if __name__ == '__main__':
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(cutout, CONTOURS))
        list(pool.map(frame, ('industry', 'location', 'wild-location', 'wild-industry')))

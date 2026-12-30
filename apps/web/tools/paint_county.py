"""Paints the countryside under the board and the cloud around it, once, into public/assets.

    python apps/web/tools/paint_county.py        (needs numpy, scipy and Pillow, and npm install)

It writes county-night.webp, county-day.webp, mist-night.webp and mist-day.webp in about a minute, and prints
how light the open country came out. Night and day are one painting in two lights: what each kind of ground is
colored, and how light it is, is decided in PALETTE and TONES. Run it again after moving towns or routes in geometry.ts: lanes, houses and clearings follow them. The rivers are
those of the original painted maps, board-day.webp. Every random choice is seeded, so a run can be repeated.
"""
import json
import os
import subprocess
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import (
    distance_transform_edt, gaussian_filter, map_coordinates, maximum_filter, uniform_filter, zoom,
)
from scipy.spatial import cKDTree

WEB = Path(__file__).resolve().parents[1]
ASSETS = WEB / 'public/assets'
# The painters run side by side. The first one asks for the geometry, and the others inherit the answer.
if 'COUNTY_GEOMETRY' not in os.environ:
    os.environ['COUNTY_GEOMETRY'] = subprocess.run('npx tsx apps/web/tools/geometry_json.ts', shell=True, check=True,
                                                   capture_output=True, text=True, cwd=WEB.parents[1]).stdout
GEOMETRY = json.loads(os.environ['COUNTY_GEOMETRY'])
BOXES = {name: (b['x'], b['y'], b['x'] + b['width'], b['y'] + b['height']) for name, b in GEOMETRY['boxes'].items()}
TOWNS = {name: (b['cx'], b['cy']) for name, b in GEOMETRY['boxes'].items()}

# Both pictures lie around the middle of the map. These sizes are repeated in Terrain.tsx.
CENTER = (540, 520)
LAND = (1900, 1500)
SKY = (4200, 3740)
SCALE = 1.4  # pixels per map unit
W, H = round(LAND[0] * SCALE), round(LAND[1] * SCALE)

YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
X = XX / SCALE + CENTER[0] - LAND[0] / 2
Y = YY / SCALE + CENTER[1] - LAND[1] / 2


def fbm(shape, size, octaves=5, gain=0.5, seed=0, stretch=1.0):
    """Smooth layered noise from 0 to 1. `size` is that of the largest feature, in pixels."""
    source = np.random.default_rng(seed)
    total = np.zeros(shape, np.float32)
    weight, reach = 1.0, 0.0
    for _ in range(octaves):
        rows, columns = int(shape[0] / size * stretch) + 4, int(shape[1] / size) + 4
        grid = source.random((rows, columns)).astype(np.float32)
        layer = Image.fromarray(grid).resize((shape[1], shape[0]), Image.Resampling.BICUBIC, box=(1, 1, columns - 2, rows - 2))
        total += np.asarray(layer) * weight
        reach += weight
        weight *= gain
        size = max(2.0, size / 2)
    return total / reach


def step(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    """From `a` to `b`. A map of weights also spreads over colors."""
    if np.ndim(t) == 2 and (np.ndim(a) in (1, 3) or np.ndim(b) in (1, 3)):
        t = t[..., None]
    return a + (b - a) * t


def rgb(value):
    return np.array([int(value[i:i + 2], 16) for i in (0, 2, 4)], np.float32)


def pixel(x, y):
    return (x - CENTER[0] + LAND[0] / 2) * SCALE, (y - CENTER[1] + LAND[1] / 2) * SCALE


def noise(size, octaves=5, seed=0, **more):
    return fbm((H, W), size * SCALE, octaves, seed=seed, **more)


TO_XYZ = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.072175], [0.0193339, 0.119192, 0.9503041]], np.float32)
WHITE = TO_XYZ.sum(1)


def to_lab(picture):
    """CIE L*a*b* under D65. Lightness is judged in it, because the eye judges it so."""
    v = np.asarray(picture, np.float32) / 255
    linear = np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    t = linear @ TO_XYZ.T / WHITE
    f = np.where(t > 0.008856, np.cbrt(t), 7.787 * t + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1).astype(np.float32)


def from_lab(lab):
    y = (lab[..., 0] + 16) / 116
    f = np.stack([y + lab[..., 1] / 500, y, y - lab[..., 2] / 200], -1)
    t = np.where(f > 0.2068966, f ** 3, (f - 16 / 116) / 7.787)
    linear = np.clip((t * WHITE) @ np.linalg.inv(TO_XYZ).T, 0, 1)
    return (np.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055) * 255).astype(np.float32)


def from_towns(x, y):
    """Map units to the nearest town or trading post, measured from the edge of its box."""
    best = np.full(x.shape, 9999, np.float32)
    for left, top, right, bottom in BOXES.values():
        best = np.minimum(best, np.hypot(np.maximum(0, np.maximum(left - x, x - right)), np.maximum(0, np.maximum(top - y, y - bottom))))
    return best


def from_routes():
    """Map units to the nearest canal or railway."""
    picture = Image.new('L', (W // 2, H // 2), 255)
    draw = ImageDraw.Draw(picture)
    for points in GEOMETRY['routes']:
        draw.line([tuple(v / 2 for v in pixel(*p)) for p in points], fill=0, width=1)
    return zoom(distance_transform_edt(np.asarray(picture)) * 2 / SCALE, (H / (H // 2), W / (W // 2)), order=1).astype(np.float32)


def relief(height, reach):
    """Light from the upper left."""
    dy, dx = np.gradient(gaussian_filter(height, reach))
    return -(dx * 0.7 + dy * 0.75)


def rivers():
    """The blue of the printed map, drawn narrower than it was printed: (water, map units outside it)."""
    printed = np.asarray(Image.open(ASSETS / 'board-day.webp').convert('RGB'), np.float32)
    blue = gaussian_filter(step(-17, 0, gaussian_filter(printed[..., 2] - printed[..., 0], 0.8)), 0.8)
    inside_x = 72 + XX / W * 1456
    inside_y = 72 + 0.02 * 1056 + YY / H * 1056 * 0.96
    printed_width = map_coordinates(blue, [inside_y, inside_x], order=1) > 0.46
    depth = distance_transform_edt(printed_width)
    half = gaussian_filter(maximum_filter(depth, 27), 9)
    # Wider in the bends, where the river has eaten into its bank, and narrower on the straights.
    keep = 0.55 + 0.17 * step(0.36, 0.66, noise(70, 3, 53))
    inner = depth - half * (1 - keep)
    water = step(-0.7, 0.9, gaussian_filter(inner, 1.1)) * printed_width
    return water, distance_transform_edt(water < 0.5) / SCALE


def lanes(rng):
    """Cart tracks that wander from each town to its nearest neighbors."""
    picture = Image.new('L', (W, H))
    draw = ImageDraw.Draw(picture)
    names = list(TOWNS)
    places = np.array([TOWNS[n] for n in names])
    outer = np.column_stack([rng.uniform(-300, 1380, 26), rng.uniform(-150, 1190, 26)])
    places = np.vstack([places, outer])
    tree = cKDTree(places)
    made = set()
    for i, start in enumerate(places):
        for j in tree.query(start, 4)[1][1:]:
            if (j, i) in made:
                continue
            made.add((i, j))
            t = np.linspace(0, 1, 60)
            along = places[j] - start
            across = np.array([-along[1], along[0]]) / (np.hypot(*along) + 1)
            length = np.hypot(*along)
            sway = np.sin(t * np.pi) * rng.uniform(-0.22, 0.22) * length
            sway += np.sin(t * np.pi * rng.uniform(3, 6) + rng.uniform(0, 6)) * np.sin(t * np.pi) * length * 0.05
            points = start + t[:, None] * along + sway[:, None] * across + np.array([0, 18])
            draw.line([pixel(*p) for p in points], fill=255, width=3, joint='curve')
    return gaussian_filter(np.asarray(picture, np.float32) / 255, 1.0)


def crowns():
    """Clumps of foliage seen from above: (light, alpha) pairs in several sizes and shapes."""
    rng = np.random.default_rng(1771)
    made = []
    for k in range(48):
        size = int(rng.integers(9, 21))
        y, x = np.mgrid[-1:1:size * 1j, -1:1:size * 1j]
        lumps = fbm((size, size), size / 2.6, 2, seed=900 + k)
        radius = np.hypot(x, y * 1.15) * 1.12 + (lumps - 0.5) * 0.7
        dome = np.sqrt(np.clip(1 - radius ** 2, 0, 1)) + lumps * 0.5
        dy, dx = np.gradient(gaussian_filter(dome, 0.8))
        light = np.clip(0.5 - (dx * 0.8 + dy) * size * 0.1, 0.08, 1.0)
        made.append((light.astype(np.float32), step(1.0, 0.6, radius).astype(np.float32) * 0.94))
    return made


def plant(color, where, spacing, seed):
    """Dabs trees wherever `where` allows, the nearer ones over the farther ones, on one soft shadow. Gives back where they stand."""
    source = np.random.default_rng(seed)
    count = int(W * H / (3.2 * SCALE) ** 2)
    # Close together in the heart of a wood, and up to 8 units apart along its margin.
    where = where * (3.2 / spacing) ** 2
    xs, ys = source.uniform(0, W - 1, count), source.uniform(0, H - 1, count)
    keep = source.random(count) < where[ys.astype(int), xs.astype(int)]
    xs, ys = xs[keep], ys[keep]
    stamps = crowns()
    chosen = source.integers(0, len(stamps), len(xs))
    greens = np.array([rgb(c) for c in ('62794a', '6e8450', '566f43', '7b8650', '5d7546', '83804f')])
    lit = greens[source.integers(0, len(greens), len(xs))]
    dark = rgb('344738')
    shade, cover = np.zeros((H + 80, W + 80), np.float32), np.zeros((H + 80, W + 80), np.float32)
    padded = np.pad(color, ((40, 40), (40, 40), (0, 0)))
    corners = [(int(y) + 40 - len(stamps[c][1]) // 2, int(x) + 40 - len(stamps[c][1]) // 2) for x, y, c in zip(xs, ys, chosen)]
    for (a, b), c in zip(corners, chosen):
        alpha = stamps[c][1]
        n = len(alpha)
        patch = shade[a + 4:a + 4 + n, b + 3:b + 3 + n]
        np.maximum(patch, alpha, out=patch)
    padded *= (1 - gaussian_filter(shade, 4) * 0.42)[..., None]
    for i in np.argsort(ys):
        light, alpha = stamps[chosen[i]]
        n = len(alpha)
        a, b = corners[i]
        patch = padded[a:a + n, b:b + n]
        patch += (dark + (lit[i] - dark) * light[..., None] - patch) * alpha[..., None]
        np.maximum(cover[a:a + n, b:b + n], alpha, out=cover[a:a + n, b:b + n])
    color[:] = padded[40:-40, 40:-40]
    return cover[40:-40, 40:-40]


def brushed(picture, reach):
    """Leans every pixel toward the calmest patch beside it, as a brush does, without ever switching from one to the next."""
    grey = picture.mean(2)
    size = reach + 1
    mean = uniform_filter(grey, size)
    calm = 1 / (np.maximum(0, uniform_filter(grey * grey, size) - mean * mean) + 16) ** 2
    soft = np.dstack([uniform_filter(picture[..., c], size) for c in range(3)])
    total = np.zeros((H, W), np.float32)
    out = np.zeros_like(picture)
    for dy in (-(reach // 2), reach // 2):
        for dx in (-(reach // 2), reach // 2):
            weight = np.roll(calm, (dy, dx), (0, 1))
            total += weight
            out += np.roll(soft, (dy, dx), (0, 1)) * weight[..., None]
    return out / total[..., None]


# Where the county's industry stands: how many windows may be lit at night, and how many of the roofs are tiled.
HUBS = {
    'birmingham': (10, 0.55), 'stoke-on-trent': (8, 0.8), 'coalbrookdale': (7, 0.7), 'wolverhampton': (6, 0.45),
    'dudley': (6, 0.6), 'derby': (5, 0.35), 'worcester': (4, 0.75), 'coventry': (4, 0.5),
}
# A few other towns have a church and some houses, and no light in them.
HAMLETS = ['leek', 'belper', 'stone', 'stafford', 'burton-on-trent', 'tamworth', 'kidderminster', 'nottingham']


STONES, SLATES, CLAYS = ('a89d88', '968b78', 'a09482', '887b69', '8a7360', '9c8f7a'), ('626a6e', '6f777a', '595f63'), ('806354', '735a4c', '896c58')


class Easel:
    """Draws one place in map units, larger than it will be. The light comes from the upper left. Beside the picture
    it keeps where there are roofs and greenery, for these take their color from the hour of the day."""

    def __init__(self, cx, cy, reach, fine):
        self.origin, self.fine = np.array([cx - reach, cy - reach]), fine
        size = round(2 * reach * fine)
        self.ink = Image.new('RGBA', (size, size))
        self.shadow, self.lanes, self.roofs, self.greens = (Image.new('L', (size, size)) for _ in range(4))
        self.draw, self.dark, self.way, self.tiled, self.grown = (
            ImageDraw.Draw(layer) for layer in (self.ink, self.shadow, self.lanes, self.roofs, self.greens))

    def spots(self, points):
        return [tuple((np.array(p, float) - self.origin) * self.fine) for p in points]

    def fill(self, points, tone, of='wall'):
        spots = self.spots(points)
        self.draw.polygon(spots, fill=(*np.clip(tone, 0, 255).astype(int).tolist(), 255))
        self.tiled.polygon(spots, fill=255 if of == 'roof' else 0)
        self.grown.polygon(spots, fill=255 if of == 'green' else 0)

    def box(self, x, y, w, h, tone, of='wall'):
        self.fill([(x, y), (x + w, y), (x + w, y - h), (x, y - h)], tone, of)

    def round(self, x, y, rx, ry, tone, of='wall'):
        turn = np.linspace(0, 2 * np.pi, 18)
        self.fill(list(zip(x + np.cos(turn) * rx, y + np.sin(turn) * ry)), tone, of)


def building(easel, kind, x, y, w, source, tiled):
    """One upright building with its foot at (x, y). Gives back where its windows are."""
    wall = rgb(source.choice(STONES)) * source.uniform(0.9, 1.06)
    roof = rgb(source.choice(CLAYS if source.random() < tiled else SLATES)) * source.uniform(0.92, 1.08)
    left, deep = x - w / 2, w * 0.2
    panes = []

    def rows(x0, width, foot, tall, across, down):
        for i in range(across):
            for j in range(down):
                px, py = x0 + width * (i + 0.5) / across, foot - tall * (j + 0.62) / down
                easel.box(px - 0.5, py + 0.8, 1.0, 1.6, wall * 0.34)
                panes.append((px, py))

    def block(x0, width, tall, rise, front=False):
        """Walls and a roof, whose gable faces the front or the side."""
        right, top = x0 + width, y - tall
        easel.dark.polygon(easel.spots([(x0 + 2, y + 1), (right + deep + 7, y + 2.5), (right + deep + 7, y - tall * 0.55), (right, y - tall)]), fill=150)
        easel.fill([(right, y), (right + deep, y - deep * 0.55), (right + deep, top - deep * 0.55), (right, top)], wall * 0.56)
        easel.box(x0, y, width, tall, wall)
        easel.box(x0, y, width * 0.16, tall, wall * 1.1)
        if front:
            peak = ((x0 + right) / 2, top - rise)
            back = (peak[0] + deep, peak[1] - deep * 0.55)
            easel.fill([(x0, top), (right, top), peak], wall * 0.96)
            easel.fill([(right + 0.7, top + 0.8), (right + deep + 0.7, top - deep * 0.55 + 0.8), back, peak], roof * 0.72, 'roof')
            easel.fill([(x0 - 0.8, top + 0.9), (x0 + 0.5, top + 0.9), (peak[0], peak[1] + 1.1), (peak[0], peak[1] - 0.4)], roof * 1.25, 'roof')
        else:
            ridge = [(x0 + deep * 0.5, top - rise), (right + deep * 0.5, top - rise)]
            easel.fill([(right, top), (right + deep, top - deep * 0.55), ridge[1]], wall * 0.5)
            easel.fill([(x0 - 0.7, top + 0.7), (right + 0.5, top + 0.7), ridge[1], ridge[0]], roof, 'roof')
            easel.fill([ridge[0], ridge[1], (ridge[1][0], ridge[1][1] + 0.7), (ridge[0][0], ridge[0][1] + 0.7)], roof * 1.32, 'roof')

    def stack(px, foot, tall, wide, tone):
        easel.fill([(px - wide, foot), (px + wide, foot), (px + wide * 0.62, foot - tall), (px - wide * 0.62, foot - tall)], tone)
        easel.fill([(px + wide * 0.2, foot), (px + wide, foot), (px + wide * 0.62, foot - tall), (px + wide * 0.12, foot - tall)], tone * 0.64)
        easel.box(px - wide * 0.8, foot - tall + 0.9, wide * 1.6, 1.1, tone * 0.8)

    brick = rgb('7f6050') * source.uniform(0.9, 1.05)
    if kind == 'church':
        nave = w * 0.62
        block(left + w * 0.34, nave, w * 0.34, w * 0.27)
        rows(left + w * 0.38, nave * 0.92, y, w * 0.34, 3, 1)
        wide, tall = w * 0.3, w * source.uniform(0.72, 0.84)
        easel.fill([(left + wide, y), (left + wide * 1.35, y - 0.8), (left + wide * 1.35, y - tall - 0.8), (left + wide, y - tall)], wall * 0.55)
        easel.box(left, y, wide, tall, wall * 1.04)
        easel.box(left + wide * 0.36, y - tall * 0.66, wide * 0.28, tall * 0.2, wall * 0.36)
        if source.random() < 0.7:
            tip = (left + wide * 0.6, y - tall - w * 0.62)
            easel.fill([(left - 0.3, y - tall), (left + wide * 0.62, y - tall), tip], roof * 1.18, 'roof')
            easel.fill([(left + wide * 0.62, y - tall), (left + wide * 1.38, y - tall - 0.6), tip], roof * 0.7, 'roof')
        else:
            for i in range(3):
                easel.box(left + wide * (i * 0.38), y - tall + 0.1, wide * 0.22, 1.5, wall * 1.06)
    elif kind == 'mill':
        stack(left + w * 0.86, y - 3, w * 0.95, w * 0.062, brick)
        block(left, w * 0.8, w * 0.42, w * 0.12)
        rows(left, w * 0.8, y, w * 0.42, 5, 3)
    elif kind == 'kiln':
        tall = w * 1.35
        curve = [(-0.5, 0), (-0.49, -0.28), (-0.34, -0.6), (-0.17, -0.84), (-0.15, -1), (0.15, -1), (0.17, -0.84), (0.34, -0.6), (0.49, -0.28), (0.5, 0)]
        easel.dark.polygon(easel.spots([(left + 2, y + 1), (left + w + 6, y + 2), (left + w + 5, y - tall * 0.4), (x, y - tall * 0.6)]), fill=140)
        easel.fill([(x + a * w, y + b * tall) for a, b in curve], brick)
        easel.fill([(x + w * 0.1, y), *[(x + a * w, y + b * tall) for a, b in reversed(curve[5:])], (x + w * 0.04, y - tall)], brick * 0.62)
        easel.box(x - w * 0.14, y, w * 0.24, w * 0.3, brick * 0.32)
        panes.append((x - w * 0.02, y - w * 0.12))
    else:
        front = source.random() < 0.4
        tall = w * (0.62 if front else 0.42)
        stack(left + w * source.uniform(0.2, 0.75), y - tall - w * 0.12, w * 0.34, w * 0.06, brick)
        block(left, w, tall, w * (0.5 if front else 0.32), front)
        rows(left, w, y, tall, 2 if front else 3, 1 if tall < 6 else 2)
    return panes


FINE = 4 * SCALE  # What is built is drawn four times larger and then brought down.


class Built:
    """What stands on the land, over the whole of it: anything at all, roofs, and greenery that was drawn by hand."""

    def __init__(self):
        self.any, self.roofs, self.greens = (np.zeros((H, W), np.float32) for _ in range(3))


def set_down(color, built, easel, cx, cy, reach, around, ink, shadow, lane, bleed):
    """Lays an easel over the land. `around` is how much of the country's own color it takes on, `bleed` how far that is gathered."""
    small = round(2 * reach * SCALE)
    px, py = (int(round(v)) for v in pixel(cx - reach, cy - reach))
    rows, columns = slice(max(0, py), min(H, py + small)), slice(max(0, px), min(W, px + small))
    crop = lambda picture: np.asarray(picture.resize((small, small), Image.Resampling.LANCZOS), np.float32)[
        rows.start - py:rows.stop - py, columns.start - px:columns.stop - px]
    patch = color[rows, columns]
    near = gaussian_filter(patch, (bleed, bleed, 0))
    patch += (rgb('a89a72') - patch) * (gaussian_filter(crop(easel.lanes), 2.4) / 255 * lane)[..., None]
    patch *= (1 - gaussian_filter(crop(easel.shadow), 1.3) / 255 * shadow)[..., None]
    drawn = crop(easel.ink)
    # A breath of the country's own color, so that the stone belongs to it.
    patch += (mix(drawn[..., :3], near, around) - patch) * (drawn[..., 3:] / 255 * ink)
    color[rows, columns] = patch
    alpha = drawn[..., 3] / 255
    for whole, part in ((built.any, alpha), (built.roofs, alpha * crop(easel.roofs) / 255), (built.greens, alpha * crop(easel.greens) / 255)):
        whole[rows, columns] = np.maximum(whole[rows, columns], part)
    return rows, columns, alpha


def settle(color, built, clear, routes, shore):
    """Church towers, mills and gabled houses close behind the towns. Gives back the windows that can be seen."""
    reach = 150
    windows = []
    field_at = lambda field, x, y: field[np.clip(pixel(x, y)[1], 0, H - 1).astype(int), np.clip(pixel(x, y)[0], 0, W - 1).astype(int)]
    for number, (name, (_, tiled)) in enumerate((HUBS | dict.fromkeys(HAMLETS, (0, 0.5))).items()):
        source = np.random.default_rng(4100 + number)
        left, top, right, bottom = BOXES[name]
        cx, cy = (left + right) / 2, (top + bottom) / 2
        easel = Easel(cx, cy, reach, FINE)
        hub = name in HUBS
        works = 'kiln' if name == 'stoke-on-trent' else 'mill'
        wanted = ['church', works, *(['house', 'house', 'house', 'house', works, 'house', 'house', 'house', 'house'] if hub else ['house', 'house'])]
        if not hub and number % 2:
            wanted[1] = 'house'
        placed, homes = [], []
        for turn, kind in enumerate(wanted):
            w = {'church': 25, 'mill': 27, 'kiln': 11, 'house': 13}[kind] * source.uniform(0.88, 1.14, 900)
            h = w * {'church': 1.3, 'mill': 0.75, 'kiln': 1.35, 'house': 0.85}[kind]
            x, y = source.uniform(left - 46, right + 46, 900), source.uniform(top - 26, bottom + 40, 900)
            # A foot may stand behind the town itself, never the rest of it, and never on a road or in the water.
            fits = np.ones(900, bool)
            for across in (-0.6, 0, 0.6):
                for up in (0, 0.5, 1):
                    spot = x + across * w, y - up * h
                    fits &= (field_at(clear, *spot) > (2 if up else -3)) & (field_at(routes, *spot) > 12)
                    fits &= (up > 0) | (field_at(shore, *spot) > 4)
            for a, d, b, e in placed:
                fits &= (abs(x - a) > (w + b) * 0.52) | (y - d < -h * 0.42) | (y - d > e * 0.42)
            away = np.hypot(np.maximum(0, np.maximum(left - x, x - right)), np.maximum(0, np.maximum(top - y, y - bottom)))
            # Close to the town and to one another. The larger places have a second quarter, away from the first.
            old, group = (placed[:6], placed[6:]) if turn > 5 else ([], placed)
            cost = away * 1.1 + source.uniform(0, 14, 900) + (y > bottom) * 10
            if group:
                cost += np.minimum(60, np.min([np.hypot(x - a, (y - d) * 1.6) for a, d, *_ in group], axis=0)) * 0.55
            if old:
                cost += (np.min([np.hypot(x - a, y - d) for a, d, *_ in old], axis=0) < 48) * 70
            i = int(np.argmin(np.where(fits, cost, np.inf)))
            if fits[i] and cost[i] < 66:
                placed.append((x[i], y[i], w[i], h[i]))
                homes.append((x[i], y[i], w[i], kind))
        # Trodden ground before the doors.
        for x, y, w, _ in homes:
            easel.way.ellipse([*easel.spots([(x - w * 0.8, y - 2.4)])[0], *easel.spots([(x + w * 0.85, y + 4.2)])[0]], fill=130)
        panes = []
        for number_of, (x, y, w, kind) in enumerate(sorted(homes, key=lambda home: home[1])):
            panes += [(number_of, pane) for pane in building(easel, kind, x, y, w, source, tiled)]
        # A window counts if its dark glass still shows once the houses before it are drawn, off the roads and beside the town.
        for house, (x, y) in panes:
            glass = easel.ink.getpixel(tuple(int(v) for v in easel.spots([(x, y)])[0]))
            if sum(glass[:3]) < 200 and field_at(clear, x, y) > 3 and field_at(routes, x, y) > 11:
                windows.append((name, f'{name}-{house}', x, y))
        set_down(color, built, easel, cx, cy, reach, around=0.2, ink=0.95, shadow=0.7, lane=0.6, bleed=14)
    return windows


def tree(easel, x, y, r, source):
    tone = rgb('5f7647') * source.uniform(0.88, 1.08)
    easel.dark.ellipse([*easel.spots([(x - r * 0.4, y - r * 0.4)])[0], *easel.spots([(x + r * 1.9, y + r * 0.6)])[0]], fill=110)
    easel.round(x, y - r * 0.8, r, r * 0.95, tone * 0.7, 'green')
    easel.round(x - r * 0.18, y - r * 1.0, r * 0.72, r * 0.66, tone, 'green')
    easel.round(x - r * 0.32, y - r * 1.18, r * 0.36, r * 0.32, tone * 1.22, 'green')


def stone_wall(easel, points, tall=1.7):
    tone = rgb('9a8f7b')
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        easel.dark.polygon(easel.spots([(x0, y0), (x1, y1), (x1 + 3, y1 + 1), (x0 + 3, y0 + 1)]), fill=90)
        easel.fill([(x0, y0), (x1, y1), (x1, y1 - tall), (x0, y0 - tall)], tone * 0.82)
        easel.fill([(x0, y0 - tall), (x1, y1 - tall), (x1, y1 - tall - 0.6), (x0, y0 - tall - 0.6)], tone * 1.12)


# What a traveller passes between the towns: middle, greatest width and height, and what is there. Drawn in this
# order from seed 9200 on. Each is written around (0, 0), the middle of its foot. A place with no room is left out.
def farmstead(e, s):
    stone_wall(e, [(-23, -1), (-9, 0), (6, 0)])
    building(e, 'house', -13, -4, 13, s, 0)
    building(e, 'house', 6, -4, 17, s, 1)
    for x in (18, 22):
        e.round(x, -2.2, 2.4, 2.6, rgb('b79f63')), e.round(x - 0.6, -3, 1.4, 1.5, rgb('cdb578'))


def potbank(e, s):
    building(e, 'house', 11, -1, 17, s, 1)
    building(e, 'kiln', -15, -1, 11, s, 1), building(e, 'kiln', -3, 0, 11.5, s, 1)


def mansion(e, s):
    tree(e, -20, -2, 4, s), tree(e, 20, -3, 3.6, s)
    building(e, 'house', -7, -5, 15, s, 0), building(e, 'house', 6, -4, 18, s, 0)
    stone_wall(e, [(-22, 0), (-3, 0)]), stone_wall(e, [(3, 0), (22, 0)])


def viaduct(e, s):
    brick, tall = rgb('87685a'), 15
    e.dark.polygon(e.spots([(-22, 1), (26, 2.5), (27, -tall * 0.5), (22, -tall)]), fill=130)
    e.box(-24, 0, 48, tall, brick)
    e.box(-24, -tall, 48, 1.4, brick * 1.28)
    for x in (-15, 0, 15):
        arch = [(x - 5, 0.4), (x - 5, -7), *[(x + np.cos(a) * 5, -7 - np.sin(a) * 5) for a in np.linspace(np.pi, 0, 12)], (x + 5, 0.4)]
        e.fill(arch, rgb('4b5240'))
        e.fill([(x + 3.4, 0.4), (x + 5, 0.4), (x + 5, -7), (x + 3.4, -9.6)], brick * 0.62)
    for x, y, r in ((-22, -9, 5), (22, -10, 5.4), (-24, -2, 6), (24, -1, 6), (-18, 1.5, 4.4), (18, 2, 4.6), (-7.5, 2.4, 3), (8, 2.8, 2.6)):
        tree(e, x, y, r, s)


def millyard(e, s):
    building(e, 'mill', -9, -3, 25, s, 0)
    building(e, 'house', 14, -2, 13, s, 1), building(e, 'house', 22, 0, 9, s, 1)
    stone_wall(e, [(-24, 0), (4, 0)])


def minster(e, s):
    tree(e, -16, 0, 3, s)
    building(e, 'church', 0, 0, 24, s, 0)
    stone_wall(e, [(-6, 1), (17, 1)])


def shops(e, s):
    for x in (-13, -1, 11):
        building(e, 'house', x, -1, 11.5, s, 0.8)
        for beam in (-3.2, 0, 3.2):
            e.box(x + beam - 0.25, -1, 0.5, 4.4, rgb('54483b'))


def brewhouse(e, s):
    building(e, 'house', -10, -2, 17, s, 0), building(e, 'house', 8, -1, 16, s, 1)
    e.box(17, -1, 2.4, 12, rgb('7f6050')), e.box(18.4, -1, 1, 12, rgb('55413a'))
    for x in (-19, -17):
        e.round(x, -1, 1.1, 1.3, rgb('7c6140'))


def manor(e, s):
    for x, y, r in ((-19, 0, 4.4), (-15, 1.5, 3), (17, 0, 4), (20, 2, 3)):
        tree(e, x, y, r, s)
    building(e, 'house', -4, -3, 17, s, 1), building(e, 'house', 8, -2, 14, s, 1)


def foundry(e, s):
    building(e, 'mill', -4, -2, 22, s, 0)
    e.fill([(8, 0), (18, 0), (14.6, -4.4), (12, -5)], rgb('4a4a48')), e.fill([(8, 0), (12, -5), (12.8, -2)], rgb('6a6a66'))


def terrace(e, s):
    for i, x in enumerate((-13, -4.6, 3.8, 12.2)):
        building(e, 'house', x, -1 - i * 0.2, 9, s, 1 if i % 2 else 0.6)


def tannery(e, s):
    building(e, 'house', -7, -3, 13, s, 1), building(e, 'house', 8, 0, 12, s, 0)
    stone_wall(e, [(-15, 0), (-1, 0)])


def ruin(e, s):
    stone = rgb('938a7b')
    e.dark.polygon(e.spots([(-6, 1), (20, 2), (16, -9), (6, -18)]), fill=120)
    e.fill([(-20, 0), (-20, -6), (-17, -8), (-14, -5), (-10, -7), (-6, -4), (-6, 0)], stone * 0.86)
    e.fill([(-6, 0), (-6, -17), (-4, -20), (-2, -17.5), (0, -21), (3, -18), (4, -14), (4, 0)], stone)
    e.fill([(4, 0), (4, -14), (7, -12), (7, -1)], stone * 0.6)
    e.fill([(7, 0), (7, -5), (11, -7), (14, -3), (18, -4), (19, 0)], stone * 0.8)
    e.box(-2.2, -8, 2, 4, stone * 0.4), e.box(-14, 0, 3, 3.4, stone * 0.42)


def market(e, s):
    building(e, 'church', -7, -2, 20, s, 1)
    for x in (10, 18):
        e.fill([(x - 3.4, 0), (x + 3.4, 0), (x + 3, -3), (x - 3, -3)], rgb('8c8069')), e.fill([(x - 4, -3), (x + 4, -3), (x, -7)], rgb('c0ae8c')), e.fill([(x, -3), (x + 4, -3), (x, -7)], rgb('8e7d62'))


def row(e, s):
    e.way.line(e.spots([(-22, 3), (-6, 2.4), (22, 3), (24, -14)]), fill=170, width=round(3 * FINE))
    for i in range(5):
        building(e, 'house', -17 + i * 8.3, 0, 8.8, s, 1)


def orchard(e, s):
    for line, y in enumerate((-10, -5, 0)):
        for x in range(4 if line else 3):
            tree(e, -13 + x * 5.4 + line, y, 2.2, s)
    building(e, 'house', 11, 0, 9, s, 1)


LANDMARKS = [
    (172, 175, 48, 23, farmstead), (480, 158, 44, 18, potbank), (683, 191, 48, 25, mansion), (390, 294, 54, 27, viaduct),
    (642, 340, 54, 24, millyard), (184, 370, 39, 36, minster), (401, 470, 40, 16, shops), (752, 549, 42, 22, brewhouse),
    (928, 449, 44, 30, manor), (173, 560, 40, 25, foundry), (491, 596, 38, 21, terrace), (687, 586, 34, 19, tannery),
    (353, 710, 43, 25, ruin), (557, 865, 43, 32, market), (754, 851, 45, 19, row), (162, 942, 32, 19, orchard),
]
BRIDGES = [(301, 734, 26, 9), (655, 288, 24, 8)]


def tokens_apart(x, y):
    """Map units from the nearest barge or engine, whether or not one is there yet."""
    best = np.full(x.shape, 9999, np.float32)
    for token in GEOMETRY['tokens']:
        turn, scale = np.deg2rad(token['angle']), token['scale']
        dx, dy = x - token['x'], y - token['y']
        along, across = dx * np.cos(turn) + dy * np.sin(turn), dy * np.cos(turn) - dx * np.sin(turn)
        half = 31 / 2 * scale
        best = np.minimum(best, np.hypot(np.maximum(0, abs(along) - (64 / 2 * scale - half)), across) - half)
    return best


def furnish(color, built, clear, routes, shore, water):
    """Farms, chapels and yards along the roads between the towns, and two bridges. Fainter than any town, and unlit.
    Gives back where each one stands, so that it can be kept quiet in either light."""
    marks = []
    at = lambda field, x, y: field[np.clip(pixel(x, y)[1], 0, H - 1).astype(int), np.clip(pixel(x, y)[0], 0, W - 1).astype(int)]
    shifts = sorted(((dx, dy) for dx in range(-12, 13, 2) for dy in range(-12, 13, 2) if np.hypot(dx, dy) <= 12), key=lambda d: np.hypot(*d))
    taken = built.any.copy()
    for number, (cx, cy, wide, high, draw) in enumerate(LANDMARKS):
        gx, gy = np.meshgrid(np.arange(-wide / 2, wide / 2 + 1, 2), np.arange(-high / 2, high / 2 + 1, 2))
        spot = next(((cx + dx, cy + dy) for dx, dy in shifts for x, y in [(cx + dx + gx, cy + dy + gy)] if (
            at(clear, x, y).min() > 14 and at(routes, x, y).min() > 13 and at(shore, x, y).min() > 3
            and tokens_apart(x, y).min() > 8 and at(taken, x, y).max() < 0.05)), None)
        if spot is None:
            print(f'no room for {draw.__name__}')
            continue
        source = np.random.default_rng(9200 + number)
        reach = 48
        # Its foot is the lower edge of its place.
        easel = Easel(-0.0, -0.0, reach, FINE)
        draw(easel, source)
        ground = easel.spots([(-wide * 0.46, -3)])[0], easel.spots([(wide * 0.46, 3.6)])[0]
        easel.way.ellipse([*ground[0], *ground[1]], fill=120)
        rows, columns, alpha = set_down(color, built, easel, spot[0], spot[1] + high / 2 - 2, reach,
                                        around=source.uniform(0.38, 0.48), ink=source.uniform(0.58, 0.68), shadow=0.30, lane=0.26, bleed=9)
        taken[rows, columns] = np.maximum(taken[rows, columns], alpha)
        marks.append((draw.__name__, rows, columns, alpha))
    for cx, cy, long, broad in BRIDGES:
        px, py = (int(v) for v in pixel(cx, cy))
        around = np.s_[py - 28:py + 29, px - 28:px + 29]
        wy, wx = np.nonzero(water[around] > 0.5)
        if len(wx) < 40:
            print('no river under a bridge')
            continue
        # The river runs along the longest axis of the water about here. The bridge lies across it.
        flow = np.linalg.eigh(np.cov(wx, wy))[1][:, 1]
        across = np.array([-flow[1], flow[0]]) * (1 if -flow[1] >= 0 else -1)
        middle = np.array([cx, cy], float)
        for _ in range(3):
            reach_of = np.linspace(-long / 2, long / 2, 53)
            wet = at(water, *(middle[:, None] + across[:, None] * reach_of)) > 0.5
            if wet.any():
                middle = middle + across * reach_of[wet].mean()
        ends = np.array([middle - across * long / 2, middle + across * long / 2])
        if not wet.any() or (at(shore, ends[:, 0], ends[:, 1]) < 1.2).any() or at(taken, *ends.T).max() > 0.1:
            print('no dry footing for a bridge')
            continue
        easel = Easel(0, 0, 24, FINE)
        stone, half = rgb('a39a86'), broad / 2 * 0.62
        side = np.array([-across[1], across[0]]) * (1 if across[0] >= 0 else -1)
        lay = lambda a0, a1, b0, b1: [across * a0 + side * b0, across * a1 + side * b0, across * a1 + side * b1, across * a0 + side * b1]
        easel.dark.polygon(easel.spots([p + np.array([2, 2.5]) for p in lay(-long / 2, long / 2, -half, half)]), fill=170)
        easel.fill(lay(-long / 2, long / 2, half, half + 2.4), stone * 0.62)
        for a in (-4.2, 0, 4.2):
            easel.fill(lay(a - 1.5, a + 1.5, half + 0.5, half + 2.5), stone * 0.3)
        easel.fill(lay(-long / 2, long / 2, -half, half), stone * 0.94)
        easel.fill(lay(-long / 2, long / 2, -half, -half + 0.8), stone * 1.2)
        easel.fill(lay(-long / 2, long / 2, half - 0.8, half), stone * 1.12)
        rows, columns, alpha = set_down(color, built, easel, *middle, 24, around=0.38, ink=0.68, shadow=0.30, lane=0.26, bleed=9)
        marks.append(('bridge', rows, columns, alpha))
    return marks


def countryside():
    rng = np.random.default_rng(1770)
    clear, routes = from_towns(X, Y), from_routes()
    warp_x, warp_y = noise(170, 3, 11) - 0.5, noise(170, 3, 12) - 0.5
    south = step(260, 860, Y + warp_y * 420)
    hills = noise(230, 5, 21, gain=0.4)
    ridges = 1 - np.abs(noise(250, 5, 25, gain=0.42) * 2 - 1) * 2.2
    upland = step(0.47, 0.64, noise(330, 4, 22) + (hills - 0.5) * 0.4)
    meadow = mix(rgb('687c48'), rgb('7d8c51'), step(0.34, 0.66, noise(150, 4, 23)))
    heath = mix(rgb('9c8356'), rgb('877a50'), step(0.35, 0.65, noise(120, 4, 24)))
    color = mix(meadow, heath, np.clip(upland * 0.42 + south * 0.5, 0, 0.88))

    # Eight valleys. All that is sown in one of them has its soil in common, and runs down the same slope.
    valleys = np.array([[60, 40], [430, 130], [860, 190], [1150, 420], [150, 560], [620, 600], [980, 860], [330, 940]], np.float32)
    soils = np.array([rgb(c) for c in ('6f8450', '7c9156', '687c48', '808a55', '8a8652', '938554', '9c8356', '8b8a58')])
    slope_y, slope_x = np.gradient(gaussian_filter(hills, 60))
    headings = []
    for x, y in valleys:
        px, py = (int(np.clip(v, 0, limit - 1)) for v, limit in zip(pixel(x, y), (W, H)))
        headings.append(np.arctan2(slope_y[py, px], slope_x[py, px]))

    # Crooked fields: every pixel belongs to its nearest seed, and hedges run where two seeds are equally near.
    seeds = np.column_stack([rng.uniform(-60, W + 60, 2300), rng.uniform(-60, H + 60, 2300)])
    pull = 95 * SCALE
    edge_x, edge_y = (noise(13, 3, 13) - 0.5) * 7 * SCALE, (noise(13, 3, 14) - 0.5) * 7 * SCALE
    near, which = cKDTree(seeds * [1, 1.35]).query(np.column_stack(
        [(XX + warp_x * pull + edge_x).ravel(), ((YY + warp_y * pull + edge_y) * 1.35).ravel()]), 2, workers=-1)
    field, beside = which[:, 0].reshape(H, W), which[:, 1].reshape(H, W)
    gap = ((near[:, 1] - near[:, 0]) / SCALE).reshape(H, W).astype(np.float32)
    seed_x, seed_y = seeds[:, 0] / SCALE + CENTER[0] - LAND[0] / 2, seeds[:, 1] / SCALE + CENTER[1] - LAND[1] / 2
    valley = cKDTree(valleys).query(np.column_stack([seed_x, seed_y]))[1]
    crops = np.array([rgb(c) for c in ('6a8648', '7f934f', '8f9858', 'a5925c', 'ab9863', '738a4f', '877b50', '627c44')])
    sown = rng.integers(0, len(crops), len(seeds))
    barley = np.isin(sown, (3, 4, 6)).astype(np.float32)
    crop = mix(crops[sown], soils[valley], 0.65) * rng.uniform(0.96, 1.04, (len(seeds), 1))
    # One crop runs into the next over two to five units.
    feather = 2 + 3 * noise(60, 2, 34)
    own, other = crop[field].astype(np.float32), crop[beside].astype(np.float32)
    tilled = mix((own + other) / 2, own, step(0, 1, gap / feather))
    farmed = step(0.36, 0.5, noise(230, 4, 31)) * (1 - step(0.62, 0.9, ridges) * 0.5) * step(4, 22, clear)
    slant = (np.array(headings)[valley] + rng.uniform(-0.21, 0.21, len(seeds)))[field]
    furrow = np.sin((X * np.cos(slant) + Y * np.sin(slant) + (hills - 0.5) * 60) * 1.35) * 0.035 * step(0.35, 0.6, noise(24, 3, 32))
    color = mix(color, tilled, farmed * 0.46)
    grain = mix((barley[field] + barley[beside]) / 2, barley[field], step(0, 1, gap / feather)) * farmed

    # Hills, all lit from the upper left, with the lightest of an engraver's contour strokes on the open ones.
    contour = np.sin((hills + ridges * 0.12) * 190 + warp_x * 9) * 0.036 * (1 - farmed) * step(0.35, 0.6, noise(40, 3, 33))
    light = 1 + np.clip(relief(hills, 14) * 130, -0.24, 0.24) + np.clip(relief(ridges, 9) * 13, -0.16, 0.16)
    # Folds of the ground itself: spurs and dry valleys that a walker would notice, crisp but shallow.
    folds = noise(74, 5, 26, gain=0.5) + ridges * 0.12
    light += np.clip(relief(folds, 2.6) * 34, -0.18, 0.22) * step(6, 30, clear)
    light += (noise(5, 3, 41) - 0.5) * 0.1 + (noise(11, 3, 43) - 0.5) * 0.2 + (noise(46, 4, 42) - 0.5) * 0.24
    color = color * np.clip(light, 0.5, 1.5)[..., None]
    color = mix(color, brushed(color.astype(np.float32), 3), 0.25) * (1 + furrow * farmed + contour)[..., None]
    # Not every field has a hedge: almost half of their length is broken, or was never there.
    hedged = step(0.42, 0.5, noise(30, 3, 62)) * np.clip(farmed * 1.2, 0, 1)
    color *= (1 - step(2.6, 0.4, gap) * hedged * 0.12)[..., None]

    track = lanes(rng) * step(0.3, 0.46, noise(26, 3, 51))
    color = mix(color * (1 - gaussian_filter(track, 2.4) * 0.18)[..., None], rgb('c9bc98'), track * 0.5)

    water, shore = rivers()
    bank = np.clip(1 - shore / 7, 0, 1)
    color = mix(color, rgb('5a6442'), bank * 0.42)
    pale = step(2.2, 0.9, shore) * step(0.44, 0.56, noise(17, 3, 54)) * (1 - water)
    color = mix(color, rgb('c6bc98'), pale * 0.55)
    ripple = 0.9 + (noise(9, 3, 52) - 0.5) * 0.18
    color = mix(color, rgb('6f8d96') * ripple[..., None], water * 0.9)
    # The upper bank lies in its own shade, and the lower one catches the light.
    color *= (1 + np.clip(relief(water, 1.6) * 0.8, -0.2, 0.12))[..., None]

    # Woods keep clear of the water and of the towns. Hedges are the same trees in single file.
    dry = 1 - np.clip(bank * 2.2, 0, 1)
    copse = map_coordinates(noise(110, 4, 61), [np.clip(YY + warp_x * 190 * SCALE, 0, H - 1), np.clip(XX + warp_y * 190 * SCALE, 0, W - 1)], order=1)
    open_land = dry * step(8, 60, clear)
    # The wilder east and the river valleys are the most wooded.
    copse = copse + 0.05 * step(700, 1250, X) + 0.03 * step(120, 30, shore)
    heart, margin = step(0.575, 0.625, copse) * open_land, step(0.53, 0.6, copse) * open_land
    # One shade under all the crowns of a wood, which holds them together.
    canopy = gaussian_filter(np.roll(margin, (4, 4), (0, 1)), 5)
    color = mix(color, rgb('344738'), canopy * 0.5).astype(np.float32)
    spacing = 3.2 + 4.6 * (1 - heart)
    trees = plant(color, np.clip(margin + (gap < 2.0) * hedged * dry * 1.2 + 0.02 * dry * step(5, 14, clear), 0, 1), spacing, 71)
    color = mix(color, brushed(color, 3), 0.25).astype(np.float32)
    built = Built()
    windows = settle(color, built, clear, routes, shore)
    marks = furnish(color, built, clear, routes, shore, water)
    bare = 1 - built.any
    ground = {
        'wood': np.maximum(np.maximum(trees, canopy * 0.6) * bare, built.greens), 'grain': grain * bare,
        'ridge': step(0.3, 0.85, ridges) * (1 - farmed * 0.6) * bare, 'path': np.maximum(track * 0.5, pale * 0.6) * bare,
        'water': water * bare, 'roof': built.roofs, 'wall': np.clip(built.any - built.roofs - built.greens, 0, 1), 'field': farmed * bare,
    }
    # Open country, by which the light of the whole is set.
    open_country = (clear > 24) & (routes > 20) & (shore > 5) & (built.any < 0.02)
    return np.clip(color, 0, 255), {k: v.astype(np.float16) for k, v in ground.items()}, windows, marks, open_country


# The color of each kind of ground in either light, and of the cloud: four tones from its folds to its crests, and its lit lips.
PALETTE = {
    'night': {'field': '344b60', 'grain': '3b4c5e', 'wood': '193935', 'ridge': '586e89', 'water': '52768b', 'path': '66788c',
              'roof': '424357', 'wall': '66707f', 'cloud': ('18283d', '2f435d', '516a86', '859bb1'), 'lip': ('b6cde0', 0.34), 'world': '27384e'},
    'day': {'field': 'a2aa6a', 'grain': 'c4a45f', 'wood': '50633e', 'ridge': 'b3ae78', 'water': '71959a', 'path': 'd6bd95',
            'roof': 'a26045', 'wall': 'd6bd95', 'cloud': ('817f78', '9d9b8d', 'cfc6ad', 'f7eacd'), 'lip': ('fff5df', 0.46), 'world': 'd6cdb7'},
}
# Lightness of the open country at its darkest tenth, its middle and its lightest tenth; the ends nothing passes;
# and how much of the painting's own color shows through.
TONES = {'night': ((18, 31, 45), (12, 55), 0.12), 'day': ((36.5, 52.2, 67.2), (27, 80), 0.30)}


def within(value, low, high, soft=5):
    """Bends what runs past either end back inside, instead of cutting it off."""
    value = np.where(value > high - soft, high - soft * np.exp(-(value - high + soft) / soft), value)
    return np.where(value < low + soft, low + soft * np.exp((value - low - soft) / soft), value)


def in_light(land, ground, marks, open_country, theme):
    """The painting by moonlight or by sun: what was light stays the lighter, and every kind of ground takes its own color."""
    levels, ends, own = TONES[theme]
    lab = to_lab(land)
    light = lab[..., 0]
    ground = {k: v.astype(np.float32) for k, v in ground.items()}
    if theme == 'day':
        # The sun stands in the northwest, and the southeastern valleys are in the lee of it.
        sun = np.exp(-(((X - 260) / 220) ** 2 + ((Y - 240) / 180) ** 2) / 2)
        light = light + 5 * sun * (0.35 + 0.65 * ground['field']) * (1 - ground['wood'])
        light -= 3 * step(620, 1050, X * 0.6 + Y * 0.6) * (1 - ground['ridge'])
    else:
        light = light + 3 * ground['ridge'] * step(1100, 200, X * 0.6 + Y * 0.6)
    marks_at = np.percentile(light[open_country], (10, 50, 90))
    below, above = (levels[1] - levels[0]) / (marks_at[1] - marks_at[0]), (levels[2] - levels[1]) / (marks_at[2] - marks_at[1])
    light = levels[1] + (light - marks_at[1]) * np.where(light < marks_at[1], below, above)

    colors = PALETTE[theme]
    of = {k: to_lab(rgb(colors[k])[None, None])[0, 0] for k in ground}
    target = np.broadcast_to(of['field'], lab.shape).copy()
    for kind in ('grain', 'ridge', 'wood', 'path', 'water', 'wall', 'roof'):
        target = mix(target, of[kind], np.clip(ground[kind], 0, 1))
    # Water, paths and what is built are known by how light they are as much as by their color.
    for kind, much in (('water', 0.75), ('path', 0.3), ('roof', 0.35 if theme == 'night' else 0.2), ('wall', 0.35 if theme == 'night' else 0.15)):
        light = mix(light, of[kind][0] + (light - levels[1]) * 0.35, ground[kind] * much)
    light = within(light, *ends)
    # In the shade a color is weaker, and in the light it is stronger.
    # Leaves, corn and water would turn to paint and rust if they followed it all the way.
    most = 1.25 - 0.3 * np.max([ground[kind] for kind in ('wood', 'grain', 'water', 'roof')], axis=0)
    tint = target[..., 1:] * np.clip(light / np.maximum(target[..., 0], 1), 0.45, most)[..., None]
    tint *= (1 - 0.16 * ground['grain'] - 0.12 * ground['wood'])[..., None]
    hand = own * (1 - 0.8 * np.maximum(ground['wood'], ground['water'])) + (0.25 if theme == 'day' else 0.0) * ground['wall']
    tint = mix(tint, lab[..., 1:], hand)
    for _, rows, columns, alpha in marks:
        # Seen in passing: a landmark stands off the country around it by a few steps of lightness and no more.
        part, hue = light[rows, columns], tint[rows, columns]
        inside, ring = alpha > 0.5, (gaussian_filter((alpha > 0.5).astype(np.float32), 9) > 0.02) & (alpha < 0.05)
        base, calm = np.median(part[ring]), np.median(hue[ring], axis=0)
        off = np.abs(part[inside] - base)
        scale = min(5.2 / max(np.median(off), 0.1), 10 / max(np.percentile(off, 95), 0.1), 1.4)
        part += (base + (part - base) * scale - part) * alpha
        hue += (calm + (hue - calm) * 0.55 - hue) * alpha[..., None]
    return from_lab(np.dstack([light, tint]))


def lamplight(picture, windows):
    """A lamp behind a few windows of the working towns: a small bright core and little around it."""
    near, close, core = (np.zeros((H, W), np.float32) for _ in range(3))
    for name, (most, _) in HUBS.items():
        here = [w for w in windows if w[0] == name]
        order = np.random.default_rng(len(name)).permutation(len(here))
        chosen, per_house = [], {}
        for i in order:
            _, house, x, y = here[i]
            if len(chosen) == most:
                break
            if per_house.get(house, 0) == 2 or any(np.hypot(x - a, y - b) < 4 for a, b in chosen):
                continue
            per_house[house] = per_house.get(house, 0) + 1
            chosen.append((x, y))
        for x, y in chosen:
            px, py = pixel(x, y)
            r = int(40 * SCALE)
            rows, columns = slice(max(0, int(py) - r), int(py) + r), slice(max(0, int(px) - r), int(px) + r)
            away = ((XX[rows, columns] - px) ** 2 + (YY[rows, columns] - py) ** 2) / SCALE ** 2
            for layer, sigma in ((near, 12), (close, 4), (core, 1.2)):
                layer[rows, columns] = np.maximum(layer[rows, columns], np.exp(-away / (2 * sigma ** 2)))
    for layer, color, much in ((near, 'd56529', 0.11), (close, 'ff9d40', 0.40), (core, 'ffdc8b', 0.90)):
        picture = mix(picture, rgb(color), layer * much)
    return picture


def cloudscape(x0, y0, width, height, columns, rows):
    """The cloud over a part of the world, in map units from the middle of the map: how thick it is, how high its
    folds stand, how much light they catch, and the small puffs along its edge. Whoever asks for the same place gets the same cloud."""
    unit = width / columns
    pad = 170  # The folds are bent sideways, so what lies a little outside is needed as well.
    wide, high = columns + round(2 * pad / unit), rows + round(2 * pad / unit)
    left, top = x0 - (wide - columns) / 2 * unit, y0 - (high - rows) / 2 * unit

    def field(size, octaves, seed, gain=0.5):
        total, reach, weight = np.zeros((high, wide), np.float32), 0.0, 1.0
        for octave in range(octaves):
            if size < unit * 1.5:
                break
            grid = np.random.default_rng([seed, octave]).random((int(5200 / size) + 6, int(5200 / size) + 6)).astype(np.float32)
            at = lambda v: (v + 2600) / size + 2
            box = (at(left), at(top), at(left + wide * unit), at(top + high * unit))
            total += np.asarray(Image.fromarray(grid).resize((wide, high), Image.Resampling.BICUBIC, box=box)) * weight
            reach += weight
            weight *= gain
            size /= 2
        return total / reach

    grid = np.mgrid[0:high, 0:wide].astype(np.float32)
    bend = [(field(420, 3, seed) - 0.5) * 330 / unit for seed in (81, 82)]
    inner = np.s_[(high - rows) // 2:(high - rows) // 2 + rows, (wide - columns) // 2:(wide - columns) // 2 + columns]

    def curled(source, much, mean, spread):
        moved = map_coordinates(source, [grid[0] + bend[0] * much, grid[1] + bend[1] * much], order=1, mode='nearest')
        return (moved - mean) / spread

    body = curled(field(520, 7, 83, 0.54), 0.55, 0.5, 0.105)
    # Billows are folded noise: round on top, with dark creases between them. Wisps are torn off them by the wind.
    folds = sum(np.abs(field(size, 4, seed, 0.5) - 0.5) * weight for size, seed, weight in ((230, 85, 1), (105, 86, 0.6)))
    billow = -curled(folds, 0.5, 0.11, 0.05)
    wisps = curled(field(120, 6, 87, 0.62), 0.8, 0.5, 0.1)
    height = body * 0.5 + billow * 0.36 + wisps * 0.34
    lit = np.zeros_like(height)
    for reach, weight in ((11, 1.5), (4, 0.5)):
        dy, dx = np.gradient(gaussian_filter(height, reach / unit), unit)
        lit -= (dx * 0.72 + dy * 0.7) * weight
    puffs = curled(field(58, 3, 88), 0.3, 0.5, 0.12)
    return body[inner], billow[inner] * 0.6 + wisps[inner] * 0.9, height[inner], lit[inner], puffs[inner]


def banks(x, y, body, billow, puffs, clear):
    """How thick the cloud lies over a point: three banks of unequal reach, and the land looking through in between."""
    d = np.hypot(np.maximum(0, np.abs(x) - 450), np.maximum(0, np.abs(y) - 420))
    turn = np.arctan2(y, x)
    lobe = lambda at, wide: np.exp(-(np.angle(np.exp(1j * (turn - at))) / wide) ** 2)
    # West and northwest, south, and northeast. In the east it breaks open.
    pull = 46 * lobe(-2.75, 0.75) + 40 * lobe(1.75, 0.5) + 34 * lobe(-0.75, 0.4) + 18 * lobe(0.62, 0.22) - 62 * lobe(0.12, 0.26) - 30 * lobe(-1.6, 0.3)
    thick = step(40, 205, d + pull * step(420, 60, d) + 48 * body + 15 * billow + 20 * lobe(-2.45, 0.6) * puffs)
    thick = np.maximum(thick, 0.9 * step(230, 300, d)) * step(14, 72, clear)
    return thick.astype(np.float32), d


STOPS = (-2.4, -0.9, 0.5, 2.2)


def vapor(height, lit, theme, calm=0.0):
    """Masses in the color of the hour, and its light along the upper left of the folds. `calm` flattens them, far away."""
    colors = PALETTE[theme]
    tone = height * 0.72 + np.clip(lit * 22, -1.1, 1.2) * (1 - calm)
    ramp = np.array([rgb(c) for c in colors['cloud']])
    picture = np.dstack([np.interp(tone, STOPS, ramp[:, c]) for c in range(3)]).astype(np.float32)
    lip, much = colors['lip']
    return mix(picture, rgb(lip), step(0.03, 0.075, lit) * step(-0.1, 1.1, height) * (1 - calm) * much)


def clouded(picture, theme, sky):
    """Lays the near cloud over the land, at the full sharpness of the land itself."""
    thick, height, lit = sky
    vapors = vapor(height, lit, theme)
    # A thin veil takes the light out of the land before it hides it.
    veil = thick ** 1.15
    return mix(picture, vapors, np.clip(veil, 0, 1))


def at_rest(height, lit, d):
    """Away from the land the folds grow shallow, so that no streaks draw the eye off the map."""
    calm = step(60, 330, d)
    return (height * (1 - 0.32 * calm)).astype(np.float32), (lit * (1 - 0.5 * calm)).astype(np.float32)


def near_sky():
    x0, y0 = -LAND[0] / 2, -LAND[1] / 2
    body, billow, height, lit, puffs = cloudscape(x0, y0, LAND[0], LAND[1], W, H)
    thick, d = banks(X - CENTER[0], Y - CENTER[1], body, billow, puffs, from_towns(X, Y))
    return thick, *at_rest(height, lit, d)


def framed(picture):
    """Fades the last of the land away under the far cloud, so that no straight edge shows through it."""
    edge = np.minimum(np.minimum(XX, W - XX), np.minimum(YY, H - YY)) / SCALE
    return Image.fromarray(np.dstack([np.clip(picture, 0, 255), step(0, 60, edge) * 255]).astype(np.uint8))


def far_sky(theme):
    """The same cloud out to the end of the world, coarser, from where the land runs out."""
    w, h = 1400, round(1400 * SKY[1] / SKY[0])
    body, billow, height, lit, puffs = cloudscape(-SKY[0] / 2, -SKY[1] / 2, *SKY, w, h)
    unit = SKY[0] / w
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    x, y = (x + 0.5) * unit - SKY[0] / 2, (y + 0.5) * unit - SKY[1] / 2
    thick, d = banks(x, y, body, billow, puffs, from_towns(x + CENTER[0], y + CENTER[1]))
    height, lit = at_rest(height, lit, d)
    beyond = np.maximum(np.abs(x) - LAND[0] / 2, np.abs(y) - LAND[1] / 2)
    vapors = vapor(height, lit, theme, step(0, 600, beyond) * 0.6)
    # Farther out it settles into one quiet backing, and ends in the very color of the page behind it.
    world = rgb(PALETTE[theme]['world'])
    vapors = mix(vapors, world, step(0, 700, beyond) * 0.55)
    inward = np.minimum(np.minimum(x + SKY[0] / 2, SKY[0] / 2 - x), np.minimum(y + SKY[1] / 2, SKY[1] / 2 - y))
    vapors = mix(world, vapors, step(24, 240, inward))
    alpha = mix(step(-240, -60, beyond) * thick, 1, step(-70, -8, beyond)) * step(6, 48, inward)
    return Image.fromarray(np.dstack([np.clip(vapors, 0, 255), alpha * 255]).astype(np.uint8))


def paint(theme, painting, sky):
    land, ground, windows, marks, open_country = painting
    picture = in_light(land, ground, marks, open_country, theme)
    if theme == 'night':
        picture = lamplight(picture, windows)
    path = ASSETS / f'county-{theme}.webp'
    framed(clouded(picture, theme, sky)).filter(ImageFilter.UnsharpMask(0.9, 35, 4)).save(path, quality=82, method=4)
    far_sky(theme).save(ASSETS / f'mist-{theme}.webp', quality=82, method=4)
    return report(theme, path, marks, open_country & (sky[0] < 0.1))


def report(theme, path, marks, seen):
    """Measures the finished file, not what was meant."""
    baked = np.asarray(Image.open(path).convert('RGB'))
    lab = to_lab(baked)
    light = lab[..., 0]
    lines = [f"{theme}: open country L* {' / '.join(f'{v:.1f}' for v in np.percentile(light[seen], (10, 50, 90)))}, "
             f"lamplight {np.mean((light > 60) & (lab[..., 2] > 25)) * 100 if theme == 'night' else 0:.3f}%"]
    for name, rows, columns, alpha in marks:
        part = light[rows, columns]
        ring = (gaussian_filter((alpha > 0.5).astype(np.float32), 9) > 0.02) & (alpha < 0.05)
        off = np.abs(part[alpha > 0.5] - np.median(part[ring]))
        lines.append(f'  {name}: stands off by {np.median(off):.1f}, at most {np.percentile(off, 95):.1f}')
    return '\n'.join(lines)


if __name__ == '__main__':
    with ProcessPoolExecutor(2) as pool:
        sky = pool.submit(near_sky)
        painting = pool.submit(countryside).result()
        done = [pool.submit(paint, theme, painting, sky.result()) for theme in ('night', 'day')]
        for job in done:
            print(job.result())

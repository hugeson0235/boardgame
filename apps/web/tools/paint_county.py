"""Paints the countryside under the board and the cloud around it, once, into public/assets.

    python apps/web/tools/paint_county.py        (needs numpy, scipy and Pillow, and npm install)

It writes county-night.webp, county-day.webp, mist-night.webp and mist-day.webp in about a minute. Run it
again after moving towns or routes in geometry.ts: lanes, houses and clearings follow them. The rivers are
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
    t = t[..., None] if isinstance(t, np.ndarray) and t.ndim == 2 else t
    return a + (b - a) * t


def rgb(value):
    return np.array([int(value[i:i + 2], 16) for i in (0, 2, 4)], np.float32)


def pixel(x, y):
    return (x - CENTER[0] + LAND[0] / 2) * SCALE, (y - CENTER[1] + LAND[1] / 2) * SCALE


def noise(size, octaves=5, seed=0, **more):
    return fbm((H, W), size * SCALE, octaves, seed=seed, **more)


def luma(picture):
    return picture @ np.array([0.3, 0.59, 0.11], np.float32)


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
    """Dabs trees wherever `where` allows, the nearer ones over the farther ones, on one soft shadow."""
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
    shade = np.zeros((H + 80, W + 80), np.float32)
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
    color[:] = padded[40:-40, 40:-40]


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


# Where the county's industry stands: how many works are lit at night, and the roofs of the place.
HUBS = {
    'birmingham': (5, 0.55), 'stoke-on-trent': (4, 0.8), 'coalbrookdale': (4, 0.7), 'wolverhampton': (3, 0.45),
    'dudley': (3, 0.6), 'derby': (3, 0.35), 'worcester': (2, 0.75), 'coventry': (2, 0.5),
}
# A few other towns have a church and some houses, and no light in them.
HAMLETS = ['leek', 'belper', 'stone', 'stafford', 'burton-on-trent', 'tamworth', 'kidderminster', 'nottingham']


STONES, SLATES, CLAYS = ('a89d88', '968b78', 'a09482', '887b69', '8a7360', '9c8f7a'), ('626a6e', '6f777a', '595f63'), ('806354', '735a4c', '896c58')


class Easel:
    """Draws one place in map units, larger than it will be. The light comes from the upper left."""

    def __init__(self, cx, cy, reach, fine):
        self.origin, self.fine = np.array([cx - reach, cy - reach]), fine
        size = round(2 * reach * fine)
        self.ink, self.shadow, self.lanes = Image.new('RGBA', (size, size)), Image.new('L', (size, size)), Image.new('L', (size, size))
        self.draw, self.dark, self.way = (ImageDraw.Draw(layer) for layer in (self.ink, self.shadow, self.lanes))

    def spots(self, points):
        return [tuple((np.array(p, float) - self.origin) * self.fine) for p in points]

    def fill(self, points, tone):
        self.draw.polygon(self.spots(points), fill=(*np.clip(tone, 0, 255).astype(int).tolist(), 255))

    def box(self, x, y, w, h, tone):
        self.fill([(x, y), (x + w, y), (x + w, y - h), (x, y - h)], tone)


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
            easel.fill([(right + 0.7, top + 0.8), (right + deep + 0.7, top - deep * 0.55 + 0.8), back, peak], roof * 0.72)
            easel.fill([(x0 - 0.8, top + 0.9), (x0 + 0.5, top + 0.9), (peak[0], peak[1] + 1.1), (peak[0], peak[1] - 0.4)], roof * 1.25)
        else:
            ridge = [(x0 + deep * 0.5, top - rise), (right + deep * 0.5, top - rise)]
            easel.fill([(right, top), (right + deep, top - deep * 0.55), ridge[1]], wall * 0.5)
            easel.fill([(x0 - 0.7, top + 0.7), (right + 0.5, top + 0.7), ridge[1], ridge[0]], roof)
            easel.fill([ridge[0], ridge[1], (ridge[1][0], ridge[1][1] + 0.7), (ridge[0][0], ridge[0][1] + 0.7)], roof * 1.32)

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
            easel.fill([(left - 0.3, y - tall), (left + wide * 0.62, y - tall), tip], roof * 1.18)
            easel.fill([(left + wide * 0.62, y - tall), (left + wide * 1.38, y - tall - 0.6), tip], roof * 0.7)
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


def settle(color, clear, routes, shore):
    """Church towers, mills and gabled houses close behind the towns. Gives back their windows."""
    reach, fine = 150, 4 * SCALE  # The houses are drawn four times larger and then brought down.
    windows = []
    field_at = lambda field, x, y: field[np.clip(pixel(x, y)[1], 0, H - 1).astype(int), np.clip(pixel(x, y)[0], 0, W - 1).astype(int)]
    for number, (name, (_, tiled)) in enumerate((HUBS | dict.fromkeys(HAMLETS, (0, 0.5))).items()):
        source = np.random.default_rng(4100 + number)
        left, top, right, bottom = BOXES[name]
        cx, cy = (left + right) / 2, (top + bottom) / 2
        easel = Easel(cx, cy, reach, fine)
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
        for x, y, w, kind in sorted(homes, key=lambda home: home[1]):
            windows += [(name, pane) for pane in building(easel, kind, x, y, w, source, tiled)[:2]]
        small = round(2 * reach * SCALE)
        px, py = (int(round(v)) for v in pixel(cx - reach, cy - reach))
        rows_in, columns_in = slice(max(0, py), min(H, py + small)), slice(max(0, px), min(W, px + small))
        crop = lambda picture: np.asarray(picture.resize((small, small), Image.Resampling.LANCZOS), np.float32)[
            rows_in.start - py:rows_in.stop - py, columns_in.start - px:columns_in.stop - px]
        patch = color[rows_in, columns_in]
        around = gaussian_filter(patch, (14, 14, 0))
        patch += (rgb('a89a72') - patch) * (gaussian_filter(crop(easel.lanes), 2.4) / 255 * 0.6)[..., None]
        patch *= (1 - gaussian_filter(crop(easel.shadow), 1.3) / 255 * 0.7)[..., None]
        ink = crop(easel.ink)
        # A breath of the country's own color, so that the stone belongs to it.
        patch += (mix(ink[..., :3], around, 0.2) - patch) * (ink[..., 3:] / 255 * 0.95)
        color[rows_in, columns_in] = patch
    return windows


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
    crop = mix(crops[rng.integers(0, len(crops), len(seeds))], soils[valley], 0.65) * rng.uniform(0.96, 1.04, (len(seeds), 1))
    # One crop runs into the next over two to five units.
    feather = 2 + 3 * noise(60, 2, 34)
    own, other = crop[field].astype(np.float32), crop[beside].astype(np.float32)
    tilled = mix((own + other) / 2, own, step(0, 1, gap / feather))
    farmed = step(0.36, 0.5, noise(230, 4, 31)) * (1 - step(0.62, 0.9, ridges) * 0.5) * step(4, 22, clear)
    slant = (np.array(headings)[valley] + rng.uniform(-0.21, 0.21, len(seeds)))[field]
    furrow = np.sin((X * np.cos(slant) + Y * np.sin(slant) + (hills - 0.5) * 60) * 1.35) * 0.035 * step(0.35, 0.6, noise(24, 3, 32))
    color = mix(color, tilled, farmed * 0.46)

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
    plant(color, np.clip(margin + (gap < 2.0) * hedged * dry * 1.2 + 0.02 * dry * step(5, 14, clear), 0, 1), spacing, 71)
    color = mix(color, brushed(color, 3), 0.25).astype(np.float32)
    windows = settle(color, clear, routes, shore)
    return np.clip(color, 0, 255), windows


def night(land, windows):
    """A clear dusk: cooler and deeper, with the valleys still green and the furnaces lit."""
    dark = mix(np.repeat(luma(land)[..., None], 3, 2), land, 0.8) / 255
    dark = dark ** 1.08 * np.array([0.89, 0.94, 0.99], np.float32)
    glow = np.zeros((H, W), np.float32)
    for name, (lit, _) in HUBS.items():
        x, y = TOWNS[name]
        glow += lit / 5 * np.exp(-((X - x) ** 2 + ((Y - y) * 1.15) ** 2) / (2 * 78 ** 2))
    glow = np.clip(glow, 0, 1)[..., None]
    dark = dark * (1 + glow * np.array([0.18, 0.07, 0.0], np.float32)) + glow * np.array([0.02, 0.009, 0.002], np.float32)
    # A lamp behind a few of the windows, and nowhere else.
    lamps = np.zeros((H, W), np.float32)
    for name, (lit, _) in HUBS.items():
        houses = [spot for town, spot in windows if town == name]
        for spot in houses[::max(1, len(houses) // lit)][:lit]:
            px, py = pixel(*spot)
            lamps[int(py), int(px)] = 1
    halo = gaussian_filter(lamps, 1.0) * 7.5 + gaussian_filter(lamps, 5) * 42
    return (dark * GRADE['night'] + halo[..., None] * np.array([1, 0.68, 0.3], np.float32) * 0.8) * 255


def day(land):
    """High summer: warm, bright and a little hazy."""
    bright = (mix(np.repeat(luma(land)[..., None], 3, 2), land, 0.88) / 255) ** 0.94 * np.array([1.04, 1.02, 1.0], np.float32)
    return mix(bright * GRADE['day'], np.array([0.96, 0.9, 0.76], np.float32), 0.04) * 255


# What brings the painted land to its lightness on the table, measured on the finished screen.
GRADE = {'night': 1.05, 'day': 1.06}


def cloudscape(x0, y0, width, height, columns, rows):
    """The cloud over a part of the world, in map units from the middle of the map: how thick it is, how high its
    folds stand, and how much light they catch. Whoever asks for the same place gets the same cloud."""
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
    return body[inner], billow[inner] * 0.6 + wisps[inner] * 0.9, height[inner], lit[inner]


def banks(x, y, body, billow, clear):
    """How thick the cloud lies over a point: three banks of unequal reach, and the land looking through in between."""
    d = np.hypot(np.maximum(0, np.abs(x) - 450), np.maximum(0, np.abs(y) - 420))
    turn = np.arctan2(y, x)
    lobe = lambda at, wide: np.exp(-(np.angle(np.exp(1j * (turn - at))) / wide) ** 2)
    # West and northwest, south, and northeast. In the east it breaks open.
    pull = 46 * lobe(-2.75, 0.75) + 40 * lobe(1.75, 0.5) + 34 * lobe(-0.75, 0.4) + 18 * lobe(0.62, 0.22) - 62 * lobe(0.12, 0.26) - 30 * lobe(-1.6, 0.3)
    thick = step(40, 205, d + pull * step(420, 60, d) + 48 * body + 15 * billow)
    thick = np.maximum(thick, 0.9 * step(230, 300, d)) * step(14, 72, clear)
    return thick.astype(np.float32), d


RAMP = [(-2.4, '46525d'), (-0.9, '596672'), (0.5, '7d8995'), (2.2, 'a3b1bc')]
CLOUD = {'night': (1.0, '56616d'), 'day': (1.17, '9aa4ab')}


def vapor(height, lit, theme):
    """Blue-grey masses, and silver only along the upper left of the folds."""
    gain, _ = CLOUD[theme]
    tone = height * 0.72 + np.clip(lit * 22, -1.1, 1.2)
    stops = np.array([v for v, _ in RAMP])
    colors = np.array([rgb(c) for _, c in RAMP])
    picture = np.dstack([np.interp(tone, stops, colors[:, c]) for c in range(3)]).astype(np.float32)
    lip = step(0.03, 0.075, lit) * step(-0.1, 1.1, height)
    return np.clip(mix(picture * gain, rgb('cfdbdf') * min(1.06, gain), lip * 0.6), 0, 255), lip


def clouded(picture, theme, sky):
    """Lays the near cloud over the land, at the full sharpness of the land itself."""
    thick, height, lit = sky
    vapors, _ = vapor(height, lit, theme)
    # A thin veil takes the light out of the land before it hides it.
    veil = thick ** 1.15
    return mix(picture, vapors, np.clip(veil, 0, 1))


def near_sky():
    x0, y0 = -LAND[0] / 2, -LAND[1] / 2
    body, billow, height, lit = cloudscape(x0, y0, LAND[0], LAND[1], W, H)
    thick, _ = banks(X - CENTER[0], Y - CENTER[1], body, billow, from_towns(X, Y))
    return thick, height.astype(np.float32), lit.astype(np.float32)


def framed(picture):
    """Fades the last of the land away under the far cloud, so that no straight edge shows through it."""
    edge = np.minimum(np.minimum(XX, W - XX), np.minimum(YY, H - YY)) / SCALE
    return Image.fromarray(np.dstack([np.clip(picture, 0, 255), step(0, 60, edge) * 255]).astype(np.uint8))


def far_sky(theme):
    """The same cloud out to the end of the world, coarser, from where the land runs out."""
    w, h = 1400, round(1400 * SKY[1] / SKY[0])
    body, billow, height, lit = cloudscape(-SKY[0] / 2, -SKY[1] / 2, *SKY, w, h)
    unit = SKY[0] / w
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    x, y = (x + 0.5) * unit - SKY[0] / 2, (y + 0.5) * unit - SKY[1] / 2
    thick, _ = banks(x, y, body, billow, from_towns(x + CENTER[0], y + CENTER[1]))
    vapors, _ = vapor(height, lit, theme)
    # Farther out it settles into one quiet backing.
    beyond = np.maximum(np.abs(x) - LAND[0] / 2, np.abs(y) - LAND[1] / 2)
    vapors = mix(vapors, rgb(CLOUD[theme][1]), step(0, 700, beyond) * 0.55)
    alpha = np.where(beyond > 0, 1, step(-240, -50, beyond) * thick)
    return Image.fromarray(np.dstack([np.clip(vapors, 0, 255), alpha * 255]).astype(np.uint8))


def paint(theme, land, windows, sky):
    picture = clouded(night(land, windows) if theme == 'night' else day(land), theme, sky)
    framed(picture).filter(ImageFilter.UnsharpMask(0.9, 35, 4)).save(ASSETS / f'county-{theme}.webp', quality=82, method=4)
    far_sky(theme).save(ASSETS / f'mist-{theme}.webp', quality=82, method=4)


if __name__ == '__main__':
    with ProcessPoolExecutor(2) as pool:
        sky = pool.submit(near_sky)
        land, windows = pool.submit(countryside).result()
        done = [pool.submit(paint, theme, land, windows, sky.result()) for theme in ('night', 'day')]
        for job in done:
            job.result()

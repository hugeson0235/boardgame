"""Paints the countryside under the board, once, into public/assets.

    python apps/web/tools/paint_county.py        (needs numpy, scipy and Pillow)

It writes county-night.webp, county-day.webp and mist.webp. Run it again after moving towns in
geometry.ts: lanes, lamps and clearings follow the towns. The rivers are those of the original
painted maps, board-day.webp. Every random choice is seeded, so a run can be repeated.
"""
import re
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, map_coordinates, uniform_filter
from scipy.spatial import cKDTree

WEB = Path(__file__).resolve().parents[1]
ASSETS = WEB / 'public/assets'
GEOMETRY = (WEB / 'src/components/board/geometry.ts').read_text(encoding='utf8')
TOWNS = {name: (float(x), float(y)) for name, x, y in re.findall(
    r"'?([\w-]+)'?: \[(\d+), (\d+)\]", GEOMETRY.split('const CENTERS')[1].split('};')[0])}

# Both pictures lie around the middle of the map. These sizes are repeated in Terrain.tsx.
CENTER = (540, 520)
LAND = (1900, 1500)
SKY = (4200, 3740)
SCALE = 1.4  # pixels per map unit
W, H = round(LAND[0] * SCALE), round(LAND[1] * SCALE)

rng = np.random.default_rng(1770)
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


def relief(height, reach):
    """Light from the upper left."""
    dy, dx = np.gradient(gaussian_filter(height, reach))
    return -(dx * 0.7 + dy * 0.75)


def rivers():
    """The blue of the printed map, as a soft mask."""
    printed = np.asarray(Image.open(ASSETS / 'board-day.webp').convert('RGB'), np.float32)
    blue = gaussian_filter(step(-17, 0, gaussian_filter(printed[..., 2] - printed[..., 0], 0.8)), 0.8)
    inside_x = 72 + XX / W * 1456
    inside_y = 72 + 0.02 * 1056 + YY / H * 1056 * 0.96
    return map_coordinates(blue, [inside_y, inside_x], order=1)


def lanes():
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
            draw.line([pixel(*p) for p in points], fill=255, width=4, joint='curve')
    return gaussian_filter(np.asarray(picture, np.float32) / 255, 1.0)


def crowns():
    """Clumps of foliage seen from above: (light, alpha) pairs in several sizes and shapes."""
    made = []
    for k in range(48):
        size = int(rng.integers(9, 21))
        y, x = np.mgrid[-1:1:size * 1j, -1:1:size * 1j]
        lumps = fbm((size, size), size / 2.6, 2, seed=900 + k)
        radius = np.hypot(x, y * 1.15) * 1.12 + (lumps - 0.5) * 0.7
        dome = np.sqrt(np.clip(1 - radius ** 2, 0, 1)) + lumps * 0.5
        dy, dx = np.gradient(gaussian_filter(dome, 0.8))
        light = np.clip(0.5 - (dx * 0.8 + dy) * size * 0.13, 0, 1.15)
        made.append((light.astype(np.float32), step(1.0, 0.6, radius).astype(np.float32) * 0.94))
    return made


def plant(color, where, spacing, seed):
    """Dabs trees wherever `where` allows, the nearer ones over the farther ones, on one soft shadow."""
    source = np.random.default_rng(seed)
    count = int(W * H / (spacing * SCALE) ** 2)
    xs, ys = source.uniform(0, W - 1, count), source.uniform(0, H - 1, count)
    keep = source.random(count) < where[ys.astype(int), xs.astype(int)]
    xs, ys = xs[keep], ys[keep]
    stamps = crowns()
    chosen = source.integers(0, len(stamps), len(xs))
    greens = np.array([rgb(c) for c in ('6d8a3e', '7c9145', '5b7a38', '8f9448', '66803f', '9a8c44')])
    lit = greens[source.integers(0, len(greens), len(xs))]
    dark = rgb('27371f')
    shade = np.zeros((H + 80, W + 80), np.float32)
    padded = np.pad(color, ((40, 40), (40, 40), (0, 0)))
    corners = [(int(y) + 40 - len(stamps[c][1]) // 2, int(x) + 40 - len(stamps[c][1]) // 2) for x, y, c in zip(xs, ys, chosen)]
    for (a, b), c in zip(corners, chosen):
        alpha = stamps[c][1]
        n = len(alpha)
        patch = shade[a + 4:a + 4 + n, b + 3:b + 3 + n]
        np.maximum(patch, alpha, out=patch)
    padded *= (1 - gaussian_filter(shade, 3) * 0.55)[..., None]
    for i in np.argsort(ys):
        light, alpha = stamps[chosen[i]]
        n = len(alpha)
        a, b = corners[i]
        patch = padded[a:a + n, b:b + n]
        patch += (dark + (lit[i] - dark) * light[..., None] - patch) * alpha[..., None]
    color[:] = padded[40:-40, 40:-40]


def brushed(picture, reach):
    """Settles every pixel into the calmest patch beside it, which leaves flat dabs with crisp edges, like oil paint."""
    grey = picture.mean(2)
    size = reach + 1
    best = np.full((H, W), np.inf, np.float32)
    out = np.empty_like(picture)
    mean = uniform_filter(grey, size)
    spread = uniform_filter(grey * grey, size) - mean * mean
    soft = np.dstack([uniform_filter(picture[..., c], size) for c in range(3)])
    for dy in (-reach // 2, reach // 2):
        for dx in (-reach // 2, reach // 2):
            calm = np.roll(spread, (dy, dx), (0, 1))
            better = calm < best
            best = np.where(better, calm, best)
            out[better] = np.roll(soft, (dy, dx), (0, 1))[better]
    return out


def countryside():
    warp_x, warp_y = noise(170, 3, 11) - 0.5, noise(170, 3, 12) - 0.5
    south = step(300, 860, Y + warp_y * 420)
    hills = noise(210, 6, 21, gain=0.44)
    ridges = 1 - np.abs(noise(250, 5, 25, gain=0.46) * 2 - 1) * 2.2
    upland = step(0.47, 0.64, noise(330, 4, 22) + (hills - 0.5) * 0.4)

    meadow = mix(rgb('64843c'), rgb('8c9c52'), step(0.34, 0.66, noise(120, 5, 23)))
    heath = mix(rgb('a18751'), rgb('857549'), step(0.35, 0.65, noise(90, 5, 24)))
    color = mix(meadow, heath, np.clip(upland * 0.6 + south * 0.5, 0, 0.92))

    # Crooked fields: every pixel belongs to its nearest seed, and hedges run where two seeds are equally near.
    seeds = np.column_stack([rng.uniform(-60, W + 60, 3000), rng.uniform(-60, H + 60, 3000)])
    pull = 95 * SCALE
    edge_x, edge_y = (noise(13, 3, 13) - 0.5) * 7 * SCALE, (noise(13, 3, 14) - 0.5) * 7 * SCALE
    near, which = cKDTree(seeds * [1, 1.35]).query(np.column_stack(
        [(XX + warp_x * pull + edge_x).ravel(), ((YY + warp_y * pull + edge_y) * 1.35).ravel()]), 2, workers=-1)
    field = which[:, 0].reshape(H, W)
    gap = (near[:, 1] - near[:, 0]).reshape(H, W) / SCALE
    crops = np.array([rgb(c) for c in ('668a3e', '80984a', '97a058', 'ae975a', 'b89f66', '738a4c', '8a7d4e', '5a7c3c')])
    crop = crops[rng.integers(0, len(crops), len(seeds))] * rng.uniform(0.9, 1.1, (len(seeds), 1))
    farmed = step(0.42, 0.56, noise(230, 4, 31)) * (1 - step(0.62, 0.9, ridges) * 0.5)
    slant = rng.uniform(0, np.pi, len(seeds))[field]
    along = X * np.cos(slant) + Y * np.sin(slant) + (hills - 0.5) * 60
    furrow = np.sin(along * 1.35) * 0.075 * step(0.35, 0.6, noise(24, 3, 32))
    tilled = mix(crop[field].astype(np.float32), rgb('8d7a50'), south * 0.4)
    color = mix(color, tilled, farmed * 0.86)
    light = np.ones((H, W), np.float32)

    # Hills, with the contour strokes an engraver would lay on them.
    contour = np.sin((hills + ridges * 0.12) * 190 + warp_x * 9) * 0.06 * (1 - farmed) * step(0.35, 0.6, noise(40, 3, 33))
    light += np.clip(relief(hills, 9) * 150, -0.42, 0.46) + np.clip(relief(ridges, 6) * 17, -0.34, 0.34)
    light += (noise(5, 3, 41) - 0.5) * 0.24 + (noise(38, 4, 42) - 0.5) * 0.3
    color = color * np.clip(light, 0.36, 1.7)[..., None]
    color = brushed(color.astype(np.float32), 5) * (1 + furrow * farmed + contour)[..., None]
    color *= (1 - step(2.6, 0.6, gap) * farmed * 0.34)[..., None]

    track = lanes() * step(0.28, 0.46, noise(26, 3, 51))
    color = mix(color * (1 - gaussian_filter(track, 2.4) * 0.25)[..., None], rgb('d0c096'), track * 0.62)

    water = rivers()
    bank = np.clip(gaussian_filter(water, 3.4) * 1.7, 0, 1)
    color = mix(color, rgb('45472e'), bank * 0.6)
    color = mix(color, rgb('7898a0') * (0.86 + noise(9, 3, 52) * 0.3)[..., None], step(0.3, 0.62, water) * 0.9)

    # Woods keep clear of the water and of the towns. Hedges are the same trees in single file.
    away = np.full((H, W), 999, np.float32)
    for x, y in TOWNS.values():
        away = np.minimum(away, np.hypot(X - x, (Y - y) * 1.1))
    dry = 1 - step(0.05, 0.3, bank)
    copse = map_coordinates(noise(100, 5, 61), [np.clip(YY + warp_x * 190 * SCALE, 0, H - 1), np.clip(XX + warp_y * 190 * SCALE, 0, W - 1)], order=1)
    wood = step(0.595, 0.64, copse) * dry * step(50, 120, away)
    hedge = (gap < 1.7) * farmed * dry * step(0.4, 0.5, noise(34, 3, 62))
    color = color.astype(np.float32)
    plant(color, np.clip(wood * 0.95 + hedge * 0.75 + 0.012 * dry, 0, 1), 3.7, 71)
    return np.clip(mix(color, brushed(color, 3), 0.6), 0, 255)


def night(land):
    """A clear dusk: cooler and deeper, with the valleys still green and the furnaces lit."""
    grey = land @ np.array([0.3, 0.59, 0.11], np.float32)
    dark = mix(np.repeat(grey[..., None], 3, 2), land, 0.7) / 255
    dark = dark ** 1.14 * np.array([0.86, 0.9, 0.93], np.float32)
    glow = np.zeros((H, W), np.float32)
    furnaces = {'birmingham': 1, 'wolverhampton': .8, 'coalbrookdale': .85, 'stoke-on-trent': .8, 'derby': .7, 'dudley': .85}
    for name, (x, y) in TOWNS.items():
        heat = furnaces.get(name, 0.5)
        glow += heat * np.exp(-((X - x) ** 2 + ((Y - y) * 1.15) ** 2) / (2 * (66 + heat * 26) ** 2))
    glow = np.clip(glow, 0, 1.15)[..., None]
    dark = dark * (1 + glow * np.array([0.36, 0.14, 0.0], np.float32)) + glow * np.array([0.05, 0.022, 0.006], np.float32)

    # Lamps in the lanes around every town.
    lamps = np.zeros((H, W), np.float32)
    for x, y in TOWNS.values():
        for _ in range(9):
            a, r = rng.uniform(0, 6.28), rng.uniform(44, 92)
            px, py = pixel(x + np.cos(a) * r * 1.15, y + np.sin(a) * r * 0.8)
            if 2 < px < W - 3 and 2 < py < H - 3:
                lamps[int(py), int(px)] = rng.uniform(0.5, 1)
    halo = gaussian_filter(lamps, 1.1) * 7 + gaussian_filter(lamps, 6) * 70
    return (dark + halo[..., None] * np.array([1, 0.68, 0.3], np.float32) * 0.8) * 255


def day(land):
    """High summer: warm, bright and a little hazy."""
    grey = land @ np.array([0.3, 0.59, 0.11], np.float32)
    bright = (mix(np.repeat(grey[..., None], 3, 2), land, 0.82) / 255) ** 0.84 * np.array([1.12, 1.06, 1.0], np.float32)
    return mix(bright, np.array([0.96, 0.9, 0.76], np.float32), 0.09) * 255


def framed(picture):
    """Fades the outermost land away, so that no straight edge shows through the cloud."""
    edge = np.minimum(np.minimum(XX, W - XX) / W * LAND[0], np.minimum(YY, H - YY) / H * LAND[1])
    alpha = step(0, 190, edge) * 255
    return Image.fromarray(np.dstack([np.clip(picture, 0, 255), alpha]).astype(np.uint8))


def mist():
    """Banks of cloud that roll in from every side and leave the towns in the clear."""
    w, h = 1400, round(1400 * SKY[1] / SKY[0])
    unit = SKY[0] / w
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    x, y = (x - w / 2) * unit, (y - h / 2) * unit
    shape = (h, w)
    bend = [(fbm(shape, 520 / unit, 3, seed=s) - 0.5) * 420 / unit for s in (81, 82)]
    grid = np.mgrid[0:h, 0:w].astype(np.float32)

    def curled(source, much):
        moved = map_coordinates(source, [grid[0] + bend[0] * much, grid[1] + bend[1] * much], order=1, mode='mirror')
        return (moved - moved.mean()) / moved.std()

    body = curled(fbm(shape, 430 / unit, 7, gain=0.52, seed=83), 0.8)
    # Billows are folded noise: round on top, with dark creases between them.
    folded = sum(np.abs(fbm(shape, size / unit, 4, seed=seed) - 0.5) * weight for size, seed, weight in ((300, 85, 1), (140, 86, 0.5)))
    billow = -curled(folded, 0.9)
    outside = np.hypot(np.maximum(0, np.abs(x) - 450), np.maximum(0, np.abs(y) - 420)) - 112
    near = step(0, 270, outside + body * 84 + billow * 22)
    far = step(150, 620, outside)
    volume = body * 0.7 + billow * 0.45
    dy, dx = np.gradient(gaussian_filter(volume, 5))
    tone = 126 + volume * 21 - np.clip((dx + dy) * 260, -26, 26)
    alpha = near * np.clip(0.6 + volume * 0.16 + far * 0.36, 0, 1)
    tint = np.dstack([tone * 0.97, tone, tone * 1.03, alpha * 255])
    return Image.fromarray(np.clip(tint, 0, 255).astype(np.uint8))


if __name__ == '__main__':
    land = countryside()
    for name, picture in (('night', night(land)), ('day', day(land))):
        framed(picture).filter(ImageFilter.UnsharpMask(1.2, 60, 2)).save(ASSETS / f'county-{name}.webp', quality=80, method=4)
    mist().save(ASSETS / 'mist.webp', quality=78, method=4)

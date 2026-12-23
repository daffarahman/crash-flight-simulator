"""Bake Canary Islands scenery in UTM 28N metres from IGN Spain and Copernicus."""

import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import binary_fill_holes, gaussian_filter, map_coordinates

CACHE = Path(".cache/canarias")
CACHE.mkdir(parents=True, exist_ok=True)
OUT = Path("public")
PROJECT = Transformer.from_crs(4326, 32628, always_xy=True)
ORIGIN = (420000, 3400000)
# South-west and north-east corners in km. Keep water between the islands
# out of the high resolution grids. Lanzarote includes the Chinijo islets.
ISLANDS = {
    "tenerife": (308, 3096, 392, 3165),
    "granCanaria": (415, 3066, 466, 3120),
    "laPalma": (204, 3141, 240, 3198),
    "hierro": (186, 3057, 219, 3087),
    "gomera": (264, 3099, 297, 3129),
    "fuerteventura": (546, 3099, 618, 3183),
    "lanzarote": (606, 3183, 666, 3258),
}
# ENAIRE thresholds (DMS), geodetic bearing, length, width and end elevations.
# Offset from physical start to the published threshold, in metres, at each end.
RUNWAYS = {
    "gclp": (275507.94, 152332.42, 21.43, 3100, 45, 23.6, 9.9, 0, 0),
    "gcxo": (282915.92, 162124.87, 110.57, 3171, 45, 628.6, 611.6, 0, 0),
    "gcts": (280221.14, 163515.50, 68.57, 3200, 45, 57.2, 63.7, 0, 0),
    "gcfv": (282630.74, 135150.84, 1.67, 3405, 45, 11.3, 25.4, 1000, 466),
    "gcrr": (285611.559, 133637.4275, 27.01, 2400, 45, 5.6, 14, 90, 0),
    "gcla": (283702.55, 174519.55, 359.01, 2200, 45, 31.7, 20.3, 90, 53),
    "gcgm": (280142.93, 171319.69, 81.22, 1500, 30, 218, 217, 0, 0),
    "gchi": (274911.46, 175323.91, 152.57, 1250, 30, 22, 32, 0, 0),
    "gclb": (274657, 153027, 68.2, 800, 20, 7.6, 7.6, 400, 0),
}


def fetch(name, url):
    path = CACHE / name
    if not path.exists():
        for attempt in range(4):
            try:
                r = requests.get(url, timeout=100)
                r.raise_for_status()
                if len(r.content) < 1000:
                    raise ValueError(r.content[:400])
                path.write_bytes(r.content)
                break
            except (requests.RequestException, ValueError):
                if attempt == 3:
                    raise
                time.sleep(2**attempt)
    return path


def ortho(box, w, h):
    bbox = ",".join(map(str, box))
    url = (
        "https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap"
        f"&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:32628&BBOX={bbox}"
        f"&WIDTH={w}&HEIGHT={h}&FORMAT=image/jpeg"
    )
    im = Image.open(fetch(f"{bbox}-{w}-{h}.jpg", url))
    assert im.size == (w, h)
    return im.convert("RGB")


def degrees(dms):
    return int(dms / 10000) + (int(dms / 100) % 100) / 60 + dms % 100 / 3600


def scenery_photo(image, name, limit):
    # Filter the source once, before shipping. The simulator still uses the
    # full-resolution elevation grid and separate close-up runway photos.
    image = image.copy()
    image.thumbnail((limit, limit), Image.Resampling.LANCZOS)
    image.save(OUT / f"{name}.jpg", quality=90, optimize=True)


def runway(name):
    from pyproj import Proj

    lat, lon, course, length, width, base, end, offset, reverse = RUNWAYS[name]
    x, y = -degrees(lon), degrees(lat)
    angle = (course - Proj(32628).get_factors(x, y).meridian_convergence) % 360
    e, n = PROJECT.transform(x, y)
    s, c = np.sin(np.deg2rad(angle)), np.cos(np.deg2rad(angle))
    e, n = e - s * offset, n - c * offset
    if name == "gclb":
        # VFR guide gives the ARP. Fit the centreline and ends to the orthophoto.
        e, n = e + 12 * c, n - 12 * s
        offset = 0
    size = 12288 if length > 2200 else 10240
    pixels = 4096 if name in ("gclp", "gcxo") else 2560
    left, top = round(e + s * length / 2 - size / 2), round(n + c * length / 2 + size / 2)
    print(name, left, top, flush=True)
    photo = ortho((left, top - size, left + size, top), pixels, pixels)
    scenery_photo(photo, name, 2048 if pixels == 4096 else 1536)
    # Rotate the original aerial pixels into runway coordinates. Overlap the
    # two halves so the shader can blend across their shared edge.
    r0, r1 = {"gclp": (-560, 320), "gcla": (-160, 352)}.get(
        name, (-280, 120) if length < 2000 else (-560, 120)
    )
    span = length // 2 + 144
    for half, start in enumerate([-96, length + 96 - span]):
        d = np.array([start, start + span] * 2)
        r = np.repeat([r0, r1], 2)
        east, north = e + s * d + c * r, n + c * d - s * r
        x0, y0 = int(east.min()) - 2, int(north.min()) - 2
        x1, y1 = int(east.max()) + 3, int(north.max()) + 3
        scale = min(2.5, 4096 / max(x1 - x0, y1 - y0))
        w, h = round((x1 - x0) * scale), round((y1 - y0) * scale)
        src = ortho((x0, y0, x1, y1), w, h)
        sx, sy = w / (x1 - x0), h / (y1 - y0)
        transform = (
            sx * s / 2,
            sx * c / 2,
            sx * (e + s * start + c * r0 - x0),
            -sy * c / 2,
            sy * s / 2,
            sy * (y1 - n - c * start + s * r0),
        )
        strip = src.transform(
            (2 * span, 2 * (r1 - r0)), Image.Transform.AFFINE, transform, resample=Image.Resampling.BICUBIC
        )
        scenery_photo(strip, f"{name}-{half}", 2560)
    return {
        "strip": [r0, r1, span, length + 96 - span],
        "x": round(e - ORIGIN[0], 2),
        "z": round(ORIGIN[1] - n, 2),
        "course": round(angle, 4),
        "length": length,
        "width": width,
        "base": base,
        "end": end,
        "offset": offset,
        "reverse": reverse,
        "photo": [left - ORIGIN[0], ORIGIN[1] - top, size, size],
    }


def satellite(name):
    box = np.array(ISLANDS[name]) * 1000
    w, h = (box[2:] - box[:2]) // 24
    print(name, w, h, flush=True)
    return ortho(box, w, h)


def terrain(name, out, chart):
    left, bottom, right, top = (k * 1000 for k in ISLANDS[name])
    w, h = (right - left) // 40, (top - bottom) // 40
    heights = np.zeros((h, w), dtype="f")
    # Copernicus GLO-30 tiles are point grids, with the first point exactly
    # on the NW corner. Reproject in strips to bound working memory.
    tiles = {}
    east = left + (np.arange(w) + 0.5) * 40
    for j in range(0, h, 128):
        north = top - (np.arange(j, min(j + 128, h)) + 0.5) * 40
        lon, lat = PROJECT.transform(*np.meshgrid(east, north), direction="INVERSE")
        for x in range(int(np.floor(lon.min())), int(np.ceil(lon.max()))):
            for y in range(int(lat.min()), int(lat.max()) + 1):
                use = (lon >= x) & (lon < x + 1) & (lat >= y) & (lat < y + 1)
                if not use.any():
                    continue
                if (x, y) not in tiles:
                    key = f"Copernicus_DSM_COG_10_N{y}_00_W{-x:03d}_00_DEM"
                    url = f"https://copernicus-dem-30m.s3.amazonaws.com/{key}/{key}.tif"
                    tiles[x, y] = np.asarray(Image.open(fetch(f"{y}-{-x}.tif", url)))
                heights[j : j + 128][use] = map_coordinates(
                    tiles[x, y], ((y + 1 - lat[use]) * 3600, (lon[use] - x) * 3600), order=1, mode="nearest"
                )
    land = binary_fill_holes(heights > 0.5)
    assert not (land[[0, -1]].any() or land[:, [0, -1]].any())
    photo = satellite(name)
    r, g, b = np.asarray(photo.resize((w, h)), dtype="i2").transpose(2, 0, 1)
    forest = (g > r * 1.06) & (g > b * 1.15)
    rock = (g < 110) & (g <= r)
    # Low 12 bits store whole metres, 0 denotes ocean. Upper bits encode
    # surface class. Only store the occupied interval of each scanline.
    packed = np.where(
        land,
        np.maximum(1, np.rint(heights)).astype("i2") | (np.where(forest, 2, rock.astype(int)) << 12),
        0,
    )
    for row in packed:
        nz = np.flatnonzero(row)
        a, b = (nz[0], nz[-1] + 1) if len(nz) else (0, 0)
        np.array([a, b - a], dtype="<u2").tofile(out)
        row[a:b].astype("<u2").tofile(out)

    # The WMS stops offshore. Mask its white margins with the measured
    # coastline for the charts. In flight a separate wave mesh covers the sea.
    size = photo.size
    alpha = Image.fromarray(land.astype("uint8") * 255).resize(size, Image.Resampling.BILINEAR)
    shelf = gaussian_filter(land.astype("f"), 6)
    sea = Image.fromarray(
        (np.array([12, 53, 80]) + shelf[:, :, None] * [3, 138, 134]).astype("uint8")
    ).resize(size)
    sea.paste(photo, mask=alpha)
    scenery_photo(sea, name, 2048)
    chart.paste(
        sea.resize((round(w / 4), round(h / 4)), Image.Resampling.LANCZOS),
        (round((left - 120000) / 160), round((3320000 - top) / 160)),
    )
    return [left - ORIGIN[0], ORIGIN[1] - top, w * 40, h * 40]


if __name__ == "__main__":
    with ThreadPoolExecutor(3) as pool:
        fields = dict(zip(RUNWAYS, pool.map(runway, RUNWAYS)))
    # Keep the waterfront and port in focus on the coastal flyby.
    scenery_photo(ortho((448000, 3100000, 464000, 3116000), 4096, 4096), "lasPalmas", 2048)
    chart = Image.new("RGB", (3750, 2000), (12, 53, 80))
    with (OUT / "canaries.bin").open("wb") as out:
        islands = {name: terrain(name, out, chart) for name in ISLANDS}
    scenery_photo(chart, "canaries", 2560)
    Path("src/canary-grid.json").write_text(
        json.dumps({"islands": islands, "fields": fields}, indent=2) + "\n"
    )

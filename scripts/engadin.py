"""Bake the Engadin map in Swiss LV95 metres. Run from the repository root."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import re
import zipfile

import numpy as np
from PIL import Image
from pyproj import Transformer
import requests
from scipy.ndimage import binary_closing, find_objects, label, map_coordinates
from shapely import MultiPoint, STRtree

from terrain import cache, tile

ORIGIN = (2787500, 1156500)
THRESHOLD = (2787143, 1155768)
ANGLE = np.deg2rad(27.46)
SENTINEL = (
    "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/"
    "32/T/NS/2025/8/S2B_32TNS_20250808_0_L2A/TCI.tif"
)
Image.MAX_IMAGE_PIXELS = 121_000_000  # One full Sentinel tile is 10980 square.


def download(name, url, end=None):
    path = cache / name
    if not path.exists() or (end and path.stat().st_size <= end):
        headers = {"Range": f"bytes=0-{end}"} if end else {}
        response = requests.get(url, headers=headers, timeout=120)
        response.raise_for_status()
        if end and len(response.content) <= end:
            raise ValueError(f"Incomplete GeoTIFF for {name}")
        path.write_bytes(response.content)
    return path


def swiss(product, edition, suffix, end=None):
    item = f"{product}_{edition}"
    filename = f"{item}_{suffix}"
    return download(filename, f"https://data.geo.admin.ch/ch.swisstopo.{product}/{item}/{filename}", end)


def mosaic(x0, y0, size, elevation=False):
    def read(key):
        x, y = key
        if elevation:
            path = swiss("swissalti3d", f"2023_{x}-{y}", "2_2056_5728.tif")
        else:
            path = swiss("swissimage-dop10", f"2025_{x}-{y}", "2_2056.tif")
        return np.asarray(Image.open(path))

    keys = [(x, y) for y in reversed(range(y0, y0 + size)) for x in range(x0, x0 + size)]
    with ThreadPoolExecutor(5) as pool:
        rows = iter(pool.map(read, keys))
        return np.vstack([np.hstack([next(rows) for _ in range(size)]) for _ in range(size)])


def photo(name, rgb):
    print(name, rgb.shape, flush=True)
    Image.fromarray(rgb).save(f"public/{name}.jpg", quality=91, subsampling=0, optimize=True)


def airport():
    photo("lszs", mosaic(2783, 1152, 8))
    valley = Image.fromarray(mosaic(2779, 1148, 16))
    photo("upperEngadin", np.asarray(valley.resize((3200, 3200), Image.Resampling.LANCZOS)))
    # Level 1 of these cloud-optimized GeoTIFFs is the 20 cm orthophoto.
    # Rotate two overlapping crops into runway coordinates, keeping the
    # original threshold, asphalt, taxiway and apron pixels intact.
    blocks = {}
    for x, y in [(2786, 1155), (2787, 1155), (2787, 1156), (2787, 1157), (2788, 1157)]:
        path = swiss("swissimage-dop10", f"2025_{x}-{y}", "0.1_2056.tif", 8_499_999)
        with Image.open(path) as im:
            im.seek(1)
            assert im.size == (5000, 5000)
            blocks[x, y] = np.asarray(im)
    for key, start in [("south", -80), ("north", 896)]:
        rgb = np.empty((4096, 1536, 3), np.uint8)
        for j in range(0, 4096, 256):
            r = (np.arange(1536) + 0.5) * 0.25 - 216
            d = start + 1024 - (np.arange(j, j + 256)[:, None] + 0.5) * 0.25
            east = THRESHOLD[0] + np.sin(ANGLE) * d + np.cos(ANGLE) * r
            north = THRESHOLD[1] + np.cos(ANGLE) * d - np.sin(ANGLE) * r
            count = 0
            for (x, y), block in blocks.items():
                use = (east // 1000 == x) & (north // 1000 == y)
                if not use.any():
                    continue
                count += use.sum()
                col = (east[use] - 1000 * x) * 5 - 0.5
                row = (1000 * (y + 1) - north[use]) * 5 - 0.5
                for k in range(3):
                    rgb[j:j + 256, :, k][use] = map_coordinates(
                        block[:, :, k], (row, col), order=1, mode="nearest"
                    )
            assert count == 256 * 1536
        photo("lszs-" + key, rgb)


def buildings():
    # Each DXF polyface represents a building. Discard the triangulation and
    # retain just one minimum-area oriented footprint and its vertical extent.
    candidates = []
    vertex = re.compile(r"AcDbPolyFaceMeshVertex\n 10\n(.+)\n 20\n(.+)\n 30\n(.+)\n")
    for sheet in ("1257-21", "1257-12", "1257-14", "1257-23", "1237-34", "1237-43"):
        path = swiss("swissbuildings3d_2", f"2023-11_{sheet}", "2056_5728.dxf.zip")
        with zipfile.ZipFile(path) as z:
            text = z.read(z.namelist()[0]).decode("latin1").replace("\r", "")
        for entity in text.split("\nPOLYLINE\n")[1:]:
            points = np.array(vertex.findall(entity), dtype=float)
            if not points.size:
                continue
            xy = points[:, :2] - ORIGIN
            if np.abs(xy.mean(axis=0)).max() > 2350:
                continue
            rect = MultiPoint(xy).minimum_rotated_rectangle
            if rect.area < 32:
                continue
            a, b, c = np.array(rect.exterior.coords[:3])
            x, y = (a + c) / 2
            w, l = np.linalg.norm(a - b), np.linalg.norm(b - c)
            dx, dy = b - a
            if w < l:
                w, l = l, w
                dx, dy = c - b
            h = np.ptp(points[:, 2])
            if 3 < l <= w < 135 and 2.5 < h < 55:
                candidates.append((rect, (x, -y, w, l, h, np.arctan2(dy, dx))))
    # Some polyfaces are wings or annexes inside the simplified footprint of
    # a larger building. Avoid stacking boxes to reproduce those details.
    candidates.sort(key=lambda pair: -pair[0].area)
    tree = STRtree([rect for rect, _ in candidates])
    boxes = []
    kept = set()
    for i, (rect, box) in enumerate(candidates):
        if any(j in kept and rect.intersection(candidates[j][0]).area > rect.area * 0.1
               for j in tree.query(rect)):
            continue
        boxes.append(box)
        kept.add(i)
    print(len(boxes), "buildings")
    np.asarray(boxes, dtype="<f4").tofile("public/samedan.bin")


def surfaces(rgb, dem):
    # Classification affects contact physics only. Preserve the original
    # photographed lake surfaces and reject similarly coloured Alpine shadows.
    pixels = np.asarray(Image.fromarray(rgb).resize(dem.shape), dtype=np.int16)
    r, g, b = pixels.transpose(2, 0, 1)
    land = np.zeros(dem.shape, np.uint8)
    land[(dem > 2250) & (g - r < 15)] = 1
    land[(g < 76) & (g > r + 5) & (g > b)] = 2
    wet = (b > r + 8) & (g > r + 3) & (b > g - 4) & (dem < 2550)
    groups, _ = label(binary_closing(wet))
    counts = np.bincount(groups.ravel())
    for i, box in enumerate(find_objects(groups), 1):
        if counts[i] < 100:
            continue
        area = groups[box] == i
        heights = dem[box][area]
        level = round(np.median(heights))
        if np.mean(abs(heights - level) <= 2) < 0.8:
            continue
        lake = area & (abs(dem[box] - level) < 3)
        dem[box][lake] = level
        land[box][lake] = 3
    return land[:, ::4] | (land[:, 1::4] << 2) | (land[:, 2::4] << 4) | (land[:, 3::4] << 6)


def regional():
    # Reproject both sources onto the same LV95 extent. The 20 m true
    # colour overview precedes the full-resolution blocks in this COG.
    path = download("sentinel20.tif", SENTINEL, 88_999_999)
    with Image.open(path) as im:
        im.seek(1)
        assert im.size == (5490, 5490)
        tci = np.asarray(im)
    to_utm = Transformer.from_crs(2056, 32632, always_xy=True)
    to_mercator = Transformer.from_crs(2056, 3857, always_xy=True)
    terrarium = np.empty((2816, 2816), np.float32)
    keys = [(True, 12, x, y) for x in range(2155, 2166) for y in range(1443, 1454)]
    with ThreadPoolExecutor(6) as pool:
        for x, y, img in pool.map(tile, keys):
            if img is None:
                raise RuntimeError(f"Missing DEM tile {x} {y}")
            r, g, b = np.asarray(img, dtype="f").transpose(2, 0, 1)
            i, j = (x - 2155) * 256, (y - 1443) * 256
            terrarium[j:j + 256, i:i + 256] = r * 256 + g + b / 256 - 32768
    dem = np.empty((2048, 2048), np.float32)
    rgb = np.empty((3072, 3072, 3), np.uint8)
    for arr, step, projection in [(dem, 30, to_mercator), (rgb, 20, to_utm)]:
        for j in range(0, len(arr), 128):
            y, x = np.mgrid[j:j + 128, :len(arr)]
            e, n = projection.transform(
                ORIGIN[0] + (x + 0.5) * step - 30720,
                ORIGIN[1] - (y + 0.5) * step + 30720,
            )
            if arr is dem:
                col = (2048 - 2155 + e * 2048 / (np.pi * 6378137)) * 256 - 0.5
                row = (2048 - 1443 - n * 2048 / (np.pi * 6378137)) * 256 - 0.5
                arr[j:j + 128] = map_coordinates(terrarium, (row, col), order=1)
            else:
                for k in range(3):
                    arr[j:j + 128, :, k] = map_coordinates(
                        tci[:, :, k], ((5200020 - n) / 20 - 0.5, (e - 499980) / 20 - 0.5), order=1
                    )
    assert dem.min() > 0 and not (rgb.max(axis=2) == 0).any()
    photo("engadin", rgb)
    land = surfaces(rgb, dem)
    # Pack metres for the wider Alps, then decimetres at 5 m spacing near LSZS.
    local = mosaic(2785, 1154, 5, True)
    y, x = np.mgrid[:1000, :1000] * 2.5 + 0.75
    fine = map_coordinates(local, (y, x), order=1)
    with Path("public/engadin.bin").open("wb") as f:
        np.rint(dem).astype("<i2").tofile(f)
        np.rint(fine * 10).astype("<i2").tofile(f)
        land.tofile(f)


if __name__ == "__main__":
    airport()
    buildings()
    regional()

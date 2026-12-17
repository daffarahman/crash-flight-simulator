"""Fetch and project DEM and orthophoto tiles for the two aerodromes."""

import requests, time, io, concurrent.futures, pathlib, threading
from PIL import Image
import numpy as np
from pathlib import Path

cache = Path(".cache")
cache.mkdir(exist_ok=True)
local = threading.local()


def tile(job):
    dem, z, x, y = job
    file = cache / f"{'height' if dem else 'ortho'}-{z}-{x}-{y}"
    if not hasattr(local, "session"):
        local.session = requests.Session()
    url = (
        f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
        if dem
        else f"https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg"
    )
    for a in range(5):
        try:
            if not file.exists():
                r = local.session.get(url, timeout=15)
                r.raise_for_status()
                file.write_bytes(r.content)
            return x, y, Image.open(io.BytesIO(file.read_bytes())).convert("RGB")
        except Exception as e:
            if a == 4:
                print(file, e, flush=True)
            time.sleep(a + 1)
    return x, y, None


def fetch(name, z, x, y, w, h, dem=False):
    print(name, flush=True)
    out = Image.new("RGB", (w * 256, h * 256))
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        for i, j, img in pool.map(
            tile, [(dem, z, i, j) for i in range(x, x + w) for j in range(y, y + h)]
        ):
            if img:
                out.paste(img, ((i - x) * 256, (j - y) * 256))
            else:
                raise RuntimeError(f"Missing {i} {j}")
    if dem:
        t = np.asarray(out).astype("f")
        heights = t[:, :, 0] * 256 + t[:, :, 1] + t[:, :, 2] / 256 - 32768
        print(heights.min(), heights.max(), flush=True)
        np.rint(heights).astype("<i2").tofile("public/" + name + ".bin")
    else:
        out.save("public/" + name + ".jpg", quality=90, subsampling=0, optimize=True)


if __name__ == "__main__":
    fetch("lflj", 17, 67949, 46940, 6, 8)
    fetch("lflb", 16, 33835, 23406, 6, 8)
    fetch("alps", 12, 2111, 1459, 16, 12, True)
    fetch("region", 12, 2111, 1459, 16, 12)
    fetch("vanoise", 14, 8486, 5860, 16, 16)
    fetch("savoie", 14, 8455, 5846, 10, 11)
    fetch("courchevel", 16, 33970, 23463, 14, 15)
    from surfaces import classify

    classify()

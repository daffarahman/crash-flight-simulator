"""Classify surface responses from the same orthophotos and DEM as the renderer.
2-bit cells, packed in row order. Roads and runways are handled geometrically.
"""

from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import label


def classify():
    dem = np.fromfile("public/alps.bin", dtype="<i2").reshape(3072, 4096)
    rgb = np.asarray(Image.open("public/region.jpg")).astype(np.int16)
    r, g, b = rgb.transpose(2, 0, 1)
    typ = np.zeros(dem.shape, np.uint8)
    # Bare alpine land, forest and grass have different drag and bearing strength.
    typ[(dem > 2200) & (g - r < 13)] = 1
    typ[(g < 76) & (g > r + 5) & (g > b)] = 2
    # Keep continuous water at Lac du Bourget's surface elevation.
    islands, _ = label(
        (abs(dem - 227) < 2) & (b > r + 14) & (g > r + 12) & (b >= g - 7)
    )
    typ[islands == islands[945, 1000]] = 3
    assert 12000 < np.count_nonzero(typ == 3) < 85000
    (
        (typ[:, 0::4]) | (typ[:, 1::4] << 2) | (typ[:, 2::4] << 4) | (typ[:, 3::4] << 6)
    ).tofile(Path("public/land.bin"))


if __name__ == "__main__":
    classify()

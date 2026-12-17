"""Classify surface responses from the same orthophotos and DEM as the renderer.
2-bit cells, packed in row order. Roads and runways are handled geometrically.
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_closing, binary_propagation, find_objects, label


def classify():
    dem = np.fromfile("public/alps.bin", dtype="<i2").reshape(3072, 4096)
    rgb = np.asarray(Image.open("public/region.jpg")).astype(np.int16)
    r, g, b = rgb.transpose(2, 0, 1)
    typ = np.zeros(dem.shape, np.uint8)
    # Bare alpine land, forest and grass have different drag and bearing strength.
    typ[(dem > 2200) & (g - r < 13)] = 1
    typ[(g < 76) & (g > r + 5) & (g > b)] = 2
    # Find large, level bodies of water. Mountain shadows can also look
    # blue, but rarely have a common elevation across the whole patch.
    patches, _ = label((b > r + 12) & (g > r + 9) & (b >= g - 10) & (dem < 2400))
    boxes = find_objects(patches)
    counts = np.bincount(patches.ravel())
    lakes = []
    for i in np.flatnonzero(counts >= 400):
        if i == 0:
            continue
        box = boxes[i - 1]
        region = patches[box] == i
        heights = dem[box][region]
        level = int(np.median(heights))
        if np.mean(abs(heights - level) <= 1) < 0.7:
            continue
        # Include greener shallows only if connected to open water.
        rows, cols = box = tuple(
            slice(max(0, s.start - 5), min(n, s.stop + 5))
            for s, n in zip(box, dem.shape)
        )
        flat = abs(dem[box] - level) <= 3
        shallow = (b[box] > r[box] + 13) & (g[box] > r[box] + 18) & (b[box] >= g[box] - 22)
        wet = binary_propagation((patches[box] == i) & flat, mask=flat & shallow)
        # Bridge boats and small gaps in the orthophotos.
        wet |= binary_closing(wet, iterations=2) & flat
        typ[box][wet] = 3
        lakes.append([cols.start, rows.start, cols.stop, rows.stop, level])
    assert typ[945, 1000] == 3 and np.count_nonzero(typ == 3) > 100000
    Path("src/lakes.json").write_text("[\n  " + ",\n  ".join(map(json.dumps, lakes)) + "\n]\n")
    (
        (typ[:, 0::4]) | (typ[:, 1::4] << 2) | (typ[:, 2::4] << 4) | (typ[:, 3::4] << 6)
    ).tofile(Path("public/land.bin"))


if __name__ == "__main__":
    classify()

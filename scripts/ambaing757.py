"""Bake the Ambaing 757 from the supplied inch-scale, material-split mesh."""

import numpy as np

import plane
from plane import span_cut, swept

# End of panel, hinge intercept, sweep, moving surface ID.
FLAPS = [(6.65, 1.42, 0.103, 10), (13.8, 0.22, 0.284, 11)]


def meshes():
    # The export pairs most triangles with an identical, reversed interior
    # face, often under a different material. Prefer glass and outer skins.
    order = [9, 5, 8, 42, 43, 4, 7, 16, 18, 15, 32, 34, 2, 1, 3, 26, 35, 40]
    parts = []
    indices = []
    offset = 0
    for i in dict.fromkeys(order + list(range(len(plane.g["meshes"])))):
        (prim,) = plane.g["meshes"][i]["primitives"]
        pos = plane.attr(prim["attributes"]["POSITION"])[:, [0, 2, 1]]
        norm = plane.attr(prim["attributes"]["NORMAL"])[:, [0, 2, 1]]
        pos = (pos - [745.269, 166, 1035]) * [-0.0254, 0.0254, 0.0254]
        faces = plane.attr(prim["indices"]).reshape(-1, 3)
        parts.append((i, np.c_[pos, norm * [-1, 1, 1]], faces))
        indices.append(faces + offset)
        offset += len(pos)
    positions = np.vstack([v[:, :3] for _, v, _ in parts])
    _, ids = np.unique(positions.round(5), axis=0, return_inverse=True)
    triangles = np.sort(ids.ravel()[np.vstack(indices)], axis=1)
    _, first = np.unique(triangles, axis=0, return_index=True)
    keep = np.zeros(len(triangles), dtype=bool)
    keep[first] = True
    for i, v, faces in parts:
        selected, keep = keep[: len(faces)], keep[len(faces) :]
        if selected.any():
            yield i, v, faces[selected]


def wing(groups, chunk, side):
    def save(piece, surface=8):
        plane.save(groups, "wing", *piece, surface)

    # The slats, flaps and spoilers share the wing skin. Cut each swept
    # hinge before dividing the panels into independent damage sections.
    root, chunk = span_cut(chunk, side, 2.6)
    chunk, tip = span_cut(chunk, side, 18.45)
    save(root)
    save(tip)
    slat, skin = swept(chunk, -5.28, 0.544)
    save(slat, 17)
    for end, hinge, slope, surface in [*FLAPS, (18.45, 0.22, 0.284, 12)]:
        if surface == 12:
            panel = skin
        else:
            panel, skin = span_cut(skin, side, end)
        fixed, moving = swept(panel, hinge, slope)
        save(moving, surface)
        if surface == 11:
            v, f = fixed
            upper = v[f, 4].mean(1) > 0.55
            save((v, f[~upper]))
            fixed, spoiler = swept((v, f[upper]), -0.42, slope)
            save(spoiler, 15)
        save(fixed)


def bake_757():
    plane.load_model("757")
    groups = {}
    for i, v, indices in meshes():
        # Omit the high-poly lamp filaments inside the two wing lights.
        if i in (19, 37, 39):
            continue
        for faces in plane.components(v[:, :3], indices):
            pts = v[faces.ravel(), :3]
            lo, hi = pts.min(0), pts.max(0)
            x, y, z = (lo + hi) / 2
            side = "L" if x < 0 else "R"
            sign = -1 if x < 0 else 1
            x = abs(x)
            if i == 9:
                name, surface = "body", 2 if z < -19 else 4
            elif i == 4 and hi[0] - lo[0] > 15:
                wing(groups, (v, faces), sign)
                continue
            elif hi[1] > 2.6 and z > 10:
                fixed, rudder = swept((v, faces), 19.08, 0.458, vertical=True)
                plane.save(groups, "fin", *fixed, 1)
                plane.save(groups, "fin", *rudder, 13)
                continue
            elif lo[2] > 16 and x > 2:
                fixed, elevator = swept((v, faces), 20.06, 0.363)
                plane.save(groups, "stab" + side, *fixed, 8)
                plane.save(groups, "stab" + side, *elevator, 14)
                continue
            elif i == 2 or (i == 1 and hi[1] < -3.4 and lo[1] < -3.6):
                nose = z < -10
                axle = "A" if nose or z < 1.59 else "B"
                name = "gear" + ("N" if nose else side) + "tyre" + axle
                surface = 6 if i == 2 else 7
            elif z < -15 and lo[1] < -1.83 and x < 0.65:
                name, surface = "gearN", 9
            elif 1 < x < 4.5 and lo[1] < -1.8 and 0 < z < 3:
                name, surface = "gear" + side, 9
                if hi[1] < -3:
                    name += "truck"
            elif i == 1 and 4 < x < 13 and y > -1.5 and hi[2] > 2.7:
                # Four flap tracks per wing. Some fairings have separate
                # end pieces, so cut every shell at the flap's own hinge.
                _, hinge, slope, surface = FLAPS[0 if x < FLAPS[0][0] else 1]
                fixed, moving = swept((v, faces), hinge, slope)
                plane.save(groups, "wing", *fixed, 8)
                plane.save(groups, "wing", *moving, surface)
                continue
            elif 5.4 < x < 8.1 and -6.1 < z < 0 and hi[0] - lo[0] < 3:
                name, surface = "engine" + side, 3
                if i in (12, 16, 17, 18):
                    surface = 16  # blades and spinner
                elif i == 3 and z < -4.7:
                    surface = 5  # stationary disc behind the fan
            elif i == 26 and 2 < x < 2.3 and -4.9 < z < -4.7:
                continue
            elif x > 2 and hi[2] < 9:
                if i in (26, 35) and hi[0] - lo[0] > 10:
                    wing(groups, (v, faces), sign)
                    continue
                name, surface = "wing", 8
            else:
                name, surface = "body", 1
            plane.save(groups, name, v, faces, surface)
    plane.write_model(groups, "757", compact=True)


if __name__ == "__main__":
    bake_757()

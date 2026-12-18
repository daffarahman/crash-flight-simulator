"""Bake TonyWony's plain A320-200 into the simulator's part and surface format."""

import numpy as np

# Source +X is forward. Preserve the wingtip-fence span and overall length.
SCALE = np.array([34.10 / 3435.7233, 0.0102, 37.57 / 3797.3615])
OFFSET = np.array([0, 0, -5.85])


def transformed(g, attr, node_id, parent):
    node = g["nodes"][node_id]
    world = parent
    if "matrix" in node:
        world = parent @ np.array(node["matrix"]).reshape(4, 4).T
    if "mesh" in node:
        i = node["mesh"]
        mesh = g["meshes"][i]["primitives"][0]
        a = mesh["attributes"]
        linear = world[:3, :3]
        pos = attr(a["POSITION"]) @ linear.T + world[:3, 3]
        normal = attr(a["NORMAL"]) @ np.linalg.inv(linear)
        normal /= np.linalg.norm(normal, axis=1)[:, None]
        yield i, pos, normal, attr(mesh["indices"]).reshape(-1, 3)
    for child in node.get("children", []):
        yield from transformed(g, attr, child, world)


def airbus_parts(g, attr):
    groups = {}

    def add(name, pos, norm, idx, surface):
        v, f = groups.setdefault(name, ([], []))
        used, inverse = np.unique(idx.ravel(), return_inverse=True)
        f.append(inverse + sum(map(len, v)))
        v.append(np.c_[pos[used], norm[used], np.full(len(used), surface)])

    def cabin_windows():
        for side in (-1, 1):
            # Dark glazing behind the two rows of cut passenger windows.
            for a, b in [(-476, 359), (531, 1481)]:
                strip = np.array(
                    [
                        [side * x, y, z]
                        for z in [a, b]
                        for x, y in [(195, 44), (194, 55), (182, 83), (178, 96)]
                    ]
                )
                ids = np.array(
                    [[0, 1, 4], [1, 4, 5], [1, 2, 5], [2, 5, 6], [2, 3, 6], [3, 6, 7]]
                )
                add(
                    "body",
                    strip * SCALE + OFFSET,
                    np.tile([side, 0.3, 0], (8, 1)),
                    ids,
                    2,
                )

    for i, source, normal, idx in transformed(
        g, attr, g["scenes"][0]["nodes"][0], np.eye(4)
    ):
        # Keep the supplied cockpit intact except for the two yokes and
        # their columns. Skip only the hidden passenger rows and cabin liner.
        if i in (458, 461, 462, 463, 97, 98, 99):
            continue
        local = source[:, [2, 1, 0]] * [1, 1, -1]
        pos = local * SCALE + OFFSET
        norm = normal[:, [2, 1, 0]] * [1, 1, -1] / SCALE
        norm /= np.linalg.norm(norm, axis=1)[:, None]
        if i == 0:
            cabin_windows()
        if i in (24, 83, 84, 85, 86, 87, 88):
            # Put the main axles on the 7.59 m track, 12.64 m behind the nose axle.
            pos[:, 0] += np.sign(pos[:, 0]) * (3.795 - 353.5 * SCALE[0])
            pos[:, 2] += 1.42 - (750.71 * SCALE[2] + OFFSET[2])
            pos[:, 1] -= 3.77 - 334.247 * SCALE[1]
            for side, mask in sides(pos, idx):
                tyre = 83 <= i <= 87
                add(
                    "gear" + side + ("tyreA" if tyre else ""),
                    pos,
                    norm,
                    idx[mask],
                    6 if i in (84, 86) else 9,
                )
        elif i in (25, 89):
            # The open doors hinge on the bay, independent of strut travel.
            # Taper the free edge so the two leaves meet when retracted.
            width = np.interp(
                source[:, 0], [501, 595, 708, 761], [38.9, 32.7, 25.2, 22.2]
            )
            hinge = np.interp(
                source[:, 0], [501, 595, 708, 761], [-185.1, -182.7, -179.8, -176.3]
            )
            pos[:, 0] = np.sign(pos[:, 0]) * width * SCALE[0]
            # The shader computes these flat panels' normals. Store the hinge
            # arm here so newly cut vertices interpolate the opening motion.
            norm[:, 0] = (source[:, 1] < -200) * width * SCALE[0]
            pos[:, 1] = hinge * SCALE[1] - norm[:, 0]
            add("body", pos, norm, idx, 24 if i == 25 else 25)
        elif i in (26, 27, 90, 91, 92, 93, 94, 95, 96):
            tyre = 93 <= i <= 95
            pos[:, 2] += -11.22 - (-563.04 * SCALE[2] + OFFSET[2])
            pos[:, 1] -= 3.77 - 327.345 * SCALE[1]
            add(
                "gearNtyreA" if tyre else "gearN",
                pos,
                norm,
                idx,
                6 if i in (93, 94) else 9,
            )
        elif (
            i in (10, 11, 12, 15, 16, 20, 23, 44, 45, 72, 82)
            or 32 <= i <= 43
            or 47 <= i <= 69
        ):
            # Separate each mirrored fan, nacelle and pylon by face.
            surface = 3 if i in (10, 44, 72) else 9 if i in (11, 45) else 12
            if i == 16 or 47 <= i <= 69:
                surface = 16
            for side, mask in sides(pos, idx):
                add("engine" + side, pos, norm, idx[mask], surface)
        elif i in (7, 8, 9, 17, 18, 70, 71, 73, 74, 75):
            add("wing", pos, norm, idx, 7 if i == 7 else 31 if i == 9 else 8)
        else:
            surface = 1
            if i == 1:
                surface = 31
            elif i in (3, 4, 5, 6):
                surface = 31 + i
            elif i in (100, 115, 116):
                surface = 38
            elif 101 <= i <= 106:
                surface = 40 + i - 101
            elif i in (124, 367):
                surface = 52  # recessed MCDU screens
            elif 489 <= i <= 538 or i in (456, 457):
                surface = 49  # original FCU and EFIS controls
            elif 453 <= i <= 455 or 467 <= i <= 488:
                surface = 53  # standby instruments and gear panel
            elif i in (122, 443):
                surface = 51
            elif i in (107, 109) or 117 <= i <= 443:
                surface = (
                    46
                    if i in (118, 119, 335, 336, 337, 361, 362, 363, 364, 365, 366)
                    else 47
                )
            elif i in (451, 452):
                surface = 48
            elif i >= 453 or i == 108:
                surface = 50
            elif i in (110, 444, 445, 446, 447, 448, 449, 450):
                surface = 4
            elif i in (13, 113):
                surface = 13
            elif i in (14, 46, 111, 112):
                surface = 14
            add("body", pos, norm, idx, surface)
    return groups


def sides(pos, idx):
    right = pos[idx, 0].mean(1) > 0
    for side, mask in [("L", ~right), ("R", right)]:
        if mask.any():
            yield side, mask

"""Bake the supplied Ambus 330 GLB. Preserve its surfaces without the airline texture."""

import numpy as np


def ambus_parts(attr, components, save, split, elevator_ranges):
    groups = {}

    def mesh(i):
        # The four primitives share a frame, with +X forward and -Z up.
        pos = attr(i * 4)[:, [1, 2, 0]] * [0.231, -0.231, -0.231] + [0, -5.51, 3]
        normal = attr(i * 4 + 1)[:, [1, 2, 0]] * [1, -1, -1]
        return np.c_[pos, normal], attr(i * 4 + 3).reshape(-1, 3)

    def bounds(vertices, faces):
        points = vertices[faces.ravel(), :3]
        lo, hi = points.min(0), points.max(0)
        return lo, hi, (lo + hi) / 2

    # Extended landing gear. Centre the two slightly skewed bogies, level
    # both axles and align the nose tyres with the main contact plane.
    # Use the fitted bay doors in the airframe instead of the export's
    # second set of flat rectangular nose panels (primitive 1).
    for i in (0, 2):
        v, indices = mesh(i)
        for faces in components(v[:, :3], indices):
            lo, hi, (x, y, z) = bounds(v, faces)
            side = -1 if x < 0 else 1
            nose = z < -10
            name = "gear" + ("N" if nose else "L" if x < 0 else "R")
            aligned = v.copy()
            if nose:
                aligned[:, :3] += [-0.056, -0.64, 0.02]
                # Keep the upper end of the oleo seated inside the bay.
                aligned[:, 1] += np.maximum(0, aligned[:, 1] + 3.32) * 1.3
            else:
                aligned[:, 0] += 0.184 + (v[:, 2] - 3) * 0.053
                aligned[:, 1] += (3 - v[:, 2]) * 0.007
            tyre = (
                i == 0
                and lo[1] < -3.4
                and 0.98 < hi[1] - lo[1] < 1.55
                and hi[2] - lo[2] > 0.99
            )
            if tyre:
                name += "tyre" + ("A" if nose or z < 2.18 else "B")
                aligned[:, 1] += -5.14 - aligned[faces.ravel(), 1].min()
            save(groups, name, aligned, faces, 6 if tyre else 1 if i else 9)

    def swept_cut(chunk, slope, intercept):
        # Give both sides of a moving hinge the same edge vertices.
        vertices, faces = chunk
        d = vertices[:, 2] - slope * np.abs(vertices[:, 0])
        return [
            (v[:, :6], f) for v, f in split((np.c_[vertices, d], faces), 6, intercept)
        ]

    def wing_panels(chunk, side):
        def put(piece, surface):
            save(groups, "wing", *piece, surface)

        # The wing shell stops at the trailing-edge controls. Only
        # the continuous leading edge needs a cut for the slats.
        for station in (3.38, 27.76):
            pair = split(chunk, 0, station * side)
            panel, chunk = pair if side > 0 else reversed(pair)
            if station > 4:
                leading, panel = swept_cut(panel, 0.635, -7.99)
                put(leading, 17)
            put(panel, 8)
        put(chunk, 8)

    def wing_surface(vertices, faces):
        # The GLB's UV islands separate each control into a top, a
        # bottom and narrow end caps. Keep their common hinge intact.
        points = vertices[faces.ravel()]
        x, z = np.abs(points[:, 0]), points[:, 2]
        start, end = x.min(), x.max()
        if start > 19.76 and end < 27.77 and z.min() > 7.34:
            if (z - 0.463 * x + 1.922).max() > 0.18:
                return 12  # aileron
        if start > 9.15 and end < 19.37 and z.min() > 2.74:
            if end - start > 9 or (
                end - start < 0.01 and len(faces) <= 5 and z.min() > 2.87
            ):
                return 11  # outboard flap
            arm = z - 0.392 * x + 0.831
            if arm.min() > -0.02 and arm.max() < 0.83 and len(faces) <= 2:
                return 15  # upper spoiler panels
        if (
            start > 2.9
            and end < 9.17
            and z.min() > 2.18
            and z.max() < 4.7
            and end - start > 6
        ):
            return 10  # inboard flap
        return 8  # fixed wing skin

    v, indices = mesh(3)
    # Only the moving panels and their end caps belong to the elevators.
    # The adjacent fixed tailplane now shares their exact neutral edges.
    elevator = np.zeros(len(v), dtype=bool)
    for start, stop in elevator_ranges:
        elevator[start:stop] = True
    tracks = [0, 0]
    # Texture islands separate the welded nacelles, fan blades and pylons
    # from the wing. Keep the closed bays, omit hidden stowed wheel copies.
    skin = []
    for faces in components(v[:, :3], indices):
        lo, hi, (x, y, z) = bounds(v, faces)
        extent = max(abs(lo[0]), abs(hi[0]))
        # Each canoe-shaped fairing is a connected shell with many UV
        # islands. Split it once, before separating those islands, so
        # both the top and the underside follow the flap above them.
        if 7 < abs(x) < 18 and hi[0] - lo[0] < 0.6 and lo[2] > 0 and hi[2] - lo[2] > 5:
            inner = abs(x) < 9.16
            slope, intercept = (0.108, 1.9) if inner else (0.385, -0.64)
            fixed, moving = swept_cut((v, faces), slope, intercept)
            save(groups, "wing", *fixed, 8)
            save(groups, "wing", *moving, 10 if inner else 11)
            tracks[int(x > 0)] += 1
            continue
        if hi[1] < -0.5 and extent < 5.4 and lo[2] > -0.9 and hi[2] < 4:
            if hi[1] > -2.95 and lo[1] > -2.96:
                continue
        if lo[2] > -22.5 and hi[2] < -19.4 and extent < 0.65 and hi[1] < -0.65:
            continue
        skin.append(faces)
    assert tracks == [4, 4], tracks
    for faces in components(v[:, :3], np.vstack(skin), weld=False):
        lo, hi, (x, y, z) = bounds(v, faces)
        side = -1 if x < 0 else 1
        x = abs(x)
        outboard = max(abs(lo[0]), abs(hi[0]))
        if 7.65 < x < 11 and -9 < z < 1.5 and lo[1] < -0.24 and outboard < 11.1:
            r = np.hypot(x - 9.335, y + 2.31)
            fan = -7.5 < z < -6.8 and r < 1.4 and hi[2] - lo[2] < 1.0
            surface = 16 if fan else 3
            save(groups, "engine" + ("L" if side < 0 else "R"), v, faces, surface)
        elif outboard > 3.37 and hi[2] < 17:
            if outboard > 18 and hi[2] - lo[2] > 12:
                wing_panels((v, faces), side)
            else:
                save(groups, "wing", v, faces, wing_surface(v, faces))
        else:
            surface = 1
            if lo[2] > -22.5 and hi[2] < -19.4 and outboard < 0.69:
                # Only the outer skin and returns pivot. Leave the walls
                # of the well fixed and split centre strips at the seam.
                if hi[1] < -1.88 and lo[1] < -2.33:
                    if lo[0] < -0.01 and hi[0] > 0.01:
                        for surface, piece in enumerate(split((v, faces), 0, 0), 24):
                            save(groups, "body", *piece, surface)
                        continue
                    surface = 24 if side < 0 else 25
                elif hi[1] > -1.6:
                    surface = 9
                else:
                    continue
            elif elevator[faces[0, 0]]:
                assert elevator[faces].all()
                surface = 14
            elif lo[2] > 26 and lo[1] > 3:
                surface = 13
                # The source rudder is posed to starboard. Return the
                # trailing edge to neutral before applying pilot input.
                ids = np.unique(faces)
                v[ids, 0] -= 0.32 * np.maximum(0, v[ids, 2] - 24.51 - 0.568 * v[ids, 1])
            elif hi[2] < -22.85 and lo[1] > 0.75 and hi[1] < 1.45:
                surface = 2
            elif hi[1] < -0.58 and outboard < 2.8 and (lo[2] > -0.9 or hi[2] < -18):
                surface = 9
            save(groups, "body", v, faces, surface)
    return groups

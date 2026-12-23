"""Separate the two single-material meshes in the supplied Ambus 380."""

import numpy as np

import plane


def mesh(index):
    # Metres, -Z forward. Place the origin ahead of the wing trucks.
    pos = plane.attr(4 * index) + [0, -1.2, 11]
    return np.c_[pos, plane.attr(4 * index + 1)], plane.attr(4 * index + 3).reshape(-1, 3)


def gear(groups):
    v, indices = mesh(1)
    for faces in plane.components(v[:, :3], indices):
        pts = v[faces.ravel(), :3]
        lo, hi = pts.min(0), pts.max(0)
        x, y, z = (lo + hi) / 2
        side = "L" if x < 0 else "R"
        if z < -10:
            # Level the nose tyres with the mains. Retain the two little
            # well doors and keep the steering column stationary in roll.
            ids = np.unique(faces)
            v[ids, 1] -= 0.03732
            if y < -5.5:
                name, surface = "gearNtyreA", 6 if lo[1] < -6.25 else 7
            else:
                name, surface = "gearN", 8 if len(faces) == 296 else 9
        else:
            body = abs(x) < 3.7
            name = "gear" + ("B" if body else "") + side
            surface = 8 if len(faces) == 68 else 9
            if len(faces) == 800:
                axle = "A" if z < (5 if body else 0.53) else "C" if z > 6 else "B"
                name += "tyre" + axle
                surface = 6
            elif hi[1] < -5.4:
                # The axle shafts and all three longitudinal brake beams
                # pitch as a rigid unit below the telescoping leg.
                name += "truck"
        plane.save(groups, name, v, faces, surface)


def swept(chunk, intercept, slope, vertical=False):
    v, f = chunk
    station = v[:, 1] if vertical else np.abs(v[:, 0])
    d = v[:, 2] - slope * station
    return [(a[:, :6], b) for a, b in plane.split((np.c_[v, d], f), 6, intercept)]


def span_cut(chunk, side, station):
    pair = plane.split(chunk, 0, station * side)
    return pair if side > 0 else pair[::-1]


def wing_skin(groups, chunk, side, top):
    def save(piece, surface=8):
        plane.save(groups, "wing", *piece, surface)

    # The export includes complete trailing-edge controls, but the slats
    # and speed brakes are painted on. Cut the latter only in the top skin.
    root, chunk = span_cut(chunk, side, 5.8)
    chunk, tip = span_cut(chunk, side, 38.3)
    save(root)
    save(tip)
    slat, skin = swept(chunk, -10.15, 0.72)
    save(slat, 17)
    if top:
        for end, z, slope, surface in [(11.71, 4.05, 0.266, 18), (25.97, 1.59, 0.476, 15)]:
            panel, skin = span_cut(skin, side, end)
            fixed, spoiler = swept(panel, z, slope)
            save(fixed)
            save(spoiler, surface)
    save(skin)


def airframe(groups):
    v, indices = mesh(0)
    # Locate the welded wing/fuselage shell, then use its original UV
    # seams to separate the six cockpit panes, flaps and ailerons.
    for faces in plane.components(v[:, :3], indices):
        pts = v[faces.ravel(), :3]
        lo, hi = pts.min(0), pts.max(0)
        x, y, z = (lo + hi) / 2
        side = "L" if x < 0 else "R"
        x = abs(x)
        if hi[0] - lo[0] > 70:
            shell = faces
            continue
        if hi[1] > 18:
            base, upper = plane.split((v, faces), 1, 4.45)
            fixed, rudder = swept(upper, 32.05, 0.59, vertical=True)
            plane.save(groups, "fin", *base, 1)
            plane.save(groups, "fin", *fixed, 1)
            plane.save(groups, "fin", *rudder, 13)
        elif lo[2] > 27 and x > 5:
            root, outer = span_cut((v, faces), -1 if side == "L" else 1, 2.65)
            fixed, elevator = swept(outer, 35.7, 0.46)
            plane.save(groups, "stab" + side, *root, 8)
            plane.save(groups, "stab" + side, *fixed, 8)
            plane.save(groups, "stab" + side, *elevator, 14)
        elif 9 < x < 27 and hi[0] - lo[0] < 1.05 and 4 < hi[2] - lo[2] < 8 and hi[2] > 10:
            # Each fairing is a single shell crossing the flap hinge.
            inner = x < 11.71
            fixed, track = swept((v, faces), 5.25, 0.266) if inner else swept((v, faces), 2.8, 0.476)
            plane.save(groups, "wing", *fixed, 8)
            plane.save(groups, "wing", *track, 10 if inner else 11)
        elif (13 < x < 17 and z < 2) or (23 < x < 28 and z < 10):
            # Keep the blades and spinner together, clear of the stationary
            # inlet, backing disc, hot section and pylon.
            engine = "engine" + side + ("Out" if x > 20 else "")
            surface = 16 if len(faces) in (156, 992) else 3
            plane.save(groups, engine, v, faces, surface)
        else:
            # Small fixed fittings and the walls inside the flap recesses.
            wing = x > 4
            plane.save(groups, "wing" if wing else "body", v, faces, 8 if wing else 1)

    for faces in plane.components(v[:, :3], shell, weld=False):
        pts = v[faces.ravel(), :3]
        lo, hi = pts.min(0), pts.max(0)
        x, y, z = (lo + hi) / 2
        side = -1 if x < 0 else 1
        span = abs(pts[:, 0])
        start, end = span.min(), span.max()
        if start > 3.3 and end > 39 and start < 6:
            wing_skin(groups, (v, faces), side, len(faces) == 464)
        elif start > 4.52 and end < 34.93 and lo[2] > 5.8:
            surface = 12 if start > 26.4 else 10 if end < 11.72 else 11
            plane.save(groups, "wing", v, faces, surface)
        elif start > 3.3:
            plane.save(groups, "wing", v, faces, 8)
        else:
            glass = lo[1] > 0.81 and hi[1] < 1.5 and hi[2] < -25 and len(faces) in (12, 24)
            plane.save(groups, "body", v, faces, 2 if glass else 1)


def bake_380():
    plane.load_model("models/ambus380.glb")
    groups = {}
    gear(groups)
    airframe(groups)
    plane.write_model(groups, "380")


if __name__ == "__main__":
    bake_380()

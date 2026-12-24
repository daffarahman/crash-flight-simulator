"""Bake the five supplied airliners into flight and damage sections."""

import itertools
import json
import struct
from pathlib import Path

import numpy as np
import plane

MODELS = ["777", "787", "175", "320", "10"]


def prepare_source(model):
    """Convert a fresh export once. Retain the source material IDs as
    semantic tags for baking, without embedding the airline artwork."""
    plane.load_model(model)
    doc = plane.g
    if "sourceMaterial" in doc["meshes"][0]["primitives"][0].get("extras", {}):
        return
    title = plane.names[model]
    source = Path("models") / (plane.filename(model) + ".glb")
    backup = Path(".cache") / source.name
    backup.parent.mkdir(exist_ok=True)
    if not backup.exists():
        backup.write_bytes(plane.b)
    extras = doc["asset"]["extras"]
    extras["sourceTitle"] = extras["title"]
    extras["title"] = title
    doc["scenes"][doc["scene"]]["name"] = title
    doc["materials"] = [
        {
            "name": "White",
            "pbrMetallicRoughness": {
                "baseColorFactor": [1, 1, 1, 1],
                "metallicFactor": 0,
                "roughnessFactor": 1,
            },
            "doubleSided": True,
        }
    ]
    for mesh in doc["meshes"]:
        for p in mesh["primitives"]:
            p.setdefault("extras", {})["sourceMaterial"] = p["material"]
            p["material"] = 0
            p["attributes"].pop("COLOR_0", None)
    images = {image["bufferView"] for image in doc.get("images", [])}
    for key in ("textures", "images", "samplers", "extensionsUsed"):
        doc.pop(key, None)
    # Repack the binary chunk, skipping the image buffers.
    data = bytearray()
    views = []
    remap = {}
    for i, view in enumerate(doc["bufferViews"]):
        if i in images:
            continue
        remap[i] = len(views)
        start = 28 + plane.size + view.get("byteOffset", 0)
        view["byteOffset"] = len(data)
        data += plane.b[start : start + view["byteLength"]]
        data += bytes(-len(data) % 4)
        views.append(view)
    for a in doc["accessors"]:
        a["bufferView"] = remap[a["bufferView"]]
    doc["bufferViews"] = views
    doc["buffers"][0]["byteLength"] = len(data)
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    source.write_bytes(
        struct.pack(
            "<4sIII4s", b"glTF", 2, 28 + len(header) + len(data), len(header), b"JSON"
        )
        + header
        + struct.pack("<I4s", len(data), b"BIN\0")
        + data
    )


def meshes(model):
    plane.load_model(model)

    def visit(index, parent):
        node = plane.g["nodes"][index]
        transform = parent
        if "matrix" in node and index != 0:
            transform = parent @ np.array(node["matrix"]).reshape(4, 4).T
        if "mesh" in node:
            i = node["mesh"]
            for p in plane.g["meshes"][i]["primitives"]:
                if p.get("mode", 4) != 4:
                    continue
                linear = transform[:3, :3]
                pos = (
                    plane.attr(p["attributes"]["POSITION"]) @ linear.T
                    + transform[:3, 3]
                )
                norm = plane.attr(p["attributes"]["NORMAL"]) @ np.linalg.inv(linear)
                norm /= np.maximum(1e-9, np.linalg.norm(norm, axis=1, keepdims=True))
                faces = plane.attr(p["indices"]).astype(int).reshape(-1, 3)
                yield i, p["extras"]["sourceMaterial"], np.c_[pos, norm], faces
        for child in node.get("children", []):
            yield from visit(child, transform)

    yield from visit(0, np.eye(4))


FRAME = {
    "777": (1186.17, 1339.37, 220, -0.0254),
    "787": (1177.02, 1132.28, 220, 0.0254),
    "175": (542.53, 660, 120, 0.0254),
    "320": (3073.61, 3089.06, 782.64, 0.0053),
    "10": (0, 3.45, 0, 1),
}


def aligned(model):
    x, y, z, scale = FRAME[model]
    sign = np.sign(scale)
    for i, j, v, f in meshes(model):
        pos = (v[:, [0, 2, 1]] - [x, z, y]) * [-scale, abs(scale), scale]
        norm = v[:, [3, 5, 4]] * [-sign, 1, sign]
        yield i, j, np.c_[pos, norm], f


# Surveyed hinge endpoints and frame stations are also consumed by the
# renderer and crash solver. Positive Z points aft, dimensions are metres.
def components(model):
    # SketchUp exports include reverse faces under a second material.
    # Keep the exterior copy, especially on the window and fan openings.
    priority = {
        "777": [22, 20, 3, 34, 21, 5, 27, 28, 29, 30, 23, 25, 26, 32, 11, 7],
        "320": [12, 1, 2, 20, 21, 3, 4, 13, 14, 15, 34, 16, 17, 10],
        "175": [21, 35, 36, 11, 22, 39, 19, 2, 6, 9],
        "787": [26, 36, 31, 33, 3, 15, 0],
        "10": [24, 9],
    }[model]
    parts = sorted(
        aligned(model), key=lambda p: priority.index(p[1]) if p[1] in priority else 100
    )
    pieces = []
    for i, m, v, f in parts:
        if model == "777" and m == 0:  # Entire reversed interior duplicate
            continue
        for faces in plane.components(v[:, :3], f):
            pieces.append((i, m, v, faces))
    positions = np.vstack([v[f.ravel(), :3] for _, _, v, f in pieces])
    _, vertices = np.unique(positions.round(5), axis=0, return_inverse=True)
    _, first = np.unique(
        np.sort(vertices.reshape(-1, 3), axis=1), axis=0, return_index=True
    )
    keep = np.zeros(len(positions) // 3, dtype=bool)
    keep[first] = True
    for i, m, v, f in pieces:
        selected, keep = keep[: len(f)], keep[len(f) :]
        if selected.any():
            p = v[f.ravel(), :3]
            yield i, m, v, f[selected], p.min(0), p.max(0)


def classify(model, i, m, lo, hi):
    x, y, z = (lo + hi) / 2
    side = "R" if x > 0 else "L"
    x = abs(x)
    w, _h, length = hi - lo
    bottom = lo[1]

    def gear(nose, tyre, rubber, axle="A", beam=False):
        name = "gear" + ("N" if nose else side)
        if tyre:
            return name + "tyre" + ("A" if nose else axle), 6 if rubber else 7
        return name + ("truck" if beam and not nose else ""), 9

    def engine(fan, dark, metal=False, tail=False):
        return "engine" + (
            "T" if tail else side
        ), 16 if fan else 5 if dark else 7 if metal else 3

    if model == "10":
        if m == 24:
            return "body", 2
        if m == 14 and x > 7:
            return engine(False, False)
        if m in (0, 1, 2, 3, 4, 5, 6, 11) or (m in (16, 17) and (x > 7 or y > 4)):
            return engine(m in (16, 17), m in (1, 4), m in (2, 3, 6), y > 4)
        if m == 10:
            return "fin", 1
        if m == 8:
            return "stab" + side, 8
        if m in (7, 25, 12):
            return "wing", 8
        if m in (13, 16, 17, 18, 19, 20, 21, 22, 23) and (bottom < -2.2 or x > 3):
            return gear(
                z < -10, m in (19, 21), m == 21, "A" if z < 2.08 else "B", hi[1] < -3.6
            )
        return "body", 1

    if model == "787":
        if m in (26, 36):
            return "body", 2 if m == 36 else 4
        if (370 <= i <= 849 and z > -5) or 1831 <= i <= 1884 or 1816 <= i <= 1820:
            tyre = i in (1834, 1836) or 601 <= i <= 608 or 841 <= i <= 848
            return gear(
                i >= 1816, tyre, m == 3, "A" if z < 1.96 else "B", hi[1] < -4.05
            )
        if 850 <= i <= 908:
            return "fin", 1
        if 7 < x < 11.7 and z < 2 and bottom < -0.55 and w < 4:
            return engine(m in (31, 33), m in (29, 32), m in (20, 28))
        if z > 23 and x > 1.1:
            return "stab" + side, 8
        if x > 3 and -8 < z < 15.5:
            return "wing", 8
        return "body", 1

    if model == "175":
        if m == 21:
            return "body", 2 if z < -10.7 else 4
        if (z < -8 and bottom < -1.7 and w < 1.3 and x < 0.65) or (
            1.85 < x < 3.12 and 0.1 < z < 2 and w < 1.6 and (bottom < -1.38 or m == 36)
        ):
            return gear(
                z < 0,
                m == 35
                or (hi[1] < -2.13 and abs(z - (-10.05 if z < 0 else 1.304)) < 0.045),
                m == 35,
            )
        if 3.07 < x < 4.95 and -3.7 < z < 0.28 and bottom < -0.74 and w < 2:
            return engine(
                (m == 11 and z < -2.8) or (m == 0 and z < -2.8 and y < -1.1),
                m in (13, 24, 40),
                m == 22,
            )
        if z > 9 and hi[1] > 2:
            return "fin", 1
        if z > 11.8 and x > 0.55:
            return "stab" + side, 8
        return ("wing", 8) if x > 1.55 and -3 < z < 7 else ("body", 1)

    if model == "320":
        if m == 12:
            return "body", 2 if z < -12.7 else 4
        if (
            (m == 4 and 3 < x < 4.5 and bottom < -1.5)
            or m in (1, 2, 19, 20, 21)
            or (m in (3, 18) and (z < -9 and y < -1.3 or 2.3 < x < 4.5 and z > -0.5))
        ):
            return gear(z < -9, m in (1, 2, 19, 20, 21), m in (1, 2, 19))
        if 4.58 < x < 7 and -5.5 < z < 0.3 and w < 2.6 and bottom < -1.2:
            return engine(m == 31, m in (16, 17), m in (4, 33) and z < -4.5)
        if z > 14.8 and x > 0.81:
            return "stab" + side, 8
        if x > 2.07 and -5 < z < 8.5:
            return "wing", 8
        return "body", 1

    if m in (3, 20, 22):
        return "body", 2 if z < -24 else 4
    if x < 1 and z < -20 and w < 1.7 and -3.5 < bottom < -3.07:
        return "gearN", 3
    if (
        w < 3
        and (bottom < -3.59 or m in (2, 21, 33, 35) and bottom < -1.25)
        and x < 6.3
    ):
        nose = z < -12
        tyre = m == 34 or (
            hi[1] < -4.02
            and length < 1.35
            and (abs(z + 23.692) < 0.04 if nose else abs(x - 5.22) > 0.29)
        )
        axle = "A" if z < 1.38 else "C" if z > 2.94 else "B"
        return gear(nose, tyre, m == 34, axle, hi[1] < -4.12)
    if 7.5 < x < 12 and -10 < z < 1.6 and w < 4.3 and bottom < -0.36:
        return engine(m in (5, 27, 28, 29, 30), m in (25, 26), m == 23 and z < -8.9)
    if z > 22 and (x > 2.6 or w > 7):
        return "stabilizers", 8
    if x > 3.1 and -10 < z < 14:
        return "wing", 8
    return "body", 1


def cut(chunk, endpoints, vertical=False):
    a, b = endpoints
    axis = int(vertical)
    slope = (b[2] - a[2]) / (b[axis] - a[axis])
    return plane.swept(chunk, a[2] - slope * a[axis], slope, vertical)


def flat_edges(chunk, axis):
    v, f = chunk
    tri = v[f].copy()
    a, b, c = tri[:, :, :3].transpose(1, 0, 2)
    normal = np.cross(b - a, c - a)
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-8)
    sharp = (np.abs(normal[:, axis]) > 0.78) & (
        np.abs(tri[:, :, axis + 3].mean(1)) < 0.78
    )
    tri[sharp, :, 3:6] = normal[sharp, None, :]
    return tri.reshape(-1, 6), np.arange(f.size).reshape(-1, 3)


def controls(groups, geometry, model):
    def take(name):
        v, f = groups.pop(name)
        return np.vstack(v)[:, :6], np.concatenate(f).reshape(-1, 3)

    def store(name, piece, surface):
        plane.save(groups, name, *piece, surface)

    if "fin" not in groups:
        front, rear = plane.split(take("shell"), 2, geometry["vertical"][0][1] - 0.7)
        rear, fin = plane.split(rear, 1, geometry["fin"])
        store("body", front, 1)
        store("body", rear, 1)
    else:
        fin = take("fin")
    if model == "777":
        # The 777 uses shared normals across sharp trailing edges. Split
        # these triangles so the rudder and tip don't look crumpled at rest.
        fin = flat_edges(fin, 0)
    fixed, rudder = cut(fin, geometry["rudder"], True)
    close_hinge(groups, "fin", geometry["rudder"], rudder, 13, True)
    close_hinge(groups, "fin", geometry["rudder"], fixed, 8, True)
    store("fin", fixed, 8)
    store("fin", rudder, 13)
    if "stabilizers" in groups:
        for side, part in zip("LR", plane.split(take("stabilizers"), 0, 0)):
            store("stab" + side, part, 8)

    for side, wing in zip("LR", plane.split(take("wing"), 0, 0)):
        sign = 1 if side == "R" else -1
        if model == "777":
            wing = flat_edges(wing, 1)
        name = "stab" + side
        fixed, elevator = cut(take(name), geometry["elevator"])
        close_hinge(groups, name, geometry["elevator"], elevator, 14)
        close_hinge(groups, name, geometry["elevator"], fixed, 8)
        store(name, fixed, 8)
        store(name, elevator, 14)

        # Sever both skins exactly on each hinge. The two flaps and the
        # outboard aileron have independent axes, including their fairings.
        hinges = geometry["trailing"]
        root, panels = plane.span_cut(wing, sign, hinges[0][0])
        panels, tip = plane.span_cut(panels, sign, hinges[-1][0])
        store("wing", root, 8)
        store("wing", tip, 8)
        slat, panels = cut(panels, geometry["slat"])
        close_hinge(groups, "wing", geometry["slat"], slat, 17)
        close_hinge(groups, "wing", geometry["slat"], panels, 8)
        store("wing", slat, 17)
        for j, (start, end) in enumerate(itertools.pairwise(hinges)):
            if j == 2:
                panel = panels
            else:
                panel, panels = plane.span_cut(panels, sign, end[0])
            fixed, surface = cut(panel, [start, end])
            close_hinge(groups, "wing", [start, end], surface, 10 + j)
            close_hinge(groups, "wing", [start, end], fixed, 8)
            store("wing", surface, 10 + j)
            if j == 1:
                v, f = fixed
                # Spoilers open on the upper surface only. Keep a shallow
                # recessed web underneath so the deployed panel has a well.
                center = v[f, :3].mean(1)
                # Some exporters reverse the normals of individual panels.
                x = np.abs(center[:, 0])
                plane_y = start[1] + (end[1] - start[1]) * (x - start[0]) / (
                    end[0] - start[0]
                )
                upper = (np.abs(v[f, 4].mean(1)) > 0.45) & (center[:, 1] > plane_y)
                store("wing", (v, f[~upper]), 8)
                hinge = np.array([start, end]) - [0, 0, geometry["spoiler"]]
                fixed, spoiler = cut((v, f[upper]), hinge)
                store("wing", spoiler, 15)
                v, f = spoiler
                store("wing", (v - [0, 0.028, 0, 0, 0, 0], f), 5)
            store("wing", fixed, 8)


def windows(groups, geometry):
    # The trijet's original windows were painted on the livery. Project
    # annular frames and recessed glass onto its curved shell on both sides.
    verts, faces = groups["body"]
    triangles = np.vstack(verts)[np.concatenate(faces).reshape(-1, 3), :3]
    theta = np.arange(16) * np.pi / 8
    for sign in (-1, 1):
        skin = triangles[triangles[:, :, 0].mean(1) * sign > 0]
        a, b, c = skin.transpose(1, 0, 2)
        cross = lambda u, v: u[..., 1] * v[..., 2] - u[..., 2] * v[..., 1]
        det = cross(b - a, c - a)
        det[abs(det) < 1e-9] = np.nan
        for left, right in zip(geometry["doors"], geometry["doors"][1:]):
            for z in np.linspace(
                left + 1.14, right - 1.14, round((right - left - 2.28) / 0.64) + 1
            ):
                point = np.array([0, geometry["windowY"], z])
                u = cross(point - a, c - a) / det
                v = cross(b - a, point - a) / det
                hits = np.where((u >= 0) & (v >= 0) & (u + v <= 1))[0]
                index = max(hits, key=lambda i: sign * a[i, 0])
                normal = np.cross(b[index] - a[index], c[index] - a[index])
                normal /= np.linalg.norm(normal) * np.sign(normal[0]) * sign
                point[0] = (
                    a[index]
                    + u[index] * (b[index] - a[index])
                    + v[index] * (c[index] - a[index])
                )[0]
                rings = []
                for r, offset in [(1, 0.022), (0.87, 0.021), (0.82, 0.014)]:
                    ring = np.tile(point, (16, 1))
                    ring[:, 1] += 0.226 * r * np.sin(theta)
                    ring[:, 2] += 0.167 * r * np.cos(theta)
                    ring[:, 0] += (offset - (ring - point) @ normal) / normal[0]
                    rings.append(ring)
                vertices = np.c_[np.vstack(rings), np.tile(normal, (48, 1))]
                frame = []
                for j in range(32):
                    k = j + 1 if j % 16 < 15 else j - 15
                    frame.extend([[j, k, j + 16], [k, k + 16, j + 16]])
                glass = [[32, j, j + 1] for j in range(33, 47)]
                plane.save(groups, "body", vertices, np.array(frame), 7)
                plane.save(groups, "body", vertices, np.array(glass), 4)


def fan_blades(groups):
    # Add pitched swept blades ahead of the 320's flat intake disc.
    for side, sign in zip("LR", (-1, 1)):
        center = [sign * 5.82, -2.05, -4.57]
        for angle in np.arange(24) * np.pi / 12:
            r = np.array([0.19, 0.19, 0.765, 0.765])
            theta = angle + np.array([0, 0.29, 0.55, 0.25])
            xyz = (
                center
                + np.c_[
                    r * np.cos(theta), r * np.sin(theta), [-0.01, 0.04, 0.035, -0.065]
                ]
            )
            norm = np.cross(xyz[2] - xyz[0], xyz[1] - xyz[0])
            norm /= np.linalg.norm(norm)
            v = np.c_[xyz, np.tile(norm, (4, 1))]
            plane.save(groups, "engine" + side, v, np.array([[0, 2, 1], [0, 3, 2]]), 16)


def close_hinge(groups, part, endpoints, piece, surface, vertical=False):
    # Give the two lips of a cut thickness. Project the newly cut edges
    # onto the hinge line, retaining independent vertices for each half.
    v, f = piece
    start, end = np.array(endpoints)
    axis = int(vertical)
    t = (np.abs(v[:, axis]) - start[axis]) / (end[axis] - start[axis])
    line = start + t[:, None] * (end - start)
    line[:, 0] *= np.sign(v[:, 0])
    on_edge = np.abs(v[:, 2] - line[:, 2]) < 1e-5
    edges = np.vstack([f[:, [i, (i + 1) % 3]] for i in range(3)])
    edges = edges[on_edge[edges].all(1)]
    if not len(edges):
        return
    a, b = edges.T
    normal = np.zeros_like(line)
    normal[:, 2] = -1
    normal[:, axis] = (end[2] - start[2]) / (end[axis] - start[axis])
    if not vertical:
        normal[:, 0] *= np.sign(v[:, 0])
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    vertices = np.vstack([np.c_[v[:, :3], normal], np.c_[line, normal]])
    triangles = np.vstack([np.c_[a, b, b + len(v)], np.c_[a, b + len(v), a + len(v)]])
    plane.save(groups, part, vertices, triangles, surface)


def bake(model):
    geometry = json.loads(Path("src/jetGeometry.json").read_text())[model]
    groups = {}
    for i, m, v, f, lo, hi in components(model):
        name, surface = classify(model, i, m, lo, hi)
        if name == "body" and surface == 1:
            # Adjacent livery patches can have opposite winding even on
            # the same shell. Point their normals out before repainting.
            v = v.copy()
            stations = np.array(geometry["profile"])
            center = np.interp(v[:, 2], stations[:, 0], stations[:, 1])
            inward = v[:, 0] * v[:, 3] + (v[:, 1] - center) * v[:, 4] < 0
            v[inward, 3:6] *= -1
            # Smooth the old decal boundaries on the cylindrical cabin.
            radius = np.interp(v[:, 2], stations[:, 0], stations[:, 2])
            radial = np.c_[v[:, 0], v[:, 1] - center, np.zeros(len(v))]
            length = np.linalg.norm(radial, axis=1)
            sidewall = (
                (np.abs(v[:, 0]) > radius * 0.72)
                & (radius > 0.945 * stations[:, 2].max())
                & (np.abs(v[:, 5]) < 0.22)
            )
            v[sidewall, 3:6] = radial[sidewall] / length[sidewall, None]
        if name == "body" and surface == 1 and model in ("777", "320"):
            name = "shell"
        # A few door panels share a connected component with the belly
        # or wing. Separate the actual faces before cutting the wing skin.
        if name in ("body", "shell", "wing") and model in ("777", "320", "175"):
            p = v[f, :3]
            x, _y, z = p.mean(1).T
            lower = p[:, :, 1].min(1)
            if model == "777":
                door = (lower < -2.86) & (abs(z + 23.92) < 1.22) & (abs(x) < 0.88)
                main = (lower < -2.48) & (x < -4) & (z > 0)
                plane.save(groups, "gearL", v, f[main], 3)
                f, door = f[~main], door[~main]
            elif model == "320":
                door = (lower < -2.085) & (abs(z + 11.34) < 0.46) & (abs(x) < 0.68)
            else:
                door = (lower < -1.66) & (abs(z + 10.19) < 0.59) & (abs(x) < 0.55)
            plane.save(groups, "gearN", v, f[door], 3)
            f = f[~door]
        if name.startswith("gearN"):
            # Level the contact patches without scaling the tyres.
            v = v.copy()
            v[:, 1] += {"777": -0.408, "10": 0.389, "320": -0.007}.get(model, 0)
        if model == "787" and name.endswith("tyreB"):
            v = v.copy()
            v[:, 1] -= 0.017
        if model == "10" and name == "engineT" and surface == 16:
            # Bring the rotor forward of the fin spar in the inlet duct.
            v = v.copy()
            v[:, 2] -= 3.25
        plane.save(groups, name, v, f, surface)
    if model == "10":
        windows(groups, geometry)
    if model == "320":
        fan_blades(groups)
    controls(groups, geometry, model)
    plane.write_model(groups, model, compact=True, cuts=geometry)


if __name__ == "__main__":
    import sys

    for model in sys.argv[1:] or MODELS:
        prepare_source(model)
        bake(model)

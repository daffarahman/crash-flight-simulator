import json, struct, numpy as np
from pathlib import Path


names = json.loads(Path("src/aircraftNames.json").read_text())


def filename(model):
    return names[model].lower().replace(" ", "")


def load_model(model):
    global b, size, g
    b = Path(f"models/{filename(model)}.glb").read_bytes()
    size = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20 : 20 + size])


def attr(index):
    a = g["accessors"][index]
    v = g["bufferViews"][a["bufferView"]]
    k = {"SCALAR": 1, "VEC3": 3, "VEC2": 2}[a["type"]]
    return np.frombuffer(
        b,
        {5126: "<f4", 5123: "<u2", 5125: "<u4"}[a["componentType"]],
        k * a["count"],
        28 + size + v.get("byteOffset", 0) + a.get("byteOffset", 0),
    ).reshape(-1, k)


def split(chunk, axis, boundary):
    verts, faces = chunk
    d = verts[faces, axis] - boundary
    left = d.max(1) <= 0
    right = (d.min(1) >= 0) & ~left
    crossing = faces[~left & ~right]
    results = []
    for mask, sign in [(left, -1), (right, 1)]:
        ids, idx = np.unique(faces[mask], return_inverse=True)
        xyz = [verts[ids]]
        indices = [idx.reshape(-1, 3)]
        count = len(ids)
        points = []
        tris = []
        for face in crossing:
            poly = verts[face]
            result = []
            for a, b in zip(poly, np.roll(poly, -1, axis=0)):
                da, db = (a[axis] - boundary) * sign, (b[axis] - boundary) * sign
                if da >= 0:
                    result.append(a)
                if da * db < 0:
                    result.append(a + (b - a) * da / (da - db))
            if len(result) >= 3:
                points.extend(result)
                tris.extend(
                    [
                        [count, count + k, count + k + 1]
                        for k in range(1, len(result) - 1)
                    ]
                )
                count += len(result)
        if points:
            xyz.append(np.array(points))
            indices.append(np.array(tris))
        results.append((np.vstack(xyz), np.vstack(indices)))
    return results


def swept(chunk, intercept, slope, vertical=False):
    v, f = chunk
    station = v[:, 1] if vertical else np.abs(v[:, 0])
    d = v[:, 2] - slope * station
    return [(a[:, :6], b) for a, b in split((np.c_[v, d], f), 6, intercept)]


def span_cut(chunk, side, station):
    pair = split(chunk, 0, station * side)
    return pair if side > 0 else pair[::-1]


def partition(groups, model, cuts=None):
    """Split the continuous skin at load-bearing frames, preserving the exact
    position, material and normal on both sides of every shared edge."""
    cuts = cuts or json.loads(Path(f"src/{filename(model)}-cuts.json").read_text())

    def take(name):
        v, f = groups.pop(name)
        return np.vstack(v), np.concatenate(f).reshape(-1, 3)

    def put(name, chunk):
        v, f = chunk
        assert len(v) and len(f), name
        vertices, indices = groups.setdefault(name, ([], []))
        indices.append(f.ravel() + sum(map(len, vertices)))
        vertices.append(v)

    body = take("body")
    if model == "172":
        # Separate the welded wheel fairings and high wings from the cabin.
        legs, body = split(body, 1, -0.74)
        for side, leg in zip("LR", split(legs, 0, 0)):
            put("gear" + side, leg)
        nose, body = split(body, 2, cuts["fuselage"][0])
        put("engine", nose)
        front, tail = split(body, 2, 3.4)
        tail, fin = split(tail, 1, cuts["fin"])
        lower, upper = split(front, 1, 0.46)
        left, upper = split(upper, 0, -0.51)
        upper, right = split(upper, 0, 0.51)
        for chunk in (left, right):
            put("wing", chunk)
        for chunk in (lower, upper, tail):
            put("body", chunk)
        body = take("body")
    elif "fin" in groups:
        fin = take("fin")
    else:
        # Keep the small aerials above the cabin with their fuselage stations.
        front, tail = split(body, 2, cuts["fuselage"][-3])
        tail, fin = split(tail, 1, cuts["fin"])
        put("body", front)
        put("body", tail)
        body = take("body")
    put("fin", fin)
    for i, z in enumerate(cuts["fuselage"][1:-1]):
        part, body = split(body, 2, z)
        put("hull" + str(i), part)
    if "stabL" not in groups:
        tailL, body = split(body, 0, -cuts["stabilizer"])
        body, tailR = split(body, 0, cuts["stabilizer"])
        put("stabL", tailL)
        put("stabR", tailR)
    put("hull" + str(len(cuts["fuselage"]) - 2), body)
    left, right = split(take("wing"), 0, 0)
    for side, chunk, sign in [("L", left, -1), ("R", right, 1)]:
        for i, x in enumerate(cuts["wing"][:-1]):
            inner, outer = split(chunk, 0, sign * x)
            if sign < 0:
                inner, outer = outer, inner
            put("root" + side if i == 0 else "wing" + side + str(i - 1), inner)
            chunk = outer
        put("wing" + side + "5", chunk)
    return groups


def zezna_parts():
    # Both meshes in the WIP use one material. Centre on the cabin with
    # the main axle slightly behind the CG. The propeller faces -Z.
    for i, mesh in enumerate(g["meshes"]):
        p = mesh["primitives"][0]
        pos = attr(p["attributes"]["POSITION"])[:, [0, 2, 1]] * [-1.14, 1.14, 1.14]
        pos[:, 2] += 0.30
        norm = attr(p["attributes"]["NORMAL"])[:, [0, 2, 1]] * [-1, 1, 1]
        yield i, pos, norm, attr(p["indices"]).reshape(-1, 3), 0


def zezna_surface(mesh, pts):
    if mesh == 1:
        return "body", 0
    lo, hi = pts.min(0), pts.max(0)
    x, y, z = (lo + hi) / 2
    if z < -2:
        return "engine", 11 if hi[0] - lo[0] > 0.4 else 3
    if y < -0.7:
        side = "N" if z < -0.7 else "R" if x > 0 else "L"
        if lo[1] < -1.18:
            return "gear" + side + "tyreA", 6
        return "gear" + side, 3 if hi[1] > -0.8 else 0
    if z > 3:
        return "body", 13 if hi[1] > 1 else 12
    if abs(x) > 1:
        return "wing", (15 if abs(x) > 3 else 14) if lo[1] > 0 else 0
    return "body", 2 if abs(x) < 0.47 else 3


def components(pos, idx, weld=True):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    if weld:
        _, ids = np.unique(pos.round(3), return_inverse=True, axis=0)
        links = ids.ravel()[idx]
    else:
        links = idx
    n = int(links.max()) + 1
    graph = coo_matrix(
        (np.ones(links.size), (links.ravel(), np.roll(links, 1, axis=1).ravel())),
        shape=(n, n),
    )
    _, labels = connected_components(graph, directed=False)
    labels = labels[links[:, 0]]
    order = labels.argsort(kind="stable")
    yield from np.split(idx[order], np.flatnonzero(np.diff(labels[order])) + 1)


def save(groups, name, vertices, faces, mat):
    if len(faces) == 0:
        return
    used, ind = np.unique(faces.ravel(), return_inverse=True)
    v, f = groups.setdefault(name, ([], []))
    f.append(ind + sum(map(len, v)))
    v.append(np.c_[vertices[used], np.full(len(used), mat)])


def bake_zezna():
    load_model("172")
    groups = {}
    for i, pos, norm, idx, _ in zezna_parts():
        vertices = np.c_[pos, norm]
        for faces in components(pos, idx):
            name, surface = zezna_surface(i, pos[faces].reshape(-1, 3))
            save(groups, name, vertices, faces, surface)
    write_model(groups, "172")


def write_model(groups, model, compact=False, cuts=None):
    groups = partition(groups, model, cuts)
    data = bytearray()
    meta = {}
    for name, (v, f) in groups.items():
        arr = np.vstack(v).astype("<f4")
        indices = np.concatenate(f).astype("<u4")
        if compact:
            # Share duplicate vertices from the cut edges, keeping normal and
            # surface discontinuities on opposite sides of a hinge.
            arr, remap = np.unique(arr, axis=0, return_inverse=True)
            indices = remap.ravel()[indices].astype("<u4")
        print(name, len(arr), arr[:, :3].min(0), arr[:, :3].max(0))
        meta[name] = [len(data), len(arr), len(indices)]
        data += arr.tobytes() + indices.tobytes()
    Path(f"public/{filename(model)}.bin").write_bytes(data)
    Path(f"public/{filename(model)}.json").write_text(json.dumps(meta))


if __name__ == "__main__":
    from fleet import MODELS, bake
    from ambus import ambus_parts
    from ambus380 import bake_380
    from ambaing import bake_747
    from ambaing757 import bake_757

    bake_zezna()
    load_model("330")
    elevator_ranges = g["meshes"][3]["primitives"][0]["extras"]["elevatorVertexRanges"]
    write_model(ambus_parts(attr, components, save, split, elevator_ranges), "330")
    bake_380()
    bake_747()
    bake_757()
    for model in MODELS:
        bake(model)

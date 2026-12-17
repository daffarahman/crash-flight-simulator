import json, struct, numpy as np
from pathlib import Path

def load_model(path):
    global b, size, g
    b = Path(path).read_bytes()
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


def parts():
    for i, m in enumerate(g["meshes"]):
        p = m["primitives"][0]
        pos = (
            attr(p["attributes"]["POSITION"])[:, [0, 2, 1]] - [119.44, 160, 565]
        ) * 0.02355
        pos[:, 0] *= -1
        norm = attr(p["attributes"]["NORMAL"])[:, [0, 2, 1]]
        norm[:, 0] *= -1
        idx = attr(p["indices"]).reshape(-1, 3)
        yield i, pos, norm, idx, p["material"]


# Parts in metres, right-handed, -Z forward. Original CAD export includes
# coplanar interior faces and very dense compressor internals.


def partition(groups, cessna=False):
    """Split the continuous skin at load-bearing frames, preserving the exact
    position, material and normal on both sides of every shared edge."""
    cuts = json.loads(Path("src/172-cuts.json" if cessna else "src/cuts.json").read_text())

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
    if cessna:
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
    else:
        body, fin = split(body, 1, cuts["fin"])
    put("fin", fin)
    for i, z in enumerate(cuts["fuselage"][1:-1]):
        part, body = split(body, 2, z)
        put("hull" + str(i), part)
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


def cessna_parts():
    # Both meshes in the WIP use one material. Centre on the cabin with
    # the main axle slightly behind the CG. The propeller faces -Z.
    for i, mesh in enumerate(g["meshes"]):
        p = mesh["primitives"][0]
        pos = attr(p["attributes"]["POSITION"])[:, [0, 2, 1]] * [-1.14, 1.14, 1.14]
        pos[:, 2] += 0.30
        norm = attr(p["attributes"]["NORMAL"])[:, [0, 2, 1]] * [-1, 1, 1]
        yield i, pos, norm, attr(p["indices"]).reshape(-1, 3), 0


def cessna_surface(mesh, pts):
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


def cabin_glass(save):
    # The source has open window frames. Inset tinted glazing behind them
    # and cut it with the same fuselage stations as the surrounding skin.
    from scipy.spatial import ConvexHull

    points = np.array([
        (sign * width, y, z)
        for sign in (-1, 1)
        for z, y, width in [
            (-0.81, 0.08, 0.39), (-0.27, 0.53, 0.40), (0.62, 0.51, 0.40),
            (1.42, 0.22, 0.34), (1.25, 0.02, 0.42), (-0.48, 0.04, 0.47),
            (0.48, 0.04, 0.47),
        ]
    ])
    hull = ConvexHull(points)
    xyz = points[hull.simplices].reshape(-1, 3)
    normals = np.repeat(hull.equations[:, :3], 3, axis=0)
    save("body", np.c_[xyz, normals], np.arange(len(xyz)).reshape(-1, 3), 10)


def bake(cessna=False):
    load_model("cessna_172_wip.glb" if cessna else "boeing_707.glb")
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    groups = {}

    def save(name, vertices, faces, mat):
        if len(faces) == 0:
            return
        used, ind = np.unique(faces.ravel(), return_inverse=True)
        v, f = groups.setdefault(name, ([], []))
        f.append(ind + sum(map(len, v)))
        v.append(np.c_[vertices[used], np.full(len(used), mat)])

    def nose_bay(vertices, closed):
        # Surfaces 24 and 25 hinge independently about the sides of the bay.
        right = vertices[closed, 0].mean(1) > 0.00416
        save("body", vertices, closed[~right], 24)
        save("body", vertices, closed[right], 25)

        # Extrude only the perimeter up into the hull to line the wheel well.
        edges = np.stack((closed, np.roll(closed, 1, axis=1)), axis=2).reshape(-1, 2)
        edges, counts = np.unique(np.sort(edges), axis=0, return_counts=True)
        a, b = edges[counts == 1].T
        n = len(vertices)
        walls = np.column_stack((a, b, b + n, a, b + n, a + n)).reshape(-1, 3)
        roof = vertices.copy()
        roof[:, 1] = -0.9
        save("body", np.vstack((vertices, roof)), np.vstack((walls, closed + n)), 31)

    for i, pos, norm, idx, mat in (cessna_parts() if cessna else parts()):
        if not cessna and i in [0, *range(4, 13), 13]:
            continue
        x, y, z = pos.T
        bay = (abs(x) < 0.6) & (y > -2.9) & (y < -2.2) & (z > -16.7) & (z < -15)
        _, ids = np.unique(pos.round(3), return_inverse=True, axis=0)
        links = ids[idx]
        n = ids.max() + 1
        count, lab = connected_components(
            coo_matrix(
                (
                    np.ones(links.size),
                    (links.ravel(), np.roll(links, 1, axis=1).ravel()),
                ),
                shape=(n, n),
            ),
            directed=False,
        )
        labels = lab[links[:, 0]]
        vertices = np.c_[pos, norm]
        for j in range(count):
            faces = idx[labels == j]
            if cessna:
                if not len(faces):
                    continue
                name, surface = cessna_surface(i, pos[faces].reshape(-1, 3))
                save(name, vertices, faces, surface)
                continue
            if i == 21:
                # The open doors' outer faces are welded to the belly.
                door = bay & (abs(norm[:, 0]) > 0.9)
                faces = faces[~door[faces].all(1)]
            elif bay[faces].all():
                # Drop the separate open-door layers. Mesh 17 also contains
                # the matching closed skin, including the belly curvature.
                closed = faces[(norm[faces, 1] < -0.9).all(1)]
                if i == 17 and len(closed):
                    nose_bay(vertices, closed)
                continue
            pts = pos[faces].reshape(-1, 3)
            lo, hi = pts.min(0), pts.max(0)
            x, y, z = (hi + lo) / 2
            side = "R" if x > 0 else "L"
            name = "body"
            if abs(x) > 6 and i in (2, 15, 16, 17, 24, 30, 31):
                name = "engine" + side + ("2" if abs(x) > 11 else "1")
            elif (
                i == 14
                or (i == 15 and abs(x) < 5)
                or i in (27, 29)
                or (y < -1.25 and hi[2] < -14 and lo[2] > -17 and abs(x) < 0.68)
                or (1.8 < abs(x) < 4.2 and lo[2] > 0.1 and hi[2] < 3 and y < -1.1)
            ):
                name = "gear" + ("N" if z < -10 else side)
                if i == 14 or (i == 15 and y < -2.96 and hi[2] - lo[2] < 0.85):
                    name += "tyre" + ("A" if z < 1.6 else "B")
            elif i in (1, 28, 3) and max(abs(lo[0]), hi[0]) > 8:
                name = "wing"
            save(name, vertices, faces, mat)
    if cessna:
        cabin_glass(save)
    groups = partition(groups, cessna)
    data = bytearray()
    meta = {}
    for name, (v, f) in groups.items():
        arr = np.vstack(v).astype("<f4")
        indices = np.concatenate(f).astype("<u4")
        print(name, len(arr), arr[:, :3].min(0), arr[:, :3].max(0))
        meta[name] = [len(data), len(arr), len(indices)]
        data += arr.tobytes() + indices.tobytes()
    model = "172" if cessna else "707"
    Path(f"public/{model}.bin").write_bytes(data)
    Path(f"public/{model}.json").write_text(json.dumps(meta))


if __name__ == "__main__":
    bake()
    bake(cessna=True)

import json, struct, numpy as np
from pathlib import Path

b = Path("boeing_707.glb").read_bytes()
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


def partition(groups):
    """Split the continuous skin at load-bearing frames, preserving the exact
    position, material and normal on both sides of every shared edge."""
    cuts = json.loads(Path("src/cuts.json").read_text())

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
        groups[name] = [v], [f.ravel()]

    body, fin = split(take("body"), 1, cuts["fin"])
    put("fin", fin)
    for i, z in enumerate(cuts["fuselage"][1:-1]):
        part, body = split(body, 2, z)
        put("hull" + str(i), part)
    tailL, body = split(body, 0, -cuts["stabilizer"])
    body, tailR = split(body, 0, cuts["stabilizer"])
    put("stabL", tailL)
    put("stabR", tailR)
    put("hull8", body)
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


def bake():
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

    for i, pos, norm, idx, mat in parts():
        if i in [0, *range(4, 13), 13]:
            continue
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
    groups = partition(groups)
    data = bytearray()
    meta = {}
    for name, (v, f) in groups.items():
        arr = np.vstack(v).astype("<f4")
        indices = np.concatenate(f).astype("<u4")
        print(name, len(arr), arr[:, :3].min(0), arr[:, :3].max(0))
        meta[name] = [len(data), len(arr), len(indices)]
        data += arr.tobytes() + indices.tobytes()
    Path("public/707.bin").write_bytes(data)
    Path("public/707.json").write_text(json.dumps(meta))


if __name__ == "__main__":
    bake()

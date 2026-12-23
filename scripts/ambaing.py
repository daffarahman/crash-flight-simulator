"""Bake the supplied 747 into the same rest frame as the other aircraft."""

import numpy as np
from scipy.spatial.transform import Rotation

import plane


def meshes(index, parent):
    node = plane.g["nodes"][index]
    transform = np.eye(4)
    transform[:3, 3] = node.get("translation", [0, 0, 0])
    transform[:3, :3] = Rotation.from_quat(
        node.get("rotation", [0, 0, 0, 1])
    ).as_matrix() @ np.diag(node.get("scale", [1, 1, 1]))
    if "matrix" in node:
        transform = np.array(node["matrix"]).reshape(4, 4).T
    world = parent @ transform
    if "mesh" in node:
        mesh = node["mesh"]
        (prim,) = plane.g["meshes"][mesh]["primitives"]
        matrix = world[:3, :3]
        pos = plane.attr(prim["attributes"]["POSITION"]) @ matrix.T + world[:3, 3]
        norm = plane.attr(prim["attributes"]["NORMAL"]) @ np.linalg.inv(matrix)
        norm /= np.maximum(1e-9, np.linalg.norm(norm, axis=1, keepdims=True))
        indices = plane.attr(prim["indices"]).reshape(-1, 3)
        if np.linalg.det(matrix) < 0:
            indices = indices[:, ::-1]
        yield mesh, pos, norm, indices
    for child in node.get("children", []):
        yield from meshes(child, world)


def bake_747():
    plane.load_model("models/pan_am_747-100_n657pa__texturing_fixed.glb")
    # The source points along +Z and has a small heading offset. The wing
    # trucks sit ahead of the body trucks. Use their midpoint for alignment.
    frame = np.eye(4)
    frame[:3, :3] = Rotation.from_euler("y", np.pi + 0.00108).as_matrix()
    frame[:3, 3] = [-0.016, -5.7, 4.7]
    groups = {}
    for i, pos, norm, faces in meshes(0, frame):
        side = "L" if pos[:, 0].mean() < 0 else "R"
        if i < 18:
            centre = (pos.min(0) + pos.max(0)) / 2
            truck = "N" if i < 2 else side if abs(centre[0]) > 3 else "B" + side
            axle = "A" if centre[2] < (1.42 if len(truck) == 1 else 4.53) else "B"
            # Match the ground plane of the four main trucks.
            if truck == "N":
                pos[:, 1] += 0.103
            name, mat = "gear" + truck + "tyre" + axle, 7 if i % 2 else 6
        elif i in (38, 39, 46, 53, 54):
            pos[:, 1] += 0.103
            name, mat = "gearN", 8 if i in (38, 39) else 9
        elif i in (40, 44, 47, 50):
            name, mat = "gear" + side, 8 if i in (40, 44) else 9
        elif i in (48, 49, 51, 52):
            name, mat = "gearB" + side, 8 if i in (48, 52) else 9
        elif i in (59, 60, 61):
            name, mat = "fin", 1 if i == 60 else 13
        elif i == 23:
            # These are separate tailplanes. Keep the tail cone intact
            # when one of them detaches from the rear fuselage.
            for chunk in plane.components(pos, faces):
                side = "L" if pos[chunk, 0].mean() < 0 else "R"
                plane.save(groups, "stab" + side, np.c_[pos, norm], chunk, 8)
            continue
        elif i in (32, 33):
            name, mat = "stab" + side, 14
        elif i in (62, 63, 64):
            name, mat = "body", 2
        elif i == 27:
            # The freight door has coincident inner and outer faces.
            faces = faces[norm[faces, 0].mean(1) > 0]
            name, mat = "body", 1
        elif 22 <= i <= 29:
            name, mat = "body", 1
        elif i in (55, 56, 57, 58):
            name, mat = "engine" + side + ("Out" if i >= 57 else ""), 16
        elif i in (65, 71):
            # Nacelles, pylons and exhausts are welded into the wing export.
            # The fan discs above share each nacelle's damage transform.
            for chunk in plane.components(pos, faces):
                pts = pos[chunk].reshape(-1, 3)
                x = abs(pts[:, 0].mean())
                engine = (10.25 < x < 13.5 or 19.5 < x < 22.6) and np.ptp(pts[:, 0]) < 3.2
                name = "engine" + side + ("Out" if x > 16 else "") if engine else "wing"
                plane.save(groups, name, np.c_[pos, norm], chunk, 3 if engine else 8)
            continue
        elif i in (41, 42, 43, 45):
            # The source has extended flaps and fairings. Undo that deflection
            # before clipping the mesh so adjacent sections share a hinge.
            inner = i in (42, 43)
            x = abs(pos[:, 0])
            hinge = 1.82 + 0.26 * x if inner else -2.46 + 0.62 * x
            height = -2.85 + 0.14 * x
            a = 0.46 if inner else 0.38
            c, s = np.cos(a), np.sin(a)
            pivot = np.c_[height, hinge]
            rotation = np.array([[c, -s], [s, c]])
            pos[:, 1:] = (pos[:, 1:] - pivot) @ rotation + pivot
            norm[:, 1:] = norm[:, 1:] @ rotation
            name, mat = "wing", 10 if inner else 11
        elif i in (18, 19):
            name, mat = "wing", 12
        elif i in (20, 21, 30, 31):
            name, mat = "wing", 15
        else:
            assert i in (34, 35, 36, 37, 66, 67, 68, 69, 70, 72)
            name, mat = "wing", 8
        plane.save(groups, name, np.c_[pos, norm], faces, mat)
    # Close the three pairs of open wheel wells when the gear is stowed.
    # Hinge at the sides, clear of the retraction paths of the axles.
    for sign in (-1, 1):
        for mat, group, start, end, edges in [
            (24, "body", -24.1, -22.49, [(0.001, -2.87), (0.69, -2.78)]),
            (25, "body", 2.76, 4.97, [(0.34, -3.38), (1.91, -3.38), (2.72, -3.20)]),
            (26, "wing", 0.13, 1.63, [(3.43, -2.56), (5.93, -2.19)]),
        ]:
            verts = []
            for x, y in edges:
                for z in (start, end):
                    slope = 0.14 * (z - start) if mat == 24 else 0
                    verts.append([sign * x, y - slope, z, 0, -1, 0])
            tri = [[0, 1, 2], [1, 3, 2]]
            if len(edges) == 3:
                tri.extend([[2, 3, 4], [3, 5, 4]])
            plane.save(groups, group, np.array(verts), np.array(tri), mat)
    plane.write_model(groups, "747")


if __name__ == "__main__":
    bake_747()

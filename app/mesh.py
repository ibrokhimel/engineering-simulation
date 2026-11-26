"""Structured hexahedral mesh of a rectangular beam with 20-node quadratic bricks (C3D20R).

Beam occupies x in [0, L], y in [-h/2, h/2], z in [-b/2, b/2]. The clamped end is x = 0.

Node ordering follows the CalculiX/Abaqus C3D20 convention:
  1-4   corners of face zeta=-1, 5-8 corners of face zeta=+1
  9-12  mid-edge nodes of face zeta=-1, 13-16 mid-edge nodes of face zeta=+1
  17-20 mid-edge nodes of the edges joining the two faces
with the local axes (xi, eta, zeta) mapped to the global (x, y, z) axes.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

# Local corner signs for nodes 1..8.
_CORNERS = [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1),
            (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]
# Mid-edge nodes 9..20 as pairs of corner indices (0-based).
_EDGES = [(0, 1), (1, 2), (2, 3), (3, 0),
          (4, 5), (5, 6), (6, 7), (7, 4),
          (0, 4), (1, 5), (2, 6), (3, 7)]

# CalculiX face numbering for C3D20 (corner nodes, 1-based local), used for *DLOAD Pn.
FACE_TOP_Y = 5  # face 3-7-8-4 -> eta = +1 -> y = +h/2


@dataclass
class Mesh:
    nodes: dict[int, tuple[float, float, float]]
    elements: dict[int, list[int]]            # element id -> 20 node ids
    grid_index: dict[tuple[int, int, int], int]
    nx: int
    ny: int
    nz: int
    L: float
    h: float
    b: float
    sets: dict[str, list[int]] = field(default_factory=dict)


def build_mesh(L: float, h: float, b: float, nx: int, ny: int, nz: int) -> Mesh:
    # Nodes live on a "half-step" grid (2n+1 points per direction). A grid point is a node
    # of the quadratic mesh unless two or more of its indices are odd (face/body centres).
    gx, gy, gz = 2 * nx + 1, 2 * ny + 1, 2 * nz + 1
    xs = np.linspace(0.0, L, gx)
    ys = np.linspace(-h / 2, h / 2, gy)
    zs = np.linspace(-b / 2, b / 2, gz)

    nodes: dict[int, tuple[float, float, float]] = {}
    grid: dict[tuple[int, int, int], int] = {}
    nid = 0
    for i in range(gx):
        for j in range(gy):
            for k in range(gz):
                if (i % 2) + (j % 2) + (k % 2) >= 2:
                    continue
                nid += 1
                nodes[nid] = (float(xs[i]), float(ys[j]), float(zs[k]))
                grid[(i, j, k)] = nid

    elements: dict[int, list[int]] = {}
    eid = 0
    for ex in range(nx):
        for ey in range(ny):
            for ez in range(nz):
                eid += 1
                ci = 2 * ex + 1, 2 * ey + 1, 2 * ez + 1  # element centre on the half grid

                def at(sx, sy, sz):
                    return grid[(ci[0] + sx, ci[1] + sy, ci[2] + sz)]

                conn = [at(*c) for c in _CORNERS]
                for a, c in _EDGES:
                    ca, cb = _CORNERS[a], _CORNERS[c]
                    conn.append(at((ca[0] + cb[0]) // 2, (ca[1] + cb[1]) // 2, (ca[2] + cb[2]) // 2))
                elements[eid] = conn

    mesh = Mesh(nodes, elements, grid, nx, ny, nz, L, h, b)
    mesh.sets["FIXED"] = [n for (i, _, _), n in grid.items() if i == 0]
    mesh.sets["TIP"] = [n for (i, _, _), n in grid.items() if i == gx - 1]
    mesh.sets["TOP_ELEMS"] = [
        e for e in range(1, eid + 1) if ((e - 1) // nz) % ny == ny - 1
    ]
    return mesh


def tip_face_consistent_loads(mesh: Mesh, total_force: float) -> dict[int, float]:
    """Consistent nodal forces for a uniform traction on the free-end face (x = L).

    For an 8-node serendipity face under uniform traction the consistent split is
    -1/12 of the face resultant at each corner and +1/3 at each mid-side node.
    """
    gx = 2 * mesh.nx
    n_faces = mesh.ny * mesh.nz
    f_face = total_force / n_faces
    loads: dict[int, float] = {}
    for ey in range(mesh.ny):
        for ez in range(mesh.nz):
            cj, ck = 2 * ey + 1, 2 * ez + 1
            for sj, sk, w in [(-1, -1, -1 / 12), (1, -1, -1 / 12), (1, 1, -1 / 12), (-1, 1, -1 / 12),
                              (0, -1, 1 / 3), (1, 0, 1 / 3), (0, 1, 1 / 3), (-1, 0, 1 / 3)]:
                n = mesh.grid_index[(gx, cj + sj, ck + sk)]
                loads[n] = loads.get(n, 0.0) + w * f_face
    return loads


def surface_triangles(mesh: Mesh) -> tuple[list[int], list[tuple[int, int, int]]]:
    """Outer surface of the box as triangles over the mesh nodes (for 3D plotting).

    Uses every node on the six bounding faces of the half-step grid, so mid-side nodes
    give the plot the same resolution as the quadratic field.
    """
    n_el = (mesh.nx, mesh.ny, mesh.nz)
    g = mesh.grid_index
    tris: list[tuple[int, int, int]] = []

    def face(axis: int, val: int):
        a1, a2 = [ax for ax in range(3) if ax != axis]
        for e1 in range(n_el[a1]):
            for e2 in range(n_el[a2]):
                c1, c2 = 2 * e1 + 1, 2 * e2 + 1

                def node(s1, s2):
                    idx = [0, 0, 0]
                    idx[axis], idx[a1], idx[a2] = val, c1 + s1, c2 + s2
                    return g[tuple(idx)]

                # 8-node element face: corners k*, mid-sides m*, counter-clockwise.
                k1, k2, k3, k4 = node(-1, -1), node(1, -1), node(1, 1), node(-1, 1)
                m1, m2, m3, m4 = node(0, -1), node(1, 0), node(0, 1), node(-1, 0)
                tris.extend([(k1, m1, m4), (m1, k2, m2), (m2, k3, m3), (m3, k4, m4),
                             (m1, m2, m3), (m1, m3, m4)])

    for axis in range(3):
        face(axis, 0)
        face(axis, 2 * n_el[axis])
    used = sorted({n for t in tris for n in t})
    return used, tris

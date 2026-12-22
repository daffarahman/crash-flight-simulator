import * as T from 'three'

export const cessnaEye = new T.Vector3(-0.22, 0.528, -0.048)

// Cut a filled section through the 707 nose, either across it (panel or
// bulkhead) or along it (floor or glare shield). Keep the actual skin
// intersections on both sides, including the off-centre windshield ridge.
function section(hull: T.BufferGeometry, axis: 'y' | 'z', at: number, lo: number, hi: number) {
  const along = axis === 'y' ? 'z' : 'y'
  const pos = hull.attributes.position,
    index = hull.index!
  const points: T.Vector3[] = []
  const a = new T.Vector3(),
    b = new T.Vector3()
  for (let i = 0; i < index.count; i += 3) {
    const hits: T.Vector3[] = []
    for (let j = 0; j < 3; j++) {
      a.fromBufferAttribute(pos, index.getX(i + j))
      b.fromBufferAttribute(pos, index.getX(i + ((j + 1) % 3)))
      const belowA = a[axis] < at,
        belowB = b[axis] < at
      if (belowA === belowB) continue
      hits.push(a.clone().lerp(b, (at - a[axis]) / (b[axis] - a[axis])))
    }
    if (!hits.length) continue
    const [u, v] = hits
    for (const p of hits) if (p[along] >= lo && p[along] <= hi) points.push(p)
    for (const bound of [lo, hi]) {
      if ((u[along] - bound) * (v[along] - bound) < 0)
        points.push(u.clone().lerp(v, (bound - u[along]) / (v[along] - u[along])))
    }
  }
  // Each slice is convex about its centre. Sorting the perimeter also
  // joins the open ends left by the two clipping planes.
  const centre = new T.Box3().setFromPoints(points).getCenter(new T.Vector3())
  const angle = (v: T.Vector3) => Math.atan2(v[along] - centre[along], v.x - centre.x)
  points.sort((a, b) => angle(a) - angle(b))
  const rim = points.filter((v, i) => v.distanceTo(points[(i + 1) % points.length]) > 1e-5)
  const geometry = new T.BufferGeometry().setFromPoints([centre, ...rim])
  geometry.setIndex(rim.flatMap((_, i) => [0, i + 1, ((i + 1) % rim.length) + 1]))
  geometry.computeVertexNormals()
  return geometry
}

export const captainEye = new T.Vector3(-0.5, 0.759, -18.39)

export function flightDeck(hull: T.BufferGeometry) {
  const top = 0.515,
    front = -19.12,
    aft = -17.56,
    floor = -0.55
  return {
    top,
    front,
    floor,
    face: section(hull, 'z', front, floor, top),
    shield: section(hull, 'y', top, -21, front),
    deck: section(hull, 'y', floor, front, aft),
    bulkhead: section(hull, 'z', aft, floor, 2),
  }
}

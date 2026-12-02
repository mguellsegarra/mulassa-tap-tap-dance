// Lane's voxel figures as one mesh with no flicker. Two boxes of different colours whose faces lie on one plane, face the same
// way and overlap flicker as the figure turns or the camera comes near (z-fighting: the Gegants' faces on the end sheet, the
// Nans, the campanar's top; owner, 1 Dec 2026). Before merging, the later box of each such pair (the detail drawn on the
// other) steps `push` out of that plane, too little to see (more far off: the depth buffer's step grows with the distance).

const E = 1e-6;

// the box geometries' bounds and colours, in the order they were drawn
function boxes(v) {
  return v.g.filter(g => g.type === 'BoxGeometry').map(g => {
    g.computeBoundingBox();
    const { min, max } = g.boundingBox, c = g.attributes.color.array;
    return { g, lo: [min.x, min.y, min.z], hi: [max.x, max.y, max.z], color: `${c[0].toFixed(3)},${c[1].toFixed(3)},${c[2].toFixed(3)}` };
  });
}
const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > E;

// → the pairs that fight: [earlier, later, axis, side ('lo' or 'hi')]
export function fights(v) {
  const list = boxes(v), out = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.color === b.color) continue;
    for (let ax = 0; ax < 3; ax++) for (const side of ['lo', 'hi']) {
      if (ax === 1 && side === 'lo') continue; // bottoms stand on something or under the ground: never seen, and moving them moved whole walls
      if (Math.abs(a[side][ax] - b[side][ax]) > E) continue;
      if ([0, 1, 2].filter(k => k !== ax).every(k => overlap(a.lo[k], a.hi[k], b.lo[k], b.hi[k]))) out.push([a, b, ax, side]);
    }
  }
  return out;
}

// the mesh, after moving each fighting detail out of its plane (a few passes: a step can meet another box's face)
export function solid(v, push = .01) {
  for (let pass = 0; pass < 4; pass++) {
    const found = fights(v);
    if (!found.length) break;
    const moved = new Set();
    for (const [, b, ax, side] of found) {
      if (moved.has(b.g)) continue;
      moved.add(b.g);
      const d = [0, 0, 0];
      d[ax] = side === 'hi' ? push : -push;
      b.g.translate(...d);
    }
  }
  return v.mesh();
}

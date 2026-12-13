// A* on the town grid for walking NPCs. A step is allowed between free cells whose ground levels
// differ by at most one (stairs), with 8-way moves that don't cut corners. Returns world-space
// waypoints (cell centres, simplified to the turns) or null.
import * as THREE from 'three';
import { GW, GD, S, gidx, cellX, cellZ, toX, toZ, T_WATER } from './voxels.js';

const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

// Binary heap of [f, id].
class Heap {
  constructor() { this.a = []; }
  push(f, id) {
    const a = this.a; a.push([f, id]);
    let n = a.length - 1;
    while (n > 0) { const p = (n - 1) >> 1; if (a[p][0] <= a[n][0]) break; [a[p], a[n]] = [a[n], a[p]]; n = p; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      let n = 0;
      for (;;) {
        const l = 2 * n + 1, r = l + 1;
        let m = n;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === n) break;
        [a[m], a[n]] = [a[n], a[m]]; n = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

export function createPathfinder(grid) {
  const N = GW * GD;
  const g = new Float32Array(N);
  const came = new Int32Array(N);
  const stamp = new Uint32Array(N); // visit generation, so arrays never need clearing
  let gen = 0;
  const ok = (id) => !grid.blocked[id] && grid.type[id] !== T_WATER;

  // Nearest walkable cell to (i, j) within r.
  function snap(i, j, r = 4) {
    for (let d = 0; d <= r; d++)
      for (let dj = -d; dj <= d; dj++)
        for (let di = -d; di <= d; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== d) continue;
          const a = i + di, b = j + dj;
          if (a >= 0 && b >= 0 && a < GW && b < GD && ok(gidx(a, b))) return gidx(a, b);
        }
    return -1;
  }

  function find(from, to, maxNodes = 40000) {
    const s = snap(cellX(from.x), cellZ(from.z)), t = snap(cellX(to.x), cellZ(to.z));
    if (s < 0 || t < 0) return null;
    gen++;
    const ti = t % GW, tj = (t / GW) | 0;
    const hfn = (id) => { const dx = Math.abs((id % GW) - ti), dz = Math.abs(((id / GW) | 0) - tj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const open = new Heap();
    g[s] = 0; stamp[s] = gen; came[s] = -1;
    open.push(hfn(s), s);
    let n = 0, found = false;
    while (open.size && n++ < maxNodes) {
      const [, id] = open.pop();
      if (id === t) { found = true; break; }
      const i = id % GW, j = (id / GW) | 0, h = grid.h[id];
      for (const [di, dj, c] of DIRS) {
        const a = i + di, b = j + dj;
        if (a < 1 || b < 1 || a >= GW - 1 || b >= GD - 1) continue;
        const m = gidx(a, b);
        if (!ok(m) || Math.abs(grid.h[m] - h) > 1) continue;
        if (di && dj && (!ok(gidx(i + di, j)) || !ok(gidx(i, j + dj)))) continue; // no corner cutting
        const ng = g[id] + c + Math.abs(grid.h[m] - h) * 0.3;
        if (stamp[m] === gen && ng >= g[m]) continue;
        stamp[m] = gen; g[m] = ng; came[m] = id;
        open.push(ng + hfn(m), m);
      }
    }
    if (!found) return null;
    const cells = [];
    for (let id = t; id !== -1; id = came[id]) cells.push(id);
    cells.reverse();
    // keep only turning points
    const pts = [];
    for (let k = 0; k < cells.length; k++) {
      const id = cells[k];
      if (k > 0 && k < cells.length - 1) {
        const p = cells[k - 1], q = cells[k + 1];
        if (id - p === q - id && grid.h[id] === grid.h[p]) continue;
      }
      pts.push(new THREE.Vector3(toX((id % GW) + 0.5), grid.h[id] * S, toZ(((id / GW) | 0) + 0.5)));
    }
    pts[pts.length - 1].set(to.x, pts[pts.length - 1].y, to.z);
    return pts;
  }
  return { find, walkable: (x, z) => { const i = cellX(x), j = cellZ(z); return i >= 0 && j >= 0 && i < GW && j < GD && ok(gidx(i, j)); } };
}

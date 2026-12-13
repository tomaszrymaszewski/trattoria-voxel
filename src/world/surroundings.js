// Terrain, cobblestone patch, paths and rule-placed props around the trattoria.
import * as THREE from 'three';
import {
  GW, GD, BW, BD, BX0, BZ0, gidx, inGrid, shade,
  T_GRASS, T_COBBLE, T_PATH, T_BUILDING,
} from './voxels.js';
import { makeNoise2D, fbm, smoothstep } from './noise.js';

export const EDGE = 9; // walkable area margin (cells) from the grid edge

// Decide ground types + heights. Must run after the building marked its footprint.
export function layoutGround(grid, rng) {
  const noise = makeNoise2D(rng.int(1, 2 ** 30));
  const door = BX0 + BW / 2;
  const frontJ = BZ0 + BD;

  // building distance (Chebyshev, cells)
  const bdist = (i, j) => {
    const dx = Math.max(BX0 - (i + 0.5), i + 0.5 - (BX0 + BW), 0);
    const dz = Math.max(BZ0 - (j + 0.5), j + 0.5 - (BZ0 + BD), 0);
    return Math.max(dx, dz);
  };

  // cobblestone patch with a noisy edge (bigger in front of the door: a little piazza)
  for (let j = 0; j < GD; j++)
    for (let i = 0; i < GW; i++) {
      const id = gidx(i, j);
      if (grid.type[id] === T_BUILDING) continue;
      const front = j >= frontJ ? smoothstep(0, 8, j - frontJ) * 2.5 * (1 - smoothstep(6, 12, Math.abs(i + 0.5 - door))) : 0;
      if (bdist(i, j) <= 2.6 + noise(i * 0.23, j * 0.23) * 2.2 + front) grid.type[id] = T_COBBLE;
    }

  // main path: from the door to the south edge, winding
  const pathOffset = rng.range(-1, 1);
  for (let j = frontJ; j < GD; j++) {
    const t = smoothstep(frontJ + 4, frontJ + 16, j);
    const c = door + ((noise(j * 0.05, 7.3) - 0.5) * 18 + pathOffset * 4) * t;
    for (let i = 0; i < GW; i++)
      if (Math.abs(i + 0.5 - c) <= 1.6 && grid.type[gidx(i, j)] === T_GRASS) grid.type[gidx(i, j)] = T_PATH;
  }
  // optional side path (seeded): east, west or none
  const side = rng.pick([-1, 1, 0, 1, -1]);
  if (side) {
    const jb = BZ0 + rng.int(4, BD - 3);
    const i0 = side > 0 ? BX0 + BW : BX0 - 1;
    for (let i = i0; i >= 0 && i < GW; i += side) {
      const t = smoothstep(3, 12, Math.abs(i - i0));
      const c = jb + (noise(i * 0.06, 3.1) - 0.5) * 14 * t;
      for (let j = 0; j < GD; j++)
        if (Math.abs(j + 0.5 - c) <= 1.3 && grid.type[gidx(i, j)] === T_GRASS) grid.type[gidx(i, j)] = T_PATH;
    }
  }

  // distance to non-grass (multi-source BFS, 8-neighbour)
  const dist = grid.flatDist;
  dist.fill(255);
  const q = [];
  for (let id = 0; id < GW * GD; id++) if (grid.type[id] !== T_GRASS) { dist[id] = 0; q.push(id); }
  for (let h = 0; h < q.length; h++) {
    const id = q[h], i = id % GW, j = (id / GW) | 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const ni = i + di, nj = j + dj;
        if (!inGrid(ni, nj)) continue;
        const nid = gidx(ni, nj);
        if (dist[nid] > dist[id] + 1) { dist[nid] = dist[id] + 1; q.push(nid); }
      }
  }

  // gentle stepped hills away from the trattoria and paths
  for (let j = 0; j < GD; j++)
    for (let i = 0; i < GW; i++) {
      const id = gidx(i, j);
      if (grid.type[id] !== T_GRASS) { grid.h[id] = 0; continue; }
      const f = smoothstep(1.5, 10, dist[id]) * (0.55 + 0.45 * smoothstep(6, 16, bdist(i, j)));
      const n = fbm(noise, i * 0.045, j * 0.045, 4);
      grid.h[id] = Math.max(0, Math.min(6, Math.round(f * (n * 9 - 2.6))));
    }
  return { noise };
}

export function buildGround(grid, rng, set, noise) {
  const grass = ['#86a94e', '#5f8c3e', '#a6a85a'];
  for (let j = 0; j < GD; j++)
    for (let i = 0; i < GW; i++) {
      const id = gidx(i, j);
      const type = grid.type[id];
      if (type === T_BUILDING) continue;
      const h = grid.h[id];
      let minN = h;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di, nj = j + dj;
        minN = Math.min(minN, inGrid(ni, nj) ? grid.h[gidx(ni, nj)] : 0);
      }
      // dirt columns where the side is exposed
      for (let k = Math.min(minN, h - 1); k < h - 1; k++)
        set.vox(i, k, j, shade(k % 2 ? '#7d5a3a' : '#71513a', rng, 0.06));

      if (type === T_COBBLE) {
        set.box(i, h - 1, j, 1, 0.9, 1, shade('#5d554c', rng, 0.04)); // mortar bed
        if (rng.chance(0.22)) {
          set.box(i + 0.04, h - 0.12, j + 0.04, 0.92, 0.16 + rng.next() * 0.04, 0.92, cobble(rng));
        } else {
          for (let a = 0; a < 2; a++)
            for (let b = 0; b < 2; b++)
              set.box(i + 0.035 + a * 0.5, h - 0.12, j + 0.035 + b * 0.5, 0.43, 0.15 + rng.next() * 0.05, 0.43, cobble(rng));
        }
      } else if (type === T_PATH) {
        set.vox(i, h - 1, j, shade(rng.chance(0.5) ? '#b89566' : '#a9865a', rng, 0.06, 0.04));
        if (rng.chance(0.12))
          set.box(i + rng.range(0.1, 0.6), h, j + rng.range(0.1, 0.6), 0.3, 0.08, 0.25, shade('#9c968c', rng, 0.08));
      } else {
        const t = noise(i * 0.09 + 40, j * 0.09 - 12);
        const base = new THREE.Color(grass[0]).lerp(new THREE.Color(grass[1]), smoothstep(0.3, 0.75, t));
        if (noise(i * 0.2 - 7, j * 0.2 + 3) > 0.78) base.lerp(new THREE.Color(grass[2]), 0.6);
        set.vox(i, h - 1, j, shade(base, rng, 0.05, 0.04, 0.02));
        if (rng.chance(0.07)) {
          const tuft = base.clone().multiplyScalar(0.85);
          set.box(i + rng.range(0.15, 0.6), h, j + rng.range(0.15, 0.6), 0.22, rng.range(0.2, 0.4), 0.22, shade(tuft, rng, 0.05));
        }
      }
    }
}

export function cobble(rng) {
  return shade(rng.pick(['#8f8a82', '#a39d92', '#8a7866', '#9a9387', '#76716a', '#a8957c']), rng, 0.07, 0.03);
}

// ---------------------------------------------------------------------------------------
export function placeProps(grid, rng, set, info) {
  const door = info.doorI;
  const frontJ = BZ0 + BD;
  const walkable = (i, j) => i >= EDGE && j >= EDGE && i < GW - EDGE && j < GD - EDGE;
  const inClearing = (i, j, w = 12, d = 11) => j >= frontJ - 1 && j <= frontJ + d && Math.abs(i + 0.5 - door) < w;
  const free = (i, j) => inGrid(i, j) && !grid.blocked[gidx(i, j)];
  const H = (i, j) => grid.h[gidx(i, j)];
  const trees = [], bushes = [], barrels = [], crates = [];
  const far = (list, i, j, d) => list.every(([a, b]) => (a - i) ** 2 + (b - j) ** 2 >= d * d);

  // ---- trees ----
  const nTrees = rng.int(20, 32);
  for (let t = 0; t < 900 && trees.length < nTrees; t++) {
    const i = rng.int(3, GW - 4), j = rng.int(3, GD - 4);
    const id = gidx(i, j);
    if (grid.type[id] !== T_GRASS || grid.flatDist[id] < 2 || inClearing(i, j, 14, 13)) continue;
    const kind = rng.next();
    const type = kind < 0.4 ? 'cypress' : kind < 0.75 ? 'oak' : 'olive';
    if (!far(trees, i, j, type === 'cypress' ? 4 : 6.5)) continue;
    trees.push([i, j]);
    if (type === 'cypress') cypress(set, rng, i, j, H(i, j));
    else if (type === 'oak') oak(set, rng, i, j, H(i, j));
    else olive(set, rng, i, j, H(i, j));
    grid.blocked[id] = 1;
  }

  // ---- bushes ----
  const nBush = rng.int(18, 32);
  for (let t = 0; t < 900 && bushes.length < nBush; t++) {
    const i = rng.int(EDGE - 2, GW - EDGE + 1), j = rng.int(EDGE - 2, GD - EDGE + 1);
    const id = gidx(i, j);
    if (grid.type[id] !== T_GRASS || grid.flatDist[id] < 1 || grid.blocked[id] || inClearing(i, j, 7, 6)) continue;
    if (!far(bushes, i, j, 3) || !far(trees, i, j, 2)) continue;
    bushes.push([i, j]);
    bush(set, rng, i, j, H(i, j));
    grid.blocked[id] = 1;
  }

  // ---- flowers (non-blocking patches) ----
  const nPatch = rng.int(14, 26);
  const FLOWERS = ['#d8342b', '#f2c230', '#f4f1e8', '#9a7bd0', '#ef8a2e', '#e8508a'];
  for (let p = 0, tries = 0; p < nPatch && tries < 400; tries++) {
    const ci = rng.int(EDGE - 3, GW - EDGE + 2), cj = rng.int(EDGE - 3, GD - EDGE + 2);
    if (grid.type[gidx(ci, cj)] !== T_GRASS || inClearing(ci, cj, 5, 4)) continue;
    p++;
    const col = rng.pick(FLOWERS);
    const lavender = col === '#9a7bd0';
    const n = rng.int(5, 12);
    for (let f = 0; f < n; f++) {
      const i = ci + rng.int(-2, 2), j = cj + rng.int(-2, 2);
      if (!inGrid(i, j) || grid.type[gidx(i, j)] !== T_GRASS || grid.blocked[gidx(i, j)]) continue;
      const fx = i + rng.range(0.15, 0.7), fz = j + rng.range(0.15, 0.7), h = H(i, j);
      const stem = lavender ? rng.range(0.45, 0.7) : rng.range(0.25, 0.5);
      set.box(fx + 0.06, h, fz + 0.06, 0.07, stem, 0.07, shade('#4d7d34', rng, 0.06));
      set.box(fx, h + stem, fz, 0.2, lavender ? 0.32 : 0.16, 0.2, shade(col, rng, 0.06, 0.05));
    }
  }

  // ---- barrels & crates near the walls ----
  const wallCells = [];
  for (let lz = 0; lz < BD; lz++) {
    wallCells.push([BX0 - 1, BZ0 + lz], [BX0 + BW, BZ0 + lz]);
  }
  for (let lx = 0; lx < BW; lx++) wallCells.push([BX0 + lx, BZ0 - 1]);
  for (const lx of [0, 1, BW - 2, BW - 1]) wallCells.push([BX0 + lx, BZ0 + BD]);
  const okSpot = (i, j) => free(i, j) && walkable(i, j) && H(i, j) === 0 && grid.type[gidx(i, j)] !== T_BUILDING;

  const nBarrels = rng.int(3, 6);
  for (let t = 0; t < 200 && barrels.length < nBarrels; t++) {
    const [i, j] = rng.pick(wallCells);
    if (!okSpot(i, j) || !far(barrels, i, j, 2)) continue;
    // avoid the side doors-to-nowhere: keep side-window cells and path entries clear
    if (grid.type[gidx(i, j)] === T_PATH) continue;
    barrels.push([i, j]);
    barrel(set, rng, i, j, info.wood);
    grid.blocked[gidx(i, j)] = 1;
  }
  const nCrates = rng.int(2, 6);
  for (let t = 0; t < 300 && crates.length < nCrates; t++) {
    let i, j;
    if (barrels.length && rng.chance(0.5)) {
      const [bi, bj] = rng.pick(barrels);
      i = bi + rng.int(-1, 1); j = bj + rng.int(-1, 1);
    } else {
      [i, j] = rng.pick(wallCells);
    }
    if (!okSpot(i, j) || grid.type[gidx(i, j)] === T_PATH || !far(crates, i, j, 1.5)) continue;
    crates.push([i, j]);
    crate(set, rng, i, j, rng.chance(0.3));
    grid.blocked[gidx(i, j)] = 1;
  }
}

// ---- prop builders (voxel units) -----------------------------------------------------
export function oak(set, rng, i, j, h) {
  const trunkH = rng.int(3, 5);
  for (let k = 0; k < trunkH + 1; k++) set.vox(i, h + k, j, shade('#6b4a30', rng, 0.06));
  const rx = rng.range(2.2, 3.1), ry = rx * rng.range(0.7, 0.9);
  const cy = h + trunkH + ry * 0.8;
  const leaf = rng.pick(['#4f8a35', '#5c9a3a', '#477f33']);
  const R = Math.ceil(rx);
  for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++)
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const d = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) + (dz * dz) / (rx * rx);
        if (d > 1 + (rng.next() - 0.5) * 0.45) continue;
        const c = shade(leaf, rng, 0.08, 0.05, 0.02).multiplyScalar(0.85 + 0.15 * (dy / ry + 1) * 0.5 + 0.08);
        set.vox(i + dx, cy + dy, j + dz, c);
      }
}

export function cypress(set, rng, i, j, h) {
  const H = rng.int(6, 9);
  set.vox(i, h, j, shade('#5a3e2a', rng, 0.05));
  const base = rng.pick(['#2f5a2e', '#2a5230', '#35612f']);
  for (let y = 0; y < H; y++) {
    const t = (y + 1) / (H + 1);
    const rad = 1.55 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.7);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (dx * dx + dz * dz > rad * rad) continue;
        const c = shade(base, rng, 0.07, 0.04).multiplyScalar(0.85 + 0.25 * t);
        set.vox(i + dx, h + 1 + y, j + dz, c);
      }
  }
}

export function olive(set, rng, i, j, h) {
  const trunkH = rng.int(2, 3);
  let ox = 0;
  for (let k = 0; k < trunkH + 1; k++) {
    set.box(i + ox, h + k, j, 1, 1, 1, shade('#7a6a55', rng, 0.06));
    if (rng.chance(0.4)) ox += rng.pick([-0.4, 0.4]);
  }
  const rx = rng.range(2.4, 3.2), ry = rng.range(1.2, 1.6);
  const cy = h + trunkH + 1.4;
  const R = Math.ceil(rx);
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const d = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) + (dz * dz) / (rx * rx);
        if (d > 1 + (rng.next() - 0.5) * 0.6) continue;
        set.vox(i + ox + dx, cy + dy, j + dz, shade(rng.chance(0.5) ? '#8c9b5e' : '#76895a', rng, 0.07, 0.04));
      }
}

export function bush(set, rng, i, j, h) {
  const n = rng.int(2, 5);
  const base = rng.pick(['#4c8a36', '#5a9440', '#3f7a33']);
  const flowers = rng.chance(0.35) ? rng.pick(['#e8508a', '#f4f1e8', '#d8342b', '#f2c230']) : null;
  for (let b = 0; b < n; b++) {
    const x = i + rng.range(-0.3, 0.3), z = j + rng.range(-0.3, 0.3);
    const s = rng.range(0.6, 1.0), y = h + (b > 2 ? 0.5 : 0);
    set.box(x + (1 - s) / 2, y, z + (1 - s) / 2, s, s * rng.range(0.7, 1), s, shade(base, rng, 0.08, 0.05));
    if (flowers)
      set.box(x + rng.range(0.1, 0.6), y + s * 0.6, z + rng.range(0.1, 0.6), 0.18, 0.18, 0.18, shade(flowers, rng, 0.05));
  }
}

export function barrel(set, rng, i, j, wood) {
  const w = shade(rng.pick(['#8a5a36', '#7a4e2e', '#94633a']), rng, 0.05);
  set.box(i + 0.1, 0, j + 0.1, 0.8, 1.7, 0.8, w);
  set.box(i + 0.03, 0.4, j + 0.03, 0.94, 0.9, 0.94, w.clone().multiplyScalar(0.92));
  for (const k of [0.18, 1.4]) set.box(i + 0.07, k, j + 0.07, 0.86, 0.12, 0.86, '#3a3532');
  set.box(i + 0.15, 1.7, j + 0.15, 0.7, 0.04, 0.7, w.clone().multiplyScalar(0.75));
}

export function crate(set, rng, i, j, stacked) {
  const c = shade(rng.pick(['#b88a52', '#a87c4a', '#c39a62']), rng, 0.05);
  const dark = c.clone().multiplyScalar(0.7);
  const one = (k, ox, oz, s) => {
    set.box(i + ox, k, j + oz, s, s, s, c);
    set.box(i + ox - 0.02, k, j + oz - 0.02, s + 0.04, 0.12, s + 0.04, dark);
    set.box(i + ox - 0.02, k + s - 0.12, j + oz - 0.02, s + 0.04, 0.12, s + 0.04, dark);
  };
  one(0, 0.06, 0.06, 0.88);
  if (stacked) one(0.88, 0.14, 0.12, 0.74);
  else if (rng.chance(0.6)) {
    const fruit = rng.pick(['#d23a2a', '#f2d23a', '#e98a2a', '#6a9a3a']);
    for (let a = 0; a < 3; a++)
      for (let b = 0; b < 3; b++)
        set.box(i + 0.14 + a * 0.25, 0.8, j + 0.14 + b * 0.25, 0.22, 0.2, 0.22, shade(fruit, rng, 0.08));
  }
}

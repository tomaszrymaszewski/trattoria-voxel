// The seeded town around the trattoria: coast + beach on one edge, a piazza in front of the
// trattoria, roads, houses along the streets, fields and farmhouses on the outskirts.
// Everything is rule-placed from one seeded RNG; the trattoria (buildTrattoria) runs first and
// marks its footprint, everything else is laid out around it.
import * as THREE from 'three';
import {
  GW, GD, BW, BD, BX0, BZ0, gidx, inGrid, shade,
  T_GRASS, T_COBBLE, T_PATH, T_BUILDING, T_SAND, T_WATER, T_FIELD, T_PIER,
  Z_RURAL, Z_TOWN, Z_SQUARE, Z_BEACH, Z_SEA, toX, toZ, S,
} from './voxels.js';
import { makeNoise2D, fbm, smoothstep } from './noise.js';
import { EDGE, oak, cypress, olive, bush, barrel, crate, cobble } from './surroundings.js';

const CI = GW / 2, CJ = GD / 2; // town centre (cells)
const TOWN_R = 62; // town radius (cells, ~31 m)
const SEA_DIRS = ['south', 'east', 'west', 'north'];

// Crop kinds stored in grid.aux for T_FIELD cells.
const CROP_WHEAT = 1, CROP_VINE = 2, CROP_LAVENDER = 3, CROP_VEG = 4, CROP_SUNFLOWER = 5;

// ---------------------------------------------------------------------------------------
// Layout: decide every cell's type / zone / height. Must run after buildTrattoria.
export function layoutTown(grid, rng) {
  const noise = makeNoise2D(rng.int(1, 2 ** 30));
  const seaDir = rng.pick(SEA_DIRS);
  const door = BX0 + BW / 2;
  const frontJ = BZ0 + BD;

  // distance (cells) from the sea edge and the position along the coast
  const fromEdge = (i, j) => (seaDir === 'south' ? GD - 1 - j : seaDir === 'north' ? j : seaDir === 'east' ? GW - 1 - i : i);
  const along = (i, j) => (seaDir === 'south' || seaDir === 'north' ? i : j);
  const coastU = (i, j) => 24 + (noise(along(i, j) * 0.035, 91.7) - 0.5) * 10;
  const beachW = (i, j) => 11 + noise(along(i, j) * 0.06, 12.3) * 5;

  const set = (i, j, type, zone) => {
    if (!inGrid(i, j)) return;
    const id = gidx(i, j);
    if (grid.type[id] === T_BUILDING || grid.type[id] === T_WATER) return;
    grid.type[id] = type;
    if (zone !== undefined) grid.zone[id] = zone;
  };
  const isFree = (i, j) => inGrid(i, j) && grid.type[gidx(i, j)] === T_GRASS && grid.zone[gidx(i, j)] !== Z_BEACH && grid.zone[gidx(i, j)] !== Z_SEA;

  // ---- coast: sea + beach ----
  for (let j = 0; j < GD; j++)
    for (let i = 0; i < GW; i++) {
      const id = gidx(i, j);
      if (grid.type[id] === T_BUILDING) continue;
      const u = fromEdge(i, j), c = coastU(i, j);
      if (u < c) { grid.type[id] = T_WATER; grid.zone[id] = Z_SEA; grid.blocked[id] = 1; }
      else if (u < c + beachW(i, j)) { grid.type[id] = T_SAND; grid.zone[id] = Z_BEACH; }
    }

  // ---- town zone (noisy disc) ----
  for (let j = 0; j < GD; j++)
    for (let i = 0; i < GW; i++) {
      const id = gidx(i, j);
      if (grid.zone[id] !== Z_RURAL) continue;
      const r = Math.hypot(i - CI, (j - CJ) * 1.05);
      if (r < TOWN_R + (noise(i * 0.05 + 30, j * 0.05) - 0.5) * 18) grid.zone[id] = Z_TOWN;
    }

  // ---- piazza in front of the trattoria ----
  const sq = { i0: door - 15, i1: door + 15, j0: frontJ, j1: frontJ + 22 };
  for (let j = sq.j0; j < sq.j1; j++)
    for (let i = sq.i0; i < sq.i1; i++) {
      const cornerCut = Math.min(i - sq.i0, sq.i1 - 1 - i) + Math.min(j - sq.j0 + 4, sq.j1 - 1 - j);
      if (cornerCut < 2) continue; // softened corners
      set(i, j, T_COBBLE, Z_SQUARE);
    }
  // a cobbled apron all around the trattoria (as before)
  const bdist = (i, j) => Math.max(BX0 - (i + 0.5), i + 0.5 - (BX0 + BW), BZ0 - (j + 0.5), j + 0.5 - (BZ0 + BD), 0);
  for (let j = BZ0 - 6; j < frontJ + 2; j++)
    for (let i = BX0 - 6; i < BX0 + BW + 6; i++)
      if (inGrid(i, j) && bdist(i, j) <= 2.4 + noise(i * 0.23, j * 0.23) * 2) set(i, j, T_COBBLE, Z_SQUARE);

  // ---- roads ----
  const roads = []; // polylines in cells, for lamps and house placement
  const inTown = (i, j) => inGrid(i, j) && (grid.zone[gidx(i, j)] === Z_TOWN || grid.zone[gidx(i, j)] === Z_SQUARE);
  function stamp(ci, cj, w) {
    const r = w / 2;
    for (let j = Math.floor(cj - r); j <= Math.ceil(cj + r); j++)
      for (let i = Math.floor(ci - r); i <= Math.ceil(ci + r); i++) {
        if (!inGrid(i, j) || Math.hypot(i + 0.5 - ci, j + 0.5 - cj) > r) continue;
        const id = gidx(i, j);
        const z = grid.zone[id];
        if (grid.type[id] === T_BUILDING || z === Z_SEA) continue;
        if (z === Z_BEACH) { grid.type[id] = T_PATH; continue; } // boardwalk-ish sandy track
        if (z === Z_SQUARE) continue;
        grid.type[id] = inTown(i, j) ? T_COBBLE : T_PATH;
      }
  }
  // A road from (ai,aj) in direction (dx,dz) for `len` cells, wandering a little.
  function road(ai, aj, dx, dz, len, w, wiggle, salt) {
    const pts = [];
    const px = -dz, pz = dx; // perpendicular
    let lastI = ai, lastJ = aj;
    for (let s = 0; s <= len; s += 0.5) {
      const t = smoothstep(0, 18, s);
      const off = (noise(s * 0.03 + salt, salt * 1.7) - 0.5) * wiggle * t;
      const ci = ai + dx * s + px * off, cj = aj + dz * s + pz * off;
      if (!inGrid(Math.floor(ci), Math.floor(cj))) break;
      const id = gidx(Math.floor(ci), Math.floor(cj));
      if (grid.zone[id] === Z_SEA) break;
      if (Math.floor(ci) < EDGE - 1 || Math.floor(cj) < EDGE - 1 || Math.floor(ci) > GW - EDGE || Math.floor(cj) > GD - EDGE) break;
      stamp(ci, cj, w);
      if (s % 2 === 0) pts.push([ci, cj]);
      lastI = ci; lastJ = cj;
    }
    roads.push(pts);
    return [lastI, lastJ];
  }
  // four main arms from the piazza; the one towards the sea ends on the beach
  const W = 4.2;
  const midJ = (sq.j0 + sq.j1) / 2;
  road(sq.i1 - 1, midJ, 1, 0, GW, W, 26, 1.3); // east
  road(sq.i0 + 1, midJ, -1, 0, GW, W, 26, 4.1); // west
  road(door, sq.j1 - 1, 0, 1, GD, W, 30, 7.9); // south
  // north: from the piazza's east corner, past the trattoria's east side
  const ni = BX0 + BW + 5;
  road(ni, sq.j0 + 3, 0, -1, GD, W, 24, 2.6);
  // a few seeded side streets branching off the main arms
  const nSide = rng.int(3, 5);
  for (let n = 0; n < nSide; n++) {
    const arm = rng.int(0, roads.length - 1);
    const pts = roads[arm];
    if (pts.length < 20) continue;
    const at = pts[rng.int(8, Math.min(pts.length - 1, 34))];
    const d0 = pts[Math.min(pts.length - 1, pts.indexOf(at) + 2)];
    const dx = d0[0] - at[0], dz = d0[1] - at[1];
    const l = Math.hypot(dx, dz) || 1;
    const side = rng.chance(0.5) ? 1 : -1;
    road(at[0], at[1], (-dz / l) * side, (dx / l) * side, rng.int(22, 48), 3.2, 14, 20 + n * 3.3);
  }

  // ---- houses along the streets (town) ----
  const houses = [];
  const nearRoad = (i, j, maxD) => {
    // nearest road cell straight out from (i, j) in each direction -> {dir, dist}
    let best = null;
    for (const [dir, di, dj] of [['s', 0, 1], ['n', 0, -1], ['e', 1, 0], ['w', -1, 0]]) {
      for (let d = 1; d <= maxD; d++) {
        const a = i + di * d, b = j + dj * d;
        if (!inGrid(a, b)) break;
        const t = grid.type[gidx(a, b)];
        if (t === T_COBBLE || t === T_PATH) { if (!best || d < best.dist) best = { dir, dist: d }; break; }
        if (t !== T_GRASS) break;
      }
    }
    return best;
  };
  const rectFree = (i0, j0, w, d, margin) => {
    for (let j = j0 - margin; j < j0 + d + margin; j++)
      for (let i = i0 - margin; i < i0 + w + margin; i++) {
        if (!isFree(i, j) || grid.blocked[gidx(i, j)]) return false;
        if (i < EDGE + 1 || j < EDGE + 1 || i >= GW - EDGE - 1 || j >= GD - EDGE - 1) return false;
      }
    return true;
  };
  function tryHouse(zoneWanted, w, d, farm) {
    const i0 = rng.int(EDGE + 2, GW - EDGE - 2 - w), j0 = rng.int(EDGE + 2, GD - EDGE - 2 - d);
    const ci = Math.floor(i0 + w / 2), cj = Math.floor(j0 + d / 2);
    const z = grid.zone[gidx(ci, cj)];
    if (zoneWanted === Z_TOWN ? z !== Z_TOWN : z !== Z_RURAL) return null;
    if (!rectFree(i0, j0, w, d, farm ? 3 : 1)) return null;
    // door faces the closest road: check from the middle of each side
    const sides = [
      ['s', ci, j0 + d - 1], ['n', ci, j0], ['e', i0 + w - 1, cj], ['w', i0, cj],
    ];
    let best = null;
    for (const [dir, si, sj] of sides) {
      const r = nearRoad(si, sj, farm ? 30 : 6);
      if (r && r.dir === dir && (!best || r.dist < best.dist)) best = { dir, dist: r.dist };
    }
    if (!best) return null;
    const h = { i0, j0, w, d, front: best.dir, farm, dist: best.dist };
    for (let j = j0; j < j0 + d; j++)
      for (let i = i0; i < i0 + w; i++) {
        const id = gidx(i, j);
        grid.type[id] = T_BUILDING;
        grid.blocked[id] = 1;
      }
    // little path from the door to the street
    const [di, dj] = { s: [0, 1], n: [0, -1], e: [1, 0], w: [-1, 0] }[best.dir];
    const [pi, pj] = { s: [ci, j0 + d], n: [ci, j0 - 1], e: [i0 + w, cj], w: [i0 - 1, cj] }[best.dir];
    h.doorCell = [pi, pj];
    for (let s = 0; s < best.dist; s++) {
      for (const o of [0, 1]) {
        const a = pi + di * s + (dj ? o : 0), b = pj + dj * s + (di ? o : 0);
        if (inGrid(a, b) && grid.type[gidx(a, b)] === T_GRASS) grid.type[gidx(a, b)] = farm ? T_PATH : T_COBBLE;
      }
    }
    houses.push(h);
    return h;
  }
  const nHouses = rng.int(16, 24);
  for (let t = 0; t < 4000 && houses.length < nHouses; t++) tryHouse(Z_TOWN, rng.int(8, 12), rng.int(7, 10), false);
  // the town house closest to the piazza becomes the Hotel Sole
  {
    const sqI = (sq.i0 + sq.i1) / 2, sqJ = (sq.j0 + sq.j1) / 2;
    let best = null, bestD = 1e9;
    for (const h of houses) {
      // prefer a door facing the camera (south); side doors are half hidden by the house itself
      const d = Math.hypot(h.doorCell[0] - sqI, h.doorCell[1] - sqJ) + ({ s: 0, e: 35, w: 35, n: 70 }[h.front]);
      if (d < bestD && h.w >= 9 && h.d >= 8) { bestD = d; best = h; }
    }
    if (!best) for (const h of houses) { const d = Math.hypot(h.doorCell[0] - sqI, h.doorCell[1] - sqJ); if (d < bestD) { bestD = d; best = h; } }
    if (best) best.hotel = true;
  }
  const nFarms = rng.int(1, 2);
  for (let t = 0, f = 0; t < 4000 && f < nFarms; t++) if (tryHouse(Z_RURAL, rng.int(12, 15), rng.int(9, 11), true)) f++;

  // ---- fields on the outskirts ----
  const fields = [];
  const nFields = rng.int(5, 9);
  const CROPS = [CROP_WHEAT, CROP_VINE, CROP_LAVENDER, CROP_VEG, CROP_SUNFLOWER, CROP_WHEAT, CROP_VINE];
  for (let t = 0; t < 3000 && fields.length < nFields; t++) {
    const w = rng.int(14, 26), d = rng.int(10, 18);
    const i0 = rng.int(EDGE + 1, GW - EDGE - 1 - w), j0 = rng.int(EDGE + 1, GD - EDGE - 1 - d);
    let ok = true;
    for (let j = j0 - 1; ok && j < j0 + d + 1; j++)
      for (let i = i0 - 1; i < i0 + w + 1; i++)
        if (!isFree(i, j) || grid.zone[gidx(i, j)] !== Z_RURAL || grid.blocked[gidx(i, j)]) { ok = false; break; }
    if (!ok) continue;
    const crop = rng.pick(CROPS);
    for (let j = j0; j < j0 + d; j++)
      for (let i = i0; i < i0 + w; i++) { grid.type[gidx(i, j)] = T_FIELD; grid.aux[gidx(i, j)] = crop; }
    fields.push({ i0, j0, w, d, crop });
  }

  // ---- pier into the sea from the beach, near the south/sea road ----
  let pier = null;
  {
    // pick the road end closest to the sea
    let bestRoad = null, bestU = 1e9;
    for (const pts of roads) {
      const e = pts[pts.length - 1];
      if (!e) continue;
      const u = fromEdge(Math.floor(e[0]), Math.floor(e[1]));
      if (u < bestU) { bestU = u; bestRoad = e; }
    }
    if (bestRoad && bestU < 50) {
      const [ei, ej] = bestRoad.map(Math.floor);
      const [di, dj] = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] }[seaDir];
      const len = 26;
      pier = { i: ei, j: ej, di, dj, len, cells: [] };
      for (let s = 0; s < len + 40; s++) {
        const a = ei + di * s, b = ej + dj * s;
        if (!inGrid(a, b)) break;
        if (grid.type[gidx(a, b)] === T_WATER) {
          if (pier.cells.length >= len * 3) break;
          for (let o = -1; o <= 1; o++) {
            const x = a + (dj ? o : 0), z = b + (di ? o : 0);
            if (!inGrid(x, z)) continue;
            const id = gidx(x, z);
            grid.type[id] = T_PIER; grid.blocked[id] = 0;
            pier.cells.push([x, z]);
          }
        } else if (grid.type[gidx(a, b)] === T_SAND) {
          for (let o = -1; o <= 1; o++) {
            const x = a + (dj ? o : 0), z = b + (di ? o : 0);
            if (inGrid(x, z) && grid.type[gidx(x, z)] === T_SAND) grid.type[gidx(x, z)] = T_PATH;
          }
        }
      }
    }
  }

  // ---- distance to anything that isn't plain grass (BFS) ----
  const dist = grid.flatDist;
  dist.fill(255);
  const q = [];
  for (let id = 0; id < GW * GD; id++) if (grid.type[id] !== T_GRASS || grid.zone[id] !== Z_RURAL) { dist[id] = 0; q.push(id); }
  for (let h = 0; h < q.length; h++) {
    const id = q[h], i = id % GW, j = (id / GW) | 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const ni2 = i + di, nj = j + dj;
        if (!inGrid(ni2, nj)) continue;
        const nid = gidx(ni2, nj);
        if (dist[nid] > dist[id] + 1) { dist[nid] = dist[id] + 1; q.push(nid); }
      }
  }

  // ---- heights: flat town, rolling stepped hills in the countryside, seabed below the water ----
  for (let j = 0; j < GD; j++)
    for (let i = 0; i < GW; i++) {
      const id = gidx(i, j);
      if (grid.type[id] === T_WATER) { grid.h[id] = -1; continue; }
      if (grid.type[id] === T_PIER) { grid.h[id] = 0; continue; }
      if (grid.type[id] !== T_GRASS || grid.zone[id] !== Z_RURAL) { grid.h[id] = 0; continue; }
      const f = smoothstep(1.5, 12, dist[id]);
      const n = fbm(noise, i * 0.03, j * 0.03, 4);
      grid.h[id] = Math.max(0, Math.min(7, Math.round(f * (n * 11 - 3.2))));
    }

  return { noise, seaDir, square: sq, roads, houses, fields, pier, fromEdge, coastU };
}

// ---------------------------------------------------------------------------------------
// Ground voxels for every cell.
export function buildTownGround(grid, rng, set, noise) {
  const grass = ['#86a94e', '#5f8c3e', '#a6a85a'];
  const g0 = new THREE.Color(grass[0]), g1 = new THREE.Color(grass[1]), g2 = new THREE.Color(grass[2]);
  const base = new THREE.Color();
  for (let j = 0; j < GD; j++)
    for (let i = 0; i < GW; i++) {
      const id = gidx(i, j);
      const type = grid.type[id];
      if (type === T_BUILDING) continue;
      const h = grid.h[id];
      if (type === T_GRASS && grid.zone[id] === Z_RURAL) {
        let minN = h;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = i + di, b = j + dj;
          minN = Math.min(minN, inGrid(a, b) ? grid.h[gidx(a, b)] : 0);
        }
        for (let k = Math.min(minN, h - 1); k < h - 1; k++) set.vox(i, k, j, shade(k % 2 ? '#7d5a3a' : '#71513a', rng, 0.06));
      }

      if (type === T_COBBLE) {
        const square = grid.zone[id] === Z_SQUARE;
        set.box(i, h - 1, j, 1, 0.9, 1, shade('#5d554c', rng, 0.04)); // mortar bed
        if (square) {
          if (rng.chance(0.22)) set.box(i + 0.04, h - 0.12, j + 0.04, 0.92, 0.16 + rng.next() * 0.04, 0.92, cobble(rng));
          else
            for (let a = 0; a < 2; a++)
              for (let b = 0; b < 2; b++)
                set.box(i + 0.035 + a * 0.5, h - 0.12, j + 0.035 + b * 0.5, 0.43, 0.15 + rng.next() * 0.05, 0.43, cobble(rng));
        } else {
          // streets: two staggered setts per cell (fewer instances than the piazza)
          const off = j % 2 ? 0.25 : 0;
          set.box(i + 0.04 + off * 0, h - 0.12, j + 0.04, 0.44, 0.15 + rng.next() * 0.05, 0.92, cobble(rng));
          set.box(i + 0.52, h - 0.12, j + 0.04, 0.44, 0.15 + rng.next() * 0.05, 0.92, cobble(rng));
        }
      } else if (type === T_PATH) {
        const sandy = grid.zone[id] === Z_BEACH;
        set.vox(i, h - 1, j, shade(sandy ? '#c9a873' : rng.chance(0.5) ? '#b89566' : '#a9865a', rng, 0.06, 0.04));
        if (rng.chance(0.08)) set.box(i + rng.range(0.1, 0.6), h, j + rng.range(0.1, 0.6), 0.3, 0.08, 0.25, shade('#9c968c', rng, 0.08));
      } else if (type === T_SAND) {
        set.vox(i, h - 1, j, shade(rng.chance(0.5) ? '#ead3a0' : '#e2c891', rng, 0.04, 0.03));
        if (rng.chance(0.015)) set.box(i + rng.range(0.2, 0.6), h, j + rng.range(0.2, 0.6), 0.2, 0.08, 0.16, shade('#f4eee2', rng, 0.05)); // shells
      } else if (type === T_WATER) {
        // seabed: sand getting darker with depth; one voxel below sea level
        set.vox(i, h - 1, j, shade('#c2a878', rng, 0.05).multiplyScalar(0.8));
      } else if (type === T_PIER) {
        set.vox(i, -2, j, shade('#c2a878', rng, 0.05).multiplyScalar(0.8)); // seabed under the pier
        set.box(i, -0.35, j, 1, 0.35, 1, shade(rng.chance(0.5) ? '#9a7048' : '#8a6140', rng, 0.05)); // planks
        if ((i + j) % 4 === 0) set.box(i + 0.35, -2, j + 0.35, 0.3, 1.7, 0.3, '#5a4030'); // posts
      } else if (type === T_FIELD) {
        buildFieldCell(set, rng, i, j, h, grid.aux[id]);
      } else {
        // grass (town gardens or countryside)
        const t = noise(i * 0.09 + 40, j * 0.09 - 12);
        base.copy(g0).lerp(g1, smoothstep(0.3, 0.75, t));
        if (noise(i * 0.2 - 7, j * 0.2 + 3) > 0.78) base.lerp(g2, 0.6);
        set.vox(i, h - 1, j, shade(base, rng, 0.05, 0.04, 0.02));
        if (rng.chance(0.06)) {
          const tuft = base.clone().multiplyScalar(0.85);
          set.box(i + rng.range(0.15, 0.6), h, j + rng.range(0.15, 0.6), 0.22, rng.range(0.2, 0.4), 0.22, shade(tuft, rng, 0.05));
        }
      }
    }
}

function buildFieldCell(set, rng, i, j, h, crop) {
  const soil = shade(j % 2 ? '#6e4d33' : '#7a5639', rng, 0.05);
  set.vox(i, h - 1, j, soil);
  if (crop === CROP_WHEAT) {
    set.box(i + 0.05, h, j + 0.05, 0.9, rng.range(0.9, 1.25), 0.9, shade('#d9b552', rng, 0.06, 0.05));
  } else if (crop === CROP_SUNFLOWER) {
    if ((i + j) % 2) return;
    const hh = rng.range(1.6, 2.1);
    set.box(i + 0.42, h, j + 0.42, 0.16, hh, 0.16, shade('#5a8a34', rng, 0.05));
    set.box(i + 0.2, h + hh, j + 0.2, 0.6, 0.22, 0.6, shade('#f2c230', rng, 0.05));
    set.box(i + 0.38, h + hh + 0.05, j + 0.38, 0.24, 0.22, 0.24, '#5a3a1c');
  } else if (crop === CROP_VINE) {
    if (j % 3 !== 0) return; // rows with walkable gaps
    if (i % 5 === 0) set.box(i + 0.4, h, j + 0.4, 0.2, 1.8, 0.2, '#6b4a30'); // posts
    set.box(i, h + 0.5, j + 0.2, 1, 1.0, 0.6, shade('#4f7f34', rng, 0.08, 0.05));
    if (rng.chance(0.35)) set.box(i + rng.range(0.1, 0.7), h + 0.45, j + 0.15, 0.2, 0.3, 0.18, shade('#5b2a4a', rng, 0.06));
  } else if (crop === CROP_LAVENDER) {
    if (j % 2) return;
    set.box(i + 0.08, h, j + 0.1, 0.84, 0.55, 0.8, shade('#5d7a4a', rng, 0.05));
    set.box(i + 0.12, h + 0.55, j + 0.14, 0.76, 0.35, 0.72, shade('#9a7bd0', rng, 0.07, 0.05));
  } else if (crop === CROP_VEG) {
    if (j % 2) return;
    const c = rng.pick(['#4f8a35', '#6a9a3a', '#3f7a33']);
    set.box(i + 0.2, h, j + 0.2, 0.6, 0.4, 0.6, shade(c, rng, 0.08));
    if (rng.chance(0.3)) set.box(i + 0.35, h + 0.3, j + 0.35, 0.3, 0.25, 0.3, rng.pick(['#d23a2a', '#e98a2a', '#7a3a7a']));
  }
}

// ---------------------------------------------------------------------------------------
// Buildings, decoration, trees. Returns positions the game needs (street lamps, light pools).
const PLASTERS = ['#f0dcb4', '#ebc98f', '#f2d3a2', '#e9b98c', '#efe2c6', '#e8a88a', '#f3e6c4', '#d9c09a'];
const STONES = ['#b9ad98', '#a89c86', '#c4b8a2'];
const SHUTTERS = ['#3f6b4a', '#2f5f7a', '#5f7f3e', '#7a3b2e', '#4a7f86', '#8a6a3a'];
const ROOFS = ['#ad6448', '#a05c44', '#b4704f', '#9c5a3e'];

export function placeTown(grid, rng, sets, layout, info) {
  const { stat, lampGlow, winGlow } = sets;
  const streetLamps = []; // THREE.Vector3 of lamp heads (metres)
  const H = (i, j) => grid.h[gidx(i, j)];
  const free = (i, j) => inGrid(i, j) && !grid.blocked[gidx(i, j)];
  const block = (i, j) => { if (inGrid(i, j)) grid.blocked[gidx(i, j)] = 1; };

  // ---- houses (one is the hotel: sign + reception desk with Sofia outside the door) ----
  info.npcSpots = {};
  for (const h of layout.houses) {
    const extra = house(stat, winGlow, rng, h);
    if (extra) {
      info.hotel = extra;
      info.npcSpots.sofia = extra.npc;
      for (const [i, j] of extra.blockCells) block(i, j);
    }
  }

  // ---- piazza: fountain, benches, market stalls, planters ----
  const sq = layout.square;
  const fi = Math.floor((sq.i0 + sq.i1) / 2), fj = Math.floor((sq.j0 + sq.j1) / 2) + 2;
  fountain(stat, rng, fi, fj);
  for (let j = fj - 3; j <= fj + 3; j++) for (let i = fi - 3; i <= fi + 3; i++) if (Math.hypot(i + 0.5 - fi, j + 0.5 - fj) < 3.4) block(i, j);
  info.fountain = new THREE.Vector3(toX(fi), 0, toZ(fj));
  // benches facing the fountain
  for (const [bi, bj, rot] of [[fi - 7, fj - 1, 1], [fi + 6, fj - 1, 1], [fi - 1, fj + 6, 0]]) { // none on the door side
    bench(stat, rng, bi, bj, rot);
    if (rot) { block(bi, bj); block(bi, bj + 1); block(bi, bj + 2); } else { block(bi, bj); block(bi + 1, bj); block(bi + 2, bj); }
  }
  // two market stalls on the piazza: Giuseppe's fruit and Anna's panini (sellers stand behind)
  info.stalls = [];
  // on the open north side of the piazza, so houses never hide them from the camera
  const stallSpots = [[sq.i0 + 3, sq.j0 + 6, 'giuseppe'], [sq.i1 - 8, sq.j0 + 6, 'anna']];
  for (const [si, sj, who] of stallSpots) {
    stall(stat, rng, si, sj, who === 'anna' ? 'bread' : 'fruit');
    for (let j = sj; j < sj + 3; j++) for (let i = si; i < si + 5; i++) block(i, j);
    info.stalls.push(new THREE.Vector3(toX(si + 2.5), 0, toZ(sj + 4)));
    info.npcSpots[who] = { pos: new THREE.Vector3(toX(si + 2.5), 0, toZ(sj + 0.6)), yaw: 0 };
  }
  // planters with flowers at the piazza corners
  for (const [pi, pj] of [[sq.i0 + 2, sq.j0 + 2], [sq.i1 - 4, sq.j0 + 2], [sq.i0 + 9, sq.j1 - 3], [sq.i1 - 11, sq.j1 - 3]]) {
    if (!free(pi, pj) || !free(pi + 1, pj + 1)) continue;
    planter(stat, rng, pi, pj);
    block(pi, pj); block(pi + 1, pj); block(pi, pj + 1); block(pi + 1, pj + 1);
  }

  // ---- street lamps along the roads ----
  const lampCells = [];
  const farFrom = (list, i, j, d) => list.every(([a, b]) => (a - i) ** 2 + (b - j) ** 2 >= d * d);
  for (const pts of layout.roads) {
    for (let n = 6; n < pts.length - 1; n += 9) {
      const [ci, cj] = pts[n];
      const [ni2, nj2] = pts[n + 1];
      const dx = ni2 - ci, dz = nj2 - cj, l = Math.hypot(dx, dz) || 1;
      const side = (n / 9) % 2 < 1 ? 1 : -1;
      const i = Math.floor(ci + (-dz / l) * 3 * side), j = Math.floor(cj + (dx / l) * 3 * side);
      if (!inGrid(i, j)) continue;
      const id = gidx(i, j);
      const z = grid.zone[id];
      if (z !== Z_TOWN && z !== Z_SQUARE && z !== Z_BEACH) continue;
      if (!free(i, j) || grid.type[id] === T_BUILDING || grid.type[id] === T_WATER) continue;
      if (!farFrom(lampCells, i, j, 8)) continue;
      lampCells.push([i, j]);
      streetLamps.push(streetLamp(stat, lampGlow, rng, i, j, H(i, j)));
      block(i, j);
    }
  }
  // lamps around the piazza
  for (const [i, j] of [[sq.i0 + 1, sq.j0 + 6], [sq.i1 - 2, sq.j0 + 6], [sq.i0 + 1, sq.j1 - 2], [sq.i1 - 2, sq.j1 - 2]]) {
    if (!free(i, j) || !farFrom(lampCells, i, j, 4)) continue;
    lampCells.push([i, j]);
    streetLamps.push(streetLamp(stat, lampGlow, rng, i, j, 0));
    block(i, j);
  }

  // ---- beach: umbrellas, towels, a boat by the pier ----
  const beachCells = [];
  for (let j = EDGE; j < GD - EDGE; j++)
    for (let i = EDGE; i < GW - EDGE; i++) if (grid.type[gidx(i, j)] === T_SAND) beachCells.push([i, j]);
  // Luca's kiosk on the sand, near where the road meets the beach
  const kioskCells = [];
  {
    const sandy = (i, j) => inGrid(i, j) && (grid.type[gidx(i, j)] === T_SAND || (grid.type[gidx(i, j)] === T_PATH && grid.zone[gidx(i, j)] === Z_BEACH)) && free(i, j);
    const near = layout.pier ? [layout.pier.i, layout.pier.j] : [CI, CJ];
    const cand = beachCells.slice().sort((a, b) => Math.hypot(a[0] - near[0], a[1] - near[1]) - Math.hypot(b[0] - near[0], b[1] - near[1]));
    for (const [ci, cj] of cand) {
      if (Math.hypot(ci - near[0], cj - near[1]) < 6) continue;
      const i0 = ci - 2, j0 = cj - 1;
      let ok = true;
      for (let j = j0 - 1; ok && j < j0 + 6; j++) for (let i = i0 - 1; i < i0 + 6; i++) if (!sandy(i, j)) { ok = false; break; }
      if (!ok) continue;
      kiosk(stat, lampGlow, rng, i0, j0);
      kioskCells.push([i0 + 2, j0 + 2]);
      for (let j = j0; j < j0 + 3; j++) for (let i = i0; i < i0 + 5; i++) block(i, j);
      info.npcSpots.luca = { pos: new THREE.Vector3(toX(i0 + 2.5), 0, toZ(j0 + 1.1)), yaw: 0 };
      info.kiosk = new THREE.Vector3(toX(i0 + 2.5), 0, toZ(j0 + 4));
      break;
    }
  }
  const umbrellas = [];
  const nUmb = Math.min(beachCells.length / 60, rng.int(8, 14));
  for (let t = 0; t < 600 && umbrellas.length < nUmb; t++) {
    const [i, j] = rng.pick(beachCells);
    if (!free(i, j) || !farFrom(umbrellas, i, j, 7) || !farFrom(kioskCells, i, j, 9)) continue;
    let ok = true;
    for (let dj = -2; dj <= 2 && ok; dj++) for (let di = -2; di <= 2; di++) if (!inGrid(i + di, j + dj) || grid.type[gidx(i + di, j + dj)] !== T_SAND) { ok = false; break; }
    if (!ok) continue;
    umbrellas.push([i, j]);
    umbrella(stat, rng, i, j);
    block(i, j);
    if (rng.chance(0.8)) towel(stat, rng, i + rng.pick([-2, 1]), j + rng.pick([-2, 1]));
  }
  if (layout.pier) {
    const p = layout.pier;
    const end = p.cells[Math.max(0, p.cells.length - 8)];
    if (end) boat(stat, rng, end[0] + (p.dj ? 3 : 0), end[1] + (p.di ? 3 : 0), !!p.di);
  }

  // ---- farm dressing: hay bales and a fence near farmhouses ----
  for (const h of layout.houses.filter((x) => x.farm)) {
    for (let n = 0; n < 4; n++) {
      const i = h.i0 + rng.int(-4, h.w + 3), j = h.j0 + rng.int(-4, h.d + 3);
      if (!free(i, j) || !free(i + 1, j) || grid.type[gidx(i, j)] !== T_GRASS || H(i, j) !== 0 || H(i + 1, j) !== 0) continue;
      hayBale(stat, rng, i, j);
      block(i, j); block(i + 1, j);
    }
  }
  for (const f of layout.fields) fence(stat, grid, rng, f);

  // ---- townspeople: a free cell near a seeded spot (blocked so the player can't walk through) ----
  const spotOk = (i, j) => {
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj;
        if (!inGrid(a, b) || !free(a, b)) return false;
        const t = grid.type[gidx(a, b)];
        if (t === T_WATER || t === T_BUILDING || t === T_FIELD || H(a, b) !== H(i, j)) return false;
      }
    return true;
  };
  const place = (who, ti, tj, yawFn) => {
    for (let r = 0; r < 12; r++)
      for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
          const i = Math.round(ti) + di, j = Math.round(tj) + dj;
          if (!spotOk(i, j)) continue;
          block(i, j);
          const pos = new THREE.Vector3(toX(i + 0.5), H(i, j) * S, toZ(j + 0.5));
          info.npcSpots[who] = { pos, yaw: yawFn(pos) };
          return;
        }
  };
  const faceFountain = (p) => Math.atan2(info.fountain.x - p.x, info.fountain.z - p.z);
  const seaYaw = { south: 0, north: Math.PI, east: Math.PI / 2, west: -Math.PI / 2 }[layout.seaDir];
  const frontYaw = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 };
  place('paolo', fi + 5, fj + 4, faceFountain);
  place('giulia', fi - 5, fj + 4, faceFountain);
  // Chiara: by a beach umbrella away from Luca's kiosk
  const kioskCell = info.kiosk ? [info.kiosk.x / S + GW / 2, info.kiosk.z / S + GD / 2] : [-99, -99];
  const farUmb = umbrellas.filter(([a, b]) => Math.hypot(a - kioskCell[0], b - kioskCell[1]) > 16);
  if (farUmb.length) { const [ui, uj] = farUmb[rng.int(0, farUmb.length - 1)]; place('chiara', ui + 1, uj + 2, () => seaYaw); }
  const farm = layout.houses.find((x) => x.farm);
  if (farm) place('franco', farm.doorCell[0] + 3, farm.doorCell[1] + (farm.front === 's' ? 1 : farm.front === 'n' ? -1 : 0), () => frontYaw[farm.front]);

  // ---- props near houses: barrels, crates, potted plants ----
  for (const h of layout.houses) {
    const n = rng.int(0, 3);
    for (let t = 0, placed = 0; t < 20 && placed < n; t++) {
      const side = rng.int(0, 3);
      const i = side === 0 ? h.i0 - 1 : side === 1 ? h.i0 + h.w : h.i0 + rng.int(0, h.w - 1);
      const j = side === 2 ? h.j0 - 1 : side === 3 ? h.j0 + h.d : h.j0 + rng.int(0, h.d - 1);
      if (!free(i, j) || grid.type[gidx(i, j)] !== T_GRASS || H(i, j) !== 0) continue;
      if (h.doorCell && Math.abs(i - h.doorCell[0]) + Math.abs(j - h.doorCell[1]) < 3) continue;
      const r = rng.next();
      if (r < 0.35) barrel(stat, rng, i, j, '#8a5a36');
      else if (r < 0.65) crate(stat, rng, i, j, rng.chance(0.3));
      else pottedPlant(stat, rng, i, j);
      block(i, j);
      placed++;
    }
  }
  // barrels / crates against the trattoria walls (as in the prototype)
  {
    const wallCells = [];
    for (let lz = 0; lz < BD; lz++) wallCells.push([BX0 - 1, BZ0 + lz], [BX0 + BW, BZ0 + lz]);
    for (let lx = 0; lx < BW; lx++) wallCells.push([BX0 + lx, BZ0 - 1]);
    let nb = rng.int(3, 6);
    for (let t = 0; t < 120 && nb > 0; t++) {
      const [i, j] = rng.pick(wallCells);
      if (!free(i, j) || H(i, j) !== 0) continue;
      if (rng.chance(0.55)) barrel(stat, rng, i, j, info.wood); else crate(stat, rng, i, j, rng.chance(0.3));
      block(i, j);
      nb--;
    }
  }

  // ---- trees, bushes, flowers ----
  const trees = [];
  const treeOk = (i, j, minFlat) => {
    const id = gidx(i, j);
    return grid.type[id] === T_GRASS && !grid.blocked[id] && grid.flatDist[id] >= minFlat;
  };
  // countryside: many trees; town gardens: a few; coast: umbrella pines
  const nTrees = rng.int(110, 150);
  for (let t = 0; t < 9000 && trees.length < nTrees; t++) {
    const i = rng.int(3, GW - 4), j = rng.int(3, GD - 4);
    const id = gidx(i, j);
    const z = grid.zone[id];
    const town = z === Z_TOWN;
    if (town && !rng.chance(0.12)) continue;
    if (!treeOk(i, j, town ? 0 : 2)) continue;
    // keep tree trunks off the cells right next to roads/houses in town
    if (town) {
      let near = false;
      for (let dj = -2; dj <= 2 && !near; dj++) for (let di = -2; di <= 2; di++) if (inGrid(i + di, j + dj) && grid.type[gidx(i + di, j + dj)] !== T_GRASS) { near = true; break; }
      if (near) continue;
    }
    const coastal = layout.fromEdge(i, j) < layout.coastU(i, j) + 26;
    const k = rng.next();
    const type = coastal ? (k < 0.6 ? 'pine' : 'olive') : town ? (k < 0.6 ? 'cypress' : 'olive') : k < 0.35 ? 'cypress' : k < 0.7 ? 'oak' : 'olive';
    if (!farFrom(trees, i, j, type === 'cypress' ? 4 : 6.5)) continue;
    trees.push([i, j]);
    const h = H(i, j);
    if (type === 'cypress') cypress(stat, rng, i, j, h);
    else if (type === 'oak') oak(stat, rng, i, j, h);
    else if (type === 'pine') umbrellaPine(stat, rng, i, j, h);
    else olive(stat, rng, i, j, h);
    grid.blocked[id] = 1;
  }
  const bushes = [];
  const nBush = rng.int(70, 110);
  for (let t = 0; t < 6000 && bushes.length < nBush; t++) {
    const i = rng.int(EDGE - 2, GW - EDGE + 1), j = rng.int(EDGE - 2, GD - EDGE + 1);
    const id = gidx(i, j);
    if (grid.type[id] !== T_GRASS || grid.blocked[id]) continue;
    if (!farFrom(bushes, i, j, 3) || !farFrom(trees, i, j, 2)) continue;
    if (grid.zone[id] === Z_TOWN && grid.flatDist[id] < 1) continue;
    bushes.push([i, j]);
    bush(stat, rng, i, j, H(i, j));
    grid.blocked[id] = 1;
  }
  const FLOWERS = ['#d8342b', '#f2c230', '#f4f1e8', '#9a7bd0', '#ef8a2e', '#e8508a'];
  const nPatch = rng.int(60, 90);
  for (let p = 0, tries = 0; p < nPatch && tries < 3000; tries++) {
    const ci = rng.int(EDGE - 3, GW - EDGE + 2), cj = rng.int(EDGE - 3, GD - EDGE + 2);
    if (grid.type[gidx(ci, cj)] !== T_GRASS) continue;
    p++;
    const col = rng.pick(FLOWERS);
    const lav = col === '#9a7bd0';
    const n = rng.int(5, 12);
    for (let f = 0; f < n; f++) {
      const i = ci + rng.int(-2, 2), j = cj + rng.int(-2, 2);
      if (!inGrid(i, j) || grid.type[gidx(i, j)] !== T_GRASS || grid.blocked[gidx(i, j)]) continue;
      const fx = i + rng.range(0.15, 0.7), fz = j + rng.range(0.15, 0.7), h = H(i, j);
      const stem = lav ? rng.range(0.45, 0.7) : rng.range(0.25, 0.5);
      stat.box(fx + 0.06, h, fz + 0.06, 0.07, stem, 0.07, shade('#4d7d34', rng, 0.06));
      stat.box(fx, h + stem, fz, 0.2, lav ? 0.32 : 0.16, 0.2, shade(col, rng, 0.06, 0.05));
    }
  }

  return { streetLamps };
}

// ---- builders (voxel units; (i, j) = min cell) ------------------------------------------

// Local -> world transform for a w x d building whose front (local +z) faces `front`.
function frame(h) {
  const { i0, j0, w, d, front } = h;
  return (lx, k, lz, sx, sy, sz) => {
    switch (front) {
      case 's': return [i0 + lx, k, j0 + lz, sx, sy, sz];
      case 'n': return [i0 + (w - lx - sx), k, j0 + (d - lz - sz), sx, sy, sz];
      case 'e': return [i0 + lz, k, j0 + (w - lx - sx), sz, sy, sx];
      default: return [i0 + (d - lz - sz), k, j0 + lx, sz, sy, sx]; // 'w'
    }
  };
}

function house(set, glow, rng, h) {
  const rot = h.front === 'e' || h.front === 'w';
  const W = rot ? h.d : h.w, D = rot ? h.w : h.d; // local width (along the front) and depth
  const f = frame({ ...h, w: W, d: D });
  const B = (s, lx, k, lz, sx, sy, sz, c) => { const [a, b, cc, x, y, z] = f(lx, k, lz, sx, sy, sz); s.box(a, b, cc, x, y, z, c); };
  const storeys = h.farm || h.hotel ? 2 : rng.chance(0.55) ? 2 : 1;
  const wallH = storeys === 2 ? 10 : 6;
  const plaster = h.farm ? rng.pick(STONES) : rng.pick(PLASTERS);
  const shutter = rng.pick(SHUTTERS);
  const roofC = rng.pick(ROOFS);
  const trim = shade(plaster, rng, 0.02).multiplyScalar(0.86);

  // walls: perimeter shell with plaster variation; openings for windows and the door
  const doorX = Math.floor(W / 2) - 1;
  const winXs = [];
  for (let x = 2; x <= W - 3; x += 3) if (Math.abs(x - doorX) > 2 && Math.abs(x + 1 - doorX) > 2) winXs.push(x);
  const isWin = (lx, k, side) => {
    const rowsK = storeys === 2 ? [2, 3, 6, 7] : [2, 3];
    if (!rowsK.includes(k)) return false;
    if (side === 'front' || side === 'back') return winXs.some((x) => lx === x);
    return (lx - 2) % 4 === 0 && lx > 1 && lx < D - 2;
  };
  for (let k = 0; k < wallH; k++) {
    for (let lx = 0; lx < W; lx++) {
      for (const [lz, side] of [[D - 1, 'front'], [0, 'back']]) {
        if (side === 'front' && lx >= doorX && lx <= doorX + 1 && k < 4) continue;
        if (isWin(lx, k, side)) { winPane(glow, B, rng, lx, k, lz, side === 'front' ? 1 : -1, false); continue; }
        B(set, lx, k, lz, 1, 1, 1, k === 0 ? trim : shade(plaster, rng, 0.05, 0.03));
      }
    }
    for (let lz = 1; lz < D - 1; lz++) {
      for (const [lx, side] of [[0, 'left'], [W - 1, 'right']]) {
        if (isWin(lz, k, side)) { winPane(glow, B, rng, lx, k, lz, side === 'left' ? -1 : 1, true); continue; }
        B(set, lx, k, lz, 1, 1, 1, k === 0 ? trim : shade(plaster, rng, 0.05, 0.03));
      }
    }
  }
  // floor slab hides the hollow interior through windows
  B(set, 1, 0, 1, W - 2, 0.2, D - 2, '#4a3a2c');
  if (storeys === 2) B(set, 1, 4.9, 1, W - 2, 0.2, D - 2, '#3a2c22');
  B(set, 1, wallH - 0.2, 1, W - 2, 0.2, D - 2, '#3a2c22');
  // cornice
  B(set, -0.15, wallH - 1, -0.15, W + 0.3, 0.35, D + 0.3, trim);

  // shutters and flower boxes on front windows
  for (const x of winXs) {
    for (const k0 of storeys === 2 ? [2, 6] : [2]) {
      B(set, x - 0.45, k0, D - 0.1, 0.4, 2, 0.2, shade(shutter, rng, 0.04));
      B(set, x + 1.05, k0, D - 0.1, 0.4, 2, 0.2, shade(shutter, rng, 0.04));
      B(set, x - 0.1, k0 - 0.25, D - 0.1, 1.2, 0.25, 0.3, trim);
      if (rng.chance(0.6)) {
        B(set, x - 0.1, k0 - 0.6, D - 0.05, 1.2, 0.35, 0.4, '#8a4a2a');
        for (let n = 0; n < 3; n++) B(set, x + n * 0.38, k0 - 0.3, D + 0.05, 0.25, 0.25, 0.22, shade(rng.pick(['#d8342b', '#e8508a', '#f2c230', '#f4f1e8']), rng, 0.05));
      }
    }
  }
  // door + step + lamp above the door
  B(set, doorX, 0, D - 0.85, 2, 4, 0.2, shade(rng.pick(['#5a3a24', '#3f5a3a', '#6b2e24', '#2f4a5f']), rng, 0.04));
  B(set, doorX - 0.25, 4, D - 0.95, 2.5, 0.35, 1.05, trim);
  B(set, doorX - 0.2, -0.05, D - 0.1, 2.4, 0.2, 0.7, shade('#a39d92', rng, 0.04));
  B(glow, doorX + 0.75, 4.6, D + 0.05, 0.5, 0.5, 0.4, '#ffcf7a');

  // gabled terracotta roof, ridge along the front (local x)
  const over = 0.6;
  const layers = Math.ceil(D / 2) + 1;
  for (let L = 0; L < layers; L++) {
    const z0 = -over + L, z1 = D + over - L;
    if (z1 - z0 < 0.5) break;
    const k = wallH + L * 0.8;
    for (let x = -over; x < W + over - 0.01; x += 1) {
      const sx = Math.min(1, W + over - x);
      const c = shade(roofC, rng, 0.07, 0.05, 0.015);
      if (z1 - z0 <= 2.1) { B(set, x, k, z0, sx, 0.8, z1 - z0, c.multiplyScalar(0.92)); continue; }
      B(set, x, k, z0, sx, 0.8, 1, c);
      B(set, x, k, z1 - 1, sx, 0.8, 1, shade(roofC, rng, 0.07, 0.05, 0.015));
    }
    // gable ends (plaster triangle)
    if (L > 0 && z1 - z0 > 2.1) {
      for (const lx of [0, W - 1]) B(set, lx, k - 0.8, z0 + 1, 1, 0.8, z1 - z0 - 2, shade(plaster, rng, 0.04));
    }
  }
  let hotel = null;
  if (h.hotel) {
    // sign board above the door, reception desk with a bell and a potted plant outside
    B(set, doorX - 1, 5.15, D, 4, 1.1, 0.2, shade('#2f4a5f', rng, 0.03));
    B(set, doorX - 1.15, 5.05, D + 0.05, 4.3, 0.12, 0.2, '#d8b04a');
    B(set, doorX - 1.15, 6.2, D + 0.05, 4.3, 0.12, 0.2, '#d8b04a');
    B(set, doorX - 3.2, 0, D + 1.25, 1.8, 1.9, 0.7, shade('#6e4527', rng, 0.03));
    B(set, doorX - 3.3, 1.9, D + 1.15, 2.0, 0.15, 0.9, shade('#4a2f1e', rng, 0.03));
    B(set, doorX - 2.0, 2.05, D + 1.5, 0.3, 0.18, 0.3, '#d8b04a'); // bell
    B(set, doorX - 3.05, 2.05, D + 1.35, 0.5, 0.05, 0.6, '#f4f1e8'); // guest book
    B(set, doorX - 4.6, 0, D + 0.3, 0.8, 0.8, 0.8, shade('#b8714a', rng, 0.05));
    B(set, doorX - 4.7, 0.8, D + 0.2, 1.0, 1.2, 1.0, shade('#4c8a36', rng, 0.06));
    const at = (lx, k, lz) => { const [a, b, c] = f(lx, k, lz, 0, 0, 0); return new THREE.Vector3(toX(a), b * S, toZ(c)); };
    const yaw = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[h.front];
    const cellOf = (lx, lz) => { const [a, , c] = f(lx, 0, lz, 0, 0, 0); return [Math.floor(a), Math.floor(c)]; };
    hotel = {
      sign: { pos: at(doorX + 1, 5.7, D + 0.22), yaw, w: 3.6 * S, h: 0.85 * S },
      npc: { pos: at(doorX - 2.3, 0, D + 0.55), yaw },
      desk: at(doorX - 2.3, 0, D + 1.6),
      blockCells: [cellOf(doorX - 2.7, D + 1.5), cellOf(doorX - 1.7, D + 1.5), cellOf(doorX - 2.3, D + 0.5), cellOf(doorX - 4.2, D + 0.7)],
    };
  }
  if (rng.chance(0.6)) {
    const cx = rng.int(1, W - 3);
    B(set, cx, wallH, Math.floor(D / 2) - 2, 1.4, layers * 0.8 + 1.6, 1.4, shade('#a8968a', rng, 0.05));
    B(set, cx - 0.15, wallH + layers * 0.8 + 1.6, Math.floor(D / 2) - 2.15, 1.7, 0.35, 1.7, '#6a5a52');
  }
  return hotel;
}

// Window pane: glass in the `glow` set (dark by day, warm at night), recessed in the wall.
function winPane(glow, B, rng, lx, k, lz, outward, sideWall) {
  const lit = rng.chance(0.65);
  const c = lit ? shade('#ffc46a', rng, 0.06) : new THREE.Color('#2a2622');
  if (sideWall) B(glow, lx + (outward > 0 ? 0.6 : 0.2), k, lz, 0.2, 1, 1, c);
  else B(glow, lx, k, lz + (outward > 0 ? 0.6 : 0.2), 1, 1, 0.2, c);
}

function streetLamp(set, glow, rng, i, j, h) {
  const post = '#2a2622';
  set.box(i + 0.3, h, j + 0.3, 0.4, 0.3, 0.4, post);
  set.box(i + 0.4, h + 0.3, j + 0.4, 0.2, 5.6, 0.2, post);
  set.box(i + 0.25, h + 5.9, j + 0.25, 0.5, 0.15, 0.5, post);
  glow.box(i + 0.3, h + 6.05, j + 0.3, 0.4, 0.55, 0.4, '#ffd690');
  set.box(i + 0.22, h + 6.6, j + 0.22, 0.56, 0.18, 0.56, post);
  set.box(i + 0.4, h + 6.78, j + 0.4, 0.2, 0.15, 0.2, post);
  return new THREE.Vector3(toX(i + 0.5), (h + 6.3) * S, toZ(j + 0.5));
}

function fountain(set, rng, ci, cj) {
  const stone = '#c8bca6';
  for (let j = -3; j <= 3; j++)
    for (let i = -3; i <= 3; i++) {
      const r = Math.hypot(i + 0.5 - 0.5, j + 0.5 - 0.5);
      if (r > 3.4) continue;
      const rim = r > 2.4;
      set.box(ci + i, 0, cj + j, 1, rim ? 1.1 : 0.4, 1, shade(rim ? stone : '#a89c86', rng, 0.05));
      if (!rim) set.box(ci + i, 0.4, cj + j, 1, 0.45, 1, shade('#4f9ab8', rng, 0.04, 0.03));
    }
  set.box(ci - 0.6, 0.4, cj - 0.6, 2.2, 2.6, 2.2, shade(stone, rng, 0.03));
  set.box(ci - 1.4, 3.0, cj - 1.4, 3.8, 0.45, 3.8, shade(stone, rng, 0.03));
  set.box(ci - 1.0, 3.45, cj - 1.0, 3.0, 0.25, 3.0, '#5aaacc');
  set.box(ci - 0.2, 3.45, cj - 0.2, 1.4, 1.4, 1.4, shade(stone, rng, 0.03));
  set.box(ci + 0.1, 4.85, cj + 0.1, 0.8, 0.8, 0.8, '#7fc4dc');
}

function bench(set, rng, i, j, along) {
  const wood = shade('#8a5a36', rng, 0.05), iron = '#2e2a26';
  const len = 3;
  if (along) {
    set.box(i + 0.15, 0, j + 0.1, 0.15, 0.8, 0.15, iron);
    set.box(i + 0.15, 0, j + len - 0.25, 0.15, 0.8, 0.15, iron);
    set.box(i + 0.05, 0.8, j, 0.8, 0.15, len, wood);
    set.box(i - 0.05, 0.95, j, 0.15, 0.8, len, wood);
  } else {
    set.box(i + 0.1, 0, j + 0.15, 0.15, 0.8, 0.15, iron);
    set.box(i + len - 0.25, 0, j + 0.15, 0.15, 0.8, 0.15, iron);
    set.box(i, 0.8, j + 0.05, len, 0.15, 0.8, wood);
    set.box(i, 0.95, j - 0.05, len, 0.8, 0.15, wood);
  }
}

function stall(set, rng, i, j, kind = 'fruit') {
  const wood = shade('#8a5a36', rng, 0.05);
  const canvas = rng.pick([['#b8332c', '#f2ead8'], ['#2f6b45', '#f2ead8'], ['#d08a2a', '#f2ead8'], ['#2d5d8c', '#f2ead8']]);
  set.box(i, 0, j + 1, 5, 1.8, 1.4, wood);
  set.box(i - 0.1, 1.8, j + 0.9, 5.2, 0.15, 1.6, shade('#a8743f', rng, 0.04));
  for (const x of [0, 4.7]) for (const z of [0.2, 2.5]) set.box(i + x, 0, j + z, 0.3, 4.4, 0.3, wood);
  for (let x = 0; x < 5; x += 0.5) set.box(i - 0.2 + x, 4.4, j - 0.2, 0.5, 0.25, 3.4, shade(canvas[Math.round(x * 2) % 2], rng, 0.03));
  if (kind === 'bread') {
    // loaves, focacce and a glass case of cannoli
    for (let n = 0; n < 4; n++) set.box(i + 0.3 + n * 0.62, 1.95, j + 1.15, 0.5, 0.32, 0.9, shade(rng.pick(['#c08a48', '#d9a35a', '#b07a3a']), rng, 0.06));
    set.box(i + 2.9, 1.95, j + 1.0, 1.8, 0.12, 1.2, shade('#e2b25a', rng, 0.04));
    set.box(i + 2.95, 2.07, j + 1.05, 1.7, 0.6, 1.1, '#d8eef2', 0.95);
    for (let n = 0; n < 4; n++) set.box(i + 3.1 + n * 0.38, 2.1, j + 1.3, 0.28, 0.18, 0.5, '#f4e2b8');
    set.box(i + 0.2, 3.4, j + 2.55, 4.6, 0.7, 0.12, shade('#f2ead8', rng, 0.02)); // banner board
    set.box(i + 1.0, 3.55, j + 2.62, 3.0, 0.4, 0.06, shade('#b8332c', rng, 0.03));
    return;
  }
  // produce
  for (let n = 0; n < 6; n++) {
    const c = rng.pick(['#d23a2a', '#f2d23a', '#e98a2a', '#6a9a3a', '#8a3a6a', '#f4e8c0']);
    set.box(i + 0.3 + n * 0.75, 1.95, j + 1.1, 0.6, 0.35, 1.0, shade(c, rng, 0.08));
  }
}

// Beach kiosk: little wooden hut with a counter facing +z, a striped roof and a glowing ice-cream case.
function kiosk(set, glow, rng, i, j) {
  const wood = shade('#e8e0d0', rng, 0.03), trim = shade('#2d7d9a', rng, 0.03);
  set.box(i, 0, j, 5, 4.2, 0.4, wood); // back wall
  set.box(i, 0, j, 0.3, 4.2, 2.6, wood); // sides
  set.box(i + 4.7, 0, j, 0.3, 4.2, 2.6, wood);
  set.box(i + 0.3, 0, j + 2.0, 4.4, 1.8, 0.6, trim); // counter
  set.box(i + 0.2, 1.8, j + 1.9, 4.6, 0.15, 0.9, shade('#f2ead8', rng, 0.02));
  glow.box(i + 0.6, 1.95, j + 2.05, 1.6, 0.5, 0.6, '#cfeef7'); // ice-cream case (glows at night)
  for (let n = 0; n < 4; n++) set.box(i + 0.75 + n * 0.36, 2.0, j + 2.2, 0.28, 0.2, 0.3, ['#f4c6d8', '#f2e2a8', '#8a5a3a', '#a8d8a0'][n]);
  set.box(i + 2.8, 1.95, j + 2.1, 0.7, 0.4, 0.5, shade('#d9a35a', rng, 0.05)); // pizzette
  // striped roof over the back half only, and a valance on two posts at the front: the seller stays visible
  for (let x = 0; x < 6; x += 0.5) set.box(i - 0.5 + x, 4.2, j - 0.3, 0.5, 0.3, 1.5, shade(Math.round(x * 2) % 2 ? '#f4f1e8' : '#2d9ab8', rng, 0.03));
  for (const x of [0, 4.75]) set.box(i + x, 1.8, j + 2.35, 0.25, 3.2, 0.25, wood);
  for (let x = 0; x < 5; x += 0.5) set.box(i + x, 4.7, j + 2.3, 0.5, 0.35, 0.35, shade(Math.round(x * 2) % 2 ? '#f4f1e8' : '#2d9ab8', rng, 0.03));
  set.box(i + 0.3, 2.6, j + 0.4, 4.4, 0.12, 0.5, shade('#8a6140', rng, 0.03)); // shelf with bottles
  for (let n = 0; n < 8; n++) set.box(i + 0.5 + n * 0.5, 2.72, j + 0.5, 0.22, 0.55, 0.22, shade(rng.pick(['#e9b83a', '#d23a2a', '#3d8a4a', '#f4f1e8']), rng, 0.05));
  set.box(i + 1.2, 5.05, j + 2.4, 2.6, 0.6, 0.12, trim); // sign board
}

function planter(set, rng, i, j) {
  set.box(i, 0, j, 2, 1.1, 2, shade('#b8714a', rng, 0.05));
  set.box(i + 0.15, 1.1, j + 0.15, 1.7, 0.6, 1.7, shade('#4c8a36', rng, 0.06));
  for (let n = 0; n < 5; n++) set.box(i + rng.range(0.2, 1.5), 1.6, j + rng.range(0.2, 1.5), 0.25, 0.25, 0.25, shade(rng.pick(['#d8342b', '#f2c230', '#e8508a']), rng, 0.05));
}

function pottedPlant(set, rng, i, j) {
  set.box(i + 0.2, 0, j + 0.2, 0.6, 0.6, 0.6, shade('#b8714a', rng, 0.05));
  set.box(i + 0.1, 0.6, j + 0.1, 0.8, rng.range(0.6, 1.1), 0.8, shade(rng.pick(['#4c8a36', '#5a9440']), rng, 0.06));
  if (rng.chance(0.5)) set.box(i + 0.3, 1.2, j + 0.3, 0.3, 0.3, 0.3, rng.pick(['#d8342b', '#f2c230', '#e8508a']));
}

function umbrella(set, rng, i, j) {
  const cols = rng.pick([['#d8342b', '#f4f1e8'], ['#2d5d8c', '#f4f1e8'], ['#f2a530', '#f4f1e8'], ['#2f8a6a', '#f4f1e8']]);
  set.box(i + 0.42, 0, j + 0.42, 0.16, 4.2, 0.16, '#e8e0d0');
  for (let L = 0; L < 3; L++) {
    const r = 2.6 - L * 0.9;
    for (let a = -r; a < r; a += 0.5)
      set.box(i + 0.5 + a, 4.0 + L * 0.3, j + 0.5 - r, 0.5, 0.25, r * 2, shade(cols[Math.round((a + r) * 2) % 2], rng, 0.03));
  }
}

function towel(set, rng, i, j) {
  const c = rng.pick(['#d8342b', '#2d5d8c', '#f2c230', '#e8508a', '#2f8a6a']);
  for (let n = 0; n < 4; n++) set.box(i + n * 0.5, 0, j, 0.5, 0.06, 2.4, shade(n % 2 ? '#f4f1e8' : c, rng, 0.03));
}

function boat(set, rng, i, j, alongX) {
  const hull = rng.pick(['#2d5d8c', '#b8332c', '#2f8a6a', '#e8e0d0']);
  const L = 7, Wd = 2.4;
  const B = (a, k, b, sa, sk, sb, c) => (alongX ? set.box(i + a, k, j + b, sa, sk, sb, c) : set.box(i + b, k, j + a, sb, sk, sa, c));
  B(0.6, -0.9, 0, L - 1.2, 0.9, Wd, shade(hull, rng, 0.04));
  B(0, -0.6, 0.3, 0.6, 0.7, Wd - 0.6, shade(hull, rng, 0.04));
  B(L - 0.6, -0.6, 0.3, 0.6, 0.7, Wd - 0.6, shade(hull, rng, 0.04));
  B(0.7, -0.1, 0.1, L - 1.4, 0.15, Wd - 0.2, '#f4f1e8');
  B(1.0, -0.6, 0.35, L - 2.0, 0.55, Wd - 0.7, '#8a6140');
  B(L / 2 - 0.15, 0, Wd / 2 - 0.15, 0.3, 4.5, 0.3, '#6b4a30');
}

function umbrellaPine(set, rng, i, j, h) {
  const trunkH = rng.int(6, 8);
  let ox = 0, oz = 0;
  for (let k = 0; k < trunkH; k++) {
    set.box(i + ox, h + k, j + oz, 1, 1, 1, shade('#7a5a42', rng, 0.06));
    if (k > 2 && rng.chance(0.3)) ox += rng.pick([-0.3, 0.3]);
  }
  const rx = rng.range(3.2, 4.2), cy = h + trunkH + 0.6;
  const R = Math.ceil(rx);
  for (let dy = 0; dy <= 2; dy++)
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const d = (dx * dx + dz * dz) / (rx * rx) + (dy - 0.6) ** 2 / 2.2;
        if (d > 1 + (rng.next() - 0.5) * 0.35) continue;
        set.vox(i + ox + dx, cy + dy, j + oz + dz, shade(rng.chance(0.5) ? '#3f6a32' : '#4a7838', rng, 0.06, 0.04).multiplyScalar(0.85 + 0.1 * dy));
      }
}

function hayBale(set, rng, i, j) {
  set.box(i, 0, j + 0.05, 2, 1.6, 1.5, shade('#d9b552', rng, 0.05));
  set.box(i + 0.3, 0, j, 0.12, 1.62, 1.6, '#a88a3a');
  set.box(i + 1.55, 0, j, 0.12, 1.62, 1.6, '#a88a3a');
}

// Low wooden fence around a field, with a gap on one side so the field is reachable.
function fence(set, grid, rng, f) {
  const wood = shade('#8a6a4a', rng, 0.04);
  const gapSide = rng.int(0, 3);
  const gapAt = (len) => Math.floor(len / 2);
  const post = (i, j) => {
    if (!inGrid(i, j) || grid.type[gidx(i, j)] !== T_GRASS) return;
    const h = grid.h[gidx(i, j)];
    set.box(i + 0.4, h, j + 0.4, 0.2, 1.4, 0.2, wood);
  };
  const rail = (i, j, alongX) => {
    if (!inGrid(i, j) || grid.type[gidx(i, j)] !== T_GRASS) return;
    const h = grid.h[gidx(i, j)];
    grid.blocked[gidx(i, j)] = 1;
    if (alongX) { set.box(i, h + 0.5, j + 0.45, 1, 0.12, 0.1, wood); set.box(i, h + 1.0, j + 0.45, 1, 0.12, 0.1, wood); }
    else { set.box(i + 0.45, h + 0.5, j, 0.1, 0.12, 1, wood); set.box(i + 0.45, h + 1.0, j, 0.1, 0.12, 1, wood); }
  };
  const sides = [
    [f.w + 2, (n) => [f.i0 - 1 + n, f.j0 - 1], true],
    [f.w + 2, (n) => [f.i0 - 1 + n, f.j0 + f.d], true],
    [f.d, (n) => [f.i0 - 1, f.j0 + n], false],
    [f.d, (n) => [f.i0 + f.w, f.j0 + n], false],
  ];
  sides.forEach(([len, at, alongX], s) => {
    for (let n = 0; n < len; n++) {
      if (s === gapSide && Math.abs(n - gapAt(len)) <= 1) continue;
      const [i, j] = at(n);
      rail(i, j, alongX);
      if (n % 3 === 0) post(i, j);
    }
  });
}

// A seeded stretch of Cinque Terre coast, Manarola-style: a steep hillside rising from the sea
// (always to the south, so the camera looks up the hill like the postcard view from the water),
// three villages of tall pastel tower houses in ravines that run down to little harbours, stepped
// streets and stairways, dry-stone terraces with vineyards, a cliff path between the villages, a
// ridge trail along the top and a church above the main village. The trattoria sits in the middle
// of the main village on its piazza (level 0); the sea is at SEA_H.
//
// Heights are integer voxel levels. Every road cell differs from its road neighbours by at most one
// level (a 1-Lipschitz smoothing pass), so streets and stairs are always walkable; terraces off the
// roads step by 3 levels, so the hills are only crossed along paths.
import * as THREE from 'three';
import {
  GW, GD, BW, BD, BX0, BZ0, gidx, inGrid, shade, SEA_H,
  T_GRASS, T_COBBLE, T_PATH, T_BUILDING, T_WATER, T_FIELD, T_PIER, T_ROCK,
  Z_RURAL, Z_TOWN, Z_SQUARE, Z_BEACH, Z_SEA, toX, toZ, S,
} from './voxels.js';
import { makeNoise2D, fbm, smoothstep } from './noise.js';
import { EDGE, cypress, olive, bush, barrel, crate, cobble } from './surroundings.js';
import { lift, frame, house, streetLamp, fountain, bench, stall, kiosk, planter, pottedPlant, boat, umbrellaPine } from './townBuilders.js';

const CROP_VINE = 2, CROP_LEMON = 6;
const DOOR_I = BX0 + 11; // trattoria door column
const FRONT_J = BZ0 + BD; // first cell in front of the trattoria

// ---------------------------------------------------------------------------------------
export function layoutTown(grid, rng) {
  const noise = makeNoise2D(rng.int(1, 2 ** 30));
  const N = GW * GD;
  const B = new Float32Array(N); // raw terrain height (levels)
  const road = new Uint8Array(N); // 1 = street/stairs/path
  const pinned = new Uint8Array(N); // road cells whose height is fixed (piazza, harbours)

  // ---- villages: each sits in a ravine running down to its own harbour ----
  const mainV = { name: 'main', cx: DOOR_I, top: BZ0 - 95, w: 62, depth: 16, amp: 36, salt: 1.1 };
  const westV = { name: 'west', cx: rng.int(70, 115), top: 0, w: 36, depth: 11, amp: 20, salt: 5.5 };
  const eastV = { name: 'east', cx: rng.int(400, 442), top: 0, w: 36, depth: 11, amp: 20, salt: 9.7 };
  const villages = [mainV, westV, eastV];
  const sqMidJ = FRONT_J + 12;
  const cxAt = (v, j) => {
    const calm = v === mainV ? smoothstep(24, 70, Math.abs(j - sqMidJ)) : 1; // straight through the piazza
    return v.cx + (noise(j * 0.012 + v.salt, v.salt * 3.1) - 0.5) * v.amp * calm;
  };
  const coastRaw = (i) => 408 + (noise(i * 0.018, 3.3) - 0.5) * 26 + (noise(i * 0.07, 8.1) - 0.5) * 7;
  const coastJ = (i) => {
    let c = coastRaw(i);
    for (const v of villages) c -= 11 * Math.exp(-(((i - v.cx) / 17) ** 2)); // a cove at each harbour
    return c;
  };
  westV.top = Math.round(coastJ(westV.cx) - 125);
  eastV.top = Math.round(coastJ(eastV.cx) - 125);

  function rawHeight(i, j) {
    const u = coastJ(i) - j; // cells inland from the shore
    if (u < 0) return SEA_H - 1 - Math.min(6, -u * 0.25);
    let mouth = 0, carve = 0;
    for (const v of villages) {
      const d = i - cxAt(v, j);
      carve += v.depth * Math.exp(-((d / (v.w * 0.62)) ** 2)) * smoothstep(-10, 30, u);
      mouth = Math.max(mouth, Math.exp(-(((i - v.cx) / 24) ** 2)));
    }
    const base = SEA_H + 1.5 + u * 0.21;
    const cliff = 11 * smoothstep(0, 9, u) * (1 - mouth);
    const hills = (fbm(noise, i * 0.011, j * 0.011, 4) - 0.5) * 30 * smoothstep(10, 80, u);
    return base + cliff + hills - carve;
  }
  // anchor: the trattoria piazza is level 0, the shore stays at sea level
  const B0 = rawHeight(DOOR_I, sqMidJ);
  const uDoor = coastJ(DOOR_I) - sqMidJ;
  for (let j = 0; j < GD; j++)
    for (let i = 0; i < GW; i++) {
      const id = gidx(i, j);
      const u = coastJ(i) - j;
      let b = rawHeight(i, j);
      if (u >= 0) {
        b -= B0 * Math.min(1, u / uDoor);
        const dp = Math.hypot(i - DOOR_I, (j - sqMidJ) * 0.9);
        b += (0 - b) * (1 - smoothstep(18, 52, dp)); // flatten around the piazza
        b = Math.max(SEA_H + 1, Math.min(118, b));
      }
      B[id] = b;
    }

  // ---- base cell types / zones ----
  const inVillage = (i, j) => {
    for (const v of villages) {
      if (j < v.top) continue;
      const w = v.w * (0.75 + noise(i * 0.05 + v.salt, j * 0.05) * 0.5);
      if (Math.abs(i - cxAt(v, j)) < w) return v;
    }
    return null;
  };
  for (let j = 0; j < GD; j++)
    for (let i = 0; i < GW; i++) {
      const id = gidx(i, j);
      if (grid.type[id] === T_BUILDING) continue; // the trattoria
      const u = coastJ(i) - j;
      if (u < 0) { grid.type[id] = T_WATER; grid.zone[id] = Z_SEA; grid.blocked[id] = 1; continue; }
      if (u < 6 + noise(i * 0.2, 4.4) * 4) { grid.type[id] = T_ROCK; grid.zone[id] = Z_BEACH; continue; }
      grid.zone[id] = inVillage(i, j) ? Z_TOWN : Z_RURAL;
    }

  // ---- roads ----
  const roads = []; // { pts: [[i, j], ...], w }
  function stamp(ci, cj, w) {
    const r = w / 2;
    for (let j = Math.floor(cj - r); j <= Math.ceil(cj + r); j++)
      for (let i = Math.floor(ci - r); i <= Math.ceil(ci + r); i++) {
        if (!inGrid(i, j) || Math.hypot(i + 0.5 - ci, j + 0.5 - cj) > r) continue;
        if (i < EDGE || j < EDGE || i >= GW - EDGE || j >= GD - EDGE) continue;
        const id = gidx(i, j);
        const t = grid.type[id];
        if (t === T_BUILDING || t === T_WATER) continue;
        road[id] = 1;
        if (grid.zone[id] === Z_SQUARE) continue;
        grid.type[id] = grid.zone[id] === Z_TOWN || t === T_ROCK ? T_COBBLE : T_PATH;
      }
  }
  // Polyline through control points (cells), stamped every half cell.
  function addRoad(ctrl, w) {
    const pts = [];
    for (let n = 0; n < ctrl.length - 1; n++) {
      const [a, b] = ctrl[n], [c, d] = ctrl[n + 1];
      const len = Math.hypot(c - a, d - b);
      for (let s = 0; s < len; s += 0.5) {
        const ci = a + ((c - a) * s) / len, cj = b + ((d - b) * s) / len;
        stamp(ci, cj, w);
        if (Math.round(s * 2) % 4 === 0) pts.push([ci, cj]);
      }
    }
    stamp(...ctrl[ctrl.length - 1], w);
    roads.push({ pts, w });
    return pts;
  }
  const wig = (salt, s, amp) => (noise(s * 0.04 + salt, salt * 1.3) - 0.5) * amp;

  // piazza in front of the trattoria (level 0) + cobbled apron around the building
  const sq = { i0: DOOR_I - 15, i1: DOOR_I + 15, j0: FRONT_J, j1: FRONT_J + 22 };
  for (let j = sq.j0; j < sq.j1; j++)
    for (let i = sq.i0; i < sq.i1; i++) {
      const cornerCut = Math.min(i - sq.i0, sq.i1 - 1 - i) + Math.min(j - sq.j0 + 4, sq.j1 - 1 - j);
      if (cornerCut < 2) continue;
      const id = gidx(i, j);
      grid.type[id] = T_COBBLE; grid.zone[id] = Z_SQUARE; road[id] = 1; pinned[id] = 1; B[id] = 0;
    }
  const bdist = (i, j) => Math.max(BX0 - (i + 0.5), i + 0.5 - (BX0 + BW), BZ0 - (j + 0.5), j + 0.5 - (BZ0 + BD), 0);
  for (let j = BZ0 - 4; j < FRONT_J + 2; j++)
    for (let i = BX0 - 4; i < BX0 + BW + 4; i++) {
      const id = gidx(i, j);
      if (!inGrid(i, j) || grid.type[id] === T_BUILDING || bdist(i, j) > 3) continue;
      grid.type[id] = T_COBBLE; grid.zone[id] = Z_SQUARE; road[id] = 1; pinned[id] = 1; B[id] = 0;
    }

  // harbours: a small cobbled quay at each village mouth, just above the sea
  const harbours = [];
  for (const v of villages) {
    const hj = coastJ(v.cx) - 3, R = v === mainV ? 12 : 8;
    for (let j = Math.floor(hj - R); j <= hj + R; j++)
      for (let i = Math.floor(v.cx - R * 1.3); i <= v.cx + R * 1.3; i++) {
        if (!inGrid(i, j) || Math.hypot((i - v.cx) / 1.3, j - hj) > R) continue;
        const id = gidx(i, j);
        if (grid.type[id] === T_WATER || grid.type[id] === T_BUILDING) continue;
        grid.type[id] = T_COBBLE; grid.zone[id] = Z_BEACH; road[id] = 1; pinned[id] = 1; B[id] = SEA_H + 2;
      }
    harbours.push({ v, i: v.cx, j: hj });
  }

  // main street: harbour -> piazza, and from beside the trattoria up to the church
  const mainDown = [];
  for (let j = sq.j1 - 1; j < coastJ(mainV.cx) - 2; j += 4) mainDown.push([j < sq.j1 + 20 ? DOOR_I + (cxAt(mainV, j) - DOOR_I) * smoothstep(sq.j1, sq.j1 + 20, j) : cxAt(mainV, j), j]);
  addRoad(mainDown, 5);
  const upI = BX0 + BW + 5;
  const mainUp = [[upI, sq.j0 + 3]];
  for (let j = BZ0 - 4; j > mainV.top; j -= 4) mainUp.push([upI + (cxAt(mainV, j) + 8 - upI) * smoothstep(BZ0, BZ0 - 30, j), j]);
  addRoad(mainUp, 4);
  const churchSpot = mainUp[mainUp.length - 1];
  // hamlet streets
  for (const v of [westV, eastV]) {
    const pts = [];
    for (let j = coastJ(v.cx) - 2; j > v.top + 4; j -= 4) pts.push([cxAt(v, j), j]);
    addRoad(pts, 4);
  }
  // contour lanes across each village
  const lanesFor = (v, js) => {
    for (const [n, j] of js.entries()) {
      const pts = [];
      const half = v.w * 0.85;
      for (let i = cxAt(v, j) - half; i <= cxAt(v, j) + half; i += 4) pts.push([i, j + wig(v.salt + n * 7, i, 10)]);
      addRoad(pts, 3);
    }
  };
  lanesFor(mainV, [sq.j1 + 28, sq.j1 + 60, sq.j1 + 92, BZ0 - 26, BZ0 - 62]);
  for (const v of [westV, eastV]) { const c = coastJ(v.cx); lanesFor(v, [c - 30, c - 62, c - 95]); }
  // the cliff path between the villages (Via dell'Amore style)
  {
    const pts = [];
    for (let i = westV.cx; i <= eastV.cx; i += 4) pts.push([i, coastJ(i) - 15 + wig(3.3, i, 8)]);
    addRoad(pts, 3);
  }
  // the ridge trail along the top of the hill, linking the village tops
  {
    const pts = [[westV.cx, westV.top + 2]];
    for (let i = westV.cx + 10; i < eastV.cx - 10; i += 6) {
      const near = villages.slice().sort((a, b) => Math.abs(i - a.cx) - Math.abs(i - b.cx))[0];
      const j = Math.min(near.top, mainV.top + 30) - 12 + wig(7.7, i, 30);
      pts.push([i, Math.max(EDGE + 8, j)]);
    }
    pts.push([eastV.cx, eastV.top + 2]);
    addRoad(pts, 3);
  }
  // switchback paths through the vineyards between the villages
  for (const [a, b] of [[westV, mainV], [mainV, eastV]]) {
    for (let n = 0; n < 2; n++) {
      const i0 = a.cx + (b.cx - a.cx) * (0.3 + n * 0.4) + rng.int(-10, 10);
      const jBot = coastJ(i0) - 15, jTop = Math.min(a.top, b.top) - 10;
      const pts = [];
      let dir = 1;
      for (let j = jBot; j > jTop; j -= 16) { pts.push([i0 + dir * 9, j]); dir = -dir; }
      if (pts.length > 1) addRoad(pts, 2.5);
    }
  }

  // ---- heights ----
  const H = grid.h;
  const roadCells = [];
  for (let id = 0; id < N; id++) if (road[id]) roadCells.push(id);
  // off-road: villages follow the slope; countryside is terraced in 3-level steps
  for (let id = 0; id < N; id++) {
    if (road[id]) continue;
    const t = grid.type[id];
    if (t === T_WATER) { H[id] = Math.round(B[id]); continue; }
    if (t === T_BUILDING) { H[id] = 0; continue; }
    if (grid.zone[id] === Z_RURAL) H[id] = Math.max(SEA_H + 1, 3 * Math.round(B[id] / 3));
    else H[id] = Math.round(B[id]);
  }
  for (const id of roadCells) H[id] = Math.round(B[id]);
  smoothRoads(H, road, pinned, roadCells);

  // ---- vineyards (and some lemon groves) on rural terraces ----
  for (let j = EDGE; j < GD - EDGE; j++)
    for (let i = EDGE; i < GW - EDGE; i++) {
      const id = gidx(i, j);
      if (grid.type[id] !== T_GRASS || grid.zone[id] !== Z_RURAL) continue;
      const u = coastJ(i) - j;
      if (u < 14) continue;
      const n = noise(i * 0.035 + 50, j * 0.035);
      if (n > 0.5) { grid.type[id] = T_FIELD; grid.aux[id] = CROP_VINE; }
      else if (n < 0.16 && u < 160) { grid.type[id] = T_FIELD; grid.aux[id] = CROP_LEMON; }
    }

  // ---- houses: packed tower houses facing the nearest street (preferably downhill, to the sea) ----
  const houses = [];
  const nearRoad = (i, j, di, dj, maxD) => {
    for (let d = 1; d <= maxD; d++) {
      const a = i + di * d, b = j + dj * d;
      if (!inGrid(a, b)) return null;
      const id = gidx(a, b);
      if (road[id]) return d;
      if (grid.type[id] === T_BUILDING || grid.type[id] === T_WATER) return null;
    }
    return null;
  };
  function tryHouse(v, w, d, farm) {
    let i0, j0;
    if (farm) { i0 = rng.int(EDGE + 4, GW - EDGE - 4 - w); j0 = rng.int(EDGE + 4, GD - EDGE - 4 - d); }
    else {
      j0 = rng.int(Math.max(EDGE + 2, v.top), Math.floor(coastJ(v.cx)) - 8);
      i0 = Math.round(cxAt(v, j0) + (rng.next() + rng.next() - 1) * v.w * 1.1 - w / 2);
    }
    let lo = 1e9, hi = -1e9, sum = 0;
    for (let j = j0 - 1; j <= j0 + d; j++)
      for (let i = i0 - 1; i <= i0 + w; i++) {
        if (!inGrid(i, j) || i < EDGE + 1 || j < EDGE + 1 || i >= GW - EDGE - 1 || j >= GD - EDGE - 1) return null;
        const id = gidx(i, j);
        const inside = i >= i0 && i < i0 + w && j >= j0 && j < j0 + d;
        const t = grid.type[id];
        if (t === T_BUILDING || t === T_WATER) return null; // one-cell alleys between houses
        if (!inside) continue;
        if (road[id] || t === T_ROCK) return null;
        if (farm ? grid.zone[id] !== Z_RURAL : grid.zone[id] !== Z_TOWN) return null;
        lo = Math.min(lo, B[id]); hi = Math.max(hi, B[id]); sum += B[id];
      }
    if (hi - lo > (farm ? 6 : 10)) return null;
    const ci = Math.floor(i0 + w / 2), cj = Math.floor(j0 + d / 2);
    let best = null;
    for (const [dir, si, sj, di, dj] of [['s', ci, j0 + d - 1, 0, 1], ['e', i0 + w - 1, cj, 1, 0], ['w', i0, cj, -1, 0], ['n', ci, j0, 0, -1]]) {
      const r = nearRoad(si, sj, di, dj, farm ? 20 : 4);
      if (r == null) continue;
      const score = r + { s: 0, e: 2, w: 2, n: 5 }[dir];
      if (!best || score < best.score) best = { dir, score };
    }
    if (!best) return null;
    const pad = Math.round(sum / (w * d));
    const h = { i0, j0, w, d, front: best.dir, farm, base: pad };
    for (let j = j0; j < j0 + d; j++)
      for (let i = i0; i < i0 + w; i++) {
        const id = gidx(i, j);
        grid.type[id] = T_BUILDING; grid.blocked[id] = 1; H[id] = pad;
      }
    // door position (outside, in front of the door) in world coordinates
    const rot = h.front === 'e' || h.front === 'w';
    const W = rot ? h.d : h.w, D = rot ? h.w : h.d;
    const [a, , c] = frame({ ...h, w: W, d: D })(Math.floor(W / 2), 0, D + 1, 0, 0, 0);
    h.door = new THREE.Vector3(toX(a), pad * S, toZ(c));
    h.village = v ? v.name : 'farm';
    houses.push(h);
    return h;
  }
  // church above the main village, at the top of the main street
  let church = null;
  {
    const [ci, cj] = churchSpot.map(Math.round);
    for (let t = 0; t < 600 && !church; t++) {
      const r = 4 + t * 0.06;
      const i0 = ci + Math.round(rng.range(-r, r)) - 6, j0 = cj - 18 + Math.round(rng.range(-r, r));
      let ok = true, sum = 0;
      for (let j = j0; ok && j < j0 + 16; j++)
        for (let i = i0; i < i0 + 16; i++) {
          if (!inGrid(i, j) || road[gidx(i, j)] || grid.type[gidx(i, j)] === T_BUILDING) { ok = false; break; }
          if (i < i0 + 12) sum += B[gidx(i, j)];
        }
      if (!ok) continue;
      let lo = 1e9, hi = -1e9;
      for (let j = j0; j < j0 + 16; j++) for (let i = i0; i < i0 + 16; i++) { lo = Math.min(lo, B[gidx(i, j)]); hi = Math.max(hi, B[gidx(i, j)]); }
      if (hi - lo > 12) continue;
      const pad = Math.round(sum / 192);
      for (let j = j0; j < j0 + 16; j++)
        for (let i = i0; i < i0 + 12; i++) { const id = gidx(i, j); grid.type[id] = T_BUILDING; grid.blocked[id] = 1; H[id] = pad; }
      for (let j = j0 + 1; j < j0 + 5; j++)
        for (let i = i0 + 12; i < i0 + 16; i++) { const id = gidx(i, j); grid.type[id] = T_BUILDING; grid.blocked[id] = 1; H[id] = pad; }
      church = { i0, j0, w: 12, d: 16, base: pad };
    }
  }
  const quota = { main: 190, west: 55, east: 55 };
  for (const v of villages) {
    let n = 0;
    for (let t = 0; t < 30000 && n < quota[v.name]; t++) if (tryHouse(v, rng.int(6, 10), rng.int(6, 9), false)) n++;
  }
  for (let t = 0, f = 0; t < 6000 && f < 3; t++) if (tryHouse(null, rng.int(10, 13), rng.int(8, 10), true)) f++;

  // pier from the main harbour into the sea
  let pier = null;
  {
    const hb = harbours[0];
    const i = Math.round(hb.i) + 6, cells = [];
    for (let j = Math.round(hb.j); j < GD - EDGE - 1 && cells.length < 3 * 26; j++) {
      for (let o = 0; o <= 2; o++) {
        const id = gidx(i + o, j);
        if (grid.type[id] === T_WATER || grid.type[id] === T_ROCK) {
          grid.type[id] = T_PIER; grid.blocked[id] = 0; H[id] = SEA_H + 2; cells.push([i + o, j]);
        }
      }
    }
    pier = { cells, end: cells[cells.length - 2] };
  }

  // distance to anything that isn't plain countryside (for tree placement)
  const dist = grid.flatDist;
  dist.fill(255);
  const q = [];
  for (let id = 0; id < N; id++) if (!(grid.type[id] === T_GRASS && grid.zone[id] === Z_RURAL)) { dist[id] = 0; q.push(id); }
  for (let h = 0; h < q.length; h++) {
    const id = q[h], i = id % GW, j = (id / GW) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj;
      if (!inGrid(ni, nj)) continue;
      const nid = gidx(ni, nj);
      if (dist[nid] > dist[id] + 1) { dist[nid] = dist[id] + 1; q.push(nid); }
    }
  }

  return { noise, seaDir: 'south', square: sq, roads, road, houses, church, harbours, pier, villages, coastJ, mainUp };
}

// Make every road cell differ from its 8 road neighbours by at most 1 level, keeping pinned cells:
// first lower (the largest 1-Lipschitz function below), then raise from the result.
function smoothRoads(H, road, pinned, cells) {
  const OFF = 64, NB = 256;
  const nb = [-1, 1, -GW, GW, -GW - 1, -GW + 1, GW - 1, GW + 1];
  const run = (lower) => {
    const buckets = Array.from({ length: NB }, () => []);
    for (const id of cells) buckets[H[id] + OFF].push(id);
    const order = lower ? [...Array(NB).keys()] : [...Array(NB).keys()].reverse();
    for (const b of order) {
      const list = buckets[b];
      for (let n = 0; n < list.length; n++) {
        const id = list[n];
        if (H[id] + OFF !== b) continue; // stale entry
        const v = H[id];
        for (const o of nb) {
          const m = id + o;
          if (m < 0 || m >= GW * GD || !road[m] || pinned[m]) continue;
          if (lower ? H[m] > v + 1 : H[m] < v - 1) {
            H[m] = lower ? v + 1 : v - 1;
            buckets[H[m] + OFF].push(m);
          }
        }
      }
    }
  };
  run(true);
  run(false);
}

// ---------------------------------------------------------------------------------------
// Ground voxels: one top voxel per cell (or detail), plus retaining walls / terrace walls / cliffs
// down to the lowest neighbour, built from 2-level stone boxes.
export function buildTownGround(grid, rng, set, noise) {
  const grass = ['#86a94e', '#5f8c3e', '#a6a85a'];
  const g0 = new THREE.Color(grass[0]), g1 = new THREE.Color(grass[1]), g2 = new THREE.Color(grass[2]);
  const base = new THREE.Color();
  const H = grid.h;
  const wallCol = (type, k) => {
    if (type === T_ROCK) return shade(k % 4 < 2 ? '#7a746c' : '#6a655f', rng, 0.06);
    if (type === T_BUILDING) return shade('#9c9384', rng, 0.05);
    return shade(rng.chance(0.5) ? '#a89f8e' : '#958c7c', rng, 0.07, 0.03); // dry-stone wall
  };
  for (let j = 0; j < GD; j++)
    for (let i = 0; i < GW; i++) {
      const id = gidx(i, j);
      const type = grid.type[id];
      const h = H[id];
      if (type === T_WATER) {
        if (h > SEA_H - 6) set.vox(i, h - 1, j, shade('#a8946a', rng, 0.05).multiplyScalar(0.8));
        continue;
      }
      // walls down to the lowest neighbour (map edge: down to the sea)
      let m = h;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        m = Math.min(m, inGrid(a, b) ? H[gidx(a, b)] : SEA_H - 2);
      }
      for (let k = Math.max(m, SEA_H - 3); k < h - 1; k += 2) {
        const top = Math.min(h - 1, k + 2);
        set.box(i, k, j, 1, top - k, 1, wallCol(type, k));
      }
      if (type === T_BUILDING) { set.vox(i, h - 1, j, shade('#8a8274', rng, 0.04)); continue; }

      if (type === T_COBBLE) {
        const square = grid.zone[id] === Z_SQUARE;
        set.box(i, h - 1, j, 1, 0.9, 1, shade('#5d554c', rng, 0.04));
        if (square && rng.chance(0.78)) {
          for (let a = 0; a < 2; a++)
            for (let b = 0; b < 2; b++)
              set.box(i + 0.035 + a * 0.5, h - 0.12, j + 0.035 + b * 0.5, 0.43, 0.15 + rng.next() * 0.05, 0.43, cobble(rng));
        } else {
          set.box(i + 0.04, h - 0.12, j + 0.04, 0.44, 0.15 + rng.next() * 0.05, 0.92, cobble(rng));
          set.box(i + 0.52, h - 0.12, j + 0.04, 0.44, 0.15 + rng.next() * 0.05, 0.92, cobble(rng));
        }
      } else if (type === T_PATH) {
        set.vox(i, h - 1, j, shade(rng.chance(0.5) ? '#b89566' : '#a9865a', rng, 0.06, 0.04));
        if (rng.chance(0.06)) set.box(i + rng.range(0.1, 0.6), h, j + rng.range(0.1, 0.6), 0.3, 0.08, 0.25, shade('#9c968c', rng, 0.08));
      } else if (type === T_ROCK) {
        set.vox(i, h - 1, j, shade(rng.chance(0.5) ? '#8a847a' : '#7a746c', rng, 0.08, 0.03));
        if (rng.chance(0.08)) set.box(i + rng.range(0, 0.4), h, j + rng.range(0, 0.4), rng.range(0.4, 0.9), rng.range(0.3, 0.8), rng.range(0.4, 0.9), shade('#6f6a62', rng, 0.08));
      } else if (type === T_PIER) {
        set.box(i, h - 0.35, j, 1, 0.35, 1, shade(rng.chance(0.5) ? '#9a7048' : '#8a6140', rng, 0.05));
        if ((i + j) % 4 === 0) set.box(i + 0.35, SEA_H - 3, j + 0.35, 0.3, h - SEA_H + 2.65, 0.3, '#5a4030');
      } else if (type === T_FIELD) {
        buildFieldCell(set, rng, i, j, h, grid.aux[id]);
      } else {
        const t = noise(i * 0.09 + 40, j * 0.09 - 12);
        base.copy(g0).lerp(g1, smoothstep(0.3, 0.75, t));
        if (noise(i * 0.2 - 7, j * 0.2 + 3) > 0.78) base.lerp(g2, 0.6);
        set.vox(i, h - 1, j, shade(base, rng, 0.05, 0.04, 0.02));
        if (rng.chance(0.03)) set.box(i + rng.range(0.15, 0.6), h, j + rng.range(0.15, 0.6), 0.22, rng.range(0.2, 0.4), 0.22, shade(base.clone().multiplyScalar(0.85), rng, 0.05));
      }
    }
}

function buildFieldCell(set, rng, i, j, h, crop) {
  set.vox(i, h - 1, j, shade(j % 2 ? '#6e4d33' : '#7a5639', rng, 0.05));
  if (crop === CROP_VINE) {
    if (j % 3 !== 0) return; // rows with walkable gaps
    if (i % 5 === 0) set.box(i + 0.4, h, j + 0.4, 0.2, 1.8, 0.2, '#6b4a30');
    set.box(i, h + 0.5, j + 0.2, 1, 1.0, 0.6, shade('#4f7f34', rng, 0.08, 0.05));
    if (rng.chance(0.35)) set.box(i + rng.range(0.1, 0.7), h + 0.45, j + 0.15, 0.2, 0.3, 0.18, shade(rng.chance(0.5) ? '#5b2a4a' : '#c9c25a', rng, 0.06));
  } else if (crop === CROP_LEMON) {
    if ((i % 4) || (j % 4)) { if (rng.chance(0.05)) set.box(i + 0.3, h, j + 0.3, 0.3, 0.3, 0.3, '#5a8a3a'); return; }
    set.box(i + 0.35, h, j + 0.35, 0.3, 1.4, 0.3, '#6a4a30');
    set.box(i - 0.4, h + 1.3, j - 0.4, 1.8, 1.3, 1.8, shade('#3f7a3a', rng, 0.06));
    for (let n = 0; n < 4; n++) set.box(i - 0.3 + rng.range(0, 1.4), h + 1.2 + rng.range(0, 1.2), j - 0.45, 0.25, 0.25, 0.2, '#f2d23a');
  }
}

// ---------------------------------------------------------------------------------------
// Buildings, decoration, trees, and the places people (and the player) use.
export function placeTown(grid, rng, sets, layout, info) {
  const { stat, lampGlow, winGlow } = sets;
  const streetLamps = [];
  const H = (i, j) => grid.h[gidx(i, j)];
  const free = (i, j) => inGrid(i, j) && !grid.blocked[gidx(i, j)];
  const block = (i, j) => { if (inGrid(i, j)) grid.blocked[gidx(i, j)] = 1; };
  const W = (i, j, h = H(Math.floor(i), Math.floor(j))) => new THREE.Vector3(toX(i + 0.5), h * S, toZ(j + 0.5));
  info.npcSpots = {};
  info.pois = []; // things to do: { kind, pos, look?, vendor? }
  info.homes = [];
  const poi = (kind, pos, extra = {}) => info.pois.push({ kind, pos, ...extra });

  // ---- houses (one is the hotel) ----
  const sqI = (layout.square.i0 + layout.square.i1) / 2, sqJ = layout.square.j1;
  let hotel = null, bestD = 1e9;
  for (const h of layout.houses) {
    if (h.farm) continue;
    const d = Math.hypot(h.i0 + h.w / 2 - sqI, h.j0 + h.d / 2 - sqJ) + { s: 0, e: 25, w: 25, n: 60 }[h.front];
    if (d < bestD && h.w >= 7 && h.d >= 7) { bestD = d; hotel = h; }
  }
  if (hotel) hotel.hotel = true;
  let bid = 0; // building ids (see occlude.js: a building between camera and player fades out)
  const tag = (id) => { stat.tag = id; winGlow.tag = id; };
  for (const h of layout.houses) {
    tag(++bid);
    const extra = house(lift(stat, h.base), lift(winGlow, h.base), rng, h);
    tag(0);
    if (extra) {
      info.hotel = extra;
      info.npcSpots.sofia = extra.npc;
      for (const [i, j] of extra.blockCells) block(i, j);
    } else info.homes.push(h.door);
  }
  if (layout.church) { tag(++bid); church(stat, winGlow, rng, layout.church, info, poi); tag(0); }

  // ---- piazza: fountain, benches, stalls, planters ----
  const sq = layout.square;
  const fi = Math.floor((sq.i0 + sq.i1) / 2), fj = Math.floor((sq.j0 + sq.j1) / 2) + 2;
  fountain(stat, rng, fi, fj);
  for (let j = fj - 3; j <= fj + 3; j++) for (let i = fi - 3; i <= fi + 3; i++) if (Math.hypot(i + 0.5 - fi, j + 0.5 - fj) < 3.4) block(i, j);
  info.fountain = new THREE.Vector3(toX(fi), 0, toZ(fj));
  poi('fountain', new THREE.Vector3(toX(fi), 0, toZ(fj + 4.2)), { look: info.fountain });
  for (const [bi, bj, rot, flip] of [[fi - 7, fj - 1, 1, false], [fi + 6, fj - 1, 1, true], [fi - 1, fj + 6, 0, true]]) {
    bench(stat, rng, bi, bj, rot, flip);
    if (rot) { block(bi, bj); block(bi, bj + 1); block(bi, bj + 2); } else { block(bi, bj); block(bi + 1, bj); block(bi + 2, bj); }
    const front = rot ? W(bi + (flip ? -1 : 1), bj + 1, 0) : W(bi + 1, bj + (flip ? -1 : 1), 0);
    // seat: on the bench, facing away from the backrest; `along` = direction of the seat's length
    const seat = rot ? W(bi + (flip ? 0.1 : -0.1), bj + 1, 0) : W(bi + 1, bj + (flip ? 0.1 : -0.1), 0);
    const yaw = rot ? (flip ? -Math.PI / 2 : Math.PI / 2) : (flip ? Math.PI : 0);
    poi('bench', front, { look: info.fountain, seat, yaw, along: rot ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0) });
  }
  info.stalls = [];
  for (const [si, sj, who] of [[sq.i0 + 3, sq.j0 + 6, 'giuseppe'], [sq.i1 - 8, sq.j0 + 6, 'anna']]) {
    stall(stat, rng, si, sj, who === 'anna' ? 'bread' : 'fruit');
    for (let j = sj; j < sj + 3; j++) for (let i = si; i < si + 5; i++) block(i, j);
    const front = new THREE.Vector3(toX(si + 2.5), 0, toZ(sj + 4));
    info.stalls.push(front);
    info.npcSpots[who] = { pos: new THREE.Vector3(toX(si + 2.5), 0, toZ(sj + 0.6)), yaw: 0 };
    poi('stall', front, { vendor: who });
  }
  for (const [pi, pj] of [[sq.i0 + 2, sq.j0 + 2], [sq.i1 - 4, sq.j0 + 2], [sq.i0 + 9, sq.j1 - 3], [sq.i1 - 11, sq.j1 - 3]]) {
    if (!free(pi, pj) || !free(pi + 1, pj + 1)) continue;
    planter(stat, rng, pi, pj);
    block(pi, pj); block(pi + 1, pj); block(pi, pj + 1); block(pi + 1, pj + 1);
  }

  // ---- street lamps along village streets ----
  const lampCells = [];
  const farFrom = (list, i, j, d) => list.every(([a, b]) => (a - i) ** 2 + (b - j) ** 2 >= d * d);
  for (const r of layout.roads) {
    const pts = r.pts;
    for (let n = 3; n < pts.length - 1; n += 5) {
      const [ci, cj] = pts[n], [ni, nj] = pts[n + 1];
      const dx = ni - ci, dz = nj - cj, l = Math.hypot(dx, dz) || 1;
      const side = n % 10 < 5 ? 1 : -1;
      const off = r.w / 2 - 0.6;
      const i = Math.floor(ci + (-dz / l) * off * side), j = Math.floor(cj + (dx / l) * off * side);
      if (!inGrid(i, j) || !free(i, j) || !layout.road[gidx(i, j)]) continue;
      if (grid.zone[gidx(i, j)] === Z_RURAL || r.w < 3) continue;
      if (!farFrom(lampCells, i, j, 13)) continue;
      lampCells.push([i, j]);
      streetLamps.push(streetLamp(stat, lampGlow, rng, i, j, H(i, j)));
      block(i, j);
    }
  }
  for (const [i, j] of [[sq.i0 + 1, sq.j0 + 6], [sq.i1 - 2, sq.j0 + 6], [sq.i0 + 1, sq.j1 - 2], [sq.i1 - 2, sq.j1 - 2]]) {
    if (!free(i, j) || !farFrom(lampCells, i, j, 4)) continue;
    lampCells.push([i, j]);
    streetLamps.push(streetLamp(stat, lampGlow, rng, i, j, 0));
    block(i, j);
  }

  // ---- harbours: boats pulled up on the quay, boats in the water, Luca's kiosk ----
  layout.harbours.forEach((hb, n) => {
    const hk = H(Math.round(hb.i), Math.round(hb.j));
    if (n === 0) {
      for (let t = 0; t < 300; t++) {
        const i0 = Math.round(hb.i) + rng.int(-14, 8), j0 = Math.round(hb.j) + rng.int(-9, 0);
        let ok = true;
        for (let j = j0 - 1; ok && j < j0 + 5; j++) for (let i = i0 - 1; i < i0 + 6; i++) if (!free(i, j) || !layout.road[gidx(i, j)] || H(i, j) !== hk) { ok = false; break; }
        if (!ok) continue;
        kiosk(lift(stat, hk), lift(lampGlow, hk), rng, i0, j0);
        for (let j = j0; j < j0 + 3; j++) for (let i = i0; i < i0 + 5; i++) block(i, j);
        info.npcSpots.luca = { pos: W(i0 + 2, j0 + 0.6, hk), yaw: 0 };
        info.kiosk = W(i0 + 2, j0 + 3.5, hk);
        poi('stall', info.kiosk, { vendor: 'luca' });
        break;
      }
      poi('harbour', W(Math.round(hb.i), Math.round(hb.j) + 2, hk));
    }
    const nBoats = n === 0 ? 4 : 2;
    for (let b = 0, t = 0; b < nBoats && t < 60; t++) {
      const i = Math.round(hb.i) + rng.int(-12, 6), j = Math.round(hb.j) + rng.int(-6, 2);
      let ok = true;
      for (let a = -1; ok && a < 9; a++) for (let c = -1; c < 4; c++) if (!free(i + a, j + c) || !layout.road[gidx(i + a, j + c)] || H(i + a, j + c) !== hk) { ok = false; break; }
      if (!ok) continue;
      boat(lift(stat, hk + 1), rng, i, j, true);
      for (let a = 0; a < 8; a++) for (let c = 0; c < 3; c++) block(i + a, j + c);
      b++;
    }
    for (let b = 0; b < 3; b++) {
      const i = Math.round(hb.i) + rng.int(-20, 14), j = Math.round(hb.j) + rng.int(12, 26);
      if (inGrid(i + 8, j + 3) && grid.type[gidx(i, j)] === T_WATER && grid.type[gidx(i + 8, j + 3)] === T_WATER) boat(lift(stat, SEA_H + 1), rng, i, j, true);
    }
  });
  if (layout.pier?.end) {
    const [pi, pj] = layout.pier.end;
    poi('fish', W(pi, pj), { look: W(pi, pj + 6) });
  }

  // ---- viewpoints on the cliff path and the ridge trail ----
  for (const r of layout.roads.filter((x) => x.pts.length > 60)) {
    for (const f of [0.2, 0.5, 0.8]) {
      const [ci, cj] = r.pts[Math.floor(r.pts.length * f)].map(Math.round);
      if (!free(ci, cj) || grid.zone[gidx(ci, cj)] !== Z_RURAL) continue;
      poi('view', W(ci, cj), { look: W(ci, cj + 30) });
    }
  }

  // ---- props near houses: barrels, crates, potted plants ----
  for (const h of layout.houses) {
    const n = rng.int(0, 2);
    for (let t = 0, placed = 0; t < 14 && placed < n; t++) {
      const side = rng.int(0, 3);
      const i = side === 0 ? h.i0 - 1 : side === 1 ? h.i0 + h.w : h.i0 + rng.int(0, h.w - 1);
      const j = side === 2 ? h.j0 - 1 : side === 3 ? h.j0 + h.d : h.j0 + rng.int(0, h.d - 1);
      if (!free(i, j) || H(i, j) !== h.base || layout.road[gidx(i, j)]) continue;
      const r = rng.next(), s = lift(stat, H(i, j));
      if (r < 0.3) barrel(s, rng, i, j, '#8a5a36');
      else if (r < 0.55) crate(s, rng, i, j, rng.chance(0.3));
      else pottedPlant(s, rng, i, j);
      block(i, j);
      placed++;
    }
  }

  // ---- trees: olives and umbrella pines in the countryside, cypresses, few in villages ----
  const trees = [];
  for (let t = 0; t < 30000 && trees.length < 520; t++) {
    const i = rng.int(EDGE, GW - EDGE - 1), j = rng.int(EDGE, GD - EDGE - 1);
    const id = gidx(i, j);
    if (grid.type[id] !== T_GRASS || grid.blocked[id]) continue;
    const town = grid.zone[id] === Z_TOWN;
    if (town && !rng.chance(0.15)) continue;
    if (grid.flatDist[id] < (town ? 1 : 2) && !town) continue;
    const coastal = layout.coastJ(i) - j < 45;
    const k = rng.next();
    const type = coastal ? (k < 0.55 ? 'pine' : 'olive') : town ? 'cypress' : k < 0.25 ? 'cypress' : k < 0.45 ? 'pine' : 'olive';
    if (!farFrom(trees, i, j, type === 'cypress' ? 4 : 7)) continue;
    trees.push([i, j]);
    const h = H(i, j);
    if (type === 'cypress') cypress(stat, rng, i, j, h);
    else if (type === 'pine') umbrellaPine(stat, rng, i, j, h);
    else olive(stat, rng, i, j, h);
    grid.blocked[id] = 1;
  }
  const bushes = [];
  for (let t = 0; t < 12000 && bushes.length < 300; t++) {
    const i = rng.int(EDGE, GW - EDGE - 1), j = rng.int(EDGE, GD - EDGE - 1);
    const id = gidx(i, j);
    if ((grid.type[id] !== T_GRASS && grid.type[id] !== T_ROCK) || grid.blocked[id]) continue;
    if (!farFrom(bushes, i, j, 4) || !farFrom(trees, i, j, 2)) continue;
    bushes.push([i, j]);
    if (grid.type[id] === T_ROCK) agave(stat, rng, i, j, H(i, j));
    else bush(stat, rng, i, j, H(i, j));
    grid.blocked[id] = 1;
  }
  const FLOWERS = ['#d8342b', '#f2c230', '#f4f1e8', '#9a7bd0', '#ef8a2e', '#e8508a', '#c03a8a'];
  for (let p = 0, tries = 0; p < 160 && tries < 5000; tries++) {
    const ci = rng.int(EDGE, GW - EDGE - 1), cj = rng.int(EDGE, GD - EDGE - 1);
    if (grid.type[gidx(ci, cj)] !== T_GRASS) continue;
    p++;
    const col = rng.pick(FLOWERS);
    for (let f = 0, n = rng.int(4, 10); f < n; f++) {
      const i = ci + rng.int(-2, 2), j = cj + rng.int(-2, 2);
      if (!inGrid(i, j) || grid.type[gidx(i, j)] !== T_GRASS || grid.blocked[gidx(i, j)]) continue;
      const fx = i + rng.range(0.15, 0.7), fz = j + rng.range(0.15, 0.7), h = H(i, j);
      const stem = rng.range(0.25, 0.5);
      stat.box(fx + 0.06, h, fz + 0.06, 0.07, stem, 0.07, shade('#4d7d34', rng, 0.06));
      stat.box(fx, h + stem, fz, 0.2, 0.16, 0.2, shade(col, rng, 0.06, 0.05));
    }
  }
  // grapes to pick in a few vineyards, next to a path
  for (let t = 0, n = 0; t < 20000 && n < 12; t++) {
    const i = rng.int(EDGE, GW - EDGE - 1), j = rng.int(EDGE, GD - EDGE - 1);
    const id = gidx(i, j);
    if (grid.type[id] !== T_FIELD || grid.aux[id] !== CROP_VINE || j % 3 !== 1 || grid.blocked[id]) continue;
    if (!info.pois.every((p) => p.kind !== 'vines' || p.pos.distanceTo(W(i, j)) > 20)) continue;
    poi('vines', W(i, j), { look: W(i, j - 1) });
    n++;
  }
  // lemon trees to pick from (trees stand on every 4th cell of a lemon grove)
  for (let t = 0, n = 0; t < 30000 && n < 12; t++) {
    const i = rng.int(EDGE, GW - EDGE - 1) & ~3, j = rng.int(EDGE, GD - EDGE - 1) & ~3;
    if (!inGrid(i, j + 1)) continue;
    const id = gidx(i, j), id2 = gidx(i, j + 1);
    if (grid.type[id] !== T_FIELD || grid.aux[id] !== CROP_LEMON || grid.blocked[id2] || grid.h[id2] !== grid.h[id]) continue;
    if (!info.pois.every((p) => p.kind !== 'lemons' || p.pos.distanceTo(W(i, j)) > 14)) continue;
    poi('lemons', W(i, j + 1), { look: W(i, j) });
    n++;
  }

  // ---- townspeople's starting spots ----
  const spotOk = (i, j) => {
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj;
        if (!inGrid(a, b) || !free(a, b)) return false;
        const t = grid.type[gidx(a, b)];
        if (t === T_WATER || t === T_BUILDING || H(a, b) !== H(i, j)) return false;
      }
    return true;
  };
  const place = (who, ti, tj, yaw) => {
    for (let r = 0; r < 14; r++)
      for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
          const i = Math.round(ti) + di, j = Math.round(tj) + dj;
          if (!spotOk(i, j)) continue;
          info.npcSpots[who] = { pos: W(i, j), yaw };
          return;
        }
  };
  place('paolo', fi + 5, fj + 4, -0.8);
  place('giulia', fi - 5, fj + 4, 0.8);
  const hb = layout.harbours[0];
  place('chiara', hb.i - 8, hb.j + 2, 0);
  const farm = layout.houses.find((x) => x.farm);
  if (farm) place('franco', farm.door.x / S + GW / 2, farm.door.z / S + GD / 2 + 1, 0);

  return { streetLamps };
}

// San Lorenzo-style church: striped stone nave with a rose window, gabled roof, and a bell tower.
function church(set, glow, rng, c, info, poi) {
  const s = lift(set, c.base), g = lift(glow, c.base);
  const { i0, j0, w, d } = c;
  const stone = '#d8cfbc', dark = '#a89e8a';
  for (let k = 0; k < 14; k++)
    for (let j = j0; j < j0 + d; j++)
      for (let i = i0; i < i0 + w; i++) {
        const edge = i === i0 || i === i0 + w - 1 || j === j0 || j === j0 + d - 1;
        if (!edge) continue;
        if (j === j0 + d - 1 && i >= i0 + 5 && i <= i0 + 6 && k < 5) continue; // door
        s.vox(i, k, j, shade(k % 3 === 0 ? dark : stone, rng, 0.04));
      }
  s.box(i0 + 1, 0, j0 + 1, w - 2, 0.2, d - 2, '#4a3a2c');
  s.box(i0 + 1, 13.8, j0 + 1, w - 2, 0.2, d - 2, '#4a3a2c');
  s.box(i0 + 4.8, 0, j0 + d - 0.9, 2.4, 5, 0.2, '#5a3a24');
  for (const [x, y] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) g.box(i0 + 5.7 + x * 0.6, 9.5 + y * 0.6, j0 + d - 0.15, 0.6, 0.6, 0.2, '#ffcf7a');
  for (const k0 of [4, 9]) for (const j of [j0 + 3, j0 + 8]) g.box(i0 - 0.05, k0, j, 0.2, 2, 1, '#ffc46a');
  for (let L = 0; L < 6; L++) {
    for (let j = j0 - 0.5; j < j0 + d + 0.5; j += 1) {
      s.box(i0 - 0.5 + L, 14 + L * 0.8, j, 1, 0.8, 1, shade('#6f6a66', rng, 0.06));
      s.box(i0 + w - 0.5 - L, 14 + L * 0.8, j, 1, 0.8, 1, shade('#6f6a66', rng, 0.06));
    }
    s.box(i0 + L + 0.5, 14 + L * 0.8 - 0.8, j0 + d - 1, w - 2 * L - 1, 0.8, 1, shade(stone, rng, 0.04));
  }
  // bell tower at the back corner
  const ti = i0 + w, tj = j0 + 1;
  for (let k = 0; k < 30; k++) {
    const belfry = k >= 23 && k <= 26;
    for (let a = 0; a < 4; a++)
      for (let b = 0; b < 4; b++) {
        const edge = a === 0 || a === 3 || b === 0 || b === 3;
        if (!edge && k > 0) continue;
        if (belfry && edge && (a === 1 || a === 2 || b === 1 || b === 2)) continue;
        s.vox(ti + a, k, tj + b, shade(k % 4 === 0 ? dark : stone, rng, 0.04));
      }
  }
  s.box(ti + 1.1, 24, tj + 1.1, 1.8, 1.8, 1.8, '#b8862f'); // the bell
  for (let L = 0; L < 4; L++) s.box(ti + L * 0.5, 30 + L, tj + L * 0.5, 4 - L, 1, 4 - L, shade('#6f6a66', rng, 0.05));
  const p = (i, j) => new THREE.Vector3(toX(i), c.base * S, toZ(j));
  info.church = p(i0 + w / 2, j0 + d + 1);
  poi('bell', p(i0 + 6, j0 + d + 1.2), { look: p(ti + 2, tj + 2) }); // bell rope by the church door
}

function agave(set, rng, i, j, h) {
  for (let n = 0; n < 6; n++) {
    const a = (n / 6) * Math.PI * 2;
    set.box(i + 0.4 + Math.cos(a) * 0.35, h, j + 0.4 + Math.sin(a) * 0.35, 0.2, rng.range(0.7, 1.2), 0.2, shade('#6f9a8a', rng, 0.06));
  }
  if (rng.chance(0.2)) set.box(i + 0.45, h, j + 0.45, 0.12, 3.2, 0.12, '#8a7a4a');
}

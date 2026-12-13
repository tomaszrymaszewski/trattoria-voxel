// The trattoria: walls, roof, interior, furniture, lamps, sign, awnings.
// Local coords: lx 0..BW-1 (x), lz 0..BD-1 (z); lz = BD-1 is the front wall (facing +z / camera).
import * as THREE from 'three';
import { BW, BD, BX0, BZ0, WALL_H, gidx, shade, toX, toY, toZ, T_BUILDING, S } from './voxels.js';

const DOOR = [10, 11]; // door columns in the front wall
const isDoor = (lx, k) => lx >= DOOR[0] && lx <= DOOR[1] && k <= 4;
// Window openings: [wall, from, to, kFrom, kTo]
const WINDOWS = [
  ['front', 3, 5, 2, 4],
  ['front', 16, 18, 2, 4],
  ['left', 8, 10, 2, 4],
  ['right', 8, 10, 2, 4],
  ['back', 9, 10, 3, 4],
];

function windowAt(lx, lz, k) {
  for (const [wall, a, b, k0, k1] of WINDOWS) {
    if (k < k0 || k > k1) continue;
    if (wall === 'front' && lz === BD - 1 && lx >= a && lx <= b) return true;
    if (wall === 'back' && lz === 0 && lx >= a && lx <= b) return true;
    if (wall === 'left' && lx === 0 && lz >= a && lz <= b) return true;
    if (wall === 'right' && lx === BW - 1 && lz >= a && lz <= b) return true;
  }
  return false;
}
// Frame voxel (lintel/sill/jamb ring) around a window opening.
function windowFrameAt(lx, lz, k) {
  for (const [wall, a, b, k0, k1] of WINDOWS) {
    const along = wall === 'front' || wall === 'back' ? lx : lz;
    const onWall =
      (wall === 'front' && lz === BD - 1) || (wall === 'back' && lz === 0) ||
      (wall === 'left' && lx === 0) || (wall === 'right' && lx === BW - 1);
    if (!onWall) continue;
    if (along >= a - 1 && along <= b + 1 && k >= k0 - 1 && k <= k1 + 1) return true;
  }
  return false;
}

const PLASTERS = ['#f0dcb4', '#ebc98f', '#f2d3a2', '#e9b98c', '#efe2c6'];
const SHUTTERS = ['#3f6b4a', '#2f5f7a', '#5f7f3e', '#7a3b2e', '#4a7f86'];
const ROOFS = ['#ad6448', '#a05c44', '#b4704f'];
const FLOORS = [
  ['#ece2cc', '#a24a33'],
  ['#ebe2cf', '#3a3430'],
  ['#ecdcbc', '#7a5a3c'],
  ['#f1e8d6', '#2f5c74'],
];
const WOODS = ['#8a5a36', '#6e4527', '#a8743f', '#5c3b25', '#94633a'];
const CLOTHS = [
  ['#b8312a', '#e9e1d0'],
  ['#3f7d4a', '#e9e1d0'],
  ['#2f5f9e', '#e9e1d0'],
  ['#b8312a', '#e9e1d0'],
];
const AWNINGS = [
  ['#b8332c', '#f2ead8'],
  ['#2f6b45', '#f2ead8'],
  ['#2d5d8c', '#f2ead8'],
  ['#d08a2a', '#f2ead8'],
  ['#8c2f4a', '#f2ead8'],
];
const BOTTLES = ['#2f5d2a', '#3d6e2e', '#8a4a1c', '#b8862f', '#6d1f22', '#c9d8c0', '#24442a'];
const JARS = ['#c63a2a', '#e2b54a', '#6b8a3a', '#d9cfae', '#a4c0b8', '#8a3a22'];

export function buildTrattoria(grid, rng, sets) {
  const { stat, fade, glow, glowFade } = sets;
  const r = rng;
  const plaster = r.pick(PLASTERS);
  const shutter = r.pick(SHUTTERS);
  const roofBase = r.pick(ROOFS);
  const floor = r.pick(FLOORS);
  const wood = r.pick(WOODS);
  const chairWood = r.chance(0.5) ? wood : r.pick(WOODS);
  const cloth = r.pick(CLOTHS);
  const awning = r.pick(AWNINGS);
  const stone = '#bdb3a0';
  const darkWood = '#4a2f1e';

  const L = (set, lx, k, lz, sx, sy, sz, color, mul) =>
    set.box(BX0 + lx, k, BZ0 + lz, sx, sy, sz, color, mul);
  const block = (lx, lz) => {
    grid.blocked[gidx(BX0 + Math.floor(lx), BZ0 + Math.floor(lz))] = 1;
  };

  // Footprint is flat building ground.
  for (let lz = 0; lz < BD; lz++)
    for (let lx = 0; lx < BW; lx++) {
      const id = gidx(BX0 + lx, BZ0 + lz);
      grid.type[id] = T_BUILDING;
      grid.h[id] = 0;
    }

  // ---- Floor ----------------------------------------------------------------
  for (let lz = 0; lz < BD; lz++)
    for (let lx = 0; lx < BW; lx++) {
      const edge = lx === 0 || lz === 0 || lx === BW - 1 || lz === BD - 1;
      let c;
      if (edge) c = shade(stone, r, 0.06);
      else if (lz <= 4 && lx <= 9) c = shade((lx + lz) % 2 ? '#b8613f' : '#c4704a', r, 0.05);
      else c = shade(floor[(lx + lz) % 2], r, 0.03, 0.02);
      L(stat, lx, -1, lz, 1, 1, 1, c);
    }

  // ---- Walls ----------------------------------------------------------------
  for (let lz = 0; lz < BD; lz++)
    for (let lx = 0; lx < BW; lx++) {
      const perim = lx === 0 || lz === 0 || lx === BW - 1 || lz === BD - 1;
      if (!perim) continue;
      const front = lz === BD - 1;
      const set = front ? fade : stat;
      const corner = (lx === 0 || lx === BW - 1) && (lz === 0 || lz === BD - 1);
      let solid = false;
      for (let k = 0; k < WALL_H; k++) {
        if (front && isDoor(lx, k)) continue;
        if (windowAt(lx, lz, k)) continue;
        solid = true;
        let c;
        const doorFrame = front && (lx === DOOR[0] - 1 || lx === DOOR[1] + 1) && k <= 5;
        const lintel = front && lx >= DOOR[0] - 1 && lx <= DOOR[1] + 1 && k === 5;
        if (corner) c = shade(k % 2 ? '#c9bfa9' : '#a99f8c', r, 0.05);
        else if (doorFrame || lintel) c = shade(darkWood, r, 0.04);
        else if (k === 0) c = shade('#a39784', r, 0.06);
        else if (windowFrameAt(lx, lz, k)) c = shade('#d8ccb4', r, 0.04);
        else if (k === WALL_H - 1) c = shade(plaster, r, 0.04, 0.03).multiplyScalar(0.9);
        else if (r.chance(0.035)) c = shade('#a6573c', r, 0.08); // exposed brick
        else c = shade(plaster, r, 0.045, 0.04);
        L(set, lx, k, lz, 1, 1, 1, c);
      }
      if (solid && !(front && lx >= DOOR[0] && lx <= DOOR[1])) block(lx, lz);
    }

  // Window sills (protruding) + shutters (open, flat against the wall).
  for (const [wall, a, b, k0, k1] of WINDOWS) {
    const h = k1 - k0 + 1;
    const set = wall === 'front' ? fade : stat;
    const sh = (x, z, sx, sz) => {
      for (let k = 0; k < h; k++)
        L(set, x, k0 + k, z, sx, 1, sz, shade(shutter, r, 0.05).multiplyScalar(k % 2 ? 1 : 0.88));
    };
    if (wall === 'front') {
      L(set, a - 0.15, k0 - 0.3, BD, b - a + 1.3, 0.3, 0.35, shade('#e3d8c2', r, 0.03));
      sh(a - 1, BD, 1, 0.18);
      sh(b + 1, BD, 1, 0.18);
      // flower box under the window
      L(set, a, k0 - 1.15, BD, b - a + 1, 0.55, 0.55, shade('#9a4a2c', r, 0.04));
      for (let x = a + 0.1; x < b + 0.9; x += 0.34) {
        L(set, x, k0 - 0.6, BD + 0.12, 0.3, 0.25, 0.3, shade('#4f7f36', r, 0.08));
        if (r.chance(0.7))
          L(set, x + 0.05, k0 - 0.42, BD + 0.15, 0.2, 0.2, 0.2,
            shade(r.pick(['#d8342b', '#f4f1e8', '#e8508a', '#f2c230']), r, 0.05));
      }
    } else if (wall === 'back') {
      L(set, a - 0.15, k0 - 0.3, -0.35, b - a + 1.3, 0.3, 0.35, shade('#e3d8c2', r, 0.03));
    } else {
      const x = wall === 'left' ? -0.18 : BW;
      const xs = wall === 'left' ? -0.35 : BW;
      L(set, xs, k0 - 0.3, a - 0.15, 0.35, 0.3, b - a + 1.3, shade('#e3d8c2', r, 0.03));
      sh(x, a - 1, 0.18, 1);
      sh(x, b + 1, 0.18, 1);
    }
  }

  // ---- Roof (stepped gable, ridge along x) ------------------------------------
  const roofRows = Math.floor(BD / 2) + 1; // r = 0 is the overhanging eave
  const roofBottom = (row) => WALL_H - 0.5 + row * 0.5;
  for (let row = 0; row < roofRows; row++) {
    const y = roofBottom(row);
    const ridge = row === roofRows - 1;
    for (const lz of [BD - row, row - 1]) {
      if (lz === BD) continue; // no front eave: keeps the sign + facade readable from the camera
      for (let lx = -1; lx <= BW; lx++) {
        let base = new THREE.Color(roofBase);
        if (lx % 2) base.multiplyScalar(0.88); // coppi tile columns
        if (ridge) base.multiplyScalar(0.75);
        let c = shade(base, r, 0.05, 0.04, 0.012);
        if (r.chance(0.05)) c.multiplyScalar(r.range(0.78, 1.12));
        if (r.chance(0.025)) c = shade('#7f7a4a', r, 0.05); // a bit of moss
        L(fade, lx, y, lz, 1, 1, 1, c);
      }
    }
  }
  // gable infill on side walls
  for (let lz = 0; lz < BD; lz++) {
    const row = Math.min(BD - lz, lz + 1);
    const top = roofBottom(row);
    if (top > WALL_H)
      for (const lx of [0, BW - 1]) L(fade, lx, WALL_H, lz, 1, top - WALL_H, 1, shade(plaster, r, 0.04));
  }
  // chimney above the kitchen stove
  for (let k = WALL_H + 1; k < 13; k++)
    L(fade, 2.02, k, 2.02, 1.96, 1, 1.96, shade(k % 2 ? '#b7ab95' : '#a0947f', r, 0.06));
  L(fade, 1.8, 13, 1.8, 2.4, 0.4, 2.4, shade('#8a7f6c', r, 0.03));

  // ---- Kitchen ----------------------------------------------------------------
  // stove
  for (let lz = 1; lz <= 2; lz++)
    for (let lx = 2; lx <= 3; lx++) {
      L(stat, lx, 0, lz, 1, 2, 1, shade('#34302d', r, 0.04));
      block(lx, lz);
    }
  L(stat, 2, 1.0, 2.98, 2, 0.6, 0.05, shade('#1f1c1a', r, 0.02)); // oven door
  L(glow, 2.2, 1.12, 3.0, 0.4, 0.25, 0.04, '#ff7a2a', 2.5);
  L(glow, 2.15, 2.0, 1.2, 0.6, 0.06, 0.6, '#ff5a1a', 3);
  L(stat, 3.1, 2.0, 1.1, 0.75, 0.65, 0.75, shade('#b0643a', r, 0.03)); // copper pot
  L(stat, 2.15, 2.06, 1.15, 0.7, 0.3, 0.7, shade('#3a3632', r, 0.02)); // pan
  // hood
  L(stat, 1.8, 4.6, 0.9, 2.4, 0.9, 2.3, shade('#9c5a34', r, 0.03));
  L(stat, 2.1, 5.5, 1.2, 1.8, 1.5, 1.6, shade('#8a4f2e', r, 0.03));

  // prep counter along back wall (lx 4..6); the sink takes lx 7..8
  for (let lx = 4; lx <= 6; lx++) {
    L(stat, lx, 0, 1, 1, 2, 1, shade(lx % 2 ? '#e9e2d2' : '#2f5c8a', r, 0.04)); // majolica tiles
    block(lx, 1);
  }
  L(stat, 3.95, 2, 0.95, 3.1, 0.2, 1.1, shade(wood, r, 0.03));
  L(stat, 4.4, 2.2, 1.2, 1.2, 0.12, 0.7, shade('#c49a63', r, 0.03)); // board
  for (let n = 0; n < 4; n++) L(stat, 4.5 + n * 0.25, 2.32, 1.4, 0.2, 0.2, 0.2, shade('#d23a2a', r, 0.06));
  L(stat, 5.8, 2.2, 1.15, 0.8, 0.45, 0.8, shade('#e8c35a', r, 0.04)); // cheese wheel
  // ---- dishwashing station: stone sink, tap, dirty plates, drying rack ----
  const sinkStone = '#cfc8b8';
  L(stat, 7, 0, 1, 2, 1.7, 1.05, shade(sinkStone, r, 0.03)); // cabinet
  L(stat, 7.05, 0.3, 2.04, 0.9, 1.1, 0.04, shade(darkWood, r, 0.03)); // cupboard doors
  L(stat, 8.05, 0.3, 2.04, 0.9, 1.1, 0.04, shade(darkWood, r, 0.03));
  L(stat, 6.95, 1.7, 0.95, 2.1, 0.5, 0.2, shade(sinkStone, r, 0.03)); // basin rim: back
  L(stat, 6.95, 1.7, 1.85, 2.1, 0.5, 0.2, shade(sinkStone, r, 0.03)); // front
  L(stat, 6.95, 1.7, 1.15, 0.2, 0.5, 0.7, shade(sinkStone, r, 0.03)); // left
  L(stat, 8.85, 1.7, 1.15, 0.2, 0.5, 0.7, shade(sinkStone, r, 0.03)); // right
  L(stat, 7.15, 1.7, 1.15, 1.7, 0.32, 0.7, '#7fb7c9', 1.05); // soapy water
  for (let n = 0; n < 5; n++) L(stat, 7.3 + r.range(0, 1.3), 2.02, 1.25 + r.range(0, 0.45), 0.18, 0.1, 0.18, '#f4f6f6'); // suds
  L(stat, 7.85, 2.2, 0.95, 0.15, 0.9, 0.15, shade('#b0643a', r, 0.03)); // copper tap
  L(stat, 7.85, 2.95, 0.95, 0.15, 0.15, 0.5, shade('#b0643a', r, 0.03));
  for (let n = 0; n < 5; n++) L(stat, 6.1 + (n % 2) * 0.03, 2.2 + n * 0.09, 1.25, 0.75, 0.07, 0.65, shade(n % 2 ? '#e9e4d8' : '#d8d0bc', r, 0.03)); // dirty plates
  L(stat, 6.35, 2.65, 1.45, 0.25, 0.08, 0.2, '#a8432c'); // sauce stain
  L(stat, 7.0, 2.7, 0.95, 2.0, 0.12, 0.35, shade(darkWood, r, 0.03)); // drying rack
  for (let n = 0; n < 6; n++) L(stat, 7.15 + n * 0.3, 2.82, 1.0, 0.06, 0.6, 0.6, shade('#f2efe8', r, 0.02));
  block(7, 1); block(8, 1);
  // wall shelf with jars
  L(stat, 3.95, 4.2, 0.95, 5.1, 0.15, 0.8, shade(darkWood, r, 0.03));
  for (let x = 4.1; x < 8.8; x += 0.55) {
    const jc = r.pick(JARS);
    const hgt = r.range(0.4, 0.65);
    L(stat, x, 4.35, 1.05, 0.38, hgt, 0.38, shade(jc, r, 0.06));
    L(stat, x + 0.04, 4.35 + hgt, 1.09, 0.3, 0.08, 0.3, shade('#3a2a1e', r, 0.03));
  }
  // tall shelf on the left wall
  for (let lz = 3; lz <= 4; lz++) {
    L(stat, 1, 0, lz, 0.9, 0.2, 1, shade(darkWood, r, 0.03));
    block(1, lz);
  }
  L(stat, 1, 0, 2.95, 0.9, 5, 0.12, shade(darkWood, r, 0.03));
  L(stat, 1, 0, 4.93, 0.9, 5, 0.12, shade(darkWood, r, 0.03));
  for (const k of [1.6, 3.2, 4.8]) {
    L(stat, 1, k, 3, 0.9, 0.15, 2, shade(darkWood, r, 0.03));
    for (let z = 3.15; z < 4.8; z += 0.5) {
      const hgt = r.range(0.35, 0.7);
      L(stat, 1.25, k + 0.15, z, 0.38, hgt, 0.38, shade(r.pick(JARS), r, 0.06));
    }
  }
  // sacks of flour on the floor
  L(stat, 1.15, 0, 1.15, 0.75, 0.9, 0.7, shade('#e2d5b5', r, 0.04));
  block(1, 1);

  // kitchen pass counter (lz=5, lx 1..7) with majolica front
  for (let lx = 1; lx <= 7; lx++) {
    L(stat, lx, 0, 5, 1, 2, 1, shade((lx % 2) ? '#e9e2d2' : '#2f5c8a', r, 0.04));
    block(lx, 5);
  }
  L(stat, 0.95, 2, 4.9, 7.1, 0.2, 1.2, shade(wood, r, 0.03));
  for (let n = 0; n < 4; n++) L(stat, 2.2, 2.2 + n * 0.08, 5.2, 0.7, 0.06, 0.7, shade('#f2efe8', r, 0.02));
  L(stat, 4.6, 2.2, 5.2, 0.5, 0.35, 0.5, shade('#9a4a2c', r, 0.03)); // basil pot
  L(stat, 4.5, 2.55, 5.1, 0.7, 0.45, 0.7, shade('#4f8f3a', r, 0.08));
  L(stat, 5.8, 2.2, 5.15, 0.9, 0.3, 0.8, shade('#e8e0cf', r, 0.03)); // pasta bowl
  L(stat, 5.9, 2.45, 5.25, 0.7, 0.1, 0.6, shade('#e9b949', r, 0.04));

  // ---- Bar ----------------------------------------------------------------------
  // counter (lz=5, lx 11..20), Marco stands behind it
  for (let lx = 11; lx <= BW - 2; lx++) {
    L(stat, lx, 0, 5, 1, 2, 1, shade(lx % 2 ? wood : new THREE.Color(wood).multiplyScalar(0.82), r, 0.03));
    block(lx, 5);
  }
  L(stat, 10.85, 0, 5.85, BW - 12.7, 0.2, 0.2, shade(darkWood, r, 0.02)); // kick rail
  L(stat, 10.85, 2, 4.85, BW - 12.7, 0.22, 1.3, shade('#e7dfcf', r, 0.02)); // marble top
  // espresso machine
  L(stat, 12, 2.22, 5.0, 1.4, 1.0, 0.8, shade('#c9ccd0', r, 0.02));
  L(stat, 12.1, 3.22, 5.05, 1.2, 0.15, 0.7, shade('#b8332c', r, 0.03));
  L(stat, 12.4, 2.6, 5.75, 0.2, 0.25, 0.15, shade('#2a2624', r, 0.02));
  L(stat, 12.9, 2.6, 5.75, 0.2, 0.25, 0.15, shade('#2a2624', r, 0.02));
  // bottles + lemons on counter
  for (const x of [17.2, 17.6]) {
    L(stat, x, 2.22, 5.3, 0.28, 0.75, 0.28, shade(r.pick(BOTTLES), r, 0.04));
    L(stat, x + 0.07, 2.97, 5.37, 0.14, 0.25, 0.14, shade('#2a2420', r, 0.02));
  }
  L(stat, 18.6, 2.22, 5.2, 0.9, 0.25, 0.8, shade('#ece4d4', r, 0.02));
  for (let n = 0; n < 3; n++) L(stat, 18.7 + n * 0.22, 2.45, 5.35, 0.24, 0.22, 0.24, shade('#f2d23a', r, 0.04));

  // back bar with bottle shelves (lz=1, lx 12..19)
  for (let lx = 12; lx <= 19; lx++) {
    L(stat, lx, 0, 1, 1, 2, 1, shade(new THREE.Color(wood).multiplyScalar(0.75), r, 0.03));
    block(lx, 1);
  }
  L(stat, 11.95, 2, 0.95, 8.1, 0.15, 1.1, shade(darkWood, r, 0.02));
  for (const k of [3.0, 4.6]) {
    L(stat, 11.95, k, 1.0, 8.1, 0.15, 0.75, shade(darkWood, r, 0.02));
    for (let x = 12.1; x < 19.8; x += 0.42) {
      if (r.chance(0.15)) continue;
      const hgt = r.range(0.6, 0.85);
      L(stat, x, k + 0.15, 1.2, 0.28, hgt, 0.28, shade(r.pick(BOTTLES), r, 0.05));
      L(stat, x + 0.07, k + 0.15 + hgt, 1.27, 0.14, 0.22, 0.14, shade('#2a2420', r, 0.02));
    }
  }
  // wine barrel at the end of the bar
  barrelInterior(L, stat, r, 19.05, 13.05, wood);
  block(19, 13); block(20, 13); block(19, 14); block(20, 14);
  // lemon tree in a pot in the opposite corner
  L(stat, 1.1, 0, 13.1, 1.8, 1.0, 1.8, shade('#a8532f', r, 0.03));
  L(stat, 1.8, 1.0, 13.8, 0.4, 1.4, 0.4, shade('#6a4a2e', r, 0.03));
  for (let n = 0; n < 14; n++) {
    const x = 1.0 + r.range(0, 1.4), z = 13.0 + r.range(0, 1.4), y = 2.2 + r.range(0, 1.3);
    L(stat, x, y, z, 0.6, 0.5, 0.6, shade('#4c8a3a', r, 0.1));
  }
  for (let n = 0; n < 5; n++)
    L(stat, 1.1 + r.range(0, 1.5), 2.3 + r.range(0, 1.2), 13.1 + r.range(0, 1.5), 0.22, 0.22, 0.22, shade('#f2d23a', r, 0.04));
  block(1, 13); block(2, 13); block(1, 14); block(2, 14);

  // ---- Dining tables (seeded layout) -------------------------------------------------
  const occupied = new Set();
  for (const [x, z] of [[19, 13], [20, 13], [19, 14], [20, 14], [1, 13], [2, 13], [1, 14], [2, 14]]) occupied.add(x + ',' + z);
  const walkway = (lx) => lx >= 9 && lx <= 12;
  const tables = [];
  const target = r.int(4, 6);
  for (let tries = 0; tries < 300 && tables.length < target; tries++) {
    const long = r.chance(0.25);
    const w = long ? 3 : 2, d = 2;
    const tx = r.int(1, BW - 2 - w + 1), tz = r.int(7, BD - 2 - d + 1);
    // chairs: one per chosen side
    const sides = [];
    if (r.chance(0.85)) sides.push('n');
    if (r.chance(0.85)) sides.push('s');
    if (r.chance(0.6)) sides.push('w');
    if (r.chance(0.6)) sides.push('e');
    if (sides.length < 2) sides.push('n', 's');
    const chairs = [];
    for (const s of new Set(sides)) {
      const off = r.int(0, w - 1), offz = r.int(0, d - 1);
      if (s === 'n') chairs.push([tx + off, tz - 1, s]);
      if (s === 's') chairs.push([tx + off, tz + d, s]);
      if (s === 'w') chairs.push([tx - 1, tz + offz, s]);
      if (s === 'e') chairs.push([tx + w, tz + offz, s]);
      if (long && (s === 'n' || s === 's')) {
        const o2 = (off + 2) % w;
        if (o2 !== off) chairs.push([tx + o2, s === 'n' ? tz - 1 : tz + d, s]);
      }
    }
    const cells = [];
    for (let x = tx; x < tx + w; x++) for (let z = tz; z < tz + d; z++) cells.push([x, z]);
    for (const [x, z] of chairs) cells.push([x, z]);
    let ok = true;
    for (const [x, z] of cells) {
      if (x < 1 || x > BW - 2 || z < 6 || z > BD - 2 || walkway(x)) { ok = false; break; }
      if (z === 6 && x >= 8 && x <= 13) { ok = false; break; }
      // 1-cell gap to anything already placed
      for (let dx = -1; dx <= 1 && ok; dx++)
        for (let dz = -1; dz <= 1; dz++) if (occupied.has(x + dx + ',' + (z + dz))) { ok = false; break; }
      if (!ok) break;
    }
    if (!ok) continue;
    for (const [x, z] of cells) occupied.add(x + ',' + z);
    tables.push({ tx, tz, w, d, chairs });
  }

  let candle = null;
  tables.forEach((t, ti) => {
    const { tx, tz, w, d } = t;
    const legs = [[tx + 0.15, tz + 0.15], [tx + w - 0.3, tz + 0.15], [tx + 0.15, tz + d - 0.3], [tx + w - 0.3, tz + d - 0.3]];
    for (const [x, z] of legs) L(stat, x, 0, z, 0.15, 1.4, 0.15, shade(wood, r, 0.03));
    L(stat, tx, 1.4, tz, w, 0.15, d, shade(wood, r, 0.03));
    // tablecloth: 0.5-voxel checks + drape
    const cw = w * 2, cd = d * 2;
    for (let a = 0; a < cw; a++)
      for (let b = 0; b < cd; b++) {
        const col = shade(cloth[(a + b) % 2], r, 0.012, 0.01);
        L(stat, tx - 0.05 + a * 0.5 + (a === 0 ? 0 : 0.05), 1.55, tz - 0.05 + b * 0.5 + (b === 0 ? 0 : 0.05),
          a === 0 || a === cw - 1 ? 0.55 : 0.5, 0.06, b === 0 || b === cd - 1 ? 0.55 : 0.5, col);
      }
    for (let a = 0; a < cw; a++) {
      L(stat, tx + a * 0.5, 1.15, tz - 0.06, 0.5, 0.45, 0.06, shade(cloth[a % 2], r, 0.03));
      L(stat, tx + a * 0.5, 1.15, tz + d, 0.5, 0.45, 0.06, shade(cloth[(a + cd - 1) % 2], r, 0.03));
    }
    for (let b = 0; b < cd; b++) {
      L(stat, tx - 0.06, 1.15, tz + b * 0.5, 0.06, 0.45, 0.5, shade(cloth[b % 2], r, 0.03));
      L(stat, tx + w, 1.15, tz + b * 0.5, 0.06, 0.45, 0.5, shade(cloth[(b + cw - 1) % 2], r, 0.03));
    }
    for (let x = tx; x < tx + w; x++) for (let z = tz; z < tz + d; z++) block(x, z);
    // chairs + plates
    for (const [cx, cz, s] of t.chairs) {
      const cc = shade(chairWood, r, 0.04);
      for (const [lx2, lz2] of [[0.15, 0.15], [0.7, 0.15], [0.15, 0.7], [0.7, 0.7]]) L(stat, cx + lx2, 0, cz + lz2, 0.13, 0.85, 0.13, cc);
      L(stat, cx + 0.1, 0.85, cz + 0.1, 0.8, 0.15, 0.8, cc);
      if (s === 'n') L(stat, cx + 0.1, 1.0, cz + 0.1, 0.8, 1.2, 0.14, cc);
      if (s === 's') L(stat, cx + 0.1, 1.0, cz + 0.76, 0.8, 1.2, 0.14, cc);
      if (s === 'w') L(stat, cx + 0.1, 1.0, cz + 0.1, 0.14, 1.2, 0.8, cc);
      if (s === 'e') L(stat, cx + 0.76, 1.0, cz + 0.1, 0.14, 1.2, 0.8, cc);
      block(cx, cz);
      // plate on the table edge nearest the chair
      const px = s === 'w' ? tx + 0.1 : s === 'e' ? tx + w - 0.7 : Math.min(Math.max(cx + 0.2, tx + 0.1), tx + w - 0.7);
      const pz = s === 'n' ? tz + 0.1 : s === 's' ? tz + d - 0.7 : Math.min(Math.max(cz + 0.2, tz + 0.1), tz + d - 0.7);
      L(stat, px, 1.61, pz, 0.6, 0.05, 0.6, shade('#f4f1ea', r, 0.02));
    }
    // centrepiece: wine bottle or candle
    const mx = tx + w / 2, mz = tz + d / 2;
    if (ti === 0) {
      L(stat, mx - 0.12, 1.61, mz - 0.12, 0.24, 0.3, 0.24, shade('#efe6d0', r, 0.02));
      L(glow, mx - 0.05, 1.91, mz - 0.05, 0.1, 0.16, 0.1, '#ffb347', 6);
      candle = new THREE.Vector3(toX(BX0 + mx), toY(2.3), toZ(BZ0 + mz));
    } else if (r.chance(0.7)) {
      L(stat, mx - 0.14, 1.61, mz - 0.14, 0.28, 0.75, 0.28, shade(r.pick(BOTTLES.slice(0, 5)), r, 0.04));
      L(stat, mx - 0.07, 2.36, mz - 0.07, 0.14, 0.25, 0.14, shade('#2a2420', r, 0.02));
    }
    if (r.chance(0.6)) L(stat, mx + 0.25, 1.61, mz - 0.3, 0.55, 0.25, 0.4, shade('#c08a48', r, 0.05)); // bread basket
  });

  // ---- Hanging lamps (one over the bar, two over tables) --------------------------------
  const lampSpots = [[18.5, 6.4]];
  for (const t of tables.slice(1)) {
    if (lampSpots.length >= 3) break;
    lampSpots.push([t.tx + t.w / 2, t.tz + t.d / 2]);
  }
  const fallback = [[5, 10], [16, 11]];
  while (lampSpots.length < 3) lampSpots.push(fallback[lampSpots.length - 1]);
  const shadeCol = r.pick(['#b0643a', '#c9a24a', '#4f7a5a', '#e6dcc4']);
  const lamps = [];
  for (const [x, z] of lampSpots) {
    L(stat, x - 0.03, 5.0, z - 0.03, 0.06, 0.9, 0.06, '#1d1a18'); // short cord
    L(stat, x - 0.4, 4.65, z - 0.4, 0.8, 0.3, 0.8, shade(shadeCol, r, 0.03));
    L(stat, x - 0.2, 4.95, z - 0.2, 0.4, 0.15, 0.4, shade(shadeCol, r, 0.03));
    L(glow, x - 0.22, 4.4, z - 0.22, 0.44, 0.27, 0.44, '#ffcf80', 5);
    lamps.push(new THREE.Vector3(toX(BX0 + x), toY(4.1), toZ(BZ0 + z)));
  }

  // ---- Facade: door lanterns, sign, awnings ---------------------------------------------
  for (const x of [DOOR[0] - 2.1, DOOR[1] + 2.5]) {
    L(fade, x + 0.2, 4.5, BD, 0.15, 0.15, 0.5, '#1d1a18');
    L(fade, x - 0.05, 3.65, BD + 0.3, 0.6, 0.15, 0.6, '#1d1a18');
    L(fade, x - 0.05, 4.4, BD + 0.3, 0.6, 0.15, 0.6, '#1d1a18');
    L(glowFade, x + 0.05, 3.8, BD + 0.4, 0.4, 0.6, 0.4, '#ffc46b', 5);
  }
  // sign board above the door
  const signX0 = 7.4, signW = 7.2, signY = 5.25, signH = 1.5;
  L(fade, signX0, signY, BD, signW, signH, 0.22, shade('#5a3a22', r, 0.03));
  L(fade, signX0 - 0.15, signY - 0.12, BD + 0.05, signW + 0.3, 0.14, 0.22, shade(darkWood, r, 0.02));
  L(fade, signX0 - 0.15, signY + signH - 0.02, BD + 0.05, signW + 0.3, 0.14, 0.22, shade(darkWood, r, 0.02));
  const sign = {
    x: toX(BX0 + signX0 + signW / 2),
    y: toY(signY + signH / 2),
    z: toZ(BZ0 + BD + 0.23),
    w: (signW - 0.4) * S,
    h: (signH - 0.25) * S,
  };
  // striped awnings over the two front windows
  for (const [a, b] of [[2, 6], [15, 19]]) {
    for (let d = 0; d < 2; d++) {
      for (let x = a; x <= b; x += 0.5) {
        const stripe = Math.round((x - a) * 2) % 2;
        const col = shade(awning[stripe], r, 0.03, 0.02);
        L(fade, x, 5.15 - d * 0.5, BD + d, 0.5, 0.22, 1.02, col);
      }
    }
    for (let x = a; x <= b; x += 0.5) {
      const stripe = Math.round((x - a) * 2) % 2;
      L(fade, x, stripe ? 4.45 : 4.3, BD + 1.94, 0.5, stripe ? 0.25 : 0.4, 0.08, shade(awning[stripe], r, 0.03));
    }
    L(fade, a - 0.05, 4.6, BD, 0.1, 0.1, 2, '#2a2420');
    L(fade, b + 0.45, 4.6, BD, 0.1, 0.1, 2, '#2a2420');
  }

  const doorCenter = new THREE.Vector3(toX(BX0 + (DOOR[0] + DOOR[1] + 1) / 2), 0, toZ(BZ0 + BD));
  const marcoPos = new THREE.Vector3(toX(BX0 + 15.5), 0, toZ(BZ0 + 3.3));
  // the cook stands by the stove; the player works at the sink
  block(3, 3);
  const rosaPos = new THREE.Vector3(toX(BX0 + 3.5), 0, toZ(BZ0 + 3.5));
  const sink = {
    pos: new THREE.Vector3(toX(BX0 + 8), toY(2.4), toZ(BZ0 + 1.5)),
    stand: new THREE.Vector3(toX(BX0 + 8), 0, toZ(BZ0 + 2.75)),
  };
  const bounds = {
    minX: toX(BX0 + 0.7), maxX: toX(BX0 + BW - 0.7),
    minZ: toZ(BZ0 + 0.7), maxZ: toZ(BZ0 + BD - 0.45),
  };
  // where trattoria customers sit (facing their table)
  const YAW = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 };
  const chairs = tables.flatMap((t) => t.chairs.map(([cx, cz, s]) => ({ pos: new THREE.Vector3(toX(BX0 + cx + 0.5), 0, toZ(BZ0 + cz + 0.5)), yaw: YAW[s] })));
  return { lamps, candle, sign, doorCenter, marcoPos, rosaPos, sink, bounds, chairs, doorI: BX0 + DOOR[0] + 1 };
}

function barrelInterior(L, set, r, lx, lz, wood) {
  L(set, lx + 0.1, 0, lz + 0.1, 1.7, 2.2, 1.7, shade(wood, r, 0.03));
  L(set, lx, 0.5, lz, 1.9, 1.2, 1.9, shade(new THREE.Color(wood).multiplyScalar(0.9), r, 0.03));
  for (const k of [0.3, 1.8]) L(set, lx + 0.05, k, lz + 0.05, 1.8, 0.15, 1.8, '#3a3532');
  L(set, lx + 0.7, 0.9, lz + 1.9, 0.4, 0.3, 0.2, '#2a2420'); // tap
}

// Pixel-art "Trattoria" sign texture.
export function makeSignTexture(text = 'Trattoria') {
  const W = 96, H = 18;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.font = 'italic bold 16px Georgia, "Times New Roman", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText(text, W / 2, H / 2 + 1);
  const src = g.getImageData(0, 0, W, H);
  const out = g.createImageData(W, H);
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && src.data[(y * W + x) * 4 + 3] > 110;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      if (on(x, y)) {
        // gold lettering with a lighter top edge
        const top = !on(x, y - 1);
        out.data.set(top ? [255, 236, 170, 255] : [236, 190, 92, 255], o);
      } else if (on(x - 1, y - 1)) {
        out.data.set([40, 22, 12, 255], o); // pixel drop shadow
      }
    }
  g.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

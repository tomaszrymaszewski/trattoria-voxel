// Voxel builders for the town (houses, lamps, fountain, stalls, kiosk, boats, trees…).
// All take a VoxelSet-like `set` with box()/vox(); wrap it with lift(set, h) to build on a terrain level.
import * as THREE from 'three';
import { gidx, inGrid, shade, toX, toZ, S, T_GRASS } from './voxels.js';

// A set whose voxels are raised by `h` levels (for building on sloped terrain).
export function lift(set, h) {
  if (!h) return set;
  return {
    box: (i, k, j, sx, sy, sz, c, mul, rot) => set.box(i, k + h, j, sx, sy, sz, c, mul, rot),
    vox: (i, k, j, c) => set.box(i, k + h, j, 1, 1, 1, c),
  };
}

// ---- builders (voxel units; (i, j) = min cell) ------------------------------------------

// Local -> world transform for a w x d building whose front (local +z) faces `front`.
export function frame(h) {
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

// Cinque Terre palette: saturated pastel plaster, mostly green shutters, grey slate roofs.
const PLASTERS = ['#d9473a', '#e8a33a', '#f0c94a', '#e98a6a', '#f2b8a0', '#d96a3a', '#e6c07a', '#c9584a', '#f3d9a6', '#e8d27a', '#b9c79a', '#e57f5a'];
const STONES = ['#b9ad98', '#a89c86', '#c4b8a2'];
const SHUTTERS = ['#2f6b45', '#3f7a4a', '#2f6b45', '#4a7f5a', '#2f5f7a', '#6b3a2a'];
const ROOFS = ['#6f6a66', '#7a7470', '#625d5a', '#6f6a66', '#a86448'];

export function house(set, glow, rng, h) {
  const rot = h.front === 'e' || h.front === 'w';
  const W = rot ? h.d : h.w, D = rot ? h.w : h.d; // local width (along the front) and depth
  const f = frame({ ...h, w: W, d: D });
  const B = (s, lx, k, lz, sx, sy, sz, c) => { const [a, b, cc, x, y, z] = f(lx, k, lz, sx, sy, sz); s.box(a, b, cc, x, y, z, c); };
  const storeys = h.storeys || (h.farm ? 2 : h.hotel ? 3 : rng.int(3, 5));
  const wallH = storeys * 4 + 2;
  const plaster = h.farm ? rng.pick(STONES) : rng.pick(PLASTERS);
  const shutter = rng.pick(SHUTTERS);
  const roofC = rng.pick(ROOFS);
  const trim = shade(plaster, rng, 0.02).multiplyScalar(0.86);

  // walls: perimeter shell with plaster variation; openings for windows and the door
  const doorX = Math.floor(W / 2) - 1;
  const winXs = [];
  for (let x = 2; x <= W - 3; x += 3) if (Math.abs(x - doorX) > 2 && Math.abs(x + 1 - doorX) > 2) winXs.push(x);
  const isWin = (lx, k, side) => {
    const rowsK = [];
    for (let n = 0; n < storeys; n++) rowsK.push(n * 4 + 2, n * 4 + 3);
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
  for (let n = 1; n < storeys; n++) B(set, 1, n * 4 + 0.9, 1, W - 2, 0.2, D - 2, '#3a2c22');
  B(set, 1, wallH - 0.2, 1, W - 2, 0.2, D - 2, '#3a2c22');
  // cornice
  B(set, -0.15, wallH - 1, -0.15, W + 0.3, 0.35, D + 0.3, trim);

  // shutters and flower boxes on front windows
  for (const x of winXs) {
    for (let n = 0; n < storeys; n++) {
      const k0 = n * 4 + 2;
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

  // low-pitched slate (or terracotta) roof, ridge along the front (local x)
  const over = 0.6;
  const layers = Math.ceil(D / 2) + 1;
  for (let L = 0; L < layers; L++) {
    const z0 = -over + L, z1 = D + over - L;
    if (z1 - z0 < 0.5) break;
    const k = wallH + L * 0.45;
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
    const at = (lx, k, lz) => { const [a, b, c] = f(lx, k, lz, 0, 0, 0); return new THREE.Vector3(toX(a), (b + (h.base || 0)) * S, toZ(c)); };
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
    B(set, cx, wallH, Math.floor(D / 2) - 2, 1.4, layers * 0.45 + 1.6, 1.4, shade('#a8968a', rng, 0.05));
    B(set, cx - 0.15, wallH + layers * 0.45 + 1.6, Math.floor(D / 2) - 2.15, 1.7, 0.35, 1.7, '#6a5a52');
  }
  return hotel;
}

// Window pane: glass in the `glow` set (dark by day, warm at night), recessed in the wall.
export function winPane(glow, B, rng, lx, k, lz, outward, sideWall) {
  const lit = rng.chance(0.65);
  const c = lit ? shade('#ffc46a', rng, 0.06) : new THREE.Color('#2a2622');
  if (sideWall) B(glow, lx + (outward > 0 ? 0.6 : 0.2), k, lz, 0.2, 1, 1, c);
  else B(glow, lx, k, lz + (outward > 0 ? 0.6 : 0.2), 1, 1, 0.2, c);
}

export function streetLamp(set, glow, rng, i, j, h) {
  const post = '#2a2622';
  set.box(i + 0.3, h, j + 0.3, 0.4, 0.3, 0.4, post);
  set.box(i + 0.4, h + 0.3, j + 0.4, 0.2, 5.6, 0.2, post);
  set.box(i + 0.25, h + 5.9, j + 0.25, 0.5, 0.15, 0.5, post);
  glow.box(i + 0.3, h + 6.05, j + 0.3, 0.4, 0.55, 0.4, '#ffd690');
  set.box(i + 0.22, h + 6.6, j + 0.22, 0.56, 0.18, 0.56, post);
  set.box(i + 0.4, h + 6.78, j + 0.4, 0.2, 0.15, 0.2, post);
  return new THREE.Vector3(toX(i + 0.5), (h + 6.3) * S, toZ(j + 0.5));
}

export function fountain(set, rng, ci, cj) {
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

// A 3-cell bench. along: runs along z (else x). flip puts the backrest on the other side.
export function bench(set, rng, i, j, along, flip = false) {
  const wood = shade('#8a5a36', rng, 0.05), iron = '#2e2a26';
  const len = 3;
  if (along) {
    set.box(i + 0.15, 0, j + 0.1, 0.15, 0.8, 0.15, iron);
    set.box(i + 0.15, 0, j + len - 0.25, 0.15, 0.8, 0.15, iron);
    set.box(i + 0.05, 0.8, j, 0.8, 0.15, len, wood);
    set.box(flip ? i + 0.8 : i - 0.05, 0.95, j, 0.15, 0.8, len, wood);
  } else {
    set.box(i + 0.1, 0, j + 0.15, 0.15, 0.8, 0.15, iron);
    set.box(i + len - 0.25, 0, j + 0.15, 0.15, 0.8, 0.15, iron);
    set.box(i, 0.8, j + 0.05, len, 0.15, 0.8, wood);
    set.box(i, 0.95, flip ? j + 0.8 : j - 0.05, len, 0.8, 0.15, wood);
  }
}

export function stall(set, rng, i, j, kind = 'fruit') {
  const wood = shade('#8a5a36', rng, 0.05);
  const canvas = rng.pick([['#b8332c', '#f2ead8'], ['#2f6b45', '#f2ead8'], ['#d08a2a', '#f2ead8'], ['#2d5d8c', '#f2ead8']]);
  set.box(i, 0, j + 1, 5, 1.8, 1.4, wood);
  set.box(i - 0.1, 1.8, j + 0.9, 5.2, 0.15, 1.6, shade('#a8743f', rng, 0.04));
  for (const x of [0, 4.7]) for (const z of [0.2, 2.5]) set.box(i + x, 0, j + z, 0.3, 4.4, 0.3, wood);
  // canopy over the back half only, so the seller behind the counter stays visible from the camera
  for (let x = 0; x < 5; x += 0.5) set.box(i - 0.2 + x, 4.4, j - 0.2, 0.5, 0.25, 1.4, shade(canvas[Math.round(x * 2) % 2], rng, 0.03));
  for (let x = 0; x < 5; x += 0.5) set.box(i - 0.2 + x, 4.0, j + 2.6, 0.5, 0.4, 0.15, shade(canvas[Math.round(x * 2) % 2], rng, 0.03));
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
export function kiosk(set, glow, rng, i, j) {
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

export function planter(set, rng, i, j) {
  set.box(i, 0, j, 2, 1.1, 2, shade('#b8714a', rng, 0.05));
  set.box(i + 0.15, 1.1, j + 0.15, 1.7, 0.6, 1.7, shade('#4c8a36', rng, 0.06));
  for (let n = 0; n < 5; n++) set.box(i + rng.range(0.2, 1.5), 1.6, j + rng.range(0.2, 1.5), 0.25, 0.25, 0.25, shade(rng.pick(['#d8342b', '#f2c230', '#e8508a']), rng, 0.05));
}

export function pottedPlant(set, rng, i, j) {
  set.box(i + 0.2, 0, j + 0.2, 0.6, 0.6, 0.6, shade('#b8714a', rng, 0.05));
  set.box(i + 0.1, 0.6, j + 0.1, 0.8, rng.range(0.6, 1.1), 0.8, shade(rng.pick(['#4c8a36', '#5a9440']), rng, 0.06));
  if (rng.chance(0.5)) set.box(i + 0.3, 1.2, j + 0.3, 0.3, 0.3, 0.3, rng.pick(['#d8342b', '#f2c230', '#e8508a']));
}

export function umbrella(set, rng, i, j) {
  const cols = rng.pick([['#d8342b', '#f4f1e8'], ['#2d5d8c', '#f4f1e8'], ['#f2a530', '#f4f1e8'], ['#2f8a6a', '#f4f1e8']]);
  set.box(i + 0.42, 0, j + 0.42, 0.16, 4.2, 0.16, '#e8e0d0');
  for (let L = 0; L < 3; L++) {
    const r = 2.6 - L * 0.9;
    for (let a = -r; a < r; a += 0.5)
      set.box(i + 0.5 + a, 4.0 + L * 0.3, j + 0.5 - r, 0.5, 0.25, r * 2, shade(cols[Math.round((a + r) * 2) % 2], rng, 0.03));
  }
}

export function towel(set, rng, i, j) {
  const c = rng.pick(['#d8342b', '#2d5d8c', '#f2c230', '#e8508a', '#2f8a6a']);
  for (let n = 0; n < 4; n++) set.box(i + n * 0.5, 0, j, 0.5, 0.06, 2.4, shade(n % 2 ? '#f4f1e8' : c, rng, 0.03));
}

export function boat(set, rng, i, j, alongX) {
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

export function umbrellaPine(set, rng, i, j, h) {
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

export function hayBale(set, rng, i, j) {
  set.box(i, 0, j + 0.05, 2, 1.6, 1.5, shade('#d9b552', rng, 0.05));
  set.box(i + 0.3, 0, j, 0.12, 1.62, 1.6, '#a88a3a');
  set.box(i + 1.55, 0, j, 0.12, 1.62, 1.6, '#a88a3a');
}

// Low wooden fence around a field, with a gap on one side so the field is reachable.
export function fence(set, grid, rng, f) {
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

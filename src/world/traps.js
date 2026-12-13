// Removes pits: places you can drop into but never climb out of (walking climbs one voxel level).
// Forward reachability from the spawn (you can drop any height) minus backward reachability to the
// spawn (you can only step up one level) = trapped cells. Each trapped cell is raised to the lowest
// height from which it can climb back out (a slope of one level per cell towards the reachable
// ground), which fills the pit. Run before the ground voxels are built.
import { GW, GD, gidx, T_WATER } from './voxels.js';
import { EDGE } from './surroundings.js';

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function fixTraps(grid, si, sj) {
  const H = grid.h, N = GW * GD;
  const ok = (i, j) => i >= EDGE && j >= EDGE && i < GW - EDGE && j < GD - EDGE && !grid.blocked[gidx(i, j)] && grid.type[gidx(i, j)] !== T_WATER;
  const start = gidx(si, sj);
  let raised = 0;
  for (let pass = 0; pass < 4; pass++) {
    // forward: cells the player can get to
    const fwd = new Uint8Array(N), back = new Uint8Array(N);
    const q = new Int32Array(N);
    let a = 0, b = 0;
    fwd[start] = 1; q[b++] = start;
    while (a < b) {
      const id = q[a++], i = id % GW, j = (id / GW) | 0;
      for (const [di, dj] of N4) {
        const x = i + di, y = j + dj;
        if (!ok(x, y)) continue;
        const m = gidx(x, y);
        if (fwd[m] || H[m] - H[id] > 1) continue;
        fwd[m] = 1; q[b++] = m;
      }
    }
    // backward: cells from which the spawn can be reached (step from m to id: H[id] - H[m] <= 1)
    a = b = 0;
    back[start] = 1; q[b++] = start;
    while (a < b) {
      const id = q[a++], i = id % GW, j = (id / GW) | 0;
      for (const [di, dj] of N4) {
        const x = i + di, y = j + dj;
        if (!ok(x, y)) continue;
        const m = gidx(x, y);
        if (back[m] || H[id] - H[m] > 1) continue;
        back[m] = 1; q[b++] = m;
      }
    }
    // trapped cells: raise them (label-correcting search out from the escapable ground)
    const need = new Int16Array(N).fill(32767);
    a = b = 0;
    const inQ = new Uint8Array(N);
    let traps = 0;
    for (let id = 0; id < N; id++) {
      if (!fwd[id] || back[id]) continue;
      traps++;
      const i = id % GW, j = (id / GW) | 0;
      for (const [di, dj] of N4) {
        const m = gidx(i + di, j + dj);
        if (back[m] && ok(i + di, j + dj)) need[id] = Math.min(need[id], Math.max(H[id], H[m] - 1));
      }
      if (need[id] < 32767 && !inQ[id]) { inQ[id] = 1; q[b++ % N] = id; }
    }
    if (!traps) break;
    while (a !== b) {
      const id = q[a++ % N]; inQ[id] = 0;
      const i = id % GW, j = (id / GW) | 0;
      for (const [di, dj] of N4) {
        const x = i + di, y = j + dj;
        if (!ok(x, y)) continue;
        const m = gidx(x, y);
        if (!fwd[m] || back[m]) continue;
        const c = Math.max(H[m], need[id] - 1);
        if (c < need[m]) { need[m] = c; if (!inQ[m]) { inQ[m] = 1; q[b++ % N] = m; } }
      }
    }
    for (let id = 0; id < N; id++)
      if (fwd[id] && !back[id] && need[id] < 32767 && need[id] > H[id]) { H[id] = need[id]; raised++; }
  }
  return raised;
}

// Cells the player can walk to from (si, sj) (dropping any height, climbing one level).
export function reachableFrom(grid, si, sj) {
  const H = grid.h, N = GW * GD;
  const ok = (i, j) => i >= EDGE && j >= EDGE && i < GW - EDGE && j < GD - EDGE && !grid.blocked[gidx(i, j)] && grid.type[gidx(i, j)] !== T_WATER;
  const seen = new Uint8Array(N), q = new Int32Array(N);
  let a = 0, b = 0;
  const start = gidx(si, sj);
  seen[start] = 1; q[b++] = start;
  while (a < b) {
    const id = q[a++], i = id % GW, j = (id / GW) | 0;
    for (const [di, dj] of N4) {
      if (!ok(i + di, j + dj)) continue;
      const m = gidx(i + di, j + dj);
      if (seen[m] || H[m] - H[id] > 1) continue;
      seen[m] = 1; q[b++] = m;
    }
  }
  return seen;
}

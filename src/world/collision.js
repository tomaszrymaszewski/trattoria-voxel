// Grid-based AABB collision. The player is a square of half-size `r` (metres) on the XZ plane.
import { GW, GD, S, cellX, cellZ, gidx } from './voxels.js';
import { EDGE } from './surroundings.js';

export function groundLevel(grid, x, z) {
  const i = cellX(x), j = cellZ(z);
  if (i < 0 || j < 0 || i >= GW || j >= GD) return 0;
  return grid.h[gidx(i, j)];
}

function canStand(grid, x, z, r, level) {
  const i0 = cellX(x - r), i1 = cellX(x + r);
  const j0 = cellZ(z - r), j1 = cellZ(z + r);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      if (i < EDGE || j < EDGE || i >= GW - EDGE || j >= GD - EDGE) return false;
      const id = gidx(i, j);
      if (grid.blocked[id]) return false;
      if (grid.h[id] - level > 1) return false; // can step up one voxel (0.5 m)
    }
  return true;
}

// Axis-separated move so the player slides along walls.
export function moveWithCollision(grid, pos, dx, dz, r = 0.22) {
  const level = groundLevel(grid, pos.x, pos.z);
  if (dx && canStand(grid, pos.x + dx, pos.z, r, level)) pos.x += dx;
  if (dz && canStand(grid, pos.x, pos.z + dz, r, level)) pos.z += dz;
  return groundLevel(grid, pos.x, pos.z) * S;
}

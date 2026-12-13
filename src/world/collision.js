// Grid-based AABB collision. The player is a square of half-size `r` (metres) on the XZ plane.
import { GW, GD, S, cellX, cellZ, gidx } from './voxels.js';
import { EDGE } from './surroundings.js';

export function groundLevel(grid, x, z) {
  const i = cellX(x), j = cellZ(z);
  if (i < 0 || j < 0 || i >= GW || j >= GD) return 0;
  return grid.h[gidx(i, j)];
}

// Walls (blocked cells) use the full body radius; steps use only the feet (FEET), so the body can't
// get wedged in a one-cell-wide notch between two higher terraces.
const FEET = 0.1;
export function canStand(grid, x, z, r, level) {
  const i0 = cellX(x - r), i1 = cellX(x + r);
  const j0 = cellZ(z - r), j1 = cellZ(z + r);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      if (i < EDGE || j < EDGE || i >= GW - EDGE || j >= GD - EDGE) return false;
      if (grid.blocked[gidx(i, j)]) return false;
    }
  const a0 = cellX(x - FEET), a1 = cellX(x + FEET), b0 = cellZ(z - FEET), b1 = cellZ(z + FEET);
  for (let j = b0; j <= b1; j++)
    for (let i = a0; i <= a1; i++) if (grid.h[gidx(i, j)] - level > 1) return false; // can step up one voxel (0.5 m)
  return true;
}

// Boxed in: no direction to walk (used to rescue a player stuck in a hole).
export function isBoxedIn(grid, pos, r = 0.22) {
  const level = groundLevel(grid, pos.x, pos.z);
  for (const [dx, dz] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) if (canStand(grid, pos.x + dx, pos.z + dz, r, level)) return false;
  return true;
}

// Axis-separated move so the player slides along walls. `feet` (voxel level, optional) lets a
// jumping player step onto anything up to one level above their feet.
export function moveWithCollision(grid, pos, dx, dz, r = 0.22, feet = -Infinity) {
  const level = Math.max(groundLevel(grid, pos.x, pos.z), feet);
  if (dx && canStand(grid, pos.x + dx, pos.z, r, level)) pos.x += dx;
  if (dz && canStand(grid, pos.x, pos.z + dz, r, level)) pos.z += dz;
  return groundLevel(grid, pos.x, pos.z) * S;
}

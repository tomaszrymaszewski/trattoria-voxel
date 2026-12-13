// Grid constants + instanced voxel builder.
//
// Scale: 1 voxel = 0.5 m everywhere. Grid cell (i, j) on the ground covers voxel x in [i, i+1],
// z in [j, j+1]; height level k covers y in [k, k+1] (voxel units). y = 0 is ground level.
// Sub-voxel detail (bottles, flowers, cloth checks) uses scaled boxes in the same InstancedMesh.
import * as THREE from 'three';

export const S = 0.5; // metres per voxel
export const GW = 512; // grid width (x, cells) -> 256 m
export const GD = 512; // grid depth (z, cells) -> 256 m
export const SEA_H = -30; // sea level (voxel levels); the trattoria floor is level 0
export const BW = 22; // trattoria footprint (cells)
export const BD = 16;
export const BX0 = GW / 2 - BW / 2; // building min cell x
export const BZ0 = GD / 2 - BD / 2 - 4; // building min cell z (front faces +z, towards camera)
export const WALL_H = 7;

export const toX = (i) => (i - GW / 2) * S;
export const toZ = (j) => (j - GD / 2) * S;
export const toY = (k) => k * S;
export const cellX = (x) => Math.floor(x / S + GW / 2);
export const cellZ = (z) => Math.floor(z / S + GD / 2);

const _c = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };

// Colour with small random HSL jitter (seeded).
export function shade(hex, rng, l = 0.06, s = 0.04, h = 0.01) {
  const c = new THREE.Color(hex);
  c.getHSL(_hsl);
  c.setHSL(
    _hsl.h + (rng.next() - 0.5) * h,
    Math.min(1, Math.max(0, _hsl.s + (rng.next() - 0.5) * s)),
    Math.min(1, Math.max(0, _hsl.l + (rng.next() - 0.5) * l)),
  );
  return c;
}

export const BOX = new THREE.BoxGeometry(1, 1, 1);

const STRIDE = 11; // i k j sx sy sz r g b rotY tag

export class VoxelSet {
  constructor() {
    this.items = [];
    this.tag = 0; // building id for the boxes added now (0 = not a building); see occlude.js
    this.bounds = new Map(); // tag -> [minI, minK, minJ, maxI, maxK, maxJ] in voxel units
  }
  // Box with min corner (i, k, j) and size (sx, sy, sz) in voxel units.
  box(i, k, j, sx, sy, sz, color, mul = 1, rotY = 0) {
    const c = color instanceof THREE.Color ? color : _c.set(color);
    this.items.push(i, k, j, sx, sy, sz, c.r * mul, c.g * mul, c.b * mul, rotY, this.tag);
    if (this.tag) {
      let b = this.bounds.get(this.tag);
      if (!b) this.bounds.set(this.tag, (b = [i, k, j, i + sx, k + sy, j + sz]));
      b[0] = Math.min(b[0], i); b[1] = Math.min(b[1], k); b[2] = Math.min(b[2], j);
      b[3] = Math.max(b[3], i + sx); b[4] = Math.max(b[4], k + sy); b[5] = Math.max(b[5], j + sz);
    }
  }
  vox(i, k, j, color) {
    this.box(i, k, j, 1, 1, 1, color);
  }
  get count() {
    return this.items.length / STRIDE;
  }
  // Split into square tiles (in cells) so off-screen tiles are frustum-culled, for the camera and the
  // shadow pass alike. Returns a Group of InstancedMeshes.
  buildTiled(material, opts = {}, tile = 48) {
    const buckets = new Map();
    const it = this.items;
    for (let o = 0; o < it.length; o += STRIDE) {
      const key = `${Math.floor((it[o] + it[o + 3] / 2) / tile)},${Math.floor((it[o + 2] + it[o + 5] / 2) / tile)}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = new VoxelSet()));
      for (let q = 0; q < STRIDE; q++) b.items.push(it[o + q]);
    }
    const group = new THREE.Group();
    for (const b of buckets.values()) group.add(b.build(material, opts));
    return group;
  }
  build(material, { cast = true, receive = true } = {}) {
    const n = Math.max(1, this.count);
    const mesh = new THREE.InstancedMesh(BOX, material, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    const it = this.items;
    const tags = new Float32Array(n);
    for (let n2 = 0, o = 0; o < it.length; n2++, o += STRIDE) {
      tags[n2] = it[o + 10];
      const i = it[o], k = it[o + 1], j = it[o + 2], sx = it[o + 3], sy = it[o + 4], sz = it[o + 5];
      const r = it[o + 6], g = it[o + 7], b = it[o + 8], ry = it[o + 9];
      p.set(toX(i + sx / 2), toY(k + sy / 2), toZ(j + sz / 2));
      s.set(sx * S, sy * S, sz * S);
      q.setFromEuler(e.set(0, ry, 0));
      mesh.setMatrixAt(n2, m.compose(p, q, s));
      mesh.setColorAt(n2, c.setRGB(r, g, b));
    }
    mesh.geometry = BOX.clone(); // own geometry so each tile can carry its building ids
    mesh.geometry.setAttribute('aBld', new THREE.InstancedBufferAttribute(tags, 1));
    if (this.count === 0) mesh.count = 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.computeBoundingSphere();
    return mesh;
  }
}

// Ground/collision grid shared by generation, collision and gameplay.
export const T_GRASS = 0, T_COBBLE = 1, T_PATH = 2, T_BUILDING = 3, T_SAND = 4, T_WATER = 5, T_FIELD = 6, T_PIER = 7, T_ROCK = 8, T_STAIRS = 9;
// Zones (grid.zone): where a cell lies in the town plan.
export const Z_RURAL = 0, Z_TOWN = 1, Z_SQUARE = 2, Z_BEACH = 3, Z_SEA = 4;

export function createGrid() {
  return {
    h: new Int8Array(GW * GD), // terrain height level (top of ground at y = h voxels)
    blocked: new Uint8Array(GW * GD),
    type: new Uint8Array(GW * GD),
    flatDist: new Uint8Array(GW * GD), // distance (cells) to path / cobble / building
    zone: new Uint8Array(GW * GD),
    aux: new Uint8Array(GW * GD), // per-type detail, e.g. crop kind of a field cell
  };
}
export const gidx = (i, j) => j * GW + i;
export const inGrid = (i, j) => i >= 0 && j >= 0 && i < GW && j < GD;

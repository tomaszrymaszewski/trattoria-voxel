// Tiny helpers for box-built characters (metres; feet at y = 0, facing +z).
// Parts are authored as individual boxes, then baked into one vertex-coloured mesh per pivot
// so a whole character costs only a handful of draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOX } from './voxels.js';

const bakedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
const mats = new Map();
function mat(hex) {
  if (!mats.has(hex)) mats.set(hex, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85 }));
  return mats.get(hex);
}

export function part(parent, w, h, d, hex, x, y, z) {
  const m = new THREE.Mesh(BOX, mat(hex));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function pivot(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// Merge the static Mesh children of every group under `root` (skips meshes flagged userData.keep).
export function bake(root) {
  const groups = [];
  root.traverse((o) => { if (!o.isMesh) groups.push(o); });
  for (const g of groups) {
    const parts = g.children.filter((c) => c.isMesh && !c.userData.keep);
    if (parts.length < 2) continue;
    const geos = parts.map((m) => {
      m.updateMatrix();
      const geo = BOX.clone().applyMatrix4(m.matrix);
      const c = m.material.color;
      const n = geo.attributes.position.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return geo;
    });
    const merged = new THREE.Mesh(mergeGeometries(geos), bakedMat);
    merged.castShadow = merged.receiveShadow = true;
    for (const p of parts) g.remove(p);
    g.add(merged);
  }
}

export function dampAngle(cur, target, k, dt) {
  let d = target - cur;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return cur + d * (1 - Math.exp(-k * dt));
}

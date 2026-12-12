// Builds the whole seeded world: grid, trattoria, ground, props -> a handful of InstancedMeshes.
import * as THREE from 'three';
import { makeRng } from './rng.js';
import { VoxelSet, createGrid, S, GW, GD } from './voxels.js';
import { buildTrattoria, makeSignTexture } from './trattoria.js';
import { layoutGround, buildGround, placeProps } from './surroundings.js';

export function buildWorld(scene, seed) {
  const rng = makeRng(seed);
  const root = new THREE.Group();
  scene.add(root);
  const grid = createGrid();
  const sets = { stat: new VoxelSet(), fade: new VoxelSet(), glow: new VoxelSet(), glowFade: new VoxelSet() };

  const info = buildTrattoria(grid, rng.fork('trattoria'), sets);
  const { noise } = layoutGround(grid, rng.fork('ground'));
  buildGround(grid, rng.fork('ground-voxels'), sets.stat, noise);
  placeProps(grid, rng.fork('props'), sets.stat, info);

  const statMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const fadeMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const glowMat = new THREE.MeshBasicMaterial();
  const glowFadeMat = new THREE.MeshBasicMaterial();
  const statMesh = sets.stat.build(statMat);
  const fadeMesh = sets.fade.build(fadeMat);
  const glowMesh = sets.glow.build(glowMat, { cast: false, receive: false });
  const glowFadeMesh = sets.glowFade.build(glowFadeMat, { cast: false, receive: false });
  root.add(statMesh, fadeMesh, glowMesh, glowFadeMesh);

  // ground plane under / beyond the voxel grid, hidden by fog at the horizon
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: '#6f9a44', roughness: 1 }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -0.02;
  plane.receiveShadow = true;
  root.add(plane);

  // "Trattoria" sign
  const signMat = new THREE.MeshStandardMaterial({
    map: makeSignTexture('Trattoria'), transparent: true, alphaTest: 0.5, roughness: 0.6,
    emissive: '#ffcc66', emissiveMap: null, emissiveIntensity: 0.0,
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(info.sign.w, info.sign.h), signMat);
  sign.position.set(info.sign.x, info.sign.y, info.sign.z);
  root.add(sign);

  const counts = { stat: sets.stat.count, fade: sets.fade.count, glow: sets.glow.count + sets.glowFade.count };
  console.log(`[world] seed=${seed} voxels`, counts);

  const dispose = () => {
    scene.remove(root);
    root.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      else if (o.geometry) o.geometry.dispose(); // the shared voxel BOX lives only on InstancedMeshes
      if (o.material) [].concat(o.material).forEach((m) => { m.map?.dispose(); m.dispose(); });
    });
  };

  return {
    dispose,
    grid,
    info,
    fadeGroup: {
      meshes: [fadeMesh, glowFadeMesh, sign],
      mats: [fadeMat, glowFadeMat],
      sign: signMat,
      shadowCasters: [fadeMesh],
    },
    extent: { w: GW * S, d: GD * S },
  };
}

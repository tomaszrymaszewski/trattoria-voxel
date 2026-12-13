// Builds the whole seeded world: trattoria at the centre of a town -> a handful of InstancedMeshes
// (static voxels split into tiles for culling) plus sea and ground planes.
import * as THREE from 'three';
import { makeRng } from './rng.js';
import { VoxelSet, createGrid, GW, GD, S } from './voxels.js';
import { buildTrattoria, makeSignTexture } from './trattoria.js';
import { layoutTown, buildTownGround, placeTown } from './town.js';

export function buildWorld(scene, seed) {
  const t0 = performance.now();
  const rng = makeRng(seed);
  const root = new THREE.Group();
  scene.add(root);
  const grid = createGrid();
  const sets = {
    stat: new VoxelSet(), fade: new VoxelSet(), glow: new VoxelSet(), glowFade: new VoxelSet(),
    lampGlow: new VoxelSet(), winGlow: new VoxelSet(),
  };

  const info = buildTrattoria(grid, rng.fork('trattoria'), sets);
  const layout = layoutTown(grid, rng.fork('town'));
  buildTownGround(grid, rng.fork('ground-voxels'), sets.stat, layout.noise);
  const placed = placeTown(grid, rng.fork('props'), sets, layout, info);
  info.streetLamps = placed.streetLamps;
  info.seaDir = layout.seaDir;
  info.stalls ||= [];
  info.npcSpots ||= {};
  info.npcSpots.marco = { pos: info.marcoPos, yaw: 0 };
  info.npcSpots.rosa = { pos: info.rosaPos, yaw: Math.PI / 2 };

  const statMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const fadeMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const glowMat = new THREE.MeshBasicMaterial();
  const glowFadeMat = new THREE.MeshBasicMaterial();
  // Street lamp heads and house windows: their colour is scaled by the day/night cycle.
  const lampMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const winMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const statMesh = sets.stat.buildTiled(statMat);
  const fadeMesh = sets.fade.build(fadeMat);
  const glowMesh = sets.glow.build(glowMat, { cast: false, receive: false });
  const glowFadeMesh = sets.glowFade.build(glowFadeMat, { cast: false, receive: false });
  const lampMesh = sets.lampGlow.buildTiled(lampMat, { cast: false, receive: false });
  const winMesh = sets.winGlow.buildTiled(winMat, { cast: false, receive: false });
  root.add(statMesh, fadeMesh, glowMesh, glowFadeMesh, lampMesh, winMesh);

  // ---- ground beyond the map (land), and the sea on the coast side ----
  const half = (GW * S) / 2;
  const BIG = 600;
  const sea = layout.seaDir;
  const dir = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] }[sea];
  const land = new THREE.Mesh(new THREE.PlaneGeometry(BIG, BIG), new THREE.MeshStandardMaterial({ color: '#6f9a44', roughness: 1 }));
  land.rotation.x = -Math.PI / 2;
  // shift the land plane so its sea-side edge lies under the beach sand (sea cells stay uncovered)
  const landEdge = half - 31 * S;
  land.position.set(-dir[0] * (BIG / 2 - landEdge), -0.02, -dir[1] * (BIG / 2 - landEdge));
  land.receiveShadow = true;
  root.add(land);

  const waterMat = new THREE.MeshStandardMaterial({
    color: '#3f93b4', roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.78, depthWrite: false,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(BIG, BIG), waterMat);
  water.rotation.x = -Math.PI / 2;
  // covers the sea strip inside the map (seabed voxels show through) and everything beyond the edge
  const inland = 40 * S; // reaches under the beach; land voxels hide it there
  water.position.set(dir[0] * (half - inland + BIG / 2), -0.16, dir[1] * (half - inland + BIG / 2));
  water.receiveShadow = true;
  root.add(water);
  const seabed = new THREE.Mesh(new THREE.PlaneGeometry(BIG, BIG), new THREE.MeshStandardMaterial({ color: '#8c7a5a', roughness: 1 }));
  seabed.rotation.x = -Math.PI / 2;
  seabed.position.set(water.position.x, -1.1, water.position.z); // same footprint as the water; seabed voxels sit above it inside the map
  root.add(seabed);

  // "Trattoria" sign
  const signMat = new THREE.MeshStandardMaterial({
    map: makeSignTexture('Trattoria'), transparent: true, alphaTest: 0.5, roughness: 0.6,
    emissive: '#ffcc66', emissiveMap: null, emissiveIntensity: 0.0,
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(info.sign.w, info.sign.h), signMat);
  sign.position.set(info.sign.x, info.sign.y, info.sign.z);
  root.add(sign);

  // "Hotel Sole" sign over the hotel door
  let hotelSignMat = null;
  if (info.hotel) {
    hotelSignMat = new THREE.MeshStandardMaterial({
      map: makeSignTexture('Hotel Sole'), transparent: true, alphaTest: 0.5, roughness: 0.6, emissive: '#ffcc66', emissiveIntensity: 0,
    });
    const hs = new THREE.Mesh(new THREE.PlaneGeometry(info.hotel.sign.w, info.hotel.sign.h), hotelSignMat);
    hs.position.copy(info.hotel.sign.pos);
    hs.rotation.y = info.hotel.sign.yaw;
    root.add(hs);
  }

  const counts = {
    stat: sets.stat.count, fade: sets.fade.count, glow: sets.glow.count + sets.glowFade.count,
    lamps: placed.streetLamps.length, windows: sets.winGlow.count, tiles: statMesh.children.length,
    houses: layout.houses.length, sea: sea,
  };
  console.log(`[world] seed=${seed} built in ${Math.round(performance.now() - t0)}ms`, counts);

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
    layout,
    water,
    mats: { glow: glowMat, glowFade: glowFadeMat, lamp: lampMat, win: winMat, sign: signMat, hotelSign: hotelSignMat, water: waterMat },
    fadeGroup: {
      meshes: [fadeMesh, glowFadeMesh, sign],
      mats: [fadeMat, glowFadeMat],
      sign: signMat,
      shadowCasters: [fadeMesh],
    },
    extent: { w: GW * S, d: GD * S },
  };
}

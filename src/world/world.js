// Builds the whole seeded world: trattoria at the centre of a town -> a handful of InstancedMeshes
// (static voxels split into tiles for culling) plus sea and ground planes.
import * as THREE from 'three';
import { makeRng } from './rng.js';
import { VoxelSet, createGrid, GW, GD, S, SEA_H, cellX, cellZ, toX, toY, toZ } from './voxels.js';
import { fixTraps } from './traps.js';
import { addOcclusionCut } from './occlude.js';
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
  const placed = placeTown(grid, rng.fork('props'), sets, layout, info);
  // fill any pit the player could fall into and not climb out of (props are placed by now)
  info.pitsFilled = fixTraps(grid, cellX(info.doorCenter.x), cellZ(info.doorCenter.z + 2.2));
  buildTownGround(grid, rng.fork('ground-voxels'), sets.stat, layout.noise);
  info.streetLamps = placed.streetLamps;
  // building bounding boxes (world space) by building id, for see-through buildings
  info.buildings = [];
  for (const set of Object.values(sets))
    for (const [tag, b] of set.bounds) {
      const box = new THREE.Box3(new THREE.Vector3(toX(b[0]), toY(b[1]), toZ(b[2])), new THREE.Vector3(toX(b[3]), toY(b[4]), toZ(b[5])));
      if (info.buildings[tag]) info.buildings[tag].union(box); else info.buildings[tag] = box;
    }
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
  for (const m of [statMat, fadeMat, glowMat, glowFadeMat, lampMat, winMat]) addOcclusionCut(m); // see-through walls in front of the player
  const statMesh = sets.stat.buildTiled(statMat);
  const fadeMesh = sets.fade.build(fadeMat);
  const glowMesh = sets.glow.build(glowMat, { cast: false, receive: false });
  const glowFadeMesh = sets.glowFade.build(glowFadeMat, { cast: false, receive: false });
  const lampMesh = sets.lampGlow.buildTiled(lampMat, { cast: false, receive: false });
  const winMesh = sets.winGlow.buildTiled(winMat, { cast: false, receive: false });
  root.add(statMesh, fadeMesh, glowMesh, glowFadeMesh, lampMesh, winMesh);

  // ---- the sea: one big plane at sea level all around (land voxels cover it inland), seabed below ----
  const BIG = 900;
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#3f93b4', roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.8, depthWrite: false,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(BIG, BIG), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, SEA_H * S - 0.15, 0);
  water.receiveShadow = true;
  root.add(water);
  const seabed = new THREE.Mesh(new THREE.PlaneGeometry(BIG, BIG), new THREE.MeshStandardMaterial({ color: '#6f6450', roughness: 1 }));
  seabed.rotation.x = -Math.PI / 2;
  seabed.position.set(0, (SEA_H - 7) * S, 0);
  root.add(seabed);
  const sea = layout.seaDir;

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
    houses: layout.houses.length, sea,
  };
  console.log(`[world] seed=${seed} built in ${Math.round(performance.now() - t0)}ms, ${info.pitsFilled} pit cells filled`, counts);

  const dispose = () => {
    scene.remove(root);
    root.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry) o.geometry.dispose(); // each voxel tile owns its box geometry (with building ids)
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

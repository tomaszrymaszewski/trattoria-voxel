// Voxel player: WASD movement (screen-aligned to the grid), collision, limb-swing walk cycle.
import * as THREE from 'three';
import { part, pivot, dampAngle, bake } from './characters.js';
import { moveWithCollision } from './collision.js';
import { S } from './voxels.js';

const SPEED = 3.2; // m/s
const GRAVITY = 22; // m/s²
const JUMP_V = 6.6; // m/s: about a 1 m hop, enough to get up two voxel steps
const SIT_DROP = 0.13; // hips (0.62 m) down onto a bench seat (0.48 m)

// Warm silhouette drawn only where the player is hidden behind something (houses, trees), so
// the player never gets lost behind buildings in the town.
const silhouetteMat = new THREE.MeshBasicMaterial({
  color: '#ffd9a0', transparent: true, opacity: 0.38, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false,
});
// Townspeople get a fainter, cooler silhouette so they can be found behind houses too.
export const npcSilhouetteMat = new THREE.MeshBasicMaterial({
  color: '#cfe6ff', transparent: true, opacity: 0.26, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false,
});
// Ordering trick: the player itself is moved into the transparent pass (opacity 1) with a later
// renderOrder than the silhouette. So the silhouette is tested only against the world's depth,
// and the player then draws over it wherever it is actually visible.
export function addOccludedSilhouette(root, mat = silhouetteMat) {
  const meshes = [];
  const own = new Map();
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) {
    if (!own.has(m.material)) {
      const c = m.material.clone();
      c.transparent = true;
      c.opacity = 1;
      own.set(m.material, c);
    }
    m.material = own.get(m.material);
    m.renderOrder = 11;
    const ghost = new THREE.Mesh(m.geometry, mat);
    ghost.position.copy(m.position);
    ghost.rotation.copy(m.rotation);
    ghost.scale.copy(m.scale);
    ghost.renderOrder = 10; // after the opaque world, so the depth test sees what's in front
    ghost.castShadow = ghost.receiveShadow = false;
    m.parent.add(ghost);
  }
}

export function createPlayer(scene, start) {
  const root = new THREE.Group();
  root.position.copy(start);
  root.rotation.y = Math.PI; // face the trattoria (-z)
  scene.add(root);
  const body = pivot(root, 0, 0, 0);

  const skin = '#e8b48e', shirt = '#3f7f8c', trousers = '#5a4632', shoes = '#2e2420', hair = '#4a2e1c';
  const legL = pivot(body, -0.11, 0.62, 0), legR = pivot(body, 0.11, 0.62, 0);
  const knees = [];
  for (const leg of [legL, legR]) {
    part(leg, 0.18, 0.31, 0.2, trousers, 0, -0.155, 0); // thigh
    const knee = pivot(leg, 0, -0.3, 0);
    part(knee, 0.18, 0.26, 0.2, trousers, 0, -0.13, 0); // shin
    part(knee, 0.2, 0.1, 0.27, shoes, 0, -0.27, 0.03);
    knees.push(knee);
  }
  part(body, 0.44, 0.56, 0.26, shirt, 0, 0.92, 0);
  part(body, 0.45, 0.08, 0.27, '#3a2a1e', 0, 0.66, 0);
  part(body, 0.2, 0.2, 0.04, '#e8dcc0', 0, 1.08, 0.13); // collar / undershirt
  const armL = pivot(body, -0.3, 1.17, 0), armR = pivot(body, 0.3, 1.17, 0);
  for (const arm of [armL, armR]) {
    part(arm, 0.15, 0.28, 0.17, shirt, 0, -0.12, 0);
    part(arm, 0.13, 0.26, 0.15, skin, 0, -0.38, 0);
  }
  const head = pivot(body, 0, 1.2, 0);
  part(head, 0.38, 0.38, 0.38, skin, 0, 0.19, 0);
  part(head, 0.41, 0.12, 0.41, hair, 0, 0.38, -0.005);
  part(head, 0.41, 0.24, 0.1, hair, 0, 0.26, -0.16);
  part(head, 0.06, 0.07, 0.02, '#1e1814', -0.085, 0.21, 0.19);
  part(head, 0.06, 0.07, 0.02, '#1e1814', 0.085, 0.21, 0.19);
  // satchel strap + bag
  part(body, 0.46, 0.06, 0.28, '#7a4e2e', 0, 1.0, 0).rotation.z = 0.7;
  part(body, 0.1, 0.22, 0.22, '#7a4e2e', 0.27, 0.72, 0.02);
  bake(root);
  addOccludedSilhouette(root);

  const vel = new THREE.Vector3();
  const want = new THREE.Vector3();
  let phase = 0, swing = 0, groundY = start.y, scrubT = 0;
  let vy = 0, airborne = false, jumpQueued = false, sit = 0, sitting = false;

  function update(dt, keys, frozen, grid, speedMul = 1, scrub = false) {
    want.set(0, 0, 0);
    if (!frozen) {
      if (keys.has('KeyW') || keys.has('ArrowUp')) want.z -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) want.z += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) want.x -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) want.x += 1;
      if (want.lengthSq() > 0) want.normalize().multiplyScalar(SPEED * speedMul);
    }
    vel.lerp(want, 1 - Math.exp(-12 * dt));
    if (vel.lengthSq() < 1e-5) vel.set(0, 0, 0);
    if (jumpQueued && !airborne && !frozen) { vy = JUMP_V; airborne = true; }
    jumpQueued = false;
    const feet = airborne ? Math.floor(groundY / S + 0.05) : -Infinity;
    const gy = moveWithCollision(grid, root.position, vel.x * dt, vel.z * dt, 0.22, feet);
    if (airborne || gy < groundY - 0.6) {
      // in the air (jumping, or dropping off a terrace)
      airborne = true;
      vy -= GRAVITY * dt;
      groundY += vy * dt;
      if (groundY <= gy) { groundY = gy; vy = 0; airborne = false; }
    } else groundY += (gy - groundY) * (1 - Math.exp(-14 * dt)); // small steps and stairs
    root.position.y = groundY;

    const speed = vel.length();
    if (speed > 0.15) root.rotation.y = dampAngle(root.rotation.y, Math.atan2(vel.x, vel.z), 14, dt);
    const moving = Math.min(1, speed / SPEED);
    swing += (moving - swing) * (1 - Math.exp(-10 * dt));
    phase += dt * (4 + 7 * moving);
    const s = Math.sin(phase) * 0.7 * swing;
    sit += ((sitting ? 1 : 0) - sit) * (1 - Math.exp(-8 * dt));
    const air = airborne ? 1 : 0;
    legL.rotation.x = s - sit * 1.5 - air * 0.5;
    legR.rotation.x = -s - sit * 1.5 + air * 0.3;
    // knees bend on the back swing, when sitting and when tucked in the air
    knees[0].rotation.x = Math.max(0, -s) * 0.9 + sit * 1.5 + air * 0.8;
    knees[1].rotation.x = Math.max(0, s) * 0.9 + sit * 1.5 + air * 0.4;
    if (scrub) {
      // washing dishes: both forearms in the sink, scrubbing in small circles
      scrubT += dt;
      armL.rotation.x = -1.05 + Math.sin(scrubT * 9) * 0.18;
      armR.rotation.x = -1.05 + Math.cos(scrubT * 9) * 0.18;
      armL.rotation.z = 0.25; armR.rotation.z = -0.25;
    } else if (sit > 0.05) {
      // sitting: hands resting on the knees
      armL.rotation.x = armR.rotation.x = -0.75 * sit;
      armL.rotation.z = armR.rotation.z = 0;
    } else {
      armL.rotation.x = -s * 0.9 - air * 2.4;
      armR.rotation.x = s * 0.9 - air * 2.4;
      armL.rotation.z = air * 0.3; armR.rotation.z = -air * 0.3;
    }
    body.position.y = Math.abs(Math.cos(phase)) * 0.05 * swing * (1 - air) - sit * SIT_DROP;
    head.rotation.z = Math.sin(phase * 0.5) * 0.03 * swing;
  }

  return { group: root, update,
    jump() { jumpQueued = true; },
    snapToGround(y) { groundY = y; vy = 0; airborne = false; root.position.y = y; },
    get airborne() { return airborne; },
    setSitting(v) { sitting = v; },
    faceTowards(p, dt) {
    root.rotation.y = dampAngle(root.rotation.y, Math.atan2(p.x - root.position.x, p.z - root.position.z), 8, dt);
  } };
}

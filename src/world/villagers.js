// Townspeople: one box-built character builder driven by a small "look" per NPC, plus the same
// idle / look-at-player / talking animation as Marco. Each villager bakes to a handful of meshes.
import * as THREE from 'three';
import { part, pivot, dampAngle, bake } from './characters.js';
import { addOccludedSilhouette, npcSilhouetteMat } from './player.js';

export const LOOKS = {
  rosa: { skin: '#e0ae88', hair: '#d8d4cc', hairStyle: 'bun', shirt: '#6f8fae', lower: 'skirt', lowerColor: '#3a3f55', apron: '#fbf8f2', hat: 'scarf', hatColor: '#c0453a', build: 1.08 },
  anna: { skin: '#e8b48e', hair: '#7a3e1e', hairStyle: 'long', shirt: '#e8a23a', lower: 'skirt', lowerColor: '#5a3a6a', apron: '#f2ead8' },
  giuseppe: { skin: '#c98d68', hair: '#5a5550', hairStyle: 'bald', shirt: '#4f7a4a', lower: 'trousers', lowerColor: '#4a3c30', apron: '#8a6a4a', hat: 'cap', hatColor: '#3a3430', beard: '#6a625a', build: 1.1 },
  luca: { skin: '#c78a5e', hair: '#2a1c14', hairStyle: 'curly', shirt: '#3fa0b8', lower: 'shorts', lowerColor: '#e8d8b0', shoes: '#c78a5e' },
  sofia: { skin: '#f0c4a0', hair: '#1e1612', hairStyle: 'bun', shirt: '#2f3f5f', lower: 'skirt', lowerColor: '#2a2a33', scarfNeck: '#d8b04a' },
  paolo: { skin: '#d9a07a', hair: '#e8e4dc', hairStyle: 'bald', shirt: '#e8e0c8', lower: 'trousers', lowerColor: '#4a5a6a', hat: 'beret', hatColor: '#2f3a5a', beard: '#efece6', glasses: true, build: 1.05 },
  giulia: { skin: '#f2c8a6', hair: '#c9862e', hairStyle: 'long', shirt: '#c0456a', lower: 'trousers', lowerColor: '#3a4f7a', hat: 'none' },
  chiara: { skin: '#e8b48e', hair: '#3a2416', hairStyle: 'long', shirt: '#f4f1e8', lower: 'skirt', lowerColor: '#4a8a9a', hat: 'straw', hatColor: '#e2c27a', shoes: '#e8b48e' },
  franco: { skin: '#b97a52', hair: '#3a2a1e', hairStyle: 'short', shirt: '#9a4a2e', lower: 'trousers', lowerColor: '#3f4f6a', hat: 'straw', hatColor: '#d9b552', beard: '#3a2a1e', build: 1.12 },
};

export function createVillager(scene, look, pos, yaw = 0, { ghost = true } = {}) {
  const L = { shoes: '#2e2420', hatColor: '#333', build: 1, ...look };
  const root = new THREE.Group();
  root.position.copy(pos);
  root.rotation.y = yaw;
  scene.add(root);
  const body = pivot(root, 0, 0, 0);
  const wide = L.build;

  // legs (pivots at the hip so they can walk and sit) / skirt
  const legs = [], knees = [];
  if (L.lower === 'skirt') {
    for (const x of [-0.1, 0.1]) {
      const leg = pivot(body, x, 0.62, 0);
      part(leg, 0.14, 0.22, 0.16, L.skin, 0, -0.2, 0);
      const knee = pivot(leg, 0, -0.3, 0);
      part(knee, 0.14, 0.24, 0.16, L.skin, 0, -0.12, 0);
      part(knee, 0.16, 0.08, 0.22, L.shoes, 0, -0.28, 0.03);
      legs.push(leg); knees.push(knee);
    }
    part(body, 0.5 * wide, 0.42, 0.34, L.lowerColor, 0, 0.5, 0);
  } else {
    const shorts = L.lower === 'shorts';
    for (const x of [-0.11, 0.11]) {
      const leg = pivot(body, x, 0.62, 0);
      part(leg, 0.19, shorts ? 0.26 : 0.32, 0.21, L.lowerColor, 0, shorts ? -0.13 : -0.16, 0);
      const knee = pivot(leg, 0, -0.3, 0);
      part(knee, shorts ? 0.15 : 0.19, 0.26, shorts ? 0.17 : 0.21, shorts ? L.skin : L.lowerColor, 0, -0.13, 0);
      part(knee, 0.21, 0.09, 0.27, L.shoes, 0, -0.275, 0.03);
      legs.push(leg); knees.push(knee);
    }
  }
  const torso = pivot(body, 0, 0.62, 0);
  part(torso, 0.48 * wide, 0.6, 0.32, L.shirt, 0, 0.3, 0);
  if (wide > 1.06) part(torso, 0.52 * wide, 0.26, 0.36, L.shirt, 0, 0.2, 0.02); // belly
  if (L.apron) part(torso, 0.42 * wide, L.lower === 'skirt' ? 0.75 : 0.7, 0.04, L.apron, 0, 0.12, 0.18);
  if (L.scarfNeck) part(torso, 0.3, 0.1, 0.06, L.scarfNeck, 0, 0.58, 0.16);
  const arms = [];
  for (const x of [-0.31 * wide, 0.31 * wide]) {
    const a = pivot(torso, x, 0.55, 0);
    part(a, 0.15, 0.3, 0.17, L.shirt, 0, -0.13, 0);
    part(a, 0.13, 0.27, 0.15, L.skin, 0, -0.41, 0);
    arms.push(a);
  }
  arms[0].rotation.z = -0.08; arms[1].rotation.z = 0.08;

  const head = pivot(torso, 0, 0.62, 0);
  part(head, 0.38, 0.38, 0.36, L.skin, 0, 0.19, 0);
  part(head, 0.06, 0.07, 0.02, '#1e1814', -0.085, 0.22, 0.185);
  part(head, 0.06, 0.07, 0.02, '#1e1814', 0.085, 0.22, 0.185);
  part(head, 0.07, 0.09, 0.07, shadeHex(L.skin, 0.9), 0, 0.15, 0.2); // nose
  if (L.glasses) {
    part(head, 0.32, 0.03, 0.02, '#2a2420', 0, 0.23, 0.195);
    part(head, 0.1, 0.09, 0.02, '#cfe3ea', -0.085, 0.22, 0.2);
    part(head, 0.1, 0.09, 0.02, '#cfe3ea', 0.085, 0.22, 0.2);
  }
  if (L.beard) {
    part(head, 0.4, 0.14, 0.12, L.beard, 0, 0.05, 0.14);
    part(head, 0.22, 0.05, 0.04, L.beard, 0, 0.12, 0.2);
  }
  // hair
  const hs = L.hairStyle;
  if (hs !== 'bald') part(head, 0.41, 0.11, 0.4, L.hair, 0, 0.38, -0.005);
  else part(head, 0.41, 0.12, 0.3, L.hair, 0, 0.24, -0.06); // ring of hair around the back
  if (hs === 'short' || hs === 'curly') part(head, 0.41, 0.2, 0.1, L.hair, 0, 0.28, -0.16);
  if (hs === 'curly') for (const [x, z] of [[-0.14, 0.05], [0.12, -0.04], [0, 0.12], [-0.05, -0.12]]) part(head, 0.16, 0.12, 0.16, L.hair, x, 0.45, z);
  if (hs === 'long') {
    part(head, 0.42, 0.5, 0.12, L.hair, 0, 0.14, -0.16);
    part(head, 0.06, 0.34, 0.3, L.hair, -0.2, 0.2, -0.02);
    part(head, 0.06, 0.34, 0.3, L.hair, 0.2, 0.2, -0.02);
  }
  if (hs === 'bun') {
    part(head, 0.41, 0.22, 0.1, L.hair, 0, 0.28, -0.16);
    part(head, 0.18, 0.18, 0.16, L.hair, 0, 0.42, -0.22);
  }
  // hats
  if (L.hat === 'straw') {
    part(head, 0.7, 0.05, 0.7, L.hatColor, 0, 0.42, 0);
    part(head, 0.42, 0.16, 0.42, L.hatColor, 0, 0.5, 0);
    part(head, 0.43, 0.04, 0.43, '#8a3a2a', 0, 0.45, 0);
  } else if (L.hat === 'cap') {
    part(head, 0.42, 0.12, 0.42, L.hatColor, 0, 0.44, 0);
    part(head, 0.3, 0.04, 0.16, L.hatColor, 0, 0.4, 0.26);
  } else if (L.hat === 'beret') {
    part(head, 0.44, 0.1, 0.44, L.hatColor, 0.02, 0.43, 0);
  } else if (L.hat === 'scarf') {
    part(head, 0.42, 0.14, 0.42, L.hatColor, 0, 0.4, -0.01);
    part(head, 0.12, 0.12, 0.08, L.hatColor, 0, 0.3, -0.22);
  }
  const jaw = pivot(head, 0, 0.08, 0.185);
  part(jaw, 0.11, 0.035, 0.02, '#6a2a22', 0, 0, 0.005);
  bake(root);
  if (ghost) addOccludedSilhouette(root, npcSilhouetteMat);

  const anchor = pivot(head, 0, 0.85, 0);
  const tmp = new THREE.Vector3();
  const home = yaw;
  let baseYaw = yaw, talkT = 0, walkPhase = 0, swing = 0, sit = 0;
  const phase = Math.random() * 10; // idle desync only (purely visual)
  // motion (set by the town-life brain): { moving, speed, yaw, sitting, facing }
  const motion = { moving: false, speed: 0, yaw, sitting: false, facing: yaw };

  function update(dt, t, playerPos, open, speaking) {
    t += phase;
    const breath = Math.sin(t * 1.8);
    torso.scale.y = 1 + breath * 0.012;
    const dx = playerPos.x - root.position.x, dz = playerPos.z - root.position.z;
    const toPlayer = Math.atan2(dx, dz);
    const near = dx * dx + dz * dz < 16 && !motion.moving;
    const rest = motion.facing;
    const rel = Math.atan2(Math.sin(toPlayer - rest), Math.cos(toPlayer - rest));
    const want = open ? toPlayer : motion.moving ? motion.yaw : near && !motion.sitting ? rest + Math.max(-0.7, Math.min(0.7, rel * 0.6)) : rest;
    baseYaw = dampAngle(baseYaw, want, open || motion.moving ? 8 : 2, dt);
    root.rotation.y = baseYaw;
    // walk cycle / sitting
    const mv = motion.moving ? Math.min(1, motion.speed / 1.2) : 0;
    swing += (mv - swing) * (1 - Math.exp(-10 * dt));
    walkPhase += dt * (3 + 6 * mv);
    sit += ((motion.sitting ? 1 : 0) - sit) * (1 - Math.exp(-8 * dt));
    const sw = Math.sin(walkPhase) * 0.65 * swing;
    legs[0].rotation.x = sw - sit * 1.5;
    legs[1].rotation.x = -sw - sit * 1.5;
    knees[0].rotation.x = Math.max(0, -sw) * 0.8 + sit * 1.5;
    knees[1].rotation.x = Math.max(0, sw) * 0.8 + sit * 1.5;
    body.position.y = Math.abs(Math.cos(walkPhase)) * 0.04 * swing - sit * 0.13;
    const relHead = Math.atan2(Math.sin(toPlayer - baseYaw), Math.cos(toPlayer - baseYaw));
    const headYaw = open ? 0 : near ? Math.max(-0.8, Math.min(0.8, relHead)) : Math.sin(t * 0.5) * 0.3;
    head.rotation.y += (headYaw - head.rotation.y) * (1 - Math.exp(-4 * dt));
    talkT = speaking ? talkT + dt : 0;
    const talk = speaking ? Math.abs(Math.sin(talkT * 11)) : 0;
    jaw.scale.y = 1 + talk * 1.6;
    jaw.position.y = 0.08 - talk * 0.03;
    if (speaking) body.position.y += Math.abs(Math.sin(talkT * 5.5)) * 0.025;
    head.rotation.x = speaking ? Math.sin(talkT * 3.1) * 0.06 : head.rotation.x * 0.9;
    arms[1].rotation.x = speaking ? -0.3 - Math.abs(Math.sin(talkT * 2.3)) * 0.6 : -sw * 0.8 + Math.sin(t * 0.9) * 0.04 - sit * 0.5;
    arms[0].rotation.x = speaking ? -Math.abs(Math.sin(talkT * 1.7 + 1)) * 0.3 : sw * 0.8 - Math.sin(t * 0.9) * 0.04 - sit * 0.5;
  }

  return { group: root, update, motion, headWorld: () => anchor.getWorldPosition(tmp) };
}

function shadeHex(hex, k) {
  return '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
}

// A random townsperson look (seeded), for passers-by and trattoria customers.
export function randomLook(rng) {
  const skins = ['#f2c8a6', '#e8b48e', '#d9a07a', '#c78a5e', '#b97a52', '#8a5a3a'];
  const hairs = ['#1e1612', '#3a2416', '#5a3a22', '#7a3e1e', '#c9862e', '#d8d4cc', '#2a1c14'];
  const shirts = ['#3f7f8c', '#c0456a', '#e8a23a', '#4f7a4a', '#2f3f5f', '#f4f1e8', '#9a4a2e', '#6f8fae', '#d9473a', '#e8d27a'];
  const lowers = ['#3a4f7a', '#4a3c30', '#2a2a33', '#5a3a6a', '#e8d8b0', '#4a5a6a'];
  const lower = rng.pick(['trousers', 'trousers', 'skirt', 'shorts']);
  return {
    skin: rng.pick(skins), hair: rng.pick(hairs), hairStyle: rng.pick(['short', 'long', 'bun', 'curly', 'bald', 'short']),
    shirt: rng.pick(shirts), lower, lowerColor: rng.pick(lowers),
    hat: rng.chance(0.25) ? rng.pick(['straw', 'cap', 'beret']) : 'none', hatColor: rng.pick(['#e2c27a', '#3a3430', '#2f3a5a', '#d9b552']),
    beard: rng.chance(0.15) ? rng.pick(hairs) : null, glasses: rng.chance(0.15), build: rng.range(0.95, 1.1),
  };
}

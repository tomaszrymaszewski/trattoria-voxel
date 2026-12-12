// Marco, the owner: chef hat, moustache, apron. Idle breathing + head turns; faces the player
// and does a jaw/bob animation while talking.
import * as THREE from 'three';
import { part, pivot, dampAngle, bake } from './characters.js';

export function createMarco(scene, pos) {
  const root = new THREE.Group();
  root.position.copy(pos);
  scene.add(root);
  const body = pivot(root, 0, 0, 0);
  const skin = '#d9a07a', shirt = '#f1ece2', apron = '#fbf8f2', trousers = '#2f2b2a', red = '#b8332c';

  for (const x of [-0.12, 0.12]) {
    part(body, 0.2, 0.6, 0.22, trousers, x, 0.3, 0);
    part(body, 0.22, 0.1, 0.28, '#1e1a18', x, 0.05, 0.03);
  }
  const torso = pivot(body, 0, 0.62, 0);
  part(torso, 0.52, 0.62, 0.36, shirt, 0, 0.31, 0);
  part(torso, 0.56, 0.3, 0.4, shirt, 0, 0.2, 0.02); // belly
  part(torso, 0.46, 0.8, 0.04, apron, 0, 0.12, 0.23); // apron front, down over the legs
  part(torso, 0.56, 0.06, 0.42, '#e6e0d4', 0, 0.42, 0.01); // apron string
  part(torso, 0.3, 0.1, 0.06, red, 0, 0.6, 0.18); // neckerchief
  part(torso, 0.12, 0.14, 0.04, red, 0.04, 0.5, 0.2);
  const arms = [];
  for (const x of [-0.34, 0.34]) {
    const a = pivot(torso, x, 0.56, 0);
    part(a, 0.16, 0.3, 0.18, shirt, 0, -0.13, 0);
    part(a, 0.14, 0.28, 0.16, skin, 0, -0.42, 0);
    arms.push(a);
  }
  // arms resting forward on the counter
  arms[0].rotation.x = arms[1].rotation.x = -0.5;
  arms[0].rotation.z = -0.15; arms[1].rotation.z = 0.15;

  const head = pivot(torso, 0, 0.64, 0);
  part(head, 0.4, 0.4, 0.38, skin, 0, 0.2, 0);
  part(head, 0.08, 0.1, 0.08, '#c98d68', 0, 0.17, 0.22); // nose
  part(head, 0.06, 0.06, 0.02, '#1e1814', -0.09, 0.25, 0.195);
  part(head, 0.06, 0.06, 0.02, '#1e1814', 0.09, 0.25, 0.195);
  part(head, 0.12, 0.035, 0.02, '#2a1c14', -0.09, 0.31, 0.195); // brows
  part(head, 0.12, 0.035, 0.02, '#2a1c14', 0.09, 0.31, 0.195);
  part(head, 0.41, 0.14, 0.4, '#3a2a20', 0, 0.12, -0.02).scale.set(0.42, 0.18, 0.36); // sideburns band
  const jaw = pivot(head, 0, 0.06, 0.19);
  part(jaw, 0.12, 0.04, 0.02, '#6a2a22', 0, 0, 0.005); // mouth
  const moustache = part(head, 0.3, 0.07, 0.05, '#2a1c14', 0, 0.105, 0.205);
  part(head, 0.07, 0.07, 0.05, '#2a1c14', -0.15, 0.075, 0.205);
  part(head, 0.07, 0.07, 0.05, '#2a1c14', 0.15, 0.075, 0.205);
  // chef hat
  part(head, 0.42, 0.08, 0.4, '#efeae0', 0, 0.43, 0);
  part(head, 0.38, 0.28, 0.36, '#fbf8f2', 0, 0.6, 0);
  part(head, 0.44, 0.1, 0.42, '#fbf8f2', 0, 0.75, 0);
  moustache.userData.keep = true;
  bake(root);

  const anchor = pivot(head, 0, 0.95, 0);
  const tmp = new THREE.Vector3();
  let talkT = 0, baseYaw = 0;

  function update(dt, t, playerPos, open, speaking) {
    // breathing
    const breath = Math.sin(t * 1.8);
    torso.scale.y = 1 + breath * 0.012;
    torso.position.y = 0.62 + breath * 0.006;
    // facing
    const toPlayer = Math.atan2(playerPos.x - root.position.x, playerPos.z - root.position.z);
    const near = root.position.distanceTo(playerPos) < 4;
    const want = open ? toPlayer : near ? Math.max(-0.6, Math.min(0.6, toPlayer * 0.5)) : 0;
    baseYaw = dampAngle(baseYaw, want, open ? 6 : 2, dt);
    root.rotation.y = baseYaw;
    // idle head turn, or look at the player
    const idleTurn = Math.sin(t * 0.6) * 0.35 + Math.sin(t * 1.7) * 0.08;
    const rel = Math.atan2(Math.sin(toPlayer - baseYaw), Math.cos(toPlayer - baseYaw));
    const headYaw = open ? 0 : near ? Math.max(-0.8, Math.min(0.8, rel)) : idleTurn;
    head.rotation.y += (headYaw - head.rotation.y) * (1 - Math.exp(-4 * dt));
    // talking
    talkT = speaking ? talkT + dt : 0;
    const talk = speaking ? Math.abs(Math.sin(talkT * 11)) : 0;
    jaw.position.y = 0.06 - talk * 0.04;
    jaw.scale.y = 1 + talk * 1.5;
    moustache.position.y = 0.105 + talk * 0.01;
    body.position.y = speaking ? Math.abs(Math.sin(talkT * 5.5)) * 0.03 : 0;
    head.rotation.x = speaking ? Math.sin(talkT * 3.1) * 0.06 : head.rotation.x * 0.9;
    arms[1].rotation.x = speaking ? -0.5 - Math.abs(Math.sin(talkT * 2.3)) * 0.7 : -0.5;
  }

  return {
    group: root,
    update,
    headWorld: () => anchor.getWorldPosition(tmp),
  };
}

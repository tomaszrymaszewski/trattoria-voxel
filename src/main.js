// Entry point (task T1: visuals). Seeded voxel trattoria, player, Marco, post-processing.
import * as THREE from 'three';
import { createConversation } from './voice/conversation.js';
import { seedFromUrl } from './world/rng.js';
import { buildWorld } from './world/world.js';
import { createPlayer } from './world/player.js';
import { createMarco } from './world/marco.js';
import { createFollowCamera } from './world/camera.js';
import { createPostFX } from './world/postfx.js';
import { S } from './world/voxels.js';

const seed = seedFromUrl();
console.log(`[trattoria] seed ${seed}  (use ?seed=${seed} to revisit)`);

// ---- renderer / scene ------------------------------------------------------------------
const app = document.getElementById('app');
const ui = document.getElementById('ui');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const FOG = new THREE.Color('#e9c9a0');
scene.background = FOG.clone();
scene.fog = new THREE.Fog(FOG, 26, 62);

// golden-hour sun
const sunDir = new THREE.Vector3(-0.75, 0.52, 0.45).normalize();
const sun = new THREE.DirectionalLight('#ffbf7a', 3.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const SH = 15; // shadow frustum half-size (m), follows the player
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 80 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.025;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight('#cdd5ef', '#6a5238', 1.3));

// ---- world ----------------------------------------------------------------------------
const world = buildWorld(scene, seed);
const { grid, info, fadeGroup } = world;

const pointLights = info.lamps.map((p) => {
  const l = new THREE.PointLight('#ffb867', 4.5, 7, 2);
  l.position.copy(p);
  scene.add(l);
  return l;
});
const candleLight = new THREE.PointLight('#ffa040', 1.4, 3.5, 2);
if (info.candle) {
  candleLight.position.copy(info.candle);
  scene.add(candleLight);
}

const spawn = new THREE.Vector3(info.doorCenter.x, 0, info.doorCenter.z + 2.2);
const player = createPlayer(scene, spawn);
const marco = createMarco(scene, info.marcoPos);
const cam = createFollowCamera(window.innerWidth / window.innerHeight);
cam.snap(spawn);
const fx = createPostFX(renderer, scene, cam.camera);

// ---- UI -------------------------------------------------------------------------------
const conv = createConversation({ uiRoot: ui });
const prompt = document.createElement('div');
prompt.className = 'talk-prompt';
prompt.innerHTML = '<kbd>E</kbd> to talk';
ui.appendChild(prompt);
const seedLabel = document.createElement('div');
seedLabel.className = 'seed-label';
seedLabel.textContent = `seed ${seed}`;
ui.appendChild(seedLabel);

// ---- input ----------------------------------------------------------------------------
const keys = new Set();
const typing = (e) => e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
let nearMarco = false;
window.addEventListener('keydown', (e) => {
  if (typing(e)) return;
  if (e.code === 'Space') return; // reserved for the voice module (push-to-talk)
  keys.add(e.code);
  if (e.code === 'KeyE' && !e.repeat && nearMarco && !conv.isOpen()) conv.open();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ---- resize ---------------------------------------------------------------------------
window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  cam.camera.aspect = w / h;
  cam.camera.updateProjectionMatrix();
  fx.setSize(w, h);
});

// ---- per-frame helpers ------------------------------------------------------------------
let fade = 1;
function updateFade(dt, inside) {
  const target = inside ? 0 : 1;
  fade += (target - fade) * (1 - Math.exp(-7 * dt));
  if (Math.abs(fade - target) < 0.004) fade = target;
  const transparent = fade < 0.999;
  for (const m of fadeGroup.mats) {
    if (m.transparent !== transparent) { m.transparent = transparent; m.needsUpdate = true; }
    m.opacity = fade;
    m.depthWrite = fade > 0.5;
  }
  fadeGroup.sign.opacity = fade;
  for (const mesh of fadeGroup.meshes) mesh.visible = fade > 0.01;
  for (const mesh of fadeGroup.shadowCasters) mesh.castShadow = fade > 0.5;
}

const fwd = sunDir.clone().negate();
const lRight = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
const lUp = new THREE.Vector3().crossVectors(lRight, fwd).normalize();
const texel = (2 * SH) / sun.shadow.mapSize.x;
const shadowCenter = new THREE.Vector3();
function updateShadowCamera(focus) {
  // keep the shadow frustum centred on the player, snapped to texels to avoid shimmering
  const px = Math.round(focus.dot(lRight) / texel) * texel;
  const py = Math.round(focus.dot(lUp) / texel) * texel;
  const pz = focus.dot(fwd);
  shadowCenter.copy(lRight).multiplyScalar(px).addScaledVector(lUp, py).addScaledVector(fwd, pz);
  sun.target.position.copy(shadowCenter);
  sun.position.copy(shadowCenter).addScaledVector(sunDir, 40);
}

const headV = new THREE.Vector3();
function projectToScreen(world) {
  headV.copy(world).project(cam.camera);
  const x = (headV.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-headV.y * 0.5 + 0.5) * window.innerHeight;
  const onScreen = headV.z < 1 && headV.z > -1 && x >= 0 && x <= window.innerWidth && y >= 0 && y <= window.innerHeight;
  return { x, y, onScreen };
}

const isInside = (p) => p.x > info.bounds.minX && p.x < info.bounds.maxX && p.z > info.bounds.minZ && p.z < info.bounds.maxZ;

// ---- loop -----------------------------------------------------------------------------
const clock = new THREE.Clock();
let t = 0;
const focus = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  t += dt;
  const open = conv.isOpen();
  const speaking = open && conv.isSpeaking();

  player.update(dt, keys, open, grid);
  const pp = player.group.position;
  if (open) player.faceTowards(marco.group.position, dt);
  const inside = isInside(pp);
  updateFade(dt, inside);
  marco.update(dt, t, pp, open, speaking);

  nearMarco = pp.distanceTo(marco.group.position) < 2.5;

  cam.update(dt, pp, inside);
  focus.copy(pp);
  updateShadowCamera(focus);

  // lamp + candle flicker
  pointLights.forEach((l, n) => (l.intensity = 4.5 + Math.sin(t * 7 + n * 2.1) * 0.12 + Math.sin(t * 13.3 + n) * 0.08));
  candleLight.intensity = 1.4 + Math.sin(t * 17) * 0.18 + Math.sin(t * 23.7) * 0.12;

  // anchor subtitles + prompt above Marco's head
  const s = projectToScreen(marco.headWorld());
  conv.setAnchor(s.x, s.y, s.onScreen);
  const showPrompt = nearMarco && !open && s.onScreen;
  prompt.classList.toggle('visible', showPrompt);
  if (showPrompt) prompt.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;

  fx.render();
});

// small debug handle (handy for screenshots / tuning)
window.__trattoria = { seed, player, marco, conv, scene, renderer, S };

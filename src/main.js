// Entry point: renderer, game loop, start screen / pause flow, saving.
import * as THREE from 'three';
import { createConversation } from './voice/conversation.js';
import { seedFromUrl } from './world/rng.js';
import { buildWorld } from './world/world.js';
import { createPlayer } from './world/player.js';
import { createMarco } from './world/marco.js';
import { createFollowCamera } from './world/camera.js';
import { createPostFX } from './world/postfx.js';
import { S, cellX, cellZ, gidx, GW, GD } from './world/voxels.js';
import { createMenus } from './ui/menu.js';
import { getProfile, setProfile } from './game/session.js';
import { loadSave, writeSave, clearSave } from './game/save.js';
import { createState, resetState, restoreState, serializeState, tickState, tiredFactor } from './game/state.js';
import { createDayNight, createLampPool } from './world/daynight.js';
import { createHud } from './ui/hud.js';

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

// sun (and moon at night): direction, colour and intensity are driven by the day/night cycle
const sunDir = new THREE.Vector3(-0.75, 0.52, 0.45).normalize();
const sun = new THREE.DirectionalLight('#ffbf7a', 3.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const SH = 15; // shadow frustum half-size (m), follows the player
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 80 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.025;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight('#cdd5ef', '#6a5238', 1.3);
scene.add(hemi);
const TITLE_HOUR = 17.4; // the start screen always shows golden hour

// ---- game state / save -------------------------------------------------------------------
const urlSeedParam = new URLSearchParams(location.search).get('seed'); // explicit ?seed= wins over the save
const save0 = loadSave();
let seed = urlSeedParam === null && save0 ? save0.seed : seedFromUrl();
const state = createState();
state.seed = seed;
let dirty = false;

// ---- world (rebuilt when the seed changes) ---------------------------------------------------
let world = null, grid = null, info = null, fadeGroup = null;
let marco = null;
let pointLights = [], candleLight = null;
let dayNight = null;
const interior = { level: 1 };
const lampPool = createLampPool(scene, 4);
const player = createPlayer(scene, new THREE.Vector3());
const cam = createFollowCamera(window.innerWidth / window.innerHeight);
const fx = createPostFX(renderer, scene, cam.camera);
const spawn = new THREE.Vector3();
const center = new THREE.Vector3();

function disposeObject(o) {
  o.traverse((c) => { if (c.geometry) c.geometry.dispose(); });
}

function loadWorld(newSeed) {
  if (world) {
    world.dispose();
    pointLights.forEach((l) => scene.remove(l));
    scene.remove(candleLight);
    if (marco) { scene.remove(marco.group); disposeObject(marco.group); }
  }
  seed = newSeed;
  console.log(`[trattoria] seed ${seed}  (use ?seed=${seed} to revisit)`);
  world = buildWorld(scene, seed);
  ({ grid, info, fadeGroup } = world);

  pointLights = info.lamps.map((p) => {
    const l = new THREE.PointLight('#ffb867', 4.5, 7, 2);
    l.position.copy(p);
    scene.add(l);
    return l;
  });
  candleLight = new THREE.PointLight('#ffa040', 1.4, 3.5, 2);
  if (info.candle) candleLight.position.copy(info.candle);
  scene.add(candleLight);

  dayNight = createDayNight({ scene, sun, hemi, mats: world.mats, lampLights: lampPool.lights, interior });
  lampPool.setLamps(info.streetLamps);

  spawn.set(info.doorCenter.x, 0, info.doorCenter.z + 2.2);
  center.set(info.doorCenter.x, 0, info.doorCenter.z + 2);
  marco = createMarco(scene, info.marcoPos);
  placePlayer(spawn.x, spawn.z);
  seedLabel.textContent = `seed ${seed}`;
}

function placePlayer(x, z) {
  player.group.position.set(x, 0, z);
  cam.snap(player.group.position);
}

// ---- UI -------------------------------------------------------------------------------
const conv = createConversation({
  uiRoot: ui,
  getProfile,
  onHistory: () => { dirty = true; },
});
const prompt = document.createElement('div');
prompt.className = 'talk-prompt';
prompt.innerHTML = '<kbd>E</kbd> to talk';
ui.appendChild(prompt);
const hud = createHud(ui);
const seedLabel = document.createElement('div');
seedLabel.className = 'seed-label';
ui.appendChild(seedLabel);

// ---- flow: title -> playing <-> paused ------------------------------------------------------
let mode = 'title';

function resumable() {
  const sv = loadSave();
  return sv && sv.seed === seed ? sv : null;
}

function showTitle() {
  mode = 'title';
  hud.show(false);
  conv.close();
  keys.clear();
  const sv = resumable();
  const other = loadSave();
  menus.showTitle({
    hasSave: !!sv,
    saveInfo: sv ? `Saved game · day ${sv.day || 1}` : '',
    urlSeedNote: !sv && other ? `Playing seed ${seed} starts a new game (your saved game uses seed ${other.seed}).` : '',
  });
}

function saveNow() {
  if (mode === 'title' && !dirty) return;
  const p = player.group.position;
  writeSave({
    ...serializeState(state),
    player: { x: p.x, z: p.z },
    conversations: { marco: conv.getHistory() },
  });
  dirty = false;
}

function walkable(x, z) {
  const i = cellX(x), j = cellZ(z);
  return i >= 0 && j >= 0 && i < GW && j < GD && !grid.blocked[gidx(i, j)];
}

function beginPlay() {
  mode = 'playing';
  menus.hide();
  hud.show(true);
  cam.snap(player.group.position);
}

function startNewGame() {
  // an explicit ?seed= is kept; otherwise a fresh random world
  const next = urlSeedParam !== null ? seedFromUrl() : Math.floor(Math.random() * 1e9) >>> 0;
  if (next !== seed || !world) loadWorld(next);
  resetState(state, seed);
  conv.setHistory([]);
  placePlayer(spawn.x, spawn.z);
  clearSave();
  dirty = true;
  saveNow();
  beginPlay();
}

function continueGame(sv) {
  restoreState(state, sv);
  state.seed = seed;
  conv.setHistory(sv.conversations?.marco);
  const x = sv.player?.x, z = sv.player?.z;
  if (Number.isFinite(x) && Number.isFinite(z) && walkable(x, z)) placePlayer(x, z);
  else placePlayer(spawn.x, spawn.z);
  beginPlay();
}

function pauseGame() {
  mode = 'paused';
  hud.show(false);
  keys.clear();
  saveNow();
  menus.showPause();
}

function resumeGame() {
  mode = 'playing';
  menus.hide();
  hud.show(true);
}

const menus = createMenus({
  root: ui,
  onPlay(profile) {
    setProfile(profile);
    const sv = resumable();
    if (sv) continueGame(sv); else startNewGame();
  },
  onNewGame(profile) {
    setProfile(profile);
    startNewGame();
  },
  onResume: resumeGame,
  onQuit() {
    saveNow();
    showTitle();
  },
});

// ---- input ----------------------------------------------------------------------------
const keys = new Set();
const typing = (e) => e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
let nearMarco = false;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !e.repeat) {
    if (mode === 'playing' && !conv.isOpen()) pauseGame(); // while talking, Esc only leaves the conversation
    else if (menus.current() === 'settings') menus.showSettingsBack();
    else if (mode === 'paused') resumeGame();
    return;
  }
  if (mode !== 'playing' || typing(e)) return;
  if (e.code === 'Space') return; // reserved for the voice module (push-to-talk)
  keys.add(e.code);
  if (e.code === 'KeyE' && !e.repeat && nearMarco && !conv.isOpen()) conv.open();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => document.hidden && mode !== 'title' && saveNow());
window.addEventListener('pagehide', () => mode !== 'title' && saveNow());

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

const fwd = new THREE.Vector3(), lRight = new THREE.Vector3(), lUp = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const texel = (2 * SH) / sun.shadow.mapSize.x;
const shadowCenter = new THREE.Vector3();
function updateShadowCamera(focus) {
  fwd.copy(sunDir).negate();
  lRight.crossVectors(fwd, UP).normalize();
  lUp.crossVectors(lRight, fwd).normalize();
  // keep the shadow frustum centred on the player, snapped to texels to avoid shimmering
  const px = Math.round(focus.dot(lRight) / texel) * texel;
  const py = Math.round(focus.dot(lUp) / texel) * texel;
  const pz = focus.dot(fwd);
  shadowCenter.copy(lRight).multiplyScalar(px).addScaledVector(lUp, py).addScaledVector(fwd, pz);
  sun.target.position.copy(shadowCenter);
  sun.position.copy(shadowCenter).addScaledVector(sunDir, 40);
}

const headV = new THREE.Vector3();
function projectToScreen(p) {
  headV.copy(p).project(cam.camera);
  const x = (headV.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-headV.y * 0.5 + 0.5) * window.innerHeight;
  const onScreen = headV.z < 1 && headV.z > -1 && x >= 0 && x <= window.innerWidth && y >= 0 && y <= window.innerHeight;
  return { x, y, onScreen };
}

const isInside = (p) => p.x > info.bounds.minX && p.x < info.bounds.maxX && p.z > info.bounds.minZ && p.z < info.bounds.maxZ;

// ---- boot -----------------------------------------------------------------------------
loadWorld(seed);
showTitle();

// ---- loop -----------------------------------------------------------------------------
const clock = new THREE.Clock();
let t = 0, saveTimer = 0;
let tired = 0; // smoothed 0..1 tiredness effect
const focus = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  t += dt;
  const playing = mode === 'playing';
  const open = conv.isOpen();
  const speaking = open && conv.isSpeaking();
  const pp = player.group.position;

  if (playing) {
    tickState(state, dt);
    tired += (tiredFactor(state) - tired) * (1 - Math.exp(-2 * dt));
    player.update(dt, keys, open, grid, 1 - 0.3 * tired); // up to 30% slower when exhausted
    if (open) player.faceTowards(marco.group.position, dt);
    saveTimer += dt;
    if (saveTimer > 10) { saveTimer = 0; saveNow(); }
  }
  const inside = mode !== 'title' && isInside(pp);
  updateFade(dt, inside);
  marco.update(dt, t, pp, open, speaking);
  nearMarco = playing && pp.distanceTo(marco.group.position) < 2.5;

  if (window.__trattoria?.overview) { /* camera positioned by a test script */ }
  else if (mode === 'title') cam.orbit(t, center);
  else if (playing) cam.update(dt, pp, inside);
  focus.copy(mode === 'title' ? center : pp);
  const hour = mode === 'title' ? TITLE_HOUR : state.hour;
  sunDir.copy(dayNight.update(hour));
  updateShadowCamera(focus);
  lampPool.update(dt, focus);
  if (mode !== 'title') hud.update(state, dayNight.isNight());

  // lamp + candle flicker (brighter at night)
  const lv = interior.level;
  pointLights.forEach((l, n) => (l.intensity = lv * (4.5 + Math.sin(t * 7 + n * 2.1) * 0.12 + Math.sin(t * 13.3 + n) * 0.08)));
  candleLight.intensity = lv * (1.4 + Math.sin(t * 17) * 0.18 + Math.sin(t * 23.7) * 0.12);

  // anchor subtitles + prompt above Marco's head
  const s = projectToScreen(marco.headWorld());
  conv.setAnchor(s.x, s.y, s.onScreen);
  const showPrompt = nearMarco && !open && s.onScreen;
  prompt.classList.toggle('visible', showPrompt);
  if (showPrompt) prompt.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;

  fx.setTired(mode === 'playing' || mode === 'paused' ? tired : 0);
  fx.render();
});

// small debug handle (handy for screenshots / tuning)
window.__trattoria = {
  get seed() { return seed; },
  get world() { return world; },
  get marco() { return marco; },
  get mode() { return mode; },
  get dayNight() { return dayNight; },
  player, conv, state, scene, renderer, menus, cam, fx,
  overview: false, // debug: freeze the camera (for top-down screenshots)
};

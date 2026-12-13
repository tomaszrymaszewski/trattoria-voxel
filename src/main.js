// Entry point: renderer, game loop, start screen / pause flow, saving.
import * as THREE from 'three';
import { createConversation } from './voice/conversation.js';
import { seedFromUrl, makeRng } from './world/rng.js';
import { buildWorld } from './world/world.js';
import { createPlayer } from './world/player.js';
import { createMarco } from './world/marco.js';
import { createFollowCamera } from './world/camera.js';
import { createPostFX } from './world/postfx.js';
import { S, cellX, cellZ, gidx, GW, GD } from './world/voxels.js';
import { createMenus } from './ui/menu.js';
import { loadSave, writeSave, clearSave } from './game/save.js';
import { createState, resetState, restoreState, serializeState, tickState, tiredFactor, addCoins, eat, rest, sleepUntilMorning, hostRoll, clockText } from './game/state.js';
import { createDayNight, createLampPool } from './world/daynight.js';
import { createHud } from './ui/hud.js';
import { createVillager, LOOKS } from './world/villagers.js';
import { createWork, STOP_HUNGER } from './game/work.js';
import { computeHints } from './game/hints.js';
import { createTownLife } from './game/townlife.js';
import { createInteractions } from './game/interact.js';
import { createQuests } from './game/quests.js';
import { updateOcclusion } from './world/occlude.js';
import { isBoxedIn } from './world/collision.js';
import { reachableFrom } from './world/traps.js';
import { NPCS, HOTEL_NAME, HOTEL_PRICE, INTERRUPTS, WORK_PAY_PER_HOUR, SLEEPY_BELOW } from '../shared/npcs.js';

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
let life = null; // town life: walking townspeople, customers, cats
let pendingBed = null; // { npcId, where }: agreed to sleep somewhere; E near the host goes to bed
let talkQuest = null; // { npc, id, phase }: quest context of the conversation being opened
let approach = null; // { id, opener }: an NPC walked up to the player and started talking
let npcs = []; // { id, name, def, obj: { group, update, headWorld }, range }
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
    for (const n of npcs) { scene.remove(n.obj.group); disposeObject(n.obj.group); }
    npcs = [];
    life?.dispose();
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
  // townspeople (Marco keeps his own model); spots come from the seeded town layout
  for (const [id, spot] of Object.entries(info.npcSpots)) {
    const def = NPCS[id];
    if (!def) continue;
    const obj = id === 'marco' ? createMarco(scene, spot.pos) : createVillager(scene, LOOKS[id] || {}, spot.pos, spot.yaw, { ghost: id !== 'rosa' }); // Rosa is indoors
    npcs.push({ id, name: def.name, def, obj, range: id === 'marco' ? 2.5 : 2.4 });
  }
  marco = npcs.find((n) => n.id === 'marco').obj;
  reach = reachableFrom(grid, cellX(spawn.x), cellZ(spawn.z));
  quests.setupWorld(scene, grid, info, makeRng(seed).fork('quests')); // hiding spots, before the cats
  life = createTownLife({
    scene, grid, info, npcs, rng: makeRng(seed).fork('life'),
    busy: (id) => conv.current()?.id === id || pendingBed?.npcId === id,
  });
  pendingBed = null; approach = null;
  // npc '!' / '?' markers
  for (const m of npcMarks.values()) m.remove();
  npcMarks.clear();
  for (const n of npcs) { const m = document.createElement('div'); m.className = 'npc-mark'; m.hidden = true; ui.appendChild(m); npcMarks.set(n.id, m); }
  syncQuestWorld();
  placePlayer(spawn.x, spawn.z);
  seedLabel.textContent = `seed ${seed}`;
}

const npcMarks = new Map();
let reach = null; // cells reachable on foot from the spawn (for rescuing a stuck player)
let stuckT = 0;
// Safety net: if the player is ever boxed in (no direction to walk), lift them to the nearest open spot.
function rescueIfStuck(dt, frozen) {
  const pp = player.group.position;
  if (frozen || player.airborne || !isBoxedIn(grid, pp)) { stuckT = 0; return; }
  stuckT += dt;
  if (stuckT < 1.5) return;
  stuckT = 0;
  const i0 = cellX(pp.x), j0 = cellZ(pp.z);
  for (let r = 1; r < 40; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const i = i0 + di, j = j0 + dj;
        if (i < 0 || j < 0 || i >= GW || j >= GD || !reach[gidx(i, j)]) continue;
        const x = (i - GW / 2 + 0.5) * S, z = (j - GD / 2 + 0.5) * S;
        if (isBoxedIn(grid, { x, z })) continue;
        placePlayer(x, z);
        hud.toast('<i>Oplà!</i> You climbed out.');
        return;
      }
}
// found things stay found after loading a save
function syncQuestWorld() {
  quests.syncWorld();
  const g = state.quests.gatto;
  for (const c of life?.cats || []) if (c.quest === 'gatto') c.group.visible = !g || g.s === 'active';
}
// every conversation the player starts goes through here, so quests can complete / be offered
function openTalk(n, opts = {}) {
  const r = opts.forced ? null : quests.onTalk(n.id);
  talkQuest = r ? { npc: n.id, ...r } : null;
  if (r?.phase === 'done' && r.id === 'gatto') syncQuestWorld();
  conv.open({ id: n.id, name: n.name }, opts);
}

function placePlayer(x, z) {
  const i = cellX(x), j = cellZ(z);
  const y = i >= 0 && j >= 0 && i < GW && j < GD ? grid.h[gidx(i, j)] * S : 0;
  player.group.position.set(x, y, z);
  player.snapToGround(y);
  cam.snap(player.group.position);
}

// ---- UI -------------------------------------------------------------------------------
const work = createWork(state);
let interrupt = null; // the INTERRUPTS entry of the current work interruption, if any
const conv = createConversation({
  uiRoot: ui,
  getContext: (id) => ({
    coins: state.coins,
    hour: state.hour,
    hasJob: state.jobOffered,
    canHost: canHost(id),
    energy: Math.round(state.tiredness),
    interrupt: interrupt && interrupt.npc === id ? interrupt.id : null,
    opener: approach && approach.id === id ? approach.opener.id : null,
    quest: talkQuest && talkQuest.npc === id && talkQuest.phase ? { id: talkQuest.id, phase: talkQuest.phase } : null,
  }),
  onFunction: handleFunction,
  onAssistantText(id, text) {
    // safety net: if Marco offers the job without calling offer_job, still count it
    if (id === 'marco' && !state.jobOffered && /lavare (i )?piatti|lavapiatti|lavi i piatti/i.test(text)) giveJob();
  },
  onHistory: () => { dirty = true; },
});
const prompt = document.createElement('div');
prompt.className = 'talk-prompt';
prompt.innerHTML = '<kbd>E</kbd> to talk';
ui.appendChild(prompt);
const hud = createHud(ui);
const goal = document.createElement('div');
goal.className = 'goal-marker';
goal.hidden = true;
goal.innerHTML = '<span class="gm-label"></span><span class="gm-pin"></span>';
ui.appendChild(goal);
const goalLabel = goal.querySelector('.gm-label');
const quests = createQuests({ state, hud, markDirty: () => { dirty = true; } });
const interactions = createInteractions({
  state, hud, player, quests, get life() { return life; }, get info() { return info; },
  rng: makeRng((Date.now() & 0xffff) ^ 0x51ab), markDirty: () => { dirty = true; },
});
const fadeEl = document.createElement('div');
fadeEl.className = 'sleep-fade';
fadeEl.innerHTML = '<div class="sf-text"><div class="sf-title"></div><div class="sf-sub"></div></div>';
ui.appendChild(fadeEl);

// ---- milestone 5/6 actions: job, food, sleep --------------------------------------------
const canHost = (id) => (NPCS[id]?.hostChance || 0) > hostRoll(seed, id, state.day);

function giveJob() {
  if (state.jobOffered) return;
  state.jobOffered = true;
  dirty = true;
  hud.toast(`<b>New job: dishwasher!</b> ${WORK_PAY_PER_HOUR} coin${WORK_PAY_PER_HOUR === 1 ? "" : "s"} per hour at the kitchen sink`, 3500);
}

function handleFunction(npcId, name, args) {
  const npc = NPCS[npcId];
  if (name === 'accept_quest') {
    if (!talkQuest || talkQuest.npc !== npcId || talkQuest.phase !== 'offer') return 'Error: there is no favour to accept right now.';
    const r = quests.accept(talkQuest.id);
    talkQuest.phase = null;
    return r;
  }
  if (name === 'offer_job' && npcId === 'marco') {
    giveJob();
    return 'Done: the player now has the dishwashing job. Tell them to go to the sink in the kitchen when they want to work.';
  }
  if (name === 'sell_food' && npc.menu) {
    const want = String(args.item || '').toLowerCase();
    const item = npc.menu.find((m) => m.id === want) || npc.menu.find((m) => m.it.includes(want));
    if (!item) return `Error: unknown item "${want}". Ask the player again which item they want.`;
    if (state.coins < item.price)
      return `NOT PAID: the player has only ${state.coins} coins and ${item.it} costs ${item.price}. Do not give the food; say so kindly.`;
    addCoins(state, -item.price);
    eat(state, item.hunger);
    dirty = true;
    hud.toast(`Bought <b>${item.it}</b> · −${item.price} coins · hunger +${item.hunger}`);
    return `PAID: the player paid ${item.price} coins and now has ${state.coins}. Give them ${item.it}.`;
  }
  const sleepy = state.tiredness < SLEEPY_BELOW;
  if ((name === 'book_room' || name === 'offer_bed') && !sleepy)
    return `Error: the player is not tired yet (energy ${Math.round(state.tiredness)}/100), so they cannot go to bed now. Say they can come back tonight when they are tired.`;
  if (name === 'book_room' && npc.hotel) {
    if (state.coins < HOTEL_PRICE)
      return `NOT PAID: the player has only ${state.coins} coins and a room costs ${HOTEL_PRICE}. Refuse politely: no room.`;
    addCoins(state, -HOTEL_PRICE);
    dirty = true;
    hud.toast(`Room at the ${HOTEL_NAME} · −${HOTEL_PRICE} coins`);
    offerBed(npcId, `A room at the ${HOTEL_NAME}.`);
    return `PAID: the player paid ${HOTEL_PRICE} coins (now ${state.coins}). Give them the key and say goodnight.`;
  }
  if (name === 'offer_bed') {
    if (!canHost(npcId)) return 'Error: you do not want guests tonight. Refuse politely.';
    hud.toast(`<b>${npc.name}</b> lets you sleep at their house tonight`);
    offerBed(npcId, `A bed at ${npc.name}'s house. Grazie, ${npc.name}!`);
    return 'OK: the player will sleep at your house tonight. Say goodnight warmly.';
  }
  return `Error: ${name} is not available here.`;
}

// Agreeing to a bed doesn't knock you out: you press E next to your host when you're ready.
function offerBed(npcId, where) {
  pendingBed = { npcId, where };
  dirty = true;
  setTimeout(() => pendingBed?.npcId === npcId && hud.toast('<b>Press E</b> next to your host to go to bed (<i>andare a letto</i>)', 4200), 400);
}

let sleeping = false;
function goToSleep(where) {
  if (sleeping) return;
  pendingBed = null;
  sleeping = true;
  if (state.working) work.stop();
  keys.clear();
  const title = fadeEl.querySelector('.sf-title'), sub = fadeEl.querySelector('.sf-sub'), text = fadeEl.querySelector('.sf-text');
  title.textContent = 'Buonanotte…';
  sub.textContent = where;
  fadeEl.classList.add('on');
  setTimeout(() => text.classList.add('on'), 700);
  setTimeout(() => {
    sleepUntilMorning(state);
    dirty = true;
    saveNow();
    text.classList.remove('on');
    setTimeout(() => {
      title.textContent = 'Buongiorno!';
      sub.textContent = `Day ${state.day} · ${clockText(state)} · you feel rested (but a bit hungry)`;
      text.classList.add('on');
    }, 600);
  }, 2600);
  setTimeout(() => { text.classList.remove('on'); fadeEl.classList.remove('on'); }, 5600);
  setTimeout(() => { sleeping = false; }, 6400);
}

// Dishwashing: E at the sink starts a shift, E (or walking away) ends it.
function startWork() {
  work.start(seed);
  placePlayer(info.sink.stand.x, info.sink.stand.z);
  player.group.rotation.y = Math.PI; // face the sink
  dirty = true;
  hud.toast('<b>Al lavoro!</b> Time runs faster while you wash dishes.');
}
function stopWork(why) {
  if (!state.working) return;
  work.stop();
  dirty = true;
  if (why === 'hungry') hud.toast('<b>Ho fame!</b> You are too hungry to keep working. Go and buy food.', 3800);
  else if (why === 'tired') hud.toast('<b>Sono stanchissimo!</b> You have no energy left. Find a bed.', 3800);
  else hud.toast(`Shift over · ${state.coins} coins`);
}

function interact() {
  if (conv.isOpen() || sleeping) return;
  if (state.working) return stopWork();
  if (nearSink && state.jobOffered) {
    if (state.hunger < STOP_HUNGER) return hud.toast('<b>Ho fame!</b> Eat something before you work.');
    return startWork();
  }
  if (nearBed) return goToSleep(pendingBed.where);
  if (nearNpc) return openTalk(nearNpc);
  if (nearThing) return interactions.use(nearThing);
}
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
  goal.hidden = true;
  if (state.working) work.stop();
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
    conversations: conv.getHistories(),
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
  syncQuestWorld();
  conv.setHistories({});
  placePlayer(spawn.x, spawn.z);
  clearSave();
  dirty = true;
  saveNow();
  beginPlay();
}

function continueGame(sv) {
  restoreState(state, sv);
  syncQuestWorld();
  state.seed = seed;
  conv.setHistories(sv.conversations);
  const x = sv.player?.x, z = sv.player?.z;
  if (Number.isFinite(x) && Number.isFinite(z) && walkable(x, z)) placePlayer(x, z);
  else placePlayer(spawn.x, spawn.z);
  beginPlay();
}

function pauseGame() {
  mode = 'paused';
  goal.hidden = true;
  prompt.classList.remove('visible');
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
  onPlay() {
    const sv = resumable();
    if (sv) continueGame(sv); else startNewGame();
  },
  onNewGame() {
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
let nearNpc = null, nearSink = false, nearBed = false, nearThing = null;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !e.repeat) {
    if (mode === 'playing' && !conv.isOpen() && !sleeping) pauseGame(); // while talking, Esc only leaves the conversation
    else if (menus.current() === 'settings') menus.showSettingsBack();
    else if (mode === 'paused') resumeGame();
    return;
  }
  if (mode !== 'playing' || typing(e)) return;
  if (e.code === 'Space') { // jump; inside a conversation the voice module uses Space for push-to-talk
    e.preventDefault();
    if (!conv.isOpen() && !e.repeat && !sleeping) player.jump();
    return;
  }
  keys.add(e.code);
  if (e.code === 'KeyE' && !e.repeat) interact();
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

// Goal marker: points at what the player should do next (sink / food / bed / Marco).
const goalV = new THREE.Vector3();
function currentGoal() {
  const pp = player.group.position;
  const spot = (id) => npcs.find((n) => n.id === id)?.obj.group.position;
  if (state.jobOffered && !state.everWorked) return [info.sink.stand, 'Lavandino · sink'];
  if (state.tiredness < 30) {
    const hotel = spot('sofia');
    if (hotel) return [hotel, HOTEL_NAME];
  }
  if (state.hunger < 30 && state.coins > 0) {
    let bestN = null, bd = 1e9;
    for (const n of npcs) if (n.def.menu) { const d = n.obj.group.position.distanceTo(pp); if (d < bd) { bd = d; bestN = n; } }
    if (bestN) return [bestN.obj.group.position, `Cibo · ${bestN.name}`];
  }
  if (state.hunger < 30 && state.jobOffered) return [info.sink.stand, 'Lavoro · work'];
  if (!state.jobOffered) return [spot('marco'), 'Marco'];
  return quests.goal(pp, npcs, interactions.cooled);
}
function updateGoal(active) {
  const g = active ? currentGoal() : null;
  const pp = player.group.position;
  if (!g || !g[0] || g[0].distanceTo(pp) < 3) { goal.hidden = true; return; }
  goal.hidden = false;
  goalV.copy(g[0]); goalV.y += 2.6;
  const p = projectToScreen(goalV);
  const m = 40, w = window.innerWidth, h = window.innerHeight;
  let x = p.x, y = p.y;
  if (!p.onScreen) {
    // clamp to the screen edge in the goal's direction
    const behind = headV.z > 1;
    let dx = x - w / 2, dy = y - h / 2;
    if (behind) { dx = -dx; dy = -dy; }
    const k = Math.min((w / 2 - m) / Math.abs(dx || 1e-6), (h / 2 - m) / Math.abs(dy || 1e-6));
    x = w / 2 + dx * k; y = h / 2 + dy * k;
  }
  const label = `${g[1]} · ${Math.round(g[0].distanceTo(pp))} m`;
  if (goalLabel.textContent !== label) goalLabel.textContent = label;
  goal.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
}

// ---- boot -----------------------------------------------------------------------------
loadWorld(seed);
showTitle();

// ---- loop -----------------------------------------------------------------------------
const clock = new THREE.Clock();
let t = 0, saveTimer = 0;
let tired = 0; // smoothed 0..1 tiredness effect
let wasOpen = false;
let marcoTalkT = 0; // Marco chats with a customer at the bar
const rng0 = makeRng(1234);
const focus = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  t += dt;
  const playing = mode === 'playing';
  const open = conv.isOpen();
  const speaking = open && conv.isSpeaking();
  const pp = player.group.position;

  const talkNpc = open ? npcs.find((n) => n.id === conv.current()?.id) : null;
  if (wasOpen && !open) { // conversation ended
    interrupt = null;
    if (approach) { approach = null; life.clearApproach(); }
  }
  wasOpen = open;
  if (playing && !sleeping) {
    // work: sped-up clock, pay, seeded interruptions
    const w = work.tick(dt, open);
    tickState(state, w.gameDt);
    if (w.coins) {
      const h = projectToScreen(headV.set(pp.x, pp.y + 2.1, pp.z).clone());
      hud.float(h.x, h.y, `+${w.coins}`);
    }
    if (w.stop) stopWork(w.stop);
    else if (w.interrupt && !open) {
      const who = npcs.find((n) => n.id === w.interrupt.npc);
      if (who) { interrupt = w.interrupt; conv.open({ id: who.id, name: who.name }, { forced: true }); }
    }
    if (state.working && !conv.isOpen() && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => keys.has(k))) stopWork();
    tired += (tiredFactor(state) - tired) * (1 - Math.exp(-2 * dt));
    const scrub = state.working && !open;
    const moveKey = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => keys.has(k));
    interactions.update(dt, moveKey && !open);
    player.update(dt, keys, open || state.working || interactions.busy(), grid, 1 - 0.3 * tired, scrub); // up to 30% slower when exhausted
    rescueIfStuck(dt, open || state.working || interactions.busy());
    // town life: walkers, customers while working, NPCs coming up to talk
    life.update(dt, t, state.hour, pp, {
      working: state.working,
      playerFree: !open && !state.working && !interactions.busy(),
      onCustomer(ev, a) {
        if (ev !== 'order') return;
        marcoTalkT = 2.2;
        const h = projectToScreen(a.obj.headWorld());
        if (h.onScreen) hud.float(h.x, h.y, rng0.pick(['Un caffè, per favore!', 'Una pizza margherita!', 'Due spaghetti, grazie!', 'Un bicchiere di vino!', 'Il conto, per favore!']));
      },
    });
    const w2 = !open && life.wantsToApproach();
    if (w2) {
      const who = npcs.find((n) => n.id === w2.id);
      if (who) { approach = w2; openTalk(who); }
      else life.clearApproach();
    }
    if (pendingBed) {
      const host = npcs.find((n) => n.id === pendingBed.npcId);
      if (!host || host.obj.group.position.distanceTo(pp) > 25) { pendingBed = null; hud.toast('You walked away: no bed for now.'); }
    }
    if (talkNpc) player.faceTowards(talkNpc.obj.group.position, dt);
    else if (state.working) player.faceTowards(info.sink.pos, dt);
    saveTimer += dt;
    if (saveTimer > 10) { saveTimer = 0; saveNow(); }
  } else if (playing) {
    player.update(dt, keys, true, grid);
  }
  const inside = mode !== 'title' && isInside(pp);
  updateFade(dt, inside);
  // NPCs: animate the ones near the camera focus; find the one the player can talk to
  nearNpc = null;
  let best = 1e9;
  for (const n of npcs) {
    const d = n.obj.group.position.distanceTo(pp);
    const isTalking = talkNpc === n;
    const marcoTalk = n.id === 'marco' && marcoTalkT > 0;
    if (d < 45 || isTalking || mode === 'title') n.obj.update(dt, t, pp, isTalking, (isTalking && speaking) || marcoTalk);
    if (playing && !open && !state.working && d < n.range && d < best) { best = d; nearNpc = n; }
  }
  for (const a of life.agents) if (a.kind !== 'named' && a.obj.group.visible && a.obj.group.position.distanceTo(pp) < 45) a.obj.update(dt, t, pp, false, false);
  marcoTalkT -= dt;
  nearSink = playing && !open && !state.working && pp.distanceTo(info.sink.stand) < 1.2;
  if (nearSink && state.jobOffered) nearNpc = null; // the sink wins over Rosa next to it
  const bedHost = pendingBed && npcs.find((n) => n.id === pendingBed.npcId);
  nearBed = !!bedHost && playing && !open && !sleeping && bedHost.obj.group.position.distanceTo(pp) < 3.2;
  nearThing = playing && !open && !state.working && !nearBed && !nearNpc && !(nearSink && state.jobOffered) ? interactions.nearest(pp) : null;

  if (window.__trattoria?.overview) { /* camera positioned by a test script */ }
  else if (mode === 'title') cam.orbit(t, center);
  else if (playing) cam.update(dt, pp, inside);
  focus.copy(mode === 'title' ? center : pp);
  const hour = mode === 'title' ? TITLE_HOUR : state.hour;
  sunDir.copy(dayNight.update(hour));
  if (window.__trattoria?.overview) { scene.fog.near = 2000; scene.fog.far = 4000; }
  updateShadowCamera(focus);
  updateOcclusion(cam.camera, pp, mode !== 'title' && !window.__trattoria?.overview, info.buildings);
  lampPool.update(dt, focus);
  if (mode !== 'title') {
    hud.update(state, dayNight.isNight());
    hud.setHints(mode === 'playing' && !sleeping ? computeHints({
      state, talkingTo: talkNpc?.id, forced: conv.isForced(), working: state.working, nearSink, nearNpc, nearBed, nearThing,
      questOffer: talkQuest && talkQuest.npc === talkNpc?.id && talkQuest.phase === 'offer', nearMark: nearNpc ? quests.marker(nearNpc.id) : null,
      talkedToMarco: (conv.getHistories().marco || []).length > 0,
    }) : []);
  }

  // lamp + candle flicker (brighter at night)
  const lv = interior.level;
  pointLights.forEach((l, n) => (l.intensity = lv * (4.5 + Math.sin(t * 7 + n * 2.1) * 0.12 + Math.sin(t * 13.3 + n) * 0.08)));
  candleLight.intensity = lv * (1.4 + Math.sin(t * 17) * 0.18 + Math.sin(t * 23.7) * 0.12);

  // anchor subtitles above the speaking NPC; "E to …" prompt above the NPC or the sink
  if (talkNpc) {
    const s = projectToScreen(talkNpc.obj.headWorld());
    conv.setAnchor(s.x, s.y, s.onScreen);
  }
  const promptAt = nearBed ? bedHost.obj.headWorld() : nearSink && state.jobOffered ? info.sink.pos : nearNpc ? nearNpc.obj.headWorld() : nearThing ? nearThing.at : null;
  const ps = promptAt ? projectToScreen(promptAt) : null;
  const showPrompt = !!ps?.onScreen && !sleeping;
  prompt.classList.toggle('visible', showPrompt);
  if (showPrompt) {
    const html = nearBed ? '<kbd>E</kbd> go to bed' : nearSink && state.jobOffered ? '<kbd>E</kbd> wash dishes' : nearNpc ? `<kbd>E</kbd> talk to ${nearNpc.name}` : `<kbd>E</kbd> ${nearThing.label}`;
    if (prompt.innerHTML !== html) prompt.innerHTML = html;
    prompt.style.transform = `translate(${ps.x}px, ${ps.y}px) translate(-50%, -100%)`;
  }
  updateGoal(playing && !open && !state.working && !sleeping);
  // quest markers over townspeople, and the quest log
  quests.update(t);
  for (const n of npcs) {
    const el = npcMarks.get(n.id);
    const mk = playing && !open && !sleeping ? quests.marker(n.id) : null;
    let show = false;
    if (mk && n.obj.group.visible !== false && n.obj.group.position.distanceTo(pp) < 60) {
      const sp = projectToScreen(n.obj.headWorld());
      if (sp.onScreen) {
        show = true;
        if (el.textContent !== mk) { el.textContent = mk; el.classList.toggle('q', mk === '?'); }
        el.style.transform = `translate(${Math.round(sp.x)}px, ${Math.round(sp.y)}px)`;
      }
    }
    if (el.hidden === show) el.hidden = !show;
  }
  if (mode !== 'title') hud.setQuests(quests.list());

  fx.setTired(mode === 'playing' || mode === 'paused' ? tired : 0);
  fx.render();
});

// small debug handle (handy for screenshots / tuning)
window.__trattoria = {
  get seed() { return seed; },
  get world() { return world; },
  get marco() { return marco; },
  get npcs() { return npcs; },
  get life() { return life; },
  get pendingBed() { return pendingBed; },
  interactions,
  get info() { return info; },
  say: (text) => conv.debugSay(text), // debug: send typed text as the player's turn
  work, handleFunction, goToSleep, startWork, stopWork, INTERRUPTS,
  get mode() { return mode; },
  get dayNight() { return dayNight; },
  player, conv, state, scene, renderer, menus, cam, fx,
  overview: false, // debug: freeze the camera (for top-down screenshots)
};

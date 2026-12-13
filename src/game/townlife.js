// Town life: townspeople walk the streets (A* on the town grid), visit the fountain, benches,
// stalls, viewpoints, the harbour and the church, go home at night and come back in the morning.
// Named walkers sometimes come up to the player to start a conversation, and while the player
// washes dishes customers walk into the trattoria, order at the bar, sit, eat and leave.
//
//   createTownLife({ scene, grid, info, npcs, rng, busy }) -> {
//     update(dt, t, hour, playerPos, ctx)  // ctx: { working, playerFree, talkingTo }
//     wantsToApproach(): { npc, opener } | null   // an NPC has reached the player and wants to talk
//     clearApproach(), cats, dispose()
//   }
import * as THREE from 'three';
import { createPathfinder } from '../world/path.js';
import { createVillager, randomLook } from '../world/villagers.js';
import { S, cellX, cellZ, gidx, GW, GD } from '../world/voxels.js';
import { OPENERS } from '../../shared/npcs.js';

const WALK = 1.35; // m/s
const WALKERS = ['paolo', 'giulia', 'chiara', 'franco']; // named townspeople who move around
const EXTRAS = 18; // nameless passers-by
const NIGHT_FROM = 21.5, NIGHT_TO = 7;
const APPROACH_EVERY = [70, 140]; // real seconds between NPCs walking up to the player
const CUSTOMER_EVERY = [9, 16]; // real seconds between customers while the player works
const SIT_KINDS = new Set(['bench']);

export function createTownLife({ scene, grid, info, npcs, rng, busy }) {
  const pf = createPathfinder(grid);
  const agents = [];
  const pathQueue = []; // agents waiting for a path (a few A* searches per frame)
  const isNight = (h) => h >= NIGHT_FROM || h < NIGHT_TO;
  const near = (pos, r) => info.pois.filter((p) => p.pos.distanceTo(pos) < r);

  function makeAgent(obj, opts) {
    const a = {
      obj, id: opts.id || null, kind: opts.kind || 'walker', home: opts.home || obj.group.position.clone(),
      path: null, k: 0, state: 'idle', wait: rng.range(0, 6), target: null, onArrive: null, gy: obj.group.position.y,
      sitting: false, facing: obj.group.rotation.y,
    };
    agents.push(a);
    return a;
  }

  // free the cells under walking NPCs (the layout blocked them for the old static spots)
  const free = (pos) => { const i = cellX(pos.x), j = cellZ(pos.z); if (i >= 0 && j >= 0 && i < GW && j < GD) grid.blocked[gidx(i, j)] = 0; };
  for (const n of npcs) if (WALKERS.includes(n.id)) { free(n.obj.group.position); makeAgent(n.obj, { id: n.id, kind: 'named' }); }

  // passers-by start at random homes / points of interest
  const extras = [];
  const starts = [...info.homes, ...info.pois.map((p) => p.pos)];
  for (let n = 0; n < EXTRAS && starts.length; n++) {
    const p = rng.pick(starts).clone();
    const obj = createVillager(scene, randomLook(rng), p, rng.range(0, 6.28), { ghost: false });
    extras.push(obj);
    makeAgent(obj, { kind: 'extra', home: rng.pick(info.homes.length ? info.homes : starts).clone() });
  }

  // ---- cats (pettable) --------------------------------------------------------------------------
  const cats = [];
  const catGeo = new THREE.BoxGeometry(1, 1, 1);
  const catSpots = info.pois.filter((p) => ['fountain', 'bench', 'harbour', 'view', 'bell'].includes(p.kind));
  for (let n = 0; n < Math.min(6, catSpots.length); n++) {
    const base = rng.pick(catSpots).pos;
    const p = base.clone().add(new THREE.Vector3(rng.range(-2, 2), 0, rng.range(-2, 2)));
    if (!pf.walkable(p.x, p.z)) continue;
    addCat(p, rng.pick(['#2a2420', '#d8d0c4', '#8a7a6a', '#5a5048']));
  }
  // Paolo's lost cat (a quest): ginger with white paws
  if (info.questSpots?.lostcat) addCat(info.questSpots.lostcat.clone(), '#e8862e', { quest: 'gatto', paws: '#f4f0e8' });

  function addCat(p, color, extra = {}) {
    p.y = groundAt(p.x, p.z);
    const col = new THREE.MeshLambertMaterial({ color });
    const pawCol = extra.paws ? new THREE.MeshLambertMaterial({ color: extra.paws }) : col;
    const g = new THREE.Group();
    const box = (sx, sy, sz, x, y, z) => { const m = new THREE.Mesh(catGeo, col); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    box(0.22, 0.2, 0.48, 0, 0.2, 0);
    box(0.2, 0.18, 0.18, 0, 0.32, 0.28);
    box(0.06, 0.07, 0.04, -0.06, 0.44, 0.31); box(0.06, 0.07, 0.04, 0.06, 0.44, 0.31);
    const tail = box(0.05, 0.05, 0.3, 0, 0.32, -0.36);
    for (const [x, z] of [[-0.07, 0.17], [0.07, 0.17], [-0.07, -0.17], [0.07, -0.17]]) box(0.06, 0.12, 0.06, x, 0.06, z).material = pawCol;
    g.position.copy(p); g.rotation.y = rng.range(0, 6.28);
    scene.add(g);
    const cat = { group: g, tail, pos: g.position, petT: 0, ...extra };
    cats.push(cat);
    return cat;
  }

  function groundAt(x, z) {
    const i = cellX(x), j = cellZ(z);
    if (i < 0 || j < 0 || i >= GW || j >= GD) return 0;
    return grid.h[gidx(i, j)] * S;
  }

  function goTo(a, dest, onArrive) {
    a.target = dest.clone(); a.onArrive = onArrive || null; a.state = 'pathing'; a.path = null;
    a.sitting = false; a.benchPoi = null;
    if (!pathQueue.includes(a)) pathQueue.push(a);
  }

  // pick something to do
  function plan(a, hour) {
    const pos = a.obj.group.position;
    if (isNight(hour) && a.kind !== 'customer') {
      // go home (nearest door) and disappear inside until morning
      const home = a.kind === 'named' ? nearestHome(pos) : a.home;
      return goTo(a, home, () => { a.state = 'home'; a.obj.group.visible = false; });
    }
    const opts = near(pos, 70).filter((p) => p.kind !== 'stall' || rng.chance(0.5));
    const poi = opts.length ? rng.pick(opts) : null;
    if (!poi || rng.chance(0.15)) {
      // stroll somewhere nearby on the road network
      const p = pos.clone().add(new THREE.Vector3(rng.range(-25, 25), 0, rng.range(-25, 25)));
      return goTo(a, p, () => linger(a, rng.range(3, 10)));
    }
    const spot = poi.pos.clone().add(new THREE.Vector3(rng.range(-1.2, 1.2), 0, rng.range(-1.2, 1.2)));
    goTo(a, SIT_KINDS.has(poi.kind) ? poi.pos : spot, () => {
      if (poi.look) a.facing = Math.atan2(poi.look.x - a.obj.group.position.x, poi.look.z - a.obj.group.position.z);
      a.sitting = SIT_KINDS.has(poi.kind) && !!poi.seat && !agents.some((b) => b !== a && b.sitting && b.benchPoi === poi);
      if (a.sitting) {
        // townspeople take the left end of the bench, leaving room for the player
        a.benchPoi = poi;
        a.obj.group.position.copy(poi.seat).addScaledVector(poi.along, -0.7);
        a.facing = poi.yaw;
      }
      linger(a, a.sitting ? rng.range(15, 40) : rng.range(6, 18));
    });
  }
  const linger = (a, s) => { a.state = 'idle'; a.wait = s; };
  function nearestHome(pos) {
    let best = null, bd = 1e9;
    for (const h of info.homes) { const d = h.distanceTo(pos); if (d < bd) { bd = d; best = h; } }
    return best || pos.clone();
  }

  // ---- approaches ---------------------------------------------------------------------------------
  let approachT = rng.range(30, 60), approach = null; // { agent, opener, ready }
  const usedOpeners = new Set();
  function tryApproach(playerPos, hour) {
    if (isNight(hour)) return;
    const cand = agents.filter((a) => a.kind === 'named' && a.state !== 'home' && !busy(a.id) && a.obj.group.position.distanceTo(playerPos) < 35);
    if (!cand.length) return;
    const a = rng.pick(cand);
    const fresh = OPENERS.filter((o) => !usedOpeners.has(o.id));
    const opener = rng.pick(fresh.length ? fresh : OPENERS);
    usedOpeners.add(opener.id);
    approach = { agent: a, opener, ready: false, giveUp: 40 };
    a.state = 'approach'; a.path = null; a.sitting = false;
  }

  // ---- customers ------------------------------------------------------------------------------------
  const customers = [];
  let customerT = 4;
  const door = info.doorCenter.clone();
  const outside = door.clone().add(new THREE.Vector3(0, 0, 3));
  const bar = info.marcoPos.clone().add(new THREE.Vector3(0, 0, 1.4));
  const chairsTaken = new Set();
  function spawnCustomer(onEvent) {
    const chairs = (info.chairs || []).filter((c, n) => !chairsTaken.has(n));
    if (!chairs.length || customers.length >= 4) return;
    const ci = info.chairs.indexOf(rng.pick(chairs));
    chairsTaken.add(ci);
    const obj = createVillager(scene, randomLook(rng), outside.clone(), Math.PI, { ghost: false });
    const a = makeAgent(obj, { kind: 'customer' });
    a.chair = ci;
    customers.push(a);
    goTo(a, bar, () => {
      a.facing = Math.atan2(info.marcoPos.x - bar.x, info.marcoPos.z - bar.z);
      a.state = 'ordering'; a.wait = 3;
      onEvent?.('order', a);
    });
  }
  function seatCustomer(a, onEvent) {
    const c = info.chairs[a.chair];
    goTo(a, c.pos, () => {
      a.obj.group.position.copy(c.pos); a.facing = c.yaw; a.sitting = true; a.state = 'eating'; a.wait = rng.range(18, 30);
      onEvent?.('eat', a);
    });
  }
  function removeAgent(a) {
    scene.remove(a.obj.group);
    a.obj.group.traverse((c) => c.geometry && c.geometry !== catGeo && c.geometry.dispose?.());
    agents.splice(agents.indexOf(a), 1);
    const q = pathQueue.indexOf(a); if (q >= 0) pathQueue.splice(q, 1);
    const c = customers.indexOf(a); if (c >= 0) customers.splice(c, 1);
    chairsTaken.delete(a.chair);
  }

  // ---- per frame -----------------------------------------------------------------------------------
  const tmp = new THREE.Vector3();
  function update(dt, t, hour, playerPos, ctx = {}) {
    // a few path searches per frame
    for (let n = 0; n < 3 && pathQueue.length; n++) {
      const a = pathQueue.shift();
      if (a.state !== 'pathing') continue;
      const p = pf.find(a.obj.group.position, a.target, 25000);
      if (p && p.length) { a.path = p; a.k = 0; a.state = 'walking'; }
      else linger(a, rng.range(2, 6)); // unreachable: try something else soon
    }

    // approaches: one NPC at a time walks up to the player
    if (!approach && ctx.playerFree && !api.noApproaches) { approachT -= dt; if (approachT <= 0) { approachT = rng.range(...APPROACH_EVERY); tryApproach(playerPos, hour); } }
    if (approach) {
      const a = approach.agent;
      approach.giveUp -= dt;
      if (approach.giveUp <= 0 || busy(a.id) && !approach.ready || isNight(hour)) cancelApproach();
      else if (!approach.ready) {
        const d = a.obj.group.position.distanceTo(playerPos);
        if (d < 1.9) { approach.ready = true; a.path = null; a.state = 'waitTalk'; }
        else if (!a.path || a.state !== 'walking' || a.target.distanceTo(playerPos) > 2) {
          // re-path towards the player now and then
          a.repath = (a.repath || 0) - dt;
          if (a.repath <= 0) {
            a.repath = 1.5;
            const p = pf.find(a.obj.group.position, playerPos, 25000);
            if (p) { a.path = p; a.k = 0; a.state = 'walking'; a.target = playerPos.clone(); a.onArrive = null; }
            else cancelApproach();
          }
        }
      }
    }

    // customers while the player works
    if (ctx.working) { customerT -= dt; if (customerT <= 0) { customerT = rng.range(...CUSTOMER_EVERY); spawnCustomer(ctx.onCustomer); } }

    for (const a of [...agents]) {
      const g = a.obj.group, m = a.obj.motion;
      m.moving = false; m.sitting = a.sitting; m.facing = a.facing;
      if (a.id && busy(a.id)) { // talking / hosting: stand still and face the player (villager does that)
        a.sitting = false; m.sitting = false;
        if (a.state === 'walking' && !(approach && approach.agent === a)) { a.state = 'idle'; a.wait = 2; a.path = null; }
        continue;
      }
      if (a.state === 'home') {
        if (!isNight(hour)) { g.visible = true; linger(a, rng.range(0, 20)); }
        continue;
      }
      if (a.state === 'walking' && a.path) {
        const wp = a.path[a.k];
        tmp.set(wp.x - g.position.x, 0, wp.z - g.position.z);
        const d = tmp.length();
        // wait politely if the player is right in front
        const pd = tmp.set(playerPos.x - g.position.x, 0, playerPos.z - g.position.z);
        const blocked = pd.length() < 0.7 && !(approach && approach.agent === a);
        if (d < 0.08) {
          if (++a.k >= a.path.length) {
            a.path = null;
            if (approach && approach.agent === a) { a.state = 'idle'; a.wait = 0.2; }
            else { a.state = 'idle'; a.wait = 1; const f = a.onArrive; a.onArrive = null; f?.(); }
          }
        } else if (!blocked) {
          const step = Math.min(d, WALK * dt);
          tmp.set(wp.x - g.position.x, 0, wp.z - g.position.z).normalize();
          g.position.x += tmp.x * step; g.position.z += tmp.z * step;
          m.moving = true; m.speed = WALK; m.yaw = Math.atan2(tmp.x, tmp.z);
        }
        const gy = groundAt(g.position.x, g.position.z);
        a.gy += (gy - a.gy) * (1 - Math.exp(-12 * dt));
        g.position.y = a.gy;
        continue;
      }
      if (approach && approach.agent === a) continue; // waiting for the player / re-pathing
      if (a.state === 'pathing') continue;
      a.wait -= dt;
      if (a.wait > 0) continue;
      if (a.kind === 'customer') {
        if (a.state === 'ordering') { seatCustomer(a, ctx.onCustomer); continue; }
        if (a.state === 'eating') { a.sitting = false; a.state = 'leaving'; goTo(a, outside.clone().add(new THREE.Vector3(rng.range(-6, 6), 0, 6)), () => removeAgent(a)); continue; }
        continue;
      }
      plan(a, hour);
    }

    // cats: tail swish, look at the player when close
    for (const c of cats) {
      c.tail.rotation.y = Math.sin(t * (c.petT > 0 ? 9 : 2) + c.pos.x) * 0.5;
      if (c.petT > 0) c.petT -= dt;
    }
  }

  function cancelApproach() {
    if (!approach) return;
    const a = approach.agent;
    approach = null;
    linger(a, 2);
  }

  const api = {
    noApproaches: false, // debug / tests
    update,
    agents,
    cats,
    customers,
    wantsToApproach: () => (approach && approach.ready ? { id: approach.agent.id, opener: approach.opener } : null),
    approaching: () => approach?.agent.id || null,
    clearApproach() { if (approach) { const a = approach.agent; approach = null; linger(a, rng.range(8, 15)); } },
    dispose() {
      for (const a of [...agents]) if (a.kind !== 'named') removeAgent(a);
      for (const c of cats) scene.remove(c.group);
      catGeo.dispose();
    },
  };
  return api;
}

// Side quests (definitions in shared/quests.js): who offers what, progress, rewards, where the
// lost things are hidden, and where the goal marker should point.
//
//   createQuests({ state, hud, markDirty }) -> {
//     setupWorld(scene, grid, info, rng)  // pick hiding spots (before town life), place the ring
//     onTalk(npcId) -> { id, phase } | null  // call when a conversation opens; completes quests
//     accept(id), event(kind, src) -> html | null, things(), list(), goal(pp, npcs), marker(npcId)
//   }
import * as THREE from 'three';
import { QUESTS, MAX_ACTIVE_QUESTS, questById } from '../../shared/quests.js';
import { NPCS } from '../../shared/npcs.js';
import { addCoins } from './state.js';
import { reachableFrom } from '../world/traps.js';
import { GW, GD, gidx, toX, toZ, cellX, cellZ, S, T_PATH, T_COBBLE } from '../world/voxels.js';

const ITEM = {
  lemons: ['un limone', 'limoni'], grapes: ['un grappolo d\'uva', 'grappoli'], fish: ['un pesce', 'pesci'],
};
const COLLECT_KIND = { lemons: 'lemons', vines: 'grapes', fish: 'fish' };

export function createQuests({ state, hud, markDirty }) {
  let info = null, ring = null, sparkle = null;
  const q = (id) => state.quests[id];
  const activeCount = () => Object.values(state.quests).filter((x) => x.s !== 'done').length;

  function setupWorld(scene, grid, inf, rng) {
    info = inf;
    if (ring) { scene.remove(ring); ring = null; }
    const centre = info.fountain || info.doorCenter;
    const reach = reachableFrom(grid, cellX(info.doorCenter.x), cellZ(info.doorCenter.z + 2.2));
    // somewhere walkable next to p (house doors themselves are blocked)
    const near = (p) => {
      const i0 = cellX(p.x), j0 = cellZ(p.z);
      for (let r = 0; r <= 3; r++)
        for (let dj = -r; dj <= r; dj++)
          for (let di = -r; di <= r; di++) {
            const i = i0 + di, j = j0 + dj;
            if (i >= 0 && j >= 0 && i < GW && j < GD && reach[gidx(i, j)]) return new THREE.Vector3(toX(i + 0.5), grid.h[gidx(i, j)] * S, toZ(j + 0.5));
          }
      return null;
    };
    const reachable = (p) => reach[gidx(cellX(p.x), cellZ(p.z))] === 1;
    // the lost cat waits by a house in another village; the ring lies on a far-away path
    const far = [...info.homes].sort((a, b) => b.distanceTo(centre) - a.distanceTo(centre)).slice(0, Math.max(6, info.homes.length >> 2));
    let cat = null;
    for (let t = 0; t < 30 && far.length && !cat; t++) cat = near(rng.pick(far));
    let ringAt = null;
    for (let t = 0; t < 4000 && !ringAt; t++) {
      const i = rng.int(12, GW - 13), j = rng.int(12, GD - 13), id = gidx(i, j);
      if ((grid.type[id] !== T_PATH && grid.type[id] !== T_COBBLE) || grid.blocked[id]) continue;
      const p = new THREE.Vector3(toX(i + 0.5), grid.h[id] * S, toZ(j + 0.5));
      if (p.distanceTo(centre) < 60 || (cat && p.distanceTo(cat) < 40)) continue;
      if (reachable(p)) ringAt = p;
    }
    info.questSpots = { lostcat: cat, ring: ringAt };
    if (ringAt) {
      ring = new THREE.Group();
      const gold = new THREE.MeshStandardMaterial({ color: '#f2c23a', emissive: '#7a5a10', metalness: 0.8, roughness: 0.3 });
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 6, 12), gold);
      band.rotation.x = Math.PI / 2 - 0.3;
      band.position.y = 0.04;
      ring.add(band);
      sparkle = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), new THREE.MeshBasicMaterial({ color: '#fff6c0' }));
      sparkle.position.y = 0.25;
      ring.add(sparkle);
      ring.position.copy(ringAt);
      scene.add(ring);
    }
    syncWorld();
  }
  // hide what has already been found
  function syncWorld() {
    if (ring) ring.visible = !q('anello') || q('anello').s === 'active';
  }

  function complete(def) {
    state.quests[def.id] = { ...(q(def.id) || {}), s: 'done' };
    addCoins(state, def.reward);
    markDirty();
    hud.toast(`<b>Quest complete: ${def.title}</b> · +${def.reward} coins`, 4200);
  }

  function onTalk(npcId) {
    // deliveries complete at the recipient; finished favours at the giver
    for (const def of QUESTS) {
      const s = q(def.id)?.s;
      if (def.type === 'deliver' && s === 'active' && def.to === npcId) { complete(def); return { id: def.id, phase: 'deliver' }; }
      if (s === 'ready' && def.giver === npcId) { complete(def); return { id: def.id, phase: 'done' }; }
    }
    const offer = available(npcId);
    return offer ? { id: offer.id, phase: 'offer' } : null;
  }
  const available = (npcId) => (activeCount() < MAX_ACTIVE_QUESTS ? QUESTS.find((d) => d.giver === npcId && !q(d.id)) : null);

  function accept(id) {
    const def = questById(id);
    if (!def) return `Error: unknown quest ${id}.`;
    if (q(id)) return 'OK: the player already accepted this.';
    state.quests[id] = { s: 'active', n: 0, seen: [] };
    markDirty();
    syncWorld();
    hud.toast(`<b>New quest: ${def.title}</b><br>${def.en}`, 5200);
    return `OK: the player will help you (${def.en}). Thank them and tell them briefly where to go.`;
  }

  // Something happened in the world. Returns a toast for quest progress (or null).
  function event(kind, src) {
    const collect = COLLECT_KIND[kind];
    if (collect) {
      const def = QUESTS.find((d) => d.type === 'collect' && d.item === collect && q(d.id)?.s === 'active');
      if (!def) return null;
      const st = q(def.id);
      st.n++;
      markDirty();
      const [one, many] = ITEM[collect];
      if (st.n >= def.need) { st.s = 'ready'; return `<b>${def.need} ${many}!</b> Go back to ${NPCS[def.giver].name}.`; }
      return `+ ${one} · ${st.n}/${def.need} ${many} for ${NPCS[def.giver].name}`;
    }
    if (kind === 'view' || kind === 'bell') {
      const def = QUESTS.find((d) => d.type === 'visit' && d.kind === kind && q(d.id)?.s === 'active');
      if (!def) return null;
      const st = q(def.id), key = `${Math.round(src.pos.x)},${Math.round(src.pos.z)}`;
      if (st.seen.includes(key)) return def.need > 1 ? 'You have already seen this one: find another viewpoint.' : null;
      st.seen.push(key); st.n = st.seen.length;
      markDirty();
      if (st.n >= def.need) { st.s = 'ready'; return `<b>Fatto!</b> Go back to ${NPCS[def.giver].name}.`; }
      return `Viewpoint ${st.n}/${def.need} for ${NPCS[def.giver].name}`;
    }
    if (kind === 'lostcat' || kind === 'ring') {
      const def = QUESTS.find((d) => d.target === kind);
      if (q(def.id)?.s !== 'active') return null;
      q(def.id).s = 'ready';
      markDirty();
      syncWorld();
      return kind === 'ring'
        ? `<b>Un anello d'oro!</b> · a gold ring. Take it back to ${NPCS[def.giver].name}.`
        : `<b>Briciola!</b> <i>Vieni, micio!</i> Go and tell ${NPCS[def.giver].name} where his cat is.`;
    }
    return null;
  }

  // findable things for the interaction system
  function things() {
    return ring && ring.visible ? [{ src: ring, kind: 'ring', pos: ring.position }] : [];
  }

  function list() {
    return QUESTS.filter((d) => q(d.id) && q(d.id).s !== 'done').map((d) => {
      const st = q(d.id);
      const who = NPCS[d.type === 'deliver' ? d.to : d.giver].name;
      const prog = st.s === 'ready' ? `back to ${who}` : d.type === 'deliver' ? `take it to ${who}` : d.need ? `${st.n}/${d.need}` : 'searching';
      return { title: d.title, en: d.en, prog, ready: st.s === 'ready' };
    });
  }

  // where the goal marker should point: [pos, label] or null
  function goal(pp, npcs, cooled) {
    const npcPos = (id) => npcs.find((n) => n.id === id)?.obj.group.position;
    let best = null, bd = 1e9;
    const consider = (pos, label) => { if (!pos) return; const d = pos.distanceTo(pp); if (d < bd) { bd = d; best = [pos, label]; } };
    for (const d of QUESTS) {
      const st = q(d.id);
      if (!st || st.s === 'done') continue;
      if (st.s === 'ready') { consider(npcPos(d.giver), NPCS[d.giver].name); continue; }
      if (d.type === 'deliver') consider(npcPos(d.to), `${NPCS[d.to].name}`);
      else if (d.type === 'collect') {
        const kind = { lemons: 'lemons', grapes: 'vines', fish: 'fish' }[d.item];
        for (const p of info.pois) if (p.kind === kind && !cooled(p)) consider(p.pos, { lemons: 'Limoni', vines: 'Uva', fish: 'Molo · pier' }[kind]);
      } else if (d.type === 'visit') {
        for (const p of info.pois) if (p.kind === d.kind && !st.seen.includes(`${Math.round(p.pos.x)},${Math.round(p.pos.z)}`)) consider(p.pos, d.kind === 'bell' ? 'Campana' : 'Panorama');
      } else if (d.type === 'find') {
        // only a rough area: you still have to search
        const spot = info.questSpots?.[d.target];
        if (spot && spot.distanceTo(pp) > 28) consider(spot.clone().add(areaOffset(d.id)), 'Cerca qui · search here');
      }
    }
    return best;
  }
  const offsets = {};
  const areaOffset = (id) => (offsets[id] ||= new THREE.Vector3(Math.sin(id.length * 7.1) * 14, 0, Math.cos(id.length * 3.3) * 14));

  // '!' over people with a favour to ask, '?' over people waiting for you
  function marker(npcId) {
    for (const d of QUESTS) {
      const s = q(d.id)?.s;
      if ((s === 'ready' && d.giver === npcId) || (s === 'active' && d.type === 'deliver' && d.to === npcId)) return '?';
    }
    return available(npcId) ? '!' : null;
  }

  function update(t) {
    if (ring?.visible) { sparkle.rotation.y = t * 3; sparkle.scale.setScalar(0.6 + 0.5 * Math.abs(Math.sin(t * 2.3))); }
  }

  return { setupWorld, syncWorld, onTalk, accept, event, things, list, goal, marker, update, available };
}

// Little things to do around town, each teaching a word or two: drink at the fountain, sit on a
// bench (rest), admire a viewpoint, ring the church bell, fish from the pier, pick grapes in the
// vineyards, look at the boats, pet the cats.
//
//   createInteractions({ state, hud, player, life, info, quests, rng, markDirty }) -> {
//     nearest(playerPos) -> { kind, label, at, ... } | null
//     use(thing), update(dt, moveKey), busy()
//   }
import * as THREE from 'three';
import { eat, rest, REAL_SECONDS_PER_GAME_HOUR } from './state.js';

const LABELS = {
  fountain: 'drink water', bench: 'sit down', view: 'look at the view', bell: 'ring the bell',
  fish: 'fish', vines: 'pick grapes', harbour: 'look at the boats', cat: 'pet the cat',
  lemons: 'pick a lemon', ring: 'pick up the ring', lostcat: 'pick up Briciola',
};
const RANGE = { cat: 1.4, lostcat: 1.4, ring: 1.3, lemons: 1.8, bench: 1.3, fountain: 1.8, bell: 1.8 };
const COOLDOWN = { fountain: 20, view: 8, bell: 6, fish: 3, vines: 90, lemons: 90, harbour: 8, cat: 4, bench: 1 };
const BENCH_REST_PER_HOUR = 8;

const SAY = {
  fountain: ['<b>l\'acqua</b> · water. <i>Che fresca!</i> (+ energy)', '<b>bere</b> · to drink. <i>Ho sete!</i> I\'m thirsty.'],
  view: ['<b>Che bella vista!</b> · What a view! <b>il mare</b> · the sea', '<b>le case colorate</b> · the colourful houses', '<b>la scogliera</b> · the cliff · <b>il tramonto</b> · the sunset'],
  bell: ['<b>la campana</b> · the bell. <i>Din don, din don!</i>', '<b>la chiesa</b> · the church · <b>suonare</b> · to ring'],
  harbour: ['<b>la barca</b> · the boat · <b>il porto</b> · the harbour', '<b>il pescatore</b> · the fisherman · <b>le onde</b> · the waves'],
  vines: ['<b>l\'uva</b> · grapes. <i>Che dolce!</i> (+ hunger)', '<b>la vigna</b> · the vineyard · <b>il vino</b> · wine'],
  lemons: ['<b>il limone</b> · lemon. <i>Che aspro!</i> So sour! (+ a little hunger)', '<b>il limoncello</b> is made from these lemons · <b>il giardino</b> · garden'],
  cat: ['<b>il gatto</b> · the cat. <i>Miao!</i>', '<i>Fa le fusa</i> · it purrs. <b>Che carino!</b> · How cute!', '<b>la gatta</b> · the (female) cat. <i>Ciao, micio!</i>'],
};

export function createInteractions(env) {
  const { state, hud, player, rng, markDirty } = env; // env.info / env.life are live getters
  const cool = new WeakMap(); // thing source -> time it can be used again
  const things = new Map(); // source object -> thing (stable identity for cooldowns)
  let now = 0;
  let sitting = null; // bench thing
  let fishing = 0; // seconds left
  const said = {};
  const line = (kind) => { const l = SAY[kind]; said[kind] = ((said[kind] ?? -1) + 1) % l.length; return l[said[kind]]; };

  function thingFor(src, kind, pos) {
    let th = things.get(src);
    if (!th) {
      th = { kind, src, pos, label: LABELS[kind], at: new THREE.Vector3() };
      things.set(src, th);
    }
    th.kind = kind; th.label = LABELS[kind];
    th.at.set(pos.x, pos.y + (kind === 'cat' || kind === 'lostcat' || kind === 'ring' ? 0.8 : 1.6), pos.z);
    return th;
  }

  function nearest(pp) {
    if (sitting || fishing > 0) return null;
    let best = null, bd = 1e9;
    for (const p of env.info.pois) {
      if (!LABELS[p.kind]) continue;
      const d = Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z);
      if (d < (RANGE[p.kind] || 2.2) && d < bd && Math.abs(p.pos.y - pp.y) < 2) { bd = d; best = thingFor(p, p.kind, p.pos); }
    }
    for (const c of env.life?.cats || []) {
      if (!c.group.visible) continue;
      const d = Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z);
      const kind = c.quest === 'gatto' && state.quests.gatto?.s === 'active' ? 'lostcat' : 'cat';
      if (d < RANGE.cat && d < bd) { bd = d; best = thingFor(c, kind, c.pos); }
    }
    for (const r of env.quests?.things() || []) {
      const d = Math.hypot(r.pos.x - pp.x, r.pos.z - pp.z);
      if (d < RANGE.ring && d < bd) { bd = d; best = thingFor(r.src, r.kind, r.pos); }
    }
    return best;
  }

  function use(th) {
    if ((cool.get(th.src) || 0) > now) {
      if (th.kind === 'vines') hud.toast('No ripe grapes left here. <i>Più tardi</i> · later. Try another vineyard.');
      if (th.kind === 'lemons') hud.toast('No ripe lemons left on this tree. Try another one.');
      return;
    }
    cool.set(th.src, now + (COOLDOWN[th.kind] || 5));
    const look = th.src.look || th.pos;
    const quest = th.kind === 'fish' ? null : env.quests?.event(th.kind, th.src.pos ? th.src : th);
    const withQuest = (html) => (quest ? `${html}<br>${quest}` : html);
    switch (th.kind) {
      case 'fountain': rest(state, 4); hud.toast(line('fountain')); break;
      // picked for a quest: kept, not eaten
      case 'vines': if (!quest) eat(state, 5); hud.toast(quest ? `<b>l'uva</b> · grapes<br>${quest}` : line('vines'), 3600); break;
      case 'lemons': if (!quest) eat(state, 2); hud.toast(quest ? `<b>il limone</b> · lemon<br>${quest}` : line('lemons'), 3600); break;
      case 'bell': ringBell(); hud.toast(withQuest(line('bell')), 3600); break;
      case 'ring': if (quest) hud.toast(quest, 4200); break;
      case 'lostcat': if (quest) { hud.toast(quest, 4600); th.src.group.visible = false; } break;
      case 'cat': th.src.petT = 2.5; hud.toast(line('cat')); break;
      case 'view': case 'harbour': hud.toast(withQuest(line(th.kind)), 3600); break;
      case 'bench':
        sitting = th;
        if (th.src.seat) {
          // sit on the right end of the bench, facing away from the backrest
          player.group.position.copy(th.src.seat).addScaledVector(th.src.along, 0.7);
          player.group.rotation.y = th.src.yaw;
          player.setSitting(true);
        }
        hud.toast('<b>sedersi</b> · to sit down. You rest a little (move to stand up).');
        break;
      case 'fish':
        fishing = 4;
        hud.toast('<b>pescare</b> · to fish. <i>Aspetta…</i> wait…', 3000);
        break;
    }
    player.faceAt = th.kind === 'bench' ? null : look;
    markDirty();
  }

  function update(dt, moveKey) {
    now += dt;
    if (player.faceAt) { player.faceTowards(player.faceAt, dt); if (!sitting && fishing <= 0) player.faceAt = null; }
    if (sitting) {
      if (moveKey) {
        // stand up in front of the bench
        player.group.position.set(sitting.pos.x, player.group.position.y, sitting.pos.z);
        player.setSitting(false);
        sitting = null; player.faceAt = null;
        return;
      }
      rest(state, (BENCH_REST_PER_HOUR * dt) / REAL_SECONDS_PER_GAME_HOUR);
    }
    if (fishing > 0) {
      fishing -= dt;
      if (fishing <= 0) {
        player.faceAt = null;
        if (rng.chance(0.55)) {
          const quest = env.quests?.event('fish');
          if (!quest) eat(state, 10); // caught for Luca: kept, not eaten
          hud.toast(quest ? `<b>Hai preso un pesce!</b> · You caught a fish!<br>${quest}` : rng.pick(['<b>Hai preso un pesce!</b> · You caught a fish! <b>il pesce</b> (+ hunger)', '<b>Un\'acciuga!</b> · an anchovy, the pride of the Cinque Terre (+ hunger)']), 3600);
        } else hud.toast('<i>Niente…</i> nothing. <b>pazienza</b> · patience!');
        markDirty();
      }
    }
  }

  // a small synthesised church bell
  let ac = null;
  function ringBell() {
    try {
      ac ||= new (window.AudioContext || window.webkitAudioContext)();
      for (let n = 0; n < 2; n++) {
        const t0 = ac.currentTime + n * 0.9;
        for (const [f, g] of [[392, 0.25], [784, 0.12], [1176, 0.06], [196, 0.1]]) {
          const o = ac.createOscillator(), v = ac.createGain();
          o.frequency.value = f * (n ? 0.84 : 1);
          v.gain.setValueAtTime(0.0001, t0);
          v.gain.exponentialRampToValueAtTime(g, t0 + 0.01);
          v.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.6);
          o.connect(v).connect(ac.destination);
          o.start(t0); o.stop(t0 + 2.7);
        }
      }
    } catch (e) { console.warn('[bell] audio unavailable', e); }
  }

  return { nearest, use, update, cooled: (src) => (cool.get(src) || 0) > now, busy: () => !!sitting || fishing > 0, get sitting() { return !!sitting; } };
}

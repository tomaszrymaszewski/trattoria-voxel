// Core game state: clock, coins, hunger, tiredness. One game clock drives everything.
export const REAL_SECONDS_PER_GAME_HOUR = 25; // a full 24 h day lasts 10 real minutes
export const START_HOUR = 8;

// Needs drain per game hour (0..100). Hunger drains slowly; tiredness a bit faster, and faster
// again while working (milestone 5 sets `state.working`).
export const HUNGER_PER_HOUR = 3.0;
export const TIRED_PER_HOUR = 3.6;
export const WORK_TIRED_MULT = 1.5;
export const LOW = 30; // below this the HUD warns and tiredness starts to slow the player

const clamp = (v, a = 0, b = 100) => Math.min(b, Math.max(a, v));

export const WAKE_HOUR = 7;
export const SLEEP_HUNGER_COST = 12; // a night's sleep makes you a bit hungry

export function createState() {
  return {
    seed: 0, day: 1, hour: START_HOUR, coins: 0, hunger: 100, tiredness: 100, working: false,
    // milestone 5: the job
    jobOffered: false, everWorked: false, workSessions: 0, plates: 0,
    quests: {}, // id -> { s: 'active' | 'ready' | 'done', n: progress, seen: [visited place keys] }
  };
}

export function resetState(s, seed) {
  Object.assign(s, createState(), { seed });
}

export function tickState(s, dt) {
  const gh = dt / REAL_SECONDS_PER_GAME_HOUR; // game hours elapsed
  s.hour += gh;
  while (s.hour >= 24) { s.hour -= 24; s.day += 1; }
  s.hunger = clamp(s.hunger - HUNGER_PER_HOUR * gh);
  s.tiredness = clamp(s.tiredness - TIRED_PER_HOUR * (s.working ? WORK_TIRED_MULT : 1) * gh);
}

// Hooks for milestones 5 and 6 (work pays coins; food and sleep restore the meters).
export const addCoins = (s, n) => { s.coins = Math.max(0, Math.round(s.coins + n)); };
export const eat = (s, amount) => { s.hunger = clamp(s.hunger + amount); };
export const rest = (s, amount) => { s.tiredness = clamp(s.tiredness + amount); };

// Sleep until the next WAKE_HOUR: tiredness full, hunger a bit lower.
export function sleepUntilMorning(s) {
  if (s.hour >= WAKE_HOUR) s.day += 1;
  s.hour = WAKE_HOUR;
  s.tiredness = 100;
  s.hunger = clamp(s.hunger - SLEEP_HUNGER_COST);
}

// Seeded 0..1 roll per (world seed, NPC, day): decides whether that NPC will host the player tonight.
export function hostRoll(seed, npcId, day) {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (const ch of `${npcId}:${day}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

export const clockText = (s) => {
  const h = Math.floor(s.hour), m = Math.floor((s.hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

// 0 (comfortable) .. 1 (exhausted) once tiredness is below LOW.
export const tiredFactor = (s) => clamp((LOW - s.tiredness) / LOW, 0, 1);

export function serializeState(s) {
  return {
    seed: s.seed, day: s.day, hour: s.hour, coins: s.coins, hunger: s.hunger, tiredness: s.tiredness,
    jobOffered: s.jobOffered, everWorked: s.everWorked, workSessions: s.workSessions, plates: s.plates,
    quests: s.quests,
  };
}
export function restoreState(s, d) {
  const num = (v, def) => (Number.isFinite(v) ? v : def);
  s.seed = num(d.seed, s.seed);
  s.day = Math.max(1, Math.floor(num(d.day, 1)));
  s.hour = clamp(num(d.hour, START_HOUR), 0, 23.999);
  s.coins = Math.max(0, Math.floor(num(d.coins, 0)));
  s.hunger = clamp(num(d.hunger, 100));
  s.tiredness = clamp(num(d.tiredness, 100));
  s.jobOffered = d.jobOffered === true;
  s.everWorked = d.everWorked === true;
  s.workSessions = Math.max(0, Math.floor(num(d.workSessions, 0)));
  s.plates = Math.max(0, Math.floor(num(d.plates, 0)));
  s.quests = {};
  for (const [id, q] of Object.entries(d.quests && typeof d.quests === 'object' ? d.quests : {}))
    if (q && ['active', 'ready', 'done'].includes(q.s)) s.quests[id] = { s: q.s, n: Math.max(0, Math.floor(num(q.n, 0))), seen: Array.isArray(q.seen) ? q.seen.slice(0, 20).map(String) : [] };
  s.working = false;
}

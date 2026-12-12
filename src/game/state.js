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

export function createState() {
  return { seed: 0, day: 1, hour: START_HOUR, coins: 0, hunger: 100, tiredness: 100, working: false };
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

export const clockText = (s) => {
  const h = Math.floor(s.hour), m = Math.floor((s.hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

// 0 (comfortable) .. 1 (exhausted) once tiredness is below LOW.
export const tiredFactor = (s) => clamp((LOW - s.tiredness) / LOW, 0, 1);

export function serializeState(s) {
  return { seed: s.seed, day: s.day, hour: s.hour, coins: s.coins, hunger: s.hunger, tiredness: s.tiredness };
}
export function restoreState(s, d) {
  const num = (v, def) => (Number.isFinite(v) ? v : def);
  s.seed = num(d.seed, s.seed);
  s.day = Math.max(1, Math.floor(num(d.day, 1)));
  s.hour = clamp(num(d.hour, START_HOUR), 0, 23.999);
  s.coins = Math.max(0, Math.floor(num(d.coins, 0)));
  s.hunger = clamp(num(d.hunger, 100));
  s.tiredness = clamp(num(d.tiredness, 100));
}

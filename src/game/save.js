// Save / load of all progress (seed, player, clock, needs, coins, conversations) in localStorage.
const KEY = 'trattoria.save.v1';

export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.v === 1 && Number.isFinite(s.seed)) return s;
  } catch { /* none / corrupt */ }
  return null;
}

export function writeSave(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...data, v: 1, savedAt: Date.now() }));
    return true;
  } catch {
    return false; // quota or private mode: the game keeps running, just unsaved
  }
}

export function clearSave() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

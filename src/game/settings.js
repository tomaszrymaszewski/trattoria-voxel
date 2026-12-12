// Persistent user preferences (audio devices). Separate from the game save.
const KEY = 'trattoria.settings.v1';
let data = { micId: '', speakerId: '' };
try {
  const s = JSON.parse(localStorage.getItem(KEY));
  if (s && typeof s === 'object') data = { ...data, micId: String(s.micId || ''), speakerId: String(s.speakerId || '') };
} catch { /* no storage or bad JSON: defaults */ }

export const settings = {
  get micId() { return data.micId; },
  get speakerId() { return data.speakerId; },
  set(patch) {
    data = { ...data, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage unavailable */ }
  },
};

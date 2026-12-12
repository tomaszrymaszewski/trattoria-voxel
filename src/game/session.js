// In-memory, per-session player profile. Deliberately NOT persisted to localStorage: the name and
// country are re-entered on every page load and only travel to the server inside the NPC prompt.
export const session = { name: '', country: '' };

const clean = (s) => String(s || '').replace(/[\u0000-\u001f<>{}"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

// What an NPC prompt may know about the player.
export function getProfile() {
  return { name: clean(session.name), country: clean(session.country) };
}
export function setProfile({ name, country }) {
  session.name = clean(name);
  session.country = clean(country);
}

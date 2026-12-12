// Small seeded PRNG (mulberry32). All world generation goes through this — never Math.random.

export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeRng(seed) {
  const r = mulberry32(seed >>> 0);
  const rng = {
    seed: seed >>> 0,
    next: r,
    range: (a, b) => a + (b - a) * r(),
    int: (a, b) => a + Math.floor(r() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(r() * arr.length)],
    chance: (p) => r() < p,
    // Independent stream per subsystem so tweaking one doesn't reshuffle the others.
    fork: (salt) => makeRng((seed ^ hashString(salt)) >>> 0),
  };
  return rng;
}

// Parse ?seed= from the URL; numeric seeds are used as-is, other strings are hashed.
export function seedFromUrl() {
  const p = new URLSearchParams(location.search).get('seed');
  if (p !== null && p.trim() !== '') {
    const n = Number(p);
    return Number.isFinite(n) ? Math.floor(Math.abs(n)) >>> 0 : hashString(p);
  }
  // Choosing a random seed is fine; generation itself is fully seeded.
  return Math.floor(Math.random() * 1e9) >>> 0;
}

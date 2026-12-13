// Day/night cycle: one game clock (hour 0..24) drives sun/moon direction and colour, sky and fog,
// ambient (hemisphere) light, water tint, and how strongly lamps and windows glow.
import * as THREE from 'three';

// Keyframes by hour. Colours are lerped in linear space; numbers are lerped linearly.
const KEYS = [
  { h: 0.0, sky: '#0d1530', sun: '#8fa6d8', sunI: 0.55, hemiS: '#3a4a78', hemiG: '#1a1822', hemiI: 0.55, lamps: 1.0, fogN: 18, fogF: 52, water: '#1c3a52' },
  { h: 4.8, sky: '#1a2140', sun: '#8fa6d8', sunI: 0.45, hemiS: '#3e4a74', hemiG: '#1e1a22', hemiI: 0.55, lamps: 1.0, fogN: 18, fogF: 52, water: '#1f3d55' },
  { h: 6.3, sky: '#e7a888', sun: '#ff9a5a', sunI: 1.6, hemiS: '#c9b4c4', hemiG: '#5a4436', hemiI: 0.85, lamps: 0.55, fogN: 22, fogF: 58, water: '#4a7f9a' },
  { h: 8.0, sky: '#d6e0e2', sun: '#ffe0b4', sunI: 3.1, hemiS: '#cdd8ef', hemiG: '#6a5238', hemiI: 1.2, lamps: 0.0, fogN: 28, fogF: 66, water: '#3f93b4' },
  { h: 13.0, sky: '#cfe0ea', sun: '#fff1da', sunI: 3.5, hemiS: '#d2ddf0', hemiG: '#6a5238', hemiI: 1.35, lamps: 0.0, fogN: 30, fogF: 70, water: '#3f9ab8' },
  { h: 17.4, sky: '#e9c9a0', sun: '#ffbf7a', sunI: 3.6, hemiS: '#cdd5ef', hemiG: '#6a5238', hemiI: 1.3, lamps: 0.05, fogN: 26, fogF: 62, water: '#3f93b4' },
  { h: 19.3, sky: '#d98a6c', sun: '#ff7a46', sunI: 1.7, hemiS: '#b9a4c0', hemiG: '#4a3a30', hemiI: 0.85, lamps: 0.7, fogN: 22, fogF: 58, water: '#3a6f8e' },
  { h: 20.8, sky: '#28294c', sun: '#8fa6d8', sunI: 0.5, hemiS: '#3e4a78', hemiG: '#1c1a24', hemiI: 0.6, lamps: 1.0, fogN: 18, fogF: 54, water: '#1f3d58' },
  { h: 24.0, sky: '#0d1530', sun: '#8fa6d8', sunI: 0.55, hemiS: '#3a4a78', hemiG: '#1a1822', hemiI: 0.55, lamps: 1.0, fogN: 18, fogF: 52, water: '#1c3a52' },
].map((k) => ({
  ...k,
  sky: new THREE.Color(k.sky), sun: new THREE.Color(k.sun), hemiS: new THREE.Color(k.hemiS),
  hemiG: new THREE.Color(k.hemiG), water: new THREE.Color(k.water),
}));

const SUNRISE = 5.6, SUNSET = 20.4; // the light switches between sun and moon at these hours
const MOON_DIR = new THREE.Vector3(0.45, 0.78, 0.42).normalize();

// Sun path: rises in the east (+x), sets in the west (-x), always a little to the south (+z)
// so shadows fall towards the camera like the golden-hour look of the prototype.
export function sunDirection(hour, out = new THREE.Vector3()) {
  if (hour < SUNRISE || hour > SUNSET) return out.copy(MOON_DIR);
  const a = ((hour - SUNRISE) / (SUNSET - SUNRISE)) * Math.PI;
  return out.set(Math.cos(a), Math.max(0.16, Math.sin(a) * 0.95), 0.45).normalize();
}

export function createDayNight({ scene, sun, hemi, mats, lampLights, interior }) {
  const cur = {
    sky: new THREE.Color(), sun: new THREE.Color(), hemiS: new THREE.Color(), hemiG: new THREE.Color(), water: new THREE.Color(),
  };
  const dir = new THREE.Vector3();
  let night = 0; // 0 day .. 1 night (from the lamp curve)

  function sample(hour) {
    let a = KEYS[0], b = KEYS[1];
    for (let n = 0; n < KEYS.length - 1; n++) if (hour >= KEYS[n].h && hour <= KEYS[n + 1].h) { a = KEYS[n]; b = KEYS[n + 1]; break; }
    const t = (hour - a.h) / (b.h - a.h || 1);
    const s = t * t * (3 - 2 * t); // ease between keys
    for (const k of ['sky', 'sun', 'hemiS', 'hemiG', 'water']) cur[k].copy(a[k]).lerp(b[k], s);
    return {
      sunI: a.sunI + (b.sunI - a.sunI) * s, hemiI: a.hemiI + (b.hemiI - a.hemiI) * s, lamps: a.lamps + (b.lamps - a.lamps) * s,
      fogN: a.fogN + (b.fogN - a.fogN) * s, fogF: a.fogF + (b.fogF - a.fogF) * s,
    };
  }

  // Dim the light around the sun <-> moon switch so the direction change is not noticeable.
  function switchFade(hour) {
    const d = Math.min(Math.abs(hour - SUNRISE), Math.abs(hour - SUNSET));
    return 0.25 + 0.75 * Math.min(1, d / 0.45);
  }

  function update(hour) {
    const k = sample(hour);
    night = k.lamps;
    scene.background.copy(cur.sky);
    scene.fog.color.copy(cur.sky);
    scene.fog.near = k.fogN;
    scene.fog.far = k.fogF;
    sun.color.copy(cur.sun);
    sun.intensity = k.sunI * switchFade(hour);
    sunDirection(hour, dir);
    hemi.color.copy(cur.hemiS);
    hemi.groundColor.copy(cur.hemiG);
    hemi.intensity = k.hemiI;

    // glowing voxels: street lamp heads and house windows (values > 1 feed the bloom pass)
    const L = k.lamps;
    mats.lamp.color.setRGB(0.55 + L * 2.0, 0.53 + L * 1.6, 0.5 + L * 1.05);
    mats.win.color.setRGB(0.33 + L * 1.55, 0.36 + L * 1.2, 0.44 + L * 0.6);
    mats.glow.color.setScalar(1 + L * 0.5);
    mats.water.color.copy(cur.water);
    mats.sign.emissiveIntensity = L * 0.35;
    if (mats.hotelSign) mats.hotelSign.emissiveIntensity = L * 0.35;
    for (const l of lampLights) l.userData.level = L;
    interior.level = 1 + L * 0.6;
    return dir;
  }

  return { update, isNight: () => night > 0.5, nightLevel: () => night };
}

// A small pool of point lights that sit on the street lamps closest to the player, so the
// town can have many lamps while only a few lights are ever active.
export function createLampPool(scene, count = 4) {
  const lights = [];
  for (let n = 0; n < count; n++) {
    const l = new THREE.PointLight('#ffc47a', 0, 10, 1.6);
    l.userData.level = 0;
    scene.add(l);
    lights.push(l);
  }
  let lamps = [];
  let timer = 0;
  const near = [];
  return {
    lights,
    setLamps(list) { lamps = list; timer = 0; },
    update(dt, focus) {
      timer -= dt;
      if (timer <= 0) {
        timer = 0.4;
        near.length = 0;
        for (const p of lamps) near.push([p.distanceToSquared(focus), p]);
        near.sort((a, b) => a[0] - b[0]);
        lights.forEach((l, n) => { if (near[n]) l.position.copy(near[n][1]); });
      }
      lights.forEach((l, n) => { l.intensity = near[n] ? l.userData.level * 9 : 0; });
    },
    dispose() { lights.forEach((l) => scene.remove(l)); },
  };
}

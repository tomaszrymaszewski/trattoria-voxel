// See-through walls: a building standing between the camera and the player loses most of its
// opacity as a whole (every voxel carries its building id; the occluding ids are found each frame
// by casting rays from the camera to the player against the buildings' boxes). Anything else in the
// way (terrace walls, trees) loses most of its opacity inside a cone from the camera to the player. Done in the world
// materials' shaders with a 4×4 ordered dither (screen-door transparency), so it needs no sorting
// and works with instanced meshes; the shadow pass uses its own depth material and is unaffected.
//
//   addOcclusionCut(material)            // once per world material
//   updateOcclusion(camera, playerPos, on, buildings) // every frame; buildings[id] = Box3
import * as THREE from 'three';

const MAX_IDS = 8;
const KEEP = 0.22; // fraction of an occluder's pixels still drawn inside the cut
const uniforms = {
  uOccP: { value: new THREE.Vector3() }, // player chest in view space
  uOccR: { value: 1.25 }, // cut radius at the player (m)
  uOccFeet: { value: 0 }, // player feet height (world y)
  uOccOn: { value: 0 },
  uOccIds: { value: new Float32Array(MAX_IDS) }, // building ids to fade (0 = unused slot)
};

const VERT_HEAD = 'attribute float aBld;\nvarying vec3 vOccView;\nvarying float vOccWY;\nvarying float vBld;\n';
const VERT_BODY = `#include <project_vertex>
  vOccView = mvPosition.xyz;
  vBld = aBld;
  {
    vec4 occW = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      occW = instanceMatrix * occW;
    #endif
    vOccWY = (modelMatrix * occW).y;
  }`;
const FRAG_HEAD = `uniform vec3 uOccP;
uniform float uOccR, uOccFeet, uOccOn;
uniform float uOccIds[${MAX_IDS}];
varying vec3 vOccView;
varying float vOccWY;
varying float vBld;
float occBayer(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  int x = int(q.x), y = int(q.y);
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[y * 4 + x]) + 0.5) / 16.0;
}
`;
const FRAG_BODY = `void main() {
  if (uOccOn > 0.5 && vBld > 0.5) {
    bool hit = false;
    for (int n = 0; n < ${MAX_IDS}; n++) hit = hit || abs(uOccIds[n] - vBld) < 0.5;
    if (hit && occBayer(gl_FragCoord.xy) < 1.0 - ${KEEP.toFixed(2)}) discard;
  }
  if (uOccOn > 0.5 && vOccWY > uOccFeet + 0.3) {
    float pd = length(uOccP);
    vec3 dir = uOccP / pd;
    float along = dot(vOccView, dir);
    if (along > 0.5 && along < pd - 0.8) {
      float perp = length(vOccView - dir * along);
      float r = uOccR * along / pd; // a cone from the camera: a constant circle on screen
      float k = 1.0 - smoothstep(r * 0.65, r, perp);
      if (k > 0.0 && occBayer(gl_FragCoord.xy) < k * (1.0 - ${KEEP.toFixed(2)})) discard;
    }
  }
`;

export function addOcclusionCut(material) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <project_vertex>', VERT_BODY);
    sh.fragmentShader = FRAG_HEAD + sh.fragmentShader.replace('void main() {', FRAG_BODY);
  };
  material.customProgramCacheKey = () => 'occlude';
  material.needsUpdate = true;
}

const tmp = new THREE.Vector3(), ray = new THREE.Ray(), hitP = new THREE.Vector3(), target = new THREE.Vector3();
// points on the player that should stay visible: head, chest, feet, and both sides
const PROBES = [[0, 1.7, 0], [0, 1.0, 0], [0, 0.2, 0], [0.35, 1.0, 0], [-0.35, 1.0, 0]];
export function updateOcclusion(camera, playerPos, on, buildings = []) {
  uniforms.uOccOn.value = on ? 1 : 0;
  const ids = uniforms.uOccIds.value;
  ids.fill(0);
  if (!on) return;
  camera.updateMatrixWorld();
  tmp.set(playerPos.x, playerPos.y + 1.0, playerPos.z).applyMatrix4(camera.matrixWorldInverse);
  uniforms.uOccP.value.copy(tmp);
  uniforms.uOccFeet.value = playerPos.y;
  // which buildings block the view of the player?
  let n = 0;
  const cam = camera.position;
  for (let id = 1; id < buildings.length && n < MAX_IDS; id++) {
    const box = buildings[id];
    if (!box || box.containsPoint(playerPos)) continue;
    for (const [dx, dy, dz] of PROBES) {
      target.set(playerPos.x + dx, playerPos.y + dy, playerPos.z + dz);
      const dist = cam.distanceTo(target);
      ray.origin.copy(cam);
      ray.direction.copy(target).sub(cam).normalize();
      if (ray.intersectBox(box, hitP) && cam.distanceTo(hitP) < dist - 0.3) { ids[n++] = id; break; }
    }
  }
}

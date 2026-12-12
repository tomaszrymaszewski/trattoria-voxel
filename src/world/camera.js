// Third-person, slightly tilted top-down follow camera with smooth lerp.
import * as THREE from 'three';

export function createFollowCamera(aspect) {
  const camera = new THREE.PerspectiveCamera(36, aspect, 0.5, 120);
  const yaw = 0.28, pitch = 0.9;
  const target = new THREE.Vector3();
  const look = new THREE.Vector3();
  let dist = 17;

  const offsetFor = (d) =>
    new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);

  function snap(p) {
    target.copy(p);
    look.copy(p);
    camera.position.copy(p).add(offsetFor(dist));
    camera.lookAt(look);
  }

  function update(dt, p, inside) {
    const k = 1 - Math.exp(-4 * dt);
    dist += ((inside ? 13 : 17) - dist) * (1 - Math.exp(-2 * dt));
    target.lerp(p, k);
    look.copy(target).y += 0.6;
    camera.position.copy(look).add(offsetFor(dist));
    camera.lookAt(look);
  }

  return { camera, update, snap };
}

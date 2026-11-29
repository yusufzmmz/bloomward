// VINEWARD — witnessed rewrite.
// creatures.js — the Blight Husk, an original shambling vine-creature made from boxes. It is not
// copied from any existing game. It walks slowly across the island toward a target, chases the
// nearest plant (or the player when there are no plants), and eats plants it reaches.

import * as THREE from '../vendor/three.module.min.js';

/** Desaturated purple-brown palette for the husk's body. */
const BODY = new THREE.Color(0x3a2436);
const BODY_DARK = new THREE.Color(0x2a1828);
const EYE = new THREE.Color(0xc89bff);
const VINE = new THREE.Color(0x2f2426);

// Moss variant palette: green body, darker green vines, amber glowing eyes.
const MOSS_BODY = new THREE.Color(0x5a8a3a);
const MOSS_BODY_DARK = new THREE.Color(0x3a5a28);
const MOSS_EYE = new THREE.Color(0xffb02e);
const MOSS_VINE = new THREE.Color(0x2a4a1a);

/** Construct a Blight Husk and return it. The husk is roughly the knight's height.
 * variant: 'dark' (default) — current design; 'moss' — moss-green vine brute. */
export function createHusk(variant) {
  const group = new THREE.Group();

  const isMoss = variant === 'moss';

  // ---- body ------------------------------------------------------------------------------------
  const bodyMat = new THREE.MeshStandardMaterial({ color: isMoss ? MOSS_BODY : BODY, roughness: 0.95 });
  const bodyGeo = new THREE.BoxGeometry(0.55, 1.0, 0.4);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.set(0, 1.0, 0);
  body.name = 'body';
  group.add(body);

  // Hunched shoulders: two forward-tilted boxes on top of the body.
  const shoulderMat = new THREE.MeshStandardMaterial({ color: isMoss ? MOSS_BODY_DARK : BODY_DARK, roughness: 0.95 });
  const shoulderGeo = new THREE.BoxGeometry(0.3, 0.28, 0.3);
  const leftShoulder = new THREE.Mesh(shoulderGeo, shoulderMat);
  leftShoulder.position.set(-0.32, 1.5, 0.08);
  leftShoulder.rotation.z = 0.3;
  leftShoulder.name = 'left-shoulder';
  group.add(leftShoulder);

  const rightShoulder = new THREE.Mesh(shoulderGeo, shoulderMat);
  rightShoulder.position.set(0.32, 1.5, 0.08);
  rightShoulder.rotation.z = -0.3;
  rightShoulder.name = 'right-shoulder';
  group.add(rightShoulder);

  // ---- arms ------------------------------------------------------------------------------------
  // Too-long arms: longer than a normal humanoid, hanging down past the body.
  const armGeo = new THREE.BoxGeometry(0.14, 1.05, 0.14);
  const armMat = new THREE.MeshStandardMaterial({ color: isMoss ? MOSS_BODY_DARK : BODY_DARK, roughness: 0.95 });

  const leftArm = new THREE.Mesh(armGeo, armMat);
  leftArm.position.set(-0.42, 1.1, 0.02);
  leftArm.name = 'left-arm';
  group.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, armMat);
  rightArm.position.set(0.42, 1.1, 0.02);
  rightArm.name = 'right-arm';
  group.add(rightArm);

  // Dry vine strands on the back: a small cluster of thin boxes.
  const vineMat = new THREE.MeshStandardMaterial({ color: isMoss ? MOSS_VINE : VINE, roughness: 1.0 });
  const vineGeo = new THREE.BoxGeometry(0.05, 0.5, 0.05);
  for (let i = 0; i < 5; i += 1) {
    const vine = new THREE.Mesh(vineGeo, vineMat);
    const xOff = -0.18 + i * 0.085;
    vine.position.set(xOff, 1.6, -0.22);
    vine.rotation.z = (i - 2) * 0.12;
    vine.name = 'vine';
    group.add(vine);
  }

  // ---- head ------------------------------------------------------------------------------------
  // A small hunched head on the front of the body.
  const headMat = new THREE.MeshStandardMaterial({ color: BODY, roughness: 0.95 });
  const headGeo = new THREE.BoxGeometry(0.34, 0.32, 0.3);
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.set(0, 1.72, 0.14);
  head.name = 'head';
  group.add(head);

  // Two glowing eyes on the front of the head.
  const eyeGeo = new THREE.BoxGeometry(0.05, 0.07, 0.02);
  const eyeMat = new THREE.MeshBasicMaterial({ color: isMoss ? MOSS_EYE : EYE });
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.09, 1.72, 0.295);
  leftEye.name = 'left-eye';
  group.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.09, 1.72, 0.295);
  rightEye.name = 'right-eye';
  group.add(rightEye);

  group.userData = { health: 3, height: 2.0 };

  return group;
}

/** Move the husk slowly toward `targetPos` along the ground. The husk stops within 1.2 blocks of
 * the target and keeps its feet on the island surface (y = world.topAt(x, z) + 1). */
export function updateHusk(husk, world, targetPos, dt) {
  const group = husk;
  const speed = 1.2;

  const dx = targetPos.x - group.position.x;
  const dz = targetPos.z - group.position.z;
  const dist = Math.hypot(dx, dz);

  if (dist > 1.2) {
    const nx = dx / dist;
    const nz = dz / dist;
    const move = speed * dt;
    const step = Math.min(move, dist);

    const newX = group.position.x + nx * step;
    const newZ = group.position.z + nz * step;
    const groundY = world.topAt(Math.round(newX), Math.round(newZ));
    if (groundY >= 0) {
      group.position.set(newX, groundY + 1, newZ);
    }
  } else {
    // Snap to the target surface when close enough.
    const groundY = world.topAt(Math.round(targetPos.x), Math.round(targetPos.z));
    if (groundY >= 0) {
      group.position.set(targetPos.x, groundY + 1, targetPos.z);
    }
  }

  // Face the direction of travel.
  if (dist > 0.001) {
    const targetYaw = Math.atan2(dx, dz);
    let current = group.rotation.y;
    let diff = targetYaw - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    group.rotation.y += diff * Math.min(1, dt * 8);
  }
}

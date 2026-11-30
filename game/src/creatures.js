// COVERAGE PASS — my take: creatures.js is the pressure in VINEWARD, packing the Blight husk's AI plus the wolf, bull and dragon that fill the staged frames.
// VINEWARD — witnessed rewrite.
// creatures.js — the Blight Husk, an original shambling vine-creature made from boxes. It is not
// copied from any existing game. It walks slowly across the island toward a target, chases the
// nearest plant (or the player when there are no plants), and eats plants it reaches.
//
// Role in VINEWARD: owns the husk AI and the shot actors (wolf, bull, dragon). Each model faces +Z,
// so staging yaws them with rotation.y = atan2(camX - x, camZ - z) to meet the camera. Poses are
// cosmetic only: they never move the root, so a staged actor stays on the block it was placed on.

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

/** Palette for the bull: a warm brown coat, a darker brown shadow, pale horns, a dark hoof and
 * a dark tail tuft. Original voxel colours — not copied from any specific artwork. */
const BULL_COAT = new THREE.Color(0x7a4a24);
const BULL_SHADOW = new THREE.Color(0x5a3618);
const BULL_HORN = new THREE.Color(0xe0c8a0);
const BULL_HOOF = new THREE.Color(0x2a1c10);
const BULL_TUFT = new THREE.Color(0x3a2410);

/** Construct a large brown voxel bull and return it. The bull is a deep-barrel quadruped: a wide
 * body block with a shoulder hump, a head with long pale horns, stocky legs, and a tail with a
 * tuft. It faces +Z by default (head forward). The head is set low via userData.rampage so a
 * caller can drop the head for a rampage pose.
 *
 * userData: { health, height, rampage: boolean }. poseRampage(bull) lowers the head and sets
 * rampage = true; poseNeutral(bull) raises the head back to a normal standing pose. */
export function createBull() {
  const group = new THREE.Group();

  // ---- body: a deep barrel, wider (x) than tall, with a shoulder hump --------------------
  const bodyMat = new THREE.MeshStandardMaterial({ color: BULL_COAT, roughness: 0.95 });
  const bodyGeo = new THREE.BoxGeometry(1.2, 0.8, 0.7);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.set(0, 1.1, 0.1);
  body.name = 'body';
  group.add(body);

  // Shoulder hump: a rounded-ish extra block on the front-top of the body.
  const humpGeo = new THREE.BoxGeometry(0.7, 0.3, 0.5);
  const hump = new THREE.Mesh(humpGeo, matBull(BULL_SHADOW));
  hump.position.set(0, 1.55, 0.15);
  hump.name = 'hump';
  group.add(hump);

  // A shadow stripe along the lower belly for depth.
  const bellyGeo = new THREE.BoxGeometry(1.18, 0.1, 0.68);
  const belly = new THREE.Mesh(bellyGeo, matBull(BULL_SHADOW));
  belly.position.set(0, 0.75, 0.1);
  belly.name = 'belly';
  group.add(belly);

  // ---- head: a boxy muzzle, broad snout, with long pale horns --------------------------
  const headGroup = new THREE.Group();
  headGroup.name = 'head';
  group.add(headGroup);

  // Head block: a square-ish block, with the muzzle extending forward (+Z).
  const headGeo = new THREE.BoxGeometry(0.5, 0.4, 0.4);
  const head = new THREE.Mesh(headGeo, matBull(BULL_COAT));
  head.position.set(0, 0.15, 0.1);
  head.name = 'head-block';
  headGroup.add(head);

  // Muzzle / snout: a broad block extending forward, about a third of the head length.
  const muzzleGeo = new THREE.BoxGeometry(0.4, 0.28, 0.3);
  const muzzle = new THREE.Mesh(muzzleGeo, matBull(BULL_SHADOW));
  muzzle.position.set(0, 0.06, 0.35);
  muzzle.name = 'muzzle';
  headGroup.add(muzzle);

  // Nostril dots on the front of the muzzle.
  const nostrilGeo = new THREE.BoxGeometry(0.05, 0.05, 0.02);
  const nostrilMat = new THREE.MeshBasicMaterial({ color: 0x1a0e06 });
  const nose = new THREE.Mesh(nostrilGeo, nostrilMat);
  nose.position.set(0, 0.06, 0.5);
  nose.name = 'nose';
  headGroup.add(nose);

  // Eye bumps on the head.
  const eyeGeo = new THREE.BoxGeometry(0.06, 0.08, 0.04);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a0e06 });
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.14, 0.22, 0.3);
  leftEye.name = 'left-eye';
  headGroup.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.14, 0.22, 0.3);
  rightEye.name = 'right-eye';
  headGroup.add(rightEye);

  // Long pale horns: two horns rising from the top of the head, as long as the head plus
  // neck — conical-ish, built from stacked boxes that taper. Spread slightly outward.
  const hornGeo = new THREE.BoxGeometry(0.06, 0.06, 0.2);
  const hornBaseY = 0.35;
  for (let i = 0; i < 4; i += 1) {
    const stack = new THREE.Mesh(
      new THREE.BoxGeometry(0.07 - i * 0.012, 0.07 - i * 0.01, 0.2 - i * 0.015),
      matBull(BULL_HORN, 0.55)
    );
    const side = i < 2 ? -1 : 1;
    const idx = i < 2 ? i : i - 2;
    const xOff = side * (0.18 + idx * 0.05);
    stack.position.set(xOff, hornBaseY + i * 0.16, 0.12);
    stack.name = 'horn';
    headGroup.add(stack);
  }

  // ---- legs: four stocky legs, two visible in front (+Z side) and two behind ----------
  const legGeo = new THREE.BoxGeometry(0.22, 0.8, 0.22);
  const legMat = new THREE.MeshStandardMaterial({ color: BULL_COAT, roughness: 0.95 });

  // Front legs (near +Z).
  const leftFrontLeg = new THREE.Mesh(legGeo, legMat);
  leftFrontLeg.position.set(-0.35, 0.4, 0.35);
  leftFrontLeg.name = 'left-front-leg';
  group.add(leftFrontLeg);

  const rightFrontLeg = new THREE.Mesh(legGeo, legMat);
  rightFrontLeg.position.set(0.35, 0.4, 0.35);
  rightFrontLeg.name = 'right-front-leg';
  group.add(rightFrontLeg);

  // Hind legs (near -Z).
  const leftHindLeg = new THREE.Mesh(legGeo, legMat);
  leftHindLeg.position.set(-0.35, 0.4, -0.35);
  leftHindLeg.name = 'left-hind-leg';
  group.add(leftHindLeg);

  const rightHindLeg = new THREE.Mesh(legGeo, legMat);
  rightHindLeg.position.set(0.35, 0.4, -0.35);
  rightHindLeg.name = 'right-hind-leg';
  group.add(rightHindLeg);

  // Hooves: dark blocks at the bottom of each visible leg.
  const hoofGeo = new THREE.BoxGeometry(0.24, 0.08, 0.24);
  const hoofMat = new THREE.MeshStandardMaterial({ color: BULL_HOOF, roughness: 0.9 });
  const leftFrontHoof = new THREE.Mesh(hoofGeo, hoofMat);
  leftFrontHoof.position.set(-0.35, 0.04, 0.35);
  leftFrontHoof.name = 'left-front-hoof';
  group.add(leftFrontHoof);

  const rightFrontHoof = new THREE.Mesh(hoofGeo, hoofMat);
  rightFrontHoof.position.set(0.35, 0.04, 0.35);
  rightFrontHoof.name = 'right-front-hoof';
  group.add(rightFrontHoof);

  const leftHindHoof = new THREE.Mesh(hoofGeo, hoofMat);
  leftHindHoof.position.set(-0.35, 0.04, -0.35);
  leftHindHoof.name = 'left-hind-hoof';
  group.add(leftHindHoof);

  const rightHindHoof = new THREE.Mesh(hoofGeo, hoofMat);
  rightHindHoof.position.set(0.35, 0.04, -0.35);
  rightHindHoof.name = 'right-hind-hoof';
  group.add(rightHindHoof);

  // ---- tail: a thin tail block hanging back (-Z) with a tuft at the end ------------------
  const tailGroup = new THREE.Group();
  tailGroup.name = 'tail';
  group.add(tailGroup);

  const tailGeo = new THREE.BoxGeometry(0.05, 0.5, 0.05);
  const tail = new THREE.Mesh(tailGeo, matBull(BULL_SHADOW));
  tail.position.set(0, 0.95, -0.45);
  tail.name = 'tail-stem';
  tailGroup.add(tail);

  // Tail tuft: a small dark brush at the end of the tail.
  const tuftGeo = new THREE.BoxGeometry(0.1, 0.14, 0.1);
  const tuft = new THREE.Mesh(tuftGeo, matBull(BULL_TUFT));
  tuft.position.set(0, 0.7, -0.5);
  tuft.name = 'tail-tuft';
  tailGroup.add(tuft);

  group.userData = { health: 8, height: 1.8, rampage: false };

  return group;
}

/** Lower the bull's head into a rampage pose: the head group rotates down so the muzzle points
 * toward the ground, and the rampage flag is set. The body stays put. */
export function poseRampage(bull) {
  const head = bull.getObjectByName('head');
  if (head) {
    head.rotation.x = 0.9;
  }
  bull.userData.rampage = true;
}

/** Raise the bull's head back to a normal standing pose and clear the rampage flag. */
export function poseNeutralBull(bull) {
  const head = bull.getObjectByName('head');
  if (head) {
    head.rotation.x = 0;
  }
  bull.userData.rampage = false;
}

/** Palette for the wolf: a muted grey coat, a darker grey shadow, a pale muzzle, dark eyes and
 * a dark tail tip. Original voxel colours. */
const WOLF_COAT = new THREE.Color(0x6a6a6a);
const WOLF_SHADOW = new THREE.Color(0x4a4a4a);
const WOLF_MUZZLE = new THREE.Color(0x9a9a9a);
const WOLF_EYE = new THREE.Color(0x2a2a1a);
const WOLF_TIP = new THREE.Color(0x2a2a2a);

/** Construct a grey voxel wolf and return it. The wolf is a lean canine: a rectangular tapering
 * body, a broad muzzle (about a third of the head), upright triangular ears with rounded tips,
 * and a raised bushy tail that reaches up toward the spine line. It faces +Z by default (head
 * forward). Original design — not a dog, not a copy of any specific artwork. */
export function createWolf() {
  const group = new THREE.Group();

  // ---- body: a rectangle that tapers very slightly toward the rear ------------------------
  const bodyMat = new THREE.MeshStandardMaterial({ color: WOLF_COAT, roughness: 0.9 });
  const bodyGeo = new THREE.BoxGeometry(0.9, 0.55, 0.5);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.set(0, 0.7, 0);
  body.name = 'body';
  group.add(body);

  // A shadow stripe under the belly.
  const bellyGeo = new THREE.BoxGeometry(0.88, 0.08, 0.48);
  const belly = new THREE.Mesh(bellyGeo, matWolf(WOLF_SHADOW));
  belly.position.set(0, 0.46, 0);
  belly.name = 'belly';
  group.add(belly);

  // ---- neck: thick and full, covering the shoulder joint ----------------------------------
  const neckGeo = new THREE.BoxGeometry(0.4, 0.4, 0.3);
  const neck = new THREE.Mesh(neckGeo, matWolf(WOLF_COAT));
  neck.position.set(0, 0.95, 0.35);
  neck.name = 'neck';
  group.add(neck);

  // ---- head: a wedge / broad-muzzle head, with upright rounded-tip ears ------------------
  const headGroup = new THREE.Group();
  headGroup.name = 'head';
  group.add(headGroup);

  // Head block: a square block.
  const headGeo = new THREE.BoxGeometry(0.4, 0.34, 0.34);
  const head = new THREE.Mesh(headGeo, matWolf(WOLF_COAT));
  head.position.set(0, 0.18, 0.1);
  head.name = 'head-block';
  headGroup.add(head);

  // Broad muzzle / snout: a block extending forward, about a third of the head length.
  const muzzleGeo = new THREE.BoxGeometry(0.3, 0.24, 0.28);
  const muzzle = new THREE.Mesh(muzzleGeo, matWolf(WOLF_MUZZLE));
  muzzle.position.set(0, 0.08, 0.32);
  muzzle.name = 'muzzle';
  headGroup.add(muzzle);

  // Nose on the front of the muzzle.
  const noseGeo = new THREE.BoxGeometry(0.14, 0.06, 0.03);
  const noseMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, 0.08, 0.47);
  nose.name = 'nose';
  headGroup.add(nose);

  // Amber-brown eyes on the head.
  const eyeGeo = new THREE.BoxGeometry(0.05, 0.07, 0.03);
  const eyeMat = new THREE.MeshBasicMaterial({ color: WOLF_EYE });
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.12, 0.22, 0.28);
  leftEye.name = 'left-eye';
  headGroup.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.12, 0.22, 0.28);
  rightEye.name = 'right-eye';
  headGroup.add(rightEye);

  // Upright triangular ears with rounded tips: two triangles on top of the head.
  const earGeo = new THREE.BoxGeometry(0.1, 0.22, 0.06);
  const earMat = new THREE.MeshStandardMaterial({ color: WOLF_COAT, roughness: 0.85 });
  const leftEar = new THREE.Mesh(earGeo, earMat);
  leftEar.position.set(-0.14, 0.4, 0.06);
  leftEar.rotation.z = -0.12;
  leftEar.name = 'left-ear';
  headGroup.add(leftEar);

  const rightEar = new THREE.Mesh(earGeo, earMat);
  rightEar.position.set(0.14, 0.4, 0.06);
  rightEar.rotation.z = 0.12;
  rightEar.name = 'right-ear';
  headGroup.add(rightEar);

  // Inner ear / ear-tip darkening: a small dark block at the tip of each ear.
  const earTipGeo = new THREE.BoxGeometry(0.08, 0.05, 0.05);
  const earTipMat = new THREE.MeshBasicMaterial({ color: WOLF_SHADOW });
  const leftEarTip = new THREE.Mesh(earTipGeo, earTipMat);
  leftEarTip.position.set(-0.14, 0.51, 0.06);
  leftEarTip.name = 'left-ear-tip';
  headGroup.add(leftEarTip);

  const rightEarTip = new THREE.Mesh(earTipGeo, earTipMat);
  rightEarTip.position.set(0.14, 0.51, 0.06);
  rightEarTip.name = 'right-ear-tip';
  headGroup.add(rightEarTip);

  // ---- legs: four lean legs ------------------------------------------------------
  const legGeo = new THREE.BoxGeometry(0.14, 0.5, 0.14);
  const legMat = new THREE.MeshStandardMaterial({ color: WOLF_COAT, roughness: 0.9 });

  const leftFrontLeg = new THREE.Mesh(legGeo, legMat);
  leftFrontLeg.position.set(-0.22, 0.28, 0.3);
  leftFrontLeg.name = 'left-front-leg';
  group.add(leftFrontLeg);

  const rightFrontLeg = new THREE.Mesh(legGeo, legMat);
  rightFrontLeg.position.set(0.22, 0.28, 0.3);
  rightFrontLeg.name = 'right-front-leg';
  group.add(rightFrontLeg);

  const leftHindLeg = new THREE.Mesh(legGeo, legMat);
  leftHindLeg.position.set(-0.22, 0.28, -0.3);
  leftHindLeg.name = 'left-hind-leg';
  group.add(leftHindLeg);

  const rightHindLeg = new THREE.Mesh(legGeo, legMat);
  rightHindLeg.position.set(0.22, 0.28, -0.3);
  rightHindLeg.name = 'right-hind-leg';
  group.add(rightHindLeg);

  // ---- tail: a raised bushy tail reaching up toward the spine line ----------------------
  const tailGroup = new THREE.Group();
  tailGroup.name = 'tail';
  group.add(tailGroup);

  const tailStemGeo = new THREE.BoxGeometry(0.06, 0.45, 0.06);
  const tailStem = new THREE.Mesh(tailStemGeo, matWolf(WOLF_SHADOW));
  tailStem.position.set(0, 0.5, -0.4);
  tailStem.rotation.x = -0.5;
  tailStem.name = 'tail-stem';
  tailGroup.add(tailStem);

  // Bushy tail tuft at the raised end.
  const tailTuftGeo = new THREE.BoxGeometry(0.14, 0.16, 0.12);
  const tailTuft = new THREE.Mesh(tailTuftGeo, matWolf(WOLF_COAT));
  tailTuft.position.set(0, 0.72, -0.46);
  tailTuft.rotation.x = -0.5;
  tailTuft.name = 'tail-tuft';
  tailGroup.add(tailTuft);

  // Dark tail tip.
  const tailTipGeo = new THREE.BoxGeometry(0.1, 0.08, 0.08);
  const tailTip = new THREE.Mesh(tailTipGeo, matWolf(WOLF_TIP));
  tailTip.position.set(0, 0.82, -0.46);
  tailTip.rotation.x = -0.5;
  tailTip.name = 'tail-tip';
  tailGroup.add(tailTip);

  group.userData = { health: 5, height: 1.1 };

  return group;
}

// ---- small helpers ----------------------------------------------------------------------------

function matBull(color, roughness = 0.95) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}

function matWolf(color, roughness = 0.9) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}

// ---- DRAGON ----------------------------------------------------------------------------------
// An original blocky dragon: long segmented body, two flat spread wings, horned head, and a
// trailing tail. Dark violet body with a pale belly. It faces +Z by default; rotate around Y to
// aim it elsewhere.
export function createDragon() {
  const group = new THREE.Group();

  const BODY_COLOR = new THREE.Color(0x3a2050);
  const BELLY_COLOR = new THREE.Color(0x9c8aa8);
  const WING_COLOR = new THREE.Color(0x2a1840);
  const HORN_COLOR = new THREE.Color(0x6a5070);

  // ---- body segments: a long chain of boxes tapering toward the tail ------------------
  const segCount = 5;
  const segGeo = new THREE.BoxGeometry(0.5, 0.35, 0.7);
  const bodyMat = new THREE.MeshStandardMaterial({ color: BODY_COLOR, roughness: 0.9 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: BELLY_COLOR, roughness: 0.9 });

  for (let i = 0; i < segCount; i += 1) {
    const seg = new THREE.Mesh(segGeo, bodyMat);
    const t = i / (segCount - 1);
    const x = -1.2 + i * 0.6;
    const scaleZ = 1 - t * 0.4;
    seg.position.set(x, 0.4, 0);
    seg.scale.z = scaleZ;
    seg.name = 'body-' + i;
    group.add(seg);

    // Pale belly strip on the underside of each segment.
    const belly = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.08, 0.5 * scaleZ),
      bellyMat,
    );
    belly.position.set(x, 0.2, 0);
    belly.name = 'belly-' + i;
    group.add(belly);
  }

  // ---- neck + head: horned head at the front ------------------------------------------
  const neck = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 0.3, 0.4),
    bodyMat,
  );
  neck.position.set(0.3, 0.55, 0.35);
  neck.name = 'neck';
  group.add(neck);

  const headGroup = new THREE.Group();
  headGroup.name = 'head';
  headGroup.position.set(0.6, 0.65, 0.5);
  group.add(headGroup);

  // Head block.
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.3, 0.35),
    bodyMat,
  );
  head.position.set(0, 0.1, 0.1);
  head.name = 'head-block';
  headGroup.add(head);

  // Horns: two small triangles on top of the head.
  const hornGeo = new THREE.BoxGeometry(0.06, 0.22, 0.06);
  const hornMat = new THREE.MeshStandardMaterial({ color: HORN_COLOR, roughness: 0.8 });
  const leftHorn = new THREE.Mesh(hornGeo, hornMat);
  leftHorn.position.set(-0.15, 0.32, 0.05);
  leftHorn.rotation.z = -0.15;
  leftHorn.name = 'left-horn';
  headGroup.add(leftHorn);

  const rightHorn = new THREE.Mesh(hornGeo, hornMat);
  rightHorn.position.set(0.15, 0.32, 0.05);
  rightHorn.rotation.z = 0.15;
  rightHorn.name = 'right-horn';
  headGroup.add(rightHorn);

  // Eye.
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb02e });
  const eyeGeo = new THREE.BoxGeometry(0.05, 0.06, 0.03);
  const eye = new THREE.Mesh(eyeGeo, eyeMat);
  eye.position.set(0, 0.16, 0.28);
  eye.name = 'eye';
  headGroup.add(eye);

  // ---- wings: two flat spread wings on the sides ------------------------------------
  const wingMat = new THREE.MeshStandardMaterial({ color: WING_COLOR, roughness: 0.95, side: THREE.DoubleSide });
  const wingGeo = new THREE.BoxGeometry(1.6, 0.04, 0.7);

  const leftWing = new THREE.Mesh(wingGeo, wingMat);
  leftWing.position.set(-0.5, 0.5, 0.1);
  leftWing.rotation.z = 0.4;
  leftWing.rotation.x = -0.2;
  leftWing.name = 'left-wing';
  group.add(leftWing);

  const rightWing = new THREE.Mesh(wingGeo, wingMat);
  rightWing.position.set(0.5, 0.5, 0.1);
  rightWing.rotation.z = -0.4;
  rightWing.rotation.x = 0.2;
  rightWing.name = 'right-wing';
  group.add(rightWing);

  // ---- tail: a tapering chain trailing behind ----------------------------------------
  const tailGroup = new THREE.Group();
  tailGroup.name = 'tail';
  tailGroup.position.set(-1.4, 0.3, 0);
  group.add(tailGroup);

  for (let i = 0; i < 3; i += 1) {
    const t = i / 2;
    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(0.3 * (1 - t * 0.5), 0.2 * (1 - t * 0.4), 0.5 * (1 - t * 0.3)),
      bodyMat,
    );
    seg.position.set(-i * 0.45, 0, 0);
    seg.rotation.x = -0.15 * (i + 1);
    seg.name = 'tail-' + i;
    tailGroup.add(seg);
  }

  group.userData = { health: 10, height: 1.4 };
  return group;
}

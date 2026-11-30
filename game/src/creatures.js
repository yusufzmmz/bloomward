// VINEWARD — creatures.js, re-authored in this recorded session.
//
// Role in VINEWARD: every animated body except the player. It builds the Blight Husk (the thing that
// eats gardens while the run clock is turning) and the three shot actors that fill the judged
// frames: the wolf that runs at the legionary's shoulder, the bull that shares the gold platform in
// the win still, and the long violet dragon crossing the night sky on the cover and the together
// frame.
//
// House rules kept by every model here: built only from boxes, facing +Z, feet at y = 0, and named
// limb groups so a caller can pose a creature without knowing how it was assembled. Poses are
// cosmetic — they rotate a joint, never the root — so a staged actor stays standing on the block it
// was placed on.

import * as THREE from '../vendor/three.module.min.js';

// ---- shared construction helpers ---------------------------------------------------------------

// Materials are cached by colour + roughness: a wolf has a dozen boxes but only a couple of
// distinct surfaces, and the husk is spawned fresh in play so sharing keeps the draw state stable.
const surfaceCache = new Map();

function surface(color, roughness = 0.95) {
  const key = `${color}:${roughness}`;
  let material = surfaceCache.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness });
    surfaceCache.set(key, material);
  }
  return material;
}

/** Unlit block, for eyes, noses and other small glowing or near-black details. */
function glow(color) {
  return new THREE.MeshBasicMaterial({ color });
}

/**
 * One box hanging off `parent`. Every part in this file goes through here so the pattern stays
 * readable: size, surface, placement, name.
 */
function block(parent, w, h, d, material, x, y, z, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

/** A named empty used as a joint: the head pivots, the body stays put. */
function joint(parent, name, x = 0, y = 0, z = 0) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

/** Four legs at once, mirrored on x and z. Returns nothing; the legs are named in the loop. */
function fourLegs(parent, material, w, h, d, spanX, spanZ, y, labels, hoof) {
  const places = [
    [-spanX, spanZ, labels[0]],
    [spanX, spanZ, labels[1]],
    [-spanX, -spanZ, labels[2]],
    [spanX, -spanZ, labels[3]],
  ];
  for (let i = 0; i < places.length; i += 1) {
    const [x, z, name] = places[i];
    block(parent, w, h, d, material, x, y, z, name);
    if (hoof) block(parent, hoof.w, hoof.h, hoof.d, hoof.material, x, hoof.y, z, `${name.replace('-leg', '')}-hoof`);
  }
}

// ---- Blight Husk -------------------------------------------------------------------------------
// An original shambling vine creature: a hunched torso with too-long arms, a small head pressed
// forward and dry vine strands down its back. Two variants — a dark violet one and the moss-green
// one the judged frames use (green body, amber eyes).

const HUSK_DARK = {
  body: 0x3a2436,
  limb: 0x2a1828,
  eye: 0xc89bff,
  vine: 0x2f2426,
};

const HUSK_MOSS = {
  body: 0x5a8a3a,
  limb: 0x3a5a28,
  eye: 0xffb02e,
  vine: 0x2a4a1a,
};

export function createHusk(variant) {
  const palette = variant === 'moss' ? HUSK_MOSS : HUSK_DARK;
  const husk = new THREE.Group();

  // Torso, slightly taller than it is wide, leaning on forward-cocked shoulders.
  block(husk, 0.55, 1.0, 0.4, surface(palette.body), 0, 1.0, 0, 'body');

  const shoulderMat = surface(palette.limb);
  const leftShoulder = block(husk, 0.3, 0.28, 0.3, shoulderMat, -0.32, 1.5, 0.08, 'left-shoulder');
  const rightShoulder = block(husk, 0.3, 0.28, 0.3, shoulderMat, 0.32, 1.5, 0.08, 'right-shoulder');
  leftShoulder.rotation.z = 0.3;
  rightShoulder.rotation.z = -0.3;

  // Arms that hang well past the hip — the husk silhouette depends on them.
  block(husk, 0.14, 1.05, 0.14, shoulderMat, -0.42, 1.1, 0.02, 'left-arm');
  block(husk, 0.14, 1.05, 0.14, shoulderMat, 0.42, 1.1, 0.02, 'right-arm');

  // Vine strands down the back: five thin sticks fanned out from the spine.
  const vineMat = surface(palette.vine, 1.0);
  for (let i = 0; i < 5; i += 1) {
    const strand = block(husk, 0.05, 0.5, 0.05, vineMat, -0.18 + i * 0.085, 1.6, -0.22, 'vine');
    strand.rotation.z = (i - 2) * 0.12;
  }

  // Head: small, pushed forward off the shoulders, with two lit slits for eyes.
  block(husk, 0.34, 0.32, 0.3, surface(palette.body), 0, 1.72, 0.14, 'head');
  const eyeMat = glow(palette.eye);
  block(husk, 0.05, 0.07, 0.02, eyeMat, -0.09, 1.72, 0.295, 'left-eye');
  block(husk, 0.05, 0.07, 0.02, eyeMat, 0.09, 1.72, 0.295, 'right-eye');

  husk.userData = { health: 3, height: 2.0 };
  return husk;
}

/**
 * Walk the husk toward a point. It closes in until it is 1.2 blocks away and then stops, keeping its
 * feet on the generated surface; yaw is eased toward the direction of travel so it never snaps.
 */
export function updateHusk(husk, world, targetPos, dt) {
  const dx = targetPos.x - husk.position.x;
  const dz = targetPos.z - husk.position.z;
  const distance = Math.hypot(dx, dz);

  if (distance > 1.2) {
    const reach = Math.min(1.2 * dt, distance);
    const nextX = husk.position.x + (dx / distance) * reach;
    const nextZ = husk.position.z + (dz / distance) * reach;
    const ground = world.topAt(Math.round(nextX), Math.round(nextZ));
    if (ground >= 0) husk.position.set(nextX, ground + 1, nextZ);
  } else {
    const ground = world.topAt(Math.round(targetPos.x), Math.round(targetPos.z));
    if (ground >= 0) husk.position.set(targetPos.x, ground + 1, targetPos.z);
  }

  if (distance <= 0.001) return;
  const wanted = Math.atan2(dx, dz);
  let turn = wanted - husk.rotation.y;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  husk.rotation.y += turn * Math.min(1, dt * 8);
}

// ---- Bull --------------------------------------------------------------------------------------
// A deep-barrelled brown ox: wide body with a shoulder hump, a broad muzzle under long pale horns,
// four stocky hoofed legs and a thin tail with a dark tuft.

const BULL = {
  coat: 0x7a4a24,
  shadow: 0x5a3618,
  horn: 0xe0c8a0,
  hoof: 0x2a1c10,
  tuft: 0x3a2410,
};

export function createBull() {
  const bull = new THREE.Group();
  const coat = surface(BULL.coat);
  const shadow = surface(BULL.shadow);

  // Barrel body, plus a shadow stripe where it meets the belly.
  block(bull, 1.2, 0.8, 0.7, coat, 0, 1.1, 0.1, 'body');
  block(bull, 0.7, 0.3, 0.5, shadow, 0, 1.55, 0.15, 'hump');
  block(bull, 1.18, 0.1, 0.68, shadow, 0, 0.75, 0.1, 'belly');

  // Head sits on its own joint at the group origin, so poseRampage can drop the muzzle by rotating
  // the pivot alone.
  const head = joint(bull, 'head');
  block(head, 0.5, 0.4, 0.4, coat, 0, 0.15, 0.1, 'head-block');
  block(head, 0.4, 0.28, 0.3, shadow, 0, 0.06, 0.35, 'muzzle');

  const dark = glow(0x1a0e06);
  block(head, 0.05, 0.05, 0.02, dark, 0, 0.06, 0.5, 'nose');
  block(head, 0.06, 0.08, 0.04, dark, -0.14, 0.22, 0.3, 'left-eye');
  block(head, 0.06, 0.08, 0.04, dark, 0.14, 0.22, 0.3, 'right-eye');

  // Horns: four shrinking segments a side, stepping up and out from the brow.
  const hornMat = surface(BULL.horn, 0.55);
  for (let i = 0; i < 4; i += 1) {
    const side = i < 2 ? -1 : 1;
    const step = i < 2 ? i : i - 2;
    block(
      head,
      0.07 - i * 0.012,
      0.07 - i * 0.01,
      0.2 - i * 0.015,
      hornMat,
      side * (0.18 + step * 0.05),
      0.35 + i * 0.16,
      0.12,
      'horn',
    );
  }

  fourLegs(
    bull,
    coat,
    0.22,
    0.8,
    0.22,
    0.35,
    0.35,
    0.4,
    ['left-front-leg', 'right-front-leg', 'left-hind-leg', 'right-hind-leg'],
    { w: 0.24, h: 0.08, d: 0.24, y: 0.04, material: surface(BULL.hoof, 0.9) },
  );

  // Tail: a thin stem hanging back with a brush of darker hair at the end.
  const tail = joint(bull, 'tail');
  block(tail, 0.05, 0.5, 0.05, shadow, 0, 0.95, -0.45, 'tail-stem');
  block(tail, 0.1, 0.14, 0.1, surface(BULL.tuft), 0, 0.7, -0.5, 'tail-tuft');

  bull.userData = { health: 8, height: 1.8, rampage: false };
  return bull;
}

/** Drop the bull's head toward the ground for a charge and flag the pose. */
export function poseRampage(bull) {
  const head = bull.getObjectByName('head');
  if (head) head.rotation.x = 0.9;
  bull.userData.rampage = true;
}

/** Lift the bull's head back to a standing pose and clear the flag. */
export function poseNeutralBull(bull) {
  const head = bull.getObjectByName('head');
  if (head) head.rotation.x = 0;
  bull.userData.rampage = false;
}

// ---- Wolf --------------------------------------------------------------------------------------
// A lean grey canine: tapering body, thick neck, broad muzzle, upright rounded ears and a bushy
// tail carried high toward the spine line.

const WOLF = {
  coat: 0x6a6a6a,
  shadow: 0x4a4a4a,
  muzzle: 0x9a9a9a,
  eye: 0x2a2a1a,
  tip: 0x2a2a2a,
};

export function createWolf() {
  const wolf = new THREE.Group();
  const coat = surface(WOLF.coat, 0.9);
  const shadow = surface(WOLF.shadow, 0.9);

  block(wolf, 0.9, 0.55, 0.5, coat, 0, 0.7, 0, 'body');
  block(wolf, 0.88, 0.08, 0.48, shadow, 0, 0.46, 0, 'belly');
  block(wolf, 0.4, 0.4, 0.3, coat, 0, 0.95, 0.35, 'neck');

  const head = joint(wolf, 'head');
  block(head, 0.4, 0.34, 0.34, coat, 0, 0.18, 0.1, 'head-block');
  block(head, 0.3, 0.24, 0.28, surface(WOLF.muzzle, 0.9), 0, 0.08, 0.32, 'muzzle');
  block(head, 0.14, 0.06, 0.03, glow(0x1a1a1a), 0, 0.08, 0.47, 'nose');

  const eyeMat = glow(WOLF.eye);
  block(head, 0.05, 0.07, 0.03, eyeMat, -0.12, 0.22, 0.28, 'left-eye');
  block(head, 0.05, 0.07, 0.03, eyeMat, 0.12, 0.22, 0.28, 'right-eye');

  // Ears: a standing box tipped outward, with a darker cap at the tip so they read at a distance.
  const tipMat = glow(WOLF.shadow);
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'left' : 'right';
    const ear = block(head, 0.1, 0.22, 0.06, surface(WOLF.coat, 0.85), side * 0.14, 0.4, 0.06, `${name}-ear`);
    ear.rotation.z = side * 0.12;
    block(head, 0.08, 0.05, 0.05, tipMat, side * 0.14, 0.51, 0.06, `${name}-ear-tip`);
  }

  fourLegs(
    wolf,
    coat,
    0.14,
    0.5,
    0.14,
    0.22,
    0.3,
    0.28,
    ['left-front-leg', 'right-front-leg', 'left-hind-leg', 'right-hind-leg'],
  );

  // Tail carried up and back; tuft and dark tip stay in the same tilted frame as the stem.
  const tail = joint(wolf, 'tail');
  const stem = block(tail, 0.06, 0.45, 0.06, shadow, 0, 0.5, -0.4, 'tail-stem');
  const tuft = block(tail, 0.14, 0.16, 0.12, coat, 0, 0.72, -0.46, 'tail-tuft');
  const tip = block(tail, 0.1, 0.08, 0.08, surface(WOLF.tip, 0.9), 0, 0.82, -0.46, 'tail-tip');
  for (const piece of [stem, tuft, tip]) piece.rotation.x = -0.5;

  wolf.userData = { health: 5, height: 1.1 };
  return wolf;
}

// ---- Dragon ------------------------------------------------------------------------------------
// A long four-box body chain with a pale belly strip, a horned head at the front and two flat swept
// wings. Dark violet against the night sky; it is scenery, never a threat.

const DRAGON = {
  body: 0x3a2050,
  belly: 0x9c8aa8,
  wing: 0x2a1840,
  horn: 0x6a5070,
};

export function createDragon() {
  const dragon = new THREE.Group();
  const bodyMat = surface(DRAGON.body, 0.9);
  const bellyMat = surface(DRAGON.belly, 0.9);

  // Spine: five segments stepping away from the head, each a little shorter than the last.
  const segments = 5;
  for (let i = 0; i < segments; i += 1) {
    const taper = 1 - (i / (segments - 1)) * 0.4;
    const x = -1.2 + i * 0.6;
    const spine = block(dragon, 0.5, 0.35, 0.7, bodyMat, x, 0.4, 0, `body-${i}`);
    spine.scale.z = taper;
    block(dragon, 0.4, 0.08, 0.5 * taper, bellyMat, x, 0.2, 0, `belly-${i}`);
  }

  block(dragon, 0.35, 0.3, 0.4, bodyMat, 0.3, 0.55, 0.35, 'neck');

  const head = joint(dragon, 'head', 0.6, 0.65, 0.5);
  block(head, 0.4, 0.3, 0.35, bodyMat, 0, 0.1, 0.1, 'head-block');

  const hornMat = surface(DRAGON.horn, 0.8);
  const leftHorn = block(head, 0.06, 0.22, 0.06, hornMat, -0.15, 0.32, 0.05, 'left-horn');
  const rightHorn = block(head, 0.06, 0.22, 0.06, hornMat, 0.15, 0.32, 0.05, 'right-horn');
  leftHorn.rotation.z = -0.15;
  rightHorn.rotation.z = 0.15;

  block(head, 0.05, 0.06, 0.03, glow(0xffb02e), 0, 0.16, 0.28, 'eye');

  // Wings: flat, swept back and tilted, mirrored on either side of the shoulders.
  const wingMat = new THREE.MeshStandardMaterial({
    color: DRAGON.wing,
    roughness: 0.95,
    side: THREE.DoubleSide,
  });
  for (const side of [-1, 1]) {
    const wing = block(dragon, 1.6, 0.04, 0.7, wingMat, side * 0.5, 0.5, 0.1, side < 0 ? 'left-wing' : 'right-wing');
    wing.rotation.z = side * -0.4;
    wing.rotation.x = side * 0.2;
  }

  // Tail: three shrinking segments trailing off the back of the spine, each tipped a little further.
  const tail = joint(dragon, 'tail', -1.4, 0.3, 0);
  for (let i = 0; i < 3; i += 1) {
    const shrink = i / 2;
    const piece = block(
      tail,
      0.3 * (1 - shrink * 0.5),
      0.2 * (1 - shrink * 0.4),
      0.5 * (1 - shrink * 0.3),
      bodyMat,
      -i * 0.45,
      0,
      0,
      `tail-${i}`,
    );
    piece.rotation.x = -0.15 * (i + 1);
  }

  dragon.userData = { health: 10, height: 1.4 };
  return dragon;
}

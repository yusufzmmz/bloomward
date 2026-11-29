// VINEWARD — witnessed rewrite.
// character.js — the Sunward Knight, a box-built voxel knight in teal-and-gold armour with
// the Sunblade in his right hand. Exported as a Three.js Group that staging shots can position
// and rotate anywhere on the island.

import * as THREE from '../vendor/three.module.min.js';

const TEAL = new THREE.Color(0x3f8f7a);
const TEAL_DARK = new THREE.Color(0x2f6f5a);
const GOLD = new THREE.Color(0xe8c078);
const GOLD_DARK = new THREE.Color(0xb89040);
const SKIN = new THREE.Color(0xf0cd9a);
const PLUM = new THREE.Color(0x3a1f3a);

/** Reusable material helper so the knight stays flat-coloured and cheap. */
const mat = (color, roughness = 0.85) =>
  new THREE.MeshStandardMaterial({ color, roughness });

/** Build the knight and return a Group. The character faces +Z by default; rotate around Y to
 * aim him elsewhere. */
export function createCharacter() {
  const group = new THREE.Group();

  // ---- legs ------------------------------------------------------------------------------------
  const legGeo = new THREE.BoxGeometry(0.5, 0.9, 0.5);
  const leftLeg = new THREE.Mesh(legGeo, mat(TEAL_DARK));
  leftLeg.position.set(-0.25, 0.45, 0);
  leftLeg.name = 'left-leg';
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, mat(TEAL_DARK));
  rightLeg.position.set(0.25, 0.45, 0);
  rightLeg.name = 'right-leg';
  group.add(rightLeg);

  // ---- torso -----------------------------------------------------------------------------------
  const torsoGeo = new THREE.BoxGeometry(0.9, 0.85, 0.5);
  const torso = new THREE.Mesh(torsoGeo, mat(TEAL));
  torso.position.set(0, 1.2, 0);
  torso.name = 'torso';
  group.add(torso);

  // Gold trim strip down the front of the cuirass.
  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.06), mat(GOLD_DARK));
  trim.position.set(0, 1.2, 0.285);
  trim.name = 'torso-trim';
  group.add(trim);

  // ---- pauldrons ------------------------------------------------------------------------------
  const pauldronGeo = new THREE.BoxGeometry(0.34, 0.18, 0.18);
  const leftPauldron = new THREE.Mesh(pauldronGeo, mat(GOLD));
  leftPauldron.position.set(-0.55, 1.42, 0);
  leftPauldron.name = 'left-pauldron';
  group.add(leftPauldron);

  const rightPauldron = new THREE.Mesh(pauldronGeo, mat(GOLD));
  rightPauldron.position.set(0.55, 1.42, 0);
  rightPauldron.name = 'right-pauldron';
  group.add(rightPauldron);

  // ---- arms ------------------------------------------------------------------------------------
  const armGeo = new THREE.BoxGeometry(0.32, 0.7, 0.32);

  const leftArm = new THREE.Mesh(armGeo, mat(TEAL_DARK));
  leftArm.position.set(-0.55, 1.2, 0);
  leftArm.name = 'left-arm';
  group.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, mat(TEAL_DARK));
  rightArm.position.set(0.55, 1.2, 0);
  rightArm.name = 'right-arm';
  group.add(rightArm);

  // Hands in skin tone, slightly forward.
  const handGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
  const leftHand = new THREE.Mesh(handGeo, mat(SKIN, 0.7));
  leftHand.position.set(-0.55, 0.92, 0.22);
  leftHand.name = 'left-hand';
  group.add(leftHand);

  const rightHand = new THREE.Mesh(handGeo, mat(SKIN, 0.7));
  rightHand.position.set(0.55, 0.92, 0.22);
  rightHand.name = 'right-hand';
  group.add(rightHand);

  // ---- helmet -----------------------------------------------------------------------------------
  const helmetBody = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.45), mat(TEAL_DARK));
  helmetBody.position.set(0, 1.92, 0);
  helmetBody.name = 'helmet';
  group.add(helmetBody);

  // A dark face slit on the front of the helmet.
  const faceSlit = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.04), mat(0x0a0a0a));
  faceSlit.position.set(0, 1.92, 0.235);
  faceSlit.name = 'face-slit';
  group.add(faceSlit);

  // Gold cheek guards flanking the slit.
  const cheekGeo = new THREE.BoxGeometry(0.1, 0.12, 0.05);
  const leftCheek = new THREE.Mesh(cheekGeo, mat(GOLD_DARK));
  leftCheek.position.set(-0.2, 1.92, 0.235);
  leftCheek.name = 'left-cheek';
  group.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, mat(GOLD_DARK));
  rightCheek.position.set(0.2, 1.92, 0.235);
  rightCheek.name = 'right-cheek';
  group.add(rightCheek);

  // A gold band at the base of the helmet.
  const helmBand = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.46), mat(GOLD));
  helmBand.position.set(0, 1.74, 0);
  helmBand.name = 'helm-band';
  group.add(helmBand);

  // A leaf plume rising from the crown.
  const plumeGeo = new THREE.BoxGeometry(0.06, 0.5, 0.06);
  const plume = new THREE.Mesh(plumeGeo, mat(new THREE.Color(0x5f9e4a)));
  plume.position.set(0, 2.18, 0);
  plume.name = 'plume';
  group.add(plume);

  // ---- Sunblade (right hand) -------------------------------------------------------------------
  const bladeGroup = new THREE.Group();
  bladeGroup.name = 'sunblade';

  const bladeBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.85, 0.04),
    mat(GOLD_DARK, 0.6)
  );
  bladeBody.position.set(0, -0.425, 0);
  bladeBody.name = 'blade-body';
  bladeGroup.add(bladeBody);

  // Pale glowing edge along the blade.
  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.85, 0.02),
    new THREE.MeshBasicMaterial({ color: 0xd8f4ff, transparent: true, opacity: 0.85 })
  );
  edge.position.set(0, -0.425, 0);
  edge.name = 'blade-edge';
  bladeGroup.add(edge);

  // A short gold crossguard / grip.
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.06), mat(GOLD));
  grip.position.set(0, 0, 0);
  grip.name = 'blade-grip';
  bladeGroup.add(grip);

  // The blade is held in the right hand, pointing down at rest.
  bladeGroup.position.set(0.55, 0.82, 0.22);
  group.add(bladeGroup);

  // The knight's feet sit at y = 0 and the overall height is about 2.4 units, matching the
  // short first-person gardener scale for staging.
  group.userData = { height: 2.4, eyeHeight: 1.9 };

  return group;
}

/** Raise the character's arms slightly (a mining pose) by rotating the arm pairs. */
export function poseMining(character) {
  const parts = [
    character.getObjectByName('left-arm'),
    character.getObjectByName('right-arm'),
    character.getObjectByName('left-hand'),
    character.getObjectByName('right-hand'),
  ];
  for (const p of parts) {
    if (!p) continue;
    p.rotation.x = -0.35;
  }
  // Keep the Sunblade lowered during mining: it stays in the right hand, pointing down.
  const blade = character.getObjectByName('sunblade');
  if (blade) {
    blade.rotation.x = 0;
    blade.rotation.z = 0;
  }
}

/** Clear any pose rotation so the knight returns to neutral: blade held pointing down in the
 * right hand, arms at rest. */
export function poseNeutral(character) {
  const parts = [
    character.getObjectByName('left-arm'),
    character.getObjectByName('right-arm'),
    character.getObjectByName('left-hand'),
    character.getObjectByName('right-hand'),
  ];
  for (const p of parts) {
    if (!p) continue;
    p.rotation.x = 0;
  }
  const blade = character.getObjectByName('sunblade');
  if (blade) {
    blade.rotation.x = 0;
    blade.rotation.z = 0;
  }
}

/** Raise the right arm and sweep the Sunblade up and back for a swing. */
export function poseSwing(character) {
  const rightArm = character.getObjectByName('right-arm');
  const rightHand = character.getObjectByName('right-hand');
  if (rightArm) rightArm.rotation.x = -1.1;
  if (rightHand) rightHand.rotation.x = -1.1;

  const blade = character.getObjectByName('sunblade');
  if (blade) {
    blade.rotation.x = 1.6;
    blade.rotation.z = 0.15;
  }
}

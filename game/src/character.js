// VINEWARD — witnessed rewrite.
// character.js — an original voxel gardener built from boxes: head, torso, arms, legs and a
// wide-brim hat in a teal-and-gold palette. Exported as a Three.js Group that can be positioned and
// rotated, so staging shots can drop the gardener anywhere on the island.

import * as THREE from '../vendor/three.module.min.js';

const TEAL = new THREE.Color(0x3f8f7a);
const TEAL_DARK = new THREE.Color(0x2f6f5a);
const GOLD = new THREE.Color(0xe8c078);
const GOLD_DARK = new THREE.Color(0xb89040);
const SKIN = new THREE.Color(0xf0cd9a);

/**
 * Build the gardener and return a Group. The character faces +Z by default; rotate the group
 * around Y to make it face elsewhere.
 */
export function createCharacter() {
  const group = new THREE.Group();

  const mat = (color, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness });

  // ---- legs ---------------------------------------------------------------------------------
  const legMat = mat(TEAL_DARK);
  const legGeo = new THREE.BoxGeometry(0.5, 0.9, 0.5);
  const leftLeg = new THREE.Mesh(legGeo, legMat);
  leftLeg.position.set(-0.25, 0.45, 0);
  leftLeg.name = 'left-leg';
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, legMat);
  rightLeg.position.set(0.25, 0.45, 0);
  rightLeg.name = 'right-leg';
  group.add(rightLeg);

  // ---- torso ---------------------------------------------------------------------------------
  const torsoMat = mat(TEAL);
  const torsoGeo = new THREE.BoxGeometry(0.9, 0.85, 0.5);
  const torso = new THREE.Mesh(torsoGeo, torsoMat);
  torso.position.set(0, 1.2, 0);
  torso.name = 'torso';
  group.add(torso);

  // A teal/gold waist sash to read the gardener as one person.
  const sash = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.52), mat(GOLD_DARK));
  sash.position.set(0, 1.02, 0.255);
  sash.name = 'sash';
  group.add(sash);

  // ---- arms ----------------------------------------------------------------------------------
  const armMat = mat(TEAL_DARK);
  const armGeo = new THREE.BoxGeometry(0.32, 0.7, 0.32);

  const leftArm = new THREE.Mesh(armGeo, armMat);
  leftArm.position.set(-0.55, 1.2, 0);
  leftArm.name = 'left-arm';
  group.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, armMat);
  rightArm.position.set(0.55, 1.2, 0);
  rightArm.name = 'right-arm';
  group.add(rightArm);

  // Hands in skin tone, slightly forward.
  const handMat = mat(SKIN, 0.7);
  const handGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
  const leftHand = new THREE.Mesh(handGeo, handMat);
  leftHand.position.set(-0.55, 0.92, 0.22);
  leftHand.name = 'left-hand';
  group.add(leftHand);

  const rightHand = new THREE.Mesh(handGeo, handMat);
  rightHand.position.set(0.55, 0.92, 0.22);
  rightHand.name = 'right-hand';
  group.add(rightHand);

  // ---- head ----------------------------------------------------------------------------------
  const headMat = mat(SKIN, 0.65);
  const headGeo = new THREE.BoxGeometry(0.5, 0.5, 0.45);
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.set(0, 1.85, 0);
  head.name = 'head';
  group.add(head);

  // Eyes: two small dark squares on the front.
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  const eyeGeo = new THREE.BoxGeometry(0.06, 0.08, 0.02);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.12, 1.88, 0.235);
  group.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.12, 1.88, 0.235);
  group.add(rightEye);

  // ---- wide-brim hat -------------------------------------------------------------------------
  const hatMat = mat(GOLD);
  const brimGeo = new THREE.BoxGeometry(1.0, 0.08, 0.55);
  const brim = new THREE.Mesh(brimGeo, hatMat);
  brim.position.set(0, 2.12, 0);
  brim.name = 'hat-brim';
  group.add(brim);

  const crownMat = mat(GOLD_DARK);
  const crownGeo = new THREE.BoxGeometry(0.55, 0.35, 0.45);
  const crown = new THREE.Mesh(crownGeo, crownMat);
  crown.position.set(0, 2.3, 0);
  crown.name = 'hat-crown';
  group.add(crown);

  // A thin gold band around the crown base.
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.46), mat(GOLD));
  band.position.set(0, 2.17, 0);
  band.name = 'hat-band';
  group.add(band);

  // The character's feet sit at y = 0 and the overall height is about 2.4 units, matching a
  // short first-person gardener for staging.
  group.userData = { height: 2.4, eyeHeight: 1.9 };

  return group;
}

/**
 * Raise the character's arms slightly (a mining pose) by rotating the arm pairs. Useful for the
 * build shot where the gardener is mid-mining.
 */
export function poseMining(character) {
  const arms = [
    character.getObjectByName('left-arm'),
    character.getObjectByName('right-arm'),
    character.getObjectByName('left-hand'),
    character.getObjectByName('right-hand'),
  ];
  for (const a of arms) {
    if (!a) continue;
    a.rotation.x = -0.35;
  }
}

/**
 * Clear any pose rotation so the gardener returns to neutral.
 */
export function poseNeutral(character) {
  const arms = [
    character.getObjectByName('left-arm'),
    character.getObjectByName('right-arm'),
    character.getObjectByName('left-hand'),
    character.getObjectByName('right-hand'),
  ];
  for (const a of arms) {
    if (!a) continue;
    a.rotation.x = 0;
  }
}
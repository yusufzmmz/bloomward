// COVERAGE PASS — my take: character.js is the gardener himself, a box-built legionary whose kit is what keeps VINEWARD's hero original.
// VINEWARD — witnessed rewrite.
// character.js — the Sunward Legionary, a box-built voxel Roman gardener in an original
// legionary outfit: bronze galea helmet with a red transverse crest, red tunic, banded lorica
// armour across the chest, bare arms with red sleeve tops, a red paludamentum cloak over one
// shoulder, a gladius (short wide blade with a small gold guard) in the right hand, a tall
// rectangular scutum shield on the left arm, and strapped caligae sandals on the feet.
// Exported as a Three.js Group that staging shots can position and rotate anywhere on the island.
// The model faces +Z, so staging points it at a camera with rotation.y = atan2(camX - x, camZ - z),
// which keeps the battle and win legionary front-on without any per-shot eyeballing.
// The body keeps the genre's standard blocky humanoid shape (boxy head, straight rectangular
// torso, arms and legs); the Roman identity is in the clothing and accessories, not in copying
// any existing character's face or outfit.

import * as THREE from '../vendor/three.module.min.js';

const BRONZE = new THREE.Color(0x9c6b3c);
const BRONZE_DARK = new THREE.Color(0x6e4a24);
const CREST_RED = new THREE.Color(0xb33a2a);
const TUNIC_RED = new THREE.Color(0xa83c2c);
const TUNIC_RED_DARK = new THREE.Color(0x7c2a1c);
const LORICA_A = new THREE.Color(0x6b5d4a);
const LORICA_B = new THREE.Color(0x4a4032);
const ARM_SKIN = new THREE.Color(0xe8c09a);
const SLEEVE_RED = new THREE.Color(0xa83c2c);
const CLOAK_RED = new THREE.Color(0x9c2f22);
const CLOAK_DARK = new THREE.Color(0x6e2018);
const SKIN = new THREE.Color(0xf0cd9a);
const GOLD = new THREE.Color(0xe8c078);
const GOLD_DARK = new THREE.Color(0xb89040);
const SCUTUM_WOOD = new THREE.Color(0x6a3f1f);
const SCUTUM_LEATHER = new THREE.Color(0x8a5a2e);
const CALIGAE_LEATHER = new THREE.Color(0x7a4a24);
const CALIGAE_STRAP = new THREE.Color(0x3a2a1c);

/** Reusable material helper so the legionary stays flat-coloured and cheap. */
const mat = (color, roughness = 0.85) =>
  new THREE.MeshStandardMaterial({ color, roughness });

/** Build the legionary and return a Group. The character faces +Z by default; rotate around Y to
 * aim him elsewhere. */
export function createCharacter() {
  const group = new THREE.Group();

  // ---- legs ------------------------------------------------------------------------------------
  // Blocky legs keep the humanoid base shape unchanged.
  const legGeo = new THREE.BoxGeometry(0.5, 0.9, 0.5);
  const leftLeg = new THREE.Mesh(legGeo, mat(TUNIC_RED_DARK));
  leftLeg.position.set(-0.25, 0.45, 0);
  leftLeg.name = 'left-leg';
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, mat(TUNIC_RED_DARK));
  rightLeg.position.set(0.25, 0.45, 0);
  rightLeg.name = 'right-leg';
  group.add(rightLeg);

  // ---- caligae sandals on the feet ------------------------------------------------------------
  // Strapped leather sandals: a sole slab plus a wrapped upper on each foot. Keeps feet blocky.
  const soleGeo = new THREE.BoxGeometry(0.52, 0.12, 0.6);
  const leftSole = new THREE.Mesh(soleGeo, mat(CALIGAE_LEATHER));
  leftSole.position.set(-0.25, 0.06, 0.04);
  leftSole.name = 'left-sole';
  group.add(leftSole);

  const rightSole = new THREE.Mesh(soleGeo, mat(CALIGAE_LEATHER));
  rightSole.position.set(0.25, 0.06, 0.04);
  rightSole.name = 'right-sole';
  group.add(rightSole);

  // Strapped upper: two small blocks hugging the ankle, plus a sole strap bar.
  const strapGeo = new THREE.BoxGeometry(0.2, 0.18, 0.12);
  const leftStrap = new THREE.Mesh(strapGeo, mat(CALIGAE_STRAP));
  leftStrap.position.set(-0.25, 0.22, 0.04);
  leftStrap.name = 'left-strap';
  group.add(leftStrap);

  const rightStrap = new THREE.Mesh(strapGeo, mat(CALIGAE_STRAP));
  rightStrap.position.set(0.25, 0.22, 0.04);
  rightStrap.name = 'right-strap';
  group.add(rightStrap);

  // ---- torso (red tunic) -----------------------------------------------------------------------
  const torsoGeo = new THREE.BoxGeometry(0.9, 0.85, 0.5);
  const torso = new THREE.Mesh(torsoGeo, mat(TUNIC_RED));
  torso.position.set(0, 1.2, 0);
  torso.name = 'torso';
  group.add(torso);

  // ---- banded lorica armour across the chest (alternating grey-brown horizontal bands) ------
  // We keep the torso block as the tunic base and layer horizontal bands over it. Each band is
  // a thin horizontal slab; alternating two grey-brown tones gives the segmented-armour reading.
  const bandH = 0.1;
  const bandGeo = new THREE.BoxGeometry(0.92, bandH, 0.18);
  for (let i = 0; i < 6; i += 1) {
    const y = 0.82 + i * bandH;
    const band = new THREE.Mesh(
      bandGeo,
      mat(i % 2 === 0 ? LORICA_A : LORICA_B, 0.7)
    );
    band.position.set(0, y, 0.285);
    band.name = 'lorica-band';
    group.add(band);
  }

  // ---- bare arms with red sleeve tops ---------------------------------------------------------
  // Arms are bare skin for most of their length; only the shoulder-end sleeve top is red.
  const armGeo = new THREE.BoxGeometry(0.32, 0.7, 0.32);

  const leftArm = new THREE.Mesh(armGeo, mat(ARM_SKIN, 0.7));
  leftArm.position.set(-0.55, 1.2, 0);
  leftArm.name = 'left-arm';
  group.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, mat(ARM_SKIN, 0.7));
  rightArm.position.set(0.55, 1.2, 0);
  rightArm.name = 'right-arm';
  group.add(rightArm);

  // Red sleeve tops (short cuffs) at the shoulder end of each arm.
  const sleeveGeo = new THREE.BoxGeometry(0.32, 0.12, 0.32);
  const leftSleeve = new THREE.Mesh(sleeveGeo, mat(SLEEVE_RED));
  leftSleeve.position.set(-0.55, 1.5, 0);
  leftSleeve.name = 'left-sleeve';
  group.add(leftSleeve);

  const rightSleeve = new THREE.Mesh(sleeveGeo, mat(SLEEVE_RED));
  rightSleeve.position.set(0.55, 1.5, 0);
  rightSleeve.name = 'right-sleeve';
  group.add(rightSleeve);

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

  // ---- paludamentum cloak over one shoulder (left shoulder, hanging forward-down) -------------
  // A single red cloak slab pinned over the left shoulder; kept blocky and simple.
  const cloakGeo = new THREE.BoxGeometry(0.28, 0.9, 0.12);
  const cloak = new THREE.Mesh(cloakGeo, mat(CLOAK_RED, 0.9));
  cloak.position.set(-0.34, 1.35, 0.06);
  cloak.name = 'cloak';
  group.add(cloak);

  // Darker cloak edge at the bottom hem.
  const hemGeo = new THREE.BoxGeometry(0.28, 0.1, 0.12);
  const hem = new THREE.Mesh(hemGeo, mat(CLOAK_DARK));
  hem.position.set(-0.34, 0.92, 0.06);
  hem.name = 'cloak-hem';
  group.add(hem);

  // ---- bronze galea helmet with a red transverse crest on top -------------------------------
  // Helmet cap: a rounded-ish bronze box (kept blocky). Transverse crest: a red strip laid
  // across the top of the helmet from left to right (transverse, not front-to-back).
  const helmetBody = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.45), mat(BRONZE));
  helmetBody.position.set(0, 1.92, 0);
  helmetBody.name = 'helmet';
  group.add(helmetBody);

  // Bronze cheek guards flanking the face.
  const cheekGeo = new THREE.BoxGeometry(0.1, 0.14, 0.05);
  const leftCheek = new THREE.Mesh(cheekGeo, mat(BRONZE_DARK));
  leftCheek.position.set(-0.2, 1.92, 0.235);
  leftCheek.name = 'left-cheek';
  group.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, mat(BRONZE_DARK));
  rightCheek.position.set(0.2, 1.92, 0.235);
  rightCheek.name = 'right-cheek';
  group.add(rightCheek);

  // A bronze band at the base of the helmet.
  const helmBand = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.46), mat(BRONZE_DARK));
  helmBand.position.set(0, 1.74, 0);
  helmBand.name = 'helm-band';
  group.add(helmBand);

  // Transverse red crest across the TOP of the helmet (left-to-right), a flat red slab.
  const crestGeo = new THREE.BoxGeometry(0.62, 0.06, 0.1);
  const crest = new THREE.Mesh(crestGeo, mat(CREST_RED));
  crest.position.set(0, 2.12, 0);
  crest.name = 'crest';
  group.add(crest);

  // ---- OUR OWN face: a simple flat voxel face, nothing copied from any existing character -----
  // A light skin face panel on the front of the helmet, with a small nose bump and a beard
  // trim block in a dark tunic-red tone. Original face, original design.
  const faceGeo = new THREE.BoxGeometry(0.3, 0.3, 0.04);
  const face = new THREE.Mesh(faceGeo, mat(SKIN, 0.6));
  face.position.set(0, 1.92, 0.235);
  face.name = 'face';
  group.add(face);

  // Nose: a small forward bump on the face.
  const noseGeo = new THREE.BoxGeometry(0.04, 0.08, 0.06);
  const nose = new THREE.Mesh(noseGeo, mat(SKIN, 0.6));
  nose.position.set(0, 1.88, 0.265);
  nose.name = 'nose';
  group.add(nose);

  // Beard trim: a thin dark block along the lower face.
  const beardGeo = new THREE.BoxGeometry(0.3, 0.08, 0.04);
  const beard = new THREE.Mesh(beardGeo, mat(TUNIC_RED_DARK));
  beard.position.set(0, 1.78, 0.235);
  beard.name = 'beard';
  group.add(beard);

  // ---- gladius in the right hand (short, wide blade with a small gold guard) ------------------
  // The gladius is short and wide compared with the old long thin Sunblade: a broader blade
  // with a short gold crossguard. The group keeps the name 'sunblade' so poseSwing still finds
  // it; only the blade geometry changes.
  const bladeGroup = new THREE.Group();
  bladeGroup.name = 'sunblade';

  // Gladius blade: short, wide, blocky.
  const gladiusBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.45, 0.04),
    mat(GOLD_DARK, 0.6)
  );
  gladiusBody.position.set(0, -0.225, 0);
  gladiusBody.name = 'blade-body';
  bladeGroup.add(gladiusBody);

  // A small gold guard / grip in front of the blade.
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.06), mat(GOLD));
  guard.position.set(0, 0, 0);
  guard.name = 'blade-grip';
  bladeGroup.add(guard);

  // The gladius is held in the right hand, pointing down at rest.
  bladeGroup.position.set(0.55, 0.82, 0.22);
  group.add(bladeGroup);

  // ---- tall rectangular scutum shield on the left arm ------------------------------------------
  // A tall, slim, rectangular shield carried on the left arm: a wooden slab with a leather
  // facing and a small central boss. Kept blocky and original.
  const scutumGroup = new THREE.Group();
  scutumGroup.name = 'scutum';

  const scutumBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.7, 0.4),
    mat(SCUTUM_WOOD, 0.85)
  );
  scutumBody.position.set(0, -0.05, 0);
  scutumBody.name = 'scutum-body';
  scutumGroup.add(scutumBody);

  // Leather facing on the front of the shield.
  const scutumFace = new THREE.Mesh(
    new THREE.BoxGeometry(0.13, 0.68, 0.02),
    mat(SCUTUM_LEATHER, 0.9)
  );
  scutumFace.position.set(0, -0.05, 0.21);
  scutumFace.name = 'scutum-face';
  scutumGroup.add(scutumFace);

  // Central boss (small round-ish block).
  const bossGeo = new THREE.BoxGeometry(0.1, 0.1, 0.08);
  const boss = new THREE.Mesh(bossGeo, mat(GOLD_DARK));
  boss.position.set(0, -0.05, 0.23);
  boss.name = 'scutum-boss';
  scutumGroup.add(boss);

  // The shield hangs from the left arm, offset forward and to the left.
  scutumGroup.position.set(-0.55, 1.0, 0.22);
  group.add(scutumGroup);

  // The legionary's feet sit at y = 0 and the overall height is about 2.4 units, matching the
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
  // Keep the gladius lowered during mining: it stays in the right hand, pointing down.
  const blade = character.getObjectByName('sunblade');
  if (blade) {
    blade.rotation.x = 0;
    blade.rotation.z = 0;
  }
}

/** Clear any pose rotation so the legionary returns to neutral: gladius held pointing down in
 * the right hand, arms at rest. */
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

/** Raise the right arm and sweep the gladius up and back for a swing. */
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

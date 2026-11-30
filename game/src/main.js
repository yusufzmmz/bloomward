// COVERAGE PASS — my take: main.js is VINEWARD's stage manager, booting the renderer, running the play loop and hand-placing every screenshot frame from world data.
// VINEWARD's boot and one loop: title orbit, first-person play, pause, and the mining/building
// layer on top. The world is a voxel grid; a ray from the camera finds the targeted block, a thin
// wireframe shows it, and clicks break or place against the face that was hit.
//
// ?seed=N fixes the world. ?shot=cover|grow|build|shrine|together|battle|win|title (with &seed=7)
// stages a scene and paints it twice for a screenshot, setting window.__shotReady when the frame is
// ready. Each shot branch rebuilds the island mesh after its own world edits, so staged blocks show.

// VINEWARD — witnessed rewrite.
import * as THREE from '../vendor/three.module.min.js';
import {
  AIR,
  BARK,
  BLAIRD,
  DIRT,
  GRASS,
  LEAVES,
  PLANT_1,
  PLANT_2,
  PLANT_3,
  PLANT_4,
  SEED,
  STONE,
  SUNFRUIT,
  WORLD,
  createWorld,
  raycastVoxel,
} from './world.js';
import {
  buildIslandMesh,
  createBlockHighlight,
  createClouds,
  createSea,
  createSkyDome,
  setSky,
  setSkyBand,
} from './render.js';
import { createCharacter, poseMining, poseNeutral, poseSwing } from './character.js';
import { createBull, createHusk, createWolf, poseRampage, updateHusk, createDragon } from './creatures.js';
import { createPlayer } from './player.js';
import { createHud } from './hud.js';
import { createSound } from './sound.js';
import {
  advanceAllPlants,
  plantSeed,
  harvestSunfruit,
  PLANT_STAGES,
  SUNFRUIT_ID,
  SEED_ID,
} from './growth.js';

const STEP = 1 / 60;
const TITLE_FOV = 55;
const PLAY_FOV = 70;

// Ground-hugging ambient light in the mint-teal dawn.
const AMBIENT = new THREE.AmbientLight(0x9fe0d0, 0.55);

// Constants used throughout the loop.
const BLAIRD_RADIUS = WORLD ? WORLD.radius : 21.5;
const SUNFRUIT_TARGET = 5;
const BLIGHT_INTERVAL = 30;
const GROWTH_INTERVAL = 20;

// ---- boot ----------------------------------------------------------------------------------------

const canvas = document.getElementById('game');
const hud = createHud();
const sound = createSound();

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const parsedSeed = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(parsedSeed) ? parsedSeed : Math.floor(Math.random() * 4294967296);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfeaf5, 55, 190);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 500);
camera.rotation.order = 'YXZ';

const sea = createSea();
scene.add(sea);
const sky = createSkyDome();
scene.add(sky);

const clouds = createClouds();
scene.add(clouds);

const highlight = createBlockHighlight();
scene.add(highlight);

const sun = new THREE.DirectionalLight(0xffffff, 1.35);
sun.position.set(-38, 56, -72);
scene.add(sun);
scene.add(AMBIENT);

// ---- mutable state: these must be `let` because restart reassigns them ----------------------

let world = createWorld(seed);
const island = buildIslandMesh(world);
scene.add(island);

const player = createPlayer(world, canvas);

const SUNBLADE_BLOCK = 13;

const HOTBAR = [
  { name: 'Grass', block: GRASS, color: '#5f9e4a', count: 24 },
  { name: 'Dirt', block: DIRT, color: '#8a5b34', count: 24 },
  { name: 'Stone', block: STONE, color: '#6d7b7f', count: 24 },
  { name: 'Wood', block: BARK, color: '#6a4528', count: 16 },
  { name: 'Leaf', block: LEAVES, color: '#3f7f3a', count: 16 },
  { name: 'Seed', block: SEED, color: '#b08a3a', count: 12 },
  { name: 'Sunblade', block: SUNBLADE_BLOCK, color: '#e8c078', count: 1 },
];

let selected = 0;
let sunfruitScore = 0;
let blightProgress = 0;
let blightAccumulator = 0;
let growthAccumulator = 0;
let blightWarned50 = false;
let blightWarned80 = false;

let husks = [];
let huskSpawnAccumulator = 0;

let shrineActive = false;
let shrineX = 0;
let shrineY = 0;
let shrineZ = 0;

let mode = 'title';
let orbit = 0.65;
let accumulator = 0;
let last = performance.now();
let currentFov = TITLE_FOV;

hud.setHotbar(HOTBAR, selected);
hud.updateBlightProgress(0);

// ---- shot staging --------------------------------------------------------------------------------

function applyWeather(name) {
  if (name === 'cerah') {
    setSky(0x2f7fe0, 0xcfeaf5);
    scene.fog = new THREE.Fog(0xcfeaf5, 120, 400);
    sun.color.set(0xffffff);
    sun.intensity = 1.35;
  } else if (name === 'hujan') {
    setSky(0x3a4a5c, 0x8fa5b5);
    scene.fog = new THREE.Fog(0x8fa5b5, 60, 220);
    sun.color.set(0x6a7a8a);
    sun.intensity = 0.45;
    createRainField();
  } else if (name === 'salju') {
    setSky(0x7fa8c8, 0xeef4f8);
    scene.fog = new THREE.Fog(0xeef4f8, 50, 200);
    sun.color.set(0xf0f4f8);
    sun.intensity = 0.9;
    createSnowField();
  } else if (name === 'senja') {
    setSky(0x3b2a6b, 0xd98a68);
    scene.fog = new THREE.Fog(0xb58a9c, 100, 380);
    sun.color.set(0xff7a2a);
    sun.intensity = 1.1;
  }
}

let rainField = null;
let snowField = null;

function createRainField() {
  if (rainField) {
    scene.remove(rainField);
    rainField.geometry.dispose();
    rainField.material.dispose();
  }
  if (snowField) {
    scene.remove(snowField);
    snowField.geometry.dispose();
    snowField.material.dispose();
  }
  snowField = null;

  const count = 700;
  const positions = new Float32Array(count * 6);
  const boxW = 44, boxH = 26, boxD = 44;
  const cx = 24, cy = world.topAt(24, 24), cz = 24;

  let idx = 0;
  for (let i = 0; i < count; i += 1) {
    const x = cx + (Math.random() - 0.5) * boxW;
    const z = cz + (Math.random() - 0.5) * boxD;
    const yBase = cy - boxH / 2 + Math.random() * boxH;
    const len = 0.4 + Math.random() * 0.3;
    positions[idx++] = x;
    positions[idx++] = yBase;
    positions[idx++] = z;
    positions[idx++] = x;
    positions[idx++] = yBase + len;
    positions[idx++] = z;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({
    color: 0xd8eaff,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  rainField = new THREE.LineSegments(geometry, material);
  rainField.name = 'rain';
  rainField.renderOrder = -1;
  scene.add(rainField);
}

function createSnowField() {
  if (snowField) {
    scene.remove(snowField);
    snowField.geometry.dispose();
    snowField.material.dispose();
  }
  if (rainField) {
    scene.remove(rainField);
    rainField.geometry.dispose();
    rainField.material.dispose();
  }
  rainField = null;

  const count = 600;
  const positions = new Float32Array(count * 3);
  const boxW = 44, boxH = 26, boxD = 44;
  const cx = 24, cy = world.topAt(24, 24), cz = 24;

  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = cx + (Math.random() - 0.5) * boxW;
    positions[i * 3 + 1] = cy - boxH / 2 + Math.random() * boxH;
    positions[i * 3 + 2] = cz + (Math.random() - 0.5) * boxD;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.35,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  snowField = new THREE.Points(geometry, material);
  snowField.name = 'snow';
  snowField.renderOrder = -1;
  scene.add(snowField);
}

function setupShots() {
  // Shot mode: hide the title, show the game HUD, and rebuild the world from the fixed seed.
  hud.hideTitle();
  hud.showGame();
  hud.hidePause();

  world = createWorld(seed);

  // ---- stage the world with the requested shot's mutations ---------------------------------

  // ---- build the island mesh AFTER all staging mutations ----------------------------------

  scene.remove(island);
  island.geometry.dispose();
  island.material.dispose();
  const newIsland = buildIslandMesh(world);
  scene.add(newIsland);

  // ---- place the character for the shot -------------------------------------------------

  const gardener = createCharacter();
  gardener.name = 'gardener';
  scene.add(gardener);
  player.model = gardener;

  // In shot mode, set pixel ratio to 2 and enable antialiasing if available.
  if (shot) {
    renderer.setPixelRatio(2);
    if (renderer.setPixelRatio) renderer.setPixelRatio(2);
  }

  // SHOT-MODE VIEWPORT FIX (root cause of offset sub-rectangle / black bars in together
  // and battle): in shot mode, force the renderer, canvas CSS and camera aspect to full-frame
  // immediately before EVERY shot branch renders. Without this, the together and battle branches
  // render into an offset sub-rectangle (scene upper-right, large black bars left and bottom),
  // while cover, grow, build, shrine and win fill the 1920x1080 frame.
  //
  // Root cause: the together and battle branches (stageTogether / stageBattle) never call
  // renderer.setSize / camera.aspect / updateProjectionMatrix, so the renderer kept whatever
  // size/offset/aspect had been left by a prior call (title path sets pixelRatio to 2 only).
  // The cover/grow/build/shrine/win branches each redundantly re-set full-frame, which is why
  // only those filled the frame. The fix is shared: enforce full-frame once here, before every
  // shot branch, so no shot can render black bars.
  if (shot) {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }

  if (shot === 'cover') {
    const C = { x: 24, z: 24 };
    const surfY = world.topAt(C.x, C.z);

    // Flatten a foreground platform while keeping the world's edge and sky intact.
    for (let x = 12; x <= 36; x += 1) {
      for (let z = 14; z <= 34; z += 1) {
        const top = world.topAt(x, z);
        if (top < 0) continue;
        for (let y = top; y > surfY; y -= 1) {
          world.set(x, y, z, AIR);
        }
        world.set(x, surfY, z, GRASS);
      }
    }

    // stageCover() mutations: mature canopy, sunfruit dots, purple blight edge.
    stageCover();

    // Small Roman temple at (26, 24) visible in the distance.
    buildTemple(world, surfY, 26, 24);

    // Glowing guide row along the platform's south edge toward the temple.
    for (let x = 18; x <= 30; x += 2) {
      world.set(x, surfY + 1, 33, SUNFRUIT_ID);
    }

    // Clear the sky above the platform so the frame reads clean, except inside the temple box.
    for (let x = 17; x <= 35; x += 1) {
      for (let z = 15; z <= 33; z += 1) {
        if (x >= 22 && x <= 30 && z >= 20 && z <= 28) continue;
        for (let y = surfY + 2; y < world.sy; y += 1) {
          if (world.get(x, y, z) !== AIR) {
            world.set(x, y, z, AIR);
          }
        }
      }
    }

    // ---- COVER ACTORS: legionary large front-centre, bull beside/behind ----
    const coverLegionary = createCharacter();
    coverLegionary.name = 'gardener';
    coverLegionary.position.set(23, world.topAt(23, 27) + 1, 27);
    coverLegionary.rotation.y = Math.PI * 0.8;
    poseNeutral(coverLegionary);
    coverLegionary.scale.setScalar(1.6);
    scene.add(coverLegionary);

    const coverBull = createBull();
    coverBull.name = 'bull';
    coverBull.position.set(26.5, world.topAt(27, 29) + 1, 29);
    coverBull.rotation.y = 0;
    coverBull.scale.setScalar(1.5);
    scene.add(coverBull);

    // ---- COVER CAMERA ----
    camera.position.set(37, surfY + 10, 41);
    camera.lookAt(25, surfY + 2, 24);
    camera.fov = 55;
    camera.updateProjectionMatrix();
    currentFov = 55;

    applyWeather('senja');
    setSky(0x1a1a3e, 0x241F4E);
    setSkyBand(0x241F4E);
    scene.fog = new THREE.Fog(0x2A2356, 45, 170);
    rebuildIsland();

    // Raise night ambient so the temple silhouette and dragon read against the indigo sky.
    AMBIENT.intensity = 0.7;

    // Meteor shower: 6 glowing streaks high behind the island.
    const coverMeteors = [
      [8, 24, 8],
      [14, 27, 6],
      [20, 23, 10],
      [26, 28, 5],
      [30, 25, 9],
      [11, 29, 12],
    ];
    for (let i = 0; i < coverMeteors.length; i += 1) {
      const [mx, myOff, mz] = coverMeteors[i];
      const my = surfY + myOff;
      const len = 10 + (i % 3) * 3;
      const geo = new THREE.BoxGeometry(0.35, 0.35, len);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe8c8 });
      const meteor = new THREE.Mesh(geo, mat);
      meteor.position.set(mx, my, mz);
      meteor.rotation.x = Math.PI / 2 + 0.3;
      meteor.rotation.y = -Math.PI / 2;
      meteor.rotation.z = 0.3;
      scene.add(meteor);
    }

    // Dragon flying above the island as a silhouette against the meteor sky.
    const coverDragon = createDragon();
    coverDragon.name = 'dragon';
    coverDragon.position.set(18, surfY + 13, 18);
    coverDragon.rotation.y = Math.PI * 0.25;
    coverDragon.rotation.z = 0.35;
    coverDragon.scale.setScalar(1.8);
    scene.add(coverDragon);

    hud.showTitle();
    hud.showShotObjective('OBJECTIVE — Sunfruit 0/5 · Reach the Shrine\nThe Blight is coming');
  } else if (shot === 'grow') {
    // ---- ROBUST GROW STAGING ----
    // Staging platform on centre (24, 24): flatten x in 12..36, z in 16..32.
    const C = { x: 24, z: 24 };
    const surfY = world.topAt(C.x, C.z);

    // Flatten the platform: x in 12..36, z in 16..32.
    for (let x = 12; x <= 36; x += 1) {
      for (let z = 16; z <= 32; z += 1) {
        const top = world.topAt(x, z);
        if (top < 0) continue;
        // Clear everything above surfY.
        for (let y = top; y > surfY; y -= 1) {
          world.set(x, y, z, AIR);
        }
        // Set the block at surfY to GRASS.
        world.set(x, surfY, z, GRASS);
      }
    }

    // Row along x = 18, 21, 24, 27 at z = 24: PLANT_STAGES[i] on surfY + 1, SUNFRUIT_ID on top of last.
    for (let i = 0; i < 4; i += 1) {
      const x = 18 + i * 3; // 18, 21, 24, 27
      const z = 24;
      world.set(x, surfY + 1, z, PLANT_STAGES[i]);
      if (i === 3) {
        world.set(x, surfY + 2, z, SUNFRUIT_ID);
      }
    }

    // Gardener at (16, surfY + 1, 27) facing the row (rotation.y = Math.PI).
    gardener.position.set(16, surfY + 1, 27);
    gardener.rotation.y = Math.PI;

    // Camera at (22, surfY + 3.5, 35), lookAt (22, surfY + 1.3, 24), fov 50.
    camera.position.set(22, surfY + 3.5, 35);
    camera.lookAt(22, surfY + 1.3, 24);
    camera.fov = 50;
    camera.updateProjectionMatrix();
    currentFov = 50;

    // Replace scene fog for shot mode.
    scene.fog = new THREE.Fog(0x9fd9c9, 120, 400);

    hud.updateSunfruitScore(0);
    hud.updateBlightProgress(0);

    // No husks spawn in shot mode except the one staged in battle.
  } else if (shot === 'build') {
    // ---- ROBUST BUILD STAGING ----
    // Builder platform on centre (24, 24).
    const C = { x: 24, z: 24 };
    const surfY = world.topAt(C.x, C.z);

    // Flatten the platform: x in 16..32, z in 20..28.
    for (let x = 16; x <= 32; x += 1) {
      for (let z = 20; z <= 28; z += 1) {
        const top = world.topAt(x, z);
        if (top < 0) continue;
        for (let y = top; y > surfY; y -= 1) {
          world.set(x, y, z, AIR);
        }
        world.set(x, surfY, z, GRASS);
      }
    }

    // Gardener at (22, surfY + 1, 24) with poseMining, facing +x (rotation.y = Math.PI / 2).
    gardener.position.set(22, surfY + 1, 24);
    gardener.rotation.y = Math.PI / 2;
    poseMining(gardener);

    // A DIRT block at (24, surfY + 1, 24) as the block being mined.
    world.set(24, surfY + 1, 24, DIRT);

    // Camera at (22, surfY + 3, 31), lookAt (23.5, surfY + 1.2, 24), fov 52.
    camera.position.set(22, surfY + 3, 31);
    camera.lookAt(23.5, surfY + 1.2, 24);
    camera.fov = 52;
    camera.updateProjectionMatrix();
    currentFov = 52;

    // Replace scene fog for shot mode.
    scene.fog = new THREE.Fog(0x9fd9c9, 120, 400);

    selected = 1;
    hud.setHotbar(HOTBAR, selected);
    hud.updateSunfruitScore(2);
    hud.updateBlightProgress(0);

    // stageBuild() removed the pit-clearing; nothing extra needed.
  } else if (shot === 'shrine') {
    // ---- ROBUST SHRINE STAGING ----
    // Build the shrine ON the platform at (26, 24).
    const C = { x: 24, z: 24 };
    const surfY = world.topAt(C.x, C.z);

    // Flatten the platform: x in 16..32, z in 20..28.
    for (let x = 16; x <= 32; x += 1) {
      for (let z = 20; z <= 28; z += 1) {
        const top = world.topAt(x, z);
        if (top < 0) continue;
        for (let y = top; y > surfY; y -= 1) {
          world.set(x, y, z, AIR);
        }
        world.set(x, surfY, z, GRASS);
      }
    }

    // Shrine staging assignments first, before world.set uses them.
    shrineX = 26;
    shrineZ = 24;
    shrineY = surfY + 1;
    shrineActive = true;

    // Shrine at (26, 24): 3x3 SUNFRUIT_ID platform at surfY + 1.
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        world.set(shrineX + dx, shrineY, shrineZ + dz, SUNFRUIT_ID);
      }
    }
    // Small Roman temple around the platform (replaces the old shrine pillar + top SUNFRUIT).
    // Columns around the platform edge, a flat roof slab above them (ring, interior open and
    // reachable), and a stepped triangular pediment on the front. The 3x3 SUNFRUIT platform
    // (the win trigger) is left untouched.
    buildTemple(world, surfY, shrineX, shrineZ);

    // Gardener stands on the ground at (26, surfY + 1, 28) facing the shrine (rotation.y = Math.PI).
    gardener.position.set(26, surfY + 1, 28);
    gardener.rotation.y = Math.PI;

    // Camera low at (26, surfY + 2, 33), lookAt (26, surfY + 5, 24), fov 46 — looking slightly up.
    camera.position.set(26, surfY + 2, 33);
    camera.lookAt(26, surfY + 5, 24);
    camera.fov = 46;
    camera.updateProjectionMatrix();
    currentFov = 46;

    applyWeather('cerah');

    hud.updateSunfruitScore(1);
    hud.updateBlightProgress(0);
  } else if (shot === 'together') {
    // Clear the sky above the platform BEFORE stageTogether so the tower and strip aren't erased.
    const togetherC = { x: 24, z: 24 };
    const togetherSurfY = world.topAt(togetherC.x, togetherC.z);
    for (let x = 17; x <= 35; x += 1) {
      for (let z = 15; z <= 33; z += 1) {
        if (x >= 22 && x <= 30 && z >= 20 && z <= 28) continue;
        if (x === 31 && z === 28) continue;
        if (x === 30 && z === 30) continue;
        for (let y = togetherSurfY + 2; y < world.sy; y += 1) {
          if (world.get(x, y, z) !== AIR) {
            world.set(x, y, z, AIR);
          }
        }
      }
    }
    stageTogether();
    // Glowing guide row along the platform's south edge toward the temple.
    for (let x = 18; x <= 30; x += 2) {
      world.set(x, togetherSurfY + 1, 33, SUNFRUIT_ID);
    }
    scene.fog = new THREE.Fog(0xBFE8D8, 45, 160);
    // Rebuild AFTER staging so the tower, growth strip and clearing actually reach the mesh.
    rebuildIsland();
    hud.showShotObjective('OBJECTIVE — Sunfruit 2/5 · Reach the Shrine\nGrow. Climb. Gather.');
  } else if (shot === 'battle') {
    // ---- BATTLE STAGING (front-facing charge: legionary and wolf run toward camera) ----
    const C = { x: 24, z: 24 };
    const surfY = world.topAt(C.x, C.z);

    // Flatten the running ground so the charge reads clearly.
    for (let x = 10; x <= 38; x += 1) {
      for (let z = 14; z <= 34; z += 1) {
        const top = world.topAt(x, z);
        if (top < 0) continue;
        for (let y = top; y > surfY; y -= 1) {
          world.set(x, y, z, AIR);
        }
        world.set(x, surfY, z, GRASS);
      }
    }

    // Camera first: this eye point is what every actor below yaws toward.
    const battleCamX = 24;
    const battleCamZ = 18;
    const battleCamY = surfY + 2.2;
    world.set(battleCamX, surfY + 2, battleCamZ, AIR);
    world.set(battleCamX, surfY + 3, battleCamZ, AIR);
    camera.position.set(battleCamX, battleCamY, battleCamZ);

    // Legionary standing in front of the lens; his front is aimed at the camera by construction.
    const battleHeroX = 23.4;
    const battleHeroZ = 25.4;
    const battleLegionary = createCharacter();
    battleLegionary.name = 'gardener';
    battleLegionary.position.set(battleHeroX, surfY + 1, battleHeroZ);
    battleLegionary.rotation.y = Math.atan2(battleCamX - battleHeroX, battleCamZ - battleHeroZ);
    poseNeutral(battleLegionary);
    battleLegionary.scale.setScalar(1.1);
    scene.add(battleLegionary);

    const bL = battleLegionary.getObjectByName('left-leg');
    const bR = battleLegionary.getObjectByName('right-leg');
    const bLA = battleLegionary.getObjectByName('left-arm');
    const bRA = battleLegionary.getObjectByName('right-arm');
    const bLH = battleLegionary.getObjectByName('left-hand');
    const bRH = battleLegionary.getObjectByName('right-hand');
    const bT = battleLegionary.getObjectByName('torso');
    const bC = battleLegionary.getObjectByName('cloak');
    if (bL) bL.rotation.x = -0.55;
    if (bR) bR.rotation.x = 0.55;
    if (bLA) bLA.rotation.x = 0.4;
    if (bRA) bRA.rotation.x = -0.4;
    if (bLH) bLH.rotation.x = 0.4;
    if (bRH) bRH.rotation.x = -0.4;
    if (bT) bT.rotation.x = -0.12;
    if (bC) bC.rotation.x = 0.45;

    // Wolf grounded at the hero's right, stepped toward the camera so nothing hides him.
    const battleToCam = Math.hypot(battleCamX - battleHeroX, battleCamZ - battleHeroZ) || 1;
    const battleFwdX = (battleCamX - battleHeroX) / battleToCam;
    const battleFwdZ = (battleCamZ - battleHeroZ) / battleToCam;
    const battleWolfX = battleHeroX + battleFwdZ * 1.5 + battleFwdX * 0.6;
    const battleWolfZ = battleHeroZ - battleFwdX * 1.5 + battleFwdZ * 0.6;
    const battleWolf = createWolf();
    battleWolf.name = 'wolf';
    battleWolf.position.set(battleWolfX, surfY + 1, battleWolfZ);
    battleWolf.rotation.y = Math.atan2(battleCamX - battleWolfX, battleCamZ - battleWolfZ);
    battleWolf.scale.setScalar(1.2);
    scene.add(battleWolf);

    // Defenders remaining, the sunfruit close to being won.
    sunfruitScore = 4;
    blightProgress = Math.round(WORLD.radius * 0.8);
    hud.updateSunfruitScore(sunfruitScore);
    hud.updateBlightProgress((blightProgress / WORLD.radius) * 100);

    // Frame both figures together.
    camera.lookAt(
      (battleHeroX + battleWolfX) / 2,
      surfY + 1.9,
      (battleHeroZ + battleWolfZ) / 2,
    );
    camera.fov = 52;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    currentFov = 52;

    // Cover-branch parity. Cover leaves scene.background unset (the sky dome supplies the colour)
    // and uses Fog(0x2A2356, 45, 170) with the senja sky uniforms; mirror those exact values here.
    applyWeather('senja');
    setSky(0x1a1a3e, 0x241F4E);
    setSkyBand(0x241F4E);
    scene.background = null;
    scene.fog = new THREE.Fog(0x2A2356, 45, 170);
    AMBIENT.intensity = 0.7;
    // Shot mode never runs the loop, so centre the dome on the eye the way frame() does.
    sky.position.copy(camera.position);
    // eslint-disable-next-line no-console
    console.log(
      'BATTLE_SKY background=' + String(scene.background) +
        ' fog=#' + scene.fog.color.getHexString() +
        ' near=' + scene.fog.near + ' far=' + scene.fog.far +
        ' top=#' + sky.material.uniforms.topColor.value.getHexString() +
        ' horizon=#' + sky.material.uniforms.horizonColor.value.getHexString() +
        ' band=#' + sky.material.uniforms.horizonBandColor.value.getHexString(),
    );

    // Meteors: 5 fixed camera-relative streaks at 18 units along the view axis, upper frame.
    const battleFwd = new THREE.Vector3();
    camera.getWorldDirection(battleFwd);
    const battleRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const battleUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const battleMeteors = [
      [-9.0, 4.0],
      [-4.5, 6.4],
      [0.0, 5.2],
      [4.6, 7.2],
      [9.2, 4.4],
    ];
    for (let i = 0; i < battleMeteors.length; i += 1) {
      const [ox, oy] = battleMeteors[i];
      const geo = new THREE.BoxGeometry(0.12, 0.12, 6);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffa63d,
        emissive: 0xffa63d,
        emissiveIntensity: 1,
      });
      const meteor = new THREE.Mesh(geo, mat);
      meteor.position
        .copy(camera.position)
        .addScaledVector(battleFwd, 18)
        .addScaledVector(battleRight, ox)
        .addScaledVector(battleUp, oy);
      meteor.rotation.x = Math.PI / 2 + 0.3;
      meteor.rotation.y = -Math.PI / 2;
      meteor.rotation.z = -0.7;
      scene.add(meteor);
    }

    // Clear the distant canopy where the meteor band sits so the streaks read against the sky.
    for (let x = 14; x <= 34; x += 1) {
      for (let z = 34; z <= 39; z += 1) {
        for (let y = surfY + 3; y < world.sy; y += 1) {
          if (world.get(x, y, z) === LEAVES) world.set(x, y, z, AIR);
        }
      }
    }

    // Blight edge along the east rim of the clearing, the purple the runners are fleeing from.
    for (let z = 18; z <= 30; z += 2) {
      world.set(36, surfY + 1, z, BLAIRD);
    }

    rebuildIsland();
    hud.showShotObjective('OBJECTIVE — Sunfruit 4/5 · Reach the Shrine\nBlight 79% — RUN');
  } else if (shot === 'win') {
    // ---- WIN STAGING (temple interior vs rampaging bull, senja, Sunfruit 5 / Blight 0%) ----
    const C = { x: 24, z: 24 };
    const surfY = world.topAt(C.x, C.z);

    // Flatten the platform just as the win branch did.
    for (let x = 16; x <= 32; x += 1) {
      for (let z = 20; z <= 28; z += 1) {
        const top = world.topAt(x, z);
        if (top < 0) continue;
        for (let y = top; y > surfY; y -= 1) {
          world.set(x, y, z, AIR);
        }
        world.set(x, surfY, z, GRASS);
      }
    }

    // Shrine objects assigned first, before any world.set uses them.
    shrineX = 26;
    shrineZ = 24;
    shrineY = surfY + 1;
    shrineActive = true;

    // Lit 3x3 SUNFRUIT platform at the shrine (the game's win trigger) — left for buildTemple.
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        world.set(shrineX + dx, shrineY, shrineZ + dz, SUNFRUIT_ID);
      }
    }
    // Small Roman temple around the platform; the 3x3 SUNFRUIT stays untouched.
    buildTemple(world, surfY, shrineX, shrineZ);

    // The win frame hangs on one actor, not on a guessed point: WIN_CAM is the eye's offset from the
    // legionary's own position. Up 6 and back 13 lift the lens clear of the platform so the temple
    // ring reads over it; the sideways 4 keeps the temple's near-left column off the sightline (at 6
    // that column sat dead centre and hid him at this seed).
    const WIN_CAM = { left: 4, up: 6, back: 13, aim: 1, fov: 58 };

    // Defender on the gold platform, front to the camera: with the lens a fixed offset away, his yaw
    // is just that offset reversed.
    const winHeroX = 25.2;
    const winHeroZ = 23.4;
    const winLegionary = createCharacter();
    winLegionary.name = 'gardener';
    winLegionary.position.set(winHeroX, shrineY + 1, winHeroZ);
    winLegionary.rotation.y = Math.atan2(-WIN_CAM.left, -WIN_CAM.back);
    poseNeutral(winLegionary);
    winLegionary.scale.setScalar(1.0);
    scene.add(winLegionary);

    // Rampaging bull beside him on the same gold platform, turned toward the same lens.
    const winBull = createBull();
    winBull.name = 'bull';
    winBull.position.set(26.9, shrineY + 1, 24.6);
    winBull.rotation.y = Math.atan2(
      winHeroX - WIN_CAM.left - 26.9,
      winHeroZ - WIN_CAM.back - 24.6,
    );
    poseRampage(winBull);
    winBull.scale.setScalar(0.75);
    scene.add(winBull);

    // Place the actor first, then read his world position back out of the object and build the eye
    // from it: the figure that has to be on screen is what defines the frame.
    const lx = winLegionary.position.x;
    const ly = winLegionary.position.y;
    const lz = winLegionary.position.z;
    camera.position.set(lx - WIN_CAM.left, ly + WIN_CAM.up, lz - WIN_CAM.back);
    camera.lookAt(lx, ly + WIN_CAM.aim, lz);
    camera.fov = WIN_CAM.fov;
    camera.updateProjectionMatrix();
    currentFov = WIN_CAM.fov;
    // eslint-disable-next-line no-console
    console.log(
      'WIN_ANCHOR legionary=(' + lx + ',' + ly + ',' + lz + ')' +
        ' cam=(' + camera.position.x + ',' + camera.position.y + ',' + camera.position.z + ')' +
        ' look=(' + lx + ',' + (ly + WIN_CAM.aim) + ',' + lz + ') fov=' + WIN_CAM.fov,
    );

    // An open grove for the win frame. A narrow cone from the eye did not survive a 58-degree lens:
    // canopy two blocks off the sightline still landed on the legionary. So sweep a 9-block sphere
    // around the actor and a second one around the eye, and drop every LEAVES and BARK cell inside
    // either — the platform ends up in a clearing with nothing growing between lens and actor.
    const WIN_CLEAR_RADIUS = 9;
    const winClearSq = WIN_CLEAR_RADIUS ** 2;
    const winSight = [
      [lx, ly, lz],
      [camera.position.x, camera.position.y, camera.position.z],
    ];
    let winCleared = 0;
    for (const [sx, sy, sz] of winSight) {
      for (let x = Math.floor(sx - WIN_CLEAR_RADIUS); x <= Math.ceil(sx + WIN_CLEAR_RADIUS); x += 1) {
        for (let y = Math.floor(sy - WIN_CLEAR_RADIUS); y <= Math.ceil(sy + WIN_CLEAR_RADIUS); y += 1) {
          for (let z = Math.floor(sz - WIN_CLEAR_RADIUS); z <= Math.ceil(sz + WIN_CLEAR_RADIUS); z += 1) {
            const offX = x + 0.5 - sx;
            const offY = y + 0.5 - sy;
            const offZ = z + 0.5 - sz;
            if (offX * offX + offY * offY + offZ * offZ > winClearSq) continue;
            const cell = world.get(x, y, z);
            if (cell !== LEAVES && cell !== BARK) continue;
            world.set(x, y, z, AIR);
            winCleared += 1;
          }
        }
      }
    }
    // eslint-disable-next-line no-console
    console.log(
      'WIN_CLEAR radius=' + WIN_CLEAR_RADIUS +
        ' spheres=' + winSight.length +
        ' cleared=' + winCleared +
        ' leaves_and_bark',
    );

    applyWeather('senja');
    setSky(0x1a1a3e, 0x241F4E);
    setSkyBand(0x241F4E);
    scene.fog = new THREE.Fog(0x2A2356, 45, 170);
    rebuildIsland();

    // Meteor shower: 3 glowing streaks in the background sky.
    const winMeteors = [
      [10, 22, 6],
      [18, 26, 4],
      [28, 24, 8],
    ];
    for (let i = 0; i < winMeteors.length; i += 1) {
      const [mx, myOff, mz] = winMeteors[i];
      const my = shrineY + myOff;
      const len = 10 + i * 3;
      const geo = new THREE.BoxGeometry(0.35, 0.35, len);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe8c8 });
      const meteor = new THREE.Mesh(geo, mat);
      meteor.position.set(mx, my, mz);
      meteor.rotation.x = Math.PI / 2 + 0.3;
      meteor.rotation.y = -Math.PI / 2;
      meteor.rotation.z = 0.3;
      scene.add(meteor);
    }

    // Endgame HUD: Sunfruit 5 (SUNFRUIT_TARGET), Blight 0%.
    sunfruitScore = SUNFRUIT_TARGET;
    blightProgress = 0;
    hud.updateSunfruitScore(sunfruitScore);
    hud.updateBlightProgress(0);

    blightAccumulator = 0;
    growthAccumulator = 0;
    blightWarned50 = false;
    blightWarned80 = false;

    shrineActive = true;
    shrineX = 26;
    shrineY = surfY + 1;
    shrineZ = 24;
    hud.hideTitle();
    hud.showGame();
    hud.hidePause();
    hud.showWinScreen('The shrine is held — Sunfruit 5/5', 42);
    hud.showShotObjective('OBJECTIVE — Sunfruit 5/5 · Reach the Shrine\nShrine held — the garden endures');
  } else if (shot === 'title') {
    stageCover();
    const C = { x: 24, z: 24 };
    const surfY = world.topAt(C.x, C.z);

    // Title camera: high isometric over the island, looking down at the centre.
    camera.position.set(54, surfY + 18, 54);
    camera.lookAt(24, surfY + 3, 24);
    camera.fov = 55;
    camera.updateProjectionMatrix();
    currentFov = 55;

    applyWeather('senja');

    const titleKnight = createCharacter();
    titleKnight.name = 'gardener';
    titleKnight.position.set(30, world.topAt(30, 30) + 1, 30);
    titleKnight.rotation.y = Math.PI * 0.75;
    scene.add(titleKnight);

    // Show the title screen with the same calls the boot path uses.
    hud.showTitle();

    hud.updateSunfruitScore(0);
    hud.updateBlightProgress(0);
  }

  // ---- render twice for a clean screenshot -----------------------------------------------

  renderer.render(scene, camera);
  renderer.render(scene, camera);
  requestAnimationFrame(() => {
    renderer.render(scene, camera);
    window.__shotReady = true;
  });
};

// ---- shot-specific staging helpers ------------------------------------------------------------

function stageBattle() {
  // ---- clear ONLY the platform rectangle x16..32, z20..28 (plus flatten it) ----
  const C = { x: 24, z: 24 };
  const surfY = world.topAt(C.x, C.z);

  for (let x = 16; x <= 32; x += 1) {
    for (let z = 20; z <= 28; z += 1) {
      const top = world.topAt(x, z);
      if (top < 0) continue;
      for (let y = top; y > surfY; y -= 1) {
        world.set(x, y, z, AIR);
      }
      world.set(x, surfY, z, GRASS);
    }
  }

  // ---- clear foliage in a radius ~5 blocks around the arena so nothing clips the figures ----
  for (let dx = -5; dx <= 5; dx += 1) {
    for (let dz = -5; dz <= 5; dz += 1) {
      if (Math.hypot(dx, dz) > 5) continue;
      const bx = 23 + dx;
      const bz = 24 + dz;
      const top = world.topAt(bx, bz);
      if (top < 0) continue;
      for (let y = top; y >= 1; y -= 1) {
        const id = world.get(bx, y, bz);
        if (id === LEAVES) {
          world.set(bx, y, bz, AIR);
        }
      }
    }
  }

  // ---- knight and MOSS husk, facing each other along the x axis ----
  const knight = createCharacter();
  knight.name = 'gardener';
  const knightX = 22;
  const knightZ = 24;
  const knightY = surfY + 1;
  knight.position.set(knightX, knightY, knightZ);
  knight.rotation.y = Math.PI;
  poseSwing(knight);
  knight.scale.setScalar(1.3);
  scene.add(knight);

  const husk = createHusk('moss');
  husk.name = 'husk';
  const huskX = 24.2;
  const huskZ = 24;
  const huskY = surfY + 1;
  husk.position.set(huskX, huskY, huskZ);
  husk.rotation.y = 0;
  husk.scale.setScalar(1.3);
  scene.add(husk);

  // Camera perpendicular to the knight-husk axis (side view), ~7.5 blocks from midpoint,
  // at eye level + 0.5, looking at the midpoint so both figures read in profile.
  const midX = (knightX + huskX) / 2;
  const midZ = (knightZ + huskZ) / 2;
  camera.position.set(midX, surfY + 1.9, 30.5);
  camera.lookAt(midX, surfY + 1.4, midZ);
  camera.fov = 45;
  camera.updateProjectionMatrix();
  currentFov = 45;

  applyWeather('hujan');

  // HUD stakes: Sunfruit 4, Blight 80%.
  sunfruitScore = 4;
  blightProgress = Math.round(WORLD.radius * 0.8);
  hud.updateSunfruitScore(sunfruitScore);
  hud.updateBlightProgress((blightProgress / WORLD.radius) * 100);

  // In this shot ONLY, show just the SUNBLADE slot, centred.
  hud.showSunbladeOnly();

  sunfruitScore = 4;
  blightProgress = Math.round(WORLD.radius * 0.8);
  blightAccumulator = 0;
  growthAccumulator = 0;
  blightWarned50 = false;
  blightWarned80 = false;

  shrineActive = false;
  shrineX = 0;
  shrineY = 0;
  shrineZ = 0;
  hud.hideTitle();
  hud.showGame();
  hud.hidePause();
}

function stageCover() {
  const center = world.center;
  // Advance all plants to the canopy / sunfruit for a lush mature look.
  for (let x = 0; x < world.sx; x += 1) {
    for (let z = 0; z < world.sz; z += 1) {
      const top = world.topAt(x, z);
      if (top < 0) continue;
      // Check for a plant stage below the surface top.
      for (let y = top; y >= top - 4; y -= 1) {
        const id = world.get(x, y, z);
        if (id >= PLANT_1 && id <= PLANT_4) {
          world.set(x, y, z, PLANT_4);
        }
      }
    }
  }
  // Sunfruit dots scattered on the canopy tops.
  for (let x = 2; x < world.sx - 2; x += 3) {
    for (let z = 2; z < world.sz - 2; z += 3) {
      const top = world.topAt(x, z);
      if (top < 0) continue;
      if (world.get(x, top + 1, z) === AIR) {
        world.set(x, top + 1, z, SUNFRUIT_ID);
      }
    }
  }
  // A purple blight edge on one side.
  const blightAngle = Math.PI / 4;
  const blightDist = WORLD.radius - 3;
  const blightX = Math.round(center.x + Math.cos(blightAngle) * blightDist);
  const blightZ = Math.round(center.z + Math.sin(blightAngle) * blightDist);
  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dz = -2; dz <= 2; dz += 1) {
      const bx = blightX + dx;
      const bz = blightZ + dz;
      const bt = world.topAt(bx, bz);
      if (bt >= 0) {
        for (let by = bt; by >= 1; by -= 1) {
          world.set(bx, by, bz, BLAIRD);
        }
      }
    }
  }
}

function stageGrow() {
  // ---- clear blocks above each column's surface for x in 8..40, z in 10..38 ----
  for (let x = 8; x <= 40; x += 1) {
    for (let z = 10; z <= 38; z += 1) {
      const top = world.topAt(x, z);
      if (top < 0) continue;
      for (let y = top + 1; y < world.sy; y += 1) {
        if (world.get(x, y, z) !== AIR) {
          world.set(x, y, z, AIR);
        }
      }
    }
  }

  // Nothing extra; the row is built above in setupShots.
}

function stageBuild() {
  // Pit-clearing removed: the camera and block are placed on the platform, so no pit is needed.
}

function stageShrine() {
  // Shrine is built above in setupShots; nothing extra needed here.
}

function stageWin() {
  // Victory shot is staged above in setupShots; nothing extra needed here.
}

function stageTogether() {
  // ---- together PANORAMA: wide elevated view over the Roman world in bright daylight ----
  const C = { x: 24, z: 24 };
  const surfY = world.topAt(C.x, C.z);

  // Flatten the platform so the foreground reads cleanly: x in 12..36, z in 14..34.
  for (let x = 12; x <= 36; x += 1) {
    for (let z = 14; z <= 34; z += 1) {
      const top = world.topAt(x, z);
      if (top < 0) continue;
      for (let y = top; y > surfY; y -= 1) {
        world.set(x, y, z, AIR);
      }
      world.set(x, surfY, z, GRASS);
    }
  }

  // A Roman temple on the staging centre (26, 24) so the columns_READABLE_read edge-to-edge.
  buildTemple(world, surfY, 26, 24);

  // A small clump of tall trees on the left and right so the sky meets the world frame-to-frame.
  // Keep only the top-corner trees (8,38) and (40,38) — clear the bottom ones that block the tower/strip.
  const trees = [
    [8, 38],
    [40, 38],
  ];
  for (const [tx, tz] of trees) {
    const baseY = world.topAt(tx, tz);
    if (baseY < 0) continue;
    // Trunk.
          world.set(tx, baseY + 1, tz, BARK);
    world.set(tx, baseY + 2, tz, BARK);
    world.set(tx, baseY + 3, tz, BARK);
    world.set(tx, baseY + 4, tz, BARK);
    world.set(tx, baseY + 5, tz, BARK);
    // Canopy puffs.
    for (const [dx, dz] of [
      [0, 0],
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      world.set(tx + dx, baseY + 5, tz + dz, LEAVES);
      world.set(tx + dx, baseY + 6, tz + dz, LEAVES);
      world.set(tx + dx, baseY + 5, tz + dz, LEAVES);
    }
  }

  // Garden plots with vines and sunfruits across the mid-ground so the world reads as cultivated.
  for (let gx = 14; gx <= 34; gx += 4) {
    for (let gz = 16; gz <= 32; gz += 4) {
      const topY = world.topAt(gx, gz);
      if (topY < 0) continue;
      world.set(gx, topY + 1, gz, PLANT_3);
      world.set(gx, topY + 2, gz, SUNFRUIT_ID);
    }
  }

  // Growth strip: four stages seed to Sunfruit along x = 24, 26, 28, 30 at z = 30. Kept on
  // the tower side of the clearing so the whole row sits inside the together camera's frame.
  for (let i = 0; i < 4; i += 1) {
    const x = 24 + i * 2;
    const z = 30;
    world.set(x, surfY + 1, z, PLANT_STAGES[i]);
  }
  world.set(30, surfY + 2, 30, SUNFRUIT_ID);

  // Climbing tower at (31, z 28): a grown column of plant stages with a ledge and crown.
  for (let h = 1; h <= 8; h += 1) {
    const stage = [PLANT_2, PLANT_3, PLANT_4][(h - 1) % 3];
    world.set(31, surfY + h, 28, stage);
  }
  // LEAVES ledge.
  world.set(30, surfY + 4, 28, LEAVES);
  world.set(31, surfY + 4, 29, LEAVES);
  // SUNFRUIT crown at the top.
  world.set(31, surfY + 9, 28, SUNFRUIT_ID);

  // Climber off the treetop: on the ground at the tower's base, front to the camera.
  const climber = createCharacter();
  climber.name = 'gardener';
  climber.position.set(28, surfY + 1, 32);
  climber.rotation.y = Math.atan2(21 - 28, 38 - 32);
  poseNeutral(climber);
  climber.scale.setScalar(1.0);
  scene.add(climber);

  // Camera relative to the tower at (31, 28): tower + (-10, +7, +10), aimed at mid-height,
  // with the growth strip at z=30 inside the same 60-degree frame.
  const towerX = 31;
  const towerZ = 28;
  const towerMidY = surfY + 5;
  camera.position.set(towerX - 10, surfY + 7, towerZ + 10);
  camera.lookAt(towerX, towerMidY, towerZ);
  camera.fov = 60;
  camera.updateProjectionMatrix();
  currentFov = 60;

  // Extend the tree clearing along the camera→tower sightline (outside the flattened platform).
  for (let t = 0; t <= 0.75; t += 0.05) {
    const px = Math.round(21 + (towerX - 21) * t);
    const py = Math.round(surfY + 7 + (towerMidY - (surfY + 7)) * t);
    const pz = Math.round(38 + (towerZ - 38) * t);
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dz = -2; dz <= 2; dz += 1) {
          const bx = px + dx;
          const by = py + dy;
          const bz = pz + dz;
          const id = world.get(bx, by, bz);
          if (id === LEAVES || id === BARK) world.set(bx, by, bz, AIR);
        }
      }
    }
  }

  // Debug: world-data counts for the tower and growth strip cells.
  {
    let towerN = 0;
    for (let h = 1; h <= 9; h += 1) {
      if (world.get(31, surfY + h, 28) !== AIR) towerN += 1;
    }
    console.log('TOWER_BLOCKS=' + towerN);
    let stripN = 0;
    for (let i = 0; i < 4; i += 1) {
      const x = 24 + i * 2;
      if (world.get(x, surfY + 1, 30) !== AIR) stripN += 1;
    }
    if (world.get(30, surfY + 2, 30) !== AIR) stripN += 1;
    console.log('STRIP_BLOCKS=' + stripN);
  }

    applyWeather('cerah');
    scene.fog = new THREE.Fog(0xBFE8D8, 45, 160);

    // Dragon far in the background sky.
    const togetherDragon = createDragon();
    togetherDragon.name = 'dragon';
    togetherDragon.position.set(24, surfY + 17, 6);
    togetherDragon.scale.setScalar(2.0);
    scene.add(togetherDragon);

    hud.updateSunfruitScore(2);
    hud.updateBlightProgress(35);

    sunfruitScore = 2;
    blightProgress = Math.round(WORLD.radius * 0.35);
    blightAccumulator = 0;
    growthAccumulator = 0;
    blightWarned50 = false;
    blightWarned80 = false;

    shrineActive = true;
    shrineX = 26;
    shrineY = surfY + 1;
    shrineZ = 24;
    hud.hideTitle();
    hud.showGame();
    hud.hidePause();

  // Debug: count non-AIR blocks in the temple box x 22..30, y surfY+1..surfY+11, z 20..28.
  {
    let n = 0;
    for (let x = 22; x <= 30; x += 1) {
      for (let y = surfY + 1; y <= surfY + 11; y += 1) {
        for (let z = 20; z <= 28; z += 1) {
          if (world.get(x, y, z) !== AIR) n += 1;
        }
      }
    }
    // eslint-disable-next-line no-console
    console.log('TEMPLE_BLOCKS=' + n);
  }
}

/**
 * Turn the floating shrine platform at (shrineX, shrineZ, surfY+1) into a small Roman temple.
 * This runs in the shot staging code (shrine and win branches) — it adds columns around the
 * platform edge, a flat roof slab above them (a ring so the interior stays open and reachable),
 * and a stepped triangular pediment on the front (+Z side, the side the camera sees). The old
 * BARK shrine pillar and top SUNFRUIT are removed; the 3x3 SUNFRUIT platform (the win trigger)
 * is untouched, so the trigger and platform keep working exactly as before.
 */
function buildTemple(world, surfY, shrineX, shrineZ) {
  // Remove the old shrine pillar (surfY+2 .. surfY+8) and the SUNFRUIT on top (surfY+9).
  for (let dy = 2; dy <= 8; dy += 1) {
    world.set(shrineX, surfY + dy, shrineZ, AIR);
  }
  world.set(shrineX, surfY + 9, shrineZ, AIR);

  // Columns around the platform edge: columns at (shrineX±3, shrineZ±3) on the corners of a
  // 7x7 ring just outside the 3x3 platform. Columns run from the ground (surfY) up to the
  // roof slab at surfY+6.
  const colPositions = [
    [shrineX - 3, shrineZ - 3],
    [shrineX + 3, shrineZ - 3],
    [shrineX - 3, shrineZ + 3],
    [shrineX + 3, shrineZ + 3],
  ];
  const colTop = surfY + 6;
  for (const [cx, cz] of colPositions) {
    for (let y = surfY; y <= colTop; y += 1) {
      world.set(cx, y, cz, STONE);
    }
  }

  // A flat roof ring above the columns — the perimeter of the 7x7 (x in shrineX-3..shrineX+3,
  // z in shrineZ-3..shrineZ+3, outer ring only), at surfY+7, so the 3x3 interior (the platform
  // + the cella) stays open and reachable from the front.
  const roofY = surfY + 7;
  for (let x = shrineX - 3; x <= shrineX + 3; x += 1) {
    for (let z = shrineZ - 3; z <= shrineZ + 3; z += 1) {
      if (x === shrineX - 3 || x === shrineX + 3 || z === shrineZ - 3 || z === shrineZ + 3) {
        world.set(x, roofY, z, STONE);
      }
    }
  }

  // A stepped triangular pediment on the front face (+Z side: z = shrineZ + 3), stepping up
  // to surfY+9. The front face is the side the camera looks at in the shrine and win shots.
  const pedimentZ = shrineZ + 3;
  // Base row of the pediment (on the roof ring front edge, surfY+7).
  for (let x = shrineX - 3; x <= shrineX + 3; x += 1) {
    world.set(x, roofY, pedimentZ, STONE);
  }
  // First step up (surfY+8).
  for (let x = shrineX - 2; x <= shrineX + 2; x += 1) {
    world.set(x, roofY + 1, pedimentZ, STONE);
  }
  // Apex (surfY+9).
  world.set(shrineX, roofY + 2, pedimentZ, STONE);
}

// ---- main loop ----------------------------------------------------------------------------------

function setMode(next) {
  mode = next;
  if (next !== 'play') highlight.visible = false;
}

function setFov(value) {
  if (value === currentFov) return;
  currentFov = value;
  camera.fov = value;
  camera.updateProjectionMatrix();
}

// One rebuild path for every shot branch: dispose the old geometry, build the mesh once.
function rebuildIsland() {
  rebuildIslandMesh();
}

// Simpler: replace the whole mesh rather than surgically copying attributes.
function rebuildIslandMesh() {
  scene.remove(island);
  island.geometry.dispose();
  island.material.dispose();
  const replacement = buildIslandMesh(world);
  island.geometry = replacement.geometry;
  island.material = replacement.material;
  scene.add(island);
}

function selectSlot(index) {
  selected = ((index % HOTBAR.length) + HOTBAR.length) % HOTBAR.length;
  hud.setHotbar(HOTBAR, selected);
}

function targetedBlock() {
  return raycastVoxel(world, player.eye(), player.lookDirection(), player.reach);
}

function breakBlock() {
  const hit = targetedBlock();
  if (!hit) return;
  const id = world.get(hit.x, hit.y, hit.z);
  if (id === AIR) return;

  const slot = HOTBAR.find((item) => item.block === id);
  if (slot) slot.count += 1;

  world.set(hit.x, hit.y, hit.z, AIR);
  rebuildIslandMesh();
  hud.setHotbar(HOTBAR, selected);
  sound.breakBlock();
  emitParticleBurst(hit.x, hit.y, hit.z, '#aaf08f');
}

function placeBlock() {
  const hit = targetedBlock();
  if (!hit) return;
  const slot = HOTBAR[selected];
  if (!slot || slot.count <= 0) return;
  const x = hit.x + hit.nx;
  const y = hit.y + hit.ny;
  const z = hit.z + hit.nz;
  if (!world.inside(x, y, z) || world.isSolid(x, y, z)) return;
  if (player.intersectsBlock(x, y, z)) return;
  world.set(x, y, z, slot.block);
  slot.count -= 1;
  rebuildIslandMesh();
  hud.setHotbar(HOTBAR, selected);
  sound.placeBlock();
}

function beginPlay() {
  sound.start();
  hud.hideTitle();
  hud.showGame();
  setMode('play');
  accumulator = 0;

  const knight = createCharacter();
  knight.name = 'gardener';
  knight.position.set(player.state.x, player.state.y, player.state.z);
  knight.rotation.y = player.state.yaw;
  scene.add(knight);
  player.model = knight;
  poseNeutral(knight);

  // Place the Sun Shrine floating above the island.
  const shrineDist = 15;
  const shrineAngle = Math.random() * Math.PI * 2;
  shrineX = Math.round(world.center.x + Math.cos(shrineAngle) * shrineDist);
  shrineZ = Math.round(world.center.z + Math.sin(shrineAngle) * shrineDist);
  const shrineBaseTop = world.topAt(shrineX, shrineZ);
  shrineY = shrineBaseTop >= 0 ? shrineBaseTop + 20 : 20;

  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dy = 0; dy <= 2; dy += 1) {
        world.set(shrineX + dx, shrineY + dy, shrineZ + dz, SUNFRUIT_ID);
      }
    }
  }
  for (let dy = 0; dy <= 8; dy += 1) {
    world.set(shrineX, shrineY + 3 + dy, shrineZ, BARK);
  }
  world.set(shrineX, shrineY + 11, shrineZ, SUNFRUIT_ID);
  shrineActive = true;

  canvas.requestPointerLock?.();
}

hud.onStart(() => {
  sound.start();
  sound.titleMelody();
  beginPlay();
});
hud.onResume(() => {
  sound.start();
  sound.titleMelody();
  accumulator = 0;
  canvas.requestPointerLock?.();
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (locked) {
    hud.hideTitle();
    hud.hidePause();
    hud.showGame();
    setMode('play');
    accumulator = 0;
  } else if (mode === 'play') {
    setMode('paused');
    hud.showPause();
  }
});

canvas.addEventListener('click', () => {
  if (mode === 'play' && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

canvas.addEventListener('mousedown', (event) => {
  if (mode !== 'play' || document.pointerLockElement !== canvas) return;
  if (event.button === 0) {
    if (selected === 6) {
      swingSunblade();
    } else {
      breakBlock();
    }
  }
  if (event.button === 2) placeBlock();
});

window.addEventListener('keydown', (event) => {
  if (mode !== 'play') return;
  if (/^Digit[1-7]$/.test(event.code)) {
    event.preventDefault();
    selectSlot(Number(event.code.slice(5)) - 1);
  }
  if (event.code === 'KeyE') {
    const hit = targetedBlock();
    if (hit && world.get(hit.x, hit.y, hit.z) === SUNFRUIT_ID) {
      if (harvestSunfruit(world, hit.x, hit.y, hit.z)) {
        sunfruitScore += 1;
        hud.updateSunfruitScore(sunfruitScore);
        sound.harvestFruit();
        emitParticleBurst(hit.x, hit.y, hit.z, '#f5ffa9');
      }
    }
  }
});

window.addEventListener(
  'wheel',
  (event) => {
    if (mode !== 'play' || event.deltaY === 0) return;
    event.preventDefault();
    selectSlot(selected + (event.deltaY > 0 ? 1 : -1));
  },
  { passive: false },
);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

// ---- helpers ------------------------------------------------------------------------------------

function updateHighlight() {
  if (mode !== 'play') {
    highlight.visible = false;
    return;
  }
  const hit = targetedBlock();
  if (!hit) {
    highlight.visible = false;
    return;
  }
  highlight.visible = true;
  highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
}

function updateFootsteps(dt) {
  const speed = Math.hypot(player.state.vx, player.state.vz);
  if (player.state.onGround && speed > 0.9) {
    stepTimer -= dt;
    if (stepTimer <= 0) {
      sound.footstep();
      stepTimer = 0.34;
    }
  } else {
    stepTimer = 0;
  }
}

let stepTimer = 0;

function updateGrowth(dt) {
  if (mode !== 'play') return;
  growthAccumulator += dt;
  while (growthAccumulator >= GROWTH_INTERVAL) {
    advanceAllPlants(world);
    growthAccumulator -= GROWTH_INTERVAL;
  }
}

function swingSunblade() {
  sound.swingSound();

  // Hold poseSwing for 0.25s.
  poseSwing(player.model);
  swingTimer = 0.25;

  // Find nearest husk within 2.4 blocks in front of the player.
  const eye = player.eye();
  const dir = player.lookDirection();
  const best = findNearestHuskInFront(eye, dir, 2.4);
  if (best) {
    // Deal 1 damage.
    best.husk.userData.health -= 1;
    sound.hitSound();

    // Small knockback away from the player.
    const hx = best.husk.position.x - eye.x;
    const hz = best.husk.position.z - eye.z;
    const hdist = Math.hypot(hx, hz) || 0.001;
    const kb = 1.2;
    best.husk.position.x += (hx / hdist) * kb;
    best.husk.position.z += (hz / hdist) * kb;

    // Brief white flash of its materials (0.12s).
    flashHuskMaterials(best.husk, 0.12);

    if (best.husk.userData.health <= 0) {
      // Remove husk from scene.
      scene.remove(best.husk);
      husks = husks.filter((h) => h.husk !== best.husk);

      // Raise SEED count by 1.
      sunfruitScore += 1;
      hud.updateSunfruitScore(sunfruitScore);
    }
  }
}

function findNearestHuskInFront(eye, dir, maxDist) {
  let nearest = null;
  let nearestDist = maxDist;
  for (const entry of husks) {
    const h = entry.husk;
    const dx = h.position.x - eye.x;
    const dz = h.position.z - eye.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxDist) continue;
    // Check it is in front: dot with look direction (ignore vertical).
    const flatDir = { x: dir.x, z: dir.z };
    const flatLen = Math.hypot(flatDir.x, flatDir.z) || 1;
    const dot = (dx * flatDir.x + dz * flatDir.z) / (dist * flatLen);
    if (dot < 0.25) continue;
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = entry;
    }
  }
  return nearest;
}

function flashHuskMaterials(husk, duration) {
  const flashColor = new THREE.Color(0xffffff);
  const originalColors = new Map();
  husk.traverse((node) => {
    if (node.isMesh && node.material) {
      if (Array.isArray(node.material)) {
        node.material.forEach((m) => {
          if (m.color) {
            originalColors.set(m, m.color.clone());
            m.color.copy(flashColor);
          }
        });
      } else if (node.material.color) {
        originalColors.set(node.material, node.material.color.clone());
        node.material.color.copy(flashColor);
      }
    }
  });
  setTimeout(() => {
    husk.traverse((node) => {
      if (node.isMesh && node.material && originalColors.has(node.material)) {
        if (Array.isArray(node.material)) {
          node.material.forEach((m) => {
            if (originalColors.has(m)) m.color.copy(originalColors.get(m));
          });
        } else {
          node.material.color.copy(originalColors.get(node.material));
        }
      }
    });
  }, duration * 1000);
}

let swingTimer = 0;

function updateHusks(dt) {
  if (mode !== 'play') return;

  // Reset swing pose after the hold time.
  if (swingTimer > 0) {
    swingTimer -= dt;
    if (swingTimer <= 0) {
      poseNeutral(player.model);
    }
  }

  // Husk spawning: one husk every 45 seconds, at most 3 alive. No spawning in shot mode.
  if (!shot) {
    huskSpawnAccumulator += dt;
    while (huskSpawnAccumulator >= 45 && husks.length < 3) {
      huskSpawnAccumulator -= 45;
      spawnHusk();
    }
  }

  // Update each husk.
  for (const entry of husks) {
    const husk = entry.husk;
    const target = entry.target;

    // Touching the player: knock back, raise blight, 2s cooldown per husk.
    const dx = husk.position.x - player.state.x;
    const dz = husk.position.z - player.state.z;
    const distToPlayer = Math.hypot(dx, dz);
    if (distToPlayer < 0.8) {
      if (!entry.cooldown || entry.cooldown <= 0) {
        // Knock player back.
        const px = player.state.x - husk.position.x;
        const pz = player.state.z - husk.position.z;
        const plen = Math.hypot(px, pz) || 0.001;
        player.state.vx += (px / plen) * 3;
        player.state.vz += (pz / plen) * 3;

        blightProgress += 2;
        hud.updateBlightProgress((blightProgress / WORLD.radius) * 100);

        entry.cooldown = 2;
      }
    } else {
      if (entry.cooldown !== undefined) entry.cooldown -= dt;
    }

    // Move husk toward its target.
    updateHusk(husk, world, target, dt);

    // Check: reached a plant? Eat it over 2 seconds.
    const hx = Math.round(husk.position.x);
    const hz = Math.round(husk.position.z);
    const top = world.topAt(hx, hz);
    if (top >= 0) {
      for (let y = top; y <= top + 3; y += 1) {
        const id = world.get(hx, y, hz);
        if (id >= PLANT_1 && id <= PLANT_4 || id === SUNFRUIT) {
          if (!entry.eating) {
            entry.eating = { y, duration: 0 };
          }
          break;
        }
      }
    }

    if (entry.eating) {
      entry.eating.duration += dt;
      if (entry.eating.duration >= 2) {
        const y = entry.eating.y;
        if (world.get(hx, y, hz) === SUNFRUIT) {
          world.set(hx, y, hz, BLAIRD);
        } else if (world.get(hx, y, hz) >= PLANT_1 && world.get(hx, y, hz) <= PLANT_4) {
          world.set(hx, y, hz, BLAIRD);
        }
        blightProgress += 4;
        hud.updateBlightProgress((blightProgress / WORLD.radius) * 100);
        rebuildIslandMesh();
        entry.eating = null;
        entry.target = findHuskTarget();
      }
    }
  }
}

function spawnHusk() {
  // Spawn at a random island-edge cell.
  const edge = () => {
    const angle = Math.random() * Math.PI * 2;
    const dist = WORLD.radius * (0.85 + Math.random() * 0.12);
    const x = Math.round(world.center.x + Math.cos(angle) * dist);
    const z = Math.round(world.center.z + Math.sin(angle) * dist);
    const top = world.topAt(x, z);
    if (top >= 0) return { x, z, top };
    return null;
  };

  let pos = edge();
  let attempts = 0;
  while (!pos && attempts < 50) {
    pos = edge();
    attempts += 1;
  }
  if (!pos) return;

  const husk = createHusk();
  husk.position.set(pos.x + 0.5, pos.top + 1, pos.z + 0.5);
  scene.add(husk);

  husks.push({
    husk,
    target: findHuskTarget(),
    cooldown: 0,
    eating: null,
  });
}

function findHuskTarget() {
  // Find nearest plant (PLANT_1..PLANT_4 or SUNFRUIT). Walk toward it.
  // Use the last husk in the list as the reference; if none, use player.
  const reference = husks.length > 0 ? husks[husks.length - 1].husk.position : player.state;
  let best = null;
  let bestDist = Infinity;

  for (let x = 0; x < world.sx; x += 1) {
    for (let z = 0; z < world.sz; z += 1) {
      const top = world.topAt(x, z);
      if (top < 0) continue;
      for (let y = top; y <= top + 4; y += 1) {
        const id = world.get(x, y, z);
        if ((id >= PLANT_1 && id <= PLANT_4) || id === SUNFRUIT) {
          const dist = Math.hypot(x + 0.5 - reference.x, z + 0.5 - reference.z);
          if (dist < bestDist) {
            bestDist = dist;
            best = { x: x + 0.5, z: z + 0.5 };
          }
        }
      }
    }
  }

  if (best) return best;

  // No plant: walk toward the player.
  return { x: player.state.x, z: player.state.z };
}

function updateBlight(dt) {
  if (mode !== 'play') return;
  blightAccumulator += dt;
  while (blightAccumulator >= BLIGHT_INTERVAL) {
    if (blightProgress < WORLD.radius) {
      blightProgress += 1;
      if (blightProgress / WORLD.radius >= 0.5 && !blightWarned50) {
        blightWarned50 = true;
        hud.setMessage('Blight advancing: 50%');
      }
      if (blightProgress / WORLD.radius >= 0.8 && !blightWarned80) {
        blightWarned80 = true;
        hud.setMessage('Blight advancing: 80%');
      }
      applyBlightFront();
    }
    blightAccumulator -= BLIGHT_INTERVAL;
  }
}

function applyBlightFront() {
  const centerX = world.center.x;
  const centerZ = world.center.z;
  const target = blightProgress;
  for (let x = 0; x < world.sx; x += 1) {
    for (let z = 0; z < world.sz; z += 1) {
      const dx = x - centerX;
      const dz = z - centerZ;
      const distance = Math.hypot(dx, dz);
      if (distance > target - 1.5 && distance <= target + 0.5) {
        const top = world.topAt(x, z);
        if (top < 0) continue;
        for (let y = top; y >= 1; y -= 1) {
          const id = world.get(x, y, z);
          if (id !== AIR && id !== GRASS && id !== DIRT) {
            world.set(x, y, z, BLAIRD);
            break;
          }
        }
      }
    }
  }
  rebuildIslandMesh();
}

function checkShrineInteraction() {
  if (!shrineActive) return;
  const eye = player.eye();
  const dx = eye.x - shrineX;
  const dz = eye.z - shrineZ;
  const distance = Math.hypot(dx, dz);
  if (distance < 2.5 && eye.y > shrineY && eye.y < shrineY + 2) {
    sunfruitScore += 1;
    hud.updateSunfruitScore(sunfruitScore);
    sound.harvestFruit();
    shrineActive = false;
    hud.setMessage('Shrine reached!');
    checkWin();
  }
}

function checkWin() {
  if (sunfruitScore >= SUNFRUIT_TARGET) {
    setMode('win');
    hud.showWinScreen('The garden reaches the sun', `Final time: ${Math.round(accumulator)}s`);
  }
}

function checkLose(reason) {
  setMode('lose');
  hud.showLoseScreen(
    reason === 'blight'
      ? 'The blight has consumed the island'
      : 'You fell off the island'
  );
}

function restartWorld() {
  world = createWorld(world.seed);
  scene.remove(island);
  island.geometry.dispose();
  island.material.dispose();
  island.geometry = buildIslandMesh(world).geometry;
  island.material = new THREE.MeshLambertMaterial({ vertexColors: true });
  island.geometry.computeBoundingSphere();
  scene.add(island);

  sunfruitScore = 0;
  blightProgress = 0;
  blightAccumulator = 0;
  growthAccumulator = 0;
  blightWarned50 = false;
  blightWarned80 = false;
  husks = [];
  huskSpawnAccumulator = 0;
  shrineActive = false;
  shrineX = 0;
  shrineY = 0;
  shrineZ = 0;
  hud.updateSunfruitScore(0);
  hud.updateBlightProgress(0);
  player.respawn();
  hud.setHotbar(HOTBAR, selected);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.25);
  last = now;

  if (mode === 'title') {
    orbit += dt * 0.09;
    setFov(TITLE_FOV);
    const target = [world.center.x + 0.5, 14, world.center.z + 0.5];
    const angle = orbit;
    camera.position.set(
      target[0] + Math.cos(angle) * 46,
      target[1] + 18 + Math.sin(angle * 0.6) * 2.5,
      target[2] + Math.sin(angle) * 46,
    );
    camera.lookAt(target[0], target[1], target[2]);
    highlight.visible = false;
  } else if (shot === 'title' && window.__shotReady) {
    renderer.render(scene, camera);
    return;
  } else if (mode === 'title') {
    orbit += dt * 0.09;
    setFov(TITLE_FOV);
    const target = [world.center.x + 0.5, 14, world.center.z + 0.5];
    const angle = orbit;
    camera.position.set(
      target[0] + Math.cos(angle) * 46,
      target[1] + 18 + Math.sin(angle * 0.6) * 2.5,
      target[2] + Math.sin(angle) * 46,
    );
    camera.lookAt(target[0], target[1], target[2]);
    highlight.visible = false;
  } else if (mode === 'play') {
    setFov(PLAY_FOV);
    accumulator += dt;
    while (accumulator >= STEP) {
      player.update(STEP);
      updateFootsteps(STEP);
      updateGrowth(STEP);
      updateHusks(STEP);
      updateBlight(STEP);
      checkShrineInteraction();
      hud.updateBlightProgress((blightProgress / WORLD.radius) * 100);
      accumulator -= STEP;
    }
    player.applyToCamera(camera);
    updateHighlight();
    if (player.model) {
      player.model.position.set(player.state.x, player.state.y, player.state.z);
      player.model.rotation.y = player.state.yaw;
    }
  }

  clouds.position.x = (clouds.position.x + 0.04) % 280 - 140;
  clouds.position.z = (clouds.position.z + 0.02) % 280 - 140;
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
}

// ---- entry point --------------------------------------------------------------------------------

if (shot) {
  setupShots();
  sound.titleMelody();
} else {
  hud.showTitle();
  sound.titleMelody();
  hud.onRestart(restartWorld);
  requestAnimationFrame(frame);
}

// VINEWARD's boot and one loop: title orbit, first-person play, pause, and the mining/building
// layer on top. The world is a voxel grid; a ray from the camera finds the targeted block, a thin
// wireframe shows it, and clicks break or place against the face that was hit.
//
// ?seed=N fixes the world. ?shot=cover|grow|build|shrine (with &seed=7) stages a scene and paints
// it twice for a screenshot, setting window.__shotReady when the frame is ready.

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
  createSkyDome,
} from './render.js';
import { createCharacter } from './character.js';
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
scene.fog = new THREE.Fog(0x9fd9c9, 55, 190);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 500);
camera.rotation.order = 'YXZ';

const sky = createSkyDome();
scene.add(sky);

const clouds = createClouds();
scene.add(clouds);

const highlight = createBlockHighlight();
scene.add(highlight);

const sun = new THREE.DirectionalLight(0xffe6c0, 1.35);
sun.position.set(-38, 56, -72);
scene.add(sun);
scene.add(AMBIENT);

// ---- mutable state: these must be `let` because restart reassigns them ----------------------

let world = createWorld(seed);
const island = buildIslandMesh(world);
scene.add(island);

const player = createPlayer(world, canvas);

const HOTBAR = [
  { name: 'Grass', block: GRASS, color: '#5f9e4a', count: 24 },
  { name: 'Dirt', block: DIRT, color: '#8a5b34', count: 24 },
  { name: 'Stone', block: STONE, color: '#6d7b7f', count: 24 },
  { name: 'Wood', block: BARK, color: '#6a4528', count: 16 },
  { name: 'Leaf', block: LEAVES, color: '#3f7f3a', count: 16 },
  { name: 'Seed', block: SEED, color: '#b08a3a', count: 12 },
];

let selected = 0;
let sunfruitScore = 0;
let blightProgress = 0;
let blightAccumulator = 0;
let growthAccumulator = 0;
let blightWarned50 = false;
let blightWarned80 = false;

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

function setupShots() {
  // Shot mode: hide the title, show the game HUD, and rebuild the world from the fixed seed.
  hud.hideTitle();
  hud.showGame();
  hud.hidePause();

  world = createWorld(seed);

  // ---- stage the world with the requested shot's mutations ---------------------------------

  if (shot === 'cover') {
    stageCover();
  } else if (shot === 'grow') {
    stageGrow();
  } else if (shot === 'build') {
    stageBuild();
  } else if (shot === 'shrine') {
    stageShrine();
  }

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

  if (shot === 'cover') {
    // Camera pulled back and elevated; whole island in frame; gardener stands large in the
    // foreground on a vine tower at the island edge, back to the camera.
    const center = world.center;
    const edgeX = Math.round(center.x + WORLD.radius * 0.78);
    const edgeZ = Math.round(center.z + WORLD.radius * 0.78);
    const edgeTop = world.topAt(edgeX, edgeZ);
    if (edgeTop >= 0) {
      // A vine tower under the gardener so it stands tall at the edge.
      for (let dy = 0; dy <= 4; dy += 1) {
        world.set(edgeX, edgeTop + dy, edgeZ, PLANT_3);
      }
      world.set(edgeX, edgeTop + 4, edgeZ, PLANT_4);
    }
    gardener.position.set(edgeX + 0.5, (edgeTop >= 0 ? edgeTop + 4.4 : 12), edgeZ + 0.5);
    gardener.rotation.y = Math.PI;

    camera.position.set(center.x + 8, center.y + 34, center.z + 62);
    camera.lookAt(center.x, center.y + 4, center.z);
    camera.fov = 38;
    camera.updateProjectionMatrix();
    currentFov = 38;

    // HUD staged: Sunfruit 3, Blight 70%.
    sunfruitScore = 3;
    blightProgress = Math.round(WORLD.radius * 0.7);
    hud.updateSunfruitScore(sunfruitScore);
    hud.updateBlightProgress((blightProgress / WORLD.radius) * 100);
  } else if (shot === 'grow') {
    // Character stands beside a neat row of the 4 growth stages on grass.
    const center = world.center;
    for (let i = 0; i < 4; i += 1) {
      const x = Math.round(center.x - 14 + i * 9);
      const z = Math.round(center.z);
      const top = world.topAt(x, z);
      if (top < 0) continue;
      world.set(x, top, z, PLANT_STAGES[i]);
      if (i === 3) {
        world.set(x, top + 1, z, SUNFRUIT_ID);
      }
    }

    gardener.position.set(center.x - 22, world.topAt(Math.round(center.x - 22), Math.round(center.z)) + 1.2, center.z + 0.5);
    gardener.rotation.y = 0;

    camera.position.set(center.x - 6, world.topAt(Math.round(center.x - 4), Math.round(center.z)) + 6.5, center.z + 18);
    camera.lookAt(center.x - 4, world.topAt(Math.round(center.x - 4), Math.round(center.z)) + 1.5, center.z);
    camera.fov = 46;
    camera.updateProjectionMatrix();
    currentFov = 46;

    hud.updateSunfruitScore(0);
    hud.updateBlightProgress(0);
  } else if (shot === 'build') {
    // Character seen from the side, mid-mining, with crack/particle effect on the block being mined.
    const center = world.center;
    const mineX = Math.round(center.x + 3);
    const mineZ = Math.round(center.z + 3);
    const mineTop = world.topAt(mineX, mineZ);
    if (mineTop >= 0) {
      world.set(mineX, mineTop, mineZ, DIRT);
      // A crack/particle cue: leave a small air pocket beside the mined block.
      world.set(mineX + 1, mineTop - 1, mineZ, AIR);
    }

    gardener.position.set(mineX - 1.5, mineTop + 1.2, mineZ + 0.5);
    gardener.rotation.y = -Math.PI / 2;
    poseMining(gardener);

    camera.position.set(mineX - 6, mineTop + 4.5, mineZ + 8);
    camera.lookAt(mineX + 0.5, mineTop + 1, mineZ + 0.5);
    camera.fov = 52;
    camera.updateProjectionMatrix();
    currentFov = 52;

    selected = 1;
    hud.setHotbar(HOTBAR, selected);
    hud.updateSunfruitScore(2);
    hud.updateBlightProgress(0);
  } else if (shot === 'shrine') {
    // Low camera looking slightly up; gardener stands before the glowing Sun Shrine.
    const center = world.center;
    const dist = 16;
    const angle = 0;
    shrineX = Math.round(center.x + Math.cos(angle) * dist);
    shrineZ = Math.round(center.z + Math.sin(angle) * dist);
    const shrineBaseTop = world.topAt(shrineX, shrineZ);
    shrineY = shrineBaseTop >= 0 ? shrineBaseTop + 16 : 16;

    // Shrine platform.
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (let dy = 0; dy <= 2; dy += 1) {
          world.set(shrineX + dx, shrineY + dy, shrineZ + dz, SUNFRUIT_ID);
        }
      }
    }
    // Central pillar.
    for (let dy = 0; dy <= 8; dy += 1) {
      world.set(shrineX, shrineY + 3 + dy, shrineZ, BARK);
    }
    // Glowing top.
    world.set(shrineX, shrineY + 11, shrineZ, SUNFRUIT_ID);

    shrineActive = true;

    gardener.position.set(shrineX + 2.5, shrineY + 1.2, shrineZ + 0.5);
    gardener.rotation.y = 0;

    camera.position.set(shrineX - 2, shrineY + 10, shrineZ - 8);
    camera.lookAt(shrineX + 0.5, shrineY + 2, shrineZ + 0.5);
    camera.fov = 44;
    camera.updateProjectionMatrix();
    currentFov = 44;

    hud.updateSunfruitScore(1);
    hud.updateBlightProgress(0);
  }

  // ---- render twice for a clean screenshot -----------------------------------------------

  renderer.render(scene, camera);
  requestAnimationFrame(() => {
    renderer.render(scene, camera);
    window.__shotReady = true;
  });
}

// ---- shot-specific staging helpers ------------------------------------------------------------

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
  // Nothing extra; the row is built above.
}

function stageBuild() {
  const center = world.center;
  // Clear a small pit in front of the character so the mined block reads.
  const pitX = Math.round(center.x + 3);
  const pitZ = Math.round(center.z + 3);
  const pitTop = world.topAt(pitX, pitZ);
  if (pitTop >= 0) {
    world.set(pitX, pitTop, pitZ, AIR);
    world.set(pitX + 1, pitTop - 1, pitZ, AIR);
  }
}

function stageShrine() {
  // Shrine is built above in the generic path; nothing extra needed here.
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

function rebuildIsland() {
  scene.remove(island);
  island.geometry.dispose();
  island.material.dispose();
  island.geometry = buildIslandMesh(world).geometry;
  island.material = new THREE.MeshLambertMaterial({ vertexColors: true });
  island.geometry.setAttribute('position', buildIslandMesh(world).geometry.getAttribute('position'));
  island.geometry.setAttribute('color', buildIslandMesh(world).geometry.getAttribute('color'));
  island.geometry.setAttribute('normal', buildIslandMesh(world).geometry.getAttribute('normal'));
  island.geometry.computeBoundingSphere();
  scene.add(island);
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
  if (event.button === 0) breakBlock();
  if (event.button === 2) placeBlock();
});

window.addEventListener('keydown', (event) => {
  if (mode !== 'play') return;
  if (/^Digit[1-6]$/.test(event.code)) {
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
  } else if (mode === 'play') {
    setFov(PLAY_FOV);
    accumulator += dt;
    while (accumulator >= STEP) {
      player.update(STEP);
      updateFootsteps(STEP);
      updateGrowth(STEP);
      updateBlight(STEP);
      checkShrineInteraction();
      hud.updateBlightProgress((blightProgress / WORLD.radius) * 100);
      accumulator -= STEP;
    }
    player.applyToCamera(camera);
    updateHighlight();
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

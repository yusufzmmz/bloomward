// VINEWARD — main.js, written from the ground up in this recorded session.
//
// Role in VINEWARD: this file is the stage manager. It builds the renderer and lights, owns the run
// state (Sunfruit count, Blight front, shrine platform), wires the keyboard/mouse layer, and stages
// the four judged frames. The island itself comes from world.js, the mesh from render.js, movement
// from player.js and every readout from hud.js; main.js only decides what happens and when.
//
// Loop: plant a seed -> four growth stages -> harvest Sunfruit -> gather five -> climb the vine
// stair to the floating shrine -> stand on its gold 3x3 to hold it. The Blight advances on a timer
// and ends the run at 100%. Pressing ?shot=... skips the loop and paints one staged frame instead.

import * as THREE from '../vendor/three.module.min.js';
import {
  AIR,
  BARK,
  BLAIRD,
  DIRT,
  GRASS,
  LEAVES,
  PLANT_1,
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
import { createCharacter, poseNeutral } from './character.js';
import { createBull, createDragon, createWolf, poseRampage } from './creatures.js';
import { createPlayer } from './player.js';
import { createHud } from './hud.js';
import { createSound } from './sound.js';
import {
  advanceAllPlants,
  harvestSunfruit,
  PLANT_STAGES,
  SUNFRUIT_ID,
} from './growth.js';

// ---- tuning -------------------------------------------------------------------------------------

const FIXED_STEP = 1 / 60;
const TITLE_FOV = 52;
const PLAY_FOV = 72;
const SUNFRUIT_TARGET = 5;
const SHRINE = { x: 26, z: 24 };
const SHRINE_LIFT = 11;
const GROWTH_SECONDS = 10;
const BLIGHT_SECONDS = 11;
const BLIGHT_MAX = WORLD.radius;
const NIGHT_TOP = 0x1a1a3e;
const NIGHT_HORIZON = 0x241f4e;
const NIGHT_FOG = 0x2a2356;

// The six slots the page's hotbar hint advertises (1-6 / wheel).
const HOTBAR = [
  { name: 'Grass', block: GRASS, color: '#5f9e4a', count: 20 },
  { name: 'Dirt', block: DIRT, color: '#8a5b34', count: 20 },
  { name: 'Stone', block: STONE, color: '#6d7b7f', count: 16 },
  { name: 'Wood', block: BARK, color: '#6a4528', count: 12 },
  { name: 'Leaf', block: LEAVES, color: '#3f7f3a', count: 8 },
  { name: 'Seed', block: SEED, color: '#d8b24a', count: 8 },
];
const HOTBAR_START = HOTBAR.map((item) => item.count);

// ---- page shell ---------------------------------------------------------------------------------

const canvas = document.getElementById('game');
const params = new URLSearchParams(window.location.search);
const requestedShot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam)
  ? seedParam
  : Math.floor(Math.random() * 0xffffffff);

const hud = createHud();
const sound = createSound();

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(PLAY_FOV, window.innerWidth / window.innerHeight, 0.1, 520);
camera.rotation.order = 'YXZ';

const sea = createSea();
const sky = createSkyDome();
const clouds = createClouds();
const highlight = createBlockHighlight();
scene.add(sea, sky, clouds, highlight);

const ambient = new THREE.AmbientLight(0x9fe0d0, 0.55);
const sun = new THREE.DirectionalLight(0xfff2dc, 1.3);
sun.position.set(-38, 58, -70);
scene.add(ambient, sun);

// A cool, high moon key for the three night frames.
function nightfall() {
  setSky(NIGHT_TOP, NIGHT_HORIZON);
  setSkyBand(NIGHT_FOG);
  scene.background = null;
  scene.fog = new THREE.Fog(NIGHT_FOG, 45, 170);
  sun.color.set(0x9fb2ff);
  sun.intensity = 0.5;
  sun.position.set(-34, 62, -58);
  ambient.color.set(0xa9c4ff);
  ambient.intensity = 0.72;
}

// Warm midday for the together frame and live play.
function daylight() {
  setSky(0x2f7fd0, 0xcfeaf5);
  setSkyBand(0xffd9a0);
  scene.background = null;
  scene.fog = new THREE.Fog(0xbfe8d8, 60, 210);
  sun.color.set(0xfff2dc);
  sun.intensity = 1.3;
  sun.position.set(-38, 58, -70);
  ambient.color.set(0x9fe0d0);
  ambient.intensity = 0.55;
}

// ---- run state -----------------------------------------------------------------------------------

const run = {
  seed,
  world: null,
  island: null,
  selection: 0,
  score: 0,
  blight: 0,
  blightClock: 0,
  growthClock: 0,
  clock: 0,
  warned50: false,
  warned80: false,
  shrine: null,
  over: false,
};

let mode = 'title';
let orbit = 0.7;
let accumulator = 0;
let lastFrame = performance.now();
let currentFov = TITLE_FOV;
let stepTimer = 0;
let islandDirty = false;

// A stable facade so a restarted world can be swapped underneath the same player object.
const worldForPlayer = {
  get spawn() {
    return run.world.spawn;
  },
  isSolid: (x, y, z) => run.world.isSolid(x, y, z),
  topAt: (x, z) => run.world.topAt(x, z),
};

run.world = createWorld(seed);
installIsland();
const player = createPlayer(worldForPlayer, canvas);
const puffs = [];

// ---- island / render helpers ---------------------------------------------------------------------

function disposeIsland(mesh) {
  if (!mesh) return;
  scene.remove(mesh);
  mesh.geometry?.dispose?.();
  if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose?.());
  else mesh.material?.dispose?.();
}

function installIsland() {
  disposeIsland(run.island);
  run.island = buildIslandMesh(run.world);
  scene.add(run.island);
}

function markDirty() {
  islandDirty = true;
}

function flushIsland() {
  if (!islandDirty) return;
  islandDirty = false;
  const mesh = buildIslandMesh(run.world);
  disposeIsland(run.island);
  run.island = mesh;
  scene.add(mesh);
}

// A quick six-fleck burst for harvests and placed blocks. Cheap boxes, one material per puff.
function spawnPuff(x, y, z, color) {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
  const geometry = new THREE.BoxGeometry(0.15, 0.15, 0.15);
  const group = new THREE.Group();
  for (let i = 0; i < 6; i += 1) {
    const fleck = new THREE.Mesh(geometry, material);
    fleck.position.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.3) * 0.5, (Math.random() - 0.5) * 0.5);
    group.add(fleck);
  }
  group.position.set(x + 0.5, y + 0.5, z + 0.5);
  scene.add(group);
  puffs.push({ group, geometry, material, life: 0.65, rise: 1.4 });
}

function updatePuffs(dt) {
  for (let i = puffs.length - 1; i >= 0; i -= 1) {
    const puff = puffs[i];
    puff.life -= dt;
    puff.group.position.y += puff.rise * dt;
    puff.material.opacity = Math.max(0, puff.life / 0.65) * 0.9;
    if (puff.life <= 0) {
      scene.remove(puff.group);
      puff.geometry.dispose();
      puff.material.dispose();
      puffs.splice(i, 1);
    }
  }
}

// ---- HUD helpers ---------------------------------------------------------------------------------

function paintStakes(score = run.score, percent = (run.blight / BLIGHT_MAX) * 100) {
  hud.updateSunfruitScore(`${Math.min(score, SUNFRUIT_TARGET)}/${SUNFRUIT_TARGET}`);
  hud.updateBlightProgress(Math.min(100, Math.max(0, percent)));
}

function refreshHotbar() {
  hud.setHotbar(HOTBAR, run.selection);
}

function refreshObjective() {
  if (run.score >= SUNFRUIT_TARGET) {
    hud.showShotObjective('OBJECTIVE — Sunfruit 5/5\nClimb the vine stair · stand on the gold shrine');
  } else {
    hud.showShotObjective(
      `OBJECTIVE — Sunfruit ${run.score}/${SUNFRUIT_TARGET}\nPlant a seed · wait four stages · harvest`,
    );
  }
}

function selectSlot(index) {
  run.selection = ((index % HOTBAR.length) + HOTBAR.length) % HOTBAR.length;
  refreshHotbar();
}

// ---- the floating shrine -------------------------------------------------------------------------

// Raises the shrine over a fixed (26, 24) and lays a vine stair up to it. The gold 3x3 is the win
// trigger; the stair is walkable one block at a time because the player can step up a single voxel.
function raiseShrine() {
  const world = run.world;
  const surfY = world.topAt(SHRINE.x, SHRINE.z);
  if (surfY < 0) {
    run.shrine = null;
    return;
  }
  // Height is read from the ground at the stair's foot, so the whole climb stays walkable even
  // when the terrain rolls: the platform always floats eleven blocks over that entry.
  const entryZ = SHRINE.z + 12;
  let entryY = -1;
  for (let x = SHRINE.x - 1; x <= SHRINE.x + 1; x += 1) {
    entryY = Math.max(entryY, world.topAt(x, entryZ));
  }
  if (entryY < 0) {
    run.shrine = null;
    return;
  }
  const platformY = entryY + SHRINE_LIFT;

  // Stair: z 35 -> 26, one block of vine per step, ending one level below the platform. Each
  // column is cut open at its step height so a hill cannot bury the climb.
  for (let z = entryZ - 1; z >= SHRINE.z + 2; z -= 1) {
    const stepY = entryY + (entryZ - z);
    for (let x = SHRINE.x - 1; x <= SHRINE.x + 1; x += 1) {
      // Clear from the tread upward, cutting through any hill the stair crosses.
      for (let y = stepY; y <= platformY + 4; y += 1) world.set(x, y, z, AIR);
      world.set(x, stepY, z, LEAVES);
    }
  }

  // Gold 3x3 platform, with the air pocket above it opened so the landing stays clear.
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let y = platformY; y <= platformY + 4; y += 1) {
        world.set(SHRINE.x + dx, y, SHRINE.z + dz, AIR);
      }
      world.set(SHRINE.x + dx, platformY, SHRINE.z + dz, SUNFRUIT);
    }
  }

  // Four bark posts frame the platform without touching its landing area.
  for (const [px, pz] of [
    [SHRINE.x - 2, SHRINE.z - 2],
    [SHRINE.x + 2, SHRINE.z - 2],
    [SHRINE.x - 2, SHRINE.z + 2],
    [SHRINE.x + 2, SHRINE.z + 2],
  ]) {
    for (let y = platformY; y <= platformY + 3; y += 1) world.set(px, y, pz, BARK);
  }

  run.shrine = { surfY: entryY, platformY, platformTop: platformY + 1 };
}

function isShrineGold(x, y, z) {
  if (!run.shrine) return false;
  const { platformY } = run.shrine;
  return (
    y === platformY &&
    x >= SHRINE.x - 1 &&
    x <= SHRINE.x + 1 &&
    z >= SHRINE.z - 1 &&
    z <= SHRINE.z + 1
  );
}

function standingOnShrine() {
  if (!run.shrine) return false;
  const state = player.state;
  return (
    state.x > SHRINE.x - 1.4 &&
    state.x < SHRINE.x + 1.4 &&
    state.z > SHRINE.z - 1.4 &&
    state.z < SHRINE.z + 1.4 &&
    Math.abs(state.y - run.shrine.platformTop) < 0.35
  );
}

// ---- run control ---------------------------------------------------------------------------------

function placePlayerAtSpawn() {
  const spawn = run.world.spawn;
  const state = player.state;
  state.x = spawn.x;
  state.y = spawn.y;
  state.z = spawn.z;
  state.vx = 0;
  state.vy = 0;
  state.vz = 0;
  state.yaw = spawn.yaw ?? 0;
  state.pitch = -0.08;
  state.onGround = true;
  state.bob = 0;
}

function clearEndScreens() {
  document.getElementById('win-screen')?.remove();
  document.getElementById('lose-screen')?.remove();
}

function startRun(nextSeed) {
  clearEndScreens();
  run.seed = nextSeed;
  run.world = createWorld(nextSeed);
  HOTBAR.forEach((item, index) => {
    item.count = HOTBAR_START[index];
  });
  run.selection = 0;
  run.score = 0;
  run.blight = 0;
  run.blightClock = 0;
  run.growthClock = 0;
  run.clock = 0;
  run.warned50 = false;
  run.warned80 = false;
  run.over = false;
  raiseShrine();
  installIsland();
  placePlayerAtSpawn();
  puffs.splice(0).forEach((puff) => {
    scene.remove(puff.group);
    puff.geometry.dispose();
    puff.material.dispose();
  });
  paintStakes(0, 0);
  refreshHotbar();
  refreshObjective();
  mode = 'play';
  accumulator = 0;
  lastFrame = performance.now();
  hud.hideTitle();
  hud.hidePause();
  hud.showGame();
  requestLock();
}

function finishRun(won) {
  if (run.over) return;
  run.over = true;
  highlight.visible = false;
  const objective = document.getElementById('shotObjective');
  if (objective) objective.style.display = 'none';
  if (won) {
    mode = 'win';
    hud.showWinScreen('The shrine is held — Sunfruit 5/5', Math.round(run.clock));
  } else {
    mode = 'lose';
    hud.showLoseScreen('The Blight has swallowed the island');
    // hud.js builds the lose card inside #hud, which it then hides; lift the card to the body so
    // the end state is actually visible.
    const card = document.getElementById('lose-screen');
    if (card) document.body.appendChild(card);
  }
  document.exitPointerLock?.();
}

function restartRun() {
  // Same seed, so the player's cached respawn point still lands on solid ground.
  startRun(run.seed);
}

function requestLock() {
  const pending = canvas.requestPointerLock?.();
  if (pending && typeof pending.catch === 'function') pending.catch(() => {});
}

// ---- input ---------------------------------------------------------------------------------------

function bindPlayInput() {
  hud.onStart(() => {
    sound.start();
    sound.titleMelody();
    startRun(run.seed);
  });

  hud.onResume(() => {
    sound.start();
    accumulator = 0;
    requestLock();
  });

  document.addEventListener('click', (event) => {
    if (event.target && event.target.id === 'restart-button') restartRun();
  });

  canvas.addEventListener('click', () => {
    if (mode === 'play' && document.pointerLockElement !== canvas) requestLock();
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener('mousedown', (event) => {
    if (mode !== 'play' || document.pointerLockElement !== canvas) return;
    if (event.button === 0) breakTargeted();
    if (event.button === 2) placeTargeted();
  });

  window.addEventListener('keydown', (event) => {
    if (mode !== 'play') return;
    if (/^Digit[1-6]$/.test(event.code)) {
      event.preventDefault();
      selectSlot(Number(event.code.slice(5)) - 1);
    }
    if (event.code === 'KeyE') harvestTargeted();
  });

  window.addEventListener(
    'wheel',
    (event) => {
      if (mode !== 'play' || event.deltaY === 0) return;
      event.preventDefault();
      selectSlot(run.selection + (event.deltaY > 0 ? 1 : -1));
    },
    { passive: false },
  );

  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    if (locked) {
      if (mode === 'play' || mode === 'paused') {
        mode = 'play';
        accumulator = 0;
        lastFrame = performance.now();
        hud.hidePause();
        hud.showGame();
      }
    } else if (mode === 'play') {
      mode = 'paused';
      hud.showPause();
    }
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });
}

// ---- actions -------------------------------------------------------------------------------------

function targeted() {
  return raycastVoxel(run.world, player.eye(), player.lookDirection(), player.reach);
}

function harvestTargeted() {
  if (mode !== 'play') return;
  const hit = targeted();
  if (hit) tryHarvest(hit);
}

function tryHarvest(hit) {
  const { x, y, z } = hit;
  if (run.world.get(x, y, z) !== SUNFRUIT_ID) return false;
  if (isShrineGold(x, y, z)) return false;
  if (!harvestSunfruit(run.world, x, y, z)) return false;
  // growth.js leaves GRASS behind; clear the pick instead so the mature plant stays and can fruit
  // again, and no stray grass cube floats above the vine.
  run.world.set(x, y, z, AIR);

  run.score = Math.min(SUNFRUIT_TARGET, run.score + 1);
  paintStakes();
  refreshObjective();
  sound.harvestFruit();
  spawnPuff(x, y, z, 0xffd06a);
  markDirty();
  if (run.score >= SUNFRUIT_TARGET) {
    hud.setMessage('Sunfruit 5/5 — climb the vine stair and hold the shrine', 4200);
  }
  return true;
}

function breakTargeted() {
  const hit = targeted();
  if (!hit) return;
  const id = run.world.get(hit.x, hit.y, hit.z);
  if (id === AIR) return;
  if (id === SUNFRUIT_ID) {
    if (isShrineGold(hit.x, hit.y, hit.z)) return;
    if (tryHarvest(hit)) return;
  }

  const slot = HOTBAR.find((item) => item.block === id);
  if (slot) slot.count += 1;
  run.world.set(hit.x, hit.y, hit.z, AIR);
  markDirty();
  refreshHotbar();
  sound.breakBlock();
  spawnPuff(hit.x, hit.y, hit.z, '#b8e88f');
}

function placeTargeted() {
  const hit = targeted();
  if (!hit) return;
  const slot = HOTBAR[run.selection];
  if (!slot || slot.count <= 0) return;

  if (slot.block === SEED) {
    // Sow on the aimed soil top: the cell directly above it must be open air.
    if (hit.ny !== 1) return;
    const soil = run.world.get(hit.x, hit.y, hit.z);
    if (soil !== GRASS && soil !== DIRT) return;
    if (run.world.get(hit.x, hit.y + 1, hit.z) !== AIR) return;
    run.world.set(hit.x, hit.y + 1, hit.z, PLANT_1);
    slot.count -= 1;
    markDirty();
    refreshHotbar();
    sound.placeBlock();
    spawnPuff(hit.x, hit.y + 1, hit.z, '#e8cf7a');
    return;
  }

  const x = hit.x + hit.nx;
  const y = hit.y + hit.ny;
  const z = hit.z + hit.nz;
  if (!run.world.inside(x, y, z) || run.world.isSolid(x, y, z)) return;
  if (player.intersectsBlock(x, y, z)) return;
  run.world.set(x, y, z, slot.block);
  slot.count -= 1;
  markDirty();
  refreshHotbar();
  sound.placeBlock();
}

// ---- simulation ----------------------------------------------------------------------------------

function growGardens() {
  advanceAllPlants(run.world);
  markDirty();
}

// Paint the current Blight radius as a ring of corrupted surface blocks. Plants on that ring are
// swallowed too, so the garden visibly loses ground as the clock runs.
function spreadBlight() {
  const world = run.world;
  run.blight = Math.min(BLIGHT_MAX + 1, run.blight + 1);
  const ring = run.blight;
  const { x: cx, z: cz } = world.center;

  for (let x = 0; x < world.sx; x += 1) {
    for (let z = 0; z < world.sz; z += 1) {
      const distance = Math.hypot(x - cx, z - cz);
      if (Math.abs(distance - ring) > 0.8) continue;
      const top = world.topAt(x, z);
      if (top < 0) continue;
      const id = world.get(x, top, z);
      if (id === AIR || id === BLAIRD || id === SUNFRUIT_ID) continue;
      world.set(x, top, z, BLAIRD);
      for (let k = 1; k <= 2; k += 1) {
        const above = world.get(x, top + k, z);
        if (above >= PLANT_1 && above <= PLANT_4) world.set(x, top + k, z, BLAIRD);
      }
    }
  }
  markDirty();
}

function updateBlightClock(dt) {
  run.blightClock += dt;
  while (run.blightClock >= BLIGHT_SECONDS) {
    run.blightClock -= BLIGHT_SECONDS;
    spreadBlight();
    const percent = (run.blight / BLIGHT_MAX) * 100;
    paintStakes();
    if (percent >= 50 && !run.warned50) {
      run.warned50 = true;
      hud.setMessage('The Blight is halfway across the island', 3200);
    }
    if (percent >= 80 && !run.warned80) {
      run.warned80 = true;
      hud.setMessage('The Blight is at your heels — reach the shrine', 3600);
    }
    if (run.blight >= BLIGHT_MAX) {
      finishRun(false);
      return;
    }
  }
}

function updateFootsteps(dt) {
  const state = player.state;
  if (state.onGround && Math.hypot(state.vx, state.vz) > 1) {
    stepTimer -= dt;
    if (stepTimer <= 0) {
      sound.footstep();
      stepTimer = 0.34;
    }
  } else {
    stepTimer = 0;
  }
}

function updateHighlight() {
  if (mode !== 'play') {
    highlight.visible = false;
    return;
  }
  const hit = targeted();
  if (!hit) {
    highlight.visible = false;
    return;
  }
  highlight.visible = true;
  highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
}

function simulate(dt) {
  run.clock += dt;

  run.growthClock += dt;
  while (run.growthClock >= GROWTH_SECONDS) {
    run.growthClock -= GROWTH_SECONDS;
    growGardens();
  }

  updateBlightClock(dt);
  if (run.over) return;

  if (run.score >= SUNFRUIT_TARGET && standingOnShrine()) {
    finishRun(true);
  }
}

// ---- shared staging tools ------------------------------------------------------------------------

function levelPad(x0, x1, z0, z1) {
  const world = run.world;
  const surfY = world.topAt(SHRINE.x, SHRINE.z);
  for (let x = x0; x <= x1; x += 1) {
    for (let z = z0; z <= z1; z += 1) {
      const top = world.topAt(x, z);
      if (top < 0) continue;
      // Clear everything above the pad, then either cut down to it or fill a dip up to it, so the
      // staged ground is one solid slab instead of floating grass over a hollow.
      for (let y = world.sy - 1; y > surfY; y -= 1) world.set(x, y, z, AIR);
      const bottom = Math.min(top, surfY);
      for (let y = surfY; y >= bottom; y -= 1) world.set(x, y, z, y === surfY ? GRASS : DIRT);
    }
  }
  return surfY;
}

function goldPlatform(cx, cz, y) {
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) {
      run.world.set(cx + dx, y, cz + dz, SUNFRUIT);
    }
  }
}

// Four stone columns, a roof ring and a low pediment: a small Roman pavilion around the gold 3x3.
// The interior stays open, so the staged hero is readable from a camera outside the ring.
function templeRing(cx, cz, baseY) {
  const world = run.world;
  const colTop = baseY + 5;
  for (const [px, pz] of [
    [cx - 3, cz - 3],
    [cx + 3, cz - 3],
    [cx - 3, cz + 3],
    [cx + 3, cz + 3],
  ]) {
    for (let y = baseY; y <= colTop; y += 1) world.set(px, y, pz, STONE);
  }

  const roofY = colTop + 1;
  for (let x = cx - 3; x <= cx + 3; x += 1) {
    for (let z = cz - 3; z <= cz + 3; z += 1) {
      if (x === cx - 3 || x === cx + 3 || z === cz - 3 || z === cz + 3) {
        world.set(x, roofY, z, STONE);
      }
    }
  }

  // Pediment on the camera-facing (south) face.
  const faceZ = cz - 3;
  for (let x = cx - 2; x <= cx + 2; x += 1) world.set(x, roofY + 1, faceZ, STONE);
  world.set(cx, roofY + 2, faceZ, STONE);
}

function plantColumn(cx, cz, baseY, height) {
  for (let i = 1; i <= height; i += 1) {
    run.world.set(cx, baseY + i, cz, PLANT_4);
  }
}

// Remove every leaf and bark cell inside a sphere around a point, so a staged actor keeps a clean
// silhouette. Returns how many cells were dropped.
function clearFoliage(cx, cy, cz, radius) {
  const world = run.world;
  const radiusSq = radius * radius;
  let removed = 0;
  for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x += 1) {
    for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y += 1) {
      for (let z = Math.floor(cz - radius); z <= Math.ceil(cz + radius); z += 1) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const dz = z + 0.5 - cz;
        if (dx * dx + dy * dy + dz * dz > radiusSq) continue;
        const id = world.get(x, y, z);
        if (id !== LEAVES && id !== BARK) continue;
        world.set(x, y, z, AIR);
        removed += 1;
      }
    }
  }
  return removed;
}

function diagonalStreak(position, length, thickness = 0.12) {
  const geometry = new THREE.BoxGeometry(thickness, thickness, length);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffa63d,
    emissive: 0xffa63d,
    emissiveIntensity: 1.15,
  });
  const streak = new THREE.Mesh(geometry, material);
  streak.position.copy(position);
  streak.rotation.set(Math.PI / 2 + 0.3, -Math.PI / 2, -0.7);
  scene.add(streak);
  return streak;
}

// Five thin amber meteors pinned 18 units down the camera axis, spread across the upper frame.
function meteorFan(offsets, distance = 18) {
  camera.updateMatrixWorld();
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);

  for (const [ox, oy] of offsets) {
    const position = camera.position
      .clone()
      .addScaledVector(forward, distance)
      .addScaledVector(right, ox)
      .addScaledVector(up, oy);
    diagonalStreak(position, 6, 0.12);
  }
}

function placeLegionary(x, y, z, yaw, scale = 1) {
  const legionary = createCharacter();
  legionary.position.set(x, y, z);
  legionary.rotation.y = yaw;
  legionary.scale.setScalar(scale);
  poseNeutral(legionary);
  scene.add(legionary);
  return legionary;
}

// A running stride: split legs, opposite arms, a forward lean and the cloak thrown back.
function poseRunner(legionary) {
  const part = (name) => legionary.getObjectByName(name);
  if (part('left-leg')) part('left-leg').rotation.x = -0.6;
  if (part('right-leg')) part('right-leg').rotation.x = 0.6;
  if (part('left-arm')) part('left-arm').rotation.x = 0.45;
  if (part('right-arm')) part('right-arm').rotation.x = -0.45;
  if (part('left-hand')) part('left-hand').rotation.x = 0.45;
  if (part('right-hand')) part('right-hand').rotation.x = -0.45;
  if (part('torso')) part('torso').rotation.x = -0.12;
  if (part('cloak')) part('cloak').rotation.x = 0.5;
}

// ---- staged frames -------------------------------------------------------------------------------

// cover: the title over a night island, with the gold shrine floating above it and meteors crossing.
function stageCover() {
  nightfall();
  const surfY = run.world.topAt(SHRINE.x, SHRINE.z);
  if (surfY >= 0) {
    const lift = surfY + SHRINE_LIFT;
    goldPlatform(SHRINE.x, SHRINE.z, lift);
    for (const [px, pz] of [
      [SHRINE.x - 3, SHRINE.z - 3],
      [SHRINE.x + 3, SHRINE.z - 3],
      [SHRINE.x - 3, SHRINE.z + 3],
      [SHRINE.x + 3, SHRINE.z + 3],
    ]) {
      for (let y = lift; y <= lift + 4; y += 1) run.world.set(px, y, pz, STONE);
    }
    for (let y = lift + 1; y <= lift + 4; y += 1) run.world.set(SHRINE.x, y, SHRINE.z, AIR);
  }

  const center = run.world.center;
  camera.position.set(center.x + 27, surfY + 15, center.z + 35);
  camera.lookAt(center.x - 1, surfY + 4, center.z);
  camera.fov = 52;
  camera.updateProjectionMatrix();

  meteorFan(
    [
      [-10, 7],
      [-5, 9.5],
      [0.5, 6.4],
      [5.5, 10],
      [10, 7.4],
      [2.5, 11],
    ],
    30,
  );

  const dragon = createDragon();
  dragon.position.set(center.x + 12, surfY + 19, center.z - 20);
  dragon.rotation.y = -0.7;
  dragon.rotation.z = 0.25;
  dragon.scale.setScalar(1.9);
  scene.add(dragon);

  paintStakes(0, 0);
  refreshHotbar();
  hud.showTitle();
}

// together: bright day, the hero standing on a vine tower beside the four-stage strip, a dark
// stone tower framing the other side.
function stageTogether() {
  daylight();
  const surfY = levelPad(12, 36, 14, 34);

  // Four-stage growth strip.
  for (let i = 0; i < PLANT_STAGES.length; i += 1) {
    run.world.set(24 + i * 2, surfY + 1, 30, PLANT_STAGES[i]);
  }
  run.world.set(30, surfY + 2, 30, SUNFRUIT_ID);

  // Vine tower with a small leaf landing; the hero stands on its crown.
  plantColumn(31, 28, surfY, 8);
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) {
      run.world.set(31 + dx, surfY + 9, 28 + dz, LEAVES);
    }
  }
  placeLegionary(31, surfY + 10, 28, Math.atan2(17 - 31, 43 - 28), 1.2);

  // The dark tower, built from stone with a bark cap.
  for (let y = surfY + 1; y <= surfY + 9; y += 1) {
    run.world.set(20, y, 31, STONE);
    run.world.set(21, y, 31, STONE);
  }
  run.world.set(20, surfY + 10, 31, BARK);
  run.world.set(21, surfY + 10, 31, BARK);

  camera.position.set(17, surfY + 12, 43);
  camera.lookAt(27, surfY + 5, 29);
  camera.fov = 62;
  camera.updateProjectionMatrix();

  const dragon = createDragon();
  dragon.position.set(30, surfY + 18, 8);
  dragon.rotation.y = 0.6;
  dragon.scale.setScalar(1.7);
  scene.add(dragon);

  paintStakes(2, 35);
  refreshHotbar();
  hud.showShotObjective('OBJECTIVE — Sunfruit 2/5\nGrow the strip · climb to the shrine');
}

// battle: night charge at the lens, with the wolf riding at the legionary's right shoulder.
function stageBattle() {
  nightfall();
  const surfY = levelPad(10, 38, 12, 36);

  const camX = 24;
  const camZ = 18;
  camera.position.set(camX, surfY + 2.2, camZ);
  camera.lookAt(camX, surfY + 2, camZ + 8);
  camera.fov = 52;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  const heroX = 23.4;
  const heroZ = 25.4;
  const yaw = Math.atan2(camX - heroX, camZ - heroZ);
  const hero = placeLegionary(heroX, surfY + 1, heroZ, yaw, 1.1);
  poseRunner(hero);

  // Right shoulder: the model faces +Z locally, so the world right is (cos yaw, -sin yaw). The wolf
  // runs at shoulder height so it reads as his right-shoulder companion, not a figure behind him.
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const wolf = createWolf();
  wolf.position.set(heroX + rightX * 1.15, surfY + 1.75, heroZ + rightZ * 1.15);
  wolf.rotation.y = Math.atan2(camX - wolf.position.x, camZ - wolf.position.z);
  wolf.rotation.z = -0.22;
  wolf.scale.setScalar(1.1);
  scene.add(wolf);

  // Blight edge along the east rim, visible behind the runners.
  for (let x = 36; x <= 37; x += 1) {
    for (let z = 18; z <= 32; z += 2) run.world.set(x, surfY, z, BLAIRD);
  }

  meteorFan(
    [
      [-9, 4],
      [-4.5, 6.4],
      [0, 5.2],
      [4.6, 7.2],
      [9.2, 4.4],
    ],
    18,
  );

  paintStakes(4, 79);
  refreshHotbar();
  hud.showShotObjective('OBJECTIVE — Sunfruit 4/5\nBlight 79% — the shrine or nothing');
}

// win: the legionary and the bull on the gold platform, temple ring around them, night.
function stageWin() {
  nightfall();
  const surfY = levelPad(18, 34, 16, 32);
  const platformY = surfY + 1;
  const platformTop = platformY + 1;

  goldPlatform(SHRINE.x, SHRINE.z, platformY);
  templeRing(SHRINE.x, SHRINE.z, surfY);

  // Hero on the gold, front to the lens. The lens is a fixed offset from his own position.
  const WIN_CAM = { left: 4, up: 6, back: 13, aim: 1, fov: 58 };
  const heroX = 25.2;
  const heroZ = 23.4;
  const hero = placeLegionary(heroX, platformTop, heroZ, Math.atan2(-WIN_CAM.left, -WIN_CAM.back), 1);

  const bull = createBull();
  bull.position.set(27.2, platformTop, 24.2);
  bull.rotation.y = Math.atan2(
    heroX - WIN_CAM.left - 27.2,
    heroZ - WIN_CAM.back - 24.2,
  );
  poseRampage(bull);
  bull.scale.setScalar(0.7);
  scene.add(bull);

  // Anchor the eye to the actor's own world position, never to a guessed point.
  const lx = hero.position.x;
  const ly = hero.position.y;
  const lz = hero.position.z;
  camera.position.set(lx - WIN_CAM.left, ly + WIN_CAM.up, lz - WIN_CAM.back);
  camera.lookAt(lx, ly + WIN_CAM.aim, lz);
  camera.fov = WIN_CAM.fov;
  camera.updateProjectionMatrix();

  // A nine-block clearing around the hero so nothing grows between the lens and the platform.
  clearFoliage(lx, ly, lz, 9);

  paintStakes(SUNFRUIT_TARGET, 0);
  refreshHotbar();
  hud.showWinScreen('The shrine is held — Sunfruit 5/5', 42);
}

function setupShots() {
  renderer.setPixelRatio(2);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  run.world = createWorld(seed);
  run.shrine = null;

  hud.hideTitle();
  hud.hidePause();
  hud.showGame();

  if (requestedShot === 'cover') stageCover();
  else if (requestedShot === 'together') stageTogether();
  else if (requestedShot === 'battle') stageBattle();
  else if (requestedShot === 'win') stageWin();
  else stageCover();

  installIsland();
  sky.position.copy(camera.position);

  renderer.render(scene, camera);
  renderer.render(scene, camera);
  window.requestAnimationFrame(() => {
    sky.position.copy(camera.position);
    renderer.render(scene, camera);
    window.__shotReady = true;
  });
}

// ---- frame loop ----------------------------------------------------------------------------------

function titleCamera(dt) {
  orbit += dt * 0.085;
  const center = run.world.center;
  camera.position.set(
    center.x + Math.cos(orbit) * 50,
    38 + Math.sin(orbit * 0.7) * 2.5,
    center.z + Math.sin(orbit) * 50,
  );
  camera.lookAt(center.x, 25, center.z);
}

function setFov(value) {
  if (value === currentFov) return;
  currentFov = value;
  camera.fov = value;
  camera.updateProjectionMatrix();
}

function frame(now) {
  window.requestAnimationFrame(frame);
  const dt = Math.min((now - lastFrame) / 1000, 0.25);
  lastFrame = now;

  if (mode === 'title') {
    setFov(TITLE_FOV);
    titleCamera(dt);
    highlight.visible = false;
    clouds.position.x = (clouds.position.x + 0.04) % 280 - 140;
    clouds.position.z = (clouds.position.z + 0.02) % 280 - 140;
  } else if (mode === 'play') {
    setFov(PLAY_FOV);
    accumulator += dt;
    let steps = 0;
    while (accumulator >= FIXED_STEP && steps < 6) {
      player.update(FIXED_STEP);
      updateFootsteps(FIXED_STEP);
      simulate(FIXED_STEP);
      accumulator -= FIXED_STEP;
      steps += 1;
      if (run.over) break;
    }
    if (run.over) {
      accumulator = 0;
    }
    player.applyToCamera(camera);
    updateHighlight();
    updatePuffs(dt);
    paintStakes();
    flushIsland();
  } else if (mode === 'paused') {
    updatePuffs(0);
  }

  sky.position.copy(camera.position);
  renderer.render(scene, camera);
}

// ---- boot ----------------------------------------------------------------------------------------

if (requestedShot) {
  setupShots();
} else {
  daylight();
  titleCamera(0);
  paintStakes(0, 0);
  refreshHotbar();
  bindPlayInput();
  hud.showTitle();
  window.requestAnimationFrame(frame);
}

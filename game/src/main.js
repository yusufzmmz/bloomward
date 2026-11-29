// VINEWARD's boot and one loop: title orbit, first-person play, pause, and the mining/building
// layer on top. The world is a voxel grid; a ray from the camera finds the targeted block, a thin
// wireframe shows it, and clicks break or place against the face that was hit.
//
// ?seed=N fixes the world. ?shot=start|play|end (with &seed=N) stages a scene and paints it twice
// for a screenshot, setting window.__shotReady when the frame is ready.

import * as THREE from '../vendor/three.module.min.js';
import {
  AIR,
  BARK,
  DIRT,
  GRASS,
  LEAVES,
  SEED,
  STONE,
  createWorld,
  raycastVoxel,
} from './world.js';
import { buildIslandMesh, createBlockHighlight, createSkyDome } from './render.js';
import { createPlayer } from './player.js';
import { createHud } from './hud.js';
import { createSound } from './sound.js';

const STEP = 1 / 60;
const TITLE_FOV = 55;
const PLAY_FOV = 70;

// WebAudio title-screen melody (a few notes, no external files)
const audioContext = new (window.AudioContext || window.webkitAudioContext)();
let titleMusicPlaying = false;
function playTitleNote(frequency, duration) {
  const oscillator = audioContext.createOscillator();
  const gainNode = audioContext.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  gainNode.gain.value = 0.1;
  oscillator.connect(gainNode);
  gainNode.connect(audioContext.destination);
  oscillator.start();
  setTimeout(() => { oscillator.stop(); }, duration);
}
function playTitleMelody() {
  if (titleMusicPlaying) return;
  titleMusicPlaying = true;
  // Simple ascending arpeggio for title screen
  playTitleNote(261, 200); // C4
  setTimeout(() => { playTitleNote(329, 200); }, 300); // E4
  setTimeout(() => { playTitleNote(392, 200); }, 600); // G4
  setTimeout(() => { playTitleNote(523, 400); }, 1000); // C5
  setTimeout(() => { titleMusicPlaying = false; }, 1400);
}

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

const world = createWorld(seed);
let island = buildIslandMesh(world);
scene.add(island);

const highlight = createBlockHighlight();
scene.add(highlight);

const sun = new THREE.DirectionalLight(0xffe6c0, 1.35);
sun.position.set(-38, 56, -72);
scene.add(sun);
scene.add(new THREE.AmbientLight(0x9fe0d0, 0.65));

const player = createPlayer(world, canvas);

const HOTBAR = [
  { name: 'Grass', block: GRASS, color: '#5f9e4a', count: 24 },
  { name: 'Dirt', block: DIRT, color: '#8a5b34', count: 24 },
  { name: 'Stone', block: STONE, color: '#6d7b7f', count: 24 },
  { name: 'Wood', block: BARK, color: '#6a4528', count: 16 },
  { name: 'Leaf', block: LEAVES, color: '#3f7f3a', count: 16 },
  { name: 'Seed', block: SEED, color: '#b08a3a', count: 12 },
];
// Simple particle system for break/harvest bursts
const PARTICLE_COUNT = 12;
const particleGeometries = {};
const particleMaterials = {};
function initParticles() {
  for (const color of ['#aaf08f', '#f5ffa9', '#ff6b6b', '#4ecdc4']) {
    const key = color;
    const geometry = new THREE.BufferGeometry();
    const vertices = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const sizes = new Float32Array(PARTICLE_COUNT);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const angle = (i / PARTICLE_COUNT) * Math.PI * 2;
      const velocity = 0.5 + Math.random() * 0.5;
      vertices[i * 3] = Math.cos(angle) * velocity;
      vertices[i * 3 + 1] = Math.random() * 0.5;
      vertices[i * 3 + 2] = Math.sin(angle) * velocity;
      const hue = parseInt(color.slice(1), 16) / 255;
      colors[i * 3] = hue; // simplified per-particle color
      colors[i * 3 + 1] = hue;
      colors[i * 3 + 2] = hue;
      sizes[i] = 0.1 + Math.random() * 0.2;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    const material = new THREE.PointsMaterial({ 
      vertexColors: true, 
      transparent: true, 
      opacity: 0.8,
      size: 0.15,
      blending: THREE.AdditiveBlending
    });
    particleGeometries[key] = geometry;
    particleMaterials[key] = material;
  }
}
initParticles();
let selected = 0;
let stepTimer = 0;
let sunfruitScore = 0;
let sunfruitMax = 5;
let blightProgress = 0; // 0 = no blight, increases toward island radius
let blightAccumulator = 0; // ticks since blight started spreading
const BLAIRD_RADIUS = WORLD.radius; // blight starts at edge and creeps inward
let shrineActive = false; // whether the sun shrine has been claimed
let shrineX = 0;
let shrineY = 0;
let shrineZ = 0;
let blightWarned50 = false;
let blightWarned80 = false;

hud.setHotbar(HOTBAR, selected);
hud.updateBlightProgress(0);

let mode = 'title';
let orbit = 0.65;
let accumulator = 0;
let last = performance.now();
let currentFov = TITLE_FOV;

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
  island = buildIslandMesh(world);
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
  // Emit particle burst on break
  emitParticleBurst(hit.x, hit.y, hit.z, '#aaf08f');
  rebuildIsland();
  hud.setHotbar(HOTBAR, selected);
  sound.breakBlock();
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
  rebuildIsland();
  hud.setHotbar(HOTBAR, selected);
  sound.placeBlock();
}

function beginPlay() {
  sound.start();
  hud.hideTitle();
  hud.showGame();
  setMode('play');
  accumulator = 0;
  // Place the Sun Shrine floating above the island, reachable by vine towers
  // Position it at distance ~15 from center, at height 30
  const shrineDist = 15;
  const shrineAngle = Math.random() * Math.PI * 2;
  shrineX = Math.round(world.center.x + Math.cos(shrineAngle) * shrineDist);
  shrineZ = Math.round(world.center.z + Math.sin(shrineAngle) * shrineDist);
  shrineY = world.topAt(shrineX, shrineZ) + 20; // float above terrain
  // Place shrine platform (3x3 glowstone-like area)
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dy = 0; dy <= 3; dy += 1) {
        world.set(shrineX + dx, shrineY + dy, shrineZ + dz, SUNFRUIT); // use sunfruit as glowing platform
      }
    }
  }
  // Add a central pillar of bark to the shrine
  for (let dy = 0; dy <= 10; dy += 1) {
    world.set(shrineX, shrineY + 4 + dy, shrineZ, BARK);
  }
  // Activate shrine for interaction
  shrineActive = true;
  
  canvas.requestPointerLock?.();
}

hud.onStart(beginPlay);
hud.onResume(() => {
  sound.start();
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
  // E key: harvest Sunfruit when targeted
  if (event.code === 'KeyE') {
    const hit = targetedBlock();
    if (hit && world.get(hit.x, hit.y, hit.z) === SUNFRUIT) {
      sunfruitScore += 1;
      hud.updateSunfruitScore(sunfruitScore);
      sound.harvestFruit();
      // Emit particle burst on harvest
      emitParticleBurst(hit.x, hit.y, hit.z, '#f5ffa9');
      world.set(hit.x, hit.y, hit.z, GRASS);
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

// Growth stage timer: advances plant stages every 20 seconds
function updateGrowth(dt) {
  if (mode !== 'play') return;
  growthAccumulator += dt;
  while (growthAccumulator >= GROWTH.stageDuration) {
    // Advance any plant stages found in the world
    for (let x = 0; x < world.sx; x += 1) {
      for (let z = 0; z < world.sz; z += 1) {
        const top = world.topAt(x, z);
        if (top < 0) continue;
        for (let y = top; y <= top + 4; y += 1) {
          const id = world.get(x, y, z);
          if (id >= PLANT_1 && id <= PLANT_4) {
            const newId = id + 1;
            world.set(x, y, z, newId);
            // If we just advanced to PLANT_4 (Canopy), try to grow Sunfruit
            if (newId === PLANT_4) {
              // Check position for sunfruit placement
              const skyY = y + 2;
              if (skyY > 0 && world.get(x, skyY, z) === AIR) {
                world.set(x, skyY, z, SUNFRUIT);
                showMessage('Sunfruit ready!');
              }
            }
          }
        }
      }
    }
    growthAccumulator -= GROWTH.stageDuration;
  }
}

// Emit a particle burst at given world position
function emitParticleBurst(x, y, z, colorHex) {
  const key = colorHex;
  if (!particleGeometries[key] || !particleMaterials[key]) return;
  const geometry = particleGeometries[key];
  const material = particleMaterials[key];
  // Clone and offset position
  const mesh = new THREE.Points(geometry, material);
  mesh.position.set(x, y, z);
  // Randomize particle start positions slightly
  const attrs = geometry.attributes;
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const offset = i * 3;
    mesh.geometry.attributes.position.array[offset] += (Math.random() - 0.5) * 0.1;
    mesh.geometry.attributes.position.array[offset + 1] += (Math.random() - 0.5) * 0.1;
    mesh.geometry.attributes.position.array[offset + 2] += (Math.random() - 0.5) * 0.1;
  }
  mesh.geometry.attributes.position.needsUpdate = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  // Remove after short duration
  setTimeout(() => { scene.remove(mesh); }, 200);
}

// On-screen messages (auto-remove after duration)
let messageTimer = 0;
let messageText = '';

function showMessage(text, duration = 2000) {
  hud.setMessage(text, duration);
}\n
// Blight: purple corruption that creeps inward one block every 30 seconds
function updateBlight(dt) {
  if (mode !== 'play') return;
  blightAccumulator += dt;
  while (blightAccumulator >= 30) {
    // Blight creeps one block inward: increase progress toward island radius
    blightProgress += 1;
    if (blightProgress >= BLAIRD_RADIUS) {
      blightProgress = BLAIRD_RADIUS; // cap at max
      // Blight has reached 100% - trigger lose condition
      checkLose('blight');
    }
    // Warn at 50% and 80%
    if (blightProgress >= BLAIRD_RADIUS * 0.5 && !blightWarned50) {
      blightWarned50 = true;
      showMessage('Blight advancing: 50%');
    }
    if (blightProgress >= BLAIRD_RADIUS * 0.8 && !blightWarned80) {
      blightWarned80 = true;
      showMessage('Blight advancing: 80%');
    }
    // Apply blight: crumble blocks at the current blight front
    applyBlightFront();
    blightAccumulator -= 30;
  }
}

function applyBlightFront() {
  // Crumble blocks at the current blight progress radius
  // For each column at (x, z) where distance from center corresponds to blightProgress,
  // crumble the topmost solid block
  const centerX = world.center.x;
  const centerZ = world.center.z;
  
  // Walk the world grid and find blocks at the blight front
  for (let x = 0; x < world.sx; x += 1) {
    for (let z = 0; z < world.sz; z += 1) {
      const dx = x - centerX;
      const dz = z - centerZ;
      const distance = Math.hypot(dx, dz);
      // Block is at blight front if distance is approximately blightProgress
      if (Math.abs(distance - blightProgress) < 1.5) {
        const top = world.topAt(x, z);
        if (top >= 0) {
          // Crumble from the top down - remove the top solid block
          for (let y = top; y >= 1; y -= 1) {
            const id = world.get(x, y, z);
            if (id !== AIR && id !== GRASS && id !== DIRT) {
              // Darken then crumble: replace with air
              world.set(x, y, z, AIR);
              break; // only crumble one block per column per spread
            }
          }
        }
      }
    }
  }
}

// Sun Shrine: a floating platform above the island, reachable by vine towers
function checkShrineInteraction() {
  if (!shrineActive) return;
  // Check if player is standing on the shrine
  const eye = player.eye();
  const shrineRadius = 2; // shrine is a 4x4 platform at shrine position
  const dx = eye.x - shrineX;
  const dz = eye.z - shrineZ;
  const distance = Math.hypot(dx, dz);
  if (distance < shrineRadius && eye.y > shrineY && eye.y < shrineY + 2) {
    // Player is on the shrine - grant one bonus Sunfruit and deactivate
    sunfruitScore += 1;
    hud.updateSunfruitScore(sunfruitScore);
    sound.harvestFruit();
    shrineActive = false; // once per game
    showMessage('Shrine reached!');
    // Check win condition after shrine bonus
    checkWin();
  }
}

// Win condition: collecting 5 Sunfruit shows win screen
function checkWin() {
  if (sunfruitScore >= sunfruitMax) {
    setMode('win');
    hud.showWinScreen(`The garden reaches the sun`, `Final time: ${Math.round(accumulator)}s`);
  }
}

// Lose condition: falling off island OR Blight reaching 100%
function checkLose(reason) {
  setMode('lose');
  hud.showLoseScreen(reason === 'blight' ? 'The blight has consumed the island' : 'You fell off the island');
}

// Restart the world fully
function restartWorld() {
  // Recreate the world with the same seed
  world = createWorld(world.seed);
  // Rebuild island mesh
  island = buildIslandMesh(world);
  scene.add(island);
  // Reset game state
  sunfruitScore = 0;
  blightProgress = 0;
  hud.updateSunfruitScore(0);
  hud.updateBlightProgress(0);
  shrineActive = false;
  // Reset player
  player.respawn();
  // Remove any existing sunfruit
  for (let x = 0; x < world.sx; x += 1) {
    for (let z = 0; z < world.sz; z += 1) {
      const y = world.topAt(x, z);
      if (y >= 0 && world.get(x, y, z) === SUNFRUIT) {
        world.set(x, y, z, GRASS);
      }
    }
  }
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
      hud.updateBlightProgress(blightProgress / BLAIRD_RADIUS * 100);
      accumulator -= STEP;
    }
    player.applyToCamera(camera);
    updateHighlight();
  }

  sky.position.copy(camera.position);
  renderer.render(scene, camera);
}

if (shot) {
  // Set up world for screenshot (same seed every time)
  world = createWorld(seed);
  let island = buildIslandMesh(world);
  scene.add(island);
  // Configure player for static shot
  player = createPlayer(world, canvas);
  
  // Handle different shot modes
  if (shot === 'cover') {
    // Dramatic low camera looking UP a mature vine tower
    setMode('title');
    hud.showTitle();
    playTitleMelody();
    // Advance all plants to max stage with Sunfruit
    for (let x = 0; x < world.sx; x += 1) {
      for (let z = 0; z < world.sz; z += 1) {
        const top = world.topAt(x, z);
        if (top < 0) continue;
        for (let y = top; y <= top + 4; y += 1) {
          world.set(x, y, z, PLANT_4); // Canopy
        }
        // Place Sunfruit above
        if (world.get(x, top + 2, z) !== SUNFRUIT) {
          world.set(x, top + 2, z, SUNFRUIT);
        }
      }
    }
    // Camera: low and looking up at center
    const center = world.center;
    camera.position.set(center.x, center.y + 8, center.z - 20);
    camera.lookAt(center.x + 0.5, center.y + 2, center.z + 0.5);
    // Add some plants near camera for foreground
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2;
      const dist = 8;
      const px = Math.round(center.x + Math.cos(angle) * dist);
      const pz = Math.round(center.z + Math.sin(angle) * dist);
      const pt = world.topAt(px, pz);
      if (pt >= 0) {
        world.set(px, pt + 1, pz, PLANT_3); // Vine
      }
    }
    // Blight ring at one edge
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
          for (let by = bt; by >= 1; by--) {
            world.set(bx, by, bz, BLAIRD); // Dark purple corruption
          }
        }
      }
    }
    // HUD should show SUNFRUIT 3/5
    sunfruitScore = 3;
    hud.updateSunfruitScore(sunfruitScore);
    // Blight progress at 70%
    blightProgress = Math.floor(WORLD.radius * 0.7);
    hud.updateBlightProgress(70);
    // Shrine active for display
    shrineActive = true;
    shrineX = center.x; shrineY = center.y + 30; shrineZ = center.z;
  } else if (shot === 'grow') {
    // 4 growth stages side by side
    setMode('title');
    hud.showTitle();
    playTitleMelody();
    const center = world.center;
    // Create a row of plants showing all 4 stages
    for (let i = 0; i < 4; i++) {
      const x = Math.round(center.x - 12 + i * 8);
      const z = Math.round(center.z);
      const top = world.topAt(x, z);
      if (top >= 0) {
        world.set(x, top, z, PLANT_1 + i); // Stages 1-4
        // Place Sunfruit on the last one
        if (i === 3) {
          world.set(x, top + 2, z, SUNFRUIT);
        }
      }
    }
    // Camera overview of the row
    camera.position.set(center.x - 20, center.y + 15, center.z + 20);
    camera.lookAt(center.x - 4, center.y + 2, center.z);
    // Disable blight for grow shot
    blightProgress = 0;
    hud.updateBlightProgress(0);
  } else if (shot === 'build') {
    // Mining/building mid-action with hotbar
    setMode('title');
    hud.showTitle();
    playTitleMelody();
    const center = world.center;
    // Simple island with some minable blocks around
    // Camera positioned for building/hotbar shot
    camera.position.set(center.x + 10, center.y + 12, center.z + 10);
    camera.lookAt(center.x + 0.5, center.y + 2, center.z + 0.5);
    // Place some blocks for mining demo
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        const wx = Math.round(center.x) + x;
        const wz = Math.round(center.z) + z;
        const wt = world.topAt(wx, wz);
        if (wt >= 0 && world.get(wx, wt, wz) === DIRT) {
          world.set(wx, wt, wz, AIR); // Open pit
        }
      }
    }
    // Show hotbar selected
    sunfruitScore = 2;
    hud.updateSunfruitScore(sunfruitScore);
    blightProgress = 0;
    hud.updateBlightProgress(0);
    shrineActive = false;
  } else if (shot === 'shrine') {
    // Player standing at the Sun Shrine
    setMode('title');
    hud.showTitle();
    playTitleMelody();
    const center = world.center;
    // Place shrine
    shrineX = Math.round(center.x + 15);
    shrineZ = Math.round(center.z);
    shrineY = world.topAt(shrineX, shrineZ) + 20;
    // Shrine platform
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (let dy = 0; dy <= 3; dy += 1) {
          world.set(shrineX + dx, shrineY + dy, shrineZ + dz, SUNFRUIT);
        }
      }
    }
    // Central pillar
    for (let dy = 0; dy <= 10; dy += 1) {
      world.set(shrineX, shrineY + 4 + dy, shrineZ, BARK);
    }
    shrineActive = true;
    // Player position on shrine
    player.x = shrineX + 0.5;
    player.y = shrineY + 1;
    player.z = shrineZ + 0.5;
    player.pitch = -0.2;
    // Camera at shrine
    camera.position.set(shrineX, shrineY + 15, shrineZ - 3);
    camera.lookAt(shrineX + 0.5, shrineY + 1, shrineZ + 0.5);
    // HUD shows SUNFRUIT count
    sunfruitScore = 1;
    hud.updateSunfruitScore(sunfruitScore);
    blightProgress = 0;
    hud.updateBlightProgress(0);
  } else {
    // Default: title screen
    setMode('title');
    hud.showTitle();
    playTitleMelody();
    const target = [world.center.x + 0.5, 14, world.center.z + 0.5];
    camera.position.set(target[0] + 46, target[1] + 18, target[2] + 46);
    camera.lookAt(target[0], target[1], target[2]);
  }
  
  // Render twice for screenshot consistency
  renderer.render(scene, camera);
  requestAnimationFrame(() => {
    renderer.render(scene, camera);
    window.__shotReady = true;
  });
} else {
  hud.showTitle();
  playTitleMelody();
  hud.onRestart(restartWorld);
  requestAnimationFrame(frame);
}

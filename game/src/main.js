// VINEWARD's boot and one loop. The title camera orbits the floating island; Start hands the camera
// to the player and captures the mouse. Physics runs in fixed 1/60 s steps, while the renderer paints
// whatever the current mode shows.
//
// ?seed=N fixes the island. Without it, the island is different on every visit.

import * as THREE from '../vendor/three.module.min.js';
import { createWorld } from './world.js';
import { buildIslandMesh, createSkyDome } from './render.js';
import { createPlayer } from './player.js';
import { createHud } from './hud.js';
import { createSound } from './sound.js';

const STEP = 1 / 60;
const TITLE_FOV = 55;
const PLAY_FOV = 70;

const canvas = document.getElementById('game');
const hud = createHud();
const sound = createSound();

const params = new URLSearchParams(window.location.search);
const parsedSeed = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(parsedSeed) ? parsedSeed : Math.floor(Math.random() * 4294967296);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x082426, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xa9e6d7, 55, 175);

const camera = new THREE.PerspectiveCamera(TITLE_FOV, window.innerWidth / window.innerHeight, 0.1, 500);
camera.rotation.order = 'YXZ';

const sky = createSkyDome();
scene.add(sky);

const world = createWorld(seed);
const island = buildIslandMesh(world);
scene.add(island);

const hemisphere = new THREE.HemisphereLight(0xc9fff0, 0x2e5c57, 1.35);
scene.add(hemisphere);
const dawn = new THREE.DirectionalLight(0xffe6c4, 1.65);
dawn.position.set(-46, 40, -80);
scene.add(dawn);
const ambient = new THREE.AmbientLight(0x8fe0cf, 0.28);
scene.add(ambient);

const player = createPlayer(world, canvas);

let mode = 'title';
let orbit = 0.45;
let accumulator = 0;
let last = performance.now();
let currentFov = TITLE_FOV;

function setFov(next) {
  if (currentFov === next) return;
  currentFov = next;
  camera.fov = next;
  camera.updateProjectionMatrix();
}

function beginPlay() {
  sound.start();
  hud.hideTitle();
  hud.showGame();
  mode = 'play';
  accumulator = 0;
  canvas.requestPointerLock?.();
}

hud.onStart(beginPlay);
hud.onResume(() => {
  sound.start();
  canvas.requestPointerLock?.();
});

// Pointer lock is the whole mouse-look contract: locked means play, lost means pause.
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) {
    hud.hideTitle();
    hud.hidePause();
    hud.showGame();
    mode = 'play';
    accumulator = 0;
  } else if (mode === 'play') {
    mode = 'paused';
    hud.showPause();
  }
});

// If a browser refuses the first capture, a click on the world asks again.
canvas.addEventListener('click', () => {
  if (mode === 'play' && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  if (mode === 'title') {
    // A slow, breathing orbit that sometimes shows the underside and sometimes the hills.
    orbit += dt * 0.055;
    const radius = 43;
    const height = 25 + Math.sin(orbit * 0.8) * 5.5;
    camera.position.set(
      world.center.x + Math.cos(orbit) * radius,
      height,
      world.center.z + Math.sin(orbit) * radius,
    );
    camera.lookAt(world.center.x, 16.8, world.center.z);
    setFov(TITLE_FOV);
  } else if (mode === 'play') {
    accumulator = Math.min(accumulator + dt, 0.12);
    while (accumulator >= STEP) {
      player.update(STEP);
      accumulator -= STEP;
    }
    player.applyToCamera(camera);
    setFov(PLAY_FOV);
  }

  // The sky sphere is centered on the eye, so the gradient and sun stay put while the player moves.
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
}

hud.showTitle();
requestAnimationFrame(frame);

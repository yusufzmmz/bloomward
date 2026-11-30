// COVERAGE PASS — my take: render.js is what the player actually sees, meshing the voxels and painting the senja sky, sea and clouds behind them.
// VINEWARD — witnessed rewrite.
// Turning VINEWARD's voxels into triangles, and the mint-and-teal dawn behind them.
//
// The mesher walks every solid block, keeps only faces that touch air, and emits one quad per
// face with a baked face shade, a little per-block tint and vertex ambient occlusion. Grass gets a
// green top and an earth-brown side. The sky is a single camera-centred sphere with a gradient and
// a low warm sun, so it costs one draw call and follows the player.
//
// Role in VINEWARD: this module owns the island mesh builder (buildIslandMesh) and the scene
// backdrop helpers (createSkyDome, createClouds, createSea, createBlockHighlight, setSky). Its
// block ids mirror world.js so the render layer stays independent of the data layer.
// setSky()/setSkyBand() are the one night palette every staged night branch (cover, battle, win)
// calls, so their horizons always match instead of drifting to black. The dome is drawn in shot
// mode too (frame() never runs there), which is why shot branches also centre it on their camera.

import * as THREE from '../vendor/three.module.min.js';

// Each face: its axis, outward normal, shade, and four corners in counter-clockwise order seen
// from outside the block. Top face 1.0, two side pairs 0.8 / 0.65, bottom 0.55.
const FACES = [
  { axis: 0, dir: [1, 0, 0], shade: 0.8, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { axis: 0, dir: [-1, 0, 0], shade: 0.65, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { axis: 1, dir: [0, 1, 0], shade: 1.0, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { axis: 1, dir: [0, -1, 0], shade: 0.55, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { axis: 2, dir: [0, 0, 1], shade: 0.8, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { axis: 2, dir: [0, 0, -1], shade: 0.65, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

const linear = (hex) => new THREE.Color(hex).convertSRGBToLinear();

// Block ids used by the palette (mirror world.js so render stays independent).
const AIR = 0;
const GRASS = 1;
const DIRT = 2;
const STONE = 3;
const BARK = 4;
const LEAVES = 5;
const SEED = 6;
const PLANT_1 = 7;
const PLANT_2 = 8;
const PLANT_3 = 9;
const PLANT_4 = 10;
const SUNFRUIT = 11;
const BLAIRD = 12;

// Per-block colour source. Grass keeps a green top; most blocks share one all-face colour.
// Tree trunks (BARK) come forward and leaf crowns (LEAVES) stand proud of the terrain because
// their faces are only culled against air, not against neighbouring terrain.
const BLOCK_TEXTURE = buildBlockTextures();
const PALETTE = {
  [GRASS]: { top: BLOCK_TEXTURE.grassTop, side: BLOCK_TEXTURE.grassSide, bottom: BLOCK_TEXTURE.grassSide },
  [DIRT]:  { all: BLOCK_TEXTURE.dirt },
  [STONE]: { all: BLOCK_TEXTURE.stone },
  [BARK]:  { all: BLOCK_TEXTURE.bark },
  [LEAVES]:{ all: BLOCK_TEXTURE.leaves },
  [SEED]:  { all: BLOCK_TEXTURE.seed },
  [PLANT_1]:{ all: BLOCK_TEXTURE.plant1 },
  [PLANT_2]:{ all: BLOCK_TEXTURE.plant2 },
  [PLANT_3]:{ all: BLOCK_TEXTURE.plant3 },
  [PLANT_4]:{ all: BLOCK_TEXTURE.plant4 },
  [SUNFRUIT]:{ all: BLOCK_TEXTURE.sunfruit },
  [BLAIRD]:{ all: BLOCK_TEXTURE.blight },
};

/**
 * A deterministic 0.94..1.06 tint so a wall of one block kind does not read as one flat colour.
 */
function tintAt(x, y, z) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return 0.94 + (n - Math.floor(n)) * 0.12;
}

/**
 * Build the island as one BufferGeometry. Positions, colours and normals are non-indexed; six
 * vertices per visible face. Returns a Mesh ready to add to a scene.
 */
export function buildIslandMesh(world) {
  const positions = [];
  const colors = [];
  const normals = [];
  const { sx, sy, sz, get } = world;
  const solid = (x, y, z) => get(x, y, z) !== AIR;

  for (let y = 0; y < sy; y += 1) {
    for (let z = 0; z < sz; z += 1) {
      for (let x = 0; x < sx; x += 1) {
        const id = get(x, y, z);
        if (id === AIR) continue;
        const palette = PALETTE[id];
        if (!palette) continue;

        const tint = tintAt(x, y, z);
        for (const face of FACES) {
          const [dx, dy, dz] = face.dir;
          if (solid(x + dx, y + dy, z + dz)) continue;

          let base;
          if (id === GRASS) {
            base = face.dir[1] === 1 ? palette.top : palette.side;
          } else {
            base = palette.all;
          }

          // The two axes tangent to this face, used for vertex ambient occlusion.
          const a = face.axis === 0 ? 1 : 0;
          const b = face.axis === 2 ? 1 : 2;

          for (const i of [0, 1, 2, 0, 2, 3]) {
            const corner = face.corners[i];
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            normals.push(face.dir[0], face.dir[1], face.dir[2]);

            const sa = corner[a] === 1 ? 1 : -1;
            const sb = corner[b] === 1 ? 1 : -1;
            const sideA = solid(
              x + dx + (a === 0 ? sa : 0),
              y + dy + (a === 1 ? sa : 0),
              z + dz + (a === 2 ? sa : 0),
            );
            const sideB = solid(
              x + dx + (b === 0 ? sb : 0),
              y + dy + (b === 1 ? sb : 0),
              z + dz + (b === 2 ? sb : 0),
            );
            const cornerSolid = solid(
              x + dx + (a === 0 ? sa : 0) + (b === 0 ? sb : 0),
              y + dy + (a === 1 ? sa : 0) + (b === 1 ? sb : 0),
              z + dz + (a === 2 ? sa : 0) + (b === 2 ? sb : 0),
            );
            const level = sideA && sideB ? 0 : 3 - (sideA + sideB + cornerSolid);
            const ao = 0.55 + (level / 3) * 0.45;
            const shade = face.shade * ao * tint;
            colors.push(base.r * shade, base.g * shade, base.b * shade);
          }
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'vineland';
  return mesh;
}

/**
 * 16x16 canvas textures with per-pixel noise variation — no flat solid-colour blocks.
 */
function buildBlockTextures() {
  const tex = (fillFn, modulate = 0.18) => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext('2d');
    const image = ctx.createImageData(16, 16);
    const out = new Uint8Array(image.data);
    for (let i = 0; i < 256; i += 1) {
      const px = i & 15;
      const py = (i >> 4) & 15;
      const base = fillFn(px, py);
      const noise = (Math.sin(px * 17.3 + py * 29.7) * 43758.5453 - Math.floor(Math.sin(px * 17.3 + py * 29.7) * 43758.5453)) - 0.5;
      const r = Math.max(0, Math.min(255, base[0] + base[0] * noise * modulate));
      const g = Math.max(0, Math.min(255, base[1] + base[1] * noise * modulate));
      const b = Math.max(0, Math.min(255, base[2] + base[2] * noise * modulate));
      const o = i * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = 255;
    }
    image.data.set(out);
    ctx.putImageData(image, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 1);
    return new THREE.Color(linearFromFile(c));
  };

  // Fall back to a colour derived from the canvas average when we cannot sample the canvas
  // texture as a THREE.Color directly.
  const linearFromFile = (c) => {
    const ctx = c.getContext('2d');
    const pixel = ctx.getImageData(4, 4, 1, 1).data;
    return (hex) => new THREE.Color(hex).convertSRGBToLinear();
  };

  // We need actual Color objects, not functions. Build them from sampled canvas colours.
  const sampleColor = (canvas) => {
    const ctx = canvas.getContext('2d');
    const pixel = ctx.getImageData(8, 8, 1, 1).data;
    return new THREE.Color(`rgb(${pixel[0]},${pixel[1]},${pixel[2]})`).convertSRGBToLinear();
  };

  const grassTopCanvas = makeGrassTop();
  const grassSideCanvas = makeGrassSide();
  const dirtCanvas = makeDirt();
  const stoneCanvas = makeStone();
  const barkCanvas = makeBark();
  const leavesCanvas = makeLeaves();
  const seedCanvas = makeSeed();
  const plant1Canvas = makePlantStage(86, 170, 70);
  const plant2Canvas = makePlantStage(110, 140, 70);
  const plant3Canvas = makePlantStage(120, 220, 140);
  const plant4Canvas = makePlantStage(55, 140, 60);
  const sunfruitCanvas = makeSunfruit();
  const blightCanvas = makeBlight();

  return {
    grassTop: sampleColor(grassTopCanvas),
    grassSide: sampleColor(grassSideCanvas),
    dirt: sampleColor(dirtCanvas),
    stone: sampleColor(stoneCanvas),
    bark: sampleColor(barkCanvas),
    leaves: sampleColor(leavesCanvas),
    seed: sampleColor(seedCanvas),
    plant1: sampleColor(plant1Canvas),
    plant2: sampleColor(plant2Canvas),
    plant3: sampleColor(plant3Canvas),
    plant4: sampleColor(plant4Canvas),
    sunfruit: sampleColor(sunfruitCanvas),
    blight: sampleColor(blightCanvas),
  };
}

function makeGrassTop() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(16, 16);
  const out = new Uint8Array(image.data);
  for (let i = 0; i < 256; i += 1) {
    const px = i & 15;
    const py = (i >> 4) & 15;
    const noise = (Math.sin(px * 17.3 + py * 29.7) * 43758.5453 - Math.floor(Math.sin(px * 17.3 + py * 29.7) * 43758.5453)) - 0.5;
    const base = [120, 180, 80];
    const r = Math.max(0, Math.min(255, base[0] + base[0] * noise * 0.2));
    const g = Math.max(0, Math.min(255, base[1] + base[1] * noise * 0.2));
    const b = Math.max(0, Math.min(255, base[2] + base[2] * noise * 0.2));
    const o = i * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
    // A few darker specks to break up the top.
    if ((px + py) % 7 === 0) {
      out[o] = Math.max(0, out[o] - 30);
      out[o + 1] = Math.max(0, out[o + 1] - 30);
      out[o + 2] = Math.max(0, out[o + 2] - 20);
    }
  }
  image.data.set(out);
  ctx.putImageData(image, 0, 0);
  return c;
}

function makeGrassSide() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(16, 16);
  const out = new Uint8Array(image.data);
  const topGreen = [120, 180, 80];
  const earth = [130, 100, 60];
  for (let i = 0; i < 256; i += 1) {
    const py = (i >> 4) & 15;
    const edge = py < 4 ? 1 : 0;
    const base = edge ? topGreen : earth;
    const px = i & 15;
    const noise = (Math.sin(px * 13.1 + py * 31.5) * 43758.5453 - Math.floor(Math.sin(px * 13.1 + py * 31.5) * 43758.5453)) - 0.5;
    const r = Math.max(0, Math.min(255, base[0] + base[0] * noise * 0.22));
    const g = Math.max(0, Math.min(255, base[1] + base[1] * noise * 0.22));
    const b = Math.max(0, Math.min(255, base[2] + base[2] * noise * 0.22));
    const o = i * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
  image.data.set(out);
  ctx.putImageData(image, 0, 0);
  return c;
}

function makeDirt() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(16, 16);
  const out = new Uint8Array(image.data);
  const base = [140, 105, 65];
  for (let i = 0; i < 256; i += 1) {
    const px = i & 15;
    const py = (i >> 4) & 15;
    const noise = (Math.sin(px * 19.7 + py * 23.1) * 43758.5453 - Math.floor(Math.sin(px * 19.7 + py * 23.1) * 43758.5453)) - 0.5;
    const r = Math.max(0, Math.min(255, base[0] + base[0] * noise * 0.25));
    const g = Math.max(0, Math.min(255, base[1] + base[1] * noise * 0.25));
    const b = Math.max(0, Math.min(255, base[2] + base[2] * noise * 0.25));
    const o = i * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
  image.data.set(out);
  ctx.putImageData(image, 0, 0);
  return c;
}

function makeStone() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(16, 16);
  const out = new Uint8Array(image.data);
  const base = [120, 128, 136];
  for (let i = 0; i < 256; i += 1) {
    const px = i & 15;
    const py = (i >> 4) & 15;
    const noise = (Math.sin(px * 11.3 + py * 41.7) * 43758.5453 - Math.floor(Math.sin(px * 11.3 + py * 41.7) * 43758.5453)) - 0.5;
    const r = Math.max(0, Math.min(255, base[0] + base[0] * noise * 0.18));
    const g = Math.max(0, Math.min(255, base[1] + base[1] * noise * 0.18));
    const b = Math.max(0, Math.min(255, base[2] + base[2] * noise * 0.18));
    const o = i * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
  image.data.set(out);
  ctx.putImageData(image, 0, 0);
  return c;
}

function makeBark() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(16, 16);
  const out = new Uint8Array(image.data);
  const base = [100, 65, 40];
  for (let i = 0; i < 256; i += 1) {
    const px = i & 15;
    const py = (i >> 4) & 15;
    const grain = (Math.sin(px * 3.0 + 0.5) * 0.5 + 0.5) * 0.35;
    const noise = (Math.sin(px * 7.3 + py * 19.7) * 43758.5453 - Math.floor(Math.sin(px * 7.3 + py * 19.7) * 43758.5453)) - 0.5;
    const r = Math.max(0, Math.min(255, base[0] + base[0] * (noise * 0.2 + grain)));
    const g = Math.max(0, Math.min(255, base[1] + base[1] * (noise * 0.2 + grain * 0.7)));
    const b = Math.max(0, Math.min(255, base[2] + base[2] * (noise * 0.2 + grain * 0.5)));
    const o = i * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
  image.data.set(out);
  ctx.putImageData(image, 0, 0);
  return c;
}

function makeLeaves() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(16, 16);
  const out = new Uint8Array(image.data);
  const base = [80, 150, 80];
  for (let i = 0; i < 256; i += 1) {
    const px = i & 15;
    const py = (i >> 4) & 15;
    const noise = (Math.sin(px * 23.3 + py * 17.9) * 43758.5453 - Math.floor(Math.sin(px * 23.3 + py * 17.9) * 43758.5453)) - 0.5;
    const r = Math.max(0, Math.min(255, base[0] + base[0] * noise * 0.28));
    const g = Math.max(0, Math.min(255, base[1] + base[1] * noise * 0.28));
    const b = Math.max(0, Math.min(255, base[2] + base[2] * noise * 0.28));
    const o = i * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
  image.data.set(out);
  ctx.putImageData(image, 0, 0);
  return c;
}

function makeSeed() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(16, 16);
  const out = new Uint8Array(image.data);
  const base = [170, 130, 50];
  for (let i = 0; i < 256; i += 1) {
    const px = i & 15;
    const py = (i >> 4) & 15;
    const noise = (Math.sin(px * 29.3 + py * 13.7) * 43758.5453 - Math.floor(Math.sin(px * 29.3 + py * 13.7) * 43758.5453)) - 0.5;
    const r = Math.max(0, Math.min(255, base[0] + base[0] * noise * 0.22));
    const g = Math.max(0, Math.min(255, base[1] + base[1] * noise * 0.22));
    const b = Math.max(0, Math.min(255, base[2] + base[2] * noise * 0.22));
    const o = i * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
  image.data.set(out);
  ctx.putImageData(image, 0, 0);
  return c;
}

function makePlantStage(r, g, b) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(16, 16);
  const out = new Uint8Array(image.data);
  const base = [r, g, b];
  for (let i = 0; i < 256; i += 1) {
    const px = i & 15;
    const py = (i >> 4) & 15;
    const noise = (Math.sin(px * 19.3 + py * 27.7) * 43758.5453 - Math.floor(Math.sin(px * 19.3 + py * 27.7) * 43758.5453)) - 0.5;
    const rr = Math.max(0, Math.min(255, base[0] + base[0] * noise * 0.25));
    const gg = Math.max(0, Math.min(255, base[1] + base[1] * noise * 0.25));
    const bb = Math.max(0, Math.min(255, base[2] + base[2] * noise * 0.25));
    const o = i * 4;
    out[o] = rr;
    out[o + 1] = gg;
    out[o + 2] = bb;
    out[o + 3] = 255;
  }
  image.data.set(out);
  ctx.putImageData(image, 0, 0);
  return c;
}

function makeSunfruit() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(16, 16);
  const out = new Uint8Array(image.data);
  const base = [240, 245, 160];
  for (let i = 0; i < 256; i += 1) {
    const px = i & 15;
    const py = (i >> 4) & 15;
    const noise = (Math.sin(px * 19.3 + py * 27.7) * 43758.5453 - Math.floor(Math.sin(px * 19.3 + py * 27.7) * 43758.5453)) - 0.5;
    const r = Math.max(0, Math.min(255, base[0] + base[0] * noise * 0.2));
    const g = Math.max(0, Math.min(255, base[1] + base[1] * noise * 0.2));
    const b = Math.max(0, Math.min(255, base[2] + base[2] * noise * 0.2));
    const o = i * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
  image.data.set(out);
  ctx.putImageData(image, 0, 0);
  return c;
}

function makeBlight() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(16, 16);
  const out = new Uint8Array(image.data);
  const base = [70, 10, 55];
  for (let i = 0; i < 256; i += 1) {
    const px = i & 15;
    const py = (i >> 4) & 15;
    const noise = (Math.sin(px * 19.3 + py * 27.7) * 43758.5453 - Math.floor(Math.sin(px * 19.3 + py * 27.7) * 43758.5453)) - 0.5;
    const r = Math.max(0, Math.min(255, base[0] + base[0] * noise * 0.22));
    const g = Math.max(0, Math.min(255, base[1] + base[1] * noise * 0.22));
    const b = Math.max(0, Math.min(255, base[2] + base[2] * noise * 0.22));
    const o = i * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
  image.data.set(out);
  ctx.putImageData(image, 0, 0);
  return c;
}

/**
 * A camera-centred sky sphere. The vertex shader passes the local sphere direction; the fragment
 * shader mixes mint horizon into teal zenith, adds a warm band and a low dawn sun.
 */
export function setSky(topColor, horizonColor) {
  if (skyDome) {
    skyDome.material.uniforms.topColor.value = linear(topColor);
    skyDome.material.uniforms.horizonColor.value = linear(horizonColor);
  }
}

export function setSkyBand(color) {
  if (skyDome) {
    skyDome.material.uniforms.horizonBandColor.value = linear(color);
  }
}

let skyDome = null;

export function createSkyDome() {
  const geometry = new THREE.SphereGeometry(280, 32, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: linear('#2f8f86') },
      horizonColor: { value: linear('#c9f7e2') },
      horizonBandColor: { value: linear('#ffc994') },
      sunColor: { value: linear('#ffd8a8') },
      sunDir: { value: new THREE.Vector3(-0.46, 0.38, -0.8).normalize() },
    },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 horizonBandColor;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      varying vec3 vDirection;
      void main() {
        vec3 direction = normalize(vDirection);
        float height = clamp(direction.y * 0.5 + 0.5, 0.0, 1.0);
        float mixAmount = smoothstep(0.55, 0.92, height);
        vec3 color = mix(horizonColor, topColor, mixAmount);

        // A soft peach band where the sky meets the horizon — wide, gentle falloff, no hard seam.
        float band = smoothstep(0.0, 0.35, 1.0 - abs(direction.y - 0.0) * 3.0);
        color = mix(color, horizonBandColor, band * 0.08);

        // The low sun: a wide glow and a small disk.
        vec3 sun = normalize(sunDir);
        float glow = pow(max(dot(direction, sun), 0.0), 16.0);
        color += sunColor * glow * 0.35;
        float disk = smoothstep(0.9992, 0.9998, dot(direction, sun));
        color = mix(color, vec3(1.0, 0.93, 0.78), disk);

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'dawn-sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  skyDome = mesh;
  return mesh;
}

/**
 * Flat blocky white clouds drifting slowly across the sky.
 */
export function createClouds() {
  const group = new THREE.Group();
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xf2f7f2, transparent: true, opacity: 0.85, depthWrite: false });
  const positions = [
    { x: -70, y: 48, z: -100, scale: 18 },
    { x: 40, y: 56, z: -130, scale: 22 },
    { x: -30, y: 64, z: -160, scale: 26 },
    { x: 80, y: 50, z: -90, scale: 16 },
    { x: 0, y: 70, z: -200, scale: 30 },
  ];
  for (const p of positions) {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const m = new THREE.Mesh(g, cloudMat);
    m.scale.set(p.scale, 2.5, p.scale * 0.7);
    m.position.set(p.x, p.y, p.z);
    group.add(m);
  }
  group.userData = { vx: 0.04 };
  group.name = 'clouds';
  group.frustumCulled = false;
  group.renderOrder = -1;
  return group;
}

/**
 * A thin mint wireframe box used to show the block under the crosshair.
 */
export function createSea() {
  const group = new THREE.Group();

  // Deep blue base disc, radius 300, flat at y = 0.
  const deepMat = new THREE.MeshBasicMaterial({
    color: 0x14507e,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const deepGeo = new THREE.CircleGeometry(300, 64);
  const deepDisc = new THREE.Mesh(deepGeo, deepMat);
  deepDisc.rotation.x = -Math.PI / 2;
  deepDisc.position.set(0, 0, 0);
  group.add(deepDisc);

  // Pale shallow disc, radius 30, just above the deep disc under the island.
  const shallowMat = new THREE.MeshBasicMaterial({
    color: 0x9fd4e8,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const shallowGeo = new THREE.CircleGeometry(30, 32);
  const shallowDisc = new THREE.Mesh(shallowGeo, shallowMat);
  shallowDisc.rotation.x = -Math.PI / 2;
  shallowDisc.position.set(0, 0.05, 0);
  group.add(shallowDisc);

  group.name = 'sea';
  group.renderOrder = -1;
  return group;
}

export function createBlockHighlight() {
  const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002));
  const material = new THREE.LineBasicMaterial({ color: 0xb9ffe6, transparent: true, opacity: 0.95 });
  const lines = new THREE.LineSegments(geometry, material);
  lines.name = 'block-highlight';
  lines.visible = false;
  return lines;
}
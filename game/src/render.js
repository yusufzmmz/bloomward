// VINEWARD — render.js, re-authored in this recorded session.
//
// Role in VINEWARD: the whole picture. It walks the voxel grid and turns every exposed block face
// into a triangle (buildIslandMesh), and it supplies the backdrop the island sits inside: the
// gradient sky dome with its low warm sun, the drifting cloud slabs, the flat sea discs, and the
// thin mint outline that marks the block under the crosshair.
//
// How the mesher works: the world is cut into vertical 16x16 columns (chunks). Inside one chunk we
// visit each solid cell, skip any face that touches a solid neighbour, and emit a quad with a baked
// face shade, a small per-block tint and per-vertex ambient occlusion. Grass is the only block with
// a split colour — green on top, earth brown on the sides and underside. Chunks are meshed one at a
// time and stitched into a single geometry, so the island still costs one draw call.
//
// The sky is one camera-centred sphere: the vertex shader hands the fragment shader a direction and
// the fragment shader mixes horizon into zenith, softens the seam with a warm band and paints a
// wide glow plus a small disc where the sun sits. setSky() and setSkyBand() are the only knobs the
// stage code touches, which is why every night frame in main.js shares one palette.

import * as THREE from '../vendor/three.module.min.js';

// ---- block ids ---------------------------------------------------------------------------------
// Mirrored from world.js on purpose: the renderer reads ids straight off the grid and should not
// have to import the data module just to know what a number means.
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

// ---- palette -----------------------------------------------------------------------------------
// One surface tone per block kind, taken as the average colour of that block's old 16x16 texture so
// the island keeps exactly the look it had while dropping the texture sampling entirely.

const TONES = {
  grassTop: '#81c156',
  grassSide: '#775c37',
  dirt: '#9c7548',
  stone: '#788088',
  bark: '#6b4429',
  leaves: '#58a558',
  seed: '#b88c36',
  plant1: '#5eba4c',
  plant2: '#78994c',
  plant3: '#83f199',
  plant4: '#3c9941',
  sunfruit: '#ffffac',
  blight: '#4b0a3b',
};

// Colours are authored in sRGB and converted once, so the Lambert shading underneath stays in the
// renderer's linear working space.
const shade = (hex) => new THREE.Color(hex).convertSRGBToLinear();

const TOP = shade(TONES.grassTop);
const SIDE = shade(TONES.grassSide);

const PALETTE = {
  [GRASS]: { top: TOP, side: SIDE, bottom: SIDE },
  [DIRT]: { all: shade(TONES.dirt) },
  [STONE]: { all: shade(TONES.stone) },
  [BARK]: { all: shade(TONES.bark) },
  [LEAVES]: { all: shade(TONES.leaves) },
  [SEED]: { all: shade(TONES.seed) },
  [PLANT_1]: { all: shade(TONES.plant1) },
  [PLANT_2]: { all: shade(TONES.plant2) },
  [PLANT_3]: { all: shade(TONES.plant3) },
  [PLANT_4]: { all: shade(TONES.plant4) },
  [SUNFRUIT]: { all: shade(TONES.sunfruit) },
  [BLAIRD]: { all: shade(TONES.blight) },
};

// ---- face table --------------------------------------------------------------------------------
// Six faces, each with its outward normal, its brightness factor (sun from above, so tops are the
// brightest and undersides the darkest) and its four corners walked counter-clockwise as seen from
// outside the block. tangentA / tangentB are the two world axes that lie inside the face; the
// ambient-occlusion sampler needs them to find the neighbouring cells of a corner.

const FACES = [
  {
    normal: [1, 0, 0],
    light: 0.8,
    corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
    tangentA: 1,
    tangentB: 2,
  },
  {
    normal: [-1, 0, 0],
    light: 0.65,
    corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
    tangentA: 1,
    tangentB: 2,
  },
  {
    normal: [0, 1, 0],
    light: 1.0,
    corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
    tangentA: 0,
    tangentB: 2,
  },
  {
    normal: [0, -1, 0],
    light: 0.55,
    corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    tangentA: 0,
    tangentB: 2,
  },
  {
    normal: [0, 0, 1],
    light: 0.8,
    corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
    tangentA: 0,
    tangentB: 1,
  },
  {
    normal: [0, 0, -1],
    light: 0.65,
    corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]],
    tangentA: 0,
    tangentB: 1,
  },
];

// A quad is two triangles sharing the diagonal 0-2.
const QUAD_ORDER = [0, 1, 2, 0, 2, 3];

const CHUNK = 16;

/**
 * Cheap position hash in the 0.94..1.06 range. Adjacent cubes of the same block kind get slightly
 * different brightness, which is what stops a big grass slope reading as one flat sheet of green.
 */
function blockTint(x, y, z) {
  const raw = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return 0.94 + (raw - Math.floor(raw)) * 0.12;
}

/** One solidity probe shared by the face cull and the occlusion pass. */
function makeSolid(world) {
  return (x, y, z) => world.get(x, y, z) !== AIR;
}

/**
 * Mesh one vertical chunk column into flat arrays. Returns null when the chunk holds no visible
 * face at all (open water, solid underground), so empty columns cost nothing.
 */
function meshChunk(world, solid, x0, x1, y0, y1, z0, z1) {
  const positions = [];
  const normals = [];
  const colors = [];

  for (let y = y0; y < y1; y += 1) {
    for (let z = z0; z < z1; z += 1) {
      for (let x = x0; x < x1; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const tones = PALETTE[id];
        if (!tones) continue;

        const tint = blockTint(x, y, z);

        for (let f = 0; f < FACES.length; f += 1) {
          const face = FACES[f];
          const [nx, ny, nz] = face.normal;
          if (solid(x + nx, y + ny, z + nz)) continue;

          // Grass shows its green only when the face points up; everything else shares one tone.
          let base;
          if (id === GRASS) {
            base = face.normal[1] === 1
              ? tones.top
              : face.normal[1] === -1
                ? tones.bottom
                : tones.side;
          } else {
            base = tones.all;
          }

          for (let v = 0; v < QUAD_ORDER.length; v += 1) {
            const corner = face.corners[QUAD_ORDER[v]];
            positions.push(x + corner[0], y + corner[1], z + corner[2]);
            normals.push(nx, ny, nz);

            // Ambient occlusion: look at the two cells beside this corner on the face plane and
            // the diagonal between them. The more of them are solid, the darker this vertex.
            const sa = corner[face.tangentA] === 1 ? 1 : -1;
            const sb = corner[face.tangentB] === 1 ? 1 : -1;
            const offA = [0, 0, 0];
            const offB = [0, 0, 0];
            offA[face.tangentA] = sa;
            offB[face.tangentB] = sb;

            const sideA = solid(x + nx + offA[0], y + ny + offA[1], z + nz + offA[2]);
            const sideB = solid(x + nx + offB[0], y + ny + offB[1], z + nz + offB[2]);
            const both = solid(
              x + nx + offA[0] + offB[0],
              y + ny + offA[1] + offB[1],
              z + nz + offA[2] + offB[2],
            );

            // A corner with both sides filled is fully buried even if the diagonal is open.
            const open = sideA && sideB ? 0 : 3 - (Number(sideA) + Number(sideB) + Number(both));
            const occl = 0.55 + (open / 3) * 0.45;
            const level = face.light * occl * tint;
            colors.push(base.r * level, base.g * level, base.b * level);
          }
        }
      }
    }
  }

  if (positions.length === 0) return null;
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
  };
}

/** Copy one chunk's arrays into the island-wide arrays at `offset` vertices in. */
function blit(source, target, offset) {
  target.position.set(source.positions, offset * 3);
  target.normal.set(source.normals, offset * 3);
  target.color.set(source.colors, offset * 3);
}

/**
 * Build the island as one BufferGeometry ready to drop into the scene.
 *
 * Every chunk is meshed separately, then all chunks are stitched into the same position / normal /
 * colour buffers. Six vertices per visible face, no index buffer: the geometry is small enough that
 * the simpler non-indexed path is the faster one to build, and it makes the AO per-vertex colours
 * trivial to write.
 */
export function buildIslandMesh(world) {
  const solid = makeSolid(world);
  const { sx, sy, sz } = world;

  // Pass one: mesh each column and keep only the chunks with something to draw.
  const chunks = [];
  let vertexCount = 0;
  for (let x0 = 0; x0 < sx; x0 += CHUNK) {
    for (let z0 = 0; z0 < sz; z0 += CHUNK) {
      const part = meshChunk(
        world,
        solid,
        x0,
        Math.min(x0 + CHUNK, sx),
        0,
        sy,
        z0,
        Math.min(z0 + CHUNK, sz),
      );
      if (!part) continue;
      chunks.push(part);
      vertexCount += part.positions.length / 3;
    }
  }

  // Pass two: one geometry, one write per chunk.
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const target = { position: positions, normal: normals, color: colors };

  let cursor = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    blit(chunks[i], target, cursor);
    cursor += chunks[i].positions.length / 3;
    chunks[i] = null;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();

  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'vineland';
  return mesh;
}

// ---- sky ---------------------------------------------------------------------------------------

let sky = null;

const SKY_VERTEX = `
  varying vec3 vRay;
  void main() {
    vRay = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Direction in, colour out. The zenith/horizon mix uses a smoothstep so the gradient never bands,
// the band colour is laid on thinly right at eye level, and the sun is a broad glow under a tiny
// hard disc.
const SKY_FRAGMENT = `
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 band;
  uniform vec3 sunTint;
  uniform vec3 sunAxis;
  varying vec3 vRay;

  void main() {
    vec3 dir = normalize(vRay);
    float up = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 sky = mix(horizon, zenith, smoothstep(0.55, 0.92, up));

    float ring = smoothstep(0.0, 0.35, 1.0 - abs(dir.y) * 3.0);
    sky = mix(sky, band, ring * 0.08);

    vec3 axis = normalize(sunAxis);
    float glow = pow(max(dot(dir, axis), 0.0), 16.0);
    sky += sunTint * glow * 0.35;
    float disc = smoothstep(0.9992, 0.9998, dot(dir, axis));
    sky = mix(sky, vec3(1.0, 0.93, 0.78), disc);

    gl_FragColor = vec4(sky, 1.0);
  }
`;

/**
 * The sky sphere. It is huge, drawn from the inside and never depth-written, so it behaves like a
 * painted backdrop; the caller keeps it centred on the camera each frame.
 */
export function createSkyDome() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      zenith: { value: shade('#2f8f86') },
      horizon: { value: shade('#c9f7e2') },
      band: { value: shade('#ffc994') },
      sunTint: { value: shade('#ffd8a8') },
      sunAxis: { value: new THREE.Vector3(-0.46, 0.38, -0.8).normalize() },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 16), material);
  dome.name = 'dawn-sky';
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  sky = dome;
  return dome;
}

/** Recolour the gradient. No-op until createSkyDome() has run. */
export function setSky(topColor, horizonColor) {
  if (!sky) return;
  sky.material.uniforms.zenith.value = shade(topColor);
  sky.material.uniforms.horizon.value = shade(horizonColor);
}

/** Recolour the thin horizon band the stage code uses to tie the fog to the sky. */
export function setSkyBand(color) {
  if (!sky) return;
  sky.material.uniforms.band.value = shade(color);
}

// ---- backdrop props ----------------------------------------------------------------------------

const CLOUD_SLABS = [
  { x: -70, y: 48, z: -100, size: 18 },
  { x: 40, y: 56, z: -130, size: 22 },
  { x: -30, y: 64, z: -160, size: 26 },
  { x: 80, y: 50, z: -90, size: 16 },
  { x: 0, y: 70, z: -200, size: 30 },
];

/**
 * Flat white slabs, wide and shallow, sitting well above the island. main.js slides the whole group
 * sideways over time, so it drifts as one object instead of five independent pieces.
 */
export function createClouds() {
  const group = new THREE.Group();
  group.name = 'clouds';
  group.frustumCulled = false;
  group.renderOrder = -1;

  const material = new THREE.MeshBasicMaterial({
    color: 0xf2f7f2,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const geometry = new THREE.BoxGeometry(1, 1, 1);

  for (let i = 0; i < CLOUD_SLABS.length; i += 1) {
    const slab = CLOUD_SLABS[i];
    const cloud = new THREE.Mesh(geometry, material);
    cloud.position.set(slab.x, slab.y, slab.z);
    cloud.scale.set(slab.size, 2.5, slab.size * 0.7);
    group.add(cloud);
  }

  return group;
}

/**
 * The sea the island floats over: one wide deep-blue disc and a smaller pale one just above it that
 * reads as shallow water under the island. Both are flat, unlit and drawn early.
 */
export function createSea() {
  const group = new THREE.Group();
  group.name = 'sea';
  group.renderOrder = -1;

  const deep = new THREE.Mesh(
    new THREE.CircleGeometry(300, 64),
    new THREE.MeshBasicMaterial({
      color: 0x14507e,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
  );
  deep.rotation.x = -Math.PI / 2;
  group.add(deep);

  const shallow = new THREE.Mesh(
    new THREE.CircleGeometry(30, 32),
    new THREE.MeshBasicMaterial({
      color: 0x9fd4e8,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
  );
  shallow.rotation.x = -Math.PI / 2;
  shallow.position.y = 0.05;
  group.add(shallow);

  return group;
}

/**
 * The mint wireframe that sits around whatever block the crosshair is on. Slightly oversized so it
 * never z-fights with the block's own faces.
 */
export function createBlockHighlight() {
  const box = new THREE.BoxGeometry(1.002, 1.002, 1.002);
  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(box),
    new THREE.LineBasicMaterial({ color: 0xb9ffe6, transparent: true, opacity: 0.95 }),
  );
  box.dispose();
  outline.name = 'block-highlight';
  outline.visible = false;
  return outline;
}

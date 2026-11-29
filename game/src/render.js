// Turning VINEWARD's voxels into triangles, and the mint-and-teal dawn behind them.
//
// The mesher walks every solid block, keeps only faces that touch air, and emits one quad per
// face with a baked face shade, a little per-block tint and vertex ambient occlusion. Grass gets a
// green top and an earth-brown side. The sky is a single camera-centred sphere with a gradient and
// a low warm sun, so it costs one draw call and follows the player.

import * as THREE from '../vendor/three.module.min.js';

// Each face: its axis, outward normal, shade, and four corners in counter-clockwise order seen
// from outside the block. Triangles are [0,1,2, 0,2,3].
const FACES = [
  { axis: 0, dir: [1, 0, 0], shade: 0.86, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { axis: 0, dir: [-1, 0, 0], shade: 0.72, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { axis: 1, dir: [0, 1, 0], shade: 1.0, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { axis: 1, dir: [0, -1, 0], shade: 0.55, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { axis: 2, dir: [0, 0, 1], shade: 0.92, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { axis: 2, dir: [0, 0, -1], shade: 0.8, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

const linear = (hex) => new THREE.Color(hex).convertSRGBToLinear();

// Block 0 is air. Grass is the only block with separate top and side colours.
// Blight block dark purple; Sunfruit bright glowing yellow-green.
const BLAIRD = 12; // blight block id (set in world when corruption spreads)
const PALETTE = {
  1: { top: linear('#7fd18f'), side: linear('#7a5a3a') },
  2: { all: linear('#8a5a3c') },
  3: { all: linear('#72848a') },
  4: { all: linear('#6b4a32') },
  5: { all: linear('#4f9a6a') },
  6: { all: linear('#7a8f3a') },
  7: { all: linear('#aaf08f') },      // PLANT_1 Sapling – fresh green
  8: { all: linear('#8faf5f') },      // PLANT_2 Root – thicker, root-brown
  9: { all: linear('#7fffbf') },      // PLANT_3 Vine – climbable green
  10: { all: linear('#3f9a4f') },     // PLANT_4 Canopy – leaf canopy color
  11: { all: linear('#f5ffa9') },     // SUNFRUIT – glowing yellow-green
  12: { all: linear('#4a0a3d') },     // BLAIRD – dark purple corruption
};

/** A deterministic 0.94..1.06 tint so a wall of one block kind does not read as one flat colour. */
function tintAt(x, y, z) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return 0.94 + (n - Math.floor(n)) * 0.12;
}

/** Apply blight tint to blocks at the blight front, making them read as dark purple. */
function applyBlightTint(id, baseColor) {
  if (id === BLAIRD) return linear('#4a0a3d');
  // Darken blocks near blight front by desaturating
  const c = baseColor;
  const avg = (c.r + c.g + c.b) / 3;
  return new THREE.Color(avg, avg, avg);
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
  const solid = (x, y, z) => get(x, y, z) !== 0;

  for (let y = 0; y < sy; y += 1) {
    for (let z = 0; z < sz; z += 1) {
      for (let x = 0; x < sx; x += 1) {
        const id = get(x, y, z);
        if (id === 0) continue;
        const palette = PALETTE[id];
        if (!palette) continue;

        // Apply blight tint if block is at blight front
        let base = palette.all;
        if (id !== BLAIRD) {
          const blightDist = world.blightProgress || 0;
          // If we had blightProgress per-column, we could check here
        }

        const tint = tintAt(x, y, z);
        for (const face of FACES) {
          const [dx, dy, dz] = face.dir;
          if (solid(x + dx, y + dy, z + dz)) continue;

          let base = palette.all;
          if (id === 1) base = face.dir[1] === 1 ? palette.top : palette.side;

          // Apply blight desaturation for non-blight blocks at front
          if (id !== BLAIRD) {
            // Could check distance from center vs blightProgress here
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


/** A deterministic 0.94..1.06 tint so a wall of one block kind does not read as one flat colour. */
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
  const solid = (x, y, z) => get(x, y, z) !== 0;

  for (let y = 0; y < sy; y += 1) {
    for (let z = 0; z < sz; z += 1) {
      for (let x = 0; x < sx; x += 1) {
        const id = get(x, y, z);
        if (id === 0) continue;
        const palette = PALETTE[id];
        if (!palette) continue;

        const tint = tintAt(x, y, z);
        for (const face of FACES) {
          const [dx, dy, dz] = face.dir;
          if (solid(x + dx, y + dy, z + dz)) continue;

          let base = palette.all;
          if (id === 1) base = face.dir[1] === 1 ? palette.top : palette.side;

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
 * A camera-centred sky sphere. The vertex shader passes the local sphere direction; the fragment
 * shader mixes mint horizon into teal zenith, adds a warm band and a low dawn sun.
 */
export function createSkyDome() {
  const geometry = new THREE.SphereGeometry(280, 32, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: linear('#2f8f86') },
      horizonColor: { value: linear('#c9f7e2') },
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
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      varying vec3 vDirection;
      void main() {
        vec3 direction = normalize(vDirection);
        float height = clamp(direction.y * 0.5 + 0.5, 0.0, 1.0);
        float mixAmount = smoothstep(0.48, 0.98, height);
        vec3 color = mix(horizonColor, topColor, mixAmount);

        // A soft peach band where the sky meets the sea of air.
        float band = smoothstep(0.0, 0.18, 1.0 - abs(direction.y - 0.02) * 5.0);
        color = mix(color, vec3(1.0, 0.78, 0.58), band * 0.1);

        // The low sun: a wide glow and a small disk.
        vec3 sun = normalize(sunDir);
        float glow = pow(max(dot(direction, sun), 0.0), 18.0);
        color += sunColor * glow * 0.45;
        float disk = smoothstep(0.9992, 0.9998, dot(direction, sun));
        color = mix(color, vec3(1.0, 0.93, 0.78), disk);

        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'dawn-sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

/**
 * A thin mint wireframe box used to show the block under the crosshair.
 */
export function createBlockHighlight() {
  const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002));
  const material = new THREE.LineBasicMaterial({ color: 0xb9ffe6, transparent: true, opacity: 0.95 });
  const lines = new THREE.LineSegments(geometry, material);
  lines.name = 'block-highlight';
  lines.visible = false;
  return lines;
}

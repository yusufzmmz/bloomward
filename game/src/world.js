// VINEWARD — world.js, re-authored in this recorded session.
//
// Role in VINEWARD: the island's ground truth. It owns the flat voxel grid, the block ids, the
// seeded generator that carves the floating island, the surface/underside tables, and the voxel
// raycast that mining, building and harvesting all point through.
//
// The island is one 48x48 disc of grass over dirt over stone that thins to a rounded point
// underneath. A seeded value-noise field wobbles the coast, rolls the hills, raises one broad ridge
// and controls how deep the rock hangs. Everything is driven by a single mulberry32 stream, so the
// same seed always rebuilds the same island and the staged screenshots stay reproducible.
//
// tops[] and bottoms[] cache the generated surface and underside. They are written once, during
// generation, and never touched again — staging code can dig or fill a column freely and still ask
// topAt() where the original ground was. Frames that must stand on built blocks read get() down the
// column instead.

import { plantVegetation } from './growth.js';

// ---- block ids ---------------------------------------------------------------------------------
// 1-6 are the plain building blocks, 7-10 the four plant stages, 11 the harvest gold, 12 the Blight.

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const BARK = 4;
export const LEAVES = 5;
export const SEED = 6;
export const PLANT_1 = 7;
export const PLANT_2 = 8;
export const PLANT_3 = 9;
export const PLANT_4 = 10;
export const SUNFRUIT = 11;
export const BLAIRD = 12;

// sy leaves room for the vine stair and the shrine platform floating above the highest hill.
export const WORLD = { sx: 48, sy: 40, sz: 48, radius: 21.5, surface: 22 };

// ---- seeded randomness -------------------------------------------------------------------------

/**
 * mulberry32: a 32-bit PRNG that is small enough to read and stable across platforms. Same seed in,
 * same sequence out, which is what makes the staged frames identical every time.
 */
function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Smooth 2D value noise, built on a shuffled 256-entry lookup table. `value` is bilinear between
 * lattice corners with a smoothstep fade; `fbm` stacks octaves for hills and coast detail.
 */
function createNoise(random) {
  const order = new Array(256);
  for (let i = 0; i < 256; i += 1) order[i] = i;
  for (let i = 255; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const held = order[i];
    order[i] = order[j];
    order[j] = held;
  }

  const grid = new Uint8Array(512);
  for (let i = 0; i < 512; i += 1) grid[i] = order[i & 255];

  const corner = (x, z) => grid[(grid[x & 255] + z) & 255] / 255;

  const value = (x, z) => {
    const xi = Math.floor(x);
    const zi = Math.floor(z);
    const fx = x - xi;
    const fz = z - zi;
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    const a = corner(xi, zi);
    const b = corner(xi + 1, zi);
    const c = corner(xi, zi + 1);
    const d = corner(xi + 1, zi + 1);
    return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
  };

  const fbm = (x, z, octaves = 3) => {
    let sum = 0;
    let total = 0;
    let gain = 0.5;
    let zoom = 1;
    for (let o = 0; o < octaves; o += 1) {
      sum += value(x * zoom, z * zoom) * gain;
      total += gain;
      gain *= 0.5;
      zoom *= 2.03;
    }
    return sum / total;
  };

  return { value, fbm };
}

// ---- world -------------------------------------------------------------------------------------

/**
 * Build a VINEWARD island from `seed`.
 *
 * Returns the grid plus everything the rest of the game touches: get/set for block edits,
 * isSolid for collision, topAt/bottomAt for the ground line and the underside, inside for bounds,
 * and spawn — a safe standing point at the island's middle, kept clear of trees by the generator.
 */
export function createWorld(seed) {
  const { sx, sy, sz, radius, surface } = WORLD;

  const cells = new Uint8Array(sx * sy * sz);
  const tops = new Int16Array(sx * sz).fill(-1);
  const bottoms = new Int16Array(sx * sz).fill(-1);
  const center = { x: (sx - 1) / 2, z: (sz - 1) / 2 };

  const cellIndex = (x, y, z) => x + sx * (z + sz * y);

  const inside = (x, y, z) =>
    x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;

  const get = (x, y, z) => (inside(x, y, z) ? cells[cellIndex(x, y, z)] : AIR);

  const set = (x, y, z, id) => {
    if (inside(x, y, z)) cells[cellIndex(x, y, z)] = id;
  };

  const isSolid = (x, y, z) => get(x, y, z) !== AIR;

  const columnOk = (x, z) => x >= 0 && z >= 0 && x < sx && z < sz;

  const topAt = (x, z) => (columnOk(x, z) ? tops[x + z * sx] : -1);
  const bottomAt = (x, z) => (columnOk(x, z) ? bottoms[x + z * sx] : -1);

  // ---- terrain ---------------------------------------------------------------------------------

  const random = createRandom(seed);
  const noise = createNoise(random);

  // One pass over the footprint: skip anything outside the wobbled coastline, otherwise stack a
  // grass cap over two dirt layers over stone, down to a bottom that rises toward the rim.
  for (let z = 0; z < sz; z += 1) {
    for (let x = 0; x < sx; x += 1) {
      const dx = x - center.x;
      const dz = z - center.z;
      const span = Math.hypot(dx, dz);

      const coast = noise.fbm(x * 0.08 + 31.7, z * 0.08 + 12.3, 3);
      const edge = radius * (0.82 + 0.26 * coast);
      if (span > edge) continue;

      const falloff = span / edge;

      const hills = (noise.fbm(x * 0.075 + 13.7, z * 0.075 + 4.2, 4) - 0.5) * 7;
      const ridge = Math.exp(-((x - center.x - 7) ** 2 + (z - center.z + 5) ** 2) / 145) * 3.5;
      const top = Math.round(surface + hills + ridge - Math.pow(falloff, 2.5) * 2.5);

      // Thickness falls away with the distance from the middle and varies a little per column,
      // so the underside reads as broken rock rather than a smooth cone.
      const depthProfile = Math.pow(1 - falloff, 1.35);
      const variance = 0.72 + 0.56 * noise.fbm(x * 0.12 + 50, z * 0.12 + 20, 2);
      const bottom = Math.max(1, Math.round(top - (2 + 11.5 * depthProfile * variance)));

      tops[x + z * sx] = top;
      bottoms[x + z * sx] = bottom;

      for (let y = top; y >= bottom; y -= 1) {
        const id = y === top ? GRASS : y >= top - 2 ? DIRT : STONE;
        set(x, y, z, id);
      }
    }
  }

  // ---- living layer ----------------------------------------------------------------------------

  // Trees, bushes and a sprinkle of loose seeds are grown by growth.js on the finished terrain.
  // It only needs the accessors and the island measurements, so a small facade is enough and the
  // loops in this file stay unaware of vegetation.
  plantVegetation(
    {
      get,
      set,
      topAt,
      bottomAt,
      center,
      radius,
      sx,
      sz,
      AIR,
      BARK,
      LEAVES,
    },
    random,
  );

  // The generator keeps the middle clear, so the surface under the island's centre is a safe first
  // spawn: one block up from the grass, facing into the island rather than out over the water.
  const spawnTop = topAt(Math.round(center.x), Math.round(center.z));
  const spawn = {
    x: center.x + 0.5,
    z: center.z + 0.5,
    y: (spawnTop < 0 ? surface : spawnTop) + 1,
    yaw: -Math.PI * 0.22,
  };

  return {
    seed,
    sx,
    sy,
    sz,
    radius,
    surface,
    cells,
    tops,
    bottoms,
    center,
    spawn,
    get,
    set,
    isSolid,
    topAt,
    bottomAt,
    inside,
  };
}

// ---- raycast -----------------------------------------------------------------------------------

/**
 * March a ray through the grid and report the first solid cell it enters, together with the outward
 * normal of the face it came through, so the caller can put a block back against that face.
 *
 * The march is a fixed 0.02 step; coarse enough to stay cheap, fine enough that nothing thin (a
 * single leaf, a plant stem) is stepped over. Returns null when nothing is hit inside maxDistance.
 */
export function raycastVoxel(world, origin, direction, maxDistance = 5.5) {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (length < 1e-6) return null;

  const ux = direction.x / length;
  const uy = direction.y / length;
  const uz = direction.z / length;
  const STEP = 0.02;

  let previous = null;

  for (let travelled = 0; travelled <= maxDistance; travelled += STEP) {
    const curX = origin.x + ux * travelled;
    const curY = origin.y + uy * travelled;
    const curZ = origin.z + uz * travelled;
    const cellX = Math.floor(curX);
    const cellY = Math.floor(curY);
    const cellZ = Math.floor(curZ);

    // Only test when the ray has moved into a new cell.
    if (
      previous &&
      previous.x === cellX &&
      previous.y === cellY &&
      previous.z === cellZ
    ) {
      continue;
    }

    if (world.isSolid(cellX, cellY, cellZ)) {
      // Whichever cell boundary the sample point is nearest to is the face we entered through.
      const fx = curX - cellX;
      const fy = curY - cellY;
      const fz = curZ - cellZ;
      const gaps = [fx, 1 - fx, fy, 1 - fy, fz, 1 - fz];
      let nearest = 0;
      for (let i = 1; i < gaps.length; i += 1) {
        if (gaps[i] < gaps[nearest]) nearest = i;
      }

      const normal = [
        nearest === 0 ? -1 : nearest === 1 ? 1 : 0,
        nearest === 2 ? -1 : nearest === 3 ? 1 : 0,
        nearest === 4 ? -1 : nearest === 5 ? 1 : 0,
      ];

      return {
        x: cellX,
        y: cellY,
        z: cellZ,
        nx: normal[0],
        ny: normal[1],
        nz: normal[2],
        distance: travelled,
      };
    }

    previous = { x: cellX, y: cellY, z: cellZ };
  }

  return null;
}

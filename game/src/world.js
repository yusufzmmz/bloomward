// COVERAGE PASS — my take: world.js is the island's ground truth, holding the voxel grid, its seeded terrain and the raycast every mining swing needs.
// VINEWARD — witnessed rewrite.
// VINEWARD's world data and terrain generation. One small floating island in a 48x48 voxel
// footprint: a heightmapped disc of grass over dirt over stone, tapering underneath to a rounded
// point. A seeded value-noise field makes the hills, the irregular coast and the underside; every
// seed gives the same island. The file also owns the voxel raycast used by mining and building.
//
// Role in VINEWARD: this module owns the voxel grid (cells, tops, bottoms), all block ids, the
// world generator (createWorld), and the voxel raycast (raycastVoxel) used for mining and building.
// topAt() reports the generated surface and is not changed by staging edits, so shot cameras can
// anchor their heights to it even after the staging code digs or fills the same column. Where a
// frame must stand on built blocks (the gold shrine platform) staging reads get() down the column
// instead of guessing.

import { plantVegetation } from './growth.js';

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

export const WORLD = { sx: 48, sy: 40, sz: 48, radius: 21.5, surface: 22 };

/**
 * A tiny seeded PRNG (mulberry32): the same seed gives the same island.
 */
function createRandom(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Smooth 2D value noise on a seeded permutation table: hills, coast wobble and underside.
 */
function createNoise(random) {
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const table = new Uint8Array(512);
  for (let i = 0; i < 512; i += 1) table[i] = perm[i & 255];
  const hash = (x, z) => table[(table[x & 255] + z) & 255] / 255;
  const fade = (t) => t * t * (3 - 2 * t);
  const value = (x, z) => {
    const xi = Math.floor(x);
    const zi = Math.floor(z);
    const u = fade(x - xi);
    const v = fade(z - zi);
    const a = hash(xi, zi);
    const b = hash(xi + 1, zi);
    const c = hash(xi, zi + 1);
    const d = hash(xi + 1, zi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, z, octaves = 3) => {
    let sum = 0;
    let amplitude = 0.5;
    let frequency = 1;
    let total = 0;
    for (let i = 0; i < octaves; i += 1) {
      sum += value(x * frequency, z * frequency) * amplitude;
      total += amplitude;
      amplitude *= 0.5;
      frequency *= 2.03;
    }
    return sum / total;
  };
  return { value, fbm };
}

/**
 * Create a VINEWARD island from `seed`.
 *
 * The returned object owns the flat Uint8Array and every accessor the rest of the game needs:
 * get/set, isSolid for collision, topAt/bottomAt for the surface and underside, inside for bounds,
 * and the player's safe spawn at the island's center.
 */
export function createWorld(seed) {
  const { sx, sy, sz, radius, surface } = WORLD;
  const cells = new Uint8Array(sx * sy * sz);
  const tops = new Int16Array(sx * sz).fill(-1);
  const bottoms = new Int16Array(sx * sz).fill(-1);
  const center = { x: (sx - 1) / 2, z: (sz - 1) / 2 };

  const index = (x, y, z) => x + sx * (z + sz * y);
  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;
  const get = (x, y, z) => (inside(x, y, z) ? cells[index(x, y, z)] : AIR);
  const set = (x, y, z, id) => {
    if (inside(x, y, z)) cells[index(x, y, z)] = id;
  };
  const isSolid = (x, y, z) => get(x, y, z) !== AIR;
  const topAt = (x, z) => (x >= 0 && z >= 0 && x < sx && z < sz ? tops[x + z * sx] : -1);
  const bottomAt = (x, z) => (x >= 0 && z >= 0 && x < sx && z < sz ? bottoms[x + z * sx] : -1);

  // ---- the floating disc: heightmap hills, a wobbled coast, a tapering underside ---------------

  const random = createRandom(seed);
  const noise = createNoise(random);
  for (let z = 0; z < sz; z += 1) {
    for (let x = 0; x < sx; x += 1) {
      const dx = x - center.x;
      const dz = z - center.z;
      const distance = Math.hypot(dx, dz);

      const coast = noise.fbm(x * 0.08 + 31.7, z * 0.08 + 12.3, 3);
      const edge = radius * (0.82 + 0.26 * coast);
      if (distance > edge) continue;
      const r = distance / edge;

      const hills = (noise.fbm(x * 0.075 + 13.7, z * 0.075 + 4.2, 4) - 0.5) * 7;
      const ridge = Math.exp(-((x - center.x - 7) ** 2 + (z - center.z + 5) ** 2) / 145) * 3.5;
      const top = Math.round(surface + hills + ridge - Math.pow(r, 2.5) * 2.5);
      const thickness =
        2 +
        11.5 *
          Math.pow(1 - r, 1.35) *
          (0.72 + 0.56 * noise.fbm(x * 0.12 + 50, z * 0.12 + 20, 2));
      const bottom = Math.max(1, Math.round(top - thickness));

      tops[x + z * sx] = top;
      bottoms[x + z * sx] = bottom;
      for (let y = top; y >= bottom; y -= 1) {
        let id = STONE;
        if (y === top) id = GRASS;
        else if (y >= top - 2) id = DIRT;
        set(x, y, z, id);
      }
    }
  }

  // ---- grow the island's trees and bushes on the finished terrain -----------------------------

  plantVegetation(
    { get, set, topAt, bottomAt, center, radius, sx, sz, AIR, BARK, LEAVES },
    random
  );

  // The center is kept clear of plants during growth, so its surface is a safe first spawn.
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

/**
 * Walk a ray through the voxel grid and return the first solid block it meets.
 * The hit includes the outward face normal so the caller can place against that face.
 * Returns null when the ray reaches `maxDistance` without a hit.
 */
export function raycastVoxel(world, origin, direction, maxDistance = 5.5) {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (length < 1e-6) return null;
  const ux = direction.x / length;
  const uy = direction.y / length;
  const uz = direction.z / length;
  const step = 0.02;
  let last = null;

  for (let t = 0; t <= maxDistance; t += step) {
    const x = origin.x + ux * t;
    const y = origin.y + uy * t;
    const z = origin.z + uz * t;
    const bx = Math.floor(x);
    const by = Math.floor(y);
    const bz = Math.floor(z);

    if (last && last.x === bx && last.y === by && last.z === bz) continue;
    if (world.isSolid(bx, by, bz)) {
      // The entry face is the face whose boundary is closest to the hit point.
      const fx = x - bx;
      const fy = y - by;
      const fz = z - bz;
      const distances = [fx, 1 - fx, fy, 1 - fy, fz, 1 - fz];
      const closest = distances.indexOf(Math.min(...distances));
      let nx = 0;
      let ny = 0;
      let nz = 0;
      if (closest === 0) nx = -1;
      else if (closest === 1) nx = 1;
      else if (closest === 2) ny = -1;
      else if (closest === 3) ny = 1;
      else if (closest === 4) nz = -1;
      else nz = 1;
      return { x: bx, y: by, z: bz, nx, ny, nz, distance: t };
    }
    last = { x: bx, y: by, z: bz };
  }
  return null;
}
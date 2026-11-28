// VINEWARD's world data and terrain generation. One small floating island fills a 48 x 48 voxel
// footprint: a heightmapped disc of grass over dirt over stone, tapering underneath to a rounded
// point so it reads as a floating rock. A seeded value-noise field makes the hills, the irregular
// coast and the underside; every seed produces the same island, which keeps screenshots repeatable.

import { plantVegetation } from './growth.js';

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const BARK = 4;
export const LEAVES = 5;

export const WORLD = { sx: 48, sy: 40, sz: 48, radius: 21.5, surface: 21 };

/** A tiny seeded PRNG (mulberry32): the same seed gives the same island. */
function createRandom(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 2D value noise on a seeded permutation table: hills, coast wobble and underside shape. */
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
 * get/set, isSolid for collision, topAt/bottomAt for the surface and underside, plus the player's
 * safe spawn at the island's center.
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

  const random = createRandom(seed);
  const noise = createNoise(random);

  // ---- the floating disc: heightmap top, tapering underside, layered soil and stone -----------

  for (let z = 0; z < sz; z += 1) {
    for (let x = 0; x < sx; x += 1) {
      const dx = x - center.x;
      const dz = z - center.z;
      const distance = Math.hypot(dx, dz);

      // The coast is not a perfect circle: low-frequency noise wobbles the edge.
      const coast = noise.fbm(x * 0.08 + 31.7, z * 0.08 + 12.3, 3);
      const edge = radius * (0.82 + 0.26 * coast);
      if (distance > edge) continue;

      const r = distance / edge;

      // Rolling hills plus one off-center ridge, flattened toward the rim.
      const hills = (noise.fbm(x * 0.075 + 4.1, z * 0.075 + 9.7, 4) - 0.5) * 7.2;
      const ridge = Math.exp(-((x - center.x - 7) ** 2 + (z - center.z + 5) ** 2) / 145) * 3.2;
      const rim = Math.pow(r, 2.8) * 2.8;
      const top = Math.round(surface + hills + ridge - rim);

      // The underside is deepest at the middle and thins to a rim, like a hanging rock.
      const thickness =
        2 +
        11.5 *
          Math.pow(1 - r, 1.35) *
          (0.72 + 0.56 * noise.fbm(x * 0.12 + 51, z * 0.12 + 17, 2));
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
    { get, set, topAt, bottomAt, center, radius, sx, sz },
    random,
    { AIR, BARK, LEAVES },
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
  };
}

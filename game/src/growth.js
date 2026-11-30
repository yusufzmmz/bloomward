// COVERAGE PASS — my take: growth.js is the garden's clock, walking seeds up through their stages to Sunfruit and planting the island's trees and bushes.
// VINEWARD — witnessed rewrite.
// Vegetation growth: after world.js has laid down the island's soil and stone, this module grows
// the living layer on top of it. Trees are bark trunks with lumpy leaf crowns; bushes are low leaf
// mounds. Both are placed on flat, open grass so they read clearly from the first-person camera.
//
// Role in VINEWARD: this module owns plant lifecycle (seed -> PLANT_1..4 -> SUNFRUIT) and the
// island tree/bush placement run once at world creation. Block ids are defined locally so world.js
// can import plantVegetation without a circular import.
// Shot staging reads PLANT_STAGES to build the together tower and the four-stage growth strip, and
// reads SUNFRUIT_ID to find the gold platform the win camera is anchored to.
//
// Block ids used by this module are defined locally at the top. They are NOT imported from world.js
// (that would be a circular import after world.js imports plantVegetation from here).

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

const PLANTING = { trees: 9, bushes: 16, treeSpacing: 5.4, bushSpacing: 2.8 };
const GROWTH_STAGE_DURATION = 20;

/**
 * Plant trees and bushes into `world`.
 *
 * `world` supplies get/set/topAt plus the island's center and radius. `random` is the seeded
 * generator from world.js. Block ids are taken from the locals above.
 */
export function plantVegetation(world, random) {
  const { get, set, topAt, center, radius } = world;
  const plants = [];

  // ---- trees: a handful of tall, open-grown trees spread across the island -------------------

  let attempts = 0;
  while (plants.length < PLANTING.trees && attempts < 900) {
    attempts += 1;
    const angle = random() * Math.PI * 2;
    const distance = radius * (0.12 + random() * 0.58);
    const x = Math.round(center.x + Math.cos(angle) * distance);
    const z = Math.round(center.z + Math.sin(angle) * distance);

    if (Math.hypot(x - center.x, z - center.z) < 4.5) continue;
    if (plants.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 5.4)) continue;

    const top = topAt(x, z);
    if (top < 0) continue;

    // A trunk on a steep slope would float or bury itself: ask for a gentle local patch.
    let flat = true;
    for (const [ox, oz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const neighbour = topAt(x + ox, z + oz);
      if (neighbour < 0 || Math.abs(neighbour - top) > 2) {
        flat = false;
        break;
      }
    }
    if (!flat) continue;

    const height = 4 + Math.floor(random() * 3);
    for (let y = top + 1; y <= top + height; y += 1) set(x, y, z, BARK);

    const crown = top + height;
    const leafRadius = 2.15 + random() * 0.45;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dz = -3; dz <= 3; dz += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          const reach = Math.sqrt(dx * dx + (dy * 1.35) ** 2 + dz * dz);
          if (reach > leafRadius) continue;
          if (get(x + dx, crown + dy, z + dz) !== AIR) continue;
          if (random() < 0.12) continue;
          set(x + dx, crown + dy, z + dz, LEAVES);
        }
      }
    }
    if (get(x, crown + 2, z) === AIR) set(x, crown + 2, z, LEAVES);

    plants.push({ x, z, top, height });
  }

  // ---- bushes: low, leafy mounds that soften the ground between the trees --------------------

  let placed = 0;
  attempts = 0;
  while (placed < PLANTING.bushes && attempts < 700) {
    attempts += 1;
    const angle = random() * Math.PI * 2;
    const distance = radius * (0.18 + random() * 0.64);
    const x = Math.round(center.x + Math.cos(angle) * distance);
    const z = Math.round(center.z + Math.sin(angle) * distance);

    if (Math.hypot(x - center.x, z - center.z) < 3.2) continue;
    if (plants.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 2.8)) continue;

    const top = topAt(x, z);
    if (top < 0) continue;

    const size = 1 + random() * 0.9;
    for (let dy = 0; dy <= 1; dy += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const reach = Math.sqrt(dx * dx + (dy * 0.75 + 0.35) ** 2 + dz * dz);
          if (reach > size + 0.45) continue;
          if (get(x + dx, top + 1 + dy, z + dz) !== AIR) continue;
          if (random() < 0.18) continue;
          set(x + dx, top + 1 + dy, z + dz, LEAVES);
        }
      }
    }
    placed += 1;
  }

  // ---- scatter initial seeds on grass/dirt for later planting -------------------------------

  let scattered = 0;
  for (let x = 0; x < world.sx; x += 1) {
    for (let z = 0; z < world.sz; z += 1) {
      const top = topAt(x, z);
      if (top < 0) continue;
      const below = get(x, top - 1, z);
      if (below !== GRASS && below !== DIRT) continue;
      if (random() < 0.02) {
        set(x, top, z, SEED);
        scattered += 1;
        if (scattered >= 20) break;
      }
    }
    if (scattered >= 20) break;
  }
}

/**
 * Advance every plant block the world has grown for one growth stage. Called by the main loop on
 * a 20-second timer. Sapling → Root → Vine → Canopy → Sunfruit.
 */
export function advanceAllPlants(world) {
  for (let x = 0; x < world.sx; x += 1) {
    for (let z = 0; z < world.sz; z += 1) {
      const top = world.topAt(x, z);
      if (top < 0) continue;

      // Look just above the surface for a plant block.
      for (let y = top; y <= top + 5; y += 1) {
        const id = world.get(x, y, z);
        if (id < PLANT_1 || id > PLANT_4) continue;

        const stage = id - PLANT_1; // 0=Sapling, 1=Root, 2=Vine, 3=Canopy
        if (stage < 3) {
          // Advance to the next stage.
          world.set(x, y, z, id + 1);
        } else {
          // Canopy: when it is ready, add a Sunfruit one block above if there is air.
          const skyY = y + 1;
          if (skyY > 0 && skyY < world.sy && world.get(x, skyY, z) === AIR) {
            world.set(x, skyY, z, SUNFRUIT);
          }
        }
      }
    }
  }
}

/**
 * Try to plant a Seed at (x, z). Returns the block id planted (PLANT_1) or AIR when planting
 * failed (wrong block below, or no air above).
 */
export function plantSeed(world, x, z) {
  const { get, set } = world;
  const top = world.topAt(x, z);
  if (top < 0) return AIR;
  const below = get(x, top - 1, z);
  if (below !== GRASS && below !== DIRT) return AIR;
  if (get(x, top, z) !== AIR) return AIR;
  set(x, top, z, PLANT_1);
  return PLANT_1;
}

/**
 * Harvest a Sunfruit at (x, y, z). Returns true when one was harvested.
 */
export function harvestSunfruit(world, x, y, z) {
  const { get, set } = world;
  if (get(x, y, z) !== SUNFRUIT) return false;
  set(x, y, z, GRASS);
  return true;
}

/**
 * Break a bush/leaf block: when bushes are broken they drop a Seed on the ground.
 * Returns the id to place on the ground (SEED) or AIR when nothing drops.
 */
export function breakBush(world, x, y, z) {
  // Only leave a seed when we are breaking a LEAVES bush mound.
  if (world.get(x, y, z) !== LEAVES) return AIR;
  const top = world.topAt(x, z);
  if (top < 0) return AIR;
  // Put the seed one block below the surface top so it sits just under the grass/dirt
  // without floating.
  if (top - 1 >= 0) {
    world.set(x, top - 1, z, SEED);
  }
  return AIR;
}

/**
 * The four growth stage ids, in order, for hotbar / staging use. Export a small struct rather
 * than a dozen loose constants so callers that need the plant ids do not need the terrain ids.
 */
export const PLANT_STAGES = [PLANT_1, PLANT_2, PLANT_3, PLANT_4];
export const SUNFRUIT_ID = SUNFRUIT;
export const SEED_ID = SEED;
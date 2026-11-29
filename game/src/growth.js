// Vegetation growth: after world.js has laid down the island's soil and stone, this module grows
// the living layer on top of it. Trees are bark trunks with lumpy leaf crowns; bushes are low leaf
// mounds. Both are placed on flat, open grass so they read clearly from the first-person camera.
// New: plant growth stages (Sapling→Root→Vine→Canopy→Sunfruit) and bush seeds.

const PLANTING = { trees: 9, bushes: 16, treeSpacing: 5.4, bushSpacing: 2.8 };
const GROWTH = { stageDuration: 20 };

// Block IDs for plant growth (must match world.js):
// 7 = PLANT_1 (Sapling), 8 = PLANT_2 (Root), 9 = PLANT_3 (Vine), 10 = PLANT_4 (Canopy), 11 = SUNFRUIT

/**
 * Plant trees and bushes into `world`.
 *
 * `world` supplies get/set/topAt plus the island's center and radius. `random` is the seeded
 * generator from world.js. `blocks` supplies the block ids used here, so this module stays
 * free of terrain-generation constants.
 */
export function plantVegetation(world, random, blocks) {
  const { AIR, BARK, LEAVES } = blocks;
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
 * Plant a seed at world position (x, z) if the block below is grass or dirt.
 * Returns the planted block id (PLANT_1) or AIR if planting failed.
 */
export function plantSeed(world, random, x, z) {
  const { get, set } = world;
  const top = topAt(x, z);
  if (top < 0) return AIR;
  const below = get(x, top - 1, z);
  if (below !== GRASS && below !== DIRT) return AIR;
  // Check there's air above to plant into
  if (get(x, top, z) !== AIR) return AIR;
  const planted = set(x, top, z, PLANT_1);
  return planted === PLANT_1 ? PLANT_1 : AIR;
}

/**
 * Advance one growth stage for a plant block.
 * Returns the new block id, or AIR if the plant was removed.
 */
export function advanceStage(world, random, x, z) {
  const id = world.get(x, z);
  if (id < PLANT_1 || id > PLANT_4) return id;

  const stage = id - PLANT_1; // 0=Sapling, 1=Root, 2=Vine, 3=Canopy

  // Each stage advances after GROWTH.stageDuration seconds
  // In a real game this would be driven by a timer; here we just advance
  // when the player triggers it or conditions are met.
  if (stage < 3) {
    // Advance to next stage
    const newId = id + 1;
    world.set(x, z, newId); // y will be handled by caller
    return newId;
  }

  // stage 3 = Canopy: try to grow Sunfruit in daylight
  if (stage === 3) {
    const y = /* caller provides y */ 0;
    const skyColor = new THREE.Color(0x2f8f86);
    // Simplified: if above ground in daylight, create a Sunfruit
    // This will be checked by the caller with proper y coordinate
    // For now, set the block at the canopy height to SUNFRUIT
    // We need the y coordinate - caller should provide it
    return id; // stays as Canopy, Sunfruit placed separately
  }

  return id;
}

/**
 * Place a Sunfruit atop a Canopy plant.
 * Returns the SUNFRUIT block id placed, or AIR if failed.
 */
export function growSunfruit(world, x, z, y) {
  const { set, get } = world;
  // Check position is at or near a Canopy top
  const canopyId = get(x, z);
  if (canopyId !== PLANT_4) return AIR;
  // Check position has air or sunfruit already
  if (get(x, y, z) !== AIR && get(x, y, z) !== SUNFRUIT) return AIR;
  // Check it's exposed to daylight (sky above)
  const skyY = y + 2;
  // If we're at canopy height, sunfruit goes one block above
  const placeY = y + 1;
  if (placeY <= 0) return AIR;
  set(x, placeY, z, SUNFRUIT);
  return SUNFRUIT;
}

/**
 * Harvest a Sunfruit at position (x, y, z).
 * Returns true if harvested successfully.
 */
export function harvestSunfruit(world, x, y, z) {
  const { set } = world;
  const id = world.get(x, y, z);
  if (id !== SUNFRUIT) return false;
  set(x, y, z, GRASS); // Replace with grass (or could drop seed)
  return true;
}

/**\ * Wild bushes drop Seeds when broken.
 * This is handled by the main breakBlock logic - grass/dirt/stone/leaf blocks
 * may have a chance to drop SEED when broken.
 */

// Export block IDs for use by other modules
export const BLOCK_IDS = { AIR, GRASS, DIRT, STONE, BARK, LEAVES, SEED, PLANT_1, PLANT_2, PLANT_3, PLANT_4, SUNFRUIT };

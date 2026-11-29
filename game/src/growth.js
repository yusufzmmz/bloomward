// Vegetation growth: after world.js has laid down the island's soil and stone, this module grows
// the living layer on top of it. Trees are bark trunks with lumpy leaf crowns; bushes are low leaf
// mounds. Both are placed on flat, open grass so they read clearly from the first-person camera.

const PLANTING = { trees: 9, bushes: 16, treeSpacing: 5.4, bushSpacing: 2.8 };

/**
 * Plant trees and bushes into `world`.
 *
 * `world` supplies get/set/topAt plus the island's center and radius. `random` is the seeded
 * generator from world.js. `blocks` supplies the three block ids used here, so this module stays
 * free of terrain-generation constants.
 */
export function plantVegetation(world, random, blocks) {
  const { AIR, BARK, LEAVES } = blocks;
  const { center, radius } = world;
  const trees = [];

  // ---- trees: a handful of tall, open-grown trees spread across the island -------------------

  let attempts = 0;
  while (trees.length < PLANTING.trees && attempts < 900) {
    attempts += 1;
    const angle = random() * Math.PI * 2;
    const distance = radius * (0.12 + random() * 0.58);
    const x = Math.round(center.x + Math.cos(angle) * distance);
    const z = Math.round(center.z + Math.sin(angle) * distance);

    if (Math.hypot(x - center.x, z - center.z) < 4.5) continue;
    if (trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 5.4)) continue;

    const top = world.topAt(x, z);
    if (top < 0) continue;

    // A trunk on a steep slope would float or bury itself: ask for a gentle local patch.
    let flat = true;
    for (const [ox, oz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const neighbour = world.topAt(x + ox, z + oz);
      if (neighbour < 0 || Math.abs(neighbour - top) > 2) {
        flat = false;
        break;
      }
    }
    if (!flat) continue;

    const height = 4 + Math.floor(random() * 3);
    for (let y = top + 1; y <= top + height; y += 1) world.set(x, y, z, BARK);

    const crown = top + height;
    const leafRadius = 2.15 + random() * 0.45;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dz = -3; dz <= 3; dz += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          const reach = Math.sqrt(dx * dx + (dy * 1.35) ** 2 + dz * dz);
          if (reach > leafRadius) continue;
          if (world.get(x + dx, crown + dy, z + dz) !== AIR) continue;
          if (random() < 0.12) continue;
          world.set(x + dx, crown + dy, z + dz, LEAVES);
        }
      }
    }
    if (world.get(x, crown + 2, z) === AIR) world.set(x, crown + 2, z, LEAVES);

    trees.push({ x, z, top, height });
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
    if (trees.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 2.8)) continue;

    const top = world.topAt(x, z);
    if (top < 0) continue;

    const size = 1 + random() * 0.9;
    for (let dy = 0; dy <= 1; dy += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const reach = Math.sqrt(dx * dx + (dy * 0.75 + 0.35) ** 2 + dz * dz);
          if (reach > size + 0.45) continue;
          if (world.get(x + dx, top + 1 + dy, z + dz) !== AIR) continue;
          if (random() < 0.18) continue;
          world.set(x + dx, top + 1 + dy, z + dz, LEAVES);
        }
      }
    }
    placed += 1;
  }
}

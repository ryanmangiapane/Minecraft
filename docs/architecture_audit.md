# Architecture Audit

## Existing Core Modules

- [src/world.js](../src/world.js): terrain generation, chunk lifecycle, fluids, villages, portals
- [src/chunk.js](../src/chunk.js): coarse block mesh generation and special block rendering
- [src/player.js](../src/player.js): movement, collision, mining, placement, interaction
- [src/mobs.js](../src/mobs.js): spawn logic, AI, combat, villagers
- [src/blocks.js](../src/blocks.js): block ids, item ids, drops, tools, armor, food
- [src/main.js](../src/main.js): scene setup, HUD, inventory UI, audio, game loop

## Strengths

- modular separation between world, player, mobs, and rendering
- chunk-based terrain generation already exists
- enough gameplay systems exist to support a simulation-oriented sandbox
- current code is easy to iterate on without a build step

## Bottlenecks for a Full Microvoxel Rewrite

1. terrain storage is currently one id per block
2. chunk meshing assumes full cubes as the main primitive
3. collision assumes coarse occupancy first
4. world generation outputs discrete meter-scale layers
5. crafting is still heavily UI-driven

## Refactor Strategy

The migration should avoid a destructive big-bang rewrite.

Recommended sequence:

1. introduce sparse microvoxel overlays
2. migrate tool interactions to volume edits
3. make collision and raycasts micro-aware
4. add specialized meshing for micro terrain
5. convert selected generation features to native micro terrain
6. phase out coarse-only assumptions over time

## Implemented in This Iteration

- native overworld `MicroTerrainSystem`
- sparse `MicroVoxelField` override layer for edits and deposits
- micro-aware player and mob collision checks
- detailed voxel raycast path for tools
- shovel scoop + dump workflow
- pickaxe fracture workflow
- axe cluster chopping
- starter loadout expanded to include shovel, pickaxe, axe, and sword

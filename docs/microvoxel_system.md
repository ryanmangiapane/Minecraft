# Microvoxel System

## Goal

Evolve the game from coarse meter-scale blocks toward a matter-based sandbox where terrain can be sculpted volumetrically.

## Current Implementation

The codebase now includes two cooperating systems:

1. [src/microterrain.js](../src/microterrain.js) — native procedural micro-terrain rendering for the overworld
2. [src/microvoxel.js](../src/microvoxel.js) — sparse override storage for edits, carving, and deposits

- Each legacy 1×1×1 block volume can be represented as a **16×16×16** grid of micro-cells.
- A micro-cell therefore represents **1/16th of a block width**.
- Overworld terrain is no longer rendered as coarse terrain cubes.
- Coarse chunks remain for explicit block placements, doors, beds, portals, and similar authored blocks.
- Volumetric tools write sparse overrides on top of the native micro terrain.

This staged model is the safest path to a large-scale refactor because it:

1. preserves existing gameplay,
2. keeps world generation fast,
3. allows progressive migration of systems,
4. provides a real target format for future micro-terrain generation.

## Data Model

### Native Terrain

The overworld base terrain is sampled procedurally at micro scale from continuous noise and rendered chunk-by-chunk as exposed micro cells.

### Sparse Overrides

Each decomposed override block stores:

- key: `"x,y,z"` for the coarse parent block
- value: `Uint8Array(16 * 16 * 16)` material ids

That means edited terrain remains sparse in a `Map`, rather than storing the whole world densely.

## Rendering Strategy

The native micro terrain renders independently from the old chunk cube mesh:

- overworld terrain top surfaces are greedily merged into larger caps
- cliff transitions and native trees are emitted as compact instanced box volumes
- edited material is rendered as instanced micro-cubes through the sparse override layer
- only nearby terrain chunks and edited override blocks are rebuilt

## Collision Strategy

Player collision now queries microvoxel occupancy through continuous point sampling instead of only checking whole blocks. This allows partially carved terrain to remain solid where material still exists.

## Current Limitations

This is an **incremental migration**, not the final architecture.

Known limits:

- side walls are still emitted as compact box skirts rather than full volumetric greedy meshes
- fluids do not yet occupy micro-cells
- mobs still primarily navigate the coarse collision field
- structures, crafting, and authored blocks are still largely coarse-grid systems

## Planned Next Steps

1. Extend greedy meshing beyond top caps and skirts
2. Add local LOD for microvoxel terrain
3. Convert loose-surface generation to native micro terrain
4. Support micro-fluid occupancy
5. Migrate mob navigation to terrain samples instead of coarse block checks

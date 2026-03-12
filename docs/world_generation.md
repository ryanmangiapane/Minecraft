# World Generation Roadmap

## Current State

The overworld now uses native procedural micro terrain for its base landscape:

- continuous micro-scale surface sampling
- biome-based surface material layering
- exposed micro-cell terrain chunk rendering
- sparse override edits for digging and filling

Legacy coarse chunks still exist for authored objects and special block gameplay.

## Microvoxel Migration Strategy

A full rewrite of generation is risky. The current plan is to migrate in layers.

### Phase 1 — Native Micro Terrain Base

- overworld terrain renders as native micro cells
- coarse chunks are reserved for explicit authored blocks
- edited terrain is captured with sparse overrides
- tool interactions are already volumetric

This phase is now in place.

### Phase 2 — Richer Surface Detail

Next, convert select terrain bands into native fine detail:

- soft dirt caps
- slope smoothing
- carved banks and embankments
- rock outcrops
- better river edges

### Phase 3 — Erosion and Material Behavior

Introduce light simulation passes:

- loose material slumping
- surface smoothing
- rain-driven runoff hints
- snow accumulation layers

### Phase 4 — Organic Settlements

Villages should eventually be generated from terrain-aware material placement rather than prefab footprints.

Targets:

- variable foundations
- worn paths
- storage areas
- farms
- repair behavior
- terrain blending around structures

## Performance Constraints

Because 16× finer resolution increases geometry sharply, future generation work should prioritize:

- sparse storage
- greedy meshing
- selective refinement
- chunk-local remeshing
- asynchronous terrain jobs
- LOD bands for distant terrain

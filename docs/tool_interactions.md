# Tool Interactions

## Design Direction

Tools should manipulate **material volumes**, not single cubes.

The new implementation introduces a first pass toward that design.

## Current Volumetric Tools

### Shovel

Shovels now operate as a scoop brush:

- left click removes a rounded volume of loose material
- supported materials currently include dirt, grass, sand, gravel, snow, clay, and soul sand
- removed material is stored in a simple **loose material pouch** on the player
- right click with a shovel dumps stored material back into the world as a rounded pile

This enables:

- trench digging
- hole filling
- pile creation
- soft terrain shaping

### Pickaxe

Pickaxes now fracture hard material volumetrically:

- left click removes a noisy spherical cluster
- supported materials include stone, ores, sandstone, netherrack, bricks, and similar hard blocks
- mined material is accumulated and converted into normal drops over time

This creates a more geological feel than single-block mining.

### Axe

Axes now chop connected wood clusters instead of just removing one log at a time.

Current behavior:

- targets connected wood-family blocks
- clears a bounded cluster in one action
- drops normal wood items

This is an intermediate step toward true microvoxel trees and structural collapse.

### Sword

Sword combat is unchanged for now.

## Planned Extensions

1. directional melee arcs
2. stress-based fracture propagation for rock
3. tree stability and collapse
4. tool wear from removed material volume
5. environmental crafting with material contact rules

# Minecraft Clone

A browser-based Minecraft-inspired survival sandbox built with **Three.js** and **vanilla JavaScript**.

The game features a **smooth procedural overworld**, **noise-carved cave systems**, survival mechanics, crafting, combat, and the **Nether dimension** — all running entirely **in the browser with no server required**.

## Video Demo
[URL HERE]

---

# How to Run

```bash
cd minecraft
python3 -m http.server 8080
```

Then open:

http://localhost:8080

No build tools or server frameworks are required.

---

# Core Rendering Design Constraint

⚠️ Important for contributors and AI tools.

This project **does NOT use voxel terrain for the world surface or caves**.

Although the gameplay includes Minecraft-style mechanics, the terrain engine is **smooth mesh-based**.

### Rules

- Terrain uses **heightmap mesh generation**, not cube blocks
- Caves are carved from a **3D noise density field**
- Cave surfaces are extracted using **Marching Cubes**
- Terrain and caves must remain **smooth and organic**
- No visible cube faces should appear in cave geometry

Any modifications to world generation must **preserve this smooth terrain pipeline**.

---

# World Generation Pipeline

The world generation system uses two complementary pipelines.

## Overworld Terrain

```
Noise Layers
   ↓
Heightmap Generation
   ↓
Smooth Terrain Mesh
   ↓
Chunk Rendering
```

Key files:

```
src/nature/terrain.js
src/nature/biomes.js
src/nature/NatureRenderer.js
```

---

## Cave Generation

```
3D Noise Field
   ↓
Density Sampling
   ↓
Isosurface Extraction (Marching Cubes)
   ↓
Smooth Cave Mesh
```

Key files:

```
src/nature/caves.js
src/nature/marchingCubes.js
src/nature/caveEntrances.js
```

Caves are generated independently from block terrain and blended into the overworld mesh.

---

# Terrain & Cave Pipeline (Current)

The game currently uses a **smooth surface + smooth underground rendering pipeline**:

- overworld terrain is generated as a smooth heightmap mesh per chunk (`src/nature/terrain.js`)
- caves are carved from a 3D density field and meshed as smooth isosurfaces (`src/nature/caves.js`)
- cave surfaces are extracted with Marching Cubes (`src/nature/marchingCubes.js`)
- cave entrances and long tunnel funnels are blended into the terrain (`src/nature/caveEntrances.js`)
- chunk-based streaming and cave visibility toggling are managed by `NatureRenderer` (`src/nature/NatureRenderer.js`)

This keeps both the overworld and cave systems visually consistent with **smooth, organic terrain**.

Design notes live in:

- docs/architecture_audit.md
- docs/microvoxel_system.md
- docs/tool_interactions.md
- docs/world_generation.md

---

# Controls

| Input | Action |
|------|------|
| W / A / S / D | Move |
| Space | Jump / Swim up / Climb ladder |
| Left Shift | Sprint |
| E | Open/close inventory |
| 1–9 | Select hotbar slot |
| Scroll Wheel | Cycle hotbar slot |
| Left Click (hold) | Mine block / Attack mob |
| Right Click | Place block / Interact / Eat food / Equip armor |
| Escape | Close inventory |

Right-clicking works contextually: it opens crafting tables, furnaces, and enchanting tables; toggles doors; lets you sleep in beds; eats held food; equips armor; uses buckets and flint & steel; or places blocks.

---

# Features

## World Generation

- **6 biomes** — Plains, Forest, Desert, Snowy, Rocky, and Swamp
- **Smooth overworld terrain** generated from layered procedural noise
- **Smooth cave systems** carved from 3D noise density fields
- **Ore distribution** — Coal, Iron, Gold, Diamond, Redstone, Lapis, Emerald
- **Trees** — Oak, Birch, Spruce
- **Villages** with houses, paths, doors, and villagers
- **Underground lava pools** below y=10

---

## Survival Mechanics

- Health (20 HP)
- Hunger system with saturation
- Fall damage after 3.5 blocks
- Lava and fire damage
- Armor damage reduction
- Death and respawn at bed or world spawn

---

## Crafting & Smelting

- 2×2 crafting in inventory
- 3×3 crafting at crafting table
- 47 recipes
- Recipe Book with search
- Furnace smelting with fuel
- Drag-and-drop inventory

---

## Combat & Mobs

Hostile mobs:

- Zombie
- Skeleton
- Creeper
- Spider

Passive mobs:

- Pig
- Cow
- Chicken
- Villager

Includes knockback, hit flash, flee behavior, and light-based spawn suppression.

---

## The Nether

- Build a **4×5 obsidian portal frame**
- Light with **flint and steel**
- Stand inside for **3 seconds to travel**
- Netherrack terrain, lava oceans, soul sand, glowstone ceilings

---

## Fluids

- Water flows up to 4 blocks
- Infinite water sources
- Lava flows slower
- Buckets can pick up and place fluids

---

## Visuals & Audio

- Day/night cycle with sun and moon
- Exponential distance fog
- Dynamic torch lighting
- Cave darkness system
- Top-right survival HUD
- Procedural audio using Web Audio API
- First-person item animations

---

## Other Systems

- XP and leveling
- Enchanting table
- TNT explosions
- Beds and respawn points
- Ladders
- Doors
- Recipe Book UI
- Debug overlay (FPS, coordinates, chunk count)

---

# Project Structure

```
minecraft/
├── index.html
└── src/
    ├── main.js
    ├── world.js
    ├── chunk.js
    ├── player.js
    ├── blocks.js
    ├── inventory.js
    ├── crafting.js
    ├── textures.js
    ├── mobs.js
    ├── entities.js
    ├── noise.js
    └── nature/
        ├── NatureRenderer.js
        ├── terrain.js
        ├── caves.js
        ├── marchingCubes.js
        ├── caveEntrances.js
        ├── biomes.js
        └── caveBiomes.js
```

---

# Technologies

- Three.js (r163) — 3D rendering
- Web Audio API — Procedural sound
- ES Modules — No build step
- Canvas 2D — Procedural textures
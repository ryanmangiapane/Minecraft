# Minecraft Clone

A browser-based Minecraft clone built with Three.js and vanilla JavaScript. Features procedural world generation, survival mechanics, crafting, combat, and the Nether dimension — all running in the browser with no server required.

#### Video Demo: [URL HERE]

## How to Run

```bash
cd minecraft
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080) in your browser.

## Experimental Microvoxel Sandbox Layer

The project now includes a **native micro-terrain overworld** with sparse edit overlays.

- overworld terrain now renders as micro-cell chunks instead of meter-scale terrain cubes
- each legacy meter-scale block volume is represented at **16×16×16** micro-cell resolution
- coarse chunks are now mainly reserved for explicit placed blocks and special structures
- shovels scoop loose material volumetrically
- pickaxes fracture rock volumetrically
- axes clear connected wood clusters
- scooped loose material can be dumped back into the world as piles

Design notes live in:

- [docs/architecture_audit.md](docs/architecture_audit.md)
- [docs/microvoxel_system.md](docs/microvoxel_system.md)
- [docs/tool_interactions.md](docs/tool_interactions.md)
- [docs/world_generation.md](docs/world_generation.md)

## Controls

| Input | Action |
|-------|--------|
| **W / A / S / D** | Move |
| **Space** | Jump / Swim up / Climb ladder |
| **Left Shift** | Sprint |
| **E** | Open/close inventory |
| **1–9** | Select hotbar slot |
| **Scroll Wheel** | Cycle hotbar slot |
| **Left Click (hold)** | Mine block / Attack mob |
| **Right Click** | Place block / Interact / Eat food / Equip armor |
| **Escape** | Close inventory |

Right-clicking works contextually: it opens crafting tables, furnaces, and enchanting tables; toggles doors; lets you sleep in beds; eats held food; equips armor; uses buckets and flint & steel; or places blocks.

## Features

### World Generation
- **6 biomes** — Plains, Forest, Desert, Snowy, Rocky, and Swamp, each with unique terrain, vegetation, and surface blocks
- **Caves and ravines** carved with 3D noise
- **Ore distribution** — Coal, Iron, Gold, Diamond, Redstone, Lapis, and Emerald at realistic depth ranges
- **Trees** — Oak, Birch, and Spruce with distinct shapes
- **Villages** on plains with plank houses, stone floors, glass windows, doors, gravel paths, and wandering villagers
- **Underground lava pools** below y=10

### Survival Mechanics
- **Health** (20 HP) with regeneration when well-fed
- **Hunger** system with saturation, starvation damage, and sprint drain
- **Fall damage** after 3.5 blocks
- **Lava and fire** damage with burn-over-time
- **Armor** reduces damage (Leather, Iron, Gold, Diamond — 4 slots)
- **Death and respawn** at bed or world spawn

### Crafting & Smelting
- **2×2 crafting** in the inventory, **3×3** at a crafting table
- **47 recipes** — tools, armor, building blocks, utilities, combat items
- **Recipe Book** with search, categories, and auto-fill
- **Furnace** smelting with fuel system — smelt ores, cook food, make glass and bricks
- Drag-and-drop inventory with shift-click batch crafting

### Combat & Mobs
- **Hostile mobs** (spawn at night, burn in daylight):
  - **Zombie** — melee attacker, drops pork and rare iron
  - **Skeleton** — ranged bow attacks, drops bones and arrows
  - **Creeper** — explodes near the player, destroys blocks, drops gunpowder
  - **Spider** — fast, unaffected by sunlight, drops string
- **Passive mobs** (spawn during day):
  - **Pig**, **Cow**, **Chicken** — drop food and leather/feathers
  - **Villager** — wanders near village, drops emeralds
- Knockback, hit flash, flee behavior, light-based spawn suppression near torches

### The Nether
- Build a **4×5 obsidian portal frame**, light with flint and steel
- Stand on the portal for 3 seconds to travel between dimensions
- Netherrack terrain, lava oceans, soul sand, glowstone ceilings, nether gold ore

### Fluids
- **Water** flows up to 4 blocks from source, with infinite water source creation
- **Lava** flows similarly but slower
- Buckets can pick up and place fluid sources

### Visuals & Audio
- **Day/night cycle** with sun, moon, dynamic lighting, and sky color transitions
- **Dynamic torch lighting** with point lights
- **Cave darkness** that deepens underground, reduced by nearby torches
- **Procedural audio** — mining, eating, mob sounds, explosions, ambient noises via Web Audio API
- First-person held item with walk bob, swing, and eat animations

### Other Systems
- **XP and leveling** from mining ores and killing mobs
- **Enchanting table** for spending lapis to gain XP
- **TNT** — ignite to create explosions
- **Beds** — sleep through night, set respawn point
- **Ladders** — climbable
- **Doors** — right-click to open/close
- **Recipe Book** with category tabs and search filtering
- **Debug overlay** showing FPS, coordinates, chunk count, and more

## Project Structure

```
minecraft/
├── index.html          # Entry point — HTML, CSS, and UI layout
└── src/
    ├── main.js         # Game loop, rendering, UI wiring, day/night, sound
    ├── world.js        # Chunk management, terrain gen, biomes, villages, Nether, fluids
    ├── chunk.js        # 16×128×16 chunk meshing with face culling
    ├── player.js       # Camera, movement, physics, mining, block interaction
    ├── blocks.js       # Block/item definitions, drops, recipes, armor, food, tools
    ├── inventory.js    # Inventory, hotbar, armor slots, XP system
    ├── crafting.js     # Crafting grid logic and recipe matching
    ├── textures.js     # Procedural block textures (canvas-generated)
    ├── mobs.js         # Mob AI, spawning, meshes, combat, drops
    ├── entities.js     # Dropped item entities
    └── noise.js        # SimplexNoise and FBM utilities
```

## Technologies

- **Three.js** (r163) — 3D rendering
- **Web Audio API** — Procedural sound effects
- **ES Modules** — No build step, runs directly in the browser
- **Canvas 2D** — Procedural texture generation

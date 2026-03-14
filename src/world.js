/**
 * World - manages chunks, terrain generation, biomes, Nether dimension, and block access.
 * EXPANDED with new ores, biome features, Nether dimension portal system, and more.
 */
import * as THREE from 'three';
import { SimplexNoise, fbm } from './noise.js';
import { BlockType, isTransparent, isSolid } from './blocks.js';
import { Chunk, CHUNK_SIZE, CHUNK_HEIGHT } from './chunk.js';
import { MicroVoxelField, LOOSE_MATERIALS, HARD_MATERIALS, WOOD_MATERIALS, MICRO_UNIT, MICRO_RESOLUTION } from './microvoxel.js';
import { MicroTerrainSystem } from './microterrain.js';

const RENDER_DISTANCE = 5;
const SEA_LEVEL = 32;
const NATIVE_TREE_CELL_SIZE = 4;

export class World {
    constructor(scene, seed = 42) {
        this.scene = scene;
        this.seed = seed;
        this.chunks = new Map();

        this.terrainNoise = new SimplexNoise(seed);
        this.detailNoise = new SimplexNoise(seed + 1);
        this.treeNoise = new SimplexNoise(seed + 2);
        this.caveNoise = new SimplexNoise(seed + 3);
        this.oreNoise = new SimplexNoise(seed + 4);
        this.biomeNoise = new SimplexNoise(seed + 5);
        this.moistureNoise = new SimplexNoise(seed + 6);
        this.flowerNoise = new SimplexNoise(seed + 7);
        this.ravineNoise = new SimplexNoise(seed + 8);
        this.villageNoise = new SimplexNoise(seed + 9);

        this.generatedVillages = new Set(); // track village centers already spawned villagers
        this.pendingVillagers = []; // positions for main.js to spawn villagers
        this.openDoors = new Set(); // track which doors are open by "x,y,z" key
        this.removedNativeTrees = new Set();
        this.treeBoxCache = new Map(); // cache getNativeTreeBoxes results by tree id
        this.microvoxels = new MicroVoxelField(scene);
        this.nativeMicroTerrain = true;
        this.microTerrain = new MicroTerrainSystem(scene, this);

        // Nature renderer reference (set from main.js if active)
        this.natureRenderer = null;
        // Player-placed blocks overlay (used when nature renderer is active)
        this.placedBlocks = new Map(); // "x,y,z" → blockType

        this.waterFlowTimer = 0;
        this.lavaFlowTimer = 0;
        this.fluidSources = new Set(); // track player-placed fluid source positions

        // Nether dimension state
        this.dimension = 'overworld'; // 'overworld' or 'nether'
        this.netherChunks = new Map();
        this.netherTerrainNoise = new SimplexNoise(seed + 100);
        this.netherCaveNoise = new SimplexNoise(seed + 101);
        this.netherOreNoise = new SimplexNoise(seed + 102);
    }

    chunkKey(cx, cz) { return `${cx},${cz}`; }

    getActiveChunks() {
        return this.dimension === 'nether' ? this.netherChunks : this.chunks;
    }

    getChunk(cx, cz) {
        return this.getActiveChunks().get(this.chunkKey(cx, cz));
    }

    _blockKey(x, y, z) { return `${x},${y},${z}`; }

    getBlock(wx, wy, wz) {
        // When nature renderer is active, only return player-placed blocks
        if (this.natureRenderer && this.dimension === 'overworld') {
            const key = this._blockKey(wx, wy, wz);
            return this.placedBlocks.get(key) || BlockType.AIR;
        }
        const cx = Math.floor(wx / CHUNK_SIZE);
        const cz = Math.floor(wz / CHUNK_SIZE);
        const chunk = this.getChunk(cx, cz);
        if (!chunk) return BlockType.AIR;
        const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        return chunk.getBlock(lx, wy, lz);
    }

    getMaterialAtPosition(x, y, z, targetFluids = false) {
        const override = this.microvoxels.getOverrideAtPosition(x, y, z);
        if (override.hasEntry) return override.material;

        const wx = Math.floor(x);
        const wy = Math.floor(y);
        const wz = Math.floor(z);
        const structural = this.getBlock(wx, wy, wz);
        if (structural !== BlockType.AIR) {
            const isFluid = structural === BlockType.WATER || structural === BlockType.LAVA;
            if (!isFluid || targetFluids) return structural;
        }

        // Nature terrain: ground below surface, water at sea level
        if (this.natureRenderer && this.dimension === 'overworld') {
            const m = this.natureRenderer.getMaterialAtPosition(x, y, z);
            if (m === 1) return BlockType.STONE;
            if (m === 9) return BlockType.WATER;
            if (m === 24) return BlockType.LAVA;
            return BlockType.AIR;
        }

        if (this.nativeMicroTerrain && this.dimension === 'overworld') {
            return this.sampleGeneratedMicroMaterial(x, y, z, targetFluids);
        }

        return BlockType.AIR;
    }

    isSolidAtPosition(x, y, z) {
        // Check player-placed blocks first
        if (this.natureRenderer && this.dimension === 'overworld') {
            const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
            const key = this._blockKey(bx, by, bz);
            if (this.placedBlocks.has(key)) {
                const placed = this.placedBlocks.get(key);
                if (!isSolid(placed)) return false;
                // Sub-block AABB check for thin plank types
                const bounds = this._getBlockAABB(placed, bx, by, bz);
                if (bounds) return (x >= bounds.minX && x <= bounds.maxX &&
                                    y >= bounds.minY && y <= bounds.maxY &&
                                    z >= bounds.minZ && z <= bounds.maxZ);
                return true;
            }
            return this.natureRenderer.isSolidAtPosition(x, y, z);
        }

        // For chunk-based blocks, also check sub-block AABB
        const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
        const structural = this.getBlock(bx, by, bz);
        if (structural !== BlockType.AIR && isSolid(structural)) {
            const bounds = this._getBlockAABB(structural, bx, by, bz);
            if (bounds) return (x >= bounds.minX && x <= bounds.maxX &&
                                y >= bounds.minY && y <= bounds.maxY &&
                                z >= bounds.minZ && z <= bounds.maxZ);
            return true;
        }
        return isSolid(this.getMaterialAtPosition(x, y, z));
    }

    /**
     * Returns the actual AABB for thin plank blocks, or null for full-size blocks.
     * Coordinates are world-space.
     */
    _getBlockAABB(type, bx, by, bz) {
        const T = 0.0625; // 1/16

        // Horizontal beams: 0.5 wide × 0.0625 tall × 1 long (or full-width for doubles)
        // NS beams: half-width on X, full Z
        if (type === BlockType.PLANK_BEAM_NS || type === BlockType.BIRCH_PLANK_BEAM_NS || type === BlockType.SPRUCE_PLANK_BEAM_NS)
            return { minX: bx, maxX: bx + 0.5, minY: by, maxY: by + T, minZ: bz, maxZ: bz + 1 };
        // EW beams: full X, half-width on Z
        if (type === BlockType.PLANK_BEAM_EW || type === BlockType.BIRCH_PLANK_BEAM_EW || type === BlockType.SPRUCE_PLANK_BEAM_EW)
            return { minX: bx, maxX: bx + 1, minY: by, maxY: by + T, minZ: bz, maxZ: bz + 0.5 };
        // NS double: full X, full Z, thin Y
        if (type === BlockType.PLANK_BEAM_NS_DOUBLE || type === BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE || type === BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE)
            return { minX: bx, maxX: bx + 1, minY: by, maxY: by + T, minZ: bz, maxZ: bz + 1 };
        // EW double: full X, full Z, thin Y
        if (type === BlockType.PLANK_BEAM_EW_DOUBLE || type === BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE || type === BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE)
            return { minX: bx, maxX: bx + 1, minY: by, maxY: by + T, minZ: bz, maxZ: bz + 1 };

        // Vertical planks: 0.5 wide × 1 tall × 0.0625 thick (or full-width for doubles)
        // NS vert: half X, full Y, thin Z (flush to z=0 edge)
        if (type === BlockType.VERT_PLANK_NS || type === BlockType.BIRCH_VERT_PLANK_NS || type === BlockType.SPRUCE_VERT_PLANK_NS)
            return { minX: bx, maxX: bx + 0.5, minY: by, maxY: by + 1, minZ: bz, maxZ: bz + T };
        // EW vert: thin X, full Y, half Z (flush to x=0 edge)
        if (type === BlockType.VERT_PLANK_EW || type === BlockType.BIRCH_VERT_PLANK_EW || type === BlockType.SPRUCE_VERT_PLANK_EW)
            return { minX: bx, maxX: bx + T, minY: by, maxY: by + 1, minZ: bz, maxZ: bz + 0.5 };
        // NS double vert: full X, full Y, thin Z
        if (type === BlockType.VERT_PLANK_NS_DOUBLE || type === BlockType.BIRCH_VERT_PLANK_NS_DOUBLE || type === BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE)
            return { minX: bx, maxX: bx + 1, minY: by, maxY: by + 1, minZ: bz, maxZ: bz + T };
        // EW double vert: thin X, full Y, full Z
        if (type === BlockType.VERT_PLANK_EW_DOUBLE || type === BlockType.BIRCH_VERT_PLANK_EW_DOUBLE || type === BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE)
            return { minX: bx, maxX: bx + T, minY: by, maxY: by + 1, minZ: bz, maxZ: bz + 1 };

        // Slabs: half-height
        if (type === BlockType.OAK_SLAB || type === BlockType.COBBLE_SLAB)
            return { minX: bx, maxX: bx + 1, minY: by, maxY: by + 0.5, minZ: bz, maxZ: bz + 1 };

        return null; // full 1×1×1 block
    }

    raycastVoxel(origin, direction, maxDistance, targetFluids = false) {
        const pos = new THREE.Vector3();
        const prev = new THREE.Vector3().copy(origin);
        const step = MICRO_UNIT * 0.5;

        for (let t = 0; t < maxDistance; t += step) {
            pos.copy(origin).addScaledVector(direction, t);
            const material = this.getMaterialAtPosition(pos.x, pos.y, pos.z, targetFluids);
            if (material !== BlockType.AIR) {
                const structural = this.getBlock(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
                return {
                    x: Math.floor(pos.x),
                    y: Math.floor(pos.y),
                    z: Math.floor(pos.z),
                    block: material,
                    micro: structural === BlockType.AIR,
                    hitPoint: pos.clone(),
                    prevPoint: prev.clone(),
                };
            }
            prev.copy(pos);
        }
        return null;
    }

    setBlock(wx, wy, wz, type) {
        // When nature renderer is active, store in overlay map
        if (this.natureRenderer && this.dimension === 'overworld') {
            const key = this._blockKey(wx, wy, wz);
            if (type === BlockType.AIR) {
                this.placedBlocks.delete(key);
            } else {
                this.placedBlocks.set(key, type);
            }
            return;
        }
        const cx = Math.floor(wx / CHUNK_SIZE);
        const cz = Math.floor(wz / CHUNK_SIZE);
        const chunk = this.getChunk(cx, cz);
        if (!chunk) return;
        const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        chunk.setBlock(lx, wy, lz, type);
        if (lx === 0) this.markDirty(cx - 1, cz);
        if (lx === CHUNK_SIZE - 1) this.markDirty(cx + 1, cz);
        if (lz === 0) this.markDirty(cx, cz - 1);
        if (lz === CHUNK_SIZE - 1) this.markDirty(cx, cz + 1);
    }

    scoopLooseMaterial(center, radius = 0.45) {
        const removed = this.microvoxels.carveSphere(this, center, radius, LOOSE_MATERIALS, {
            hemisphereFloor: center.y - radius * 0.2,
            jitter: 0.05,
            baseSampler: (x, y, z) => this.sampleGeneratedMicroMaterial(x, y, z, false),
        });
        this.microTerrain.invalidateRegion(center.x, center.z, radius + 1);
        return removed;
    }

    fractureHardMaterial(center, radius = 0.4) {
        const removed = this.microvoxels.carveSphere(this, center, radius, HARD_MATERIALS, {
            jitter: 0.08,
            baseSampler: (x, y, z) => this.sampleGeneratedMicroMaterial(x, y, z, false),
        });
        this.microTerrain.invalidateRegion(center.x, center.z, radius + 1);
        return removed;
    }

    depositLooseMaterial(center, radius, material, cellBudget) {
        const placed = this.microvoxels.fillSphere(center, radius, material, cellBudget, {
            hemisphereCeiling: center.y + radius * 0.35,
        });
        if (placed > 0) this.microTerrain.invalidateRegion(center.x, center.z, radius + 1);
        return placed;
    }

    chopWoodCluster(x, y, z, maxBlocks = 24) {
        const startType = this.getBlock(x, y, z);
        if (!WOOD_MATERIALS.has(startType)) return [];

        const removed = [];
        const queue = [[x, y, z]];
        const visited = new Set([`${x},${y},${z}`]);

        while (queue.length > 0 && removed.length < maxBlocks) {
            const [cx, cy, cz] = queue.shift();
            const type = this.getBlock(cx, cy, cz);
            if (!WOOD_MATERIALS.has(type)) continue;
            this.setBlock(cx, cy, cz, BlockType.AIR);
            removed.push({ x: cx, y: cy, z: cz, type });

            for (let dx = -1; dx <= 1; dx++) {
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dz = -1; dz <= 1; dz++) {
                        if (dx === 0 && dy === 0 && dz === 0) continue;
                        const nx = cx + dx;
                        const ny = cy + dy;
                        const nz = cz + dz;
                        const key = `${nx},${ny},${nz}`;
                        if (visited.has(key)) continue;
                        visited.add(key);
                        if (WOOD_MATERIALS.has(this.getBlock(nx, ny, nz))) queue.push([nx, ny, nz]);
                    }
                }
            }
        }

        return removed;
    }

    toggleDoor(wx, wy, wz) {
        // Find the bottom block of the door
        if (this.getBlock(wx, wy - 1, wz) === BlockType.DOOR) {
            wy = wy - 1; // clicked top half, use bottom
        }
        const key = `${wx},${wy},${wz}`;
        if (this.openDoors.has(key)) {
            this.openDoors.delete(key);
        } else {
            this.openDoors.add(key);
        }
        // Mark chunk dirty so mesh rebuilds with new door state
        const cx = Math.floor(wx / CHUNK_SIZE);
        const cz = Math.floor(wz / CHUNK_SIZE);
        this.markDirty(cx, cz);
    }

    markDirty(cx, cz) {
        const chunk = this.getChunk(cx, cz);
        if (chunk) chunk.dirty = true;
    }

    /* ---------- Overworld Terrain ---------- */

    quantizeMicro(value) {
        return Math.round(value / MICRO_UNIT) * MICRO_UNIT;
    }

    getNativeTreeInCell(cellX, cellZ) {
        const cellSize = NATIVE_TREE_CELL_SIZE;
        const centerX = cellX * cellSize + cellSize * 0.5;
        const centerZ = cellZ * cellSize + cellSize * 0.5;
        const jitterX = this.treeNoise.noise2D(cellX * 1.31 + 70, cellZ * 1.31 + 70) * 0.9;
        const jitterZ = this.treeNoise.noise2D(cellX * 1.31 + 170, cellZ * 1.31 + 170) * 0.9;
        const x = centerX + jitterX;
        const z = centerZ + jitterZ;
        const biome = this.getBiome(Math.floor(x), Math.floor(z));
        if (!['forest', 'plains', 'snowy', 'swamp'].includes(biome)) return null;

        const density = this.treeNoise.noise2D(cellX * 0.53 + 400, cellZ * 0.53 + 400);
        const threshold = biome === 'forest' ? 0.02 : biome === 'swamp' ? 0.12 : biome === 'snowy' ? 0.28 : 0.72;
        if (density < threshold) return null;

        const baseY = this.quantizeMicro(this.getMicroSurfaceHeight(x, z));
        if (baseY <= SEA_LEVEL + 0.4) return null;

        const type = biome === 'snowy'
            ? 'spruce'
            : (biome === 'plains' && this.treeNoise.noise2D(cellX * 0.91 + 900, cellZ * 0.91 + 900) > 0.55 ? 'birch' : 'oak');
        const trunkHeight = this.quantizeMicro(type === 'spruce'
            ? 2.75 + (this.treeNoise.noise2D(cellX * 0.8 + 30, cellZ * 0.8 + 30) + 1) * 0.7
            : 2.2 + (this.treeNoise.noise2D(cellX * 0.8 + 130, cellZ * 0.8 + 130) + 1) * 0.55);
        const id = `${cellX},${cellZ}`;
        // deterministic random helper seeded from cell position
        const rng = (offset) => this.treeNoise.noise2D(cellX * 0.73 + offset, cellZ * 0.73 + offset * 0.61 + 333);
        return { id, x, z, biome, type, baseY, trunkHeight, cellX, cellZ, rng };
    }

    getNativeTreeBoxes(tree) {
        // Use cache to avoid regenerating many boxes per collision query
        if (this.treeBoxCache.has(tree.id)) return this.treeBoxCache.get(tree.id);

        const trunkType = tree.type === 'birch' ? BlockType.BIRCH_WOOD : tree.type === 'spruce' ? BlockType.SPRUCE_WOOD : BlockType.WOOD;
        const leafType = tree.type === 'birch' ? BlockType.BIRCH_LEAVES : tree.type === 'spruce' ? BlockType.SPRUCE_LEAVES : BlockType.LEAVES;
        const q = (v) => this.quantizeMicro(v);
        const rng = tree.rng;
        const boxes = [];

        if (tree.type === 'spruce') {
            this._buildSpruceTree(tree, trunkType, leafType, q, rng, boxes);
        } else if (tree.type === 'birch') {
            this._buildBirchTree(tree, trunkType, leafType, q, rng, boxes);
        } else {
            this._buildOakTree(tree, trunkType, leafType, q, rng, boxes);
        }

        // Cache and limit cache size
        if (this.treeBoxCache.size > 200) this.treeBoxCache.clear();
        this.treeBoxCache.set(tree.id, boxes);
        return boxes;
    }

    // ── Helper: place a wood segment along a direction ──────────────────
    _branchSegment(boxes, type, q, cx, cy, cz, dx, dy, dz, length, thickness) {
        const MU = MICRO_UNIT;
        const steps = Math.max(2, Math.round(length / MU));
        const stepLen = length / steps;
        let px = cx, py = cy, pz = cz;
        const hw = thickness * 0.5;
        // Each step places a small cube; overlap gives a continuous branch
        for (let i = 0; i < steps; i++) {
            const bw = q(Math.max(thickness, Math.abs(dx) * stepLen + thickness));
            const bh = q(Math.max(thickness, Math.abs(dy) * stepLen + thickness));
            const bd = q(Math.max(thickness, Math.abs(dz) * stepLen + thickness));
            boxes.push({ type,
                x: q(px - bw * 0.5), y: q(py - bh * 0.5), z: q(pz - bd * 0.5),
                w: bw, h: bh, d: bd });
            px += dx * stepLen;
            py += dy * stepLen;
            pz += dz * stepLen;
        }
        return { x: px, y: py, z: pz };
    }

    // ── Helper: add a rounded leaf cluster made of many small boxes ─────
    _leafCluster(boxes, leafType, q, cx, cy, cz, radius, rng, seed) {
        const MU = MICRO_UNIT;
        const r = radius;
        const r2 = r * r;
        // Step through the bounding cube; use larger step for perf but still detailed
        const step = MU * 3;
        for (let dy = -r; dy <= r; dy += step) {
            for (let dx = -r; dx <= r; dx += step) {
                for (let dz = -r; dz <= r; dz += step) {
                    const dist2 = dx * dx + dy * dy + dz * dz;
                    // Slight noise to break up the sphere
                    const noiseVal = rng(seed + dx * 17.3 + dz * 31.7 + dy * 7.1);
                    const threshold = r2 * (0.7 + noiseVal * 0.35);
                    if (dist2 > threshold) continue;
                    boxes.push({
                        type: leafType,
                        x: q(cx + dx - step * 0.5),
                        y: q(cy + dy - step * 0.5),
                        z: q(cz + dz - step * 0.5),
                        w: q(step), h: q(step), d: q(step),
                    });
                }
            }
        }
    }

    // ── OAK: thick trunk with spreading branches ────────────────────────
    _buildOakTree(tree, trunkType, leafType, q, rng, boxes) {
        const MU = MICRO_UNIT;
        const tx = tree.x, tz = tree.z;
        const baseY = tree.baseY;
        const trunkH = tree.trunkHeight;

        // Tapered trunk: wider at base, narrower at top
        const baseWidth = q(0.3125);   // 5 micro-cells
        const topWidth  = q(0.1875);   // 3 micro-cells
        const trunkSteps = Math.round(trunkH / MU);
        for (let i = 0; i < trunkSteps; i++) {
            const t = i / trunkSteps;
            const w = q(baseWidth * (1 - t) + topWidth * t);
            const hw = w * 0.5;
            const y = baseY + i * MU;
            boxes.push({ type: trunkType, x: q(tx - hw), y: q(y), z: q(tz - hw), w: w, h: q(MU), d: w });
        }

        // Slight trunk lean for natural look
        const leanX = rng(500) * 0.06;
        const leanZ = rng(501) * 0.06;

        // Root flare: wider base segments at ground level
        for (let r = 0; r < 3; r++) {
            const angle = (r / 3) * Math.PI * 2 + rng(510 + r) * 0.5;
            const rx = Math.cos(angle) * q(0.12);
            const rz = Math.sin(angle) * q(0.12);
            const rw = q(0.125);
            boxes.push({ type: trunkType, x: q(tx + rx - rw * 0.5), y: baseY, z: q(tz + rz - rw * 0.5),
                          w: rw, h: q(MU * 3), d: rw });
        }

        // Branch configuration: 3-5 main branches
        const numBranches = 3 + Math.round((rng(600) + 1) * 1); // 3-5
        const trunkTop = baseY + trunkH;

        for (let b = 0; b < numBranches; b++) {
            const branchSeed = 700 + b * 100;
            // Branches emerge from upper 40-80% of trunk
            const attachT = 0.4 + (rng(branchSeed) + 1) * 0.2;
            const attachY = baseY + trunkH * attachT;
            const attachX = tx + leanX * attachT;
            const attachZ = tz + leanZ * attachT;

            // Direction: spread outward and upward
            const angle = (b / numBranches) * Math.PI * 2 + rng(branchSeed + 1) * 0.6;
            const spreadAngle = 0.35 + rng(branchSeed + 2) * 0.15; // angle from vertical
            const dx = Math.cos(angle) * Math.sin(spreadAngle);
            const dy = Math.cos(spreadAngle);
            const dz = Math.sin(angle) * Math.sin(spreadAngle);

            // Branch length varies
            const branchLen = q(0.6 + (rng(branchSeed + 3) + 1) * 0.4);
            const branchThick = q(0.125);

            const tip = this._branchSegment(boxes, trunkType, q,
                attachX, attachY, attachZ, dx, dy, dz, branchLen, branchThick);

            // Sub-branch from midpoint
            const subLen = q(0.3 + (rng(branchSeed + 10) + 1) * 0.2);
            const subAngle = angle + (rng(branchSeed + 11) > 0 ? 0.8 : -0.8);
            const subDx = Math.cos(subAngle) * 0.6;
            const subDy = 0.5;
            const subDz = Math.sin(subAngle) * 0.6;
            const norm = Math.sqrt(subDx * subDx + subDy * subDy + subDz * subDz);
            const midX = attachX + dx * branchLen * 0.5;
            const midY = attachY + dy * branchLen * 0.5;
            const midZ = attachZ + dz * branchLen * 0.5;
            const subTip = this._branchSegment(boxes, trunkType, q,
                midX, midY, midZ,
                subDx / norm, subDy / norm, subDz / norm,
                subLen, q(MU));

            // Leaf clusters at branch tip
            const leafRadius = q(0.5 + (rng(branchSeed + 5) + 1) * 0.18);
            this._leafCluster(boxes, leafType, q, tip.x, tip.y + leafRadius * 0.3, tip.z,
                              leafRadius, rng, branchSeed + 20);

            // Leaf cluster at sub-branch tip
            const subLeafR = q(0.32 + (rng(branchSeed + 15) + 1) * 0.12);
            this._leafCluster(boxes, leafType, q, subTip.x, subTip.y + subLeafR * 0.3, subTip.z,
                              subLeafR, rng, branchSeed + 30);
        }

        // Crown cluster at the very top of the trunk
        const crownRadius = q(0.55 + (rng(650) + 1) * 0.15);
        this._leafCluster(boxes, leafType, q,
            tx + leanX, trunkTop + crownRadius * 0.2, tz + leanZ,
            crownRadius, rng, 660);

        return boxes;
    }

    // ── BIRCH: slender trunk, upward branches, smaller clusters ─────────
    _buildBirchTree(tree, trunkType, leafType, q, rng, boxes) {
        const MU = MICRO_UNIT;
        const tx = tree.x, tz = tree.z;
        const baseY = tree.baseY;
        const trunkH = tree.trunkHeight;

        // Slender straight trunk
        const trunkW = q(0.1875);  // 3 micro-cells
        const trunkSteps = Math.round(trunkH / MU);
        for (let i = 0; i < trunkSteps; i++) {
            const y = baseY + i * MU;
            const hw = trunkW * 0.5;
            boxes.push({ type: trunkType, x: q(tx - hw), y: q(y), z: q(tz - hw), w: trunkW, h: q(MU), d: trunkW });
        }

        // Birch bark marks (thin extra segments on trunk for visual texture)
        for (let m = 0; m < 4; m++) {
            const markY = baseY + trunkH * (0.15 + m * 0.2) + rng(1300 + m) * trunkH * 0.05;
            const markAngle = rng(1310 + m) * Math.PI;
            const markOff = trunkW * 0.5;
            boxes.push({ type: trunkType,
                x: q(tx + Math.cos(markAngle) * markOff - MU * 0.5),
                y: q(markY),
                z: q(tz + Math.sin(markAngle) * markOff - MU * 0.5),
                w: q(MU), h: q(MU * 2), d: q(MU) });
        }

        const trunkTop = baseY + trunkH;

        // 4-6 upward-reaching branches
        const numBranches = 4 + Math.round((rng(800) + 1) * 1);
        for (let b = 0; b < numBranches; b++) {
            const bSeed = 900 + b * 80;
            const attachT = 0.5 + (rng(bSeed) + 1) * 0.2;
            const attachY = baseY + trunkH * attachT;

            const angle = (b / numBranches) * Math.PI * 2 + rng(bSeed + 1) * 0.4;
            // Birch branches go more upward
            const spread = 0.2 + rng(bSeed + 2) * 0.1;
            const dx = Math.cos(angle) * Math.sin(spread);
            const dy = Math.cos(spread);
            const dz = Math.sin(angle) * Math.sin(spread);

            const branchLen = q(0.4 + (rng(bSeed + 3) + 1) * 0.25);
            const tip = this._branchSegment(boxes, trunkType, q,
                tx, attachY, tz, dx, dy, dz, branchLen, q(MU));

            // Smaller leaf clusters
            const leafR = q(0.35 + (rng(bSeed + 5) + 1) * 0.1);
            this._leafCluster(boxes, leafType, q, tip.x, tip.y + leafR * 0.2, tip.z,
                              leafR, rng, bSeed + 20);
        }

        // Top crown, narrower and taller
        const crR = q(0.4 + (rng(850) + 1) * 0.1);
        this._leafCluster(boxes, leafType, q, tx, trunkTop + crR * 0.15, tz,
                          crR, rng, 860);
        // Small spire on top
        this._leafCluster(boxes, leafType, q, tx, trunkTop + crR * 0.6, tz,
                          q(crR * 0.6), rng, 870);

        return boxes;
    }

    // ── SPRUCE: conical with whorled branches ───────────────────────────
    _buildSpruceTree(tree, trunkType, leafType, q, rng, boxes) {
        const MU = MICRO_UNIT;
        const tx = tree.x, tz = tree.z;
        const baseY = tree.baseY;
        const trunkH = tree.trunkHeight;

        // Straight trunk
        const trunkW = q(0.25);
        const trunkSteps = Math.round(trunkH / MU);
        for (let i = 0; i < trunkSteps; i++) {
            const y = baseY + i * MU;
            const hw = trunkW * 0.5;
            boxes.push({ type: trunkType, x: q(tx - hw), y: q(y), z: q(tz - hw), w: trunkW, h: q(MU), d: trunkW });
        }

        const trunkTop = baseY + trunkH;

        // Whorled branches: tiers of 3-4 branches every ~0.5 blocks up the trunk
        const tierSpacing = q(0.4375); // 7 micro-cells
        const firstTier = baseY + trunkH * 0.2;
        const numTiers = Math.round((trunkH * 0.85) / (tierSpacing || MU));

        for (let tier = 0; tier < numTiers; tier++) {
            const tierY = firstTier + tier * tierSpacing;
            if (tierY >= trunkTop - MU * 2) break;

            // How far up the tree (0=bottom, 1=top) — affects branch length & leaf radius
            const tFrac = (tierY - baseY) / trunkH;
            const tierBranches = 3 + (tier % 2); // alternate 3 and 4
            const rotOffset = rng(1100 + tier * 10) * Math.PI * 0.5;

            for (let b = 0; b < tierBranches; b++) {
                const bSeed = 1200 + tier * 50 + b * 13;
                const angle = rotOffset + (b / tierBranches) * Math.PI * 2;

                // Branches angle slightly downward, shorter near top
                const spread = 1.1 + rng(bSeed + 1) * 0.15; // past horizontal
                const dx = Math.cos(angle) * Math.sin(spread);
                const dy = Math.cos(spread);
                const dz = Math.sin(angle) * Math.sin(spread);

                // Branch length decreases toward top → conical shape
                const maxLen = (1 - tFrac) * 0.9 + 0.15;
                const branchLen = q(maxLen * (0.8 + rng(bSeed + 3) * 0.2));
                const tip = this._branchSegment(boxes, trunkType, q,
                    tx, tierY, tz, dx, dy, dz, branchLen, q(MU));

                // Needle clusters along the branch
                const clusterR = q(0.2 + (1 - tFrac) * 0.18 + rng(bSeed + 5) * 0.05);
                this._leafCluster(boxes, leafType, q, tip.x, tip.y + clusterR * 0.15, tip.z,
                                  clusterR, rng, bSeed + 20);

                // Mid-branch cluster for density
                if (branchLen > 0.3) {
                    const midX = tx + dx * branchLen * 0.5;
                    const midY = tierY + dy * branchLen * 0.5;
                    const midZ = tz + dz * branchLen * 0.5;
                    const midR = q(clusterR * 0.7);
                    this._leafCluster(boxes, leafType, q, midX, midY + midR * 0.1, midZ,
                                      midR, rng, bSeed + 30);
                }
            }
        }

        // Pointed spire at top
        this._leafCluster(boxes, leafType, q, tx, trunkTop, tz,
                          q(0.25), rng, 1400);
        this._leafCluster(boxes, leafType, q, tx, trunkTop + q(0.2), tz,
                          q(0.15), rng, 1410);

        return boxes;
    }

    getNativeTreesForChunk(cx, cz, padding = 2) {
        const chunkMinX = cx * CHUNK_SIZE - padding;
        const chunkMaxX = (cx + 1) * CHUNK_SIZE + padding;
        const chunkMinZ = cz * CHUNK_SIZE - padding;
        const chunkMaxZ = (cz + 1) * CHUNK_SIZE + padding;
        const minCellX = Math.floor(chunkMinX / NATIVE_TREE_CELL_SIZE);
        const maxCellX = Math.floor(chunkMaxX / NATIVE_TREE_CELL_SIZE);
        const minCellZ = Math.floor(chunkMinZ / NATIVE_TREE_CELL_SIZE);
        const maxCellZ = Math.floor(chunkMaxZ / NATIVE_TREE_CELL_SIZE);
        const trees = [];

        for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
            for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
                const tree = this.getNativeTreeInCell(cellX, cellZ);
                if (!tree || this.removedNativeTrees.has(tree.id)) continue;
                trees.push(tree);
            }
        }

        return trees;
    }

    getNativeTreeAtPoint(x, y, z) {
        const searchR = 3; // branches can extend further than old box trees
        const minCellX = Math.floor((x - searchR) / NATIVE_TREE_CELL_SIZE);
        const maxCellX = Math.floor((x + searchR) / NATIVE_TREE_CELL_SIZE);
        const minCellZ = Math.floor((z - searchR) / NATIVE_TREE_CELL_SIZE);
        const maxCellZ = Math.floor((z + searchR) / NATIVE_TREE_CELL_SIZE);

        for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
            for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
                const tree = this.getNativeTreeInCell(cellX, cellZ);
                if (!tree || this.removedNativeTrees.has(tree.id)) continue;

                // Quick bounding-volume reject before iterating all boxes
                const dx = x - tree.x, dz = z - tree.z;
                if (dx * dx + dz * dz > 4) continue;                // > 2 blocks away horizontally
                if (y < tree.baseY - 0.1 || y > tree.baseY + tree.trunkHeight + 2) continue; // outside height range

                const boxes = this.getNativeTreeBoxes(tree);
                for (const box of boxes) {
                    if (x >= box.x && x <= box.x + box.w &&
                        y >= box.y && y <= box.y + box.h &&
                        z >= box.z && z <= box.z + box.d) {
                        return tree;
                    }
                }
            }
        }

        return null;
    }

    fellNativeTreeAt(x, y, z) {
        const tree = this.getNativeTreeAtPoint(x, y, z);
        if (!tree) return null;
        this.removedNativeTrees.add(tree.id);
        this.treeBoxCache.delete(tree.id);
        this.microTerrain.invalidateRegion(tree.x, tree.z, 3);
        return tree;
    }

    getMicroSurfaceHeight(wx, wz) {
        const biome = this.getBiome(Math.floor(wx), Math.floor(wz));
        const baseHeight = this.getHeight(Math.floor(wx), Math.floor(wz));
        const fine = this.detailNoise.noise2D(wx * 0.18, wz * 0.18) * 0.18;
        const ripple = this.terrainNoise.noise2D(wx * 0.08 + 400, wz * 0.08 + 400) * 0.1;
        let surface = baseHeight + fine + ripple;
        if (biome === 'plains') surface += this.detailNoise.noise2D(wx * 0.35 + 50, wz * 0.35 + 50) * 0.03;
        if (biome === 'rocky') surface += Math.max(0, this.terrainNoise.noise2D(wx * 0.11 + 900, wz * 0.11 + 900)) * 0.45;
        return Math.max(1, surface);
    }

    sampleGeneratedMicroMaterial(x, y, z, targetFluids = false) {
        if (this.dimension !== 'overworld') return BlockType.AIR;
        if (y < 1) return BlockType.BEDROCK;

        const biome = this.getBiome(Math.floor(x), Math.floor(z));
        // Quantize surface to MICRO_UNIT cell boundaries, matching the renderer
        // so collision and visual terrain agree exactly.
        const rawSurface = this.getMicroSurfaceHeight(x, z);
        const surface = (Math.floor(rawSurface * MICRO_RESOLUTION) + 1) / MICRO_RESOLUTION;

        // Caves in the micro terrain are still procedural, but softer than the coarse system.
        if (y < surface - 1.6) {
            const cave = this.caveNoise.noise3D(x * 0.11, y * 0.11, z * 0.11);
            if (cave > 0.58) return BlockType.AIR;
        }

        if (y > surface) {
            const tree = this.getNativeTreeAtPoint(x, y, z);
            if (tree) {
                const boxes = this.getNativeTreeBoxes(tree);
                for (const box of boxes) {
                    if (x >= box.x && x <= box.x + box.w &&
                        y >= box.y && y <= box.y + box.h &&
                        z >= box.z && z <= box.z + box.d) {
                        return box.type;
                    }
                }
            }
            if (y <= SEA_LEVEL) return targetFluids ? BlockType.WATER : BlockType.AIR;
            return BlockType.AIR;
        }

        const depth = surface - y;
        if (biome === 'desert') return depth < 1.6 ? BlockType.SAND : (depth < 3.5 ? BlockType.SANDSTONE : BlockType.STONE);
        if (biome === 'snowy') return depth < 0.5 ? BlockType.SNOW : (depth < 2.2 ? BlockType.DIRT : BlockType.STONE);
        if (biome === 'rocky') return depth < 1.4 ? BlockType.GRAVEL : BlockType.STONE;
        if (biome === 'swamp') return depth < 1.3 ? BlockType.GRASS : (depth < 3 ? BlockType.DIRT : BlockType.STONE);
        return depth < 0.9 ? BlockType.GRASS : (depth < 3.0 ? BlockType.DIRT : BlockType.STONE);
    }

    getHeight(wx, wz) {
        const biome = this.getBiome(wx, wz);
        const scale = 0.008;
        const detailScale = 0.03;
        let h = fbm(this.terrainNoise, wx * scale, wz * scale, 5, 2, 0.5);
        h = (h + 1) * 0.5;
        const detail = this.detailNoise.noise2D(wx * detailScale, wz * detailScale) * 0.15;
        h += detail;
        if (biome === 'plains') {
            // Plains: completely flat, no mountains, minimal variation
            return Math.floor(h * 4 + 39);
        }
        const mountainFactor = fbm(this.terrainNoise, wx * 0.003 + 100, wz * 0.003 + 100, 3);
        const mountain = Math.max(0, mountainFactor) * 0.4;
        h += mountain;
        if (biome === 'desert') h = h * 0.85 + 0.05;
        else if (biome === 'snowy') h += 0.08;
        else if (biome === 'rocky') h += 0.16;
        else if (biome === 'forest') h += 0.04;
        else if (biome === 'swamp') h = h * 0.7 + 0.15;
        return Math.floor(h * 50 + 20);
    }

    getBiome(wx, wz) {
        // Force plains near spawn for easier testing
        if (wx * wx + wz * wz < 80 * 80) return 'plains';
        const biomeVal = fbm(this.biomeNoise, wx * 0.0022, wz * 0.0022, 4);
        const moisture = this.moistureNoise.noise2D(wx * 0.004, wz * 0.004);
        if (biomeVal > 0.35) return 'snowy';
        if (biomeVal < -0.45) return 'desert';
        if (biomeVal > 0.08 && moisture < -0.05) return 'rocky';
        if (moisture > 0.35) return 'swamp';
        if (moisture > 0.15) return 'forest';
        return 'plains';
    }

    generateChunk(cx, cz) {
        const chunks = this.getActiveChunks();
        const key = this.chunkKey(cx, cz);
        if (chunks.has(key)) return chunks.get(key);

        if (this.dimension === 'nether') return this.generateNetherChunk(cx, cz);

        const chunk = new Chunk(cx, cz);
        if (this.nativeMicroTerrain) {
            // In native micro terrain mode, coarse chunks only hold explicit block placements
            // such as doors, beds, and future structures. Terrain is rendered and queried from
            // the micro terrain system instead of filling meter-scale cubes.
            chunk.dirty = false;
            chunks.set(key, chunk);
            return chunk;
        }

        const worldX = cx * CHUNK_SIZE;
        const worldZ = cz * CHUNK_SIZE;

        for (let lz = 0; lz < CHUNK_SIZE; lz++) {
            for (let lx = 0; lx < CHUNK_SIZE; lx++) {
                const wx = worldX + lx;
                const wz = worldZ + lz;
                const height = this.getHeight(wx, wz);
                const biome = this.getBiome(wx, wz);

                for (let y = 0; y < CHUNK_HEIGHT; y++) {
                    let type = BlockType.AIR;

                    if (y === 0) {
                        type = BlockType.BEDROCK;
                    } else if (y < height - 4) {
                        type = BlockType.STONE;
                    } else if (y < height) {
                        if (biome === 'desert') type = BlockType.SAND;
                        else if (biome === 'rocky') type = BlockType.STONE;
                        else if (biome === 'swamp') type = BlockType.DIRT;
                        else type = BlockType.DIRT;
                    } else if (y === height) {
                        if (biome === 'desert') type = BlockType.SAND;
                        else if (biome === 'snowy') type = BlockType.SNOW;
                        else if (biome === 'rocky') type = height > 52 ? BlockType.STONE : BlockType.GRAVEL;
                        else if (biome === 'swamp') type = height <= SEA_LEVEL ? BlockType.DIRT : BlockType.GRASS;
                        else if (height < SEA_LEVEL - 1) type = BlockType.SAND;
                        else if (height > 65) type = BlockType.SNOW;
                        else type = BlockType.GRASS;
                    } else if (y <= SEA_LEVEL && height < SEA_LEVEL) {
                        type = BlockType.WATER;
                    }

                    // Caves
                    if (y > 1 && y < height - 1) {
                        const cave = this.caveNoise.noise3D(wx * 0.05, y * 0.05, wz * 0.05);
                        if (cave > 0.55) type = BlockType.AIR;
                    }

                    // Ravines
                    if (y > 5 && y < height - 2) {
                        const rv = this.ravineNoise.noise3D(wx * 0.02, y * 0.08, wz * 0.02);
                        const rv2 = this.ravineNoise.noise3D(wx * 0.03 + 500, y * 0.03, wz * 0.03 + 500);
                        if (rv > 0.72 && rv2 > 0.3) type = BlockType.AIR;
                    }

                    // Lava pools deep underground
                    if (type === BlockType.AIR && y > 1 && y <= 10) {
                        const lava = this.caveNoise.noise3D(wx * 0.08 + 300, y * 0.12, wz * 0.08 + 300);
                        if (lava > 0.45) type = BlockType.LAVA;
                    }

                    // Ore generation
                    if (type === BlockType.STONE) {
                        type = this.generateOre(wx, y, wz, type);
                    }

                    // Clay near water
                    if (type === BlockType.DIRT && y >= SEA_LEVEL - 3 && y <= SEA_LEVEL && biome === 'swamp') {
                        const c = this.oreNoise.noise3D(wx * 0.2 + 600, y * 0.2, wz * 0.2 + 600);
                        if (c > 0.5) type = BlockType.CLAY;
                    }

                    chunk.setBlock(lx, y, lz, type);
                }
            }
        }

        // Trees, flowers, grass, cacti, sugar cane
        this.decorateChunk(chunk, cx, cz);

        // Village structures
        this.generateVillageInChunk(chunk, cx, cz);

        chunk.dirty = true;
        chunks.set(key, chunk);

        // Mark neighboring chunks dirty so boundary faces render correctly
        this.markDirty(cx - 1, cz);
        this.markDirty(cx + 1, cz);
        this.markDirty(cx, cz - 1);
        this.markDirty(cx, cz + 1);

        return chunk;
    }

    generateOre(wx, y, wz, current) {
        // Coal: y 5-60
        if (y > 5 && y < 60) {
            const coal = this.oreNoise.noise3D(wx * 0.12, y * 0.12, wz * 0.12);
            if (coal > 0.6) return BlockType.COAL_ORE;
        }
        // Iron: y 5-45
        if (y > 5 && y < 45) {
            const iron = this.oreNoise.noise3D(wx * 0.15 + 100, y * 0.15, wz * 0.15 + 100);
            if (iron > 0.65) return BlockType.IRON_ORE;
        }
        // Gold: y 5-32
        if (y > 5 && y < 32) {
            const gold = this.oreNoise.noise3D(wx * 0.18 + 200, y * 0.18, wz * 0.18 + 200);
            if (gold > 0.72) return BlockType.GOLD_ORE;
        }
        // Diamond: y 5-16
        if (y > 1 && y < 16) {
            const dia = this.oreNoise.noise3D(wx * 0.2 + 300, y * 0.2, wz * 0.2 + 300);
            if (dia > 0.76) return BlockType.DIAMOND_ORE;
        }
        // Redstone: y 5-16
        if (y > 1 && y < 16) {
            const rs = this.oreNoise.noise3D(wx * 0.16 + 400, y * 0.16, wz * 0.16 + 400);
            if (rs > 0.7) return BlockType.REDSTONE_ORE;
        }
        // Lapis: y 5-30
        if (y > 5 && y < 30) {
            const lap = this.oreNoise.noise3D(wx * 0.18 + 500, y * 0.18, wz * 0.18 + 500);
            if (lap > 0.75) return BlockType.LAPIS_ORE;
        }
        // Emerald: y 5-32 (rare)
        if (y > 5 && y < 32) {
            const em = this.oreNoise.noise3D(wx * 0.22 + 600, y * 0.22, wz * 0.22 + 600);
            if (em > 0.82) return BlockType.EMERALD_ORE;
        }
        // Gravel patches
        if (y > 3 && y < 50) {
            const gravel = this.oreNoise.noise3D(wx * 0.08 + 700, y * 0.08, wz * 0.08 + 700);
            if (gravel > 0.72) return BlockType.GRAVEL;
        }
        return current;
    }

    decorateChunk(chunk, cx, cz) {
        const worldX = cx * CHUNK_SIZE;
        const worldZ = cz * CHUNK_SIZE;

        for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
            for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
                const wx = worldX + lx;
                const wz = worldZ + lz;
                const height = this.getHeight(wx, wz);
                const biome = this.getBiome(wx, wz);

                if (height <= SEA_LEVEL || height > 70) continue;
                const surface = chunk.getBlock(lx, height, lz);
                if (surface === BlockType.AIR || surface === BlockType.WATER) continue;

                // Trees
                if (biome !== 'desert' && biome !== 'rocky') {
                    const treeVal = this.treeNoise.noise2D(wx * 0.5, wz * 0.5);
                    let threshold = 0.75;
                    if (biome === 'plains') threshold = 0.95;
                    else if (biome === 'forest') threshold = 0.58;
                    else if (biome === 'snowy') threshold = 0.82;
                    else if (biome === 'swamp') threshold = 0.65;

                    if (treeVal > threshold) {
                        const treeType = biome === 'snowy' ? 'spruce' :
                                         (biome === 'plains' && Math.random() > 0.6) ? 'birch' : 'oak';
                        this.placeTree(chunk, lx, height + 1, lz, treeType);
                        continue;
                    }
                }

                // Flowers (plains, forest)
                if ((biome === 'plains' || biome === 'forest') && surface === BlockType.GRASS) {
                    const flowerVal = this.flowerNoise.noise2D(wx * 0.3, wz * 0.3);
                    if (flowerVal > 0.7) {
                        const flower = Math.random() > 0.5 ? BlockType.FLOWER_DANDELION : BlockType.FLOWER_ROSE;
                        chunk.setBlock(lx, height + 1, lz, flower);
                        continue;
                    }
                }

                // Tall grass (plains, forest, swamp)
                if ((biome === 'plains' || biome === 'forest' || biome === 'swamp') && surface === BlockType.GRASS) {
                    const grassVal = this.flowerNoise.noise2D(wx * 0.4 + 200, wz * 0.4 + 200);
                    if (grassVal > 0.45) {
                        chunk.setBlock(lx, height + 1, lz, BlockType.TALL_GRASS);
                        continue;
                    }
                }

                // Cactus (desert)
                if (biome === 'desert' && surface === BlockType.SAND) {
                    const cactVal = this.flowerNoise.noise2D(wx * 0.6 + 100, wz * 0.6 + 100);
                    if (cactVal > 0.82) {
                        const cactH = 1 + (Math.random() * 3 | 0);
                        for (let dy = 1; dy <= cactH; dy++) {
                            chunk.setBlock(lx, height + dy, lz, BlockType.CACTUS);
                        }
                        continue;
                    }
                }

                // Sugar cane (near water in plains/swamp)
                if ((biome === 'plains' || biome === 'swamp') && height === SEA_LEVEL) {
                    const scVal = this.flowerNoise.noise2D(wx * 0.5 + 300, wz * 0.5 + 300);
                    if (scVal > 0.75) {
                        const scH = 1 + (Math.random() * 3 | 0);
                        for (let dy = 1; dy <= scH; dy++) {
                            chunk.setBlock(lx, height + dy, lz, BlockType.SUGAR_CANE);
                        }
                    }
                }

                // Pumpkins (rare, plains)
                if (biome === 'plains' && surface === BlockType.GRASS) {
                    const pVal = this.flowerNoise.noise2D(wx * 0.8 + 500, wz * 0.8 + 500);
                    if (pVal > 0.92) {
                        chunk.setBlock(lx, height + 1, lz, BlockType.PUMPKIN);
                    }
                }
            }
        }
    }

    placeTree(chunk, x, y, z, type = 'oak') {
        const trunkHeight = type === 'spruce' ? 5 + (Math.random() * 3 | 0) : 4 + (Math.random() * 2 | 0);
        const logBlock = type === 'birch' ? BlockType.BIRCH_WOOD :
                         type === 'spruce' ? BlockType.SPRUCE_WOOD : BlockType.WOOD;
        const leafBlock = type === 'birch' ? BlockType.BIRCH_LEAVES :
                          type === 'spruce' ? BlockType.SPRUCE_LEAVES : BlockType.LEAVES;

        // Trunk
        for (let dy = 0; dy < trunkHeight; dy++) {
            chunk.setBlock(x, y + dy, z, logBlock);
        }

        if (type === 'spruce') {
            // Conical leaves
            for (let dy = 1; dy <= trunkHeight + 1; dy++) {
                const radius = Math.max(0, Math.floor((trunkHeight + 1 - dy) / 2));
                for (let dx = -radius; dx <= radius; dx++) {
                    for (let dz = -radius; dz <= radius; dz++) {
                        if (dx === 0 && dz === 0 && dy < trunkHeight - 1) continue;
                        if (Math.abs(dx) === radius && Math.abs(dz) === radius) continue;
                        const lx = x + dx, ly = y + dy, lz = z + dz;
                        if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE && ly < CHUNK_HEIGHT) {
                            if (chunk.getBlock(lx, ly, lz) === BlockType.AIR) {
                                chunk.setBlock(lx, ly, lz, leafBlock);
                            }
                        }
                    }
                }
            }
        } else {
            // Round canopy (oak, birch)
            const leafStart = y + trunkHeight - 1;
            for (let dy = 0; dy <= 3; dy++) {
                const radius = dy === 0 ? 2 : (dy <= 2 ? 2 : 1);
                for (let dx = -radius; dx <= radius; dx++) {
                    for (let dz = -radius; dz <= radius; dz++) {
                        if (dx === 0 && dz === 0 && dy < 2) continue;
                        if (Math.abs(dx) === radius && Math.abs(dz) === radius && Math.random() > 0.5) continue;
                        const lx = x + dx, ly = leafStart + dy, lz = z + dz;
                        if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE && ly < CHUNK_HEIGHT) {
                            if (chunk.getBlock(lx, ly, lz) === BlockType.AIR) {
                                chunk.setBlock(lx, ly, lz, leafBlock);
                            }
                        }
                    }
                }
            }
        }
    }

    /* ---------- Village Generation ---------- */

    // Deterministic village center per 256-block cell
    getVillageInCell(cellX, cellZ) {
        const val = this.villageNoise.noise2D(cellX * 0.7 + 0.5, cellZ * 0.7 + 0.5);
        if (val < 0.25) return null;
        const jx = (this.villageNoise.noise2D(cellX * 1.3, cellZ * 1.3) + 1) * 0.5;
        const jz = (this.villageNoise.noise2D(cellX * 1.3 + 100, cellZ * 1.3 + 100) + 1) * 0.5;
        const CELL = 256;
        const wx = Math.floor(cellX * CELL + jx * CELL * 0.6 + CELL * 0.2);
        const wz = Math.floor(cellZ * CELL + jz * CELL * 0.6 + CELL * 0.2);
        const biome = this.getBiome(wx, wz);
        if (biome !== 'plains' && biome !== 'desert') return null;
        return { x: wx, z: wz, biome };
    }

    // Check if a house footprint has suitable ground (above water)
    canPlaceHouse(hx, hz, halfW, halfD) {
        const centerH = this.getHeight(hx, hz);
        return centerH > SEA_LEVEL && centerH < 70;
    }

    // Build house positions for a village
    getVillageHouses(village) {
        const houses = [];
        const offsets = [
            { dx: 0, dz: -10 },  { dx: 10, dz: 0 },
            { dx: -10, dz: 0 },  { dx: 0, dz: 10 },
            { dx: -9, dz: -9 },  { dx: 9, dz: 9 },
        ];
        const halfW = 3, halfD = 3;
        for (let i = 0; i < offsets.length; i++) {
            const hx = village.x + offsets[i].dx;
            const hz = village.z + offsets[i].dz;
            if (village.forced || this.canPlaceHouse(hx, hz, halfW, halfD)) {
                houses.push({ x: hx, z: hz });
            }
        }
        return houses;
    }

    generateVillageInChunk(chunk, cx, cz) {
        if (this.dimension === 'nether') return;
        const chunkMinX = cx * CHUNK_SIZE;
        const chunkMinZ = cz * CHUNK_SIZE;
        const chunkMaxX = chunkMinX + CHUNK_SIZE;
        const chunkMaxZ = chunkMinZ + CHUNK_SIZE;
        const CELL = 256;

        // Collect all villages that could touch this chunk
        const villages = [];

        // Forced test village near spawn
        villages.push({ x: 24, z: 24, biome: 'plains', forced: true });

        // Natural villages from noise cells
        const minCellX = Math.floor((chunkMinX - 16) / CELL);
        const maxCellX = Math.floor((chunkMaxX + 16) / CELL);
        const minCellZ = Math.floor((chunkMinZ - 16) / CELL);
        const maxCellZ = Math.floor((chunkMaxZ + 16) / CELL);
        for (let vcx = minCellX; vcx <= maxCellX; vcx++) {
            for (let vcz = minCellZ; vcz <= maxCellZ; vcz++) {
                const v = this.getVillageInCell(vcx, vcz);
                if (v) villages.push(v);
            }
        }

        for (const village of villages) {
            const houses = this.getVillageHouses(village);

            if (village.x === 24 && village.z === 24) {
                console.log(`[VILLAGE] Spawn village at (24,24), houses: ${houses.length}, groundY=${this.getHeight(24,24)}, chunk=(${cx},${cz})`);
                for (const h of houses) console.log(`  house at (${h.x}, ${h.z}) groundY=${this.getHeight(h.x, h.z)}`);
            }

            // Place each house - pass village center groundY so all houses sit at same level
            const villageGroundY = this.getHeight(village.x, village.z);
            for (const house of houses) {
                this.placeHouse(chunk, chunkMinX, chunkMinZ, chunkMaxX, chunkMaxZ, house, villageGroundY);
            }

            // Place paths between houses and village center
            for (const house of houses) {
                this.placePath(chunk, chunkMinX, chunkMinZ, chunkMaxX, chunkMaxZ, house.x, house.z, village.x, village.z);
            }

            // Queue villager spawns (once per village)
            const vkey = `${village.x},${village.z}`;
            if (!this.generatedVillages.has(vkey)) {
                this.generatedVillages.add(vkey);
                const numVillagers = Math.max(2, houses.length);
                for (let i = 0; i < numVillagers; i++) {
                    const angle = (i / numVillagers) * Math.PI * 2;
                    const dist = 3 + Math.random() * 6;
                    const vx = village.x + Math.cos(angle) * dist;
                    const vz = village.z + Math.sin(angle) * dist;
                    const spawnY = this.getHeight(Math.floor(vx), Math.floor(vz)) + 1;
                    this.pendingVillagers.push({
                        x: vx, y: spawnY, z: vz,
                        homeX: village.x, homeZ: village.z,
                    });
                }
            }
        }
    }

    // Place a single house using ONE consistent height from the center point.
    // First clears every block in the house volume, then builds the house.
    placeHouse(chunk, cMinX, cMinZ, cMaxX, cMaxZ, house, villageGroundY) {
        const halfW = 3;
        const wallH = 4;  // wall height above floor

        // Use village-wide ground height so ALL houses sit at the same level
        const groundY = villageGroundY;
        const floorY = groundY + 1; // floor is 1 block above ground
        const roofY = floorY + wallH + 1;

        const set = (wx, wy, wz, type) => {
            if (wx < cMinX || wx >= cMaxX || wz < cMinZ || wz >= cMaxZ) return;
            if (wy < 1 || wy >= CHUNK_HEIGHT) return;
            chunk.setBlock(wx - cMinX, wy, wz - cMinZ, type);
        };

        // PASS 1: Clear everything in and around the house (4-block radius beyond walls)
        const clearRadius = halfW + 4;
        for (let dx = -clearRadius; dx <= clearRadius; dx++) {
            for (let dz = -clearRadius; dz <= clearRadius; dz++) {
                const wx = house.x + dx;
                const wz = house.z + dz;
                if (wx < cMinX || wx >= cMaxX || wz < cMinZ || wz >= cMaxZ) continue;

                const localGround = this.getHeight(wx, wz);
                const isInsideHouse = Math.abs(dx) <= halfW && Math.abs(dz) <= halfW;

                if (isInsideHouse) {
                    // Inside house: clear from foundation level up through above roof
                    const clearBottom = Math.min(floorY, localGround);
                    for (let y = clearBottom; y <= roofY + 3; y++) {
                        set(wx, y, wz, BlockType.AIR);
                    }
                } else {
                    // Outside house (clearing radius): only clear above-ground stuff
                    // Remove trees, flowers, tall grass etc from floorY-1 upward
                    for (let y = floorY; y <= roofY + 5; y++) {
                        set(wx, y, wz, BlockType.AIR);
                    }
                    // Level ground to match floor height: fill gaps or cut hills
                    if (localGround > groundY) {
                        // Hill is higher than house ground - cut it down
                        for (let y = groundY + 1; y <= localGround; y++) {
                            set(wx, y, wz, BlockType.AIR);
                        }
                        set(wx, groundY, wz, BlockType.GRASS);
                    } else if (localGround < groundY) {
                        // Ground is lower - fill up with dirt + grass
                        for (let y = localGround + 1; y < groundY; y++) {
                            set(wx, y, wz, BlockType.DIRT);
                        }
                        set(wx, groundY, wz, BlockType.GRASS);
                    }
                }
            }
        }

        // PASS 2: Build the house
        for (let dx = -halfW; dx <= halfW; dx++) {
            for (let dz = -halfW; dz <= halfW; dz++) {
                const wx = house.x + dx;
                const wz = house.z + dz;
                if (wx < cMinX || wx >= cMaxX || wz < cMinZ || wz >= cMaxZ) continue;

                const isEdge = Math.abs(dx) === halfW || Math.abs(dz) === halfW;
                const localGround = this.getHeight(wx, wz);

                // Foundation: cobblestone from floorY down to local terrain
                for (let y = floorY; y >= localGround; y--) {
                    set(wx, y, wz, BlockType.COBBLESTONE);
                }

                // Stone floor
                set(wx, floorY, wz, BlockType.STONE);

                // Walls on edges
                if (isEdge) {
                    for (let dy = 1; dy <= wallH; dy++) {
                        set(wx, floorY + dy, wz, BlockType.PLANKS);
                    }
                }

                // Roof
                set(wx, roofY, wz, BlockType.PLANKS);
            }
        }

        // Door: front wall (+Z side), center column, 2 blocks tall
        set(house.x, floorY + 1, house.z + halfW, BlockType.DOOR);
        set(house.x, floorY + 2, house.z + halfW, BlockType.DOOR);

        // Windows: glass on each side wall at eye level (floor + 2)
        set(house.x - halfW, floorY + 2, house.z - 1, BlockType.GLASS);
        set(house.x - halfW, floorY + 2, house.z,     BlockType.GLASS);
        set(house.x - halfW, floorY + 2, house.z + 1, BlockType.GLASS);
        set(house.x + halfW, floorY + 2, house.z - 1, BlockType.GLASS);
        set(house.x + halfW, floorY + 2, house.z,     BlockType.GLASS);
        set(house.x + halfW, floorY + 2, house.z + 1, BlockType.GLASS);
        set(house.x - 1, floorY + 2, house.z - halfW, BlockType.GLASS);
        set(house.x,     floorY + 2, house.z - halfW, BlockType.GLASS);
        set(house.x + 1, floorY + 2, house.z - halfW, BlockType.GLASS);

        console.log(`[HOUSE] at (${house.x},${house.z}) groundY=${groundY} floorY=${floorY} roofY=${roofY}`);
    }

    // Place a gravel path between two points, following terrain
    placePath(chunk, cMinX, cMinZ, cMaxX, cMaxZ, x1, z1, x2, z2) {
        const dx = x2 - x1, dz = z2 - z1;
        const steps = Math.max(Math.abs(dx), Math.abs(dz));
        if (steps === 0) return;

        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            // 2-wide path
            for (let w = 0; w <= 1; w++) {
                const px = Math.floor(x1 + dx * t) + (Math.abs(dz) > Math.abs(dx) ? w : 0);
                const pz = Math.floor(z1 + dz * t) + (Math.abs(dx) >= Math.abs(dz) ? w : 0);
                if (px < cMinX || px >= cMaxX || pz < cMinZ || pz >= cMaxZ) continue;
                const lx = px - cMinX, lz = pz - cMinZ;
                const py = this.getHeight(px, pz);
                if (py <= SEA_LEVEL || py > 70) continue;

                const existing = chunk.getBlock(lx, py, lz);
                if (existing === BlockType.GRASS || existing === BlockType.DIRT ||
                    existing === BlockType.SAND || existing === BlockType.SNOW) {
                    chunk.setBlock(lx, py, lz, BlockType.GRAVEL);
                }
                // Clear stuff on path
                const above = chunk.getBlock(lx, py + 1, lz);
                if (above === BlockType.TALL_GRASS || above === BlockType.FLOWER_DANDELION ||
                    above === BlockType.FLOWER_ROSE) {
                    chunk.setBlock(lx, py + 1, lz, BlockType.AIR);
                }
            }
        }
    }

    /* ---------- Nether Generation ---------- */

    generateNetherChunk(cx, cz) {
        const key = this.chunkKey(cx, cz);
        if (this.netherChunks.has(key)) return this.netherChunks.get(key);

        const chunk = new Chunk(cx, cz);
        const worldX = cx * CHUNK_SIZE;
        const worldZ = cz * CHUNK_SIZE;

        const NETHER_HEIGHT = 80;

        for (let lz = 0; lz < CHUNK_SIZE; lz++) {
            for (let lx = 0; lx < CHUNK_SIZE; lx++) {
                const wx = worldX + lx;
                const wz = worldZ + lz;

                // Fill with netherrack, carve caves
                for (let y = 0; y < CHUNK_HEIGHT; y++) {
                    if (y === 0 || y >= NETHER_HEIGHT) {
                        chunk.setBlock(lx, y, lz, BlockType.BEDROCK);
                        continue;
                    }

                    let type = BlockType.NETHERRACK;

                    // Large cave carving
                    const cave1 = this.netherCaveNoise.noise3D(wx * 0.04, y * 0.06, wz * 0.04);
                    const cave2 = this.netherCaveNoise.noise3D(wx * 0.06 + 100, y * 0.04 + 100, wz * 0.06 + 100);
                    if (cave1 > 0.2 && cave2 > 0.1 && y > 5 && y < NETHER_HEIGHT - 5) {
                        type = BlockType.AIR;
                    }

                    // Lava ocean at y <= 10
                    if (type === BlockType.AIR && y <= 10) {
                        type = BlockType.LAVA;
                    }

                    // Soul sand patches at lower levels
                    if (type === BlockType.NETHERRACK && y > 10 && y < 30) {
                        const ss = this.netherOreNoise.noise3D(wx * 0.1, y * 0.1, wz * 0.1);
                        if (ss > 0.6) type = BlockType.SOUL_SAND;
                    }

                    // Glowstone on ceilings
                    if (type === BlockType.NETHERRACK && y > 40 && y < NETHER_HEIGHT - 2) {
                        const above = this.netherCaveNoise.noise3D(wx * 0.04, (y + 1) * 0.06, wz * 0.04);
                        const current_cave = this.netherCaveNoise.noise3D(wx * 0.04, y * 0.06, wz * 0.04);
                        if (above > 0.2 && current_cave <= 0.2) {
                            const glow = this.netherOreNoise.noise3D(wx * 0.15 + 200, y * 0.15, wz * 0.15 + 200);
                            if (glow > 0.6) type = BlockType.GLOWSTONE;
                        }
                    }

                    // Nether gold ore (in netherrack)
                    if (type === BlockType.NETHERRACK) {
                        const gold = this.netherOreNoise.noise3D(wx * 0.2 + 300, y * 0.2, wz * 0.2 + 300);
                        if (gold > 0.78) type = BlockType.GOLD_ORE;
                    }

                    chunk.setBlock(lx, y, lz, type);
                }
            }
        }

        chunk.dirty = true;
        this.netherChunks.set(key, chunk);
        return chunk;
    }

    /* ---------- Portal System ---------- */

    /** Check if a nether portal frame exists at the given position */
    checkPortalFrame(wx, wy, wz) {
        // Check for a 4-wide x 5-tall obsidian frame
        // Portal interior is 2x3 (2 wide, 3 tall)
        for (let dy = 0; dy < 5; dy++) {
            for (let dx = 0; dx < 4; dx++) {
                const isFrame = dy === 0 || dy === 4 || dx === 0 || dx === 3;
                const block = this.getBlock(wx + dx, wy + dy, wz);
                if (isFrame && block !== BlockType.OBSIDIAN) return false;
                if (!isFrame && block !== BlockType.AIR && block !== BlockType.FIRE && block !== BlockType.PORTAL) return false;
            }
        }
        return true;
    }

    /** Light a nether portal at the given fire position */
    tryLightPortal(wx, wy, wz) {
        // Search for valid portal frame around the fire position
        for (let dx = -3; dx <= 0; dx++) {
            for (let dy = -4; dy <= 0; dy++) {
                if (this.checkPortalFrame(wx + dx, wy + dy, wz)) {
                    // Fill interior with portal blocks
                    for (let py = 1; py < 4; py++) {
                        for (let px = 1; px < 3; px++) {
                            this.setBlock(wx + dx + px, wy + dy + py, wz, BlockType.PORTAL);
                        }
                    }
                    return true;
                }
            }
        }
        // Also check Z-axis portal
        for (let dz = -3; dz <= 0; dz++) {
            for (let dy = -4; dy <= 0; dy++) {
                if (this.checkPortalFrameZ(wx, wy + dy, wz + dz)) {
                    for (let py = 1; py < 4; py++) {
                        for (let pz = 1; pz < 3; pz++) {
                            this.setBlock(wx, wy + dy + py, wz + dz + pz, BlockType.PORTAL);
                        }
                    }
                    return true;
                }
            }
        }
        return false;
    }

    checkPortalFrameZ(wx, wy, wz) {
        for (let dy = 0; dy < 5; dy++) {
            for (let dz = 0; dz < 4; dz++) {
                const isFrame = dy === 0 || dy === 4 || dz === 0 || dz === 3;
                const block = this.getBlock(wx, wy + dy, wz + dz);
                if (isFrame && block !== BlockType.OBSIDIAN) return false;
                if (!isFrame && block !== BlockType.AIR && block !== BlockType.FIRE && block !== BlockType.PORTAL) return false;
            }
        }
        return true;
    }

    /** Switch dimension */
    _setBlockEnsured(wx, wy, wz, type) {
        if (!(this.natureRenderer && this.dimension === 'overworld')) {
            const cx = Math.floor(wx / CHUNK_SIZE);
            const cz = Math.floor(wz / CHUNK_SIZE);
            this.generateChunk(cx, cz);
        }
        this.setBlock(wx, wy, wz, type);
    }

    _ensurePortalAt(targetX, targetZ, axis = 'x') {
        const baseX = axis === 'x' ? Math.floor(targetX) - 1 : Math.floor(targetX);
        const baseZ = axis === 'x' ? Math.floor(targetZ) : Math.floor(targetZ) - 1;
        const spawnY = this.getSpawnHeight(baseX + 1.5, baseZ + 0.5);
        const baseY = Math.max(3, Math.min(CHUNK_HEIGHT - 8, Math.floor(spawnY) - 2));

        // Clear a little room around the frame.
        for (let dy = 0; dy <= 5; dy++) {
            for (let dx = -1; dx <= 4; dx++) {
                for (let dz = -1; dz <= 1; dz++) {
                    const wx = axis === 'x' ? baseX + dx : baseX + dz;
                    const wz = axis === 'x' ? baseZ + dz : baseZ + dx;
                    this._setBlockEnsured(wx, baseY + dy, wz, BlockType.AIR);
                }
            }
        }

        // Build obsidian frame + lit interior.
        for (let dy = 0; dy < 5; dy++) {
            for (let d = 0; d < 4; d++) {
                const isFrame = dy === 0 || dy === 4 || d === 0 || d === 3;
                const wx = axis === 'x' ? baseX + d : baseX;
                const wz = axis === 'x' ? baseZ : baseZ + d;
                this._setBlockEnsured(wx, baseY + dy, wz, isFrame ? BlockType.OBSIDIAN : BlockType.PORTAL);
            }
        }

        // Small stable footing in front of portal.
        for (let d = 0; d < 4; d++) {
            const wx = axis === 'x' ? baseX + d : baseX;
            const wz = axis === 'x' ? baseZ - 1 : baseZ + d;
            const support = this.dimension === 'nether' ? BlockType.NETHERRACK : BlockType.STONE_BRICKS;
            this._setBlockEnsured(wx, baseY - 1, wz, support);
        }

        return {
            x: baseX + 1.5,
            y: baseY + 2.1,
            z: baseZ + 0.5,
            baseX,
            baseY,
            baseZ,
            axis,
        };
    }

    switchDimension(playerPos) {
        const px = Math.floor((playerPos && Number.isFinite(playerPos.x)) ? playerPos.x : 0);
        const pz = Math.floor((playerPos && Number.isFinite(playerPos.z)) ? playerPos.z : 0);
        const newDim = this.dimension === 'overworld' ? 'nether' : 'overworld';

        // Hide current dimension chunks
        for (const chunk of this.getActiveChunks().values()) {
            if (chunk.mesh) chunk.mesh.visible = false;
        }

        this.dimension = newDim;
        this.microTerrain.group.visible = this.dimension === 'overworld' && !this.natureRenderer;
        this.microvoxels.group.visible = this.dimension !== 'overworld' || !this.natureRenderer;

        let dest;
        if (newDim === 'overworld' && this.overworldPortalReturn) {
            // Return to the known spawn-side portal.
            const r = this.overworldPortalReturn;
            dest = this._ensurePortalAt(r.baseX + 1, r.baseZ, r.axis || 'x');
        } else {
            const targetX = newDim === 'nether' ? Math.floor(px / 8) : px * 8;
            const targetZ = newDim === 'nether' ? Math.floor(pz / 8) : pz * 8;
            dest = this._ensurePortalAt(targetX, targetZ, 'x');
        }

        // Show/generate new dimension chunks
        for (const chunk of this.getActiveChunks().values()) {
            if (chunk.mesh) chunk.mesh.visible = true;
        }

        return {
            dimension: newDim,
            x: dest.x,
            y: dest.y,
            z: dest.z,
        };
    }

    /* ---------- Update Loop ---------- */

    update(playerX, playerZ, dt = 0.016) {
        const pcx = Math.floor(playerX / CHUNK_SIZE);
        const pcz = Math.floor(playerZ / CHUNK_SIZE);
        const chunks = this.getActiveChunks();

        // Generate missing chunks
        const needed = [];
        for (let dx = -RENDER_DISTANCE; dx <= RENDER_DISTANCE; dx++) {
            for (let dz = -RENDER_DISTANCE; dz <= RENDER_DISTANCE; dz++) {
                if (dx * dx + dz * dz > RENDER_DISTANCE * RENDER_DISTANCE) continue;
                const cx = pcx + dx;
                const cz = pcz + dz;
                if (!chunks.has(this.chunkKey(cx, cz))) {
                    needed.push([cx, cz, dx * dx + dz * dz]);
                }
            }
        }
        needed.sort((a, b) => a[2] - b[2]);
        const GEN_PER_FRAME = 2;
        for (let i = 0; i < Math.min(GEN_PER_FRAME, needed.length); i++) {
            this.generateChunk(needed[i][0], needed[i][1]);
        }

        if (this.nativeMicroTerrain && this.dimension === 'overworld') {
            // Skip old micro-terrain rendering when nature renderer is active
            if (!this.natureRenderer) {
                this.microTerrain.update(playerX, playerZ);
            }
        }

        // Rebuild dirty meshes — skip when nature renderer handles rendering
        const hideOldMeshes = !!this.natureRenderer && this.dimension === 'overworld';
        if (!hideOldMeshes) {
            let rebuilt = 0;
            const MAX_REBUILD = 3;
            for (const chunk of chunks.values()) {
                if (chunk.dirty && rebuilt < MAX_REBUILD) {
                    const mesh = chunk.buildMesh((wx, wy, wz) => this.getBlock(wx, wy, wz), this.openDoors);
                    this.scene.add(mesh);
                    rebuilt++;
                }
            }
        } else {
            // Still mark chunks as not dirty so they don't pile up
            for (const chunk of chunks.values()) {
                if (chunk.dirty) chunk.dirty = false;
            }
        }

        if (!hideOldMeshes) this.microvoxels.update();

        // Fluid simulation — skip when nature renderer handles rendering
        if (!hideOldMeshes) {
            this.waterFlowTimer += dt;
            this.lavaFlowTimer += dt;
            if (!(this.nativeMicroTerrain && this.dimension === 'overworld')) {
                if (this.waterFlowTimer >= 0.2) {
                    this.waterFlowTimer = 0;
                    this.simulateFluidAround(playerX, playerZ, BlockType.WATER, 24, 14, 90, 4);
                }
                if (this.lavaFlowTimer >= 0.6) {
                    this.lavaFlowTimer = 0;
                    this.simulateFluidAround(playerX, playerZ, BlockType.LAVA, 18, 10, 45, 4);
                }
            }
        }

        // Unload far chunks
        for (const [key, chunk] of chunks) {
            const dx = chunk.cx - pcx;
            const dz = chunk.cz - pcz;
            if (dx * dx + dz * dz > (RENDER_DISTANCE + 2) * (RENDER_DISTANCE + 2)) {
                if (chunk.mesh) {
                    this.scene.remove(chunk.mesh);
                    chunk.mesh.traverse(child => {
                        if (child.geometry) child.geometry.dispose();
                        if (child.material) {
                            if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
                            else child.material.dispose();
                        }
                    });
                }
                chunks.delete(key);
            }
        }
    }

    addFluidSource(x, y, z) {
        this.fluidSources.add(`${x},${y},${z}`);
    }

    removeFluidSource(x, y, z) {
        this.fluidSources.delete(`${x},${y},${z}`);
    }

    simulateFluidAround(playerX, playerZ, fluidType, radius = 20, verticalRadius = 10, maxChanges = 64, maxFlowDistance = 8) {
        const centerX = Math.floor(playerX);
        const centerZ = Math.floor(playerZ);
        const minY = 1;
        const maxY = CHUNK_HEIGHT - 2;
        const baseY = Math.max(minY, this.getHeight(centerX, centerZ) - verticalRadius);
        const topY = Math.min(maxY, this.getHeight(centerX, centerZ) + verticalRadius);

        // Phase 1: Collect all fluid blocks in range and identify sources
        const sources = [];      // BFS start points
        const allFluid = [];     // all existing fluid positions in range
        const allFluidSet = new Set();

        for (let y = topY; y >= baseY; y--) {
            for (let z = centerZ - radius; z <= centerZ + radius; z++) {
                for (let x = centerX - radius; x <= centerX + radius; x++) {
                    if ((x - centerX) * (x - centerX) + (z - centerZ) * (z - centerZ) > radius * radius) continue;
                    if (this.getBlock(x, y, z) !== fluidType) continue;

                    const key = `${x},${y},${z}`;
                    allFluid.push({ x, y, z, key });
                    allFluidSet.add(key);

                    // A block is a source if:
                    // - it has fluid above (waterfall / column)
                    // - it's at or below sea level (natural ocean/lake)
                    // - it was explicitly placed as a source (bucket)
                    const above = this.getBlock(x, y + 1, z);
                    if (above === fluidType || y <= SEA_LEVEL || this.fluidSources.has(key)) {
                        sources.push({ x, y, z, dist: 0 });
                    }
                }
            }
        }

        // Phase 2: BFS from sources with horizontal distance limit
        const visited = new Map();  // key -> horizontal distance from nearest source
        const toPlace = [];         // new fluid blocks to add
        const queue = [];

        for (const s of sources) {
            const key = `${s.x},${s.y},${s.z}`;
            if (!visited.has(key)) {
                visited.set(key, 0);
                queue.push(s);
            }
        }

        let qi = 0;
        while (qi < queue.length && toPlace.length < maxChanges) {
            const { x, y, z, dist } = queue[qi++];

            // Flow downward (resets horizontal distance — like Minecraft)
            if (y > minY) {
                const belowKey = `${x},${y - 1},${z}`;
                const below = this.getBlock(x, y - 1, z);
                if (below === BlockType.AIR) {
                    if (!visited.has(belowKey)) {
                        visited.set(belowKey, 0);
                        queue.push({ x, y: y - 1, z, dist: 0 });
                        toPlace.push([x, y - 1, z]);
                    }
                    continue; // prioritise downward flow — don't spread sideways this tick
                } else if (below === fluidType && !visited.has(belowKey)) {
                    visited.set(belowKey, 0);
                    queue.push({ x, y: y - 1, z, dist: 0 });
                }
            }

            // Flow horizontally (only within maxFlowDistance)
            if (dist < maxFlowDistance) {
                for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nx = x + dx, nz = z + dz;
                    const nkey = `${nx},${y},${nz}`;
                    const newDist = dist + 1;
                    if (visited.has(nkey) && visited.get(nkey) <= newDist) continue;
                    visited.set(nkey, newDist);

                    const block = this.getBlock(nx, y, nz);
                    if (block === BlockType.AIR) {
                        queue.push({ x: nx, y, z: nz, dist: newDist });
                        toPlace.push([nx, y, nz]);
                    } else if (block === fluidType) {
                        queue.push({ x: nx, y, z: nz, dist: newDist });
                    }
                }
            }
        }

        // Phase 3: Place new fluid
        for (const [x, y, z] of toPlace) {
            this.setBlock(x, y, z, fluidType);
        }

        // Phase 3.5: Infinite water sources
        // An air/water block with 2+ adjacent horizontal source blocks becomes a source.
        // Only applies to water, not lava.
        if (fluidType === BlockType.WATER) {
            const newSources = [];
            for (let y = baseY; y <= topY; y++) {
                for (let z = centerZ - radius; z <= centerZ + radius; z++) {
                    for (let x = centerX - radius; x <= centerX + radius; x++) {
                        if ((x - centerX) * (x - centerX) + (z - centerZ) * (z - centerZ) > radius * radius) continue;
                        const block = this.getBlock(x, y, z);
                        if (block !== BlockType.WATER && block !== BlockType.AIR) continue;
                        const key = `${x},${y},${z}`;
                        // Already a source
                        if (this.fluidSources.has(key) || y <= SEA_LEVEL) continue;
                        // Also treat blocks with fluid above as sources (don't re-promote those)
                        if (block === BlockType.WATER && this.getBlock(x, y + 1, z) === BlockType.WATER) continue;

                        // Count adjacent horizontal source blocks
                        let adjacentSources = 0;
                        for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                            const nx = x + dx, nz = z + dz;
                            const nk = `${nx},${y},${nz}`;
                            if (this.getBlock(nx, y, nz) !== BlockType.WATER) continue;
                            // It's a source if: tracked as source, at/below sea level, or has fluid above
                            if (this.fluidSources.has(nk) || y <= SEA_LEVEL || this.getBlock(nx, y + 1, nz) === BlockType.WATER) {
                                adjacentSources++;
                            }
                        }
                        if (adjacentSources >= 2) {
                            newSources.push({ x, y, z, key });
                        }
                    }
                }
            }
            for (const s of newSources) {
                if (this.getBlock(s.x, s.y, s.z) === BlockType.AIR) {
                    this.setBlock(s.x, s.y, s.z, BlockType.WATER);
                }
                this.fluidSources.add(s.key);
            }
        }

        // Phase 4: Drain fluid blocks that are no longer reachable from any source
        let drainCount = 0;
        for (const f of allFluid) {
            if (!visited.has(f.key) && f.y > SEA_LEVEL) {
                this.setBlock(f.x, f.y, f.z, BlockType.AIR);
                this.fluidSources.delete(f.key);
                drainCount++;
                if (drainCount >= maxChanges) break;
            }
        }
    }

    getSpawnHeight(wx, wz) {
        // Nature terrain takes priority in overworld
        if (this.natureRenderer && this.dimension === 'overworld') {
            return this.natureRenderer.getSpawnHeight(wx, wz);
        }

        const sampleX = Math.floor(wx);
        const sampleZ = Math.floor(wz);
        const cx = Math.floor(sampleX / CHUNK_SIZE);
        const cz = Math.floor(sampleZ / CHUNK_SIZE);
        this.generateChunk(cx, cz);

        if (this.dimension === 'nether') {
            // Find safe spot in nether
            for (let y = 40; y >= 11; y--) {
                const ground = this.getBlock(sampleX, y, sampleZ);
                const head = this.getBlock(sampleX, y + 1, sampleZ);
                const head2 = this.getBlock(sampleX, y + 2, sampleZ);
                if (ground !== BlockType.AIR && ground !== BlockType.LAVA &&
                    head === BlockType.AIR && head2 === BlockType.AIR) {
                    return y + 2;
                }
            }
            return 42;
        }

        if (this.nativeMicroTerrain) {
            const surface = this.getMicroSurfaceHeight(sampleX + 0.5, sampleZ + 0.5);
            return Math.floor(surface) + 3;
        }

        const estimated = Math.min(CHUNK_HEIGHT - 3, Math.max(2, this.getHeight(sampleX, sampleZ) + 16));
        for (let y = estimated; y >= 1; y--) {
            const ground = this.getBlock(sampleX, y, sampleZ);
            const head = this.getBlock(sampleX, y + 1, sampleZ);
            const head2 = this.getBlock(sampleX, y + 2, sampleZ);
            const groundIsValid = ground !== BlockType.AIR && ground !== BlockType.WATER && ground !== BlockType.LEAVES;
            if (groundIsValid && head === BlockType.AIR && head2 === BlockType.AIR) {
                return y + 2;
            }
        }
        return this.getHeight(sampleX, sampleZ) + 4;
    }
}

/**
 * World — manages chunks, terrain generation, and block access.
 */
import * as THREE from 'three';
import { SimplexNoise, fbm } from './noise.js';
import { BlockType } from './blocks.js';
import { Chunk, CHUNK_SIZE, CHUNK_HEIGHT } from './chunk.js';

const RENDER_DISTANCE = 6; // chunks
const SEA_LEVEL = 32;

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
        this.waterFlowTimer = 0;
        this.lavaFlowTimer = 0;
    }

    chunkKey(cx, cz) {
        return `${cx},${cz}`;
    }

    getChunk(cx, cz) {
        return this.chunks.get(this.chunkKey(cx, cz));
    }

    /** Get block at world coordinates */
    getBlock(wx, wy, wz) {
        const cx = Math.floor(wx / CHUNK_SIZE);
        const cz = Math.floor(wz / CHUNK_SIZE);
        const chunk = this.getChunk(cx, cz);
        if (!chunk) return BlockType.AIR;
        const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        return chunk.getBlock(lx, wy, lz);
    }

    /** Set block at world coordinates */
    setBlock(wx, wy, wz, type) {
        const cx = Math.floor(wx / CHUNK_SIZE);
        const cz = Math.floor(wz / CHUNK_SIZE);
        const chunk = this.getChunk(cx, cz);
        if (!chunk) return;
        const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        chunk.setBlock(lx, wy, lz, type);

        // Mark neighboring chunks dirty if on edge
        if (lx === 0) this.markDirty(cx - 1, cz);
        if (lx === CHUNK_SIZE - 1) this.markDirty(cx + 1, cz);
        if (lz === 0) this.markDirty(cx, cz - 1);
        if (lz === CHUNK_SIZE - 1) this.markDirty(cx, cz + 1);
    }

    markDirty(cx, cz) {
        const chunk = this.getChunk(cx, cz);
        if (chunk) chunk.dirty = true;
    }

    /** Generate terrain height at world x,z */
    getHeight(wx, wz) {
        const biome = this.getBiome(wx, wz);
        const scale = 0.008;
        const detailScale = 0.03;

        // Large rolling hills
        let h = fbm(this.terrainNoise, wx * scale, wz * scale, 5, 2, 0.5);
        // Remap from [-1,1] to height range
        h = (h + 1) * 0.5; // 0..1

        // Add detail
        const detail = this.detailNoise.noise2D(wx * detailScale, wz * detailScale) * 0.15;
        h += detail;

        // Mountains in some areas
        const mountainFactor = fbm(this.terrainNoise, wx * 0.003 + 100, wz * 0.003 + 100, 3);
        const mountain = Math.max(0, mountainFactor) * 0.4;
        h += mountain;

        // Biome shaping
        if (biome === 'desert') {
            h = h * 0.85 + 0.05; // flatter, lower relief
        } else if (biome === 'snowy') {
            h += 0.08; // slightly higher/cooler terrain
        } else if (biome === 'rocky') {
            h += 0.16; // rough highlands
        } else if (biome === 'forest') {
            h += 0.04;
        }

        return Math.floor(h * 50 + 20); // map to block height
    }

    /** Determine biome at world x,z */
    getBiome(wx, wz) {
        const biomeVal = fbm(this.biomeNoise, wx * 0.0022, wz * 0.0022, 4);
        const moisture = this.moistureNoise.noise2D(wx * 0.004, wz * 0.004);

        if (biomeVal > 0.35) return 'snowy';
        if (biomeVal < -0.45) return 'desert';
        if (biomeVal > 0.08 && moisture < -0.05) return 'rocky';
        if (moisture > 0.2) return 'forest';
        return 'plains';
    }

    /** Generate a chunk's terrain */
    generateChunk(cx, cz) {
        const key = this.chunkKey(cx, cz);
        if (this.chunks.has(key)) return this.chunks.get(key);

        const chunk = new Chunk(cx, cz);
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
                        else type = BlockType.DIRT;
                    } else if (y === height) {
                        if (biome === 'desert') {
                            type = BlockType.SAND;
                        } else if (biome === 'snowy') {
                            type = BlockType.SNOW;
                        } else if (biome === 'rocky') {
                            type = height > 52 ? BlockType.STONE : BlockType.GRAVEL;
                        } else if (height < SEA_LEVEL - 1) {
                            type = BlockType.SAND;
                        } else if (height > 65) {
                            type = BlockType.SNOW;
                        } else {
                            type = BlockType.GRASS;
                        }
                    } else if (y <= SEA_LEVEL && height < SEA_LEVEL) {
                        type = BlockType.WATER;
                    }

                    // Simple caves
                    if (y > 1 && y < height - 1) {
                        const cave = this.caveNoise.noise3D(wx * 0.05, y * 0.05, wz * 0.05);
                        if (cave > 0.55) {
                            type = BlockType.AIR;
                        }
                    }

                    // Lava pools deep underground
                    if (type === BlockType.AIR && y > 1 && y <= 10) {
                        const lava = this.caveNoise.noise3D(wx * 0.08 + 300, y * 0.12, wz * 0.08 + 300);
                        if (lava > 0.45) {
                            type = BlockType.LAVA;
                        }
                    }

                    // Ore generation (only in stone)
                    if (type === BlockType.STONE) {
                        // Coal ore: y 5-60, fairly common
                        if (y > 5 && y < 60) {
                            const coal = this.oreNoise.noise3D(wx * 0.12, y * 0.12, wz * 0.12);
                            if (coal > 0.6) type = BlockType.COAL_ORE;
                        }
                        // Iron ore: y 5-45, less common
                        if (y > 5 && y < 45) {
                            const iron = this.oreNoise.noise3D(wx * 0.15 + 100, y * 0.15, wz * 0.15 + 100);
                            if (iron > 0.65) type = BlockType.IRON_ORE;
                        }
                        // Gravel patches
                        if (y > 3 && y < 50) {
                            const gravel = this.oreNoise.noise3D(wx * 0.08 + 200, y * 0.08, wz * 0.08 + 200);
                            if (gravel > 0.72) type = BlockType.GRAVEL;
                        }
                    }

                    chunk.setBlock(lx, y, lz, type);
                }
            }
        }

        // Trees
        for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
            for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
                const wx = worldX + lx;
                const wz = worldZ + lz;
                const height = this.getHeight(wx, wz);
                const biome = this.getBiome(wx, wz);

                if (height > SEA_LEVEL && height < 70 && biome !== 'desert' && biome !== 'rocky') {
                    const treeVal = this.treeNoise.noise2D(wx * 0.5, wz * 0.5);
                    let threshold = 0.75;
                    if (biome === 'forest') threshold = 0.62;
                    else if (biome === 'snowy') threshold = 0.82;

                    if (treeVal > threshold) {
                        this.placeTree(chunk, lx, height + 1, lz);
                    }
                }
            }
        }

        chunk.dirty = true;
        this.chunks.set(key, chunk);
        return chunk;
    }

    placeTree(chunk, x, y, z) {
        const trunkHeight = 4 + (Math.random() * 2 | 0);

        // Trunk
        for (let dy = 0; dy < trunkHeight; dy++) {
            chunk.setBlock(x, y + dy, z, BlockType.WOOD);
        }

        // Leaves (sphere-ish)
        const leafStart = y + trunkHeight - 1;
        for (let dy = 0; dy <= 3; dy++) {
            const radius = dy === 0 ? 2 : (dy <= 2 ? 2 : 1);
            for (let dx = -radius; dx <= radius; dx++) {
                for (let dz = -radius; dz <= radius; dz++) {
                    if (dx === 0 && dz === 0 && dy < 2) continue; // trunk space
                    if (Math.abs(dx) === radius && Math.abs(dz) === radius && Math.random() > 0.5) continue;
                    const lx = x + dx, ly = leafStart + dy, lz = z + dz;
                    if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE && ly < CHUNK_HEIGHT) {
                        if (chunk.getBlock(lx, ly, lz) === BlockType.AIR) {
                            chunk.setBlock(lx, ly, lz, BlockType.LEAVES);
                        }
                    }
                }
            }
        }
    }

    /** Update loaded chunks around player position */
    update(playerX, playerZ, dt = 0.016) {
        const pcx = Math.floor(playerX / CHUNK_SIZE);
        const pcz = Math.floor(playerZ / CHUNK_SIZE);

        // Generate missing chunks
        const needed = [];
        for (let dx = -RENDER_DISTANCE; dx <= RENDER_DISTANCE; dx++) {
            for (let dz = -RENDER_DISTANCE; dz <= RENDER_DISTANCE; dz++) {
                if (dx * dx + dz * dz > RENDER_DISTANCE * RENDER_DISTANCE) continue;
                const cx = pcx + dx;
                const cz = pcz + dz;
                const key = this.chunkKey(cx, cz);
                if (!this.chunks.has(key)) {
                    needed.push([cx, cz, dx * dx + dz * dz]);
                }
            }
        }

        // Generate nearest first
        needed.sort((a, b) => a[2] - b[2]);

        // Generate a few per frame to avoid stutter
        const GEN_PER_FRAME = 2;
        for (let i = 0; i < Math.min(GEN_PER_FRAME, needed.length); i++) {
            this.generateChunk(needed[i][0], needed[i][1]);
        }

        // Rebuild dirty meshes (a few per frame)
        let rebuilt = 0;
        const MAX_REBUILD = 3;
        for (const chunk of this.chunks.values()) {
            if (chunk.dirty && rebuilt < MAX_REBUILD) {
                const mesh = chunk.buildMesh((wx, wy, wz) => this.getBlock(wx, wy, wz));
                this.scene.add(mesh);
                rebuilt++;
            }
        }

        // Fluid simulation near the player
        this.waterFlowTimer += dt;
        this.lavaFlowTimer += dt;
        if (this.waterFlowTimer >= 0.2) {
            this.waterFlowTimer = 0;
            this.simulateFluidAround(playerX, playerZ, BlockType.WATER, 24, 14, 90);
        }
        if (this.lavaFlowTimer >= 0.6) {
            this.lavaFlowTimer = 0;
            this.simulateFluidAround(playerX, playerZ, BlockType.LAVA, 18, 10, 45);
        }

        // Unload far chunks
        for (const [key, chunk] of this.chunks) {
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
                this.chunks.delete(key);
            }
        }
    }

    simulateFluidAround(playerX, playerZ, fluidType, radius = 20, verticalRadius = 10, maxChanges = 64) {
        const centerX = Math.floor(playerX);
        const centerZ = Math.floor(playerZ);
        const minY = 1;
        const maxY = CHUNK_HEIGHT - 2;
        const baseY = Math.max(minY, this.getHeight(centerX, centerZ) - verticalRadius);
        const topY = Math.min(maxY, this.getHeight(centerX, centerZ) + verticalRadius);

        const pending = [];
        const pendingSet = new Set();

        const tryQueue = (x, y, z) => {
            if (pending.length >= maxChanges) return;
            const key = `${x},${y},${z}`;
            if (pendingSet.has(key)) return;
            if (this.getBlock(x, y, z) !== BlockType.AIR) return;
            pending.push([x, y, z]);
            pendingSet.add(key);
        };

        for (let y = baseY; y <= topY; y++) {
            for (let z = centerZ - radius; z <= centerZ + radius; z++) {
                for (let x = centerX - radius; x <= centerX + radius; x++) {
                    if (pending.length >= maxChanges) break;
                    if ((x - centerX) * (x - centerX) + (z - centerZ) * (z - centerZ) > radius * radius) continue;
                    if (this.getBlock(x, y, z) !== fluidType) continue;

                    if (y > minY) {
                        const below = this.getBlock(x, y - 1, z);
                        if (below === BlockType.AIR) {
                            tryQueue(x, y - 1, z);
                            continue;
                        }
                    }

                    tryQueue(x + 1, y, z);
                    tryQueue(x - 1, y, z);
                    tryQueue(x, y, z + 1);
                    tryQueue(x, y, z - 1);
                }
            }
            if (pending.length >= maxChanges) break;
        }

        for (const [x, y, z] of pending) {
            this.setBlock(x, y, z, fluidType);
        }
    }

    /** Get the spawn height at given x,z */
    getSpawnHeight(wx, wz) {
        const sampleX = Math.floor(wx);
        const sampleZ = Math.floor(wz);
        const cx = Math.floor(sampleX / CHUNK_SIZE);
        const cz = Math.floor(sampleZ / CHUNK_SIZE);

        // Ensure local area exists before checking block occupancy
        this.generateChunk(cx, cz);

        // Start searching a bit above terrain estimate
        const estimated = Math.min(CHUNK_HEIGHT - 3, Math.max(2, this.getHeight(sampleX, sampleZ) + 16));

        for (let y = estimated; y >= 1; y--) {
            const ground = this.getBlock(sampleX, y, sampleZ);
            const head = this.getBlock(sampleX, y + 1, sampleZ);
            const head2 = this.getBlock(sampleX, y + 2, sampleZ);

            const groundIsValid =
                ground !== BlockType.AIR &&
                ground !== BlockType.WATER &&
                ground !== BlockType.LEAVES;

            if (groundIsValid && head === BlockType.AIR && head2 === BlockType.AIR) {
                // Player position is eye/camera height; +2 keeps body clear above ground
                return y + 2;
            }
        }

        // Fallback if no safe pocket found
        return this.getHeight(sampleX, sampleZ) + 4;
    }
}

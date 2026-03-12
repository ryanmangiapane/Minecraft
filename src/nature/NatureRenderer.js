/**
 * NatureRenderer — chunk-based orchestrator for the realistic nature world.
 *
 * Responsibilities:
 *   1. Load / unload terrain chunks around the player.
 *   2. Per chunk: build terrain mesh, spawn trees, vegetation, rocks, water.
 *   3. Expose getHeightAt(wx, wz) for player collision.
 *   4. Expose getBiomeAt(wx, wz) for gameplay queries.
 *   5. Manage a load queue so initial boot can show a loading bar.
 */
import * as THREE from 'three';
import { SimplexNoise } from '../noise.js';
import { NATURE_CHUNK_SIZE, TERRAIN_RESOLUTION, SEA_LEVEL, NATURE_RENDER_DISTANCE, SeededRandom } from './core.js';
import { BiomeMap, BiomeData } from './biomes.js';
import { TerrainChunk } from './terrain.js';
import { TreeSpecies, buildTree } from './trees.js';
import { buildGrass, buildFlowers, buildBushes, buildDetails, animateGrass } from './vegetation.js';
import { buildRocks, buildCliffRocks } from './rocks.js';
import { buildWater, animateWater } from './water.js';

// ─── NatureChunkData — everything that belongs to one 16×16 column chunk ─────
class NatureChunkData {
    constructor(cx, cz) {
        this.cx = cx;
        this.cz = cz;
        this.terrain = null;    // TerrainChunk
        this.meshes = [];       // all THREE.Object3D we've added to scene
        this.built = false;
        this.minHeight = Infinity;
        // Collision data — arrays of {x, z, y, radius, height}
        this.treeColliders = [];
        this.rockColliders = [];
        // Grass LOD tracking
        this.grassMesh = null;   // reference to the grass InstancedMesh
        this.grassLod = -1;      // current LOD level (0=near, 1=mid, 2=far)
    }

    disposeFrom(scene) {
        for (const obj of this.meshes) {
            scene.remove(obj);
            if (obj.isGroup) {
                obj.traverse(child => {
                    scene.remove(child);
                    // Dispose InstancedMesh instance buffers
                    if (child.isInstancedMesh) {
                        if (child.instanceColor) child.instanceColor = null;
                    }
                });
            }
            // Dispose InstancedMesh instance buffers on top-level objects
            if (obj.isInstancedMesh && obj.instanceColor) {
                obj.instanceColor = null;
            }
        }
        // Terrain mesh is unique per chunk, safe to dispose
        if (this.terrain) this.terrain.dispose();
        this.meshes.length = 0;
        this.built = false;
    }
}

// ─── Main NatureRenderer ─────────────────────────────────────────────────────
export class NatureRenderer {
    /**
     * @param {THREE.Scene} scene
     * @param {number} seed
     */
    constructor(scene, seed = 42) {
        this.scene = scene;
        this.seed = seed;

        // Noise generators for terrain
        this.noiseSet = {
            terrain: new SimplexNoise(seed),
            detail:  new SimplexNoise(seed + 1),
            erosion: new SimplexNoise(seed + 3),
            micro:   new SimplexNoise(seed + 7),
        };

        // Biome mapping
        this.biomeMap = new BiomeMap(seed);

        // Loaded chunks keyed by "cx,cz"
        this.chunks = new Map();

        // Load queue for async/deferred generation
        this.loadQueue = [];       // [{cx,cz}]
        this.maxBuildsPerFrame = 1; // chunks to build per frame (increase after first load)
        this.totalChunksTarget = 0;
        this.totalChunksLoaded = 0;

        // Callbacks
        this.onProgress = null;   // (loaded, total) => void   — for loading screen
        this.onReady = null;      // () => void                — all initial chunks done

        this._ready = false;
        this._elapsedTime = 0;

        // Render distance
        this.renderDistance = NATURE_RENDER_DISTANCE;

        // Player position for LOD calculations
        this._playerX = 0;
        this._playerZ = 0;
        this._grassLodTimer = 0;  // throttle LOD checks
    }

    // ─── Chunk key ─────────────────────────────────────────────────────
    _key(cx, cz) { return `${cx},${cz}`; }

    // ─── Grass LOD level for a chunk based on distance to player ──────
    _grassLodForChunk(cx, cz) {
        const wcx = cx * NATURE_CHUNK_SIZE + NATURE_CHUNK_SIZE / 2;
        const wcz = cz * NATURE_CHUNK_SIZE + NATURE_CHUNK_SIZE / 2;
        const dist = Math.sqrt((wcx - this._playerX) ** 2 + (wcz - this._playerZ) ** 2);
        if (dist < NATURE_CHUNK_SIZE * 2.5) return 0;  // near: full density
        if (dist < NATURE_CHUNK_SIZE * 4.5) return 1;  // medium
        return 2;                                        // far: sparse
    }

    // ─── Get height at any world position (bilinear on loaded chunks) ──
    getHeightAt(wx, wz) {
        const cx = Math.floor(wx / NATURE_CHUNK_SIZE);
        const cz = Math.floor(wz / NATURE_CHUNK_SIZE);
        const chunk = this.chunks.get(this._key(cx, cz));
        if (chunk && chunk.terrain && chunk.terrain.built) {
            return chunk.terrain.sampleHeight(wx, wz);
        }
        // Fallback: compute analytically (slower but never missing)
        const tc = new TerrainChunk(cx, cz, this.noiseSet, this.biomeMap);
        return tc.getHeightAt(wx, wz);
    }

    // ─── Get biome at any world position ───────────────────────────────
    getBiomeAt(wx, wz) {
        const h = this.getHeightAt(wx, wz);
        return this.biomeMap.getBiome(wx, wz, h);
    }

    // ─── Initial load — enqueue a ring of chunks around spawn ──────────
    startInitialLoad(spawnX, spawnZ) {
        const cx0 = Math.floor(spawnX / NATURE_CHUNK_SIZE);
        const cz0 = Math.floor(spawnZ / NATURE_CHUNK_SIZE);
        const r = this.renderDistance;

        const toLoad = [];
        for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
                if (dx * dx + dz * dz > (r + 0.5) * (r + 0.5)) continue;
                toLoad.push({ cx: cx0 + dx, cz: cz0 + dz, dist: dx * dx + dz * dz });
            }
        }
        // Sort nearest first
        toLoad.sort((a, b) => a.dist - b.dist);
        this.loadQueue = toLoad;
        this.totalChunksTarget = toLoad.length;
        this.totalChunksLoaded = 0;
        this.maxBuildsPerFrame = 2; // build 2 per frame during load
    }

    // ─── Build a single chunk fully ────────────────────────────────────
    _buildChunk(cx, cz) {
        const key = this._key(cx, cz);
        if (this.chunks.has(key)) return;

        const cd = new NatureChunkData(cx, cz);

        // ── Terrain ──
        const tc = new TerrainChunk(cx, cz, this.noiseSet, this.biomeMap);
        tc.buildHeightmap();
        const terrainMesh = tc.buildMesh();
        this.scene.add(terrainMesh);
        cd.meshes.push(terrainMesh);
        cd.terrain = tc;

        // Track minimum height in chunk (for water).
        let minH = Infinity;
        for (let i = 0; i < tc.heights.length; i++) {
            if (tc.heights[i] < minH) minH = tc.heights[i];
        }
        cd.minHeight = minH;

        // Helpers for vegetation/rock builders
        const getH = (wx, wz) => tc.sampleHeight(wx, wz);
        const getBiome = (wx, wz) => {
            const h = tc.sampleHeight(wx, wz);
            return this.biomeMap.getBiome(wx, wz, h);
        };

        // ── Trees ──
        const rng = new SeededRandom(this.seed ^ (cx * 73856093) ^ (cz * 19349663));
        const worldX = cx * NATURE_CHUNK_SIZE;
        const worldZ = cz * NATURE_CHUNK_SIZE;
        const treeSpacing = 2.5;

        for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += treeSpacing) {
            for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += treeSpacing) {
                const wx = worldX + lx + rng.range(-1, 1);
                const wz = worldZ + lz + rng.range(-1, 1);
                const biome = getBiome(wx, wz);
                const bd = BiomeData[biome];
                if (!bd || bd.treeSpecies.length === 0) continue;
                if (!rng.chance(bd.treeDensity * 0.25)) continue; // scaled down from biome density

                const h = getH(wx, wz);
                if (h < SEA_LEVEL + 0.3) continue;

                const speciesId = rng.pick(bd.treeSpecies);
                const species = TreeSpecies[speciesId];
                if (!species) continue;

                const treeGroup = buildTree(speciesId, wx, h, wz, rng);
                if (treeGroup) {
                    this.scene.add(treeGroup);
                    cd.meshes.push(treeGroup);
                    // Store collision data for this tree
                    const ud = treeGroup.userData;
                    cd.treeColliders.push({
                        x: wx,
                        z: wz,
                        y: h,
                        radius: Math.max(ud.trunkRadius || 0.2, 0.2) + 0.15, // slight padding
                        height: ud.height || 5,
                    });
                }
            }
        }

        // ── Grass ──
        const grassLod = this._grassLodForChunk(cx, cz);
        const grass = buildGrass(cx, cz, getH, getBiome, this.seed, grassLod);
        if (grass) {
            this.scene.add(grass);
            cd.meshes.push(grass);
            cd.grassMesh = grass;
            cd.grassLod = grassLod;
        }

        // ── Flowers ──
        const flowers = buildFlowers(cx, cz, getH, getBiome, this.seed);
        if (flowers) {
            this.scene.add(flowers);
            cd.meshes.push(flowers);
        }

        // ── Bushes ──
        const bushes = buildBushes(cx, cz, getH, getBiome, this.seed);
        if (bushes) {
            this.scene.add(bushes);
            cd.meshes.push(bushes);
        }

        // ── Detail (ferns, mushrooms, moss) ──
        const details = buildDetails(cx, cz, getH, getBiome, this.seed);
        if (details) {
            this.scene.add(details);
            cd.meshes.push(details);
        }

        // ── Rocks ──
        const rocks = buildRocks(cx, cz, getH, getBiome, this.seed);
        if (rocks) {
            this.scene.add(rocks);
            cd.meshes.push(rocks);
            // Extract rock positions for collision
            for (const child of rocks.children) {
                if (child.isMesh) {
                    // Estimate radius from bounding sphere
                    child.geometry.computeBoundingSphere();
                    const r = child.geometry.boundingSphere
                        ? child.geometry.boundingSphere.radius
                        : 0.3;
                    // Only collide with stones and boulders (r > 0.25)
                    if (r > 0.25) {
                        cd.rockColliders.push({
                            x: child.position.x,
                            z: child.position.z,
                            y: child.position.y,
                            radius: r,
                        });
                    }
                }
            }
        }

        // ── Water ──
        const getMinH = () => cd.minHeight;
        const water = buildWater(cx, cz, getMinH);
        if (water) {
            this.scene.add(water);
            cd.meshes.push(water);
        }

        cd.built = true;
        this.chunks.set(key, cd);
    }

    // ─── Unload a chunk ────────────────────────────────────────────────
    _unloadChunk(key) {
        const cd = this.chunks.get(key);
        if (cd) {
            cd.disposeFrom(this.scene);
            this.chunks.delete(key);
        }
    }

    // ─── Frame update — build queued chunks & manage render distance ───
    update(playerX, playerZ, dt) {
        this._elapsedTime += dt;
        this._playerX = playerX;
        this._playerZ = playerZ;

        // Process load queue
        let builds = 0;
        while (this.loadQueue.length > 0 && builds < this.maxBuildsPerFrame) {
            const { cx, cz } = this.loadQueue.shift();
            if (!this.chunks.has(this._key(cx, cz))) {
                this._buildChunk(cx, cz);
                builds++;
                this.totalChunksLoaded++;
                if (this.onProgress) {
                    this.onProgress(this.totalChunksLoaded, this.totalChunksTarget);
                }
            }
        }

        // Check if initial load finished
        if (!this._ready && this.loadQueue.length === 0 && this.totalChunksTarget > 0) {
            this._ready = true;
            this.maxBuildsPerFrame = 1; // settle to 1 per frame for streaming
            if (this.onReady) this.onReady();
        }

        // ── Streaming: load new chunks that come into range ──
        if (this._ready) {
            const cx0 = Math.floor(playerX / NATURE_CHUNK_SIZE);
            const cz0 = Math.floor(playerZ / NATURE_CHUNK_SIZE);
            const r = this.renderDistance;

            // New chunks
            for (let dz = -r; dz <= r; dz++) {
                for (let dx = -r; dx <= r; dx++) {
                    if (dx * dx + dz * dz > (r + 0.5) * (r + 0.5)) continue;
                    const cx = cx0 + dx;
                    const cz = cz0 + dz;
                    const key = this._key(cx, cz);
                    if (!this.chunks.has(key)) {
                        // Queue for next frames
                        this.loadQueue.push({ cx, cz });
                    }
                }
            }

            // Unload far chunks
            const unloadDist = (r + 2) * NATURE_CHUNK_SIZE;
            for (const [key, cd] of this.chunks) {
                const wcx = cd.cx * NATURE_CHUNK_SIZE + NATURE_CHUNK_SIZE / 2;
                const wcz = cd.cz * NATURE_CHUNK_SIZE + NATURE_CHUNK_SIZE / 2;
                const dist = Math.sqrt((wcx - playerX) ** 2 + (wcz - playerZ) ** 2);
                if (dist > unloadDist) {
                    this._unloadChunk(key);
                }
            }

            // ── Grass LOD updates (check a few chunks per frame) ──
            this._grassLodTimer += dt;
            if (this._grassLodTimer > 0.25) {
                this._grassLodTimer = 0;
                this._updateGrassLods();
            }
        }

        // Animate water & grass
        animateWater(this._elapsedTime);
        animateGrass(this._elapsedTime);
    }

    // ─── Collision helpers ─────────────────────────────────────────────

    // ─── Grass LOD updates ───────────────────────────────────────────
    _updateGrassLods() {
        const MAX_REBUILDS = 2; // max grass rebuilds per LOD check
        let rebuilds = 0;

        // Collect chunks needing LOD change, sorted by distance (nearest first)
        const pending = [];
        for (const [key, cd] of this.chunks) {
            if (!cd.built || !cd.terrain) continue;
            const desiredLod = this._grassLodForChunk(cd.cx, cd.cz);
            if (desiredLod === cd.grassLod) continue;
            const wcx = cd.cx * NATURE_CHUNK_SIZE + NATURE_CHUNK_SIZE / 2;
            const wcz = cd.cz * NATURE_CHUNK_SIZE + NATURE_CHUNK_SIZE / 2;
            const dist = (wcx - this._playerX) ** 2 + (wcz - this._playerZ) ** 2;
            // Prioritize upgrades (lower LOD) over downgrades
            const priority = desiredLod < cd.grassLod ? dist * 0.5 : dist;
            pending.push({ cd, desiredLod, priority });
        }
        pending.sort((a, b) => a.priority - b.priority);

        for (const { cd, desiredLod } of pending) {
            if (rebuilds >= MAX_REBUILDS) break;
            this._rebuildChunkGrass(cd, desiredLod);
            rebuilds++;
        }
    }

    _rebuildChunkGrass(cd, newLod) {
        // Remove old grass mesh
        if (cd.grassMesh) {
            this.scene.remove(cd.grassMesh);
            const idx = cd.meshes.indexOf(cd.grassMesh);
            if (idx !== -1) cd.meshes.splice(idx, 1);
            cd.grassMesh = null;
        }

        const getH = (wx, wz) => cd.terrain.sampleHeight(wx, wz);
        const getBiome = (wx, wz) => {
            const h = cd.terrain.sampleHeight(wx, wz);
            return this.biomeMap.getBiome(wx, wz, h);
        };

        const grass = buildGrass(cd.cx, cd.cz, getH, getBiome, this.seed, newLod);
        if (grass) {
            this.scene.add(grass);
            cd.meshes.push(grass);
            cd.grassMesh = grass;
        }
        cd.grassLod = newLod;
    }

    // ─── Collision helpers ─────────────────────────────────────────────

    /**
     * Is the given world position underground (below terrain surface)?
     * Also checks collision with trees (cylinder) and rocks (sphere).
     */
    isSolidAtPosition(x, y, z) {
        const surfaceH = this.getHeightAt(x, z);
        // Below the terrain surface = solid
        if (y < surfaceH) return true;

        // Check tree and rock colliders in nearby chunks
        // (player could be near a chunk boundary, so check up to 2 chunks)
        const cx0 = Math.floor(x / NATURE_CHUNK_SIZE);
        const cz0 = Math.floor(z / NATURE_CHUNK_SIZE);

        for (let dcz = -1; dcz <= 1; dcz++) {
            for (let dcx = -1; dcx <= 1; dcx++) {
                const key = this._key(cx0 + dcx, cz0 + dcz);
                const cd = this.chunks.get(key);
                if (!cd || !cd.built) continue;

                // Tree colliders — cylindrical collision
                for (const tc of cd.treeColliders) {
                    const dx = x - tc.x;
                    const dz = z - tc.z;
                    const distXZ = Math.sqrt(dx * dx + dz * dz);
                    if (distXZ < tc.radius && y >= tc.y && y < tc.y + tc.height) {
                        return true;
                    }
                }

                // Rock colliders — spherical collision
                for (const rc of cd.rockColliders) {
                    const dx = x - rc.x;
                    const dy = y - rc.y;
                    const dz = z - rc.z;
                    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
                    if (dist < rc.radius) {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    /**
     * Get material at position (for water detection etc.)
     * Returns a pseudo block type.
     */
    getMaterialAtPosition(x, y, z) {
        const surfaceH = this.getHeightAt(x, z);
        if (y < surfaceH) return 1; // "solid" — generic ground
        if (y < SEA_LEVEL && surfaceH < SEA_LEVEL) return 9; // water (BlockType.WATER)
        return 0; // air
    }

    /**
     * Get the spawn height at world coordinates.
     */
    getSpawnHeight(wx, wz) {
        const h = this.getHeightAt(wx, wz);
        return Math.max(h, SEA_LEVEL) + 1.8;
    }

    /**
     * Remove grass instances near a world position (e.g. when a block is placed).
     * Zeroes the scale of any grass blade within `radius` of (wx, wz).
     */
    removeGrassAt(wx, wz, radius = 0.6) {
        const cx = Math.floor(wx / NATURE_CHUNK_SIZE);
        const cz = Math.floor(wz / NATURE_CHUNK_SIZE);

        // Check the chunk and its immediate neighbours (position may be near edge)
        const _mat = new THREE.Matrix4();
        const _pos = new THREE.Vector3();
        const _quat = new THREE.Quaternion();
        const _scl = new THREE.Vector3();
        const r2 = radius * radius;

        for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
                const key = this._key(cx + dx, cz + dz);
                const cd = this.chunks.get(key);
                if (!cd) continue;

                for (const mesh of cd.meshes) {
                    if (!mesh.isInstancedMesh || !mesh.name.startsWith('grass_')) continue;

                    let changed = false;
                    for (let i = 0; i < mesh.count; i++) {
                        mesh.getMatrixAt(i, _mat);
                        _mat.decompose(_pos, _quat, _scl);

                        const ddx = _pos.x - wx;
                        const ddz = _pos.z - wz;
                        if (ddx * ddx + ddz * ddz < r2) {
                            // Zero out instance by setting scale to 0
                            _scl.set(0, 0, 0);
                            _mat.compose(_pos, _quat, _scl);
                            mesh.setMatrixAt(i, _mat);
                            changed = true;
                        }
                    }
                    if (changed) {
                        mesh.instanceMatrix.needsUpdate = true;
                    }
                }
            }
        }
    }

    /**
     * Is this renderer ready (initial load complete)?
     */
    get ready() { return this._ready; }

    /**
     * Dispose everything.
     */
    dispose() {
        for (const [key] of this.chunks) {
            this._unloadChunk(key);
        }
    }
}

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
import { MineableNodeManager } from './mineableNodes.js';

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
        this.surfaceMeshes = [];  // surface-only meshes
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
                    if (child.geometry) child.geometry.dispose();
                    if (child.material) {
                        if (Array.isArray(child.material)) {
                            child.material.forEach(m => m.dispose());
                        } else {
                            child.material.dispose();
                        }
                    }
                    // Dispose InstancedMesh instance buffers
                    if (child.isInstancedMesh) {
                        if (child.instanceColor) child.instanceColor = null;
                    }
                });
            }
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) {
                if (Array.isArray(obj.material)) {
                    obj.material.forEach(m => m.dispose());
                } else {
                    obj.material.dispose();
                }
            }
            // Dispose InstancedMesh instance buffers on top-level objects
            if (obj.isInstancedMesh && obj.instanceColor) {
                obj.instanceColor = null;
            }
        }
        // Terrain mesh is unique per chunk, safe to dispose
        if (this.terrain) this.terrain.dispose();
        this.meshes.length = 0;
        this.surfaceMeshes.length = 0;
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

        // ── Blowing snow particle system ──
        this._snowParticles = null;
        this._snowCount = 800;
        this._initSnowParticles();

        // Mineable boulders, ore nodes, dirt mining
        this.mineableNodes = new MineableNodeManager(scene);

        // Persistent shovel deformation data (survives chunk rebuilds/unloads)
        // key -> { x, z, digs, baseRadius, baseDepth }
        this._terrainDigSites = new Map();
    }

    // ─── Chunk key ─────────────────────────────────────────────────────
    _key(cx, cz) { return `${cx},${cz}`; }

    _digSiteKey(wx, wz) {
        // Quantize to keep repeated shoveling in "the same spot" deepening one hole
        const q = 0.75;
        const qx = Math.round(wx / q) * q;
        const qz = Math.round(wz / q) * q;
        return `${qx.toFixed(2)},${qz.toFixed(2)}`;
    }

    _chunkIntersectsCircle(tc, wx, wz, radius) {
        const minX = tc.worldX;
        const maxX = tc.worldX + NATURE_CHUNK_SIZE;
        const minZ = tc.worldZ;
        const maxZ = tc.worldZ + NATURE_CHUNK_SIZE;
        return !(wx + radius < minX || wx - radius > maxX || wz + radius < minZ || wz - radius > maxZ);
    }

    _flattenLocalSpikes(tc, wx, wz, radius) {
        if (!tc || !tc.mesh || radius <= 0) return false;

        const geo = tc.mesh.geometry;
        const posAttr = geo.getAttribute('position');
        if (!posAttr) return false;

        const res = tc.res;
        const step = NATURE_CHUNK_SIZE / res;
        const r2 = radius * radius;
        const prevHeights = new Float32Array(tc.heights);
        let changed = false;

        for (let gz = 1; gz < res; gz++) {
            for (let gx = 1; gx < res; gx++) {
                const idx = gz * (res + 1) + gx;
                const vwx = tc.worldX + gx * step;
                const vwz = tc.worldZ + gz * step;
                const dx = vwx - wx;
                const dz = vwz - wz;
                if (dx * dx + dz * dz > r2) continue;

                const h = prevHeights[idx];
                const avg = (
                    prevHeights[idx - 1] +
                    prevHeights[idx + 1] +
                    prevHeights[idx - (res + 1)] +
                    prevHeights[idx + (res + 1)]
                ) * 0.25;

                // Only trim local peaks, preserve hole depth (don't lift valleys)
                const allowedAbove = avg + 0.02;
                if (h > allowedAbove) {
                    const newH = h - (h - allowedAbove) * 0.65;
                    posAttr.setY(idx, newH);
                    tc.heights[idx] = newH;
                    changed = true;
                }
            }
        }

        if (changed) posAttr.needsUpdate = true;
        return changed;
    }

    _applyTerrainDigStroke(tc, wx, wz, radius, depth) {
        if (!tc || !tc.mesh || radius <= 0 || depth <= 0) return false;

        const geo = tc.mesh.geometry;
        const posAttr = geo.getAttribute('position');
        const colAttr = geo.getAttribute('color');
        if (!posAttr || !colAttr) return false;

        const res = tc.res;
        const step = NATURE_CHUNK_SIZE / res;
        const r2 = radius * radius;
        let changed = false;

        // Hole shading colors: rim dirt + darker bottom tint for depth perception
        const dirtR = 0.42, dirtG = 0.30, dirtB = 0.18;
        const deepR = 0.20, deepG = 0.14, deepB = 0.09;

        for (let gz = 0; gz <= res; gz++) {
            for (let gx = 0; gx <= res; gx++) {
                const idx = gz * (res + 1) + gx;
                const vwx = tc.worldX + gx * step;
                const vwz = tc.worldZ + gz * step;
                const dx = vwx - wx;
                const dz = vwz - wz;
                const dist2 = dx * dx + dz * dz;
                if (dist2 > r2) continue;

                const t = 1 - Math.sqrt(dist2) / radius;
                const pushDown = depth * t * t;

                const curY = posAttr.getY(idx);
                const nextY = curY - pushDown;
                posAttr.setY(idx, nextY);
                tc.heights[idx] = nextY;

                // Stronger darkening toward the center/bottom to read as 3D depth
                const depthShade = Math.min(1, t * t * 1.25);
                const targetR = dirtR + (deepR - dirtR) * depthShade;
                const targetG = dirtG + (deepG - dirtG) * depthShade;
                const targetB = dirtB + (deepB - dirtB) * depthShade;
                const blend = Math.min(1, 0.35 + t * 1.15);
                const cr = colAttr.getX(idx);
                const cg = colAttr.getY(idx);
                const cb = colAttr.getZ(idx);
                colAttr.setXYZ(idx,
                    cr + (targetR - cr) * blend,
                    cg + (targetG - cg) * blend,
                    cb + (targetB - cb) * blend
                );

                changed = true;
            }
        }

        if (changed) {
            // Remove isolated raised pillars when nearby digs overlap (e.g. 2x2 shovel pattern)
            this._flattenLocalSpikes(tc, wx, wz, radius * 1.25);
            posAttr.needsUpdate = true;
            colAttr.needsUpdate = true;
            geo.computeVertexNormals();
        }

        return changed;
    }

    _reapplyTerrainDigSitesToChunk(tc) {
        if (!tc || !tc.mesh || this._terrainDigSites.size === 0) return;

        for (const site of this._terrainDigSites.values()) {
            const maxRadius = site.baseRadius * (1 + Math.min(3, Math.max(0, site.digs - 1)) * 0.12);
            if (!this._chunkIntersectsCircle(tc, site.x, site.z, maxRadius + 0.25)) continue;

            // Replay every dig stroke so rebuilt chunks match the current accumulated hole depth
            for (let i = 1; i <= site.digs; i++) {
                const radiusI = site.baseRadius * (1 + Math.min(3, i - 1) * 0.12);
                const depthI = site.baseDepth * (1 + Math.min(4, i - 1) * 0.55);
                this._applyTerrainDigStroke(tc, site.x, site.z, radiusI, depthI);
            }
        }
    }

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
        const tc = new TerrainChunk(cx, cz, this.noiseSet, this.biomeMap, this.seed);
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
        this.maxBuildsPerFrame = 5; // build 5 per frame during load
    }

    // ─── Build a single chunk fully ────────────────────────────────────
    _buildChunk(cx, cz) {
        const key = this._key(cx, cz);
        if (this.chunks.has(key)) return;

        const cd = new NatureChunkData(cx, cz);

        // ── Terrain ──
        const tc = new TerrainChunk(cx, cz, this.noiseSet, this.biomeMap, this.seed);
        tc.buildHeightmap();
        const terrainMesh = tc.buildMesh();
        this.scene.add(terrainMesh);
        cd.meshes.push(terrainMesh);
        cd.surfaceMeshes.push(terrainMesh);
        cd.terrain = tc;

        // Reapply persistent shovel deformations for this chunk
        this._reapplyTerrainDigSitesToChunk(tc);

        // Track minimum height in chunk (for water).
        let minH = Infinity;
        for (let i = 0; i < tc.heights.length; i++) {
            if (tc.heights[i] < minH) minH = tc.heights[i];
        }
        cd.minHeight = minH;

        // Helpers for vegetation/rock builders
        const getH = (wx, wz) => tc.sampleHeight(wx, wz);
        // Use the pre-computed biomes array from the terrain heightmap.
        // This avoids re-evaluating 10+ noise octaves per grass/rock/vegetation
        // position candidate — the single biggest cause of chunk-build lag.
        const getBiome = (wx, wz) => tc.sampleBiome(wx, wz);

        // ── Distance-based LOD — skip expensive features for far chunks ──
        const wcx = cx * NATURE_CHUNK_SIZE + NATURE_CHUNK_SIZE / 2;
        const wcz = cz * NATURE_CHUNK_SIZE + NATURE_CHUNK_SIZE / 2;
        const chunkDist = Math.sqrt((wcx - this._playerX) ** 2 + (wcz - this._playerZ) ** 2);
        const isNear = chunkDist < NATURE_CHUNK_SIZE * 3.5;   // ~56 units
        const isMid  = chunkDist < NATURE_CHUNK_SIZE * 5;     // ~80 units

        const worldX = cx * NATURE_CHUNK_SIZE;
        const worldZ = cz * NATURE_CHUNK_SIZE;

        // ── Trees (always, needed for collision) ──
        const rng = new SeededRandom(this.seed ^ (cx * 73856093) ^ (cz * 19349663));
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
                    cd.surfaceMeshes.push(treeGroup);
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
            cd.surfaceMeshes.push(grass);
            cd.grassMesh = grass;
            cd.grassLod = grassLod;
        }

        // ── Flowers (near + mid only) ──
        if (isMid) {
            const flowers = buildFlowers(cx, cz, getH, getBiome, this.seed);
            if (flowers) {
                this.scene.add(flowers);
                cd.meshes.push(flowers);
                cd.surfaceMeshes.push(flowers);
            }
        }

        // ── Bushes (near + mid only) ──
        if (isMid) {
            const bushes = buildBushes(cx, cz, getH, getBiome, this.seed);
            if (bushes) {
                this.scene.add(bushes);
                cd.meshes.push(bushes);
                cd.surfaceMeshes.push(bushes);
            }
        }

        // ── Detail — ferns, mushrooms, moss (near only) ──
        if (isNear) {
            const details = buildDetails(cx, cz, getH, getBiome, this.seed);
            if (details) {
                this.scene.add(details);
                cd.meshes.push(details);
                cd.surfaceMeshes.push(details);
            }
        }

        // ── Rocks ──
        const rocks = buildRocks(cx, cz, getH, getBiome, this.seed);
        if (rocks) {
            this.scene.add(rocks);
            cd.meshes.push(rocks);
            cd.surfaceMeshes.push(rocks);
            // Extract rock collision data (pre-computed by buildRocks)
            if (rocks.userData.colliders) {
                for (const c of rocks.userData.colliders) {
                    cd.rockColliders.push(c);
                }
            }
        }

        // ── Water ──
        const getMinH = () => cd.minHeight;
        const water = buildWater(cx, cz, getMinH);
        if (water) {
            this.scene.add(water);
            cd.meshes.push(water);
            cd.surfaceMeshes.push(water);
        }

        // ── Mineable surface boulders ──
        const boulderMeshes = this.mineableNodes.buildSurfaceBoulders(cx, cz, getH, this.seed) || [];
        for (const m of boulderMeshes) {
            cd.meshes.push(m);
            cd.surfaceMeshes.push(m);
        }

        // ── Mineable surface stones ──
        const stoneMeshes = this.mineableNodes.buildSurfaceStones(cx, cz, getH, getBiome, this.seed) || [];
        for (const m of stoneMeshes) {
            cd.meshes.push(m);
            cd.surfaceMeshes.push(m);
        }

        // ── Mineable surface pebbles ──
        const pebbleMeshes = this.mineableNodes.buildSurfacePebbles(cx, cz, getH, getBiome, this.seed) || [];
        for (const m of pebbleMeshes) {
            cd.meshes.push(m);
            cd.surfaceMeshes.push(m);
        }

        cd.built = true;
        this.chunks.set(key, cd);
    }

    // ─── Unload a chunk ────────────────────────────────────────────────
    _unloadChunk(key) {
        const cd = this.chunks.get(key);
        if (cd) {
            this.mineableNodes.disposeChunk(cd.cx, cd.cz);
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
                try {
                    this._buildChunk(cx, cz);
                } catch (err) {
                    console.error(`[NatureRenderer] Failed to build chunk (${cx}, ${cz})`, err);
                } finally {
                    builds++;
                    this.totalChunksLoaded++;
                    if (this.onProgress) {
                        this.onProgress(this.totalChunksLoaded, this.totalChunksTarget);
                    }
                }
            }
        }

        // Check if initial load finished
        if (!this._ready && this.loadQueue.length === 0 && this.totalChunksTarget > 0) {
            this._ready = true;
            this.maxBuildsPerFrame = 1; // settle to 1 per frame for streaming
            if (this.onReady) {
                try {
                    this.onReady();
                } catch (err) {
                    console.error('[NatureRenderer] onReady callback failed', err);
                }
            }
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

        // Animate blowing snow
        this._updateSnowParticles(playerX, playerZ, dt);
    }

    // ─── Blowing Snow Particle System ───────────────────────────────
    _initSnowParticles() {
        const count = this._snowCount;
        const geo = new THREE.BufferGeometry();
        const positions = new Float32Array(count * 3);
        const alphas = new Float32Array(count);
        const sizes = new Float32Array(count);

        for (let i = 0; i < count; i++) {
            positions[i * 3]     = (Math.random() - 0.5) * 60;
            positions[i * 3 + 1] = Math.random() * 15;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 60;
            alphas[i] = Math.random();
            sizes[i] = 0.15 + Math.random() * 0.25;
        }

        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
        geo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

        const mat = new THREE.ShaderMaterial({
            uniforms: {
                uColor: { value: new THREE.Color(0xeeeeff) },
                uOpacity: { value: 0.0 },
            },
            vertexShader: `
                attribute float alpha;
                attribute float size;
                varying float vAlpha;
                void main() {
                    vAlpha = alpha;
                    vec4 mv = modelViewMatrix * vec4(position, 1.0);
                    gl_PointSize = size * (200.0 / -mv.z);
                    gl_Position = projectionMatrix * mv;
                }
            `,
            fragmentShader: `
                uniform vec3 uColor;
                uniform float uOpacity;
                varying float vAlpha;
                void main() {
                    float d = length(gl_PointCoord - 0.5) * 2.0;
                    if (d > 1.0) discard;
                    float a = (1.0 - d * d) * vAlpha * uOpacity;
                    gl_FragColor = vec4(uColor, a);
                }
            `,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });

        this._snowParticles = new THREE.Points(geo, mat);
        this._snowParticles.frustumCulled = false;
        this.scene.add(this._snowParticles);
    }

    _updateSnowParticles(playerX, playerZ, dt) {
        if (!this._snowParticles) return;

        // Check player elevation — only show snow above snowline
        const playerH = this.getHeightAt(playerX, playerZ);
        const snowThreshold = 48;
        const fullSnow = 58;
        const snowIntensity = Math.max(0, Math.min(1, (playerH - snowThreshold) / (fullSnow - snowThreshold)));

        this._snowParticles.material.uniforms.uOpacity.value = snowIntensity * 0.6;

        if (snowIntensity <= 0) return;

        // Center particles around player
        this._snowParticles.position.set(playerX, playerH + 3, playerZ);

        const positions = this._snowParticles.geometry.getAttribute('position');
        const alphas = this._snowParticles.geometry.getAttribute('alpha');
        const arr = positions.array;
        const alp = alphas.array;

        // Wind direction with slight time variation
        const windAngle = 0.7 + Math.sin(this._elapsedTime * 0.1) * 0.3;
        const windSpeed = 8 + snowIntensity * 6;
        const windX = Math.cos(windAngle) * windSpeed * dt;
        const windZ = Math.sin(windAngle) * windSpeed * dt;
        const fallSpeed = 1.5 * dt;

        for (let i = 0; i < this._snowCount; i++) {
            const i3 = i * 3;

            // Move with wind + slight turbulence
            arr[i3]     += windX + (Math.random() - 0.5) * 2 * dt;
            arr[i3 + 1] -= fallSpeed + Math.random() * 0.5 * dt;
            arr[i3 + 2] += windZ + (Math.random() - 0.5) * 2 * dt;

            // Fade flicker
            alp[i] += (Math.random() - 0.5) * 0.8 * dt;
            alp[i] = Math.max(0.1, Math.min(1.0, alp[i]));

            // Recycle particles that go too far or too low
            if (arr[i3 + 1] < -5 || Math.abs(arr[i3]) > 35 || Math.abs(arr[i3 + 2]) > 35) {
                arr[i3]     = (Math.random() - 0.5) * 60;
                arr[i3 + 1] = 8 + Math.random() * 10;
                arr[i3 + 2] = (Math.random() - 0.5) * 60;
                alp[i] = 0.3 + Math.random() * 0.7;
            }
        }

        positions.needsUpdate = true;
        alphas.needsUpdate = true;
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
            const sIdx = cd.surfaceMeshes.indexOf(cd.grassMesh);
            if (sIdx !== -1) cd.surfaceMeshes.splice(sIdx, 1);
            cd.grassMesh = null;
        }

        const getH = (wx, wz) => cd.terrain.sampleHeight(wx, wz);
        const getBiome = (wx, wz) => cd.terrain.sampleBiome(wx, wz);

        const grass = buildGrass(cd.cx, cd.cz, getH, getBiome, this.seed, newLod);
        if (grass) {
            this.scene.add(grass);
            cd.meshes.push(grass);
            cd.surfaceMeshes.push(grass);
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

        // Check mineable boulders / stones (individual meshes with live collision)
        if (this.mineableNodes) {
            const node = this.mineableNodes.getNodeAt(x, y, z, 2.5);
            if (node && !node.destroyed && node.radius >= 0.4) {
                const dx = x - node.x;
                const dy = y - node.y;
                const dz = z - node.z;
                const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (dist < node.radius * 0.85) {
                    return true;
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

        // Water check
        if (y < SEA_LEVEL && surfaceH < SEA_LEVEL) {
            return 9; // water (BlockType.WATER)
        }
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
     * Dig a small hole in the terrain mesh at world position (wx, wz).
     * Pushes nearby vertices downward, darkens their colour to dirt-brown,
     * and removes grass in the affected area.
     * @param {number} wx - world X
     * @param {number} wz - world Z
     * @param {number} radius - radius of the hole in world units (default 0.55)
     * @param {number} depth  - how far to push vertices down (default 0.35)
     * @returns {boolean} true if terrain was modified
     */
    digHoleAt(wx, wz, radius = 0.55, depth = 0.35) {
        // Track and accumulate digs at a quantized site so repeated shovels deepen one hole
        const siteKey = this._digSiteKey(wx, wz);
        let site = this._terrainDigSites.get(siteKey);
        if (!site) {
            site = { x: wx, z: wz, digs: 0, baseRadius: radius, baseDepth: depth };
            this._terrainDigSites.set(siteKey, site);
        } else {
            // Keep center stable but slightly follow player's exact aim
            const w = Math.min(0.2, 1 / (site.digs + 1));
            site.x = site.x * (1 - w) + wx * w;
            site.z = site.z * (1 - w) + wz * w;
        }

        site.digs += 1;

        // Make hole visibly deeper and slightly wider over repeated digs
        const effectiveRadius = site.baseRadius * (1 + Math.min(3, site.digs - 1) * 0.12);
        const effectiveDepth = site.baseDepth * (1 + Math.min(4, site.digs - 1) * 0.55);

        const r = effectiveRadius + 0.75;
        const minCX = Math.floor((site.x - r) / NATURE_CHUNK_SIZE);
        const maxCX = Math.floor((site.x + r) / NATURE_CHUNK_SIZE);
        const minCZ = Math.floor((site.z - r) / NATURE_CHUNK_SIZE);
        const maxCZ = Math.floor((site.z + r) / NATURE_CHUNK_SIZE);

        let modified = false;
        for (let ccx = minCX; ccx <= maxCX; ccx++) {
            for (let ccz = minCZ; ccz <= maxCZ; ccz++) {
                const cd = this.chunks.get(this._key(ccx, ccz));
                if (!cd || !cd.terrain || !cd.terrain.mesh) continue;
                if (!this._chunkIntersectsCircle(cd.terrain, site.x, site.z, effectiveRadius + 0.25)) continue;

                if (this._applyTerrainDigStroke(cd.terrain, site.x, site.z, effectiveRadius, effectiveDepth)) {
                    modified = true;
                }
            }
        }

        if (modified) {
            this.removeGrassAt(site.x, site.z, effectiveRadius + 0.35);
        }

        return modified;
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

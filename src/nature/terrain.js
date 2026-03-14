/**
 * Smooth terrain mesh generation.
 * Replaces the micro-voxel box terrain with a smooth heightmap mesh per chunk.
 * Uses vertex colors for ground material (grass, soil, sand, rock, snow).
 * Resolution: TERRAIN_RESOLUTION×TERRAIN_RESOLUTION vertices per chunk.
 */
import * as THREE from 'three';
import { SimplexNoise, fbm } from '../noise.js';
import { NATURE_CHUNK_SIZE, TERRAIN_RESOLUTION, SEA_LEVEL, SeededRandom } from './core.js';
import { BiomeData } from './biomes.js';

const _color = new THREE.Color();
const _c2 = new THREE.Color();

export class TerrainChunk {
    /**
     * @param {number} cx - chunk x index
     * @param {number} cz - chunk z index
     * @param {object} noiseSet - { terrain, detail, erosion, micro }
     * @param {import('./biomes.js').BiomeMap} biomeMap
     */
    constructor(cx, cz, noiseSet, biomeMap, seed = 42) {
        this.cx = cx;
        this.cz = cz;
        this.noiseSet = noiseSet;
        this.biomeMap = biomeMap;
        this.seed = seed;

        this.worldX = cx * NATURE_CHUNK_SIZE;
        this.worldZ = cz * NATURE_CHUNK_SIZE;

        // Heightmap cache: (res+1)×(res+1) so neighbouring chunks share edge heights
        const res = TERRAIN_RESOLUTION;
        this.res = res;
        this.heights = new Float32Array((res + 1) * (res + 1));
        this.biomes = new Array((res + 1) * (res + 1)); // biome id per vertex
        this.normals = null;

        this.mesh = null;
        this.built = false;
    }

    /** World XZ from grid index */
    _worldPos(gx, gz) {
        const step = NATURE_CHUNK_SIZE / this.res;
        return [this.worldX + gx * step, this.worldZ + gz * step];
    }

    /**
     * Compute terrain height at a world position.
     * Multi-octave noise with biome-driven amplitude.
     */
    getHeightAt(wx, wz) {
        const ns = this.noiseSet;

        // Continental-scale (large features)
        const continental = fbm(ns.terrain, wx * 0.001, wz * 0.001, 6, 2, 0.5);

        // Regional hills
        const regional = fbm(ns.terrain, wx * 0.006 + 100, wz * 0.006 + 100, 5, 2, 0.5);

        // Local micro-detail
        const detail = fbm(ns.detail, wx * 0.04, wz * 0.04, 4, 2, 0.5);

        // Erosion-like channels
        const erosion = Math.abs(ns.erosion.noise2D(wx * 0.008 + 300, wz * 0.008 + 300));

        // Combine with weights
        let h = 40 + continental * 8 + regional * 10 + detail * 2.5;

        // Erosion carves valleys
        h -= erosion * 4;

        // ── Mountain amplification ──
        const mtn = this.biomeMap.getMountainness(wx, wz);
        if (mtn > 0) {
            // Sharp ridges from absolute-value noise
            const ridge = 1.0 - Math.abs(ns.terrain.noise2D(wx * 0.004 + 500, wz * 0.004 + 500));
            const peak = fbm(ns.detail, wx * 0.008 + 800, wz * 0.008 + 800, 3, 2, 0.5);
            h += mtn * (25 + ridge * 18 + peak * 8);
            // Steeper micro-roughness on mountains
            h += mtn * ns.micro.noise2D(wx * 0.08, wz * 0.08) * 3;
        }

        // ── Desert dune shaping ──
        const duneStr = this.biomeMap.getDuneStrength(wx, wz);
        if (duneStr > 0) {
            // Rolling dune waves at two scales
            const dune1 = Math.sin(wx * 0.04 + wz * 0.025 + ns.terrain.noise2D(wx * 0.01, wz * 0.01) * 2) * 0.5 + 0.5;
            const dune2 = Math.sin(wx * 0.015 - wz * 0.035 + 2.0) * 0.5 + 0.5;
            const duneH = dune1 * 4.5 + dune2 * 3;
            h += duneStr * duneH;
            // Flatten out low-frequency variation so dunes dominate
            h = h * (1 - duneStr * 0.3) + (40 + duneH * duneStr) * (duneStr * 0.3);
        }

        // Fine micro-roughness
        const micro = ns.micro.noise2D(wx * 0.2, wz * 0.2) * 0.15;
        h += micro;

        return Math.max(1, h);
    }

    /**
     * Build the heightmap and determine per-vertex biome.
     */
    buildHeightmap() {
        const res = this.res;
        for (let gz = 0; gz <= res; gz++) {
            for (let gx = 0; gx <= res; gx++) {
                const [wx, wz] = this._worldPos(gx, gz);
                const h = this.getHeightAt(wx, wz);
                const idx = gz * (res + 1) + gx;
                this.heights[idx] = h;

                // Biome at this vertex
                this.biomes[idx] = this.biomeMap.getBiome(wx, wz, h);
            }
        }
    }

    /**
     * Build Three.js mesh from heightmap.
     */
    buildMesh() {
        const res = this.res;
        const step = NATURE_CHUNK_SIZE / res;
        const vertCount = (res + 1) * (res + 1);
        const positions = new Float32Array(vertCount * 3);
        const colors = new Float32Array(vertCount * 3);
        const indices = [];

        // Micro-variation noise for ground colour detail
        const ns = this.noiseSet;

        for (let gz = 0; gz <= res; gz++) {
            for (let gx = 0; gx <= res; gx++) {
                const idx = gz * (res + 1) + gx;
                const [wx, wz] = this._worldPos(gx, gz);
                const h = this.heights[idx];
                const biome = this.biomes[idx];
                const bd = BiomeData[biome];
                if (!bd) {
                    _color.setHex(0x5a8a30); // fallback green
                    colors[idx * 3] = _color.r;
                    colors[idx * 3 + 1] = _color.g;
                    colors[idx * 3 + 2] = _color.b;
                    continue;
                }

                // Position (local coordinates — mesh will be positioned at chunk origin)
                positions[idx * 3]     = gx * step;
                positions[idx * 3 + 1] = h;
                positions[idx * 3 + 2] = gz * step;

                // Ground colour
                const colorVar = ns.micro.noise2D(wx * 0.15 + 500, wz * 0.15 + 500);
                const colorIdx = colorVar < -0.3 ? 2 : (colorVar > 0.3 ? 1 : 0);
                _color.setHex(bd.groundColors[colorIdx]);

                // Slope-based rock reveal
                if (idx > 0 && gx > 0 && gz > 0) {
                    const hL = this.heights[idx - 1];
                    const hD = this.heights[idx - (res + 1)];
                    const slope = Math.abs(h - hL) / step + Math.abs(h - hD) / step;
                    if (slope > 1.5) {
                        // Steep = exposed rock
                        _c2.setHex(0x888888);
                        const t = Math.min(1, (slope - 1.5) / 2);
                        _color.lerp(_c2, t);
                    }
                }

                // Mountain rock tint — exposed grey/brown rock at mountain elevations
                if (biome === 'mountain') {
                    const rockBlend = Math.min(1, Math.max(0, (h - 52) / 15));
                    _c2.setHex(0x8a8878);
                    _color.lerp(_c2, rockBlend * 0.6);
                }

                // Desert sand tint — warm golden sand
                if (biome === 'desert') {
                    _c2.setHex(0xe0c880);
                    _color.lerp(_c2, 0.3);
                }

                // ── Advanced Snow System ──────────────────────────────────
                // Snow depends on elevation, slope, noise patchiness,
                // facing direction (north-facing bias), and wind patterns.

                const SNOW_START   = 50;   // snow begins fading in
                const SNOW_FULL    = 65;   // nearly guaranteed snow
                const SNOW_PEAK    = 72;   // white-capped peaks

                if (h > SNOW_START) {
                    // 1) Elevation factor — gradual fade-in
                    const elevFactor = Math.min(1, (h - SNOW_START) / (SNOW_FULL - SNOW_START));

                    // 2) Slope detection — steep = less snow, flat = more
                    let slope = 0;
                    if (idx > 0 && gx > 0 && gz > 0) {
                        const hL2 = this.heights[idx - 1];
                        const hD2 = this.heights[idx - (res + 1)];
                        slope = Math.abs(h - hL2) / step + Math.abs(h - hD2) / step;
                    }
                    // Cliffs (slope > 2.5) get almost no snow; gentle slopes get full
                    const slopeFactor = Math.max(0, 1.0 - slope / 2.5);

                    // 3) Noise patchiness — breaks up uniform snow edges
                    const patchNoise = ns.micro.noise2D(wx * 0.06 + 1000, wz * 0.06 + 1000);
                    const patchFactor = 0.5 + patchNoise * 0.5; // 0..1

                    // 4) Wind-blown drift patterns — elongated streaks
                    const windAngle = 0.7; // prevailing wind direction (radians)
                    const windX = wx * Math.cos(windAngle) + wz * Math.sin(windAngle);
                    const windDrift = ns.terrain.noise2D(windX * 0.03 + 2000, wz * 0.015 + 2000);
                    const windFactor = 0.6 + windDrift * 0.4; // 0.2..1.0

                    // 5) North-facing bias — approximate face normal from height differences
                    let facingFactor = 1.0;
                    if (gx > 0 && gz > 0 && gx < res && gz < res) {
                        // dh/dz > 0 means surface faces -Z (north-ish) → more snow
                        // dh/dz < 0 means surface faces +Z (south-ish) → less snow
                        const hN = this.heights[(gz - 1) * (res + 1) + gx];
                        const hS = this.heights[(gz + 1) * (res + 1) + gx];
                        const dzSlope = (hS - hN) / (2 * step); // positive = north-facing
                        facingFactor = 0.7 + dzSlope * 0.5; // slight bias
                        facingFactor = Math.max(0.3, Math.min(1.2, facingFactor));
                    }

                    // 6) Peak bias — very high always snowy regardless of other factors
                    const peakBoost = h > SNOW_PEAK ? 1.0 : 0.0;

                    // Combine all factors
                    let snowAmount = elevFactor * slopeFactor * patchFactor * windFactor * facingFactor;
                    // Peak override — ensure white caps
                    snowAmount = Math.max(snowAmount, peakBoost);
                    snowAmount = Math.max(0, Math.min(1, snowAmount));

                    if (snowAmount > 0.05) {
                        // Vary snow color slightly — blue-white vs warm-white
                        const snowTint = ns.micro.noise2D(wx * 0.12 + 3000, wz * 0.12 + 3000);
                        if (snowTint > 0.3) {
                            _c2.setHex(0xf0f0ff); // blue-white
                        } else if (snowTint < -0.3) {
                            _c2.setHex(0xe8e4da); // warm/dirty snow
                        } else {
                            _c2.setHex(0xeeeef4); // neutral snow
                        }
                        _color.lerp(_c2, snowAmount);
                    }
                }

                // Near sea-level sand tint
                if (h < SEA_LEVEL + 1.2 && biome !== 'wetland') {
                    _c2.setHex(0xd4c490);
                    const t = Math.min(1, Math.max(0, 1 - (h - SEA_LEVEL) / 1.2));
                    _color.lerp(_c2, t * 0.7);
                }

                // Subtle per-pixel noise tint
                const tint = ns.micro.noise2D(wx * 0.8, wz * 0.8) * 0.04;
                _color.r = Math.max(0, Math.min(1, _color.r + tint));
                _color.g = Math.max(0, Math.min(1, _color.g + tint));
                _color.b = Math.max(0, Math.min(1, _color.b + tint * 0.5));

                colors[idx * 3]     = _color.r;
                colors[idx * 3 + 1] = _color.g;
                colors[idx * 3 + 2] = _color.b;
            }
        }

        // Triangle indices
        for (let gz = 0; gz < res; gz++) {
            for (let gx = 0; gx < res; gx++) {
                const a = gz * (res + 1) + gx;
                const b = a + 1;
                const c = (gz + 1) * (res + 1) + gx;
                const d = c + 1;
                indices.push(a, c, b);
                indices.push(b, c, d);
            }
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();

        const material = new THREE.MeshLambertMaterial({
            vertexColors: true,
            side: THREE.FrontSide,
        });

        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.position.set(this.worldX, 0, this.worldZ);
        this.mesh.receiveShadow = true;
        this.mesh.name = `terrain_${this.cx}_${this.cz}`;
        this.built = true;
        return this.mesh;
    }

    /**
     * Get interpolated height at any world position within this chunk.
     */
    sampleHeight(wx, wz) {
        const lx = wx - this.worldX;
        const lz = wz - this.worldZ;
        const step = NATURE_CHUNK_SIZE / this.res;
        const gx = lx / step;
        const gz = lz / step;

        const gx0 = Math.max(0, Math.min(this.res - 1, Math.floor(gx)));
        const gz0 = Math.max(0, Math.min(this.res - 1, Math.floor(gz)));
        const gx1 = gx0 + 1;
        const gz1 = gz0 + 1;
        const fx = gx - gx0;
        const fz = gz - gz0;

        const h00 = this.heights[gz0 * (this.res + 1) + gx0];
        const h10 = this.heights[gz0 * (this.res + 1) + gx1];
        const h01 = this.heights[gz1 * (this.res + 1) + gx0];
        const h11 = this.heights[gz1 * (this.res + 1) + gx1];

        // Bilinear interpolation
        return h00 * (1 - fx) * (1 - fz) +
               h10 * fx * (1 - fz) +
               h01 * (1 - fx) * fz +
               h11 * fx * fz;
    }

    /**
     * Fast biome lookup using the pre-computed biomes array (nearest-neighbour).
     * Avoids re-evaluating noise — use this instead of biomeMap.getBiome() inside
     * per-chunk builders that already have access to a built TerrainChunk.
     */
    sampleBiome(wx, wz) {
        const lx = wx - this.worldX;
        const lz = wz - this.worldZ;
        const step = NATURE_CHUNK_SIZE / this.res;
        const gx = Math.max(0, Math.min(this.res, Math.round(lx / step)));
        const gz = Math.max(0, Math.min(this.res, Math.round(lz / step)));
        return this.biomes[gz * (this.res + 1) + gx];
    }

    dispose() {
        if (this.mesh) {
            this.mesh.geometry.dispose();
            this.mesh.material.dispose();
        }
    }
}


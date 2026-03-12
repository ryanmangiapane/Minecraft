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
    constructor(cx, cz, noiseSet, biomeMap) {
        this.cx = cx;
        this.cz = cz;
        this.noiseSet = noiseSet;
        this.biomeMap = biomeMap;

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

                // Altitude-based snow
                if (h > 55) {
                    _c2.setHex(0xeeeef4);
                    const t = Math.min(1, (h - 55) / 8);
                    _color.lerp(_c2, t);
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

    dispose() {
        if (this.mesh) {
            this.mesh.geometry.dispose();
            this.mesh.material.dispose();
        }
    }
}


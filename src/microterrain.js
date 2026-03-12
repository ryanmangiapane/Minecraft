import * as THREE from 'three';
import { BlockType, BlockData } from './blocks.js';
import { CHUNK_SIZE } from './chunk.js';
import { MICRO_RESOLUTION, MICRO_UNIT } from './microvoxel.js';

const MICRO_RENDER_DISTANCE = 2;
const SURFACE_GROUP_NAME = 'NativeMicroTerrain';

function chunkKey(cx, cz) {
    return `${cx},${cz}`;
}

function getColorFor(type) {
    return BlockData[type]?.top ?? BlockData[type]?.side ?? 0x888888;
}

function geometryKey(width, height, depth) {
    return `${width}:${height}:${depth}`;
}

export class MicroTerrainSystem {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        this.chunks = new Map();
        this.materials = new Map();
        this.geometryCache = new Map();
        this.dirty = new Set();
        this.group = new THREE.Group();
        this.group.name = SURFACE_GROUP_NAME;
        this.scene.add(this.group);
    }

    invalidateRegion(centerX, centerZ, radius) {
        const minChunkX = Math.floor((centerX - radius) / CHUNK_SIZE);
        const maxChunkX = Math.floor((centerX + radius) / CHUNK_SIZE);
        const minChunkZ = Math.floor((centerZ - radius) / CHUNK_SIZE);
        const maxChunkZ = Math.floor((centerZ + radius) / CHUNK_SIZE);
        for (let cx = minChunkX; cx <= maxChunkX; cx++) {
            for (let cz = minChunkZ; cz <= maxChunkZ; cz++) {
                this.dirty.add(chunkKey(cx, cz));
            }
        }
    }

    getMaterial(type) {
        if (!this.materials.has(type)) {
            this.materials.set(type, new THREE.MeshLambertMaterial({ color: getColorFor(type) }));
        }
        return this.materials.get(type);
    }

    getGeometry(width, height, depth) {
        const key = geometryKey(width, height, depth);
        if (!this.geometryCache.has(key)) {
            this.geometryCache.set(key, new THREE.BoxGeometry(width, height, depth));
        }
        return this.geometryCache.get(key);
    }

    addBox(boxesByType, type, x, y, z, w, h, d) {
        if (type === BlockType.AIR || w <= 0 || h <= 0 || d <= 0) return;
        if (!boxesByType.has(type)) boxesByType.set(type, []);
        boxesByType.get(type).push({ x, y, z, w, h, d });
    }

    isSuppressedAt(wx, wy, wz) {
        const override = this.world.microvoxels.getOverrideAtPosition(wx, wy, wz);
        if (override.hasEntry) return true;

        const structural = this.world.getBlock(Math.floor(wx), Math.floor(wy), Math.floor(wz));
        return structural !== BlockType.AIR;
    }

    createInstancedMesh(type, boxes) {
        const mesh = new THREE.InstancedMesh(this.getGeometry(1, 1, 1), this.getMaterial(type), boxes.length);
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();

        for (let i = 0; i < boxes.length; i++) {
            const box = boxes[i];
            position.set(box.x + box.w * 0.5, box.y + box.h * 0.5, box.z + box.d * 0.5);
            scale.set(box.w, box.h, box.d);
            matrix.compose(position, quaternion, scale);
            mesh.setMatrixAt(i, matrix);
        }

        mesh.instanceMatrix.needsUpdate = true;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        return mesh;
    }

    generateChunkMesh(cx, cz) {
        const key = chunkKey(cx, cz);
        const existing = this.chunks.get(key);
        if (existing) {
            this.group.remove(existing.mesh);
            this.chunks.delete(key);
        }

        const group = new THREE.Group();
        const boxesByType = new Map();
        const chunkWorldX = cx * CHUNK_SIZE;
        const chunkWorldZ = cz * CHUNK_SIZE;
        const microSize = CHUNK_SIZE * MICRO_RESOLUTION;
        const heights = new Int32Array(microSize * microSize);
        const topTypes = new Uint16Array(microSize * microSize);
        const hidden = new Uint8Array(microSize * microSize);
        const visited = new Uint8Array(microSize * microSize);
        const idx = (x, z) => z * microSize + x;

        for (let mz = 0; mz < microSize; mz++) {
            for (let mx = 0; mx < microSize; mx++) {
                const wx = chunkWorldX + (mx + 0.5) * MICRO_UNIT;
                const wz = chunkWorldZ + (mz + 0.5) * MICRO_UNIT;
                const topCell = Math.floor(this.world.getMicroSurfaceHeight(wx, wz) * MICRO_RESOLUTION);
                const topY = topCell * MICRO_UNIT;
                const type = this.world.sampleGeneratedMicroMaterial(wx, topY, wz, false);
                const index = idx(mx, mz);
                heights[index] = topCell;
                topTypes[index] = type;
                hidden[index] = this.isSuppressedAt(wx, topY, wz) ? 1 : 0;
            }
        }

        for (let mz = 0; mz < microSize; mz++) {
            for (let mx = 0; mx < microSize; mx++) {
                const start = idx(mx, mz);
                const type = topTypes[start];
                if (visited[start] || hidden[start] || type === BlockType.AIR || type === BlockType.WATER || type === BlockType.LAVA) continue;

                const topCell = heights[start];
                let width = 1;
                while (mx + width < microSize) {
                    const next = idx(mx + width, mz);
                    if (visited[next] || hidden[next] || topTypes[next] !== type || heights[next] !== topCell) break;
                    width++;
                }

                let depth = 1;
                outer: while (mz + depth < microSize) {
                    for (let scanX = 0; scanX < width; scanX++) {
                        const next = idx(mx + scanX, mz + depth);
                        if (visited[next] || hidden[next] || topTypes[next] !== type || heights[next] !== topCell) {
                            break outer;
                        }
                    }
                    depth++;
                }

                for (let dz = 0; dz < depth; dz++) {
                    for (let dx = 0; dx < width; dx++) {
                        visited[idx(mx + dx, mz + dz)] = 1;
                    }
                }

                this.addBox(
                    boxesByType,
                    type,
                    mx * MICRO_UNIT,
                    topCell * MICRO_UNIT,
                    mz * MICRO_UNIT,
                    width * MICRO_UNIT,
                    MICRO_UNIT,
                    depth * MICRO_UNIT,
                );
            }
        }

        const neighborHeight = (mx, mz) => {
            if (mx >= 0 && mz >= 0 && mx < microSize && mz < microSize) return heights[idx(mx, mz)];
            const wx = chunkWorldX + (mx + 0.5) * MICRO_UNIT;
            const wz = chunkWorldZ + (mz + 0.5) * MICRO_UNIT;
            return Math.floor(this.world.getMicroSurfaceHeight(wx, wz) * MICRO_RESOLUTION);
        };

        for (let mz = 0; mz < microSize; mz++) {
            for (let mx = 0; mx < microSize; mx++) {
                const currentIndex = idx(mx, mz);
                if (hidden[currentIndex]) continue;

                const topCell = heights[currentIndex];
                const topType = topTypes[currentIndex];
                if (topType === BlockType.AIR || topType === BlockType.WATER || topType === BlockType.LAVA) continue;

                const wx = chunkWorldX + (mx + 0.5) * MICRO_UNIT;
                const wz = chunkWorldZ + (mz + 0.5) * MICRO_UNIT;
                const directions = [
                    { dx: 1, dz: 0 },
                    { dx: -1, dz: 0 },
                    { dx: 0, dz: 1 },
                    { dx: 0, dz: -1 },
                ];

                for (const { dx, dz } of directions) {
                    const otherTop = neighborHeight(mx + dx, mz + dz);
                    if (otherTop >= topCell - 1) continue;

                    const wallBottom = (otherTop + 1) * MICRO_UNIT;
                    const wallHeight = Math.max(MICRO_UNIT, (topCell - otherTop - 1) * MICRO_UNIT);
                    const midY = wallBottom + wallHeight * 0.5;
                    const sideType = this.world.sampleGeneratedMicroMaterial(wx, midY, wz, false);
                    if (sideType === BlockType.AIR || sideType === BlockType.WATER || sideType === BlockType.LAVA) continue;

                    this.addBox(
                        boxesByType,
                        sideType,
                        mx * MICRO_UNIT,
                        wallBottom,
                        mz * MICRO_UNIT,
                        MICRO_UNIT,
                        wallHeight,
                        MICRO_UNIT,
                    );
                }
            }
        }

        for (const tree of this.world.getNativeTreesForChunk(cx, cz, 3)) {
            const treeChunkX = Math.floor(tree.x / CHUNK_SIZE);
            const treeChunkZ = Math.floor(tree.z / CHUNK_SIZE);
            if (treeChunkX !== cx || treeChunkZ !== cz) continue;

            for (const box of this.world.getNativeTreeBoxes(tree)) {
                this.addBox(
                    boxesByType,
                    box.type,
                    box.x - chunkWorldX,
                    box.y,
                    box.z - chunkWorldZ,
                    box.w,
                    box.h,
                    box.d,
                );
            }
        }

        for (const [type, boxes] of boxesByType.entries()) {
            if (boxes.length === 0) continue;
            group.add(this.createInstancedMesh(type, boxes));
        }

        group.position.set(chunkWorldX, 0, chunkWorldZ);
        this.group.add(group);

        const record = { mesh: group, cx, cz };
        this.chunks.set(key, record);
        return record;
    }

    update(playerX, playerZ) {
        const pcx = Math.floor(playerX / CHUNK_SIZE);
        const pcz = Math.floor(playerZ / CHUNK_SIZE);
        const keep = new Set();

        for (let dx = -MICRO_RENDER_DISTANCE; dx <= MICRO_RENDER_DISTANCE; dx++) {
            for (let dz = -MICRO_RENDER_DISTANCE; dz <= MICRO_RENDER_DISTANCE; dz++) {
                if (dx * dx + dz * dz > MICRO_RENDER_DISTANCE * MICRO_RENDER_DISTANCE) continue;

                const cx = pcx + dx;
                const cz = pcz + dz;
                const key = chunkKey(cx, cz);
                keep.add(key);

                if (!this.chunks.has(key) || this.dirty.has(key)) {
                    this.generateChunkMesh(cx, cz);
                    this.dirty.delete(key);
                }
            }
        }

        for (const [key, record] of this.chunks.entries()) {
            record.mesh.visible = keep.has(key);
        }
    }
}

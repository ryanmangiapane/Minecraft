import * as THREE from 'three';
import { BlockType, BlockData, isSolid } from './blocks.js';

export const MICRO_RESOLUTION = 16;
export const MICRO_UNIT = 1 / MICRO_RESOLUTION;
const MICRO_CELL_COUNT = MICRO_RESOLUTION * MICRO_RESOLUTION * MICRO_RESOLUTION;
const MICRO_STEP = MICRO_UNIT * 0.5;

export const LOOSE_MATERIALS = new Set([
    BlockType.DIRT,
    BlockType.GRASS,
    BlockType.SAND,
    BlockType.GRAVEL,
    BlockType.SNOW,
    BlockType.CLAY,
    BlockType.SOUL_SAND,
]);

export const HARD_MATERIALS = new Set([
    BlockType.STONE,
    BlockType.COBBLESTONE,
    BlockType.STONE_BRICKS,
    BlockType.MOSS_STONE,
    BlockType.IRON_ORE,
    BlockType.COAL_ORE,
    BlockType.GOLD_ORE,
    BlockType.DIAMOND_ORE,
    BlockType.EMERALD_ORE,
    BlockType.REDSTONE_ORE,
    BlockType.LAPIS_ORE,
    BlockType.OBSIDIAN,
    BlockType.NETHERRACK,
    BlockType.NETHER_BRICK,
    BlockType.SANDSTONE,
    BlockType.BRICK,
]);

export const WOOD_MATERIALS = new Set([
    BlockType.WOOD,
    BlockType.BIRCH_WOOD,
    BlockType.SPRUCE_WOOD,
    BlockType.PLANKS,
    BlockType.BOOKSHELF,
]);

function blockKey(x, y, z) {
    return `${x},${y},${z}`;
}

function indexOf(x, y, z) {
    return x + y * MICRO_RESOLUTION + z * MICRO_RESOLUTION * MICRO_RESOLUTION;
}

function keyToCoords(key) {
    const [x, y, z] = key.split(',').map(Number);
    return { x, y, z };
}

function clampMicroIndex(value) {
    return Math.max(0, Math.min(MICRO_RESOLUTION - 1, value));
}

export class MicroVoxelField {
    constructor(scene) {
        this.scene = scene;
        this.blocks = new Map();
        this.meshes = new Map();
        this.materialCache = new Map();
        this.dirty = new Set();

        this.group = new THREE.Group();
        this.group.name = 'MicroVoxelField';
        this.scene.add(this.group);
    }

    getMaterial(type) {
        if (!this.materialCache.has(type)) {
            const tint = BlockData[type]?.top ?? BlockData[type]?.side ?? 0x999999;
            this.materialCache.set(type, new THREE.MeshLambertMaterial({ color: tint }));
        }
        return this.materialCache.get(type);
    }

    getEntry(bx, by, bz) {
        return this.blocks.get(blockKey(bx, by, bz));
    }

    getOverrideAtPosition(x, y, z) {
        const bx = Math.floor(x);
        const by = Math.floor(y);
        const bz = Math.floor(z);
        const entry = this.blocks.get(blockKey(bx, by, bz));
        if (!entry) return { hasEntry: false, material: BlockType.AIR };

        const localX = clampMicroIndex(Math.floor((x - bx) * MICRO_RESOLUTION));
        const localY = clampMicroIndex(Math.floor((y - by) * MICRO_RESOLUTION));
        const localZ = clampMicroIndex(Math.floor((z - bz) * MICRO_RESOLUTION));
        return {
            hasEntry: true,
            material: entry.cells[indexOf(localX, localY, localZ)] || BlockType.AIR,
        };
    }

    getOrCreateEmptyEntry(bx, by, bz) {
        const key = blockKey(bx, by, bz);
        let entry = this.blocks.get(key);
        if (!entry) {
            entry = { cells: new Uint8Array(MICRO_CELL_COUNT) };
            this.blocks.set(key, entry);
        }
        return entry;
    }

    ensureFromMacro(world, bx, by, bz, allowedMaterials = null) {
        const key = blockKey(bx, by, bz);
        let entry = this.blocks.get(key);
        if (entry) return entry;

        const macro = world.getBlock(bx, by, bz);
        if (macro === BlockType.AIR || !isSolid(macro)) return null;
        if (allowedMaterials && !allowedMaterials.has(macro)) return null;

        entry = { cells: new Uint8Array(MICRO_CELL_COUNT) };
        entry.cells.fill(macro);
        this.blocks.set(key, entry);
        world.setBlock(bx, by, bz, BlockType.AIR);
        this.dirty.add(key);
        return entry;
    }

    ensureFromSampler(bx, by, bz, sampler, allowedMaterials = null) {
        const key = blockKey(bx, by, bz);
        let entry = this.blocks.get(key);
        if (entry) return entry;

        entry = { cells: new Uint8Array(MICRO_CELL_COUNT) };
        let hasAny = false;

        for (let mz = 0; mz < MICRO_RESOLUTION; mz++) {
            for (let my = 0; my < MICRO_RESOLUTION; my++) {
                for (let mx = 0; mx < MICRO_RESOLUTION; mx++) {
                    const worldX = bx + (mx + 0.5) * MICRO_UNIT;
                    const worldY = by + (my + 0.5) * MICRO_UNIT;
                    const worldZ = bz + (mz + 0.5) * MICRO_UNIT;
                    const type = sampler(worldX, worldY, worldZ);
                    if (type === BlockType.AIR) continue;
                    if (allowedMaterials && !allowedMaterials.has(type)) continue;
                    entry.cells[indexOf(mx, my, mz)] = type;
                    hasAny = true;
                }
            }
        }

        if (!hasAny) return null;
        this.blocks.set(key, entry);
        this.dirty.add(key);
        return entry;
    }

    getMaterialAtPosition(world, x, y, z, targetFluids = false) {
        const bx = Math.floor(x);
        const by = Math.floor(y);
        const bz = Math.floor(z);

        const macro = world.getBlock(bx, by, bz);
        if (macro !== BlockType.AIR) {
            const isFluid = macro === BlockType.WATER || macro === BlockType.LAVA;
            if (!isFluid || targetFluids) return macro;
        }

        const entry = this.blocks.get(blockKey(bx, by, bz));
        if (!entry) return BlockType.AIR;

        const localX = clampMicroIndex(Math.floor((x - bx) * MICRO_RESOLUTION));
        const localY = clampMicroIndex(Math.floor((y - by) * MICRO_RESOLUTION));
        const localZ = clampMicroIndex(Math.floor((z - bz) * MICRO_RESOLUTION));
        return entry.cells[indexOf(localX, localY, localZ)] || BlockType.AIR;
    }

    isSolidAtPosition(world, x, y, z) {
        const material = this.getMaterialAtPosition(world, x, y, z);
        return isSolid(material);
    }

    raycast(world, origin, direction, maxDistance, targetFluids = false) {
        const pos = new THREE.Vector3();
        const prev = new THREE.Vector3().copy(origin);

        for (let t = 0; t < maxDistance; t += MICRO_STEP) {
            pos.copy(origin).addScaledVector(direction, t);
            const material = this.getMaterialAtPosition(world, pos.x, pos.y, pos.z, targetFluids);
            if (material !== BlockType.AIR) {
                const bx = Math.floor(pos.x);
                const by = Math.floor(pos.y);
                const bz = Math.floor(pos.z);
                const macro = world.getBlock(bx, by, bz);
                return {
                    x: bx,
                    y: by,
                    z: bz,
                    block: material,
                    micro: macro === BlockType.AIR,
                    hitPoint: pos.clone(),
                    prevPoint: prev.clone(),
                };
            }
            prev.copy(pos);
        }
        return null;
    }

    carveSphere(world, center, radius, allowedMaterials, options = {}) {
        const removed = new Map();
        const minX = Math.floor(center.x - radius);
        const maxX = Math.floor(center.x + radius);
        const minY = Math.floor(center.y - radius);
        const maxY = Math.floor(center.y + radius);
        const minZ = Math.floor(center.z - radius);
        const maxZ = Math.floor(center.z + radius);
        const jitter = options.jitter ?? 0;
        const hemisphereFloor = options.hemisphereFloor ?? -Infinity;

        for (let bx = minX; bx <= maxX; bx++) {
            for (let by = minY; by <= maxY; by++) {
                for (let bz = minZ; bz <= maxZ; bz++) {
                    const macro = world.getBlock(bx, by, bz);
                    if (macro !== BlockType.AIR && !allowedMaterials.has(macro)) continue;

                    const entry = this.ensureFromMacro(world, bx, by, bz, allowedMaterials)
                        || this.ensureFromSampler(bx, by, bz, options.baseSampler || (() => BlockType.AIR), allowedMaterials);
                    if (!entry) continue;

                    let changed = false;
                    for (let mz = 0; mz < MICRO_RESOLUTION; mz++) {
                        for (let my = 0; my < MICRO_RESOLUTION; my++) {
                            const worldY = by + (my + 0.5) * MICRO_UNIT;
                            if (worldY < hemisphereFloor) continue;
                            for (let mx = 0; mx < MICRO_RESOLUTION; mx++) {
                                const index = indexOf(mx, my, mz);
                                const type = entry.cells[index];
                                if (type === BlockType.AIR || !allowedMaterials.has(type)) continue;
                                const worldX = bx + (mx + 0.5) * MICRO_UNIT;
                                const worldZ = bz + (mz + 0.5) * MICRO_UNIT;
                                const noise = jitter ? ((Math.sin(worldX * 19.17 + worldY * 7.13 + worldZ * 11.71) + 1) * 0.5) * jitter : 0;
                                const dx = worldX - center.x;
                                const dy = worldY - center.y;
                                const dz = worldZ - center.z;
                                const distSq = dx * dx + dy * dy + dz * dz;
                                if (distSq <= (radius + noise) * (radius + noise)) {
                                    entry.cells[index] = BlockType.AIR;
                                    removed.set(type, (removed.get(type) || 0) + 1);
                                    changed = true;
                                }
                            }
                        }
                    }

                    if (changed) {
                        const key = blockKey(bx, by, bz);
                        if (entry.cells.every(cell => cell === BlockType.AIR)) {
                            this.blocks.delete(key);
                        }
                        this.dirty.add(key);
                    }
                }
            }
        }

        return removed;
    }

    fillSphere(center, radius, material, cellBudget = Infinity, options = {}) {
        let placed = 0;
        const minX = Math.floor(center.x - radius);
        const maxX = Math.floor(center.x + radius);
        const minY = Math.floor(center.y - radius);
        const maxY = Math.floor(center.y + radius);
        const minZ = Math.floor(center.z - radius);
        const maxZ = Math.floor(center.z + radius);
        const hemisphereCeiling = options.hemisphereCeiling ?? Infinity;

        for (let bx = minX; bx <= maxX && placed < cellBudget; bx++) {
            for (let by = minY; by <= maxY && placed < cellBudget; by++) {
                for (let bz = minZ; bz <= maxZ && placed < cellBudget; bz++) {
                    const entry = this.getOrCreateEmptyEntry(bx, by, bz);
                    let changed = false;

                    for (let mz = 0; mz < MICRO_RESOLUTION && placed < cellBudget; mz++) {
                        for (let my = 0; my < MICRO_RESOLUTION && placed < cellBudget; my++) {
                            const worldY = by + (my + 0.5) * MICRO_UNIT;
                            if (worldY > hemisphereCeiling) continue;
                            for (let mx = 0; mx < MICRO_RESOLUTION && placed < cellBudget; mx++) {
                                const index = indexOf(mx, my, mz);
                                if (entry.cells[index] !== BlockType.AIR) continue;
                                const worldX = bx + (mx + 0.5) * MICRO_UNIT;
                                const worldZ = bz + (mz + 0.5) * MICRO_UNIT;
                                const dx = worldX - center.x;
                                const dy = worldY - center.y;
                                const dz = worldZ - center.z;
                                const distSq = dx * dx + dy * dy + dz * dz;
                                if (distSq <= radius * radius) {
                                    entry.cells[index] = material;
                                    placed++;
                                    changed = true;
                                }
                            }
                        }
                    }

                    if (changed) {
                        this.dirty.add(blockKey(bx, by, bz));
                    }
                }
            }
        }

        return placed;
    }

    rebuildEntryMesh(key) {
        const current = this.meshes.get(key);
        if (current) {
            this.group.remove(current);
            current.traverse(child => {
                child.geometry?.dispose?.();
            });
            this.meshes.delete(key);
        }

        const entry = this.blocks.get(key);
        if (!entry) return;

        const { x, y, z } = keyToCoords(key);
        const byMaterial = new Map();
        for (let mz = 0; mz < MICRO_RESOLUTION; mz++) {
            for (let my = 0; my < MICRO_RESOLUTION; my++) {
                for (let mx = 0; mx < MICRO_RESOLUTION; mx++) {
                    const type = entry.cells[indexOf(mx, my, mz)];
                    if (!type || type === BlockType.AIR) continue;
                    if (!byMaterial.has(type)) byMaterial.set(type, []);
                    byMaterial.get(type).push({ mx, my, mz });
                }
            }
        }

        if (byMaterial.size === 0) {
            this.blocks.delete(key);
            return;
        }

        const group = new THREE.Group();
        group.position.set(x, y, z);
        const microGeometry = new THREE.BoxGeometry(MICRO_UNIT * 0.98, MICRO_UNIT * 0.98, MICRO_UNIT * 0.98);
        const matrix = new THREE.Matrix4();

        for (const [type, cells] of byMaterial) {
            const mesh = new THREE.InstancedMesh(microGeometry, this.getMaterial(type), cells.length);
            for (let i = 0; i < cells.length; i++) {
                const cell = cells[i];
                matrix.makeTranslation(
                    (cell.mx + 0.5) * MICRO_UNIT,
                    (cell.my + 0.5) * MICRO_UNIT,
                    (cell.mz + 0.5) * MICRO_UNIT,
                );
                mesh.setMatrixAt(i, matrix);
            }
            mesh.instanceMatrix.needsUpdate = true;
            group.add(mesh);
        }

        this.meshes.set(key, group);
        this.group.add(group);
    }

    update() {
        if (this.dirty.size === 0) return;
        const dirtyKeys = [...this.dirty];
        this.dirty.clear();
        for (const key of dirtyKeys) {
            this.rebuildEntryMesh(key);
        }
    }
}

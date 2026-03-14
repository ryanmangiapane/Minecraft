/**
 * Chunk - a 16x128x16 column of blocks, with culled face meshing.
 * Updated for new block types: flowers, tall grass, cactus, fire, portal, ladder, slabs, etc.
 */
import * as THREE from 'three';
import { BlockType, BlockData, isSolid } from './blocks.js';
import { getBlockMaterials } from './textures.js';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 128;

// Cross-shaped blocks (flowers, tall grass, sugar cane)
const CROSS_BLOCKS = new Set([
    BlockType.FLOWER_DANDELION, BlockType.FLOWER_ROSE, BlockType.TALL_GRASS,
    BlockType.SUGAR_CANE,
]);

// Non-full blocks that get special mesh treatment
const SPECIAL_BLOCKS = new Set([
    BlockType.TORCH, BlockType.BED, BlockType.FIRE, BlockType.PORTAL,
    BlockType.LADDER, BlockType.CACTUS, BlockType.OAK_SLAB, BlockType.COBBLE_SLAB,
    BlockType.ENCHANTING_TABLE, BlockType.DOOR,
    BlockType.PLANK_BEAM_NS, BlockType.PLANK_BEAM_EW,
    BlockType.BIRCH_PLANK_BEAM_NS, BlockType.BIRCH_PLANK_BEAM_EW,
    BlockType.SPRUCE_PLANK_BEAM_NS, BlockType.SPRUCE_PLANK_BEAM_EW,
    BlockType.PLANK_BEAM_NS_DOUBLE, BlockType.PLANK_BEAM_EW_DOUBLE,
    BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE, BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE,
    BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE, BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE,
    // Vertical planks
    BlockType.VERT_PLANK_NS, BlockType.VERT_PLANK_EW,
    BlockType.BIRCH_VERT_PLANK_NS, BlockType.BIRCH_VERT_PLANK_EW,
    BlockType.SPRUCE_VERT_PLANK_NS, BlockType.SPRUCE_VERT_PLANK_EW,
    BlockType.VERT_PLANK_NS_DOUBLE, BlockType.VERT_PLANK_EW_DOUBLE,
    BlockType.BIRCH_VERT_PLANK_NS_DOUBLE, BlockType.BIRCH_VERT_PLANK_EW_DOUBLE,
    BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE, BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE,
    ...CROSS_BLOCKS,
]);

// Beam orientation helpers (singles)
const NS_BEAMS = new Set([BlockType.PLANK_BEAM_NS, BlockType.BIRCH_PLANK_BEAM_NS, BlockType.SPRUCE_PLANK_BEAM_NS]);
const EW_BEAMS = new Set([BlockType.PLANK_BEAM_EW, BlockType.BIRCH_PLANK_BEAM_EW, BlockType.SPRUCE_PLANK_BEAM_EW]);
// Double beam orientation helpers
const NS_BEAMS_DOUBLE = new Set([BlockType.PLANK_BEAM_NS_DOUBLE, BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE, BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE]);
const EW_BEAMS_DOUBLE = new Set([BlockType.PLANK_BEAM_EW_DOUBLE, BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE, BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE]);
const ALL_BEAMS = new Set([...NS_BEAMS, ...EW_BEAMS, ...NS_BEAMS_DOUBLE, ...EW_BEAMS_DOUBLE]);

// Vertical plank orientation helpers (wall panels)
const VERT_NS = new Set([BlockType.VERT_PLANK_NS, BlockType.BIRCH_VERT_PLANK_NS, BlockType.SPRUCE_VERT_PLANK_NS]);
const VERT_EW = new Set([BlockType.VERT_PLANK_EW, BlockType.BIRCH_VERT_PLANK_EW, BlockType.SPRUCE_VERT_PLANK_EW]);
const VERT_NS_DOUBLE = new Set([BlockType.VERT_PLANK_NS_DOUBLE, BlockType.BIRCH_VERT_PLANK_NS_DOUBLE, BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE]);
const VERT_EW_DOUBLE = new Set([BlockType.VERT_PLANK_EW_DOUBLE, BlockType.BIRCH_VERT_PLANK_EW_DOUBLE, BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE]);
const ALL_VERT_PLANKS = new Set([...VERT_NS, ...VERT_EW, ...VERT_NS_DOUBLE, ...VERT_EW_DOUBLE]);

export class Chunk {
    constructor(cx, cz) {
        this.cx = cx;
        this.cz = cz;
        this.blocks = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
        this.mesh = null;
        this.dirty = true;
    }

    index(x, y, z) { return y * CHUNK_SIZE * CHUNK_SIZE + z * CHUNK_SIZE + x; }

    getBlock(x, y, z) {
        if (x < 0 || x >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT || z < 0 || z >= CHUNK_SIZE)
            return BlockType.AIR;
        return this.blocks[this.index(x, y, z)];
    }

    setBlock(x, y, z, type) {
        if (x < 0 || x >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT || z < 0 || z >= CHUNK_SIZE) return;
        this.blocks[this.index(x, y, z)] = type;
        this.dirty = true;
    }

    buildMesh(getWorldBlock, openDoors) {
        if (this.mesh) {
            this.mesh.parent?.remove(this.mesh);
            this.mesh.traverse(child => {
                if (child.geometry) child.geometry.dispose();
                if (child.material) {
                    if (Array.isArray(child.material)) child.material.forEach(m => m.dispose?.());
                    else child.material.dispose?.();
                }
            });
        }

        const group = new THREE.Group();
        group.position.set(this.cx * CHUNK_SIZE, 0, this.cz * CHUNK_SIZE);

        const facesByType = {};
        const waterFaces = { positions: [], normals: [], uvs: [], indices: [] };
        const lavaFaces = { positions: [], normals: [], uvs: [], indices: [] };
        const torchPositions = [];
        const bedPositions = [];
        const doorPositions = [];
        const crossPositions = [];
        const firePositions = [];
        const portalPositions = [];
        const ladderPositions = [];
        const cactusPositions = [];
        const slabPositions = [];
        const plankBeamPositions = [];
        const vertPlankPositions = [];

        const worldX = this.cx * CHUNK_SIZE;
        const worldZ = this.cz * CHUNK_SIZE;

        const getBlockAtLocal = (lx, ly, lz) => {
            if (lx >= 0 && lx < CHUNK_SIZE && ly >= 0 && ly < CHUNK_HEIGHT && lz >= 0 && lz < CHUNK_SIZE)
                return this.blocks[this.index(lx, ly, lz)];
            return getWorldBlock(worldX + lx, ly, worldZ + lz);
        };

        for (let y = 0; y < CHUNK_HEIGHT; y++) {
            for (let z = 0; z < CHUNK_SIZE; z++) {
                for (let x = 0; x < CHUNK_SIZE; x++) {
                    const type = this.blocks[this.index(x, y, z)];
                    if (type === BlockType.AIR) continue;

                    // Special block collection
                    if (type === BlockType.TORCH) { torchPositions.push([x, y, z]); continue; }
                    if (type === BlockType.BED) { bedPositions.push([x, y, z]); continue; }
                    if (type === BlockType.DOOR) { doorPositions.push([x, y, z]); continue; }
                    if (CROSS_BLOCKS.has(type)) { crossPositions.push([x, y, z, type]); continue; }
                    if (type === BlockType.FIRE) { firePositions.push([x, y, z]); continue; }
                    if (type === BlockType.PORTAL) { portalPositions.push([x, y, z]); continue; }
                    if (type === BlockType.LADDER) { ladderPositions.push([x, y, z]); continue; }
                    if (type === BlockType.CACTUS) { cactusPositions.push([x, y, z]); continue; }
                    if (ALL_BEAMS.has(type)) {
                        plankBeamPositions.push([x, y, z, type]); continue;
                    }
                    if (ALL_VERT_PLANKS.has(type)) {
                        vertPlankPositions.push([x, y, z, type]); continue;
                    }
                    if (type === BlockType.OAK_SLAB || type === BlockType.COBBLE_SLAB) {
                        slabPositions.push([x, y, z, type]); continue;
                    }
                    if (type === BlockType.ENCHANTING_TABLE) {
                        slabPositions.push([x, y, z, type]); continue;
                    }

                    const isWater = type === BlockType.WATER;
                    const isLava = type === BlockType.LAVA;

                    if (!isWater && !isLava) {
                        if (!facesByType[type]) {
                            facesByType[type] = {
                                faces: Array.from({length: 6}, () => ({
                                    positions: [], normals: [], uvs: [], indices: []
                                })),
                            };
                        }
                    }

                    const neighbors = [
                        [1,0,0,0], [-1,0,0,1], [0,1,0,2], [0,-1,0,3], [0,0,1,4], [0,0,-1,5],
                    ];

                    for (const [dx, dy, dz, faceIdx] of neighbors) {
                        const nx = x + dx, ny = y + dy, nz = z + dz;
                        const neighborType = getBlockAtLocal(nx, ny, nz);
                        const neighborOccludes = isSolid(neighborType) && neighborType !== BlockType.BED &&
                            !SPECIAL_BLOCKS.has(neighborType);

                        if (isWater || isLava) {
                            if (neighborType === type) continue;
                            if (neighborOccludes) continue;
                            addFace(isWater ? waterFaces : lavaFaces, x, y, z, faceIdx);
                        } else {
                            if (neighborOccludes) continue;
                            if (neighborType === type && type !== BlockType.GLASS) continue;
                            addFace(facesByType[type].faces[faceIdx], x, y, z, faceIdx);
                        }
                    }
                }
            }
        }

        // Textured solid geometry
        for (const [typeStr, data] of Object.entries(facesByType)) {
            const type = parseInt(typeStr);
            const materials = getBlockMaterials(type);
            if (!materials) continue;
            for (let faceIdx = 0; faceIdx < 6; faceIdx++) {
                const faces = data.faces[faceIdx];
                if (faces.positions.length === 0) continue;
                const geometry = new THREE.BufferGeometry();
                geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces.positions, 3));
                geometry.setAttribute('normal', new THREE.Float32BufferAttribute(faces.normals, 3));
                geometry.setAttribute('uv', new THREE.Float32BufferAttribute(faces.uvs, 2));
                geometry.setIndex(faces.indices);
                group.add(new THREE.Mesh(geometry, materials[faceIdx]));
            }
        }

        // Water
        if (waterFaces.positions.length > 0) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(waterFaces.positions, 3));
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute(waterFaces.normals, 3));
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(waterFaces.uvs, 2));
            geometry.setIndex(waterFaces.indices);
            const waterMat = new THREE.MeshLambertMaterial({
                color: 0x3060cc, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false
            });
            const m = new THREE.Mesh(geometry, waterMat);
            m.renderOrder = 1;
            group.add(m);
        }

        // Lava
        if (lavaFaces.positions.length > 0) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(lavaFaces.positions, 3));
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute(lavaFaces.normals, 3));
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(lavaFaces.uvs, 2));
            geometry.setIndex(lavaFaces.indices);
            const lavaMat = new THREE.MeshLambertMaterial({
                color: 0xff5a00, emissive: 0xaa3300, emissiveIntensity: 0.8,
                transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false
            });
            const m = new THREE.Mesh(geometry, lavaMat);
            m.renderOrder = 2;
            group.add(m);
        }

        // Torches
        this.buildTorches(group, torchPositions, getBlockAtLocal);

        // Doors
        this.buildDoors(group, doorPositions, getBlockAtLocal, openDoors || new Set());

        // Beds
        this.buildBeds(group, bedPositions, getBlockAtLocal);

        // Cross-shaped blocks (flowers, tall grass, sugar cane)
        this.buildCrossBlocks(group, crossPositions);

        // Fire
        this.buildFire(group, firePositions);

        // Portal
        this.buildPortal(group, portalPositions);

        // Ladders
        this.buildLadders(group, ladderPositions, getBlockAtLocal);

        // Cactus
        this.buildCactus(group, cactusPositions);

        // Slabs and enchanting table
        this.buildSlabs(group, slabPositions);

        // Plank Beams (half-width connectable beams)
        this.buildPlankBeams(group, plankBeamPositions, getBlockAtLocal);

        // Vertical Planks (wall panels)
        this.buildVerticalPlanks(group, vertPlankPositions);

        this.mesh = group;
        this.dirty = false;
        return group;
    }

    buildTorches(group, positions, getBlockAtLocal) {
        if (positions.length === 0) return;
        const stickGeo = new THREE.BoxGeometry(0.11, 0.68, 0.11);
        const headGeo = new THREE.BoxGeometry(0.18, 0.14, 0.18);
        const wallGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
        const stickMat = new THREE.MeshLambertMaterial({ color: 0x7d5a33 });
        const headMat = new THREE.MeshLambertMaterial({ color: 0xffb26b, emissive: 0xff7a1a, emissiveIntensity: 0.75 });

        for (const [x, y, z] of positions) {
            let mount = 'floor';
            if (!isSolid(getBlockAtLocal(x, y - 1, z))) {
                if (isSolid(getBlockAtLocal(x - 1, y, z))) mount = 'west';
                else if (isSolid(getBlockAtLocal(x + 1, y, z))) mount = 'east';
                else if (isSolid(getBlockAtLocal(x, y, z - 1))) mount = 'north';
                else if (isSolid(getBlockAtLocal(x, y, z + 1))) mount = 'south';
            }
            const torch = new THREE.Group();
            const stick = new THREE.Mesh(stickGeo, stickMat);
            stick.position.set(0, 0.36, 0);
            torch.add(stick);
            const head = new THREE.Mesh(headGeo, headMat);
            head.position.set(0, 0.8, 0);
            torch.add(head);

            if (mount === 'floor') {
                torch.position.set(x + 0.5, y + 0.02, z + 0.5);
            } else if (mount === 'west') {
                torch.position.set(x + 0.18, y + 0.2, z + 0.5);
                torch.rotation.z = -0.78;
                group.add(new THREE.Mesh(wallGeo, stickMat)).position.set(x + 0.04, y + 0.32, z + 0.5);
            } else if (mount === 'east') {
                torch.position.set(x + 0.82, y + 0.2, z + 0.5);
                torch.rotation.z = 0.78;
                group.add(new THREE.Mesh(wallGeo, stickMat)).position.set(x + 0.96, y + 0.32, z + 0.5);
            } else if (mount === 'north') {
                torch.position.set(x + 0.5, y + 0.2, z + 0.18);
                torch.rotation.x = 0.78;
                group.add(new THREE.Mesh(wallGeo, stickMat)).position.set(x + 0.5, y + 0.32, z + 0.04);
            } else if (mount === 'south') {
                torch.position.set(x + 0.5, y + 0.2, z + 0.82);
                torch.rotation.x = -0.78;
                group.add(new THREE.Mesh(wallGeo, stickMat)).position.set(x + 0.5, y + 0.32, z + 0.96);
            }
            group.add(torch);
        }
    }

    buildDoors(group, positions, getBlockAtLocal, openDoors) {
        if (positions.length === 0) return;
        // Door: 1 block wide, 2 blocks tall, 0.2 blocks deep
        const doorGeo = new THREE.BoxGeometry(0.875, 1.0, 0.2);
        const doorMat = new THREE.MeshLambertMaterial({ color: 0x8b6914 }); // oak color
        const frameMat = new THREE.MeshLambertMaterial({ color: 0x6b4f12 }); // darker frame

        // Deduplicate: only render from the BOTTOM door block
        const doorSet = new Set(positions.map(([x,y,z]) => `${x},${y},${z}`));

        for (const [x, y, z] of positions) {
            // Skip top half — we'll render both halves from the bottom block
            const belowKey = `${x},${y-1},${z}`;
            if (doorSet.has(belowKey)) continue;

            const worldX = this.cx * CHUNK_SIZE + x;
            const worldZ = this.cz * CHUNK_SIZE + z;
            const doorKey = `${worldX},${y},${worldZ}`;
            const isOpen = openDoors.has(doorKey);

            // Determine which wall the door is on by checking for solid neighbors
            // Default facing: along Z axis (thin side faces +/-Z)
            let facingZ = true;
            const solidPosZ = isSolid(getBlockAtLocal(x, y, z + 1));
            const solidNegZ = isSolid(getBlockAtLocal(x, y, z - 1));
            const solidPosX = isSolid(getBlockAtLocal(x + 1, y, z));
            const solidNegX = isSolid(getBlockAtLocal(x - 1, y, z));
            if (solidPosX || solidNegX) facingZ = true;   // wall on X side → door faces Z
            if (solidPosZ || solidNegZ) facingZ = false;   // wall on Z side → door faces X

            const doorGroup = new THREE.Group();

            // Bottom half
            const bottom = new THREE.Mesh(doorGeo, doorMat);
            bottom.position.set(0, 0.5, 0);
            doorGroup.add(bottom);

            // Top half
            const top = new THREE.Mesh(doorGeo, doorMat);
            top.position.set(0, 1.5, 0);
            doorGroup.add(top);

            // Position the door group at the block
            doorGroup.position.set(x + 0.5, y, z + 0.5);

            if (facingZ) {
                // Door panel spans X, thin along Z
                if (isOpen) {
                    // Swing open 90 degrees
                    doorGroup.rotation.y = Math.PI / 2;
                }
                // else default rotation (0) — panel faces Z
            } else {
                // Door panel spans Z, thin along X
                doorGroup.rotation.y = Math.PI / 2;
                if (isOpen) {
                    doorGroup.rotation.y += Math.PI / 2;
                }
            }

            group.add(doorGroup);
        }
    }

    buildBeds(group, positions, getBlockAtLocal) {
        if (positions.length === 0) return;
        const frameGeo = new THREE.BoxGeometry(0.98, 0.5, 0.98);
        const topGeo = new THREE.BoxGeometry(0.94, 0.12, 0.94);
        const pillowGeo = new THREE.BoxGeometry(0.42, 0.1, 0.9);
        const frameMat = new THREE.MeshLambertMaterial({ color: 0x8b5e3c });
        const blanketMat = new THREE.MeshLambertMaterial({ color: 0xb02828 });
        const pillowMat = new THREE.MeshLambertMaterial({ color: 0xf0efe6 });

        for (const [x, y, z] of positions) {
            const hasW = getBlockAtLocal(x-1,y,z) === BlockType.BED;
            const hasE = getBlockAtLocal(x+1,y,z) === BlockType.BED;
            const hasN = getBlockAtLocal(x,y,z-1) === BlockType.BED;
            const hasS = getBlockAtLocal(x,y,z+1) === BlockType.BED;
            let axis = 'z', isHead = false, headSign = 1;
            if (hasW || hasE) { axis = 'x'; isHead = hasW && !hasE; headSign = isHead ? 1 : -1; }
            else if (hasN || hasS) { axis = 'z'; isHead = hasN && !hasS; headSign = isHead ? 1 : -1; }
            else isHead = true;

            const frame = new THREE.Mesh(frameGeo, frameMat);
            frame.position.set(x+0.5, y+0.25, z+0.5);
            group.add(frame);
            const top = new THREE.Mesh(topGeo, blanketMat);
            top.position.set(x+0.5, y+0.56, z+0.5);
            group.add(top);
            if (isHead) {
                const pillow = new THREE.Mesh(pillowGeo, pillowMat);
                if (axis === 'x') { pillow.rotation.y = Math.PI/2; pillow.position.set(x+0.5+headSign*0.22, y+0.62, z+0.5); }
                else pillow.position.set(x+0.5, y+0.62, z+0.5+headSign*0.22);
                group.add(pillow);
            }
        }
    }

    buildCrossBlocks(group, positions) {
        if (positions.length === 0) return;
        const crossGeo = new THREE.PlaneGeometry(0.8, 0.8);

        for (const [x, y, z, type] of positions) {
            const data = BlockData[type];
            if (!data) continue;
            const color = data.side;
            const mat = new THREE.MeshLambertMaterial({
                color, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide,
            });
            // Two crossed planes
            const p1 = new THREE.Mesh(crossGeo, mat);
            p1.position.set(x+0.5, y+0.4, z+0.5);
            p1.rotation.y = Math.PI / 4;
            group.add(p1);
            const p2 = new THREE.Mesh(crossGeo, mat);
            p2.position.set(x+0.5, y+0.4, z+0.5);
            p2.rotation.y = -Math.PI / 4;
            group.add(p2);
        }
    }

    buildFire(group, positions) {
        if (positions.length === 0) return;
        const fireGeo = new THREE.PlaneGeometry(0.7, 0.9);
        const fireMat = new THREE.MeshLambertMaterial({
            color: 0xff6600, transparent: true, opacity: 0.7, side: THREE.DoubleSide,
            emissive: 0xff4400,
        });
        for (const [x, y, z] of positions) {
            const f1 = new THREE.Mesh(fireGeo, fireMat);
            f1.position.set(x+0.5, y+0.45, z+0.5);
            f1.rotation.y = Math.PI / 4;
            group.add(f1);
            const f2 = new THREE.Mesh(fireGeo, fireMat);
            f2.position.set(x+0.5, y+0.45, z+0.5);
            f2.rotation.y = -Math.PI / 4;
            group.add(f2);
        }
    }

    buildPortal(group, positions) {
        if (positions.length === 0) return;
        const portalGeo = new THREE.PlaneGeometry(1, 1);
        const portalMat = new THREE.MeshBasicMaterial({
            color: 0x8800ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide,
        });
        for (const [x, y, z] of positions) {
            const p = new THREE.Mesh(portalGeo, portalMat);
            p.position.set(x+0.5, y+0.5, z+0.5);
            group.add(p);
        }
    }

    buildLadders(group, positions, getBlockAtLocal) {
        if (positions.length === 0) return;
        const ladderGeo = new THREE.PlaneGeometry(0.9, 0.9);
        const ladderMat = new THREE.MeshLambertMaterial({
            color: 0x8b6b2f, side: THREE.DoubleSide,
        });
        for (const [x, y, z] of positions) {
            const ladder = new THREE.Mesh(ladderGeo, ladderMat);
            ladder.position.set(x+0.5, y+0.5, z+0.5);
            // Attach to wall
            if (isSolid(getBlockAtLocal(x, y, z-1))) { ladder.position.z = z + 0.05; }
            else if (isSolid(getBlockAtLocal(x, y, z+1))) { ladder.position.z = z + 0.95; }
            else if (isSolid(getBlockAtLocal(x-1, y, z))) { ladder.rotation.y = Math.PI/2; ladder.position.x = x + 0.05; }
            else if (isSolid(getBlockAtLocal(x+1, y, z))) { ladder.rotation.y = Math.PI/2; ladder.position.x = x + 0.95; }
            group.add(ladder);
        }
    }

    buildCactus(group, positions) {
        if (positions.length === 0) return;
        const cactusGeo = new THREE.BoxGeometry(0.75, 1, 0.75);
        const cactusMat = new THREE.MeshLambertMaterial({ color: 0x2e7d32 });
        for (const [x, y, z] of positions) {
            const c = new THREE.Mesh(cactusGeo, cactusMat);
            c.position.set(x+0.5, y+0.5, z+0.5);
            group.add(c);
        }
    }

    buildSlabs(group, positions) {
        if (positions.length === 0) return;
        for (const [x, y, z, type] of positions) {
            const data = BlockData[type];
            if (!data) continue;
            const h = type === BlockType.ENCHANTING_TABLE ? 0.75 : 0.5;
            const geo = new THREE.BoxGeometry(1, h, 1);
            const materials = getBlockMaterials(type);
            if (!materials) continue;
            const m = new THREE.Mesh(geo, materials);
            m.position.set(x+0.5, y + h/2, z+0.5);
            group.add(m);
        }
    }

    buildPlankBeams(group, positions, getBlockAtLocal) {
        if (positions.length === 0) return;

        // Plank beam: 2 blocks long, 1/2 block wide, 1/16 block tall (0.0625)
        const H = 0.0625;
        const geoNS = new THREE.BoxGeometry(0.5, H, 1);       // half-width on X, thin Y, full Z
        const geoEW = new THREE.BoxGeometry(1, H, 0.5);       // full X, thin Y, half-width on Z
        const geoNSDouble = new THREE.BoxGeometry(1, H, 1);   // full-width on X, thin Y, full Z
        const geoEWDouble = new THREE.BoxGeometry(1, H, 1);   // full X, thin Y, full-width on Z

        // Small bracket connector geometry (for perpendicular connections)
        const bracketGeo = new THREE.BoxGeometry(0.10, 0.10, 0.10);
        const bracketMat = new THREE.MeshLambertMaterial({ color: 0x6b4226 }); // dark wood peg

        // Larger joint plate for T/L connections
        const jointGeo = new THREE.BoxGeometry(0.16, H + 0.03, 0.16);
        const jointMat = new THREE.MeshLambertMaterial({ color: 0x7a5530 });

        for (const [x, y, z, type] of positions) {
            const materials = getBlockMaterials(type);
            if (!materials) continue;

            const isDouble = NS_BEAMS_DOUBLE.has(type) || EW_BEAMS_DOUBLE.has(type);
            const isNS = NS_BEAMS.has(type) || NS_BEAMS_DOUBLE.has(type);

            if (isDouble) {
                // Double = single solid full-width mesh (1 block × 2 blocks × 1/16)
                const geo = isNS ? geoNSDouble : geoEWDouble;
                const beam = new THREE.Mesh(geo, materials);
                beam.position.set(x + 0.5, y + H / 2, z + 0.5);
                group.add(beam);
            } else {
                // Single plank, left-aligned (1/2 block × 2 blocks × 1/16)
                const geo = isNS ? geoNS : geoEW;
                const beam = new THREE.Mesh(geo, materials);
                const bx = isNS ? (x + 0.25) : (x + 0.5);
                const bz = isNS ? (z + 0.5)  : (z + 0.25);
                beam.position.set(bx, y + H / 2, bz);
                group.add(beam);
            }

            // Check for perpendicular connections and add bracket/peg connectors
            const neighborChecks = [
                [1, 0, 0],  [-1, 0, 0],  [0, 0, 1],  [0, 0, -1],
            ];

            for (const [dx, dy, dz] of neighborChecks) {
                const nx = x + dx, ny = y + dy, nz = z + dz;
                const neighborType = getBlockAtLocal(nx, ny, nz);

                const neighborIsPerp = isNS
                    ? (EW_BEAMS.has(neighborType) || EW_BEAMS_DOUBLE.has(neighborType))
                    : (NS_BEAMS.has(neighborType) || NS_BEAMS_DOUBLE.has(neighborType));
                if (neighborIsPerp) {
                    const joint = new THREE.Mesh(jointGeo, jointMat);
                    joint.position.set(
                        x + 0.5 + dx * 0.35,
                        y + H / 2,
                        z + 0.5 + dz * 0.35
                    );
                    group.add(joint);
                }
            }

            // Check for beam directly above or below (stacking support posts)
            const aboveType = getBlockAtLocal(x, y + 1, z);
            const belowType = getBlockAtLocal(x, y - 1, z);
            if (ALL_BEAMS.has(aboveType)) {
                const peg = new THREE.Mesh(bracketGeo, bracketMat);
                peg.position.set(x + 0.5, y + H + 0.04, z + 0.5);
                group.add(peg);
            }
            if (ALL_BEAMS.has(belowType)) {
                const peg = new THREE.Mesh(bracketGeo, bracketMat);
                peg.position.set(x + 0.5, y - 0.04, z + 0.5);
                group.add(peg);
            }
        }
    }

    buildVerticalPlanks(group, positions) {
        if (positions.length === 0) return;

        const T = 0.0625; // 1/16 thickness
        // Single geometries: half-width, full height, thin
        // NS: wall faces N/S (thin on Z), half-width on X
        const geoNS = new THREE.BoxGeometry(0.5, 1, T);
        // EW: wall faces E/W (thin on X), half-width on Z
        const geoEW = new THREE.BoxGeometry(T, 1, 0.5);
        // Double geometries: full-width
        const geoNSDouble = new THREE.BoxGeometry(1, 1, T);
        const geoEWDouble = new THREE.BoxGeometry(T, 1, 1);

        for (const [x, y, z, type] of positions) {
            const materials = getBlockMaterials(type);
            if (!materials) continue;

            const isDouble = VERT_NS_DOUBLE.has(type) || VERT_EW_DOUBLE.has(type);
            const isNS = VERT_NS.has(type) || VERT_NS_DOUBLE.has(type);

            if (isDouble) {
                const geo = isNS ? geoNSDouble : geoEWDouble;
                const mesh = new THREE.Mesh(geo, materials);
                // Flush to edge on thin axis: NS → z+T/2, EW → x+T/2
                const px = isNS ? (x + 0.5) : (x + T / 2);
                const pz = isNS ? (z + T / 2) : (z + 0.5);
                mesh.position.set(px, y + 0.5, pz);
                group.add(mesh);
            } else {
                const geo = isNS ? geoNS : geoEW;
                const mesh = new THREE.Mesh(geo, materials);
                // Left-aligned on width + flush to edge on thin axis
                const px = isNS ? (x + 0.25) : (x + T / 2);
                const pz = isNS ? (z + T / 2) : (z + 0.25);
                mesh.position.set(px, y + 0.5, pz);
                group.add(mesh);
            }
        }
    }
}

// Face helpers
function addFace(faces, x, y, z, faceIdx) {
    const vi = faces.positions.length / 3;
    const faceVerts = FACE_VERTICES[faceIdx];
    const normal = FACE_NORMALS[faceIdx];
    for (const v of faceVerts) {
        faces.positions.push(x + v[0], y + v[1], z + v[2]);
        faces.normals.push(normal[0], normal[1], normal[2]);
        faces.uvs.push(v[3], v[4]);
    }
    faces.indices.push(vi, vi+1, vi+2, vi, vi+2, vi+3);
}

const FACE_NORMALS = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];

const FACE_VERTICES = [
    [[1,0,0,0,0],[1,1,0,0,1],[1,1,1,1,1],[1,0,1,1,0]],
    [[0,0,1,0,0],[0,1,1,0,1],[0,1,0,1,1],[0,0,0,1,0]],
    [[0,1,0,0,0],[0,1,1,0,1],[1,1,1,1,1],[1,1,0,1,0]],
    [[0,0,1,0,0],[0,0,0,0,1],[1,0,0,1,1],[1,0,1,1,0]],
    [[0,0,1,0,0],[1,0,1,1,0],[1,1,1,1,1],[0,1,1,0,1]],
    [[1,0,0,0,0],[0,0,0,1,0],[0,1,0,1,1],[1,1,0,0,1]],
];

/**
 * Chunk - a 16x256x16 column of blocks, meshed with greedy meshing.
 */
import * as THREE from 'three';
import { BlockType, BlockData, isBlockSolid } from './blocks.js';
import { getBlockMaterials } from './textures.js';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 128;

export class Chunk {
    constructor(cx, cz) {
        this.cx = cx;
        this.cz = cz;
        this.blocks = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
        this.mesh = null;
        this.dirty = true;
    }

    /** Convert local (x,y,z) to flat index */
    index(x, y, z) {
        return y * CHUNK_SIZE * CHUNK_SIZE + z * CHUNK_SIZE + x;
    }

    getBlock(x, y, z) {
        if (x < 0 || x >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT || z < 0 || z >= CHUNK_SIZE) {
            return BlockType.AIR;
        }
        return this.blocks[this.index(x, y, z)];
    }

    setBlock(x, y, z, type) {
        if (x < 0 || x >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT || z < 0 || z >= CHUNK_SIZE) return;
        this.blocks[this.index(x, y, z)] = type;
        this.dirty = true;
    }

    /**
     * Build mesh using simple culled meshing (only render faces adjacent to air).
     * Uses per-block-type geometry batching with texture materials.
     * Water is rendered as a separate transparent mesh.
     */
    buildMesh(getWorldBlock) {
        if (this.mesh) {
            this.mesh.parent?.remove(this.mesh);
            this.mesh.traverse(child => {
                if (child.geometry) child.geometry.dispose();
                if (child.material) {
                    if (Array.isArray(child.material)) {
                        for (const material of child.material) material.dispose?.();
                    } else {
                        child.material.dispose?.();
                    }
                }
            });
        }

        const group = new THREE.Group();
        group.position.set(this.cx * CHUNK_SIZE, 0, this.cz * CHUNK_SIZE);

        // Gather faces per block type, separate solid and water
        const facesByType = {};
        const waterFaces = { positions: [], normals: [], uvs: [], indices: [] };
        const lavaFaces = { positions: [], normals: [], uvs: [], indices: [] };
        const torchPositions = [];
        const bedPositions = [];

        const worldX = this.cx * CHUNK_SIZE;
        const worldZ = this.cz * CHUNK_SIZE;

        const getBlockAtLocal = (lx, ly, lz) => {
            if (lx >= 0 && lx < CHUNK_SIZE && ly >= 0 && ly < CHUNK_HEIGHT && lz >= 0 && lz < CHUNK_SIZE) {
                return this.blocks[this.index(lx, ly, lz)];
            }
            return getWorldBlock(worldX + lx, ly, worldZ + lz);
        };

        for (let y = 0; y < CHUNK_HEIGHT; y++) {
            for (let z = 0; z < CHUNK_SIZE; z++) {
                for (let x = 0; x < CHUNK_SIZE; x++) {
                    const type = this.blocks[this.index(x, y, z)];
                    if (type === BlockType.AIR) continue;

                    if (type === BlockType.TORCH) {
                        torchPositions.push([x, y, z]);
                        continue;
                    }

                    if (type === BlockType.BED) {
                        bedPositions.push([x, y, z]);
                        continue;
                    }

                    const isWater = type === BlockType.WATER;
                    const isLava = type === BlockType.LAVA;

                    if (!isWater && !isLava) {
                        if (!facesByType[type]) {
                            facesByType[type] = {
                                // Per face index arrays
                                faces: [
                                    { positions: [], normals: [], uvs: [], indices: [] }, // +x (side)
                                    { positions: [], normals: [], uvs: [], indices: [] }, // -x (side)
                                    { positions: [], normals: [], uvs: [], indices: [] }, // +y (top)
                                    { positions: [], normals: [], uvs: [], indices: [] }, // -y (bottom)
                                    { positions: [], normals: [], uvs: [], indices: [] }, // +z (side)
                                    { positions: [], normals: [], uvs: [], indices: [] }, // -z (side)
                                ],
                            };
                        }
                    }

                    const wx = worldX + x;
                    const wz = worldZ + z;

                    // Check 6 neighbors
                    const neighbors = [
                        [1, 0, 0,  0], [-1, 0, 0, 1],
                        [0, 1, 0,  2], [0, -1, 0, 3],
                        [0, 0, 1,  4], [0, 0, -1, 5],
                    ];

                    for (const [dx, dy, dz, faceIdx] of neighbors) {
                        const nx = x + dx, ny = y + dy, nz = z + dz;
                        let neighborType;

                        if (nx >= 0 && nx < CHUNK_SIZE && ny >= 0 && ny < CHUNK_HEIGHT && nz >= 0 && nz < CHUNK_SIZE) {
                            neighborType = this.blocks[this.index(nx, ny, nz)];
                        } else {
                            neighborType = getWorldBlock(wx + dx, ny, wz + dz);
                        }

                        const neighborOccludes = isBlockSolid(neighborType) && neighborType !== BlockType.BED;

                        // Fluids show faces against air or other fluid type, but not against solids/same fluid
                        if (isWater || isLava) {
                            if (neighborType === type) continue;
                            if (neighborOccludes) continue;
                            addFace(isWater ? waterFaces : lavaFaces, x, y, z, faceIdx);
                        } else {
                            if (neighborOccludes) continue;
                            // Also skip if neighbor is same water type (water doesn't create face on solid)
                            addFace(facesByType[type].faces[faceIdx], x, y, z, faceIdx);
                        }
                    }
                }
            }
        }

        // Create textured geometry for each block type using per-face materials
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

                const mesh = new THREE.Mesh(geometry, materials[faceIdx]);
                group.add(mesh);
            }
        }

        // Water — single transparent mesh
        if (waterFaces.positions.length > 0) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(waterFaces.positions, 3));
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute(waterFaces.normals, 3));
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(waterFaces.uvs, 2));
            geometry.setIndex(waterFaces.indices);

            const waterMat = new THREE.MeshLambertMaterial({
                color: 0x3060cc,
                transparent: true,
                opacity: 0.45,
                side: THREE.DoubleSide,
                depthWrite: false,
            });
            const waterMesh = new THREE.Mesh(geometry, waterMat);
            waterMesh.renderOrder = 1; // render after solid
            group.add(waterMesh);
        }

        if (lavaFaces.positions.length > 0) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(lavaFaces.positions, 3));
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute(lavaFaces.normals, 3));
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(lavaFaces.uvs, 2));
            geometry.setIndex(lavaFaces.indices);

            const lavaMat = new THREE.MeshLambertMaterial({
                color: 0xff5a00,
                emissive: 0xaa3300,
                emissiveIntensity: 0.8,
                transparent: true,
                opacity: 0.85,
                side: THREE.DoubleSide,
                depthWrite: false,
            });
            const lavaMesh = new THREE.Mesh(geometry, lavaMat);
            lavaMesh.renderOrder = 2;
            group.add(lavaMesh);
        }

        if (torchPositions.length > 0) {
            const stickGeometry = new THREE.BoxGeometry(0.11, 0.68, 0.11);
            const headGeometry = new THREE.BoxGeometry(0.18, 0.14, 0.18);
            const wallMountGeometry = new THREE.BoxGeometry(0.12, 0.12, 0.12);
            const stickMaterial = new THREE.MeshLambertMaterial({ color: 0x7d5a33 });
            const headMaterial = new THREE.MeshLambertMaterial({
                color: 0xffb26b,
                emissive: 0xff7a1a,
                emissiveIntensity: 0.75,
            });

            for (const [x, y, z] of torchPositions) {
                let mount = 'floor';
                if (!isBlockSolid(getBlockAtLocal(x, y - 1, z))) {
                    if (isBlockSolid(getBlockAtLocal(x - 1, y, z))) mount = 'west';
                    else if (isBlockSolid(getBlockAtLocal(x + 1, y, z))) mount = 'east';
                    else if (isBlockSolid(getBlockAtLocal(x, y, z - 1))) mount = 'north';
                    else if (isBlockSolid(getBlockAtLocal(x, y, z + 1))) mount = 'south';
                }

                const torch = new THREE.Group();
                const stick = new THREE.Mesh(stickGeometry, stickMaterial);
                stick.position.set(0, 0.36, 0);
                torch.add(stick);

                const head = new THREE.Mesh(headGeometry, headMaterial);
                head.position.set(0, 0.8, 0);
                torch.add(head);

                if (mount === 'floor') {
                    torch.position.set(x + 0.5, y + 0.02, z + 0.5);
                } else if (mount === 'west') {
                    torch.position.set(x + 0.18, y + 0.2, z + 0.5);
                    torch.rotation.z = -0.78;

                    const wallMount = new THREE.Mesh(wallMountGeometry, stickMaterial);
                    wallMount.position.set(x + 0.04, y + 0.32, z + 0.5);
                    group.add(wallMount);
                } else if (mount === 'east') {
                    torch.position.set(x + 0.82, y + 0.2, z + 0.5);
                    torch.rotation.z = 0.78;

                    const wallMount = new THREE.Mesh(wallMountGeometry, stickMaterial);
                    wallMount.position.set(x + 0.96, y + 0.32, z + 0.5);
                    group.add(wallMount);
                } else if (mount === 'north') {
                    torch.position.set(x + 0.5, y + 0.2, z + 0.18);
                    torch.rotation.x = 0.78;

                    const wallMount = new THREE.Mesh(wallMountGeometry, stickMaterial);
                    wallMount.position.set(x + 0.5, y + 0.32, z + 0.04);
                    group.add(wallMount);
                } else if (mount === 'south') {
                    torch.position.set(x + 0.5, y + 0.2, z + 0.82);
                    torch.rotation.x = -0.78;

                    const wallMount = new THREE.Mesh(wallMountGeometry, stickMaterial);
                    wallMount.position.set(x + 0.5, y + 0.32, z + 0.96);
                    group.add(wallMount);
                }

                group.add(torch);
            }
        }

        if (bedPositions.length > 0) {
            const frameGeo = new THREE.BoxGeometry(0.98, 0.5, 0.98);
            const topGeo = new THREE.BoxGeometry(0.94, 0.12, 0.94);
            const pillowGeo = new THREE.BoxGeometry(0.42, 0.1, 0.9);

            const frameMat = new THREE.MeshLambertMaterial({ color: 0x8b5e3c });
            const blanketMat = new THREE.MeshLambertMaterial({ color: 0xb02828 });
            const pillowMat = new THREE.MeshLambertMaterial({ color: 0xf0efe6 });

            for (const [x, y, z] of bedPositions) {
                const hasWest = getBlockAtLocal(x - 1, y, z) === BlockType.BED;
                const hasEast = getBlockAtLocal(x + 1, y, z) === BlockType.BED;
                const hasNorth = getBlockAtLocal(x, y, z - 1) === BlockType.BED;
                const hasSouth = getBlockAtLocal(x, y, z + 1) === BlockType.BED;

                let axis = 'z';
                let headSign = 1;
                let isHeadHalf = false;
                if (hasWest || hasEast) {
                    axis = 'x';
                    isHeadHalf = hasWest && !hasEast;
                    headSign = isHeadHalf ? 1 : -1;
                } else if (hasNorth || hasSouth) {
                    axis = 'z';
                    isHeadHalf = hasNorth && !hasSouth;
                    headSign = isHeadHalf ? 1 : -1;
                } else {
                    isHeadHalf = true;
                }

                const frame = new THREE.Mesh(frameGeo, frameMat);
                frame.position.set(x + 0.5, y + 0.25, z + 0.5);
                group.add(frame);

                const top = new THREE.Mesh(topGeo, blanketMat);
                top.position.set(x + 0.5, y + 0.56, z + 0.5);
                group.add(top);

                if (isHeadHalf) {
                    const pillow = new THREE.Mesh(pillowGeo, pillowMat);
                    if (axis === 'x') {
                        pillow.rotation.y = Math.PI / 2;
                        pillow.position.set(x + 0.5 + headSign * 0.22, y + 0.62, z + 0.5);
                    } else {
                        pillow.position.set(x + 0.5, y + 0.62, z + 0.5 + headSign * 0.22);
                    }
                    group.add(pillow);
                }
            }
        }

        this.mesh = group;
        this.dirty = false;
        return group;
    }
}

/** 
 * Add a single face (quad = 2 triangles) to the face buffer 
 * faceIdx: 0=+x, 1=-x, 2=+y, 3=-y, 4=+z, 5=-z
 */
function addFace(faces, x, y, z, faceIdx) {
    const vi = faces.positions.length / 3; // vertex index

    const faceVertices = FACE_VERTICES[faceIdx];
    const normal = FACE_NORMALS[faceIdx];

    for (const v of faceVertices) {
        faces.positions.push(x + v[0], y + v[1], z + v[2]);
        faces.normals.push(normal[0], normal[1], normal[2]);
        faces.uvs.push(v[3], v[4]);
    }

    faces.indices.push(
        vi, vi + 1, vi + 2,
        vi, vi + 2, vi + 3
    );
}

const FACE_NORMALS = [
    [1, 0, 0],  [-1, 0, 0],
    [0, 1, 0],  [0, -1, 0],
    [0, 0, 1],  [0, 0, -1],
];

// Each face has 4 vertices: [x, y, z, u, v]
const FACE_VERTICES = [
    // +X
    [[1,0,0, 0,0], [1,1,0, 0,1], [1,1,1, 1,1], [1,0,1, 1,0]],
    // -X
    [[0,0,1, 0,0], [0,1,1, 0,1], [0,1,0, 1,1], [0,0,0, 1,0]],
    // +Y
    [[0,1,0, 0,0], [0,1,1, 0,1], [1,1,1, 1,1], [1,1,0, 1,0]],
    // -Y
    [[0,0,1, 0,0], [0,0,0, 0,1], [1,0,0, 1,1], [1,0,1, 1,0]],
    // +Z
    [[0,0,1, 0,0], [1,0,1, 1,0], [1,1,1, 1,1], [0,1,1, 0,1]],
    // -Z
    [[1,0,0, 0,0], [0,0,0, 1,0], [0,1,0, 1,1], [1,1,0, 0,1]],
];

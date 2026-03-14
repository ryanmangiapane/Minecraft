/**
 * Realistic tree species with actual 3D geometry.
 * Each species defines trunk shape, branching pattern, leaf style, and colour palette.
 * Trees are generated as a group of Three.js meshes using CylinderGeometry for
 * trunks/branches and custom geometry for leaf clusters.
 *
 * The WorldObject class tracks all parts for later interaction (felling, etc.)
 */
import * as THREE from 'three';
import { WorldObject, SeededRandom } from './core.js';
import { getLeafAssets } from './leafTextures.js';

// ─── Shared geometry generators ─────────────────────────────────────────────
const _mat4 = new THREE.Matrix4();
const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);

// Shared trunk/branch material cache — uses StandardMaterial for more realistic bark
const _barkMaterials = new Map();
function getBarkMaterial(color) {
    if (!_barkMaterials.has(color)) {
        _barkMaterials.set(color, new THREE.MeshStandardMaterial({
            color,
            roughness: 0.92,
            metalness: 0.0,
            flatShading: true,
            vertexColors: true,
        }));
    }
    return _barkMaterials.get(color);
}

// Shared geometries
let _cylGeo = null;
function getCylinderGeo() {
    if (!_cylGeo) _cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1);
    return _cylGeo;
}

/**
 * Create a trunk CylinderGeometry with vertex colors for bark detail.
 * Adds vertical grooves, darker base, and random lighter/darker patches.
 */
function makeBarkTrunk(topRadius, bottomRadius, height, radialSegs, heightSegs, rng, sp) {
    const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, radialSegs, heightSegs);
    const pos = geo.getAttribute('position');
    const count = pos.count;

    // Add vertex colors for bark texture
    const colors = new Float32Array(count * 3);
    const baseColor = new THREE.Color(sp.bark);
    const darkColor = baseColor.clone().multiplyScalar(0.55);
    const lightColor = baseColor.clone().multiplyScalar(1.3);

    for (let i = 0; i < count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);

        // How far up the trunk (0 = bottom, 1 = top)
        const tFrac = (py / height) + 0.5;

        // Base colour — darker at bottom, lighter up
        const baseDarken = 1.0 - (1.0 - tFrac) * 0.35;

        // Vertical groove pattern based on angle
        const angle = Math.atan2(pz, px);
        const groove = Math.sin(angle * (radialSegs * 0.8)) * 0.12;

        // Random knot-like patches
        const knot = rng.range(-0.05, 0.05);

        const shade = Math.max(0.4, Math.min(1.3, baseDarken + groove + knot));
        const c = baseColor.clone().multiplyScalar(shade);
        colors[i * 3]     = Math.min(1, c.r);
        colors[i * 3 + 1] = Math.min(1, c.g);
        colors[i * 3 + 2] = Math.min(1, c.b);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // Deform slightly for natural irregularity
    const arr = pos.array;
    for (let i = 0; i < arr.length; i += 3) {
        const py = arr[i + 1];
        const tFrac = (py / height) + 0.5;
        // Don't deform caps (top/bottom rings stay clean)
        if (tFrac > 0.02 && tFrac < 0.98) {
            arr[i]     += rng.range(-0.01, 0.01) * bottomRadius;
            arr[i + 2] += rng.range(-0.01, 0.01) * bottomRadius;
        }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    return geo;
}

/**
 * Create a branch geometry with bark vertex colors.
 */
function makeBarkBranch(topRadius, bottomRadius, length, rng, sp) {
    const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, length, 5, 2);
    const pos = geo.getAttribute('position');
    const count = pos.count;
    const colors = new Float32Array(count * 3);
    const baseColor = new THREE.Color(sp.bark);

    for (let i = 0; i < count; i++) {
        const py = pos.getY(i);
        const tFrac = (py / length) + 0.5;
        const shade = 0.8 + tFrac * 0.2 + rng.range(-0.06, 0.06);
        const c = baseColor.clone().multiplyScalar(shade);
        colors[i * 3]     = Math.min(1, c.r);
        colors[i * 3 + 1] = Math.min(1, c.g);
        colors[i * 3 + 2] = Math.min(1, c.b);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
}

// ─── Geometry merge helper ──────────────────────────────────────────────────
const _mergeV = new THREE.Vector3();
const _mergeN = new THREE.Vector3();
const _mergeMat3 = new THREE.Matrix3();
/**
 * Merge an array of {geo, matrix} into a single BufferGeometry.
 * All geometries must have position, normal, and color attributes.
 */
function mergeBarks(pieces) {
    let totalVerts = 0, totalIdx = 0;
    for (const p of pieces) {
        totalVerts += p.geo.getAttribute('position').count;
        if (p.geo.index) totalIdx += p.geo.index.count;
    }
    const positions = new Float32Array(totalVerts * 3);
    const normals   = new Float32Array(totalVerts * 3);
    const colors    = new Float32Array(totalVerts * 3);
    const indices   = totalIdx > 0 ? new Uint32Array(totalIdx) : null;

    let vOff = 0, iOff = 0;
    for (const p of pieces) {
        const pos = p.geo.getAttribute('position');
        const nor = p.geo.getAttribute('normal');
        const col = p.geo.getAttribute('color');
        const idx = p.geo.index;
        _mergeMat3.getNormalMatrix(p.matrix);
        const vc = pos.count;
        for (let i = 0; i < vc; i++) {
            _mergeV.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(p.matrix);
            positions[(vOff + i) * 3]     = _mergeV.x;
            positions[(vOff + i) * 3 + 1] = _mergeV.y;
            positions[(vOff + i) * 3 + 2] = _mergeV.z;
            _mergeN.set(nor.getX(i), nor.getY(i), nor.getZ(i)).applyMatrix3(_mergeMat3).normalize();
            normals[(vOff + i) * 3]     = _mergeN.x;
            normals[(vOff + i) * 3 + 1] = _mergeN.y;
            normals[(vOff + i) * 3 + 2] = _mergeN.z;
            if (col) {
                colors[(vOff + i) * 3]     = col.getX(i);
                colors[(vOff + i) * 3 + 1] = col.getY(i);
                colors[(vOff + i) * 3 + 2] = col.getZ(i);
            }
        }
        if (idx && indices) {
            for (let i = 0; i < idx.count; i++) {
                indices[iOff + i] = idx.getX(i) + vOff;
            }
            iOff += idx.count;
        }
        vOff += vc;
        p.geo.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal',   new THREE.BufferAttribute(normals,   3));
    merged.setAttribute('color',    new THREE.BufferAttribute(colors,    3));
    if (indices) merged.setIndex(new THREE.BufferAttribute(indices, 1));
    return merged;
}

// ─── Species definitions ────────────────────────────────────────────────────
export const TreeSpecies = {
    oak: {
        name: 'Oak',
        bark: 0x5a3a1a,
        leafColors: [0x2a6a1a, 0x3a7a2a, 0x1e5a12, 0x448833],
        leafType: 'broadleaf',
        trunkRadius: [0.15, 0.3],     // [min, max] — scales with tree height
        heightRange: [3.5, 7],
        branchAngle: [0.4, 0.9],       // radians from vertical
        branchCount: [4, 8],
        branchLenFrac: [0.3, 0.6],     // fraction of trunk height
        crownRadius: [1.5, 3],
        crownShape: 'round',
        hasRoots: true,
    },
    maple: {
        name: 'Maple',
        bark: 0x4a3018,
        leafColors: [0x3a7030, 0x5a8840, 0x2a6020, 0xaa4422],
        leafType: 'broadleaf',
        trunkRadius: [0.12, 0.22],
        heightRange: [4, 7],
        branchAngle: [0.3, 0.7],
        branchCount: [5, 9],
        branchLenFrac: [0.25, 0.5],
        crownRadius: [1.5, 2.8],
        crownShape: 'round',
        hasRoots: false,
    },
    birch: {
        name: 'Birch',
        bark: 0xe8dcc8,
        leafColors: [0x5a9a40, 0x6aaa50, 0x4a8a30],
        leafType: 'broadleaf',
        trunkRadius: [0.08, 0.14],
        heightRange: [4, 8],
        branchAngle: [0.2, 0.5],
        branchCount: [4, 7],
        branchLenFrac: [0.2, 0.4],
        crownRadius: [1, 2],
        crownShape: 'oval',
        hasRoots: false,
    },
    elm: {
        name: 'Elm',
        bark: 0x5c4020,
        leafColors: [0x2a5a18, 0x3a6a28, 0x4a7a38],
        leafType: 'broadleaf',
        trunkRadius: [0.15, 0.28],
        heightRange: [5, 9],
        branchAngle: [0.3, 0.6],
        branchCount: [5, 8],
        branchLenFrac: [0.3, 0.55],
        crownRadius: [2, 3.5],
        crownShape: 'vase',
        hasRoots: true,
    },
    spruce: {
        name: 'Spruce',
        bark: 0x3a2818,
        leafColors: [0x1a3a12, 0x1e4416, 0x2a4a1e],
        leafType: 'needle',
        trunkRadius: [0.1, 0.2],
        heightRange: [4, 10],
        branchAngle: [0.8, 1.2],
        branchCount: [6, 10],
        branchLenFrac: [0.15, 0.35],
        crownRadius: [0.8, 2],
        crownShape: 'conical',
        hasRoots: false,
    },
    pine: {
        name: 'Pine',
        bark: 0x6a4820,
        leafColors: [0x2a5a1a, 0x1e4a14, 0x3a6a28],
        leafType: 'needle',
        trunkRadius: [0.1, 0.2],
        heightRange: [5, 12],
        branchAngle: [0.6, 1.0],
        branchCount: [5, 8],
        branchLenFrac: [0.2, 0.4],
        crownRadius: [1, 2.5],
        crownShape: 'conical',
        hasRoots: false,
    },
    palm: {
        name: 'Palm',
        bark: 0x8a7050,
        leafColors: [0x2a7a20, 0x3a8a30, 0x1e6a14],
        leafType: 'palm',
        trunkRadius: [0.1, 0.18],
        heightRange: [4, 8],
        branchAngle: [0.6, 1.4],
        branchCount: [5, 8],
        branchLenFrac: [0.3, 0.5],
        crownRadius: [1.5, 3],
        crownShape: 'palm',
        hasRoots: false,
    },
    kapok: {
        name: 'Kapok',
        bark: 0x5a4a28,
        leafColors: [0x1e5a10, 0x2a6a1a, 0x3a7a2a],
        leafType: 'broadleaf',
        trunkRadius: [0.25, 0.5],
        heightRange: [8, 15],
        branchAngle: [0.3, 0.7],
        branchCount: [5, 10],
        branchLenFrac: [0.3, 0.6],
        crownRadius: [3, 5],
        crownShape: 'umbrella',
        hasRoots: true,
    },
    acacia: {
        name: 'Acacia',
        bark: 0x6a5030,
        leafColors: [0x5a8a30, 0x6a9a40, 0x4a7a20],
        leafType: 'broadleaf',
        trunkRadius: [0.1, 0.2],
        heightRange: [3, 6],
        branchAngle: [0.5, 1.1],
        branchCount: [3, 6],
        branchLenFrac: [0.4, 0.8],
        crownRadius: [2, 4],
        crownShape: 'flat',
        hasRoots: false,
    },
    baobab: {
        name: 'Baobab',
        bark: 0x8a7060,
        leafColors: [0x5a8a2a, 0x4a7a1a, 0x6a9a3a],
        leafType: 'broadleaf',
        trunkRadius: [0.4, 0.8],
        heightRange: [4, 8],
        branchAngle: [0.3, 0.6],
        branchCount: [4, 7],
        branchLenFrac: [0.2, 0.4],
        crownRadius: [2, 4],
        crownShape: 'round',
        hasRoots: true,
    },
    willow: {
        name: 'Willow',
        bark: 0x5a5038,
        leafColors: [0x4a8a30, 0x5a9a40, 0x3a7a20],
        leafType: 'broadleaf',
        trunkRadius: [0.15, 0.3],
        heightRange: [4, 7],
        branchAngle: [0.8, 1.5],
        branchCount: [6, 12],
        branchLenFrac: [0.4, 0.7],
        crownRadius: [2, 3.5],
        crownShape: 'weeping',
        hasRoots: true,
    },
    redwood: {
        name: 'Redwood',
        bark: 0x6a2a10,
        leafColors: [0x1a4010, 0x2a5018, 0x1e3a0e],
        leafType: 'needle',
        trunkRadius: [0.4, 0.9],
        heightRange: [12, 25],
        branchAngle: [0.4, 0.8],
        branchCount: [8, 15],
        branchLenFrac: [0.15, 0.3],
        crownRadius: [2, 4],
        crownShape: 'conical',
        hasRoots: true,
    },
    cactus: {
        name: 'Cactus',
        bark: 0x2a7a2a,
        leafColors: [0x2a7a2a],
        leafType: 'cactus',
        trunkRadius: [0.12, 0.25],
        heightRange: [1, 3.5],
        branchAngle: [0.0, 0.3],
        branchCount: [0, 3],
        branchLenFrac: [0.2, 0.5],
        crownRadius: [0.2, 0.5],
        crownShape: 'cactus',
        hasRoots: false,
    },
    larch: {
        name: 'Larch',
        bark: 0x5a3820,
        leafColors: [0x4a8a28, 0x3a7a1a, 0x5a9a30],
        leafType: 'needle',
        trunkRadius: [0.08, 0.16],
        heightRange: [5, 10],
        branchAngle: [0.6, 1.0],
        branchCount: [6, 10],
        branchLenFrac: [0.15, 0.3],
        crownRadius: [0.8, 2],
        crownShape: 'conical',
        hasRoots: false,
    },
    juniper: {
        name: 'Juniper',
        bark: 0x5a4830,
        leafColors: [0x2a5a22, 0x3a6a30, 0x1e4a18],
        leafType: 'scale',
        trunkRadius: [0.06, 0.12],
        heightRange: [1.5, 3.5],
        branchAngle: [0.3, 0.8],
        branchCount: [4, 7],
        branchLenFrac: [0.3, 0.5],
        crownRadius: [0.6, 1.5],
        crownShape: 'round',
        hasRoots: false,
    },
    scrub_oak: {
        name: 'Scrub Oak',
        bark: 0x5a3a20,
        leafColors: [0x4a7a30, 0x3a6a20, 0x5a8a3a],
        leafType: 'broadleaf',
        trunkRadius: [0.06, 0.12],
        heightRange: [1.5, 3],
        branchAngle: [0.5, 1.0],
        branchCount: [3, 6],
        branchLenFrac: [0.3, 0.6],
        crownRadius: [0.8, 1.8],
        crownShape: 'round',
        hasRoots: false,
    },
    joshua_tree: {
        name: 'Joshua Tree',
        bark: 0x7a6a4a,
        leafColors: [0x5a8a3a, 0x6a9a4a],
        leafType: 'needle',
        trunkRadius: [0.1, 0.18],
        heightRange: [2, 5],
        branchAngle: [0.2, 0.6],
        branchCount: [2, 5],
        branchLenFrac: [0.2, 0.4],
        crownRadius: [0.5, 1.2],
        crownShape: 'spiky',
        hasRoots: false,
    },
    fir: {
        name: 'Fir',
        bark: 0x4a3420,
        leafColors: [0x1a3a10, 0x2a4a1a, 0x1e3e14],
        leafType: 'needle',
        trunkRadius: [0.1, 0.22],
        heightRange: [6, 14],
        branchAngle: [0.7, 1.1],
        branchCount: [7, 12],
        branchLenFrac: [0.15, 0.3],
        crownRadius: [1, 2.5],
        crownShape: 'conical',
        hasRoots: false,
    },
    cedar: {
        name: 'Cedar',
        bark: 0x5a3018,
        leafColors: [0x1e4a12, 0x2a5a1a, 0x3a6a28],
        leafType: 'needle',
        trunkRadius: [0.15, 0.3],
        heightRange: [6, 12],
        branchAngle: [0.5, 0.9],
        branchCount: [6, 10],
        branchLenFrac: [0.2, 0.4],
        crownRadius: [1.5, 3],
        crownShape: 'conical',
        hasRoots: true,
    },
    cypress: {
        name: 'Cypress',
        bark: 0x5a4830,
        leafColors: [0x2a4a1a, 0x3a5a28, 0x1e3e14],
        leafType: 'scale',
        trunkRadius: [0.1, 0.2],
        heightRange: [5, 9],
        branchAngle: [0.15, 0.35],
        branchCount: [5, 8],
        branchLenFrac: [0.15, 0.3],
        crownRadius: [0.6, 1.2],
        crownShape: 'columnar',
        hasRoots: true,
    },
    mangrove: {
        name: 'Mangrove',
        bark: 0x5a4030,
        leafColors: [0x2a5a1a, 0x3a6a28, 0x4a7a38],
        leafType: 'broadleaf',
        trunkRadius: [0.08, 0.15],
        heightRange: [2.5, 5],
        branchAngle: [0.5, 1.0],
        branchCount: [4, 7],
        branchLenFrac: [0.3, 0.5],
        crownRadius: [1, 2],
        crownShape: 'round',
        hasRoots: true,
    },
    banyan: {
        name: 'Banyan',
        bark: 0x5a4028,
        leafColors: [0x1e5a10, 0x2a6a1a, 0x3a7a28],
        leafType: 'broadleaf',
        trunkRadius: [0.3, 0.6],
        heightRange: [6, 12],
        branchAngle: [0.5, 0.9],
        branchCount: [6, 12],
        branchLenFrac: [0.3, 0.6],
        crownRadius: [3, 6],
        crownShape: 'umbrella',
        hasRoots: true,
    },
    jungle_fern_tree: {
        name: 'Jungle Fern Tree',
        bark: 0x4a5a30,
        leafColors: [0x2a7a18, 0x3a8a28, 0x1e6a10],
        leafType: 'palm',
        trunkRadius: [0.06, 0.1],
        heightRange: [3, 6],
        branchAngle: [0.8, 1.4],
        branchCount: [6, 10],
        branchLenFrac: [0.3, 0.6],
        crownRadius: [1, 2.5],
        crownShape: 'palm',
        hasRoots: false,
    },
};

// ─── Tree building ──────────────────────────────────────────────────────────
const _tmpObj = new THREE.Object3D();
/**
 * Build a tree with merged bark geometry for fewer draw calls.
 * Returns a THREE.Group with a single merged bark mesh + leaf InstancedMesh.
 */
export function buildTree(species, x, y, z, rng) {
    const sp = TreeSpecies[species];
    if (!sp) return null;

    const group = new THREE.Group();
    group.position.set(x, y, z);

    const height = rng.range(sp.heightRange[0], sp.heightRange[1]);
    const trunkR = rng.range(sp.trunkRadius[0], sp.trunkRadius[1]);
    const barkMat = getBarkMaterial(sp.bark);
    const leafAssets = (sp.leafType !== 'cactus')
        ? getLeafAssets(species, sp.leafType || 'broadleaf', sp.leafColors)
        : null;

    // Collect bark geometry pieces with their transforms for later merge
    const barkPieces = [];

    // Helper: compute a Matrix4 from position + Euler rotation
    function addBarkPiece(geo, px, py, pz, rotOrder, rx, ry, rz) {
        _tmpObj.position.set(px, py, pz);
        _tmpObj.rotation.order = rotOrder || 'XYZ';
        _tmpObj.rotation.set(rx || 0, ry || 0, rz || 0);
        _tmpObj.scale.set(1, 1, 1);
        _tmpObj.updateMatrix();
        barkPieces.push({ geo, matrix: _tmpObj.matrix.clone() });
    }

    // Helper: compute a Matrix4 from position + quaternion
    function addBarkPieceQuat(geo, px, py, pz, quat) {
        _tmpObj.position.set(px, py, pz);
        _tmpObj.quaternion.copy(quat);
        _tmpObj.scale.set(1, 1, 1);
        _tmpObj.updateMatrix();
        barkPieces.push({ geo, matrix: _tmpObj.matrix.clone() });
    }

    // ── Trunk ──
    const radialSegs = 8;
    const heightSegs = 4;
    const trunkGeo = makeBarkTrunk(
        trunkR * 0.6, trunkR, height,
        radialSegs, heightSegs, rng, sp
    );

    // Slight lean
    const leanX = rng.range(-0.04, 0.04);
    const leanZ = rng.range(-0.04, 0.04);
    addBarkPiece(trunkGeo, 0, height * 0.5, 0, 'XYZ', leanX, 0, leanZ);

    // ── Root flare ──
    if (sp.hasRoots) {
        const rootCount = rng.int(4, 7);
        for (let i = 0; i < rootCount; i++) {
            const angle = (i / rootCount) * Math.PI * 2 + rng.range(-0.25, 0.25);
            const rootLen = trunkR * rng.range(2.0, 4.0);
            const rootR = trunkR * rng.range(0.2, 0.4);
            const rootGeo = makeBarkBranch(rootR * 0.2, rootR, rootLen, rng, sp);

            const outDist = trunkR * 0.7;
            const rpx = Math.cos(angle) * outDist;
            const rpy = rootLen * 0.15;
            const rpz = Math.sin(angle) * outDist;
            const rrz = rng.range(0.6, 1.1) * (angle > Math.PI ? 1 : -1);
            addBarkPiece(rootGeo, rpx, rpy, rpz, 'YXZ', 0, angle, rrz);

            if (rng.chance(0.5)) {
                const surfRootLen = rootLen * rng.range(0.5, 0.9);
                const surfRootR = rootR * 0.3;
                const surfGeo = makeBarkBranch(surfRootR * 0.2, surfRootR, surfRootLen, rng, sp);
                const surfAngle = angle + rng.range(-0.4, 0.4);
                const surfDist = outDist + rootLen * 0.6;
                const spx = Math.cos(surfAngle) * surfDist;
                const spy = surfRootLen * 0.05;
                const spz = Math.sin(surfAngle) * surfDist;
                const srz = rng.range(0.8, 1.3) * (surfAngle > Math.PI ? 1 : -1);
                addBarkPiece(surfGeo, spx, spy, spz, 'YXZ', 0, surfAngle, srz);
            }
        }
    }

    // ── Branches ──
    const branchCount = rng.int(sp.branchCount[0], sp.branchCount[1]);
    const branchStartFrac = sp.crownShape === 'conical' ? 0.25 : 0.45;
    const branchTips = [];
    const up = new THREE.Vector3(0, 1, 0);

    for (let b = 0; b < branchCount; b++) {
        const attachFrac = rng.range(branchStartFrac, 0.9);
        const attachY = height * attachFrac;
        const angle = (b / branchCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
        const branchAngle = rng.range(sp.branchAngle[0], sp.branchAngle[1]);
        const branchLen = height * rng.range(sp.branchLenFrac[0], sp.branchLenFrac[1]);
        const branchR = trunkR * rng.range(0.15, 0.35);

        const conicalScale = sp.crownShape === 'conical' ? (1 - attachFrac) : 1;
        const adjustedLen = branchLen * conicalScale;

        const branchGeo = makeBarkBranch(branchR * 0.3, branchR, adjustedLen, rng, sp);

        const dx = Math.cos(angle) * Math.sin(branchAngle);
        const dy = Math.cos(branchAngle);
        const dz = Math.sin(angle) * Math.sin(branchAngle);

        const dir = new THREE.Vector3(dx, dy, dz).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(up, dir);
        addBarkPieceQuat(branchGeo,
            dx * adjustedLen * 0.5,
            attachY + dy * adjustedLen * 0.5,
            dz * adjustedLen * 0.5,
            quat
        );

        branchTips.push({
            x: dx * adjustedLen,
            y: attachY + dy * adjustedLen,
            z: dz * adjustedLen,
            radius: rng.range(sp.crownRadius[0] * 0.4, sp.crownRadius[1] * 0.6),
        });

        // Sub-branches (50% chance)
        if (rng.chance(0.5) && adjustedLen > 0.8) {
            const subAngle = angle + rng.range(-0.8, 0.8);
            const subBranchAngle = branchAngle + rng.range(-0.3, 0.3);
            const subLen = adjustedLen * rng.range(0.3, 0.6);
            const subR = branchR * 0.4;

            const subGeo = makeBarkBranch(subR * 0.3, subR, subLen, rng, sp);

            const sdx = Math.cos(subAngle) * Math.sin(subBranchAngle);
            const sdy = Math.cos(subBranchAngle);
            const sdz = Math.sin(subAngle) * Math.sin(subBranchAngle);

            const subDir = new THREE.Vector3(sdx, sdy, sdz).normalize();
            const subQuat = new THREE.Quaternion().setFromUnitVectors(up, subDir);
            addBarkPieceQuat(subGeo,
                dx * adjustedLen * 0.6 + sdx * subLen * 0.5,
                attachY + dy * adjustedLen * 0.6 + sdy * subLen * 0.5,
                dz * adjustedLen * 0.6 + sdz * subLen * 0.5,
                subQuat
            );

            branchTips.push({
                x: dx * adjustedLen * 0.6 + sdx * subLen,
                y: attachY + dy * adjustedLen * 0.6 + sdy * subLen,
                z: dz * adjustedLen * 0.6 + sdz * subLen,
                radius: rng.range(sp.crownRadius[0] * 0.25, sp.crownRadius[1] * 0.4),
            });
        }
    }

    // ── Merge all bark into a single mesh ──
    if (barkPieces.length > 0) {
        const mergedGeo = mergeBarks(barkPieces);
        const barkMesh = new THREE.Mesh(mergedGeo, barkMat);
        barkMesh.castShadow = true;
        barkMesh.userData.part = 'trunk';
        group.add(barkMesh);
    }

    // ── Leaf clusters ──
    if (sp.crownShape !== 'cactus' && leafAssets) {
        _buildLeaves(group, sp, species, leafAssets, height, trunkR, branchTips, rng);
    }

    group.userData = { type: 'tree', species, height, trunkRadius: trunkR };
    return group;
}

function _buildLeaves(group, sp, speciesKey, leafAssets, height, trunkR, branchTips, rng) {
    const { geo, material } = leafAssets;
    const crownR = rng.range(sp.crownRadius[0], sp.crownRadius[1]);

    // Collect leaf‑card transforms: { x, y, z, rx, ry, rz, scale }
    const cards = [];

    // ── Placement helpers ──────────────────────────────────────────────

    /** Fibonacci‑sphere distribution — evenly spaced points on a unit sphere */
    function fibSphere(count) {
        const pts = [];
        const phi = (1 + Math.sqrt(5)) / 2; // golden ratio
        for (let i = 0; i < count; i++) {
            const theta = 2 * Math.PI * i / phi;
            const cosP  = 1 - 2 * (i + 0.5) / count;
            const sinP  = Math.sqrt(1 - cosP * cosP);
            pts.push({ x: Math.cos(theta) * sinP, y: cosP, z: Math.sin(theta) * sinP });
        }
        return pts;
    }

    /** Push a card entry with position, orientation and size */
    function addCard(x, y, z, scale, faceDirX, faceDirY, faceDirZ) {
        // Orient the card to roughly face `faceDir`, with random perturbation
        const ry = Math.atan2(faceDirX, faceDirZ) + rng.range(-0.4, 0.4);
        const rx = rng.range(-0.35, 0.35);
        const rz = rng.range(-0.25, 0.25);
        cards.push({ x, y, z, rx, ry, rz, scale });
    }

    // ── Crown‑shape specific placement ─────────────────────────────────

    if (sp.crownShape === 'conical') {
        // Conical: stacked rings narrowing to a point
        const layers = rng.int(14, 25);
        for (let i = 0; i < layers; i++) {
            const t = i / layers;
            const layerY = height * (0.25 + t * 0.72);
            const layerR = crownR * (1 - t * 0.88);
            const count = Math.max(6, Math.round((1 - t) * 28));
            for (let j = 0; j < count; j++) {
                const a = (j / count) * Math.PI * 2 + rng.range(-0.25, 0.25);
                const r = layerR * rng.range(0.55, 1.0);
                const cx = Math.cos(a) * r;
                const cz = Math.sin(a) * r;
                const s = rng.range(0.30, 0.60) * (1 - t * 0.35);
                addCard(cx, layerY, cz, s, cx, 0.2, cz);
            }
        }
        // Tip cards
        for (let i = 0; i < 6; i++) {
            addCard(rng.range(-0.06, 0.06), height * 0.97 + rng.range(-0.05, 0.05), rng.range(-0.06, 0.06), rng.range(0.12, 0.25), 0, 1, 0);
        }

    } else if (sp.crownShape === 'palm') {
        // Palm fronds radiating from top
        const frondCount = rng.int(sp.branchCount[0], sp.branchCount[1]);
        for (let i = 0; i < frondCount; i++) {
            const angle = (i / frondCount) * Math.PI * 2 + rng.range(-0.2, 0.2);
            const frondLen = rng.range(1.5, 3.0);
            // Place 12‑18 cards along each frond
            const segs = rng.int(12, 18);
            for (let s = 0; s < segs; s++) {
                const t = (s + 0.5) / segs;
                const droop = t * t * 1.0;
                const cx = Math.cos(angle) * frondLen * t;
                const cz = Math.sin(angle) * frondLen * t;
                const cy = height - droop;
                const sc = rng.range(0.30, 0.55) * (1 - t * 0.3);
                addCard(cx, cy, cz, sc, Math.cos(angle), -0.3, Math.sin(angle));
            }
        }

    } else if (sp.crownShape === 'flat') {
        // Flat acacia canopy — wide disk
        const count = rng.int(200, 350);
        for (let i = 0; i < count; i++) {
            const a = rng.range(0, Math.PI * 2);
            const r = rng.range(0.15, crownR);
            const cx = Math.cos(a) * r;
            const cz = Math.sin(a) * r;
            const cy = height * 0.83 + rng.range(-0.25, 0.25);
            const s = rng.range(0.35, 0.65);
            addCard(cx, cy, cz, s, cx, 0.6, cz);
        }

    } else if (sp.crownShape === 'weeping') {
        // Weeping willow — cascading cards from branch tips
        for (const tip of branchTips) {
            const hangCount = rng.int(40, 80);
            for (let i = 0; i < hangCount; i++) {
                const cx = tip.x + rng.range(-0.35, 0.35);
                const cz = tip.z + rng.range(-0.35, 0.35);
                const cy = tip.y - rng.range(0.1, 2.5);
                const s = rng.range(0.25, 0.45);
                addCard(cx, cy, cz, s, cx, -1, cz);
            }
        }
        // Top crown cluster
        const topCount = rng.int(60, 100);
        for (let i = 0; i < topCount; i++) {
            const a = rng.range(0, Math.PI * 2);
            const r = rng.range(0, crownR * 0.5);
            addCard(
                Math.cos(a) * r,
                height * 0.88 + rng.range(-0.3, 0.3),
                Math.sin(a) * r,
                rng.range(0.3, 0.55),
                Math.cos(a), 0.3, Math.sin(a)
            );
        }

    } else if (sp.crownShape === 'columnar') {
        // Tall narrow column
        const layers = rng.int(18, 30);
        for (let i = 0; i < layers; i++) {
            const t = i / layers;
            const layerY = height * (0.18 + t * 0.78);
            const lr = crownR * 0.5 * (0.6 + 0.4 * Math.sin(t * Math.PI));
            const count = rng.int(12, 20);
            for (let j = 0; j < count; j++) {
                const a = (j / count) * Math.PI * 2 + rng.range(-0.2, 0.2);
                const cx = Math.cos(a) * lr;
                const cz = Math.sin(a) * lr;
                const s = rng.range(0.22, 0.42);
                addCard(cx, layerY, cz, s, cx, 0.2, cz);
            }
        }

    } else if (sp.crownShape === 'umbrella') {
        // Wide umbrella canopy (kapok, banyan)
        const count = rng.int(280, 450);
        for (let i = 0; i < count; i++) {
            const a = rng.range(0, Math.PI * 2);
            const r = rng.range(0.2, crownR);
            const cx = Math.cos(a) * r;
            const cz = Math.sin(a) * r;
            const cy = height * 0.78 + rng.range(-0.6, 0.5);
            const s = rng.range(0.35, 0.70);
            addCard(cx, cy, cz, s, cx, 0.3, cz);
        }

    } else if (sp.crownShape === 'spiky') {
        // Joshua tree spiky tufts
        for (const tip of branchTips) {
            const tuftCount = rng.int(30, 60);
            for (let i = 0; i < tuftCount; i++) {
                const cx = tip.x + rng.range(-0.15, 0.15);
                const cz = tip.z + rng.range(-0.15, 0.15);
                const cy = tip.y + rng.range(-0.1, 0.2);
                addCard(cx, cy, cz, rng.range(0.15, 0.3), cx, 0.5, cz);
            }
        }
        // Top tuft
        for (let i = 0; i < 40; i++) {
            addCard(
                rng.range(-0.08, 0.08), height + rng.range(-0.05, 0.15),
                rng.range(-0.08, 0.08), rng.range(0.12, 0.22), 0, 1, 0
            );
        }

    } else {
        // ── Round / oval / vase — the most common crown shapes ──
        // Use Fibonacci sphere for even coverage, then add branch‑tip clusters
        const vaseStretch = sp.crownShape === 'vase'  ? 1.35 : 1;
        const ovalStretch = sp.crownShape === 'oval'  ? 1.5  : 1;
        const crownCenter = height * 0.75;

        // Shell cards (outer surface of crown)
        const shellCount = rng.int(220, 380);
        const shellPts = fibSphere(shellCount);
        for (const pt of shellPts) {
            const rx = pt.x * crownR * vaseStretch + rng.range(-0.15, 0.15);
            const ry = pt.y * crownR * 0.75 * ovalStretch;
            const rz = pt.z * crownR * vaseStretch + rng.range(-0.15, 0.15);
            const cx = rx;
            const cy = crownCenter + ry;
            const cz = rz;
            const s = rng.range(0.35, 0.65) * (crownR / 2.2);
            addCard(cx, cy, cz, s, pt.x, pt.y * 0.3 + 0.3, pt.z);
        }

        // Interior fill cards (smaller, deeper in the crown, adds density)
        const interiorCount = rng.int(60, 120);
        for (let i = 0; i < interiorCount; i++) {
            const a = rng.range(0, Math.PI * 2);
            const r = rng.range(0, crownR * 0.55);
            const cx = Math.cos(a) * r * vaseStretch;
            const cy = crownCenter + rng.range(-crownR * 0.4, crownR * 0.4) * ovalStretch;
            const cz = Math.sin(a) * r * vaseStretch;
            const s = rng.range(0.25, 0.45) * (crownR / 2.2);
            addCard(cx, cy, cz, s, Math.cos(a), 0.2, Math.sin(a));
        }

        // Branch‑tip clusters
        for (const tip of branchTips) {
            const tipCards = rng.int(20, 40);
            for (let i = 0; i < tipCards; i++) {
                const cx = tip.x + rng.range(-0.2, 0.2);
                const cy = tip.y + rng.range(-0.15, 0.15);
                const cz = tip.z + rng.range(-0.2, 0.2);
                const s = rng.range(0.30, 0.50) * (crownR / 2.2);
                addCard(cx, cy, cz, s, tip.x, 0.4, tip.z);
            }
        }
    }

    // ── Build InstancedMesh from collected cards ───────────────────────
    if (cards.length === 0) return;

    const leafMesh = new THREE.InstancedMesh(geo, material, cards.length);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(c.rx, c.ry, c.rz);
        dummy.scale.setScalar(c.scale);
        dummy.updateMatrix();
        leafMesh.setMatrixAt(i, dummy.matrix);
    }

    leafMesh.instanceMatrix.needsUpdate = true;
    leafMesh.receiveShadow = true;
    leafMesh.userData.part = 'leaves';
    // Compute bounds so Three.js can frustum-cull this tree's leaves
    leafMesh.computeBoundingBox();
    leafMesh.computeBoundingSphere();
    group.add(leafMesh);
}


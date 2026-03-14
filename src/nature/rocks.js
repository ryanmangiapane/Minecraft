/**
 * Rock / boulder generation.
 * Uses deformed IcosahedronGeometry for natural-looking stones.
 */
import * as THREE from 'three';
import { SeededRandom, NATURE_CHUNK_SIZE } from './core.js';
import { BiomeData } from './biomes.js';

// Shared geometry pool keyed by detail level
const _rockGeos = new Map();
function getRockGeo(detail) {
    if (!_rockGeos.has(detail)) {
        _rockGeos.set(detail, new THREE.IcosahedronGeometry(1, detail));
    }
    return _rockGeos.get(detail);
}

const _rockMats = new Map();
function getRockMat(color) {
    if (!_rockMats.has(color)) {
        _rockMats.set(color, new THREE.MeshLambertMaterial({
            color,
            flatShading: true,
            vertexColors: true,
        }));
    }
    return _rockMats.get(color);
}

// Deform an icosahedron into a natural rock shape
function makeDeformedRockGeo(rng, baseRadius) {
    const detail = baseRadius > 1.5 ? 2 : 1;
    const src = getRockGeo(detail);
    const geo = src.clone();
    const pos = geo.getAttribute('position');
    const arr = pos.array;

    // Axis scaling computed ONCE per rock for overall shape
    const scaleX = rng.range(0.7, 1.3);
    const scaleY = rng.range(0.45, 0.85); // flattened vertically
    const scaleZ = rng.range(0.7, 1.3);

    // Build a map of unique vertex positions → shared displacement
    // (indexed geometry duplicates verts across faces; we need consistent displacement)
    const vertMap = new Map();

    for (let i = 0; i < arr.length; i += 3) {
        const x = arr[i], y = arr[i + 1], z = arr[i + 2];
        const key = `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;

        let disp;
        if (vertMap.has(key)) {
            disp = vertMap.get(key);
        } else {
            // Small per-vertex displacement along normal for surface roughness
            disp = rng.range(-0.12, 0.12) * baseRadius;
            vertMap.set(key, disp);
        }

        const len = Math.sqrt(x * x + y * y + z * z) || 1;
        const nx = x / len, ny = y / len, nz = z / len;
        const r = len * baseRadius + disp;
        arr[i]     = nx * r * scaleX;
        arr[i + 1] = ny * r * scaleY;
        arr[i + 2] = nz * r * scaleZ;
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();

    // Add vertex colours for natural variation (lighter/darker patches)
    const count = pos.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        const shade = 0.75 + rng.range(0, 0.25);
        colors[i * 3]     = shade;
        colors[i * 3 + 1] = shade;
        colors[i * 3 + 2] = shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    return geo;
}

// Rock color palette
const RockColors = [
    0x888888, // grey
    0x777766, // warm grey
    0x666655, // dark warm grey
    0x999988, // light warm grey
    0x887766, // brownish grey
    0x8a8a7a, // olive grey
    0x6a6a6a, // dark grey
    0x9a8a7a, // sandstone
    0x555555, // slate
    0x7a6a5a, // mud rock
];

// ─── Geometry merge helper for rocks ────────────────────────────────────────
const _rV = new THREE.Vector3();
const _rN = new THREE.Vector3();
const _rM3 = new THREE.Matrix3();
const _rObj = new THREE.Object3D();
const _mergedRockMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,            // white base — all colour comes from baked vertex colours
    flatShading: true,
    vertexColors: true,
});

function mergeRockPieces(pieces) {
    // pieces = [{geo, matrix, baseColor (THREE.Color)}]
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
        _rM3.getNormalMatrix(p.matrix);
        const vc = pos.count;
        const br = p.baseColor.r, bg = p.baseColor.g, bb = p.baseColor.b;
        for (let i = 0; i < vc; i++) {
            _rV.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(p.matrix);
            positions[(vOff + i) * 3]     = _rV.x;
            positions[(vOff + i) * 3 + 1] = _rV.y;
            positions[(vOff + i) * 3 + 2] = _rV.z;
            _rN.set(nor.getX(i), nor.getY(i), nor.getZ(i)).applyMatrix3(_rM3).normalize();
            normals[(vOff + i) * 3]     = _rN.x;
            normals[(vOff + i) * 3 + 1] = _rN.y;
            normals[(vOff + i) * 3 + 2] = _rN.z;
            // Bake material base color × vertex color
            if (col) {
                colors[(vOff + i) * 3]     = col.getX(i) * br;
                colors[(vOff + i) * 3 + 1] = col.getY(i) * bg;
                colors[(vOff + i) * 3 + 2] = col.getZ(i) * bb;
            } else {
                colors[(vOff + i) * 3]     = br;
                colors[(vOff + i) * 3 + 1] = bg;
                colors[(vOff + i) * 3 + 2] = bb;
            }
        }
        if (idx && indices) {
            for (let i = 0; i < idx.count; i++) indices[iOff + i] = idx.getX(i) + vOff;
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

/**
 * Build rock meshes for a chunk.
 * Returns a single merged THREE.Mesh (or null if no rocks).
 */
export function buildRocks(cx, cz, getHeight, getBiomeAt, seed) {
    // All rocks (pebbles, stones, boulders) are now handled by
    // mineableNodes.js so they can be individually mined.
    // This function is kept for cliff rocks only.
    return null;
}

/**
 * Build cliff/outcrop rocks for steep slopes.
 * Returns a single merged THREE.Mesh (or null if none).
 */
export function buildCliffRocks(cx, cz, getHeight, getSlope, seed) {
    const rng = new SeededRandom(seed ^ (cx * 1234567) ^ (cz * 7654321));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;

    const spacing = 1.5;
    const pieces = [];

    for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += spacing) {
        for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += spacing) {
            const wx = worldX + lx + rng.range(-0.3, 0.3);
            const wz = worldZ + lz + rng.range(-0.3, 0.3);
            const slope = getSlope(wx, wz);
            if (slope < 1.2) continue;
            if (!rng.chance(0.3)) continue;

            const h = getHeight(wx, wz);
            const radius = rng.range(0.4, 1.5) * (slope * 0.5);

            const geo = makeDeformedRockGeo(rng, radius);
            const color = rng.pick([0x777766, 0x666655, 0x555544]);

            _rObj.position.set(wx, h + radius * 0.2, wz);
            _rObj.rotation.set(rng.range(-0.3, 0.3), rng.range(0, Math.PI * 2), rng.range(-0.5, 0.5));
            _rObj.scale.set(1, 1, 1);
            _rObj.updateMatrix();

            pieces.push({ geo, matrix: _rObj.matrix.clone(), baseColor: new THREE.Color(color) });
        }
    }

    if (pieces.length === 0) return null;

    const mergedGeo = mergeRockPieces(pieces);
    const mesh = new THREE.Mesh(mergedGeo, _mergedRockMat);
    mesh.name = `cliffs_${cx}_${cz}`;
    return mesh;
}

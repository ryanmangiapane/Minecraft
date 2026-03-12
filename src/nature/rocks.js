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

/**
 * Build rock meshes for a chunk.
 * Returns a THREE.Group containing individual rock Meshes.
 */
export function buildRocks(cx, cz, getHeight, getBiomeAt, seed) {
    const rng = new SeededRandom(seed ^ (cx * 48271) ^ (cz * 16807));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;
    const group = new THREE.Group();
    group.name = `rocks_${cx}_${cz}`;

    const spacing = 2.0;

    for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += spacing) {
        for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += spacing) {
            const wx = worldX + lx + rng.range(-0.8, 0.8);
            const wz = worldZ + lz + rng.range(-0.8, 0.8);
            const biome = getBiomeAt(wx, wz);
            const bd = BiomeData[biome];
            if (!bd) continue;
            if (!rng.chance(bd.rockDensity)) continue;

            const h = getHeight(wx, wz);
            if (h < 38) continue; // below water

            // Determine rock size
            const sizeClass = rng.next();
            let radius;
            if (sizeClass < 0.6) {
                radius = rng.range(0.08, 0.2); // pebble
            } else if (sizeClass < 0.9) {
                radius = rng.range(0.3, 0.8); // stone
            } else {
                radius = rng.range(1.0, 2.5); // boulder
            }

            const color = rng.pick(RockColors);
            const geo = makeDeformedRockGeo(rng, radius);
            const mesh = new THREE.Mesh(geo, getRockMat(color));

            // Sink into ground slightly
            mesh.position.set(wx, h + radius * 0.3, wz);
            mesh.rotation.set(rng.range(0, 0.4), rng.range(0, Math.PI * 2), rng.range(0, 0.3));
            mesh.receiveShadow = true;
            mesh.castShadow = true;

            group.add(mesh);
        }
    }

    return group.children.length > 0 ? group : null;
}

/**
 * Build cliff/outcrop rocks for steep slopes.
 * Call this when terrain slope exceeds a threshold.
 */
export function buildCliffRocks(cx, cz, getHeight, getSlope, seed) {
    const rng = new SeededRandom(seed ^ (cx * 1234567) ^ (cz * 7654321));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;
    const group = new THREE.Group();
    group.name = `cliffs_${cx}_${cz}`;

    const spacing = 1.5;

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
            const mesh = new THREE.Mesh(geo, getRockMat(color));
            mesh.position.set(wx, h + radius * 0.2, wz);
            mesh.rotation.set(rng.range(-0.3, 0.3), rng.range(0, Math.PI * 2), rng.range(-0.5, 0.5));
            group.add(mesh);
        }
    }

    return group.children.length > 0 ? group : null;
}

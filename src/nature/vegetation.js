/**
 * Vegetation system — grass blades, flowers, ferns, bushes.
 * Uses InstancedMesh for massive quantities of grass.
 * Flowers and bushes are small geometry groups.
 */
import * as THREE from 'three';
import { SeededRandom, NATURE_CHUNK_SIZE } from './core.js';
import { BiomeData, BiomeType } from './biomes.js';
import { SimplexNoise } from '../noise.js';

// Biomes where grass should not grow (sandy/rocky ground)
const NO_GRASS_BIOMES = new Set([
    BiomeType.BEACH,
    BiomeType.HOT_DESERT,
    BiomeType.DESERT,
    BiomeType.SNOWY_PEAKS,
    BiomeType.MOUNTAIN,
    BiomeType.ALPINE,
    BiomeType.TUNDRA,
]);

// ─── Wind state (shared by every grass material) ────────────────────────────
const _windUniforms = {
    uTime:         { value: 0.0 },
    uWindStrength: { value: 0.07 },
};

/** Update wind clock — call once per frame from NatureRenderer.update() */
export function animateGrass(time) {
    _windUniforms.uTime.value = time;
}

// ─── Grass blade instanced rendering ────────────────────────────────────────
// Each blade is a thin X of two crossing quads.  Millions of instances across
// the scene, batched into one InstancedMesh per chunk.

let _grassGeo = null;
function getGrassGeo() {
    if (_grassGeo) return _grassGeo;
    const w  = 0.045;   // half‑width at base
    const tw = 0.008;   // half‑width at tip (tapered)
    const h  = 1.0;     // unit height — scaled per instance

    const verts = new Float32Array([
        // Quad 1 (XY plane)
        -w, 0, 0,    w, 0, 0,     tw, h, 0,
         w, 0, 0,   -tw, h, 0,    tw, h, 0,
        // Quad 2 (YZ plane)
         0, 0, -w,   0, 0, w,     0, h, tw,
         0, 0, w,    0, h, -tw,   0, h, tw,
    ]);
    // All normals point UP — the standard grass trick.
    // Tells the shader "this surface faces the sky" so sunlight bounces off
    // the top of every blade evenly, instead of only lighting the thin edge.
    const normals = new Float32Array(12 * 3);
    for (let i = 0; i < 12; i++) normals[i * 3 + 1] = 1.0;

    _grassGeo = new THREE.BufferGeometry();
    _grassGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    _grassGeo.setAttribute('normal',   new THREE.BufferAttribute(normals, 3));
    return _grassGeo;
}

const _grassMats = new Map();
function getGrassMaterial(color) {
    if (_grassMats.has(color)) return _grassMats.get(color);

    const mat = new THREE.MeshLambertMaterial({
        color,
        side: THREE.DoubleSide,
    });

    mat.onBeforeCompile = (shader) => {
        // ── Register shared wind uniforms ──
        shader.uniforms.uTime         = _windUniforms.uTime;
        shader.uniforms.uWindStrength = _windUniforms.uWindStrength;

        // ── Vertex prefix: uniform & varying declarations ──
        shader.vertexShader =
            'uniform float uTime;\nuniform float uWindStrength;\nvarying float vGrassH;\n'
            + shader.vertexShader;

        // ── Fragment prefix ──
        shader.fragmentShader =
            'varying float vGrassH;\n'
            + shader.fragmentShader;

        // ── Vertex: pass blade‑height fraction + wind displacement ──
        shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            /* glsl */ `
            #include <begin_vertex>
            vGrassH = clamp(position.y, 0.0, 1.0);

            #ifdef USE_INSTANCING
                // World position of this blade's base (translation column)
                float grassWX = instanceMatrix[3][0];
                float grassWZ = instanceMatrix[3][2];

                // Quadratic bend: base stays anchored, tip sways most
                float windPow = vGrassH * vGrassH;

                // 4‑octave sine wind — smooth scrolling, non‑tiling pattern
                float wT = uTime;
                float w1 = sin(grassWX * 1.50 + wT * 1.20)
                         * cos(grassWZ * 1.05 + wT * 0.96);
                float w2 = sin(grassWX * 3.45 + wT * 1.68 + 1.7) * 0.30;
                float w3 = cos(grassWZ * 2.70 + wT * 0.72 + 3.1) * 0.20;
                float w4 = sin((grassWX + grassWZ) * 0.80 + wT * 0.50) * 0.40;
                float windDisp = (w1 + w2 + w3 + w4) * uWindStrength * windPow;

                transformed.x += windDisp;
                transformed.z += windDisp * 0.6;
            #endif
            `
        );

        // ── Fragment: dark base → bright tip colour gradient ──
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            /* glsl */ `
            #include <color_fragment>
            diffuseColor.rgb *= mix(0.55, 1.20, vGrassH);
            diffuseColor.rgb += vec3(0.01, 0.03, -0.01) * vGrassH;
            `
        );
    };

    _grassMats.set(color, mat);
    return mat;
}

/**
 * Build instanced grass mesh for a chunk.
 * @param {number} cx chunk x
 * @param {number} cz chunk z
 * @param {Function} getHeight  - (wx, wz) => y
 * @param {Function} getBiomeAt - (wx, wz) => biomeId
 * @param {number} seed
 * @param {number} [lod=0]  - 0=near full density, 1=medium, 2=far sparse
 * @returns {THREE.InstancedMesh | null}
 */
export function buildGrass(cx, cz, getHeight, getBiomeAt, seed, lod = 0) {
    const rng = new SeededRandom(seed ^ (cx * 73856093) ^ (cz * 19349663));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;

    // Clumping noise — creates natural patches of dense / sparse grass
    const clumpNoise = new SimplexNoise(seed + 999);

    // LOD-based density settings
    const LOD_SETTINGS = [
        { spacing: 0.075, maxCount: 20000 },  // LOD 0: near  — high density
        { spacing: 0.18,  maxCount: 6000  },  // LOD 1: medium — ~1/6 density
        { spacing: 0.35,  maxCount: 3000  },   // LOD 2: far   — sparse
    ];
    const { spacing, maxCount: MAX_GRASS_PER_CHUNK } = LOD_SETTINGS[Math.min(lod, 2)];

    // Collect per‑instance data
    const instances = [];

    for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += spacing) {
        if (instances.length >= MAX_GRASS_PER_CHUNK) break;
        for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += spacing) {
            if (instances.length >= MAX_GRASS_PER_CHUNK) break;

            // Random jitter — prevents any visible grid pattern
            const wx = worldX + lx + rng.range(-0.07, 0.07);
            const wz = worldZ + lz + rng.range(-0.07, 0.07);
            const biome = getBiomeAt(wx, wz);

            if (NO_GRASS_BIOMES.has(biome)) continue;

            const bd = BiomeData[biome];
            if (!bd) continue;

            // Clump factor: 0 → sparse gap, 1 → dense patch
            const clump = (clumpNoise.noise2D(wx * 0.3, wz * 0.3) + 1) * 0.5;
            const effectiveDensity = bd.grassDensity * clump * 1.8;
            if (!rng.chance(effectiveDensity)) continue;

            const h = getHeight(wx, wz);
            if (h < 38) continue; // below water
            // Suppress grass at high elevations (snowline)
            if (h > 52) continue;

            const grassH = rng.range(bd.grassHeight[0], bd.grassHeight[1]);
            const rotY   = rng.range(0, Math.PI * 2);     // full random rotation
            const tilt   = rng.range(-0.15, 0.15);        // slight lean
            const widthS = rng.range(0.7, 1.3);           // per‑blade width variety

            instances.push({ x: wx, y: h, z: wz, scaleY: grassH, rotY, tilt, widthS });
        }
    }

    if (instances.length === 0) return null;

    // ── Base colour from biome, pushed towards grass green ──
    const sampleBiome = getBiomeAt(worldX + 8, worldZ + 8);
    const bd = BiomeData[sampleBiome];
    const grassColor = bd ? bd.groundColors[0] : 0x4a8a30;
    const baseC = new THREE.Color(grassColor);
    baseC.r = Math.min(1, baseC.r * 1.15 + 0.05);
    baseC.g = Math.min(1, baseC.g * 1.2  + 0.08);
    baseC.b = Math.min(1, baseC.b * 0.9);

    const mat = getGrassMaterial(baseC.getHex());
    const geo = getGrassGeo();
    const mesh = new THREE.InstancedMesh(geo, mat, instances.length);

    const matrix = new THREE.Matrix4();
    const pos    = new THREE.Vector3();
    const quat   = new THREE.Quaternion();
    const scl    = new THREE.Vector3();
    const euler  = new THREE.Euler();

    // ── Per‑instance colour variation (subtle) ──
    const colors = new Float32Array(instances.length * 3);

    for (let i = 0; i < instances.length; i++) {
        const inst = instances[i];

        // Transform
        pos.set(inst.x, inst.y, inst.z);
        euler.set(inst.tilt, inst.rotY, 0);
        quat.setFromEuler(euler);
        scl.set(inst.widthS, inst.scaleY, inst.widthS);
        matrix.compose(pos, quat, scl);
        mesh.setMatrixAt(i, matrix);

        // Per‑blade colour — slight random variation for natural look
        const v = rng.range(0.82, 1.18);
        colors[i * 3]     = Math.min(1.0, baseC.r * v * rng.range(0.92, 1.08));
        colors[i * 3 + 1] = Math.min(1.0, baseC.g * v);
        colors[i * 3 + 2] = Math.min(1.0, baseC.b * v * rng.range(0.88, 1.12));
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.receiveShadow = true;
    mesh.name = `grass_${cx}_${cz}`;

    // Compute bounding box so Three.js can frustum-cull entire chunk at once
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    return mesh;
}

// ─── Flowers ────────────────────────────────────────────────────────────────
const FlowerColors = {
    daisy:            { petal: 0xffffff, center: 0xffdd44 },
    poppy:            { petal: 0xcc2222, center: 0x222222 },
    bluebell:         { petal: 0x4466cc, center: 0x88aaff },
    wildflower_yellow:{ petal: 0xddcc22, center: 0xaa8800 },
    wildflower_red:   { petal: 0xcc3333, center: 0x882222 },
    wildflower_purple:{ petal: 0x8844aa, center: 0xcc88ee },
    wildflower_orange:{ petal: 0xdd8822, center: 0xaa6600 },
    orchid:           { petal: 0xcc44cc, center: 0xffffff },
    heliconia:        { petal: 0xdd2222, center: 0xffcc00 },
    bromeliad:        { petal: 0xcc3366, center: 0x44aa44 },
    lavender:         { petal: 0x9977cc, center: 0x6655aa },
    desert_lily:      { petal: 0xffeedd, center: 0xddaa44 },
    alpine_flower:    { petal: 0x6688cc, center: 0xffdd88 },
    edelweiss:        { petal: 0xf0f0e8, center: 0xddddcc },
    arctic_flower:    { petal: 0xddddff, center: 0xaaaacc },
    iris:             { petal: 0x6633aa, center: 0xffdd44 },
    sage:             { petal: 0x8899aa, center: 0x667788 },
    beach_grass:      { petal: 0xbbaa77, center: 0x998866 },
    cattail:          { petal: 0x886644, center: 0x554422 },
    lily_pad:         { petal: 0x44aa44, center: 0xffff44 },
};

let _petalGeo = null;
function getPetalGeo() {
    if (!_petalGeo) _petalGeo = new THREE.SphereGeometry(0.06, 5, 4);
    return _petalGeo;
}

let _stemGeo = null;
function getStemGeo() {
    if (!_stemGeo) _stemGeo = new THREE.CylinderGeometry(0.01, 0.015, 1, 4, 1);
    return _stemGeo;
}

const _flowerMats = new Map();
function getFlowerMat(color) {
    if (!_flowerMats.has(color)) {
        _flowerMats.set(color, new THREE.MeshLambertMaterial({ color }));
    }
    return _flowerMats.get(color);
}

/**
 * Build flower instances for a chunk.
 * Uses InstancedMesh to batch all stems, petals, and centers into 3 draw calls.
 */
export function buildFlowers(cx, cz, getHeight, getBiomeAt, seed) {
    const rng = new SeededRandom(seed ^ (cx * 22695477) ^ (cz * 12345));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;

    // Collect flower data first, then batch into InstancedMeshes
    const stemData  = [];   // { x, y, z, scaleY }
    const petalData = [];   // { x, y, z, sx, sy, sz, color }
    const centerData = [];  // { x, y, z, s, color }

    const spacing = 0.8;

    for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += spacing) {
        for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += spacing) {
            const wx = worldX + lx + rng.range(-0.3, 0.3);
            const wz = worldZ + lz + rng.range(-0.3, 0.3);
            const biome = getBiomeAt(wx, wz);
            const bd = BiomeData[biome];
            if (!bd || !bd.flowers || bd.flowers.length === 0) continue;
            if (!rng.chance(bd.flowerDensity)) continue;

            const h = getHeight(wx, wz);
            if (h < 38) continue;

            const flowerType = rng.pick(bd.flowers);
            const fc = FlowerColors[flowerType];
            if (!fc) continue;

            const stemH = rng.range(0.1, 0.35);
            const petalScale = rng.range(0.7, 1.3);

            stemData.push({ x: wx, y: h + stemH * 0.5, z: wz, scaleY: stemH });
            petalData.push({ x: wx, y: h + stemH + 0.03, z: wz, sx: petalScale, sy: petalScale * 0.6, sz: petalScale, color: fc.petal });
            centerData.push({ x: wx, y: h + stemH + 0.05, z: wz, s: petalScale * 0.35, color: fc.center });
        }
    }

    if (stemData.length === 0) return null;

    const group = new THREE.Group();
    group.name = `flowers_${cx}_${cz}`;

    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3();

    // Stems — single InstancedMesh
    const stemMesh = new THREE.InstancedMesh(getStemGeo(), getFlowerMat(0x3a6a1a), stemData.length);
    for (let i = 0; i < stemData.length; i++) {
        const d = stemData[i];
        _p.set(d.x, d.y, d.z); _s.set(1, d.scaleY, 1); _q.identity();
        _m.compose(_p, _q, _s); stemMesh.setMatrixAt(i, _m);
    }
    stemMesh.instanceMatrix.needsUpdate = true;
    stemMesh.computeBoundingBox(); stemMesh.computeBoundingSphere();
    group.add(stemMesh);

    // Petals — single InstancedMesh with per-instance color
    const petalMesh = new THREE.InstancedMesh(getPetalGeo(), getFlowerMat(0xffffff), petalData.length);
    const petalColors = new Float32Array(petalData.length * 3);
    for (let i = 0; i < petalData.length; i++) {
        const d = petalData[i];
        _p.set(d.x, d.y, d.z); _s.set(d.sx, d.sy, d.sz); _q.identity();
        _m.compose(_p, _q, _s); petalMesh.setMatrixAt(i, _m);
        const c = new THREE.Color(d.color);
        petalColors[i * 3] = c.r; petalColors[i * 3 + 1] = c.g; petalColors[i * 3 + 2] = c.b;
    }
    petalMesh.instanceMatrix.needsUpdate = true;
    petalMesh.instanceColor = new THREE.InstancedBufferAttribute(petalColors, 3);
    petalMesh.computeBoundingBox(); petalMesh.computeBoundingSphere();
    group.add(petalMesh);

    // Centers — single InstancedMesh with per-instance color
    const centerMesh = new THREE.InstancedMesh(getPetalGeo(), getFlowerMat(0xffffff), centerData.length);
    const centerColors = new Float32Array(centerData.length * 3);
    for (let i = 0; i < centerData.length; i++) {
        const d = centerData[i];
        _p.set(d.x, d.y, d.z); _s.setScalar(d.s); _q.identity();
        _m.compose(_p, _q, _s); centerMesh.setMatrixAt(i, _m);
        const c = new THREE.Color(d.color);
        centerColors[i * 3] = c.r; centerColors[i * 3 + 1] = c.g; centerColors[i * 3 + 2] = c.b;
    }
    centerMesh.instanceMatrix.needsUpdate = true;
    centerMesh.instanceColor = new THREE.InstancedBufferAttribute(centerColors, 3);
    centerMesh.computeBoundingBox(); centerMesh.computeBoundingSphere();
    group.add(centerMesh);

    return group;
}

// ─── Bushes ─────────────────────────────────────────────────────────────────
let _bushGeo = null;
function getBushGeo() {
    if (!_bushGeo) _bushGeo = new THREE.DodecahedronGeometry(1, 1);
    return _bushGeo;
}

let _bushLeafGeo = null;
function getBushLeafGeo() {
    if (!_bushLeafGeo) _bushLeafGeo = new THREE.IcosahedronGeometry(1, 1);
    return _bushLeafGeo;
}

// Bush material cache — prevents creating a new material per sphere
const _bushMats = new Map();
function getBushMat(hexColor) {
    if (!_bushMats.has(hexColor)) {
        _bushMats.set(hexColor, new THREE.MeshLambertMaterial({ color: hexColor }));
    }
    return _bushMats.get(hexColor);
}

/**
 * Build bush instances for a chunk.
 * Uses InstancedMesh to batch all bush spheres into 2 draw calls (dodeca + icosa).
 */
export function buildBushes(cx, cz, getHeight, getBiomeAt, seed) {
    const rng = new SeededRandom(seed ^ (cx * 91827365) ^ (cz * 54637281));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;

    // Collect all bush sphere transforms + colors, split by geometry type
    const dodecInst = [];  // { x, y, z, sx, sy, sz, rx, ry, rz, r, g, b }
    const icoInst   = [];

    const spacing = 1.5;

    for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += spacing) {
        for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += spacing) {
            const wx = worldX + lx + rng.range(-0.5, 0.5);
            const wz = worldZ + lz + rng.range(-0.5, 0.5);
            const biome = getBiomeAt(wx, wz);
            const bd = BiomeData[biome];
            if (!bd) continue;
            if (!rng.chance(bd.bushDensity)) continue;

            const h = getHeight(wx, wz);
            if (h < 38) continue;

            const bushH = rng.range(0.25, 0.65);
            const bushW = rng.range(0.3, 0.7);

            const baseColor = new THREE.Color(bd.groundColors[1] || bd.groundColors[0]);
            const darkColor = baseColor.clone().multiplyScalar(0.55);
            darkColor.g = Math.min(1, darkColor.g * 1.3);
            const midColor = baseColor.clone();
            midColor.r *= 0.7;
            midColor.g = Math.min(1, midColor.g * 1.15);
            const lightColor = baseColor.clone();
            lightColor.g = Math.min(1, lightColor.g * 1.35 + 0.06);
            lightColor.r *= 0.85;

            const bushColors = [darkColor, midColor, lightColor];

            const clusterCount = rng.int(3, 6);
            for (let c = 0; c < clusterCount; c++) {
                const offsetX = rng.range(-bushW * 0.4, bushW * 0.4);
                const offsetY = rng.range(-bushH * 0.15, bushH * 0.3);
                const offsetZ = rng.range(-bushW * 0.4, bushW * 0.4);
                const subScale = rng.range(0.4, 0.75);
                const color = rng.pick(bushColors);
                const useDodec = rng.chance(0.5);
                const arr = useDodec ? dodecInst : icoInst;
                arr.push({
                    x: wx + offsetX, y: h + bushH * 0.5 + offsetY, z: wz + offsetZ,
                    sx: bushW * subScale, sy: bushH * subScale, sz: bushW * subScale,
                    rx: rng.range(-0.2, 0.2), ry: rng.range(0, Math.PI * 2), rz: rng.range(-0.2, 0.2),
                    r: color.r, g: color.g, b: color.b,
                });
            }

            // Core
            const coreColor = darkColor.clone().multiplyScalar(0.7);
            dodecInst.push({
                x: wx, y: h + bushH * 0.35, z: wz,
                sx: bushW * 0.5, sy: bushH * 0.4, sz: bushW * 0.5,
                rx: 0, ry: 0, rz: 0,
                r: coreColor.r, g: coreColor.g, b: coreColor.b,
            });
        }
    }

    if (dodecInst.length === 0 && icoInst.length === 0) return null;

    const group = new THREE.Group();
    group.name = `bushes_${cx}_${cz}`;
    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3();
    const _e = new THREE.Euler();

    function buildBushBatch(geo, data) {
        if (data.length === 0) return;
        const mat = getBushMat(0x448833); // base color, overridden by instance color
        const mesh = new THREE.InstancedMesh(geo, mat, data.length);
        const colors = new Float32Array(data.length * 3);
        for (let i = 0; i < data.length; i++) {
            const d = data[i];
            _p.set(d.x, d.y, d.z);
            _e.set(d.rx, d.ry, d.rz); _q.setFromEuler(_e);
            _s.set(d.sx, d.sy, d.sz);
            _m.compose(_p, _q, _s);
            mesh.setMatrixAt(i, _m);
            colors[i * 3] = d.r; colors[i * 3 + 1] = d.g; colors[i * 3 + 2] = d.b;
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
        mesh.receiveShadow = true;
        mesh.computeBoundingBox(); mesh.computeBoundingSphere();
        group.add(mesh);
    }

    buildBushBatch(getBushGeo(), dodecInst);
    buildBushBatch(getBushLeafGeo(), icoInst);

    return group;
}

// ─── Ferns & mushrooms (small detail objects) — batched via InstancedMesh ───
let _fernGeo = null;
function getFernGeo() {
    if (!_fernGeo) {
        _fernGeo = new THREE.PlaneGeometry(0.4, 0.3, 1, 1);
    }
    return _fernGeo;
}

let _mushStemGeo = null;
function getMushStemGeo() {
    if (!_mushStemGeo) _mushStemGeo = new THREE.CylinderGeometry(0.02, 0.025, 0.08, 5, 1);
    return _mushStemGeo;
}

let _mushCapGeo = null;
function getMushCapGeo() {
    if (!_mushCapGeo) _mushCapGeo = new THREE.SphereGeometry(0.05, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.6);
    return _mushCapGeo;
}

const _detailMats = new Map();
function getDetailMat(color, doubleSide = false) {
    const key = `${color}_${doubleSide}`;
    if (!_detailMats.has(key)) {
        _detailMats.set(key, new THREE.MeshLambertMaterial({
            color,
            side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        }));
    }
    return _detailMats.get(key);
}

export function buildDetails(cx, cz, getHeight, getBiomeAt, seed) {
    const rng = new SeededRandom(seed ^ (cx * 33333333) ^ (cz * 77777777));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;

    // Collect instance data instead of creating individual meshes
    const fernInst = [];     // { x, y, z, rotY, s }
    const mushStemInst = []; // { x, y, z }
    const mushCapInst = [];  // { x, y, z, s }
    const mossInst = [];     // { x, y, z, sx, sy, sz }

    const spacing = 1.2;

    for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += spacing) {
        for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += spacing) {
            const wx = worldX + lx + rng.range(-0.4, 0.4);
            const wz = worldZ + lz + rng.range(-0.4, 0.4);
            const biome = getBiomeAt(wx, wz);
            const bd = BiomeData[biome];
            if (!bd) continue;

            const h = getHeight(wx, wz);
            if (h < 38) continue;

            if (bd.flowers && bd.flowers.includes('fern') && rng.chance(0.15)) {
                fernInst.push({ x: wx, y: h + 0.12, z: wz, rotY: rng.range(0, Math.PI * 2), s: rng.range(0.6, 1.3) });
            }
            if (bd.flowers && bd.flowers.includes('mushroom') && rng.chance(0.08)) {
                const capS = rng.range(0.7, 1.3);
                mushStemInst.push({ x: wx, y: h + 0.04, z: wz });
                mushCapInst.push({ x: wx, y: h + 0.09, z: wz, s: capS });
            }
            if (bd.flowers && bd.flowers.includes('moss_clump') && rng.chance(0.1)) {
                mossInst.push({ x: wx, y: h + 0.03, z: wz, sx: rng.range(0.1, 0.25), sy: rng.range(0.03, 0.06), sz: rng.range(0.1, 0.25) });
            }
        }
    }

    const total = fernInst.length + mushStemInst.length + mushCapInst.length + mossInst.length;
    if (total === 0) return null;

    const group = new THREE.Group();
    group.name = `details_${cx}_${cz}`;
    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _s = new THREE.Vector3();
    const _e = new THREE.Euler();

    // Ferns — single InstancedMesh
    if (fernInst.length > 0) {
        const mesh = new THREE.InstancedMesh(getFernGeo(), getDetailMat(0x2a6a18, true), fernInst.length);
        for (let i = 0; i < fernInst.length; i++) {
            const d = fernInst[i];
            _p.set(d.x, d.y, d.z);
            _e.set(0, d.rotY, 0); _q.setFromEuler(_e);
            _s.setScalar(d.s);
            _m.compose(_p, _q, _s);
            mesh.setMatrixAt(i, _m);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingBox(); mesh.computeBoundingSphere();
        group.add(mesh);
    }

    // Mushroom stems — single InstancedMesh
    if (mushStemInst.length > 0) {
        const mesh = new THREE.InstancedMesh(getMushStemGeo(), getDetailMat(0xc8a878), mushStemInst.length);
        _q.identity();
        for (let i = 0; i < mushStemInst.length; i++) {
            const d = mushStemInst[i];
            _p.set(d.x, d.y, d.z); _s.set(1, 1, 1);
            _m.compose(_p, _q, _s);
            mesh.setMatrixAt(i, _m);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingBox(); mesh.computeBoundingSphere();
        group.add(mesh);
    }

    // Mushroom caps — single InstancedMesh
    if (mushCapInst.length > 0) {
        const mesh = new THREE.InstancedMesh(getMushCapGeo(), getDetailMat(0xaa4422), mushCapInst.length);
        _q.identity();
        for (let i = 0; i < mushCapInst.length; i++) {
            const d = mushCapInst[i];
            _p.set(d.x, d.y, d.z); _s.setScalar(d.s);
            _m.compose(_p, _q, _s);
            mesh.setMatrixAt(i, _m);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingBox(); mesh.computeBoundingSphere();
        group.add(mesh);
    }

    // Moss clumps — single InstancedMesh
    if (mossInst.length > 0) {
        const mesh = new THREE.InstancedMesh(getBushGeo(), getBushMat(0x3a5a22), mossInst.length);
        _q.identity();
        for (let i = 0; i < mossInst.length; i++) {
            const d = mossInst[i];
            _p.set(d.x, d.y, d.z); _s.set(d.sx, d.sy, d.sz);
            _m.compose(_p, _q, _s);
            mesh.setMatrixAt(i, _m);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingBox(); mesh.computeBoundingSphere();
        group.add(mesh);
    }

    return group;
}


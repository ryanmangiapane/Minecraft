/**
 * Vegetation system — grass blades, flowers, ferns, bushes.
 * Uses InstancedMesh for massive quantities of grass.
 * Flowers and bushes are small geometry groups.
 */
import * as THREE from 'three';
import { SeededRandom, NATURE_CHUNK_SIZE } from './core.js';
import { BiomeData, BiomeType } from './biomes.js';
import { SimplexNoise } from '../noise.js';

// Biomes where grass should not grow (sandy ground)
const NO_GRASS_BIOMES = new Set([
    BiomeType.BEACH,
    BiomeType.HOT_DESERT,
    BiomeType.SNOWY_PEAKS,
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
 * @returns {THREE.InstancedMesh | null}
 */
export function buildGrass(cx, cz, getHeight, getBiomeAt, seed) {
    const rng = new SeededRandom(seed ^ (cx * 73856093) ^ (cz * 19349663));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;

    // Clumping noise — creates natural patches of dense / sparse grass
    const clumpNoise = new SimplexNoise(seed + 999);

    // Collect per‑instance data
    const instances = [];
    const spacing = 0.15;   // tight grid → high density (~11 000 candidates/chunk)

    for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += spacing) {
        for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += spacing) {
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
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.name = `grass_${cx}_${cz}`;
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
 * Returns a THREE.Group with stem + petal meshes, one InstancedMesh per flower type.
 */
export function buildFlowers(cx, cz, getHeight, getBiomeAt, seed) {
    const rng = new SeededRandom(seed ^ (cx * 22695477) ^ (cz * 12345));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;
    const group = new THREE.Group();
    group.name = `flowers_${cx}_${cz}`;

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

            // Stem
            const stem = new THREE.Mesh(getStemGeo(), getFlowerMat(0x3a6a1a));
            stem.position.set(wx, h + stemH * 0.5, wz);
            stem.scale.set(1, stemH, 1);
            group.add(stem);

            // Petals (small sphere)
            const petal = new THREE.Mesh(getPetalGeo(), getFlowerMat(fc.petal));
            petal.position.set(wx, h + stemH + 0.03, wz);
            const petalScale = rng.range(0.7, 1.3);
            petal.scale.set(petalScale, petalScale * 0.6, petalScale);
            group.add(petal);

            // Center dot
            const center = new THREE.Mesh(getPetalGeo(), getFlowerMat(fc.center));
            center.position.set(wx, h + stemH + 0.05, wz);
            center.scale.setScalar(petalScale * 0.35);
            group.add(center);
        }
    }

    return group.children.length > 0 ? group : null;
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

/**
 * Build bush instances for a chunk.
 * Each bush is a cluster of overlapping spheres with varying colors for a leafy look.
 */
export function buildBushes(cx, cz, getHeight, getBiomeAt, seed) {
    const rng = new SeededRandom(seed ^ (cx * 91827365) ^ (cz * 54637281));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;

    const group = new THREE.Group();
    group.name = `bushes_${cx}_${cz}`;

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

            // Pick bush colours from the biome palette — darker / brighter variants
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

            // Multiple overlapping spheres for a natural leafy cluster
            const clusterCount = rng.int(3, 6);
            for (let c = 0; c < clusterCount; c++) {
                const offsetX = rng.range(-bushW * 0.4, bushW * 0.4);
                const offsetY = rng.range(-bushH * 0.15, bushH * 0.3);
                const offsetZ = rng.range(-bushW * 0.4, bushW * 0.4);
                const subScale = rng.range(0.4, 0.75);

                const color = rng.pick(bushColors);
                const mat = new THREE.MeshLambertMaterial({
                    color: color.getHex(),
                    transparent: true,
                    opacity: 0.92,
                });

                // Alternate between dodecahedron and icosahedron for shape variety
                const geo = rng.chance(0.5) ? getBushGeo() : getBushLeafGeo();
                const mesh = new THREE.Mesh(geo, mat);
                mesh.position.set(
                    wx + offsetX,
                    h + bushH * 0.5 + offsetY,
                    wz + offsetZ,
                );
                mesh.scale.set(
                    bushW * subScale,
                    bushH * subScale,
                    bushW * subScale,
                );
                mesh.rotation.set(
                    rng.range(-0.2, 0.2),
                    rng.range(0, Math.PI * 2),
                    rng.range(-0.2, 0.2),
                );
                mesh.receiveShadow = true;
                group.add(mesh);
            }

            // Inner darker core cluster for depth
            const coreMat = new THREE.MeshLambertMaterial({
                color: darkColor.clone().multiplyScalar(0.7).getHex(),
            });
            const core = new THREE.Mesh(getBushGeo(), coreMat);
            core.position.set(wx, h + bushH * 0.35, wz);
            core.scale.set(bushW * 0.5, bushH * 0.4, bushW * 0.5);
            group.add(core);
        }
    }

    return group.children.length > 0 ? group : null;
}

// ─── Ferns & mushrooms (small detail objects) ───────────────────────────────
let _fernGeo = null;
function getFernGeo() {
    if (!_fernGeo) {
        // Simple fern: two crossing planes
        const shape = new THREE.PlaneGeometry(0.4, 0.3, 1, 1);
        _fernGeo = shape;
    }
    return _fernGeo;
}

export function buildDetails(cx, cz, getHeight, getBiomeAt, seed) {
    const rng = new SeededRandom(seed ^ (cx * 33333333) ^ (cz * 77777777));
    const worldX = cx * NATURE_CHUNK_SIZE;
    const worldZ = cz * NATURE_CHUNK_SIZE;
    const group = new THREE.Group();
    group.name = `details_${cx}_${cz}`;

    const fernMat = new THREE.MeshLambertMaterial({
        color: 0x2a6a18,
        side: THREE.DoubleSide,
    });
    const mushMat = new THREE.MeshLambertMaterial({ color: 0xc8a878 });
    const mushCapMat = new THREE.MeshLambertMaterial({ color: 0xaa4422 });

    const mushStem = new THREE.CylinderGeometry(0.02, 0.025, 0.08, 5, 1);
    const mushCap = new THREE.SphereGeometry(0.05, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.6);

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

            // Ferns
            if (bd.flowers && bd.flowers.includes('fern') && rng.chance(0.15)) {
                const fern = new THREE.Mesh(getFernGeo(), fernMat);
                fern.position.set(wx, h + 0.12, wz);
                fern.rotation.y = rng.range(0, Math.PI * 2);
                fern.scale.setScalar(rng.range(0.6, 1.3));
                group.add(fern);
            }

            // Mushrooms
            if (bd.flowers && bd.flowers.includes('mushroom') && rng.chance(0.08)) {
                const stem = new THREE.Mesh(mushStem, mushMat);
                stem.position.set(wx, h + 0.04, wz);
                group.add(stem);
                const cap = new THREE.Mesh(mushCap, mushCapMat);
                cap.position.set(wx, h + 0.09, wz);
                cap.scale.setScalar(rng.range(0.7, 1.3));
                group.add(cap);
            }

            // Moss clumps
            if (bd.flowers && bd.flowers.includes('moss_clump') && rng.chance(0.1)) {
                const moss = new THREE.Mesh(getBushGeo(), new THREE.MeshLambertMaterial({ color: 0x3a5a22 }));
                moss.position.set(wx, h + 0.03, wz);
                moss.scale.set(rng.range(0.1, 0.25), rng.range(0.03, 0.06), rng.range(0.1, 0.25));
                group.add(moss);
            }
        }
    }

    return group.children.length > 0 ? group : null;
}


/**
 * mineableNodes.js — Interactive mineable objects: boulders, ore nodes.
 *
 * Boulders and ore nodes are individual meshes placed on terrain.
 * When mined, they yield resources and shrink / disappear.
 *
 * Dirt digging yields dirt when using a shovel on terrain.
 */
import * as THREE from 'three';
import { SeededRandom, NATURE_CHUNK_SIZE } from './core.js';
import { ResourceType } from '../resources.js';
import { BiomeData } from './biomes.js';

// ─── Constants ───────────────────────────────────────────────────────────────
const BOULDER_SPACING    = 8;      // world-unit spacing for boulder placement grid
const BOULDER_CHANCE     = 0.08;   // probability per grid cell on terrain
const STONE_SPACING      = 3;      // tighter grid for small stones
const STONE_CHANCE       = 0.12;   // probability per grid cell on terrain
const PEBBLE_SPACING     = 2.5;    // grid spacing for tiny pebbles
const PEBBLE_CHANCE      = 0.10;   // base probability per grid cell
const MINE_HITS_ORE      = 3;      // hits to destroy an ore node
const DIRT_DIG_MIN       = 2;
const DIRT_DIG_MAX       = 4;

// Boulder hits by pickaxe tier (WOOD=0, STONE=1, IRON=2, DIAMOND=3, GOLD=4)
const BOULDER_HITS_BY_TIER = [6, 4, 3, 2, 2];
const BOULDER_HITS_DEFAULT = 8; // bare hand / non-pickaxe (shouldn't happen, but safe fallback)

// Stone hits by pickaxe tier
const STONE_HITS_BY_TIER = [3, 2, 1, 1, 1];
const STONE_HITS_DEFAULT = 4;

// Pebble hits by pickaxe tier (always 1–2)
const PEBBLE_HITS_BY_TIER = [2, 1, 1, 1, 1];
const PEBBLE_HITS_DEFAULT = 2;

// ─── Ore tier definitions by depth ────────────────────────────────────────────
const ORE_TIERS = [
    // { minY, maxY, resource, color, chance, minYield, maxYield, name }
    { minY: 30, maxY: 60, resource: ResourceType.STONE,    color: 0x888888, chance: 0.06, minYield: 3, maxYield: 6, name: 'Stone' },
    { minY: 25, maxY: 55, resource: ResourceType.COAL,     color: 0x222222, chance: 0.05, minYield: 2, maxYield: 5, name: 'Coal' },
    { minY: 20, maxY: 50, resource: ResourceType.COPPER,   color: 0xc87533, chance: 0.04, minYield: 2, maxYield: 4, name: 'Copper' },
    { minY: 15, maxY: 40, resource: ResourceType.IRON,     color: 0xd4a76a, chance: 0.035, minYield: 2, maxYield: 3, name: 'Iron' },
    { minY: 10, maxY: 35, resource: ResourceType.SILVER,   color: 0xc0c0c0, chance: 0.025, minYield: 1, maxYield: 3, name: 'Silver' },
    { minY: 8,  maxY: 30, resource: ResourceType.GOLD,     color: 0xffd700, chance: 0.02, minYield: 1, maxYield: 2, name: 'Gold' },
    { minY: 5,  maxY: 25, resource: ResourceType.SAPPHIRE, color: 0x2255cc, chance: 0.015, minYield: 1, maxYield: 2, name: 'Sapphire' },
    { minY: 5,  maxY: 20, resource: ResourceType.RUBY,     color: 0xcc2244, chance: 0.015, minYield: 1, maxYield: 2, name: 'Ruby' },
    { minY: 3,  maxY: 18, resource: ResourceType.EMERALD,  color: 0x22cc55, chance: 0.012, minYield: 1, maxYield: 1, name: 'Emerald' },
    { minY: 1,  maxY: 12, resource: ResourceType.DIAMOND,  color: 0x5de0e6, chance: 0.008, minYield: 1, maxYield: 1, name: 'Diamond' },
    { minY: 1,  maxY: 10, resource: ResourceType.OBSIDIAN, color: 0x1a0a2a, chance: 0.006, minYield: 1, maxYield: 1, name: 'Obsidian' },
];

// ─── Shared materials ─────────────────────────────────────────────────────────
const _boulderMat = new THREE.MeshLambertMaterial({ color: 0x888888, flatShading: true });

function _oreNodeMaterial(color) {
    return new THREE.MeshLambertMaterial({ color, flatShading: true, emissive: color, emissiveIntensity: 0.08 });
}

// ─── Deterministic hash ───────────────────────────────────────────────────────
function _hash(a, b, c) {
    return ((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) >>> 0;
}

// ─── Damage coloring — darken boulder faces to show mining damage ─────────────
/**
 * Apply per-face vertex color damage to a boulder mesh.
 * Deterministically darkens a growing fraction of faces as progress increases.
 * @param {THREE.Mesh} mesh — boulder mesh with vertex color attribute
 * @param {number} progress — 0..1 mining progress
 * @param {number} seedBase — deterministic seed for face selection
 */
function _applyDamageColors(mesh, progress, seedBase) {
    const colorAttr = mesh.geometry.getAttribute('color');
    if (!colorAttr) return;
    const arr = colorAttr.array;
    const vertCount = colorAttr.count;
    const faceCount = Math.floor(vertCount / 3);

    // Simple deterministic RNG for face selection
    let s = (Math.floor(seedBase) * 1103515245 + 12345) & 0x7fffffff;
    function next() { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }

    // Reset all to white (undamaged)
    arr.fill(1.0);

    // Fraction of faces to darken increases with progress
    const darkFraction = Math.min(progress * 1.4, 0.92);

    for (let f = 0; f < faceCount; f++) {
        if (next() < darkFraction) {
            // Dark brownish tone — looks like stress fractures on rock
            const d = 0.18 + next() * 0.14; // base darkness 0.18–0.32
            for (let v = 0; v < 3; v++) {
                const idx = (f * 3 + v) * 3;
                arr[idx]     = d;           // R
                arr[idx + 1] = d * 0.75;    // G — slightly warm
                arr[idx + 2] = d * 0.55;    // B — brownish
            }
        }
    }
    colorAttr.needsUpdate = true;
}

// ─── Disintegration burst particles ───────────────────────────────────────────
function _spawnDisintegration(scene, position, radius, color) {
    const count = 18 + Math.floor(radius * 12);
    const positions = new Float32Array(count * 3);
    const velocities = [];
    for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI - Math.PI / 2;
        const r = radius * (0.3 + Math.random() * 0.7);
        positions[i * 3]     = position.x + r * Math.cos(phi) * Math.cos(theta);
        positions[i * 3 + 1] = position.y + r * Math.sin(phi);
        positions[i * 3 + 2] = position.z + r * Math.cos(phi) * Math.sin(theta);
        velocities.push(
            (Math.random() - 0.5) * 3.5,
            Math.random() * 2.5 + 1.0,
            (Math.random() - 0.5) * 3.5
        );
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) sizes[i] = radius * (0.08 + Math.random() * 0.14);
    geo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    const mat = new THREE.PointsMaterial({
        color,
        size: radius * 0.18,
        sizeAttenuation: true,
        transparent: true,
        opacity: 1.0,
        depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.name = 'boulder_disintegration';
    scene.add(points);

    // Animate over ~0.6s
    const gravity = -9.8;
    let elapsed = 0;
    const duration = 0.6;
    function tick() {
        elapsed += 0.016;
        const posArr = geo.getAttribute('position').array;
        for (let i = 0; i < count; i++) {
            posArr[i * 3]     += velocities[i * 3] * 0.016;
            posArr[i * 3 + 1] += velocities[i * 3 + 1] * 0.016;
            posArr[i * 3 + 2] += velocities[i * 3 + 2] * 0.016;
            velocities[i * 3 + 1] += gravity * 0.016;
        }
        geo.getAttribute('position').needsUpdate = true;
        mat.opacity = Math.max(0, 1 - elapsed / duration);
        if (elapsed < duration) {
            requestAnimationFrame(tick);
        } else {
            scene.remove(points);
            geo.dispose();
            mat.dispose();
        }
    }
    requestAnimationFrame(tick);
}

// ─── Create a deformed boulder mesh ───────────────────────────────────────────
function _makeBoulderMesh(rng, radius) {
    // Use higher detail for larger boulders (matches decorative rock quality)
    const detail = radius > 1.2 ? 2 : 1;
    let geo = new THREE.IcosahedronGeometry(radius, detail);
    const pos = geo.getAttribute('position');
    const arr = pos.array;

    // Axis scaling for overall shape
    const sx = rng.range(0.7, 1.3);
    const sy = rng.range(0.5, 0.85);
    const sz = rng.range(0.7, 1.3);

    // Build a map of unique vertex positions → shared displacement
    // This ensures vertices shared across faces get the same displacement,
    // keeping triangles properly connected (no gaps).
    const vertMap = new Map();

    for (let i = 0; i < arr.length; i += 3) {
        const x = arr[i], y = arr[i + 1], z = arr[i + 2];
        const key = `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;

        let disp;
        if (vertMap.has(key)) {
            disp = vertMap.get(key);
        } else {
            disp = rng.range(-0.10, 0.10) * radius;
            vertMap.set(key, disp);
        }

        const len = Math.sqrt(x * x + y * y + z * z) || 1;
        const nx = x / len, ny = y / len, nz = z / len;
        const r = len + disp;
        arr[i]     = nx * r * sx;
        arr[i + 1] = ny * r * sy;
        arr[i + 2] = nz * r * sz;
    }
    pos.needsUpdate = true;

    // Ensure non-indexed geometry for per-face vertex color damage
    geo = geo.toNonIndexed();
    geo.computeVertexNormals();

    // Add vertex color attribute (all white = full material color shows through)
    const vCount = geo.getAttribute('position').count;
    const colorArr = new Float32Array(vCount * 3);
    colorArr.fill(1.0);
    geo.setAttribute('color', new THREE.BufferAttribute(colorArr, 3));

    const colors = [0x888888, 0x777766, 0x666655, 0x999988, 0x6a6a6a];
    const mat = new THREE.MeshLambertMaterial({ color: rng.pick(colors), flatShading: true, vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    // hitRadius accounts for axis scaling so ray-sphere detection matches the visual shape
    const hitRadius = radius * Math.max(sx, sy, sz) * 1.05;
    return { mesh, hitRadius };
}

// ─── Create a pebble mesh (detail-0 icosahedron for performance) ──────────────
function _makePebbleMesh(rng, radius) {
    let geo = new THREE.IcosahedronGeometry(radius, 0);
    const pos = geo.getAttribute('position');
    const arr = pos.array;

    const sx = rng.range(0.7, 1.3);
    const sy = rng.range(0.45, 0.8);
    const sz = rng.range(0.7, 1.3);

    // Simple per-vertex deformation (no vertex map needed at detail 0)
    for (let i = 0; i < arr.length; i += 3) {
        const x = arr[i], y = arr[i + 1], z = arr[i + 2];
        const len = Math.sqrt(x * x + y * y + z * z) || 1;
        const d = rng.range(-0.08, 0.08) * radius;
        arr[i]     = (x / len * (len + d)) * sx;
        arr[i + 1] = (y / len * (len + d)) * sy;
        arr[i + 2] = (z / len * (len + d)) * sz;
    }
    pos.needsUpdate = true;

    geo = geo.toNonIndexed();
    geo.computeVertexNormals();

    const vCount = geo.getAttribute('position').count;
    const colorArr = new Float32Array(vCount * 3);
    colorArr.fill(1.0);
    geo.setAttribute('color', new THREE.BufferAttribute(colorArr, 3));

    const colors = [0x888888, 0x777766, 0x666655, 0x999988, 0x6a6a6a, 0x7a6a5a];
    const mat = new THREE.MeshLambertMaterial({ color: rng.pick(colors), flatShading: true, vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    const hitRadius = radius * Math.max(sx, sy, sz) * 1.15; // slightly generous for tiny targets
    return { mesh, hitRadius };
}

// ─── Create an ore node mesh — distinct shapes per resource type ───────────────

/**
 * Determine the shape category for a given resource name.
 * - Crystals: emerald, ruby, sapphire, diamond → elongated hexagonal prism clusters
 * - Boulders: coal, obsidian → dark irregular boulders
 * - Ingots: gold, silver → rectangular ingot-like chunks
 * - Default: stone, copper, iron → dodecahedron (generic ore chunk)
 */
function _getOreShapeCategory(name) {
    const lower = (name || '').toLowerCase();
    if (lower === 'emerald' || lower === 'ruby' || lower === 'sapphire' || lower === 'diamond') return 'crystal';
    if (lower === 'coal' || lower === 'obsidian') return 'boulder';
    if (lower === 'gold' || lower === 'silver') return 'ingot';
    return 'chunk';
}

/**
 * Crystal shape — elongated hexagonal prism cluster (2-4 crystals at angles).
 */
function _makeCrystalCluster(rng, baseRadius, color) {
    const group = new THREE.Group();
    const count = rng.int(2, 4);
    const mat = _oreNodeMaterial(color);
    mat.emissiveIntensity = 0.15; // crystals glow slightly more

    for (let i = 0; i < count; i++) {
        // CylinderGeometry(radiusTop, radiusBottom, height, radialSegments)
        const h = baseRadius * rng.range(1.5, 3.0);
        const r = baseRadius * rng.range(0.15, 0.35);
        const geo = new THREE.CylinderGeometry(r * 0.3, r, h, 6);

        // Taper the tip to a point
        const pos = geo.getAttribute('position');
        const arr = pos.array;
        for (let j = 0; j < arr.length; j += 3) {
            if (arr[j + 1] > h * 0.35) {
                const tipFactor = 1 - (arr[j + 1] - h * 0.35) / (h * 0.65);
                arr[j] *= Math.max(0.1, tipFactor);
                arr[j + 2] *= Math.max(0.1, tipFactor);
            }
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();

        const crystal = new THREE.Mesh(geo, mat);
        // Offset each crystal slightly and tilt
        crystal.position.set(
            rng.range(-baseRadius * 0.4, baseRadius * 0.4),
            h * 0.3,
            rng.range(-baseRadius * 0.4, baseRadius * 0.4)
        );
        crystal.rotation.x = rng.range(-0.3, 0.3);
        crystal.rotation.z = rng.range(-0.3, 0.3);
        group.add(crystal);
    }
    return group;
}

/**
 * Coal/obsidian boulder shape — irregular dark icosahedron.
 */
function _makeOreBoulder(rng, radius, color) {
    let geo = new THREE.IcosahedronGeometry(radius, 1);
    const pos = geo.getAttribute('position');
    const arr = pos.array;
    const sx = rng.range(0.7, 1.3);
    const sy = rng.range(0.5, 0.85);
    const sz = rng.range(0.7, 1.3);

    const vertMap = new Map();
    for (let i = 0; i < arr.length; i += 3) {
        const x = arr[i], y = arr[i + 1], z = arr[i + 2];
        const key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
        let disp;
        if (vertMap.has(key)) {
            disp = vertMap.get(key);
        } else {
            disp = rng.range(-0.15, 0.15) * radius;
            vertMap.set(key, disp);
        }
        const len = Math.sqrt(x * x + y * y + z * z) || 1;
        const nx = x / len, ny = y / len, nz = z / len;
        const r = len + disp;
        arr[i]     = nx * r * sx;
        arr[i + 1] = ny * r * sy;
        arr[i + 2] = nz * r * sz;
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    const mat = _oreNodeMaterial(color);
    mat.emissiveIntensity = 0.03; // coal barely glows
    return new THREE.Mesh(geo, mat);
}

/**
 * Gold/silver ingot shape — deformed rectangular box.
 */
function _makeIngotMesh(rng, radius, color) {
    const w = radius * rng.range(0.8, 1.2);
    const h = radius * rng.range(0.4, 0.7);
    const d = radius * rng.range(1.2, 2.0);
    const geo = new THREE.BoxGeometry(w, h, d, 2, 1, 2);
    const pos = geo.getAttribute('position');
    const arr = pos.array;
    // Slight deformation for organic look
    for (let i = 0; i < arr.length; i += 3) {
        arr[i]     += rng.range(-0.03, 0.03) * radius;
        arr[i + 1] += rng.range(-0.02, 0.02) * radius;
        arr[i + 2] += rng.range(-0.03, 0.03) * radius;
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    const mat = _oreNodeMaterial(color);
    mat.emissiveIntensity = 0.1;
    return new THREE.Mesh(geo, mat);
}

function _makeOreNodeMesh(rng, radius, color, name) {
    const category = _getOreShapeCategory(name);

    switch (category) {
        case 'crystal':
            return _makeCrystalCluster(rng, radius, color);
        case 'boulder':
            return _makeOreBoulder(rng, radius, color);
        case 'ingot':
            return _makeIngotMesh(rng, radius, color);
        default: {
            // Generic chunk — dodecahedron with slight deformation
            const geo = new THREE.DodecahedronGeometry(radius, 0);
            const pos = geo.getAttribute('position');
            const arr = pos.array;
            for (let i = 0; i < arr.length; i += 3) {
                arr[i]     += rng.range(-0.06, 0.06) * radius;
                arr[i + 1] += rng.range(-0.06, 0.06) * radius;
                arr[i + 2] += rng.range(-0.06, 0.06) * radius;
            }
            pos.needsUpdate = true;
            geo.computeVertexNormals();
            const mat = _oreNodeMaterial(color);
            return new THREE.Mesh(geo, mat);
        }
    }
}

// ─── MineableNode — tracks an individual node ─────────────────────────────────
export class MineableNode {
    /**
     * @param {'boulder'|'ore'} type
     * @param {THREE.Mesh} mesh
     * @param {number} x  world position
     * @param {number} y
     * @param {number} z
     * @param {number} radius
     * @param {number} maxHits
     * @param {Array<{resource: string, min: number, max: number}>} yields
     */
    constructor(type, mesh, x, y, z, radius, maxHits, yields, hitRadius) {
        this.type = type;
        this.mesh = mesh;
        this.x = x;
        this.y = y;
        this.z = z;
        this.radius = radius;
        this.hitRadius = hitRadius || radius; // detection sphere radius (accounts for axis scaling)
        this.maxHits = maxHits;
        this.hits = 0;
        this.yields = yields;
        this.destroyed = false;
        this._originalColor = mesh.material.color.getHex();
        this._tierApplied = false;  // whether maxHits was adjusted for tool tier
        this._damageSeed = Math.floor(x * 73 + z * 37); // deterministic seed for damage pattern
    }

    /**
     * Apply a mining hit with a given pickaxe tier.
     * On first hit, adjusts maxHits based on the tier.
     * Adds crack overlays at 33% and 66% damage.
     * On destroy, returns final yields.
     * @param {number} tier — ToolTier value (0=wood..4=gold). null = default.
     * @param {THREE.Scene} scene — for disintegration particles
     * @returns {{ yields: Array<{resource,amount}>, destroyed: boolean } | null}
     */
    hitWithTier(tier, scene) {
        if (this.destroyed) return null;

        // Adjust maxHits on first hit based on pickaxe tier (boulders & stones)
        if (!this._tierApplied && tier != null) {
            if (this.type === 'boulder') {
                this.maxHits = (tier >= 0 && tier < BOULDER_HITS_BY_TIER.length)
                    ? BOULDER_HITS_BY_TIER[tier]
                    : BOULDER_HITS_DEFAULT;
                this._tierApplied = true;
            } else if (this.type === 'stone') {
                this.maxHits = (tier >= 0 && tier < STONE_HITS_BY_TIER.length)
                    ? STONE_HITS_BY_TIER[tier]
                    : STONE_HITS_DEFAULT;
                this._tierApplied = true;
            } else if (this.type === 'pebble') {
                this.maxHits = (tier >= 0 && tier < PEBBLE_HITS_BY_TIER.length)
                    ? PEBBLE_HITS_BY_TIER[tier]
                    : PEBBLE_HITS_DEFAULT;
                this._tierApplied = true;
            }
        }

        this.hits++;
        const progress = this.hits / this.maxHits; // 0..1

        // ── Per-face damage coloring ──
        if (this.type === 'boulder' || this.type === 'stone' || this.type === 'pebble') {
            _applyDamageColors(this.mesh, progress, this._damageSeed);
        }

        // ── Shake / flash feedback ──
        // Emissive flash (works even with darkened vertex colors)
        this.mesh.material.emissive = this.mesh.material.emissive || new THREE.Color(0);
        this.mesh.material.emissive.setHex(0xffffff);
        this.mesh.material.emissiveIntensity = 0.6;
        const meshRef = this.mesh;
        const damageProgress = progress;
        setTimeout(() => {
            if (!meshRef.parent) return;
            meshRef.material.emissive.setHex(0x331100);
            meshRef.material.emissiveIntensity = damageProgress * 0.15;
        }, 80);
        // Small random shake
        const shakeAmt = 0.04 + progress * 0.06;
        this.mesh.position.x += (Math.random() - 0.5) * shakeAmt;
        this.mesh.position.z += (Math.random() - 0.5) * shakeAmt;

        // ── Slight shrink per hit ──
        const scale = Math.max(0.3, 1 - progress * 0.35);
        this.mesh.scale.set(scale, scale, scale);

        // ── Destroy check ──
        if (this.hits >= this.maxHits) {
            this.destroyed = true;

            // Spawn disintegration particles
            if (scene) {
                _spawnDisintegration(scene, this.mesh.position, this.radius, this._originalColor);
            }

            // Compute final yields
            const results = [];
            for (const y of this.yields) {
                const amount = y.min + Math.floor(Math.random() * (y.max - y.min + 1));
                if (amount > 0) results.push({ resource: y.resource, amount });
            }
            return results;
        }

        // ── Partial yield on non-destroy hits (30% chance) ──
        if (Math.random() < 0.3) {
            const primary = this.yields[0];
            if (primary) {
                return [{ resource: primary.resource, amount: 1 }];
            }
        }
        return null;
    }

    /** Legacy hit without tier info (for ore nodes). */
    hit() {
        return this.hitWithTier(null, null);
    }

    /** Clean up damage state (no-op for vertex colors, geometry cleaned elsewhere). */
    disposeCracks() {
        // Vertex color damage is part of the geometry — cleaned up on mesh disposal
    }
}

// ─── MineableNodeManager — per-chunk node tracking & interaction ──────────────
export class MineableNodeManager {
    constructor(scene) {
        this.scene = scene;
        this.chunkNodes = new Map(); // "cx,cz" → MineableNode[]
        this._spatialIndex = new Map(); // "bx,by,bz" → MineableNode (block-aligned)
    }

    /**
     * Build mineable boulders for a surface chunk.
     * @param {number} cx chunk X
     * @param {number} cz chunk Z
     * @param {Function} getHeight (wx,wz) → height
     * @param {number} seed
     */
    buildSurfaceBoulders(cx, cz, getHeight, seed) {
        const key = `${cx},${cz}`;
        if (this.chunkNodes.has(key)) return;

        const rng = new SeededRandom(seed ^ (cx * 82723) ^ (cz * 71443));
        const worldX = cx * NATURE_CHUNK_SIZE;
        const worldZ = cz * NATURE_CHUNK_SIZE;
        const nodes = [];

        for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += BOULDER_SPACING) {
            for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += BOULDER_SPACING) {
                if (!rng.chance(BOULDER_CHANCE)) continue;

                const wx = worldX + lx + rng.range(0, BOULDER_SPACING);
                const wz = worldZ + lz + rng.range(0, BOULDER_SPACING);
                const h = getHeight(wx, wz);
                if (h < 39) continue; // skip underwater

                const radius = rng.range(0.6, 1.8);
                const { mesh, hitRadius } = _makeBoulderMesh(rng, radius);
                mesh.position.set(wx, h + radius * 0.25, wz);
                mesh.rotation.set(rng.range(0, 0.3), rng.range(0, Math.PI * 2), rng.range(0, 0.2));
                mesh.name = `boulder_${Math.floor(wx)}_${Math.floor(wz)}`;
                this.scene.add(mesh);

                const node = new MineableNode(
                    'boulder', mesh, wx, h + radius * 0.25, wz, radius,
                    BOULDER_HITS_DEFAULT,
                    [
                        { resource: ResourceType.STONE, min: 6, max: 14 },
                        { resource: ResourceType.FLINT, min: 0, max: 2 },
                    ],
                    hitRadius
                );
                nodes.push(node);
                this._indexNode(node);
            }
        }

        this.chunkNodes.set(key, nodes);
        return nodes.map(n => n.mesh);
    }

    /**
     * Build mineable stones for a surface chunk.
     * @param {number} cx chunk X
     * @param {number} cz chunk Z
     * @param {Function} getHeight (wx,wz) → height
     * @param {Function} getBiomeAt (wx,wz) → biome name
     * @param {number} seed
     */
    buildSurfaceStones(cx, cz, getHeight, getBiomeAt, seed) {
        const key = `stones_${cx},${cz}`;
        if (this.chunkNodes.has(key)) return;

        const rng = new SeededRandom(seed ^ (cx * 59393) ^ (cz * 31337));
        const worldX = cx * NATURE_CHUNK_SIZE;
        const worldZ = cz * NATURE_CHUNK_SIZE;
        const nodes = [];

        for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += STONE_SPACING) {
            for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += STONE_SPACING) {
                const wx = worldX + lx + rng.range(0, STONE_SPACING);
                const wz = worldZ + lz + rng.range(0, STONE_SPACING);

                // Use biome rock density to modulate spawn chance
                const biome = getBiomeAt(wx, wz);
                const bd = BiomeData[biome];
                const biomeChance = bd ? bd.rockDensity : 0.05;
                if (!rng.chance(STONE_CHANCE * biomeChance * 8)) continue;

                const h = getHeight(wx, wz);
                if (h < 39) continue; // skip underwater

                const radius = rng.range(0.2, 0.55);
                const { mesh, hitRadius } = _makeBoulderMesh(rng, radius);
                mesh.position.set(wx, h + radius * 0.15, wz);
                mesh.rotation.set(rng.range(0, 0.5), rng.range(0, Math.PI * 2), rng.range(0, 0.4));
                mesh.name = `stone_${Math.floor(wx)}_${Math.floor(wz)}`;
                this.scene.add(mesh);

                const node = new MineableNode(
                    'stone', mesh, wx, h + radius * 0.15, wz, radius,
                    STONE_HITS_DEFAULT,
                    [
                        { resource: ResourceType.STONE, min: 1, max: 3 },
                    ],
                    hitRadius
                );
                nodes.push(node);
                this._indexNode(node);
            }
        }

        this.chunkNodes.set(key, nodes);
        return nodes.map(n => n.mesh);
    }

    /**
     * Build mineable pebbles for a surface chunk.
     * Uses detail-0 icosahedron for performance with many small rocks.
     * @param {number} cx chunk X
     * @param {number} cz chunk Z
     * @param {Function} getHeight (wx,wz) → height
     * @param {Function} getBiomeAt (wx,wz) → biome name
     * @param {number} seed
     */
    buildSurfacePebbles(cx, cz, getHeight, getBiomeAt, seed) {
        const key = `pebbles_${cx},${cz}`;
        if (this.chunkNodes.has(key)) return;

        const rng = new SeededRandom(seed ^ (cx * 48271) ^ (cz * 16807));
        const worldX = cx * NATURE_CHUNK_SIZE;
        const worldZ = cz * NATURE_CHUNK_SIZE;
        const nodes = [];

        for (let lx = 0; lx < NATURE_CHUNK_SIZE; lx += PEBBLE_SPACING) {
            for (let lz = 0; lz < NATURE_CHUNK_SIZE; lz += PEBBLE_SPACING) {
                const wx = worldX + lx + rng.range(-0.8, 0.8);
                const wz = worldZ + lz + rng.range(-0.8, 0.8);

                const biome = getBiomeAt(wx, wz);
                const bd = BiomeData[biome];
                const biomeChance = bd ? bd.rockDensity : 0.05;
                if (!rng.chance(PEBBLE_CHANCE * biomeChance * 6)) continue;

                const h = getHeight(wx, wz);
                if (h < 39) continue;

                const radius = rng.range(0.08, 0.22);
                const { mesh, hitRadius } = _makePebbleMesh(rng, radius);
                mesh.position.set(wx, h + radius * 0.2, wz);
                mesh.rotation.set(rng.range(0, 0.5), rng.range(0, Math.PI * 2), rng.range(0, 0.5));
                mesh.name = `pebble_${Math.floor(wx)}_${Math.floor(wz)}`;
                this.scene.add(mesh);

                const node = new MineableNode(
                    'pebble', mesh, wx, h + radius * 0.2, wz, radius,
                    PEBBLE_HITS_DEFAULT,
                    [
                        { resource: ResourceType.STONE, min: 1, max: 1 },
                    ],
                    hitRadius
                );
                nodes.push(node);
                this._indexNode(node);
            }
        }

        this.chunkNodes.set(key, nodes);
        return nodes.map(n => n.mesh);
    }

    /**
     * Index a node into the spatial lookup (block-aligned).
     */
    _indexNode(node) {
        const bx = Math.floor(node.x);
        const by = Math.floor(node.y);
        const bz = Math.floor(node.z);
        // Index a volume around the node center sized to the hit radius
        const r = Math.max(1, Math.ceil(node.hitRadius));
        for (let dx = -r; dx <= r; dx++) {
            for (let dy = -r; dy <= r; dy++) {
                for (let dz = -r; dz <= r; dz++) {
                    const key = `${bx + dx},${by + dy},${bz + dz}`;
                    this._spatialIndex.set(key, node);
                }
            }
        }
    }

    /**
     * Remove a node from the spatial index.
     */
    _unindexNode(node) {
        const bx = Math.floor(node.x);
        const by = Math.floor(node.y);
        const bz = Math.floor(node.z);
        const r = Math.max(1, Math.ceil(node.hitRadius));
        for (let dx = -r; dx <= r; dx++) {
            for (let dy = -r; dy <= r; dy++) {
                for (let dz = -r; dz <= r; dz++) {
                    const key = `${bx + dx},${by + dy},${bz + dz}`;
                    if (this._spatialIndex.get(key) === node) {
                        this._spatialIndex.delete(key);
                    }
                }
            }
        }
    }

    /**
     * Find the nearest mineable node to a world position within reach.
     * @returns {MineableNode|null}
     */
    getNodeAt(wx, wy, wz, maxDist = 3) {
        // Check spatial index first
        const bx = Math.floor(wx), by = Math.floor(wy), bz = Math.floor(wz);
        const node = this._spatialIndex.get(`${bx},${by},${bz}`);
        if (node && !node.destroyed) {
            const dx = wx - node.x, dy = wy - node.y, dz = wz - node.z;
            if (Math.sqrt(dx * dx + dy * dy + dz * dz) < node.hitRadius + 1.5) {
                return node;
            }
        }

        // Fallback: brute-force nearby
        let best = null, bestDist = maxDist;
        for (const [, nodes] of this.chunkNodes) {
            for (const n of nodes) {
                if (n.destroyed) continue;
                const dx = wx - n.x, dy = wy - n.y, dz = wz - n.z;
                const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (d < bestDist) {
                    bestDist = d;
                    best = n;
                }
            }
        }
        return best;
    }

    /**
     * Ray-sphere test against visible mineable nodes (boulders / ore).
     * Much more reliable than mesh raycasting on deformed icosahedron geometry.
     * @param {THREE.Vector3} origin
     * @param {THREE.Vector3} direction  (assumed normalised)
     * @param {number} maxDist
     * @returns {{node:MineableNode,x:number,y:number,z:number,hitPoint:THREE.Vector3,radius:number,nodeType:'boulder'|'ore'}|null}
     */
    raycastNode(origin, direction, maxDist = 6) {
        let bestNode = null;
        let bestT = maxDist;

        for (const [, nodes] of this.chunkNodes) {
            for (const n of nodes) {
                if (n.destroyed || !n.mesh || !n.mesh.parent || !n.mesh.visible) continue;

                // Ray-sphere intersection (use hitRadius to match visual extents)
                const lx = n.x - origin.x;
                const ly = n.y - origin.y;
                const lz = n.z - origin.z;
                const hr = n.hitRadius;
                const tca = lx * direction.x + ly * direction.y + lz * direction.z;
                if (tca < -hr) continue;                 // sphere entirely behind ray
                const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
                const r2 = hr * hr;
                if (d2 > r2) continue;                   // ray misses sphere
                const thc = Math.sqrt(r2 - d2);
                let t = tca - thc;                       // near intersection
                if (t < 0) t = tca + thc;                // inside sphere → far intersection
                if (t < 0 || t > bestT) continue;        // behind us or farther than current best
                bestT = t;
                bestNode = n;
            }
        }

        if (!bestNode) return null;

        const hitPoint = new THREE.Vector3(
            origin.x + direction.x * bestT,
            origin.y + direction.y * bestT,
            origin.z + direction.z * bestT,
        );

        return {
            node: bestNode,
            x: bestNode.x,
            y: bestNode.y,
            z: bestNode.z,
            hitPoint,
            radius: bestNode.radius,
            nodeType: bestNode.type,
        };
    }

    /**
     * Mine a node. Returns {mined, yields} object.
     * If the node is destroyed, removes it from the scene with disintegration.
     * @param {MineableNode} node
     * @param {number|null} tier — pickaxe tier for boulder hit scaling
     */
    mineNode(node, tier = null) {
        const yields = node.hitWithTier(tier, this.scene);
        if (node.destroyed) {
            node.disposeCracks();
            this.scene.remove(node.mesh);
            if (node.mesh.geometry) node.mesh.geometry.dispose();
            if (node.mesh.material) node.mesh.material.dispose();
            this._unindexNode(node);
        }
        return { mined: true, yields: yields || [] };
    }

    /**
     * Dig dirt from terrain surface using a shovel.
     * Returns yields if the position is terrain surface, null otherwise.
     */
    digDirt(wx, wy, wz, getHeight) {
        const surfH = getHeight(wx, wz);
        // Must be near the surface
        if (Math.abs(wy - surfH) > 2) return { mined: false };

        const amount = DIRT_DIG_MIN + Math.floor(Math.random() * (DIRT_DIG_MAX - DIRT_DIG_MIN + 1));
        return { mined: true, yields: [{ resource: ResourceType.DIRT, amount }] };
    }

    /**
     * Dispose nodes for a chunk.
     */
    disposeChunk(cx, cz) {
        const key = `${cx},${cz}`;
        const nodes = this.chunkNodes.get(key);
        if (!nodes) return;
        for (const n of nodes) {
            if (!n.destroyed) {
                n.disposeCracks();
                this.scene.remove(n.mesh);
                if (n.mesh.geometry) n.mesh.geometry.dispose();
                if (n.mesh.material) n.mesh.material.dispose();
                this._unindexNode(n);
            }
        }
        this.chunkNodes.delete(key);
    }

    /**
     * Dispose everything.
     */
    disposeAll() {
        for (const [key, nodes] of this.chunkNodes) {
            for (const n of nodes) {
                if (!n.destroyed) {
                    this.scene.remove(n.mesh);
                    if (n.mesh.geometry) n.mesh.geometry.dispose();
                    if (n.mesh.material) n.mesh.material.dispose();
                }
            }
        }
        this.chunkNodes.clear();
        this._spatialIndex.clear();
    }
}

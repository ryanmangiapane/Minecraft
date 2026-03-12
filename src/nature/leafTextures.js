/**
 * Procedural leaf texture generation for realistic tree rendering.
 *
 * Creates Canvas2D textures showing clusters of individually‐drawn leaves
 * (with outlines, veins, colour variation and transparent gaps).
 * Three leaf‐type generators:
 *   • broadleaf — deciduous/tropical trees (oak, maple, birch …)
 *   • needle   — conifers and scale‐leaved trees (spruce, pine, fir …)
 *   • palm     — pinnate palm fronds
 *
 * Also provides:
 *   • Leaf‐card geometry  (3 crossing planes for volume from any angle)
 *   • Leaf‐card material  (MeshStandardMaterial + alphaTest + DoubleSide)
 */
import * as THREE from 'three';

// ─── Caches ─────────────────────────────────────────────────────────────────
const _textureCache = new Map();   // key → CanvasTexture
const _materialCache = new Map();  // key → MeshStandardMaterial

// ─── Simple hash from a string (for deterministic seeded texture drawing) ───
function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
        h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return h >>> 0;
}

// ─── Seeded PRNG for texture drawing (lightweight — only used at gen time) ──
class TexRNG {
    constructor(seed) { this._s = seed >>> 0 || 1; }
    next() { this._s = (this._s * 1664525 + 1013904223) >>> 0; return this._s / 4294967296; }
    range(a, b) { return a + this.next() * (b - a); }
    int(a, b) { return Math.floor(this.range(a, b + 1)); }
    pick(arr) { return arr[this.int(0, arr.length - 1)]; }
}

// ═══════════════════════════════════════════════════════════════════════════
// LEAF CARD GEOMETRY — three crossing planes at 60° intervals
// ═══════════════════════════════════════════════════════════════════════════
let _leafCardGeo = null;

export function getLeafCardGeo() {
    if (_leafCardGeo) return _leafCardGeo;

    const s = 0.5;
    const PLANES = 3;
    const V_PER_PLANE = 6;          // 2 tris × 3 verts
    const total = PLANES * V_PER_PLANE;

    const pos = new Float32Array(total * 3);
    const uv  = new Float32Array(total * 2);
    const nrm = new Float32Array(total * 3);

    for (let p = 0; p < PLANES; p++) {
        const a  = (p / PLANES) * Math.PI;          // 0°, 60°, 120°
        const ca = Math.cos(a), sa = Math.sin(a);
        const nx = -sa, nz = ca;
        const off = p * V_PER_PLANE;

        // Four corners of the plane
        const x0 = -s * ca, z0 = -s * sa;
        const x1 =  s * ca, z1 =  s * sa;

        // Tri 1: bottom‑left → bottom‑right → top‑right
        pos.set([x0, -s, z0,   x1, -s, z1,   x1, s, z1], off * 3);
        // Tri 2: bottom‑left → top‑right → top‑left
        pos.set([x0, -s, z0,   x1, s, z1,    x0, s, z0], (off + 3) * 3);

        // UVs  (same for every plane)
        uv.set([0, 0,  1, 0,  1, 1,   0, 0,  1, 1,  0, 1], off * 2);

        // Normals
        for (let v = 0; v < V_PER_PLANE; v++) {
            nrm[(off + v) * 3]     = nx;
            nrm[(off + v) * 3 + 1] = 0;
            nrm[(off + v) * 3 + 2] = nz;
        }
    }

    _leafCardGeo = new THREE.BufferGeometry();
    _leafCardGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    _leafCardGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    _leafCardGeo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    return _leafCardGeo;
}

// ═══════════════════════════════════════════════════════════════════════════
// LEAF CARD MATERIAL
// ═══════════════════════════════════════════════════════════════════════════
export function getLeafCardMaterial(texture, cacheKey) {
    if (_materialCache.has(cacheKey)) return _materialCache.get(cacheKey);

    const mat = new THREE.MeshStandardMaterial({
        map: texture,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        transparent: false,      // alphaTest handles cutout; no sorting issues
        roughness: 0.78,
        metalness: 0.0,
        depthWrite: true,
        color: 0xffffff,         // white — lets texture colour through untouched
    });

    // ── Cheap subsurface‐scattering (leaf translucency when backlit) ──
    mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <lights_fragment_begin>',
            /* glsl */ `
            #include <lights_fragment_begin>
            // ── leaf translucency ──
            #if NUM_DIR_LIGHTS > 0
                for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
                    vec3 lDir = directionalLights[ i ].direction;
                    float backDot = max( 0.0, -dot( normal, lDir ) );
                    reflectedLight.directDiffuse +=
                        directionalLights[ i ].color * backDot * 0.30 * diffuseColor.rgb;
                }
            #endif
            `
        );
    };

    _materialCache.set(cacheKey, mat);
    return mat;
}

// ═══════════════════════════════════════════════════════════════════════════
// BROADLEAF CLUSTER TEXTURE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Draw a single realistic leaf shape on a 2D canvas.
 * Uses bézier curves for natural outline, plus midrib and side veins.
 */
function _drawLeaf(ctx, cx, cy, angle, len, wid, r, g, b, shade) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    const lr = Math.round(Math.min(255, r * shade));
    const lg = Math.round(Math.min(255, g * shade));
    const lb = Math.round(Math.min(255, b * shade));

    const halfLen = len * 0.5;
    const halfWid = wid * 0.5;

    // ── Leaf outline (bézier tear‑drop shape) ──
    ctx.beginPath();
    ctx.moveTo(0, -halfLen);                                    // tip

    // Right side
    ctx.bezierCurveTo(
         halfWid * 0.35, -halfLen * 0.85,
         halfWid * 0.65, -halfLen * 0.25,
         halfWid,         halfLen * 0.05
    );
    ctx.bezierCurveTo(
         halfWid * 0.70,  halfLen * 0.45,
         halfWid * 0.25,  halfLen * 0.78,
         0,               halfLen           // base
    );

    // Left side (mirror)
    ctx.bezierCurveTo(
        -halfWid * 0.25,  halfLen * 0.78,
        -halfWid * 0.70,  halfLen * 0.45,
        -halfWid,          halfLen * 0.05
    );
    ctx.bezierCurveTo(
        -halfWid * 0.65, -halfLen * 0.25,
        -halfWid * 0.35, -halfLen * 0.85,
         0,              -halfLen            // back to tip
    );
    ctx.closePath();

    // Fill
    ctx.fillStyle = `rgb(${lr},${lg},${lb})`;
    ctx.fill();

    // Slightly darker edge
    ctx.strokeStyle = `rgba(${lr * 0.45 | 0},${lg * 0.55 | 0},${lb * 0.35 | 0},0.50)`;
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // ── Highlight (simulated light on upper half) ──
    const grad = ctx.createLinearGradient(0, -halfLen, 0, halfLen);
    grad.addColorStop(0, `rgba(255,255,230,0.12)`);
    grad.addColorStop(0.5, `rgba(255,255,230,0.0)`);
    grad.addColorStop(1, `rgba(0,0,0,0.06)`);
    ctx.fillStyle = grad;
    ctx.fill();

    // ── Central vein (midrib) ──
    ctx.beginPath();
    ctx.moveTo(0, -halfLen * 0.88);
    ctx.lineTo(0,  halfLen * 0.85);
    ctx.strokeStyle = `rgba(${lr * 0.55 | 0},${lg * 0.65 | 0},${lb * 0.45 | 0},0.55)`;
    ctx.lineWidth = Math.max(0.6, len * 0.025);
    ctx.stroke();

    // ── Side veins ──
    const veinPairs = Math.max(2, Math.round(len * 0.08));
    for (let v = 1; v <= veinPairs; v++) {
        const t = v / (veinPairs + 1);
        const vy = -halfLen + t * len;          // along midrib
        const spread = halfWid * (0.55 + 0.25 * Math.sin(t * Math.PI));

        ctx.strokeStyle = `rgba(${lr * 0.55 | 0},${lg * 0.65 | 0},${lb * 0.45 | 0},0.28)`;
        ctx.lineWidth = 0.5;

        // Right vein
        ctx.beginPath();
        ctx.moveTo(0, vy);
        ctx.quadraticCurveTo(spread * 0.5, vy - len * 0.025, spread * 0.85, vy - len * 0.02);
        ctx.stroke();

        // Left vein
        ctx.beginPath();
        ctx.moveTo(0, vy);
        ctx.quadraticCurveTo(-spread * 0.5, vy - len * 0.025, -spread * 0.85, vy - len * 0.02);
        ctx.stroke();
    }

    ctx.restore();
}

/**
 * Generate a broadleaf cluster texture for a species.
 * Draws 12‑20 overlapping leaves at 3 depth layers (back → mid → front)
 * on a 256×256 transparent canvas.
 *
 * @param {string} speciesKey — used for caching
 * @param {number[]} leafColors — hex palette (3‑4 colours)
 * @returns {THREE.CanvasTexture}
 */
export function createBroadleafTexture(speciesKey, leafColors) {
    const key = 'broad_' + speciesKey;
    if (_textureCache.has(key)) return _textureCache.get(key);

    const SIZE = 256;
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, SIZE, SIZE);

    const rng = new TexRNG(hashString(speciesKey));

    // Convert palette to RGB arrays
    const palette = leafColors.map(hex => {
        const c = new THREE.Color(hex);
        return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
    });

    // Draw in 3 depth layers: back (darker) → mid → front (brighter)
    const layers = [
        { count: [4, 6], shade: [0.55, 0.72], size: [0.75, 0.90] },
        { count: [5, 7], shade: [0.78, 0.95], size: [0.85, 1.05] },
        { count: [4, 7], shade: [0.95, 1.18], size: [0.92, 1.15] },
    ];

    for (const layer of layers) {
        const n = rng.int(layer.count[0], layer.count[1]);
        for (let i = 0; i < n; i++) {
            const cx = SIZE * rng.range(0.10, 0.90);
            const cy = SIZE * rng.range(0.10, 0.90);
            const angle = rng.range(0, Math.PI * 2);
            const baseLen = SIZE * rng.range(0.13, 0.20) * rng.range(layer.size[0], layer.size[1]);
            const baseWid = baseLen * rng.range(0.40, 0.60);
            const shade = rng.range(layer.shade[0], layer.shade[1]);
            const [r, g, b] = rng.pick(palette);

            _drawLeaf(ctx, cx, cy, angle, baseLen, baseWid, r, g, b, shade);
        }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    _textureCache.set(key, tex);
    return tex;
}

// ═══════════════════════════════════════════════════════════════════════════
// NEEDLE / CONIFER CLUSTER TEXTURE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Draw a spray of needles originating from a single point.
 */
function _drawNeedleSpray(ctx, cx, cy, sprayAngle, count, baseLen, r, g, b, rng) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sprayAngle);

    for (let i = 0; i < count; i++) {
        const angle = (i / count - 0.5) * 0.8 + rng.range(-0.12, 0.12);
        const len = baseLen * rng.range(0.65, 1.15);
        const shade = rng.range(0.60, 1.20);

        const lr = Math.min(255, Math.round(r * shade));
        const lg = Math.min(255, Math.round(g * shade));
        const lb = Math.min(255, Math.round(b * shade));

        // Draw each needle as a thin tapered shape
        const tipX = Math.cos(angle) * len;
        const tipY = Math.sin(angle) * len;
        const thick = 1.2 + rng.range(0, 0.8);

        // Tapered needle via a thin triangle
        const nx = -Math.sin(angle) * thick * 0.5;
        const ny =  Math.cos(angle) * thick * 0.5;

        ctx.beginPath();
        ctx.moveTo(nx, ny);
        ctx.lineTo(-nx, -ny);
        ctx.lineTo(tipX, tipY);
        ctx.closePath();

        ctx.fillStyle = `rgb(${lr},${lg},${lb})`;
        ctx.fill();
    }

    ctx.restore();
}

/**
 * Generate a conifer‑needle cluster texture.
 * Draws 6‑10 needle sprays across the canvas.
 *
 * @param {string} speciesKey
 * @param {number[]} leafColors — hex palette
 * @returns {THREE.CanvasTexture}
 */
export function createNeedleTexture(speciesKey, leafColors) {
    const key = 'needle_' + speciesKey;
    if (_textureCache.has(key)) return _textureCache.get(key);

    const SIZE = 256;
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, SIZE, SIZE);

    const rng = new TexRNG(hashString(speciesKey) + 7);

    const palette = leafColors.map(hex => {
        const c = new THREE.Color(hex);
        return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
    });

    const sprayCount = rng.int(7, 12);
    for (let s = 0; s < sprayCount; s++) {
        const cx = SIZE * rng.range(0.12, 0.88);
        const cy = SIZE * rng.range(0.12, 0.88);
        const sprayAngle = rng.range(0, Math.PI * 2);
        const needleCount = rng.int(10, 20);
        const baseLen = SIZE * rng.range(0.08, 0.16);
        const [r, g, b] = rng.pick(palette);

        _drawNeedleSpray(ctx, cx, cy, sprayAngle, needleCount, baseLen, r, g, b, rng);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    _textureCache.set(key, tex);
    return tex;
}

// ═══════════════════════════════════════════════════════════════════════════
// PALM FROND TEXTURE
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Generate a palm‑frond texture — a central rachis with pinnate leaflets.
 * Drawn vertically (bottom‑to‑top) in a 256×256 canvas.
 *
 * @param {string} speciesKey
 * @param {number[]} leafColors
 * @returns {THREE.CanvasTexture}
 */
export function createPalmFrondTexture(speciesKey, leafColors) {
    const key = 'palm_' + speciesKey;
    if (_textureCache.has(key)) return _textureCache.get(key);

    const SIZE = 256;
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, SIZE, SIZE);

    const rng = new TexRNG(hashString(speciesKey) + 13);

    const palette = leafColors.map(hex => {
        const c = new THREE.Color(hex);
        return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
    });

    const midX = SIZE * 0.5;
    const startY = SIZE * 0.92;
    const endY = SIZE * 0.05;
    const rachisLen = startY - endY;

    // ── Draw central rachis ──
    const [rr, rg, rb] = rng.pick(palette);
    ctx.beginPath();
    ctx.moveTo(midX, startY);
    ctx.lineTo(midX, endY);
    ctx.strokeStyle = `rgb(${Math.round(rr * 0.60)},${Math.round(rg * 0.60)},${Math.round(rb * 0.45)})`;
    ctx.lineWidth = 3;
    ctx.stroke();

    // ── Draw leaflets ──
    const leafletCount = rng.int(16, 26);
    for (let i = 0; i < leafletCount; i++) {
        const t = (i + 0.5) / leafletCount;    // 0 → 1 from base to tip
        const y = startY - t * rachisLen;
        const side = i % 2 === 0 ? 1 : -1;

        // Leaflets get shorter towards the tip
        const maxLen = SIZE * 0.38 * (1 - t * 0.65);
        const leafletLen = maxLen * rng.range(0.80, 1.0);
        const leafletWid = SIZE * rng.range(0.015, 0.025);

        const [lr, lg, lb] = rng.pick(palette);
        const shade = rng.range(0.70, 1.15);

        // Each leaflet curves slightly upward (base angle) then droops at tips
        const baseAngle = side * rng.range(0.20, 0.50);
        const tipX = midX + side * leafletLen * Math.cos(baseAngle);
        const tipY = y - leafletLen * Math.sin(Math.abs(baseAngle)) * 0.5;

        // Draw as thin elongated shape
        ctx.beginPath();
        const perpX = -Math.sin(baseAngle) * leafletWid * side;
        const perpY = Math.cos(baseAngle) * leafletWid;

        ctx.moveTo(midX + perpX * 0.3, y + perpY * 0.3);
        ctx.quadraticCurveTo(
            midX + side * leafletLen * 0.5, y - leafletLen * 0.15,
            tipX, tipY
        );
        ctx.quadraticCurveTo(
            midX + side * leafletLen * 0.5, y + leafletLen * 0.05,
            midX - perpX * 0.3, y - perpY * 0.3
        );
        ctx.closePath();

        const clr = Math.min(255, Math.round(lr * shade));
        const clg = Math.min(255, Math.round(lg * shade));
        const clb = Math.min(255, Math.round(lb * shade));
        ctx.fillStyle = `rgb(${clr},${clg},${clb})`;
        ctx.fill();

        // Light center line
        ctx.beginPath();
        ctx.moveTo(midX, y);
        ctx.lineTo(tipX, tipY);
        ctx.strokeStyle = `rgba(${clr * 0.7 | 0},${clg * 0.8 | 0},${clb * 0.6 | 0},0.3)`;
        ctx.lineWidth = 0.5;
        ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    _textureCache.set(key, tex);
    return tex;
}

// ═══════════════════════════════════════════════════════════════════════════
// PUBLIC: Get texture + material for a species
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Return { geo, material } for building leaf cards of a given species.
 *
 * @param {string} speciesKey — e.g. 'oak'
 * @param {string} leafType  — 'broadleaf' | 'needle' | 'palm' | 'scale'
 * @param {number[]} leafColors — species colour palette
 */
export function getLeafAssets(speciesKey, leafType, leafColors) {
    let tex;
    switch (leafType) {
        case 'needle':
        case 'scale':
            tex = createNeedleTexture(speciesKey, leafColors);
            break;
        case 'palm':
            tex = createPalmFrondTexture(speciesKey, leafColors);
            break;
        default: // broadleaf
            tex = createBroadleafTexture(speciesKey, leafColors);
            break;
    }

    const mat = getLeafCardMaterial(tex, speciesKey);
    const geo = getLeafCardGeo();

    return { geo, material: mat };
}

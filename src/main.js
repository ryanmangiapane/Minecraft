/**
 * Main entry point — sets up Three.js scene, sky, lighting, HUD, inventory UI, crafting, and game loop.
 */
import * as THREE from 'three';
import { World } from './world.js';
import { Player } from './player.js';
import { BlockType, BlockData, ItemData, ItemType, getItemName, getItemColor, isPlaceable, isFood, isTool, isArmor, ToolData, SmeltingRecipes, FuelValues, MobXP } from './blocks.js';
import { Inventory, HOTBAR_SIZE, BACKPACK_SIZE, TOTAL_SLOTS, ARMOR_SLOTS } from './inventory.js';
import { CraftingGrid, RECIPES } from './crafting.js';
import { DroppedItemManager } from './entities.js';
import { MobManager } from './mobs.js';
import { getBlockMaterials } from './textures.js';
import { NatureRenderer } from './nature/NatureRenderer.js';

// ——— Scene Setup ———
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setClearColor(0x87CEEB);
renderer.autoClear = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x87CEEB, 70, 160);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 200);

// ——— Lighting ———
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);

const sunLight = new THREE.DirectionalLight(0xfff4e0, 0.9);
sunLight.position.set(50, 100, 30);
scene.add(sunLight);

const hemiLight = new THREE.HemisphereLight(0x87CEEB, 0x5a8f3c, 0.3);
scene.add(hemiLight);

// ——— Sky ———
const skyGeo = new THREE.SphereGeometry(180, 16, 16);
const skyMat = new THREE.ShaderMaterial({
    uniforms: {
        topColor: { value: new THREE.Color(0x4488ff) },
        bottomColor: { value: new THREE.Color(0x87CEEB) },
        offset: { value: 10 },
        exponent: { value: 0.5 },
    },
    vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldPosition = worldPos.xyz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        uniform float offset;
        uniform float exponent;
        varying vec3 vWorldPosition;
        void main() {
            float h = normalize(vWorldPosition + offset).y;
            gl_FragColor = vec4(mix(bottomColor, topColor, max(pow(max(h, 0.0), exponent), 0.0)), 1.0);
        }
    `,
    side: THREE.BackSide,
    depthWrite: false,
});
const sky = new THREE.Mesh(skyGeo, skyMat);
scene.add(sky);

// ——— Sun & Moon ———
const sunGroup = new THREE.Group();
scene.add(sunGroup);

// Sun — glowing yellow disc
const sunGeo = new THREE.CircleGeometry(8, 32);
const sunMat = new THREE.MeshBasicMaterial({
    color: 0xffee55,
    side: THREE.DoubleSide,
    fog: false,
    depthWrite: false,
});
const sunMesh = new THREE.Mesh(sunGeo, sunMat);
sunGroup.add(sunMesh);

// Sun glow (slightly larger, more transparent)
const sunGlowGeo = new THREE.CircleGeometry(14, 32);
const sunGlowMat = new THREE.MeshBasicMaterial({
    color: 0xffdd44,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.25,
    fog: false,
    depthWrite: false,
});
const sunGlowMesh = new THREE.Mesh(sunGlowGeo, sunGlowMat);
sunGroup.add(sunGlowMesh);

// Moon — pale white disc
const moonGeo = new THREE.CircleGeometry(6, 32);
const moonMat = new THREE.MeshBasicMaterial({
    color: 0xddeeff,
    side: THREE.DoubleSide,
    fog: false,
    depthWrite: false,
});
const moonMesh = new THREE.Mesh(moonGeo, moonMat);
sunGroup.add(moonMesh);

// Moon glow
const moonGlowGeo = new THREE.CircleGeometry(10, 32);
const moonGlowMat = new THREE.MeshBasicMaterial({
    color: 0xaabbdd,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.15,
    fog: false,
    depthWrite: false,
});
const moonGlowMesh = new THREE.Mesh(moonGlowGeo, moonGlowMat);
sunGroup.add(moonGlowMesh);

// ——— Inventory & Crafting ———
const inventory = new Inventory();
const craftingGrid = new CraftingGrid(2); // Default 2x2 (player inventory crafting)

// Give starter items
inventory.addItem(BlockType.WOOD, 8);
inventory.addItem(BlockType.DIRT, 16);
inventory.addItem(ItemType.APPLE, 3);
inventory.addItem(BlockType.BED, 1);
inventory.addItem(ItemType.WOODEN_PICKAXE, 1);
inventory.addItem(ItemType.WOODEN_AXE, 1);
inventory.addItem(ItemType.WOODEN_SHOVEL, 1);
inventory.addItem(ItemType.WOODEN_SWORD, 1);
inventory.addItem(BlockType.TORCH, 8);
inventory.addItem(ItemType.WATER_BUCKET, 1);

// ——— World & Player ———
const world = new World(scene, 42);
const player = new Player(camera, world, inventory);
const spawnX = 0.5;
const spawnZ = 0.5;

// ——— Nature Renderer (realistic world) ———
const natureRenderer = new NatureRenderer(scene, 42);

// Hook nature terrain into the world for collision
world.natureRenderer = natureRenderer;
// Hide old micro-terrain rendering
world.microTerrain.group.visible = false;
world.microvoxels.group.visible = false;

// Loading screen DOM references
const loadingScreen = document.getElementById('loading-screen');
const loadingBarFill = document.getElementById('loading-bar-fill');
const loadingStatus  = document.getElementById('loading-status');

let natureReady = false;

natureRenderer.onProgress = (loaded, total) => {
    const pct = Math.round((loaded / total) * 100);
    if (loadingBarFill) loadingBarFill.style.width = pct + '%';
    if (loadingStatus) loadingStatus.textContent =
        `Loading chunks... ${loaded} / ${total}`;
};

natureRenderer.onReady = () => {
    natureReady = true;
    if (loadingStatus) loadingStatus.textContent = 'Done!';
    // Fade out loading screen
    setTimeout(() => {
        if (loadingScreen) loadingScreen.classList.add('hidden');
        setTimeout(() => {
            if (loadingScreen) loadingScreen.style.display = 'none';
        }, 900);
    }, 300);
};

// Start loading nature chunks around spawn
natureRenderer.startInitialLoad(spawnX, spawnZ);

// Use nature terrain for spawn height
const spawnY = natureRenderer.getSpawnHeight(spawnX, spawnZ);
player.position.set(spawnX, spawnY, spawnZ);
player.spawnPoint.set(spawnX, spawnY, spawnZ);
scene.add(player.highlightBox);
scene.add(player.mineBreakOverlay);

// ——— Dropped Items & Mobs ———
const droppedItems = new DroppedItemManager(scene, world);
const mobManager = new MobManager(scene, world);

// ——— Placed Block Visual Manager ———
// The old chunk mesh system is hidden; this renders player-placed blocks as cubes.
class PlacedBlockManager {
    constructor(scene) {
        this.scene = scene;
        this.blocks = new Map(); // "x,y,z" → THREE.Mesh
        this._boxGeo = new THREE.BoxGeometry(1, 1, 1);
        this._matCache = new Map();
    }

    _key(x, y, z) { return `${x},${y},${z}`; }

    _getMats(blockType) {
        if (this._matCache.has(blockType)) return this._matCache.get(blockType);
        const data = BlockData[blockType];
        if (!data) return null;
        // Simple per-face coloured materials — guaranteed to render
        const mats = [
            new THREE.MeshLambertMaterial({ color: data.side }),   // +X
            new THREE.MeshLambertMaterial({ color: data.side }),   // -X
            new THREE.MeshLambertMaterial({ color: data.top }),    // +Y
            new THREE.MeshLambertMaterial({ color: data.bottom }), // -Y
            new THREE.MeshLambertMaterial({ color: data.side }),   // +Z
            new THREE.MeshLambertMaterial({ color: data.side }),   // -Z
        ];
        this._matCache.set(blockType, mats);
        return mats;
    }

    add(x, y, z, blockType) {
        const key = this._key(x, y, z);
        // Remove existing if any
        this.remove(x, y, z);

        const mats = this._getMats(blockType);
        if (!mats) return; // unknown block type

        const mesh = new THREE.Mesh(this._boxGeo, mats);
        mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        this.blocks.set(key, mesh);
    }

    remove(x, y, z) {
        const key = this._key(x, y, z);
        const mesh = this.blocks.get(key);
        if (mesh) {
            this.scene.remove(mesh);
            this.blocks.delete(key);
        }
    }
}

const placedBlockManager = new PlacedBlockManager(scene);

// Wire up player block placement callbacks
player.onBlockPlace = (x, y, z, blockType) => {
    placedBlockManager.add(x, y, z, blockType);
    // Remove grass at the placed block position
    natureRenderer.removeGrassAt(x + 0.5, z + 0.5, 0.7);
};

player.onBlockRemove = (x, y, z) => {
    placedBlockManager.remove(x, y, z);
};

class TorchLightManager {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        this.lights = new Map();
        this.scanTimer = 0;
    }

    update(dt, playerPos) {
        this.scanTimer += dt;
        if (this.scanTimer < 0.35) return;
        this.scanTimer = 0;

        const px = Math.floor(playerPos.x);
        const py = Math.floor(playerPos.y);
        const pz = Math.floor(playerPos.z);
        const radius = 22;
        const vRadius = 14;
        const keep = new Set();

        for (let y = py - vRadius; y <= py + vRadius; y++) {
            if (y < 1 || y >= 127) continue;
            for (let z = pz - radius; z <= pz + radius; z++) {
                for (let x = px - radius; x <= px + radius; x++) {
                    if (this.world.getBlock(x, y, z) !== BlockType.TORCH) continue;
                    const key = `${x},${y},${z}`;
                    keep.add(key);

                    if (!this.lights.has(key)) {
                        const light = new THREE.PointLight(0xffc46b, 1.7, 18, 1.7);
                        light.position.set(x + 0.5, y + 0.7, z + 0.5);
                        this.scene.add(light);
                        this.lights.set(key, light);
                    }
                }
            }
        }

        for (const [key, light] of this.lights) {
            if (!keep.has(key)) {
                this.scene.remove(light);
                this.lights.delete(key);
            }
        }
    }

    getNearestTorchDistance(position) {
        let best = Infinity;
        for (const light of this.lights.values()) {
            const d = light.position.distanceTo(position);
            if (d < best) best = d;
        }
        return best;
    }
}

const torchLights = new TorchLightManager(scene, world);

class SoundManager {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.enabled = true;
        this.lastMobAmbientAt = 0;
    }

    init() {
        if (this.ctx || !this.enabled) return;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) {
            this.enabled = false;
            return;
        }
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.14;
        this.master.connect(this.ctx.destination);
    }

    unlock() {
        this.init();
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    tone({ freq = 440, duration = 0.12, type = 'sine', gain = 0.2, slideTo = null }) {
        if (!this.ctx || !this.master) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (slideTo !== null) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
        }
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(gain, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now);
        osc.stop(now + duration + 0.02);
    }

    noise({ duration = 0.06, gain = 0.08 }) {
        if (!this.ctx || !this.master) return;
        const now = this.ctx.currentTime;
        const buffer = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * duration), this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.6;
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1700;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(gain, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        src.connect(filter);
        filter.connect(g);
        g.connect(this.master);
        src.start(now);
        src.stop(now + duration + 0.01);
    }

    playEat() {
        this.noise({ duration: 0.045, gain: 0.06 });
        this.tone({ freq: 420, slideTo: 300, duration: 0.07, type: 'triangle', gain: 0.05 });
    }

    playMineBreak() {
        this.noise({ duration: 0.05, gain: 0.07 });
        this.tone({ freq: 180, slideTo: 120, duration: 0.05, type: 'square', gain: 0.03 });
    }

    playPlayerHurt() {
        this.tone({ freq: 220, slideTo: 140, duration: 0.13, type: 'sawtooth', gain: 0.08 });
    }

    playMobHurt() {
        this.tone({ freq: 300, slideTo: 170, duration: 0.1, type: 'square', gain: 0.06 });
    }

    playMobAmbient(type = 'pig') {
        if (type === 'pig') {
            this.tone({ freq: 240, slideTo: 180, duration: 0.12, type: 'triangle', gain: 0.05 });
            this.tone({ freq: 310, slideTo: 260, duration: 0.08, type: 'triangle', gain: 0.04 });
        } else if (type === 'zombie') {
            this.tone({ freq: 140, slideTo: 90, duration: 0.18, type: 'sawtooth', gain: 0.05 });
        } else if (type === 'skeleton') {
            this.tone({ freq: 420, slideTo: 380, duration: 0.08, type: 'square', gain: 0.035 });
        } else if (type === 'creeper') {
            this.tone({ freq: 180, slideTo: 140, duration: 0.06, type: 'sine', gain: 0.03 });
        } else if (type === 'cow') {
            this.tone({ freq: 120, slideTo: 160, duration: 0.2, type: 'triangle', gain: 0.05 });
            this.tone({ freq: 95, slideTo: 130, duration: 0.15, type: 'triangle', gain: 0.04 });
        } else if (type === 'chicken') {
            this.tone({ freq: 600, slideTo: 500, duration: 0.06, type: 'square', gain: 0.03 });
            this.tone({ freq: 650, slideTo: 550, duration: 0.04, type: 'square', gain: 0.025 });
        } else if (type === 'spider') {
            this.noise({ duration: 0.08, gain: 0.04 });
        }
    }
}

const sound = new SoundManager();
document.addEventListener('pointerdown', () => sound.unlock(), { once: true });
document.addEventListener('keydown', () => sound.unlock(), { once: true });

// ——— Day/Night Cycle ———
const DAY_LENGTH = 600; // seconds for a full day cycle
let timeOfDay = 0.35; // 0-1, 0.0 and 1.0 = midnight, 0.5 = noon
let sleeping = false;
let sleepTimer = 0;
let bedRespawnPoint = null;

// ——— First-Person Held Item ———
// Separate scene so the held item renders on top of the world (no z-fighting/clipping)
const handScene = new THREE.Scene();
const handCamera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 10);
handScene.add(new THREE.AmbientLight(0xffffff, 0.7));
const handDirLight = new THREE.DirectionalLight(0xfff4e0, 0.8);
handDirLight.position.set(1, 2, 1);
handScene.add(handDirLight);

// Container that we position relative to the hand camera
const handItemGroup = new THREE.Group();
handScene.add(handItemGroup);

// Swing animation state
let swingAngle = 0;
let swingActive = false;
let swingTimer = 0;
const SWING_DURATION = 0.25; // seconds
let eatAnimTimer = 0;
const EAT_ANIM_DURATION = 0.35;

let currentHandItemId = -1; // track what's been built

// Tool shape categories
const PICKAXE_IDS = new Set([ItemType.WOODEN_PICKAXE, ItemType.STONE_PICKAXE, ItemType.IRON_PICKAXE, ItemType.DIAMOND_PICKAXE, ItemType.GOLD_PICKAXE]);
const AXE_IDS = new Set([ItemType.WOODEN_AXE, ItemType.STONE_AXE, ItemType.IRON_AXE, ItemType.DIAMOND_AXE, ItemType.GOLD_AXE]);
const SWORD_IDS = new Set([ItemType.WOODEN_SWORD, ItemType.STONE_SWORD, ItemType.IRON_SWORD, ItemType.DIAMOND_SWORD, ItemType.GOLD_SWORD]);
const SHOVEL_IDS = new Set([ItemType.WOODEN_SHOVEL, ItemType.STONE_SHOVEL, ItemType.IRON_SHOVEL, ItemType.DIAMOND_SHOVEL, ItemType.GOLD_SHOVEL]);

function getToolHeadColor(itemId) {
    return getItemColor(itemId);
}

const STICK_COLOR = 0x9c7c4e;

/**
 * Build a 3D mesh for a pickaxe shape (handle + T-head)
 */
function buildPickaxeMesh(headColor) {
    const group = new THREE.Group();

    // Handle (stick)
    const handleGeo = new THREE.BoxGeometry(0.04, 0.38, 0.04);
    const handleMat = new THREE.MeshLambertMaterial({ color: STICK_COLOR });
    const handle = new THREE.Mesh(handleGeo, handleMat);
    handle.position.set(0, 0, 0);
    group.add(handle);

    // Head (the horizontal T-bar)
    const headGeo = new THREE.BoxGeometry(0.28, 0.06, 0.04);
    const headMat = new THREE.MeshLambertMaterial({ color: headColor });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.set(0, 0.22, 0);
    group.add(head);

    // Pointed tips (left and right)
    const tipGeo = new THREE.BoxGeometry(0.04, 0.08, 0.04);
    const tipL = new THREE.Mesh(tipGeo, headMat);
    tipL.position.set(-0.12, 0.16, 0);
    group.add(tipL);
    const tipR = new THREE.Mesh(tipGeo, headMat);
    tipR.position.set(0.12, 0.16, 0);
    group.add(tipR);

    return group;
}

/**
 * Build a 3D mesh for an axe shape (handle + L-head)
 */
function buildAxeMesh(headColor) {
    const group = new THREE.Group();

    // Handle
    const handleGeo = new THREE.BoxGeometry(0.04, 0.38, 0.04);
    const handleMat = new THREE.MeshLambertMaterial({ color: STICK_COLOR });
    const handle = new THREE.Mesh(handleGeo, handleMat);
    group.add(handle);

    // Axe head (thick square blade on one side)
    const headGeo = new THREE.BoxGeometry(0.16, 0.18, 0.05);
    const headMat = new THREE.MeshLambertMaterial({ color: headColor });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.set(0.10, 0.14, 0);
    group.add(head);

    // Blade edge highlight
    const edgeGeo = new THREE.BoxGeometry(0.03, 0.20, 0.055);
    const edgeMat = new THREE.MeshLambertMaterial({ color: headColor });
    const edge = new THREE.Mesh(edgeGeo, edgeMat);
    edge.position.set(0.20, 0.14, 0);
    group.add(edge);

    return group;
}

/**
 * Build a 3D mesh for a sword (handle + thin blade)
 */
function buildSwordMesh(bladeColor) {
    const group = new THREE.Group();

    // Handle
    const handleGeo = new THREE.BoxGeometry(0.04, 0.14, 0.04);
    const handleMat = new THREE.MeshLambertMaterial({ color: STICK_COLOR });
    const handle = new THREE.Mesh(handleGeo, handleMat);
    handle.position.set(0, -0.07, 0);
    group.add(handle);

    // Guard (crossbar)
    const guardGeo = new THREE.BoxGeometry(0.12, 0.03, 0.05);
    const guardMat = new THREE.MeshLambertMaterial({ color: 0x555555 });
    const guard = new THREE.Mesh(guardGeo, guardMat);
    guard.position.set(0, 0.01, 0);
    group.add(guard);

    // Blade
    const bladeGeo = new THREE.BoxGeometry(0.05, 0.32, 0.02);
    const bladeMat = new THREE.MeshLambertMaterial({ color: bladeColor });
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(0, 0.18, 0);
    group.add(blade);

    // Tip
    const tipGeo = new THREE.BoxGeometry(0.03, 0.05, 0.02);
    const tip = new THREE.Mesh(tipGeo, bladeMat);
    tip.position.set(0, 0.365, 0);
    group.add(tip);

    return group;
}

/**
 * Build a 3D mesh for a shovel (handle + flat head)
 */
function buildShovelMesh(headColor) {
    const group = new THREE.Group();

    // Handle
    const handleGeo = new THREE.BoxGeometry(0.04, 0.38, 0.04);
    const handleMat = new THREE.MeshLambertMaterial({ color: STICK_COLOR });
    const handle = new THREE.Mesh(handleGeo, handleMat);
    group.add(handle);

    // Shovel head (rounded-ish rectangle)
    const headGeo = new THREE.BoxGeometry(0.10, 0.14, 0.02);
    const headMat = new THREE.MeshLambertMaterial({ color: headColor });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.set(0, 0.26, 0);
    group.add(head);

    return group;
}

/**
 * Build a flat item mesh for small items (food, ingots, coal, sticks, etc.)
 */
function buildFlatItemMesh(color) {
    const geo = new THREE.BoxGeometry(0.14, 0.14, 0.03);
    const mat = new THREE.MeshLambertMaterial({ color });
    return new THREE.Mesh(geo, mat);
}

/**
 * Build a 3D block item mesh (for placeable blocks held in hand)
 */
function buildBlockMesh(id) {
    const data = BlockData[id];
    if (!data) return null;

    const geo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    // Per-face colors: top, bottom, right, left, front, back (use side for sides)
    const mats = [
        new THREE.MeshLambertMaterial({ color: data.side }),   // right
        new THREE.MeshLambertMaterial({ color: data.side }),   // left
        new THREE.MeshLambertMaterial({ color: data.top }),    // top
        new THREE.MeshLambertMaterial({ color: data.bottom }), // bottom
        new THREE.MeshLambertMaterial({ color: data.side }),   // front
        new THREE.MeshLambertMaterial({ color: data.side }),   // back
    ];
    return new THREE.Mesh(geo, mats);
}

function buildTorchMesh() {
    const group = new THREE.Group();

    const stickGeo = new THREE.BoxGeometry(0.045, 0.24, 0.045);
    const stickMat = new THREE.MeshLambertMaterial({ color: 0x7d5a33 });
    const stick = new THREE.Mesh(stickGeo, stickMat);
    stick.position.set(0, 0.0, 0);
    group.add(stick);

    const headGeo = new THREE.BoxGeometry(0.085, 0.06, 0.085);
    const headMat = new THREE.MeshLambertMaterial({
        color: 0xffb26b,
        emissive: 0xff7a1a,
        emissiveIntensity: 0.8,
    });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.set(0, 0.14, 0);
    group.add(head);

    return group;
}

/**
 * Build the correct mesh for any item ID
 */
function buildHandItemMesh(itemId) {
    if (itemId === null || itemId === undefined) return null;

    const headColor = getToolHeadColor(itemId);

    if (PICKAXE_IDS.has(itemId)) return buildPickaxeMesh(headColor);
    if (AXE_IDS.has(itemId)) return buildAxeMesh(headColor);
    if (SWORD_IDS.has(itemId)) return buildSwordMesh(headColor);
    if (SHOVEL_IDS.has(itemId)) return buildShovelMesh(headColor);

    if (itemId === BlockType.TORCH) return buildTorchMesh();

    // Placeable blocks — render as a small 3D block
    if (isPlaceable(itemId)) return buildBlockMesh(itemId);

    // Other items (food, coal, ingots, etc.) — flat icon
    return buildFlatItemMesh(getItemColor(itemId));
}

/**
 * Update the held item mesh based on the selected hotbar slot.
 */
function updateHandItem() {
    const held = inventory.getHeldItem();
    const id = held ? held.id : null;

    if (id === currentHandItemId) return;
    currentHandItemId = id;

    // Clear old children
    while (handItemGroup.children.length > 0) {
        handItemGroup.remove(handItemGroup.children[0]);
    }

    if (id === null) return;

    const mesh = buildHandItemMesh(id);
    if (!mesh) return;

    handItemGroup.add(mesh);
}

/**
 * Trigger swing animation (called on mining/attacking)
 */
function triggerSwing() {
    if (!swingActive) {
        swingActive = true;
        swingTimer = 0;
    }
}

/**
 * Update the hand item position and animation each frame.
 */
function updateHandTransform(dt) {
    // Base position: lower-right of screen, slightly forward
    const basePos = new THREE.Vector3(0.38, -0.32, -0.55);

    // Bob based on player movement
    const isMoving = player.keys.forward || player.keys.backward || player.keys.left || player.keys.right;
    let bobX = 0, bobY = 0;
    if (isMoving && !player.dead && !player.inventoryOpen) {
        const t = performance.now() / 1000;
        bobX = Math.sin(t * 8) * 0.012;
        bobY = Math.abs(Math.sin(t * 8)) * 0.015;
    }

    // Swing animation
    if (swingActive) {
        swingTimer += dt;
        const progress = swingTimer / SWING_DURATION;
        if (progress >= 1) {
            swingActive = false;
            swingAngle = 0;
        } else {
            // Swing down and back with a smooth curve
            swingAngle = Math.sin(progress * Math.PI) * 0.8;
        }
    }

    // Eating animation (bring item to mouth repeatedly)
    let eatYOffset = 0;
    let eatRot = 0;
    if (eatAnimTimer > 0) {
        eatAnimTimer = Math.max(0, eatAnimTimer - dt);
        const p = 1 - (eatAnimTimer / EAT_ANIM_DURATION);
        eatYOffset = -Math.abs(Math.sin(p * Math.PI * 3.2)) * 0.04;
        eatRot = Math.sin(p * Math.PI * 3.2) * 0.22;
    }

    handItemGroup.position.set(
        basePos.x + bobX,
        basePos.y + bobY + eatYOffset,
        basePos.z
    );

    // Rotation: tilt item, apply swing
    handItemGroup.rotation.set(0, 0, 0);
    handItemGroup.rotateX(-0.3);       // slight upward tilt
    handItemGroup.rotateY(-0.2);       // face slightly towards center
    handItemGroup.rotateZ(0.1);        // natural hand angle
    handItemGroup.rotateX(-swingAngle); // swing animation
    handItemGroup.rotateZ(eatRot);
    handItemGroup.rotateX(-eatRot * 0.6);

    // Hide when inventory is open or dead
    handItemGroup.visible = !player.inventoryOpen && !player.dead && currentHandItemId !== null;
}

// ——— DOM Elements ———
const hudEl = document.getElementById('hud');
const debugEl = document.getElementById('debug');
const invScreen = document.getElementById('inventory-screen');
const invTitle = document.getElementById('inv-title');
const craftAreaEl = document.getElementById('craft-area');
const craftGridEl = document.getElementById('craft-grid');
const craftResultEl = document.getElementById('craft-result');
const furnaceAreaEl = document.getElementById('furnace-area');
const furnaceInputEl = document.getElementById('furnace-input');
const furnaceFuelEl = document.getElementById('furnace-fuel');
const furnaceOutputEl = document.getElementById('furnace-output');
const furnaceProgressFillEl = document.getElementById('furnace-progress-fill');
const furnaceFireFillEl = document.getElementById('furnace-fire-fill');
const backpackGridEl = document.getElementById('backpack-grid');
const invHotbarGridEl = document.getElementById('inv-hotbar-grid');
const tooltipEl = document.getElementById('tooltip');
const cursorItemEl = document.getElementById('cursor-item');
const overlay = document.getElementById('overlay');
const healthBarEl = document.getElementById('health-bar');
const hungerBarEl = document.getElementById('hunger-bar');
const damageFlashEl = document.getElementById('damage-flash');
const burnOverlayEl = document.getElementById('burn-overlay');
const deathScreen = document.getElementById('death-screen');
const respawnBtn = document.getElementById('respawn-btn');
const mineProgressBar = document.getElementById('mine-progress-bar');
const mineProgressFill = document.getElementById('mine-progress-fill');
const waterOverlay = document.getElementById('water-overlay');
const caveOverlay = document.getElementById('cave-overlay');
const recipeBookBtn = document.getElementById('recipe-book-btn');
const recipeBookEl = document.getElementById('recipe-book');
const recipeListEl = document.getElementById('recipe-list');
const recipeSearchEl = document.getElementById('recipe-search');

const statusToastEl = document.createElement('div');
statusToastEl.style.position = 'fixed';
statusToastEl.style.left = '50%';
statusToastEl.style.bottom = '84px';
statusToastEl.style.transform = 'translateX(-50%)';
statusToastEl.style.padding = '8px 12px';
statusToastEl.style.background = 'rgba(0,0,0,0.72)';
statusToastEl.style.border = '1px solid rgba(255,255,255,0.25)';
statusToastEl.style.borderRadius = '6px';
statusToastEl.style.color = '#fff';
statusToastEl.style.fontSize = '13px';
statusToastEl.style.textShadow = '1px 1px 0 #000';
statusToastEl.style.pointerEvents = 'none';
statusToastEl.style.zIndex = '35';
statusToastEl.style.opacity = '0';
statusToastEl.style.transition = 'opacity 140ms ease';
document.body.appendChild(statusToastEl);

let statusToastTimer = null;
function showStatusToast(message, duration = 1600) {
    statusToastEl.textContent = message;
    statusToastEl.style.opacity = '1';
    if (statusToastTimer) clearTimeout(statusToastTimer);
    statusToastTimer = setTimeout(() => {
        statusToastEl.style.opacity = '0';
    }, duration);
}

// ——— Cursor item (for drag & drop in inventory) ———
let cursorItem = null; // { id, count } or null
let isDragging = false;       // true while mouse is held during inventory interaction
let dragButton = -1;          // which mouse button started the drag
let dragVisited = new Set();  // slot keys visited during this drag
let dragStartItem = null;     // snapshot of cursor item when drag started
let furnaceOpen = false;

const FURNACE_SMELT_TIME = 5.0;
const FURNACE_RECIPES = SmeltingRecipes;
const FURNACE_FUELS = FuelValues;

const furnaceState = {
    input: null,
    fuel: null,
    output: null,
    burnTime: 0,
    burnTotal: 0,
    progress: 0,
};

function cloneStack(stack) {
    return stack ? { id: stack.id, count: stack.count } : null;
}

function getSmeltResult(inputId) {
    const resultId = FURNACE_RECIPES[inputId];
    if (resultId == null) return null;
    return { id: resultId, count: 1 };
}

function canSmeltCurrent() {
    if (!furnaceState.input) return false;
    const result = getSmeltResult(furnaceState.input.id);
    if (!result) return false;
    if (!furnaceState.output) return true;
    return furnaceState.output.id === result.id && furnaceState.output.count < 64;
}

function consumeFuelForFurnace() {
    if (!furnaceState.fuel) return false;
    const fuelTime = FURNACE_FUELS[furnaceState.fuel.id];
    if (!fuelTime) return false;

    furnaceState.fuel.count--;
    if (furnaceState.fuel.count <= 0) furnaceState.fuel = null;
    furnaceState.burnTime = fuelTime;
    furnaceState.burnTotal = fuelTime;
    return true;
}

function updateFurnace(dt) {
    if (furnaceState.burnTime > 0) {
        furnaceState.burnTime = Math.max(0, furnaceState.burnTime - dt);
    }

    if (canSmeltCurrent() && furnaceState.burnTime <= 0) {
        consumeFuelForFurnace();
    }

    if (canSmeltCurrent() && furnaceState.burnTime > 0) {
        furnaceState.progress += dt;
        if (furnaceState.progress >= FURNACE_SMELT_TIME) {
            furnaceState.progress -= FURNACE_SMELT_TIME;
            const result = getSmeltResult(furnaceState.input.id);

            furnaceState.input.count--;
            if (furnaceState.input.count <= 0) furnaceState.input = null;

            if (!furnaceState.output) {
                furnaceState.output = { id: result.id, count: result.count };
            } else {
                furnaceState.output.count = Math.min(64, furnaceState.output.count + result.count);
            }
        }
    } else {
        furnaceState.progress = 0;
    }

    if (furnaceOpen) renderFurnaceUI();
}

function renderStackInFurnaceSlot(el, stack) {
    el.innerHTML = '';
    if (!stack) return;
    el.appendChild(makeItemIcon(stack.id));
    if (stack.count > 1) {
        const cnt = document.createElement('div');
        cnt.className = 'inv-count';
        cnt.textContent = stack.count;
        el.appendChild(cnt);
    }
}

function renderFurnaceUI() {
    renderStackInFurnaceSlot(furnaceInputEl, furnaceState.input);
    renderStackInFurnaceSlot(furnaceFuelEl, furnaceState.fuel);
    renderStackInFurnaceSlot(furnaceOutputEl, furnaceState.output);

    const p = Math.max(0, Math.min(1, furnaceState.progress / FURNACE_SMELT_TIME));
    furnaceProgressFillEl.style.width = `${(p * 100).toFixed(1)}%`;

    const fire = furnaceState.burnTotal > 0 ? Math.max(0, Math.min(1, furnaceState.burnTime / furnaceState.burnTotal)) : 0;
    furnaceFireFillEl.style.height = `${(fire * 100).toFixed(1)}%`;
}

function interactStackWithCursor(slotRef, isOutput = false) {
    const slot = slotRef;

    if (isOutput) {
        if (!slot) return;
        if (!cursorItem) {
            cursorItem = cloneStack(slot);
            slotRef.count = 0;
            return null;
        }
        if (cursorItem.id === slot.id && cursorItem.count < 64) {
            const add = Math.min(64 - cursorItem.count, slot.count);
            cursorItem.count += add;
            slot.count -= add;
            if (slot.count <= 0) return null;
            return slot;
        }
        return slot;
    }

    if (!cursorItem && slot) {
        cursorItem = cloneStack(slot);
        return null;
    }

    if (cursorItem && !slot) {
        const placed = cloneStack(cursorItem);
        cursorItem = null;
        return placed;
    }

    if (cursorItem && slot) {
        if (cursorItem.id === slot.id && slot.count < 64) {
            const add = Math.min(64 - slot.count, cursorItem.count);
            slot.count += add;
            cursorItem.count -= add;
            if (cursorItem.count <= 0) cursorItem = null;
            return slot;
        }

        const temp = cloneStack(slot);
        const newSlot = cloneStack(cursorItem);
        cursorItem = temp;
        return newSlot;
    }

    return slot;
}

function handleFurnaceSlotClick(slotName) {
    if (slotName === 'input') {
        furnaceState.input = interactStackWithCursor(furnaceState.input, false);
    } else if (slotName === 'fuel') {
        furnaceState.fuel = interactStackWithCursor(furnaceState.fuel, false);
    } else if (slotName === 'output') {
        furnaceState.output = interactStackWithCursor(furnaceState.output, true);
    }
    updateCursorDisplay();
    renderFurnaceUI();
}

function colorHex(c) {
    return '#' + c.toString(16).padStart(6, '0');
}

function makeTexturedFlatIcon(blockId, size) {
    const sz = size || 28;
    const mats = getBlockMaterials(blockId);
    const topMat = mats?.[2] || mats?.[0];
    const source = topMat?.map?.image;
    if (!source) return null;

    const canvas = document.createElement('canvas');
    canvas.width = sz;
    canvas.height = sz;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, 0, 0, sz, sz);

    const div = document.createElement('div');
    div.className = 'item-icon';
    div.style.width = `${sz}px`;
    div.style.height = `${sz}px`;
    div.style.imageRendering = 'pixelated';
    div.style.border = '1px solid rgba(0,0,0,0.45)';
    div.style.background = '#222';
    div.appendChild(canvas);
    return div;
}

function makeItemIcon(id, size) {
    const sz = size || 28;

    if (Number(id) === BlockType.TORCH) {
        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('width', String(sz));
        svg.setAttribute('height', String(sz));
        svg.setAttribute('viewBox', '0 0 32 32');
        svg.style.display = 'block';
        svg.style.imageRendering = 'pixelated';

        const add = (tag, attrs) => {
            const el = document.createElementNS(svgNS, tag);
            for (const k in attrs) el.setAttribute(k, attrs[k]);
            svg.appendChild(el);
            return el;
        };

        add('rect', { x: '14', y: '11', width: '4', height: '16', rx: '1', fill: '#7d5a33', stroke: '#5b3f21', 'stroke-width': '0.8' });
        add('rect', { x: '13', y: '6', width: '6', height: '7', rx: '1', fill: '#ffb26b', stroke: '#b15f1f', 'stroke-width': '0.8' });
        add('ellipse', { cx: '16', cy: '6', rx: '4.5', ry: '3', fill: '#ffd68a', opacity: '0.7' });

        const div = document.createElement('div');
        div.className = 'item-icon';
        div.style.background = 'none';
        div.appendChild(svg);
        return div;
    }

    if (Number(id) === BlockType.BED) {
        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('width', String(sz));
        svg.setAttribute('height', String(sz));
        svg.setAttribute('viewBox', '0 0 32 32');
        svg.style.display = 'block';
        svg.style.imageRendering = 'pixelated';

        const add = (tag, attrs) => {
            const el = document.createElementNS(svgNS, tag);
            for (const k in attrs) el.setAttribute(k, attrs[k]);
            svg.appendChild(el);
            return el;
        };

        add('rect', { x: '4', y: '13', width: '24', height: '11', rx: '2', fill: '#b98558', stroke: '#6b4c2a', 'stroke-width': '1' });
        add('rect', { x: '4', y: '9', width: '16', height: '7', rx: '1.5', fill: '#b02828', stroke: '#7a1a1a', 'stroke-width': '0.8' });
        add('rect', { x: '20', y: '9', width: '8', height: '7', rx: '1.5', fill: '#f0f0e8', stroke: '#c0c0b0', 'stroke-width': '0.8' });
        add('rect', { x: '6', y: '24', width: '2', height: '4', fill: '#6b4c2a' });
        add('rect', { x: '24', y: '24', width: '2', height: '4', fill: '#6b4c2a' });

        const div = document.createElement('div');
        div.className = 'item-icon';
        div.style.background = 'none';
        div.appendChild(svg);
        return div;
    }

    if (isPlaceable(id)) {
        const textured = makeTexturedFlatIcon(id, sz);
        if (textured) return textured;
    }

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', String(sz));
    svg.setAttribute('height', String(sz));
    svg.setAttribute('viewBox', '0 0 32 32');
    svg.style.display = 'block';
    svg.style.imageRendering = 'pixelated';

    function add(tag, attrs) {
        const el = document.createElementNS(svgNS, tag);
        for (const k in attrs) el.setAttribute(k, attrs[k]);
        svg.appendChild(el);
        return el;
    }

    // Darken / lighten helpers
    function shade(hex, amt) {
        let c = typeof hex === 'number' ? hex : parseInt(hex.replace('#',''), 16);
        let r = Math.min(255, Math.max(0, ((c >> 16) & 0xff) + amt));
        let g = Math.min(255, Math.max(0, ((c >> 8) & 0xff) + amt));
        let b = Math.min(255, Math.max(0, (c & 0xff) + amt));
        return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
    }

    // ——— Block items: isometric 3D block ———
    if (isPlaceable(id)) {
        const bd = BlockData[id];
        const topC = colorHex(bd.top);
        const sideC = colorHex(bd.side);
        const darkSide = shade(sideC, -35);
        // Top face (parallelogram)
        add('polygon', { points: '16,4 28,10 16,16 4,10', fill: topC });
        add('polygon', { points: '16,4 28,10 16,16 4,10', fill: 'rgba(255,255,255,0.12)' });
        // Left face
        add('polygon', { points: '4,10 16,16 16,28 4,22', fill: sideC });
        // Right face (darker)
        add('polygon', { points: '16,16 28,10 28,22 16,28', fill: darkSide });
        // Outlines
        add('polygon', { points: '16,4 28,10 28,22 16,28 4,22 4,10', fill: 'none', stroke: '#222', 'stroke-width': '0.6' });
        add('line', { x1: '16', y1: '16', x2: '16', y2: '28', stroke: '#222', 'stroke-width': '0.4' });
        add('line', { x1: '4', y1: '10', x2: '16', y2: '16', stroke: '#222', 'stroke-width': '0.4' });
        add('line', { x1: '28', y1: '10', x2: '16', y2: '16', stroke: '#222', 'stroke-width': '0.4' });
    }
    // ——— Stick ———
    else if (id === ItemType.STICK) {
        add('line', { x1: '10', y1: '26', x2: '22', y2: '6', stroke: '#6b4c2a', 'stroke-width': '4', 'stroke-linecap': 'round' });
        add('line', { x1: '10', y1: '26', x2: '22', y2: '6', stroke: '#9c7c4e', 'stroke-width': '2.5', 'stroke-linecap': 'round' });
    }
    // ——— Coal ———
    else if (id === ItemType.COAL) {
        add('polygon', { points: '10,6 22,8 26,16 22,26 10,26 6,18', fill: '#1a1a1a', stroke: '#333', 'stroke-width': '0.8' });
        add('polygon', { points: '12,10 20,11 18,16 11,15', fill: '#2a2a2a' });
        add('polygon', { points: '22,14 24,18 20,22 18,17', fill: '#333' });
    }
    // ——— Water Bucket ———
    else if (id === ItemType.WATER_BUCKET) {
        add('path', { d: 'M10 9 L22 9 L24 20 Q16 28 8 20 Z', fill: '#b8c2cc', stroke: '#7a848e', 'stroke-width': '1' });
        add('path', { d: 'M11 12 L21 12 L22 18 Q16 24 10 18 Z', fill: '#4a74d1', opacity: '0.9' });
        add('path', { d: 'M11 9 Q16 4 21 9', fill: 'none', stroke: '#666', 'stroke-width': '1.4' });
    }
    // ——— Empty Bucket ———
    else if (id === ItemType.BUCKET) {
        add('path', { d: 'M10 9 L22 9 L24 20 Q16 28 8 20 Z', fill: '#b8c2cc', stroke: '#7a848e', 'stroke-width': '1' });
        add('path', { d: 'M11 12 L21 12 L22 18 Q16 24 10 18 Z', fill: '#d4dce4', opacity: '0.9' });
        add('path', { d: 'M11 9 Q16 4 21 9', fill: 'none', stroke: '#666', 'stroke-width': '1.4' });
    }
    // ——— Iron Ingot ———
    else if (id === ItemType.IRON_INGOT) {
        // Trapezoidal ingot shape
        add('polygon', { points: '8,12 24,12 22,22 10,22', fill: '#d8d8d8', stroke: '#999', 'stroke-width': '0.8' });
        add('polygon', { points: '8,12 24,12 22,10 10,10', fill: '#eee' });
        add('polygon', { points: '12,14 20,14 19,18 13,18', fill: '#fff', opacity: '0.25' });
    }
    // ——— Diamond ———
    else if (id === ItemType.DIAMOND) {
        add('polygon', { points: '16,5 26,13 16,27 6,13', fill: '#5de0e6', stroke: '#30a0a8', 'stroke-width': '0.8' });
        add('polygon', { points: '16,5 22,13 16,11 10,13', fill: '#9cf5ff' });
        add('polygon', { points: '16,11 22,13 16,27', fill: '#4cc8d0' });
        add('polygon', { points: '16,11 10,13 16,27', fill: '#5de0e6' });
    }
    // ——— Pickaxes ———
    else if (id === ItemType.WOODEN_PICKAXE || id === ItemType.STONE_PICKAXE || id === ItemType.IRON_PICKAXE || id === ItemType.DIAMOND_PICKAXE || id === ItemType.GOLD_PICKAXE) {
        let headC = '#9c7c4e', headDk = '#7a5c32';
        if (id === ItemType.STONE_PICKAXE) headC = '#888', headDk = '#666';
        if (id === ItemType.IRON_PICKAXE) headC = '#d8d8d8', headDk = '#aaa';
        if (id === ItemType.DIAMOND_PICKAXE) headC = '#5de0e6', headDk = '#30a0a8';
        if (id === ItemType.GOLD_PICKAXE) headC = '#ffd700', headDk = '#b89600';
        // Handle (diagonal)
        add('line', { x1: '8', y1: '28', x2: '20', y2: '16', stroke: '#6b4c2a', 'stroke-width': '3', 'stroke-linecap': 'round' });
        add('line', { x1: '8', y1: '28', x2: '20', y2: '16', stroke: '#9c7c4e', 'stroke-width': '1.8', 'stroke-linecap': 'round' });
        // Head (horizontal bar at top)
        add('rect', { x: '10', y: '6', width: '18', height: '5', rx: '1', fill: headC, stroke: headDk, 'stroke-width': '0.8' });
        // Notch at center of head
        add('rect', { x: '18', y: '9', width: '4', height: '4', fill: headC, stroke: headDk, 'stroke-width': '0.6' });
        // Left prong
        add('rect', { x: '8', y: '6', width: '4', height: '8', rx: '1', fill: headC, stroke: headDk, 'stroke-width': '0.6' });
    }
    // ——— Swords ———
    else if (id === ItemType.WOODEN_SWORD || id === ItemType.STONE_SWORD || id === ItemType.IRON_SWORD || id === ItemType.DIAMOND_SWORD || id === ItemType.GOLD_SWORD) {
        let bladeC = '#bc9458', bladeDk = '#8a6838';
        if (id === ItemType.STONE_SWORD) bladeC = '#999', bladeDk = '#666';
        if (id === ItemType.IRON_SWORD) bladeC = '#d8d8d8', bladeDk = '#aaa';
        if (id === ItemType.DIAMOND_SWORD) bladeC = '#5de0e6', bladeDk = '#30a0a8';
        if (id === ItemType.GOLD_SWORD) bladeC = '#ffd700', bladeDk = '#b89600';
        // Blade (diagonal)
        add('line', { x1: '22', y1: '4', x2: '12', y2: '20', stroke: bladeDk, 'stroke-width': '5', 'stroke-linecap': 'butt' });
        add('line', { x1: '22', y1: '4', x2: '12', y2: '20', stroke: bladeC, 'stroke-width': '3.5', 'stroke-linecap': 'butt' });
        // Blade highlight
        add('line', { x1: '22', y1: '5', x2: '14', y2: '17', stroke: '#fff', 'stroke-width': '1', opacity: '0.3', 'stroke-linecap': 'butt' });
        // Crossguard
        add('line', { x1: '8', y1: '18', x2: '18', y2: '22', stroke: '#6b4c2a', 'stroke-width': '3', 'stroke-linecap': 'round' });
        // Handle
        add('line', { x1: '9', y1: '23', x2: '6', y2: '28', stroke: '#6b4c2a', 'stroke-width': '3', 'stroke-linecap': 'round' });
        add('line', { x1: '9', y1: '23', x2: '6', y2: '28', stroke: '#9c7c4e', 'stroke-width': '1.8', 'stroke-linecap': 'round' });
    }
    // ——— Axes ———
    else if (id === ItemType.WOODEN_AXE || id === ItemType.STONE_AXE || id === ItemType.IRON_AXE || id === ItemType.DIAMOND_AXE || id === ItemType.GOLD_AXE) {
        let headC = '#bc9458', headDk = '#8a6838';
        if (id === ItemType.STONE_AXE) headC = '#888', headDk = '#666';
        if (id === ItemType.IRON_AXE) headC = '#d8d8d8', headDk = '#aaa';
        if (id === ItemType.DIAMOND_AXE) headC = '#5de0e6', headDk = '#30a0a8';
        if (id === ItemType.GOLD_AXE) headC = '#ffd700', headDk = '#b89600';
        // Handle
        add('line', { x1: '6', y1: '28', x2: '22', y2: '12', stroke: '#6b4c2a', 'stroke-width': '3', 'stroke-linecap': 'round' });
        add('line', { x1: '6', y1: '28', x2: '22', y2: '12', stroke: '#9c7c4e', 'stroke-width': '1.8', 'stroke-linecap': 'round' });
        // Axe head
        add('polygon', { points: '18,4 28,10 24,18 18,14', fill: headC, stroke: headDk, 'stroke-width': '0.8' });
        add('polygon', { points: '18,4 24,6 22,12 18,10', fill: '#fff', opacity: '0.15' });
    }
    // ——— Shovels ———
    else if (id === ItemType.WOODEN_SHOVEL || id === ItemType.STONE_SHOVEL || id === ItemType.IRON_SHOVEL || id === ItemType.DIAMOND_SHOVEL || id === ItemType.GOLD_SHOVEL) {
        let headC = '#bc9458', headDk = '#8a6838';
        if (id === ItemType.STONE_SHOVEL) headC = '#888', headDk = '#666';
        if (id === ItemType.IRON_SHOVEL) headC = '#d8d8d8', headDk = '#aaa';
        if (id === ItemType.DIAMOND_SHOVEL) headC = '#5de0e6', headDk = '#30a0a8';
        if (id === ItemType.GOLD_SHOVEL) headC = '#ffd700', headDk = '#b89600';
        // Handle
        add('line', { x1: '12', y1: '28', x2: '20', y2: '14', stroke: '#6b4c2a', 'stroke-width': '3', 'stroke-linecap': 'round' });
        add('line', { x1: '12', y1: '28', x2: '20', y2: '14', stroke: '#9c7c4e', 'stroke-width': '1.8', 'stroke-linecap': 'round' });
        // Shovel head
        add('ellipse', { cx: '20', cy: '9', rx: '6', ry: '8', fill: headC, stroke: headDk, 'stroke-width': '0.8' });
        add('ellipse', { cx: '19', cy: '7', rx: '3', ry: '4', fill: '#fff', opacity: '0.15' });
    }
    // ——— Apple ———
    else if (id === ItemType.APPLE) {
        add('ellipse', { cx: '16', cy: '18', rx: '8', ry: '9', fill: '#cc2222', stroke: '#8a1111', 'stroke-width': '0.8' });
        add('ellipse', { cx: '14', cy: '15', rx: '4', ry: '5', fill: '#e03030', opacity: '0.5' });
        // Stem
        add('line', { x1: '16', y1: '9', x2: '18', y2: '5', stroke: '#5a3a1a', 'stroke-width': '1.5', 'stroke-linecap': 'round' });
        // Leaf
        add('ellipse', { cx: '20', cy: '7', rx: '3', ry: '1.5', fill: '#3a8a2a', transform: 'rotate(-30 20 7)' });
    }
    // ——— Golden Apple ———
    else if (id === ItemType.GOLDEN_APPLE) {
        add('ellipse', { cx: '16', cy: '18', rx: '8', ry: '9', fill: '#ffd700', stroke: '#b8960a', 'stroke-width': '0.8' });
        add('ellipse', { cx: '14', cy: '15', rx: '4', ry: '5', fill: '#ffe44d', opacity: '0.5' });
        add('line', { x1: '16', y1: '9', x2: '18', y2: '5', stroke: '#5a3a1a', 'stroke-width': '1.5', 'stroke-linecap': 'round' });
        add('ellipse', { cx: '20', cy: '7', rx: '3', ry: '1.5', fill: '#3a8a2a', transform: 'rotate(-30 20 7)' });
    }
    // ——— Bread ———
    else if (id === ItemType.BREAD) {
        add('ellipse', { cx: '16', cy: '18', rx: '10', ry: '6', fill: '#c8a050', stroke: '#9a7530', 'stroke-width': '0.8' });
        add('ellipse', { cx: '16', cy: '16', rx: '8', ry: '4', fill: '#dbb060' });
        add('line', { x1: '10', y1: '17', x2: '22', y2: '17', stroke: '#9a7530', 'stroke-width': '0.6' });
        add('ellipse', { cx: '14', cy: '15', rx: '3', ry: '2', fill: '#fff', opacity: '0.12' });
    }
    // ——— Cooked Pork ———
    else if (id === ItemType.COOKED_PORK) {
        // Meat piece
        add('rect', { x: '6', y: '10', width: '20', height: '14', rx: '3', fill: '#b05830', stroke: '#803820', 'stroke-width': '0.8' });
        // Stripes
        add('rect', { x: '9', y: '12', width: '14', height: '3', rx: '1', fill: '#d08050' });
        add('rect', { x: '9', y: '18', width: '14', height: '3', rx: '1', fill: '#c87848' });
        // Bone
        add('ellipse', { cx: '7', cy: '14', rx: '2', ry: '2', fill: '#f0e8d0', stroke: '#b0a080', 'stroke-width': '0.6' });
        add('ellipse', { cx: '25', cy: '20', rx: '2', ry: '2', fill: '#f0e8d0', stroke: '#b0a080', 'stroke-width': '0.6' });
    }
    // ——— Raw Pork ———
    else if (id === ItemType.RAW_PORK) {
        add('rect', { x: '6', y: '10', width: '20', height: '14', rx: '3', fill: '#d8a0a0', stroke: '#a06060', 'stroke-width': '0.8' });
        add('rect', { x: '9', y: '12', width: '14', height: '3', rx: '1', fill: '#e8b8b8' });
        add('rect', { x: '9', y: '18', width: '14', height: '3', rx: '1', fill: '#c89090' });
        add('ellipse', { cx: '7', cy: '14', rx: '2', ry: '2', fill: '#f0e8d0', stroke: '#b0a080', 'stroke-width': '0.6' });
        add('ellipse', { cx: '25', cy: '20', rx: '2', ry: '2', fill: '#f0e8d0', stroke: '#b0a080', 'stroke-width': '0.6' });
    }
    // ——— Mushroom Stew ———
    else if (id === ItemType.MUSHROOM_STEW) {
        // Bowl
        add('ellipse', { cx: '16', cy: '22', rx: '10', ry: '5', fill: '#8b5e3c', stroke: '#6b4020', 'stroke-width': '0.8' });
        add('ellipse', { cx: '16', cy: '18', rx: '10', ry: '5', fill: '#a06840' });
        // Stew
        add('ellipse', { cx: '16', cy: '17', rx: '8', ry: '3.5', fill: '#b87840' });
        // Mushroom bits
        add('ellipse', { cx: '13', cy: '16', rx: '2', ry: '1', fill: '#cc3333' });
        add('ellipse', { cx: '19', cy: '17', rx: '1.5', ry: '1', fill: '#dab080' });
    }
    // ——— Fallback ———
    else {
        const c = colorHex(getItemColor(id));
        add('rect', { x: '6', y: '6', width: '20', height: '20', rx: '3', fill: c, stroke: shade(c, -50), 'stroke-width': '1' });
        add('rect', { x: '10', y: '10', width: '12', height: '8', rx: '1', fill: '#fff', opacity: '0.15' });
    }

    const div = document.createElement('div');
    div.className = 'item-icon';
    div.style.background = 'none';
    div.appendChild(svg);
    return div;
}

// ——— Hotbar HUD (in-game) ———
function buildHotbar() {
    hudEl.innerHTML = '';
    for (let i = 0; i < HOTBAR_SIZE; i++) {
        const slot = document.createElement('div');
        slot.className = 'hotbar-slot' + (i === inventory.selectedSlot ? ' active' : '');

        const numEl = document.createElement('div');
        numEl.className = 'slot-number';
        numEl.textContent = i + 1;
        slot.appendChild(numEl);

        const item = inventory.slots[i];
        if (item) {
            const icon = makeItemIcon(item.id, 30);
            icon.style.width = '30px';
            icon.style.height = '30px';
            slot.appendChild(icon);

            if (item.count > 1) {
                const cnt = document.createElement('div');
                cnt.className = 'slot-count';
                cnt.textContent = item.count;
                slot.appendChild(cnt);
            }
        }

        hudEl.appendChild(slot);
    }
}

// ——— Inventory Screen ———
let currentCraftSize = 2;

function openInventory(mode = 'inventory') {
    furnaceOpen = mode === 'furnace';
    const craftingTable = mode === 'crafting';

    currentCraftSize = craftingTable ? 3 : 2;
    if (!furnaceOpen) {
        craftingGrid.slots = new Array(currentCraftSize * currentCraftSize).fill(null);
        craftingGrid.size = currentCraftSize;
    }

    player.inventoryOpen = true;
    player.craftingTableOpen = craftingTable;
    document.exitPointerLock();
    invScreen.classList.add('open');
    overlay.style.display = 'none';

    invTitle.textContent = furnaceOpen ? 'Furnace' : (craftingTable ? 'Crafting Table' : 'Inventory');
    craftAreaEl.style.display = furnaceOpen ? 'none' : 'flex';
    furnaceAreaEl.classList.toggle('open', furnaceOpen);
    recipeBookBtn.style.display = furnaceOpen ? 'none' : 'block';
    craftGridEl.className = 'inv-grid ' + (craftingTable ? 'craft-grid-3' : 'craft-grid-2');

    cursorItem = null;
    updateCursorDisplay();
    renderInventoryUI();
}

function closeInventory() {
    player.inventoryOpen = false;
    player.craftingTableOpen = false;
    invScreen.classList.remove('open');

    // Close recipe book
    recipeBookOpen = false;
    recipeBookEl.classList.remove('open');
    recipeBookBtn.classList.remove('active');
    recipeSearchEl.value = '';

    // Return crafting grid items to inventory
    if (!furnaceOpen) {
        for (let i = 0; i < craftingGrid.slots.length; i++) {
            const item = craftingGrid.slots[i];
            if (item) inventory.addItem(item.id, item.count);
            craftingGrid.slots[i] = null;
        }
    }
    // Return cursor item
    if (cursorItem) {
        inventory.addItem(cursorItem.id, cursorItem.count);
        cursorItem = null;
    }
    updateCursorDisplay();

    furnaceOpen = false;
    furnaceAreaEl.classList.remove('open');
    craftAreaEl.style.display = 'flex';
    recipeBookBtn.style.display = 'block';

    // Re-engage pointer lock
    document.body.requestPointerLock();
}

player.onToggleInventory = (open) => {
    if (open) openInventory('inventory');
    else closeInventory();
};
player.onOpenCraftingTable = () => {
    openInventory('crafting');
};
player.onOpenFurnace = () => {
    openInventory('furnace');
};
player.onEat = () => {
    eatAnimTimer = EAT_ANIM_DURATION;
    sound.playEat();
};

furnaceInputEl.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    handleFurnaceSlotClick('input');
});
furnaceFuelEl.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    handleFurnaceSlotClick('fuel');
});
furnaceOutputEl.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    handleFurnaceSlotClick('output');
});

// Block drop spawning — instead of adding directly to inventory
player.onBlockBreak = (id, count, x, y, z) => {
    droppedItems.spawn(id, count, x, y, z);
    sound.playMineBreak();

    if (id === BlockType.BED && bedRespawnPoint) {
        const bx = Math.floor(x);
        const by = Math.floor(y);
        const bz = Math.floor(z);
        const dx = Math.abs(bedRespawnPoint.x - bx);
        const dy = Math.abs(bedRespawnPoint.y - by);
        const dz = Math.abs(bedRespawnPoint.z - bz);
        if (dy <= 1 && dx <= 1 && dz <= 1) {
            bedRespawnPoint = null;
            player.clearBedRespawn();
            showStatusToast('Respawn point removed');
        }
    }
};

// Bed sleep — skip to morning
player.onSleep = (bedTarget) => {
    const isNight = timeOfDay < 0.25 || timeOfDay > 0.75;
    if (!isNight) return; // can only sleep at night

    const bedX = bedTarget.x;
    const bedY = bedTarget.y;
    const bedZ = bedTarget.z;
    bedRespawnPoint = { x: bedX, y: bedY, z: bedZ };
    player.setRespawnPoint(bedX + 0.5, bedY + 0.9, bedZ + 0.5, true);
    showStatusToast('Respawn point set');

    sleeping = true;
    sleepTimer = 0;
};

// Portal travel handler
player.onPortalTravel = () => {
    if (world.switchDimension) {
        world.switchDimension(player.position, scene);
        showStatusToast(world.dimension === 'nether' ? 'Entering the Nether...' : 'Returning to Overworld...');
    }
};

// Enchanting table handler (simple: gives XP for lapis + level cost)
player.onOpenEnchantingTable = () => {
    if (inventory.hasItem(ItemType.LAPIS, 1)) {
        inventory.removeItem(ItemType.LAPIS, 1);
        inventory.addXP(15);
        showStatusToast(`Enchanted! +15 XP (Level ${inventory.level})`);
    } else {
        showStatusToast('Need Lapis Lazuli to enchant');
    }
};

// ——— Render Inventory UI ———
function renderInventoryUI() {
    if (furnaceOpen) {
        renderFurnaceUI();
    } else {
        renderCraftGrid();
        renderCraftResult();
    }
    renderBackpack();
    renderInvHotbar();
}

function createSlotEl(item, onClick, slotKey) {
    const slot = document.createElement('div');
    slot.className = 'inv-slot';
    if (item) {
        slot.appendChild(makeItemIcon(item.id));
        if (item.count > 1) {
            const cnt = document.createElement('div');
            cnt.className = 'inv-count';
            cnt.textContent = item.count;
            slot.appendChild(cnt);
        }
    }
    slot.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        onClick(e);
        // Start drag only on right-click when we have an item on cursor afterward
        if (e.button === 2 && cursorItem) {
            isDragging = true;
            dragButton = 2;
            dragVisited = new Set();
            dragStartItem = cursorItem ? { ...cursorItem } : null;
            if (slotKey) dragVisited.add(slotKey);
        }
    });
    if (slotKey) slot.dataset.slotKey = slotKey;
    slot.addEventListener('mouseenter', () => {
        if (item) {
            tooltipEl.textContent = getItemName(item.id);
            tooltipEl.style.display = 'block';
        }
    });
    slot.addEventListener('mouseleave', () => {
        tooltipEl.style.display = 'none';
    });
    return slot;
}

function handleDragEnter(slotKey) {
    if (!cursorItem) return;
    const [source, idxStr] = slotKey.split(':');
    const idx = parseInt(idxStr);

    if (source === 'craft') {
        const gridItem = craftingGrid.slots[idx];
        if (!gridItem) {
            craftingGrid.slots[idx] = { id: cursorItem.id, count: 1 };
            cursorItem.count--;
            if (cursorItem.count <= 0) cursorItem = null;
        } else if (gridItem.id === cursorItem.id && gridItem.count < 64) {
            gridItem.count++;
            cursorItem.count--;
            if (cursorItem.count <= 0) cursorItem = null;
        } else {
            return; // incompatible slot, skip
        }
    } else if (source === 'inv') {
        const invItem = inventory.slots[idx];
        if (!invItem) {
            inventory.slots[idx] = { id: cursorItem.id, count: 1 };
            cursorItem.count--;
            if (cursorItem.count <= 0) cursorItem = null;
        } else if (invItem.id === cursorItem.id && invItem.count < 64) {
            invItem.count++;
            cursorItem.count--;
            if (cursorItem.count <= 0) cursorItem = null;
        } else {
            return; // incompatible slot, skip
        }
    }

    updateCursorDisplay();
    renderInventoryUI();
}

function renderCraftGrid() {
    craftGridEl.innerHTML = '';
    for (let i = 0; i < currentCraftSize * currentCraftSize; i++) {
        const item = craftingGrid.slots[i];
        const idx = i;
        const el = createSlotEl(item, (e) => handleSlotClick('craft', idx, e), `craft:${idx}`);
        craftGridEl.appendChild(el);
    }
}

function renderCraftResult() {
    craftResultEl.innerHTML = '';
    const match = craftingGrid.findMatch();
    if (match) {
        const result = match.result;
        craftResultEl.appendChild(makeItemIcon(result.id));
        if (result.count > 1) {
            const cnt = document.createElement('div');
            cnt.className = 'inv-count';
            cnt.textContent = result.count;
            craftResultEl.appendChild(cnt);
        }

        craftResultEl.onmousedown = (e) => {
            e.stopPropagation();
            handleCraftResultClick(match, e);
        };
        craftResultEl.onmouseenter = () => {
            tooltipEl.textContent = getItemName(result.id);
            tooltipEl.style.display = 'block';
        };
        craftResultEl.onmouseleave = () => {
            tooltipEl.style.display = 'none';
        };
    } else {
        craftResultEl.onmousedown = null;
        craftResultEl.onmouseenter = null;
    }
}

function renderBackpack() {
    backpackGridEl.innerHTML = '';
    for (let i = 0; i < BACKPACK_SIZE; i++) {
        const slotIdx = HOTBAR_SIZE + i;
        const item = inventory.slots[slotIdx];
        const el = createSlotEl(item, (e) => handleSlotClick('inv', slotIdx, e), `inv:${slotIdx}`);
        backpackGridEl.appendChild(el);
    }
}

function renderInvHotbar() {
    invHotbarGridEl.innerHTML = '';
    for (let i = 0; i < HOTBAR_SIZE; i++) {
        const item = inventory.slots[i];
        const el = createSlotEl(item, (e) => handleSlotClick('inv', i, e), `inv:${i}`);
        if (i === inventory.selectedSlot) {
            el.style.borderColor = '#fff';
        }
        invHotbarGridEl.appendChild(el);
    }
}

// ——— Recipe Book ———
let recipeBookOpen = false;

recipeBookBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    recipeBookOpen = !recipeBookOpen;
    recipeBookEl.classList.toggle('open', recipeBookOpen);
    recipeBookBtn.classList.toggle('active', recipeBookOpen);
    if (recipeBookOpen) renderRecipeBook();
});

recipeSearchEl.addEventListener('input', () => {
    renderRecipeBook();
});
recipeSearchEl.addEventListener('mousedown', (e) => e.stopPropagation());

function renderRecipeBook() {
    recipeListEl.innerHTML = '';
    const query = recipeSearchEl.value.toLowerCase().trim();

    // Categorize recipes
    const categories = {
        'Basic': [],
        'Tools': [],
        'Armor': [],
        'Building': [],
        'Combat': [],
    };

    for (const recipe of RECIPES) {
        const name = recipe.name || getItemName(recipe.result.id);
        if (query && !name.toLowerCase().includes(query)) continue;

        const resultId = recipe.result.id;
        if (isArmor(resultId)) {
            categories['Armor'].push(recipe);
        } else if (isTool(resultId)) {
            categories['Tools'].push(recipe);
        } else if (SWORD_IDS.has(resultId) || resultId === ItemType.BOW || resultId === ItemType.ARROW || resultId === ItemType.FLINT_AND_STEEL) {
            categories['Combat'].push(recipe);
        } else if (isPlaceable(resultId)) {
            categories['Building'].push(recipe);
        } else {
            categories['Basic'].push(recipe);
        }
    }

    for (const [catName, recipes] of Object.entries(categories)) {
        if (recipes.length === 0) continue;

        const catEl = document.createElement('div');
        catEl.className = 'recipe-category';
        catEl.textContent = catName;
        recipeListEl.appendChild(catEl);

        for (const recipe of recipes) {
            const entry = document.createElement('div');
            entry.className = 'recipe-entry';

            if (recipe.shapeless) {
                // Shapeless: show ingredients in a row
                const grid = document.createElement('div');
                grid.className = 'recipe-mini-grid grid-' + Math.min(3, recipe.ingredients.length);
                for (const ing of recipe.ingredients) {
                    const cell = document.createElement('div');
                    cell.className = 'recipe-mini-slot';
                    cell.appendChild(makeItemIcon(ing.id, 16));
                    grid.appendChild(cell);
                }
                entry.appendChild(grid);
            } else {
                // Shaped: render the pattern grid
                const pattern = recipe.pattern;
                const rows = pattern.length;
                const cols = Math.max(...pattern.map(r => r.length));
                const grid = document.createElement('div');
                grid.className = 'recipe-mini-grid grid-' + cols;
                for (let r = 0; r < rows; r++) {
                    for (let c = 0; c < cols; c++) {
                        const cell = document.createElement('div');
                        cell.className = 'recipe-mini-slot';
                        const itemId = (pattern[r] && pattern[r][c]) ? pattern[r][c] : 0;
                        if (itemId) {
                            cell.appendChild(makeItemIcon(itemId, 16));
                        }
                        grid.appendChild(cell);
                    }
                }
                entry.appendChild(grid);
            }

            // Arrow
            const arrow = document.createElement('div');
            arrow.className = 'recipe-arrow';
            arrow.textContent = '\u279C';
            entry.appendChild(arrow);

            // Result
            const resultSlot = document.createElement('div');
            resultSlot.className = 'recipe-result-slot';
            resultSlot.appendChild(makeItemIcon(recipe.result.id, 22));
            if (recipe.result.count > 1) {
                const cnt = document.createElement('div');
                cnt.className = 'recipe-count';
                cnt.textContent = recipe.result.count;
                resultSlot.appendChild(cnt);
            }
            entry.appendChild(resultSlot);

            // Name
            const nameEl = document.createElement('div');
            nameEl.className = 'recipe-name';
            nameEl.textContent = recipe.name || getItemName(recipe.result.id);
            entry.appendChild(nameEl);

            // Click to auto-fill crafting grid if possible
            entry.addEventListener('click', (e) => {
                e.stopPropagation();
                autoFillRecipe(recipe);
            });

            recipeListEl.appendChild(entry);
        }
    }
}

function autoFillRecipe(recipe) {
    // Only auto-fill if crafting grid is large enough
    if (recipe.shapeless) {
        // Check if ingredients fit in grid
        let totalSlots = recipe.ingredients.reduce((a, b) => a + b.count, 0);
        if (totalSlots > currentCraftSize * currentCraftSize) return;
    } else {
        const rows = recipe.pattern.length;
        const cols = Math.max(...recipe.pattern.map(r => r.length));
        if (rows > currentCraftSize || cols > currentCraftSize) return;
    }

    // Return current crafting grid items to inventory first
    for (let i = 0; i < craftingGrid.slots.length; i++) {
        const slot = craftingGrid.slots[i];
        if (slot) inventory.addItem(slot.id, slot.count);
        craftingGrid.slots[i] = null;
    }

    if (recipe.shapeless) {
        let slotIdx = 0;
        for (const ing of recipe.ingredients) {
            // Try to take from inventory
            const taken = inventory.takeItem(ing.id, ing.count);
            if (taken > 0) {
                craftingGrid.slots[slotIdx] = { id: ing.id, count: taken };
            }
            slotIdx++;
        }
    } else {
        const pattern = recipe.pattern;
        for (let r = 0; r < pattern.length; r++) {
            for (let c = 0; c < pattern[r].length; c++) {
                const itemId = pattern[r][c];
                if (itemId) {
                    const taken = inventory.takeItem(itemId, 1);
                    if (taken > 0) {
                        craftingGrid.slots[r * currentCraftSize + c] = { id: itemId, count: 1 };
                    }
                }
            }
        }
    }

    renderInventoryUI();
}

// ——— Slot Click Handling (pick up / put down / swap) ———
function handleSlotClick(source, idx, e) {
    const isRightClick = e.button === 2;

    if (source === 'craft') {
        // Interacting with the crafting grid
        const gridItem = craftingGrid.slots[idx];

        if (cursorItem && !gridItem) {
            // Place item (or 1 if right-click)
            if (isRightClick) {
                craftingGrid.slots[idx] = { id: cursorItem.id, count: 1 };
                cursorItem.count--;
                if (cursorItem.count <= 0) cursorItem = null;
            } else {
                craftingGrid.slots[idx] = { ...cursorItem };
                cursorItem = null;
            }
        } else if (cursorItem && gridItem) {
            if (cursorItem.id === gridItem.id) {
                // Stack
                const canAdd = isRightClick ? 1 : cursorItem.count;
                const add = Math.min(canAdd, 64 - gridItem.count);
                gridItem.count += add;
                cursorItem.count -= add;
                if (cursorItem.count <= 0) cursorItem = null;
            } else {
                // Swap
                const tmp = { ...gridItem };
                craftingGrid.slots[idx] = { ...cursorItem };
                cursorItem = tmp;
            }
        } else if (!cursorItem && gridItem) {
            if (isRightClick) {
                // Pick up half
                const half = Math.ceil(gridItem.count / 2);
                cursorItem = { id: gridItem.id, count: half };
                gridItem.count -= half;
                if (gridItem.count <= 0) craftingGrid.slots[idx] = null;
            } else {
                cursorItem = { ...gridItem };
                craftingGrid.slots[idx] = null;
            }
        }
    } else {
        // Interacting with inventory slot
        const invItem = inventory.slots[idx];

        if (cursorItem && !invItem) {
            if (isRightClick) {
                inventory.slots[idx] = { id: cursorItem.id, count: 1 };
                cursorItem.count--;
                if (cursorItem.count <= 0) cursorItem = null;
            } else {
                inventory.slots[idx] = { ...cursorItem };
                cursorItem = null;
            }
        } else if (cursorItem && invItem) {
            if (cursorItem.id === invItem.id) {
                const canAdd = isRightClick ? 1 : cursorItem.count;
                const add = Math.min(canAdd, 64 - invItem.count);
                invItem.count += add;
                cursorItem.count -= add;
                if (cursorItem.count <= 0) cursorItem = null;
            } else {
                const tmp = { ...invItem };
                inventory.slots[idx] = { ...cursorItem };
                cursorItem = tmp;
            }
        } else if (!cursorItem && invItem) {
            if (isRightClick) {
                const half = Math.ceil(invItem.count / 2);
                cursorItem = { id: invItem.id, count: half };
                invItem.count -= half;
                if (invItem.count <= 0) inventory.slots[idx] = null;
            } else {
                cursorItem = { ...invItem };
                inventory.slots[idx] = null;
            }
        }
    }

    updateCursorDisplay();
    renderInventoryUI();
}

function handleCraftResultClick(recipe, e) {
    const result = recipe.result;
    const isShift = e.shiftKey;

    if (isShift) {
        // Shift-click: craft as many as possible, send directly to inventory
        let crafted = 0;
        const maxCrafts = 64; // safety limit
        while (crafted < maxCrafts) {
            // Check if recipe still matches
            const match = craftingGrid.findMatch();
            if (!match || match.result.id !== result.id) break;

            // Check if inventory can hold the result
            const remaining = inventory.addItem(result.id, result.count);
            if (remaining > 0) {
                // Inventory full — undo the partial add by removing what was added
                const added = result.count - remaining;
                if (added > 0) inventory.removeItem(result.id, added);
                break;
            }

            craftingGrid.consumeCraft();
            crafted++;
        }
    } else {
        // Normal click: pick up onto cursor
        if (cursorItem && cursorItem.id !== result.id) return;
        if (cursorItem && cursorItem.count + result.count > 64) return;

        craftingGrid.consumeCraft();

        if (cursorItem) {
            cursorItem.count += result.count;
        } else {
            cursorItem = { id: result.id, count: result.count };
        }
    }

    updateCursorDisplay();
    renderInventoryUI();
}

function updateCursorDisplay() {
    if (cursorItem) {
        cursorItemEl.style.display = 'block';
        cursorItemEl.innerHTML = '';
        cursorItemEl.appendChild(makeItemIcon(cursorItem.id));
        if (cursorItem.count > 1) {
            const cnt = document.createElement('div');
            cnt.className = 'inv-count';
            cnt.textContent = cursorItem.count;
            cursorItemEl.appendChild(cnt);
        }
    } else {
        cursorItemEl.style.display = 'none';
    }
}

// Track mouse for cursor item and tooltip
let lastMouseX = 0, lastMouseY = 0;
document.addEventListener('mousemove', (e) => {
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    cursorItemEl.style.left = e.clientX + 'px';
    cursorItemEl.style.top = e.clientY + 'px';
    tooltipEl.style.left = (e.clientX + 16) + 'px';
    tooltipEl.style.top = (e.clientY - 28) + 'px';

    // Right-click drag distribution
    if (isDragging && dragButton === 2 && cursorItem) {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const slotEl = el && (el.dataset.slotKey ? el : el.closest('[data-slot-key]'));
        if (slotEl) {
            const slotKey = slotEl.dataset.slotKey;
            if (slotKey && !dragVisited.has(slotKey)) {
                dragVisited.add(slotKey);
                handleDragEnter(slotKey);
            }
        }
    }
});

document.addEventListener('mouseup', (e) => {
    if (isDragging) {
        isDragging = false;
        dragButton = -1;
        dragVisited.clear();
        dragStartItem = null;
    }
});

// Prevent context menu in inventory
invScreen.addEventListener('contextmenu', (e) => e.preventDefault());

// Close inventory when clicking outside the panel
invScreen.addEventListener('mousedown', (e) => {
    if (e.target === invScreen) {
        closeInventory();
    }
});

// ——— Health & Hunger Bars ———
function buildHealthBar() {
    healthBarEl.innerHTML = '';
    const hearts = 10; // 10 heart icons for 20 HP
    for (let i = 0; i < hearts; i++) {
        const el = document.createElement('div');
        el.className = 'heart';
        const hpForThisHeart = player.health - i * 2;
        if (hpForThisHeart >= 2) {
            el.classList.add('full');
        } else if (hpForThisHeart >= 1) {
            el.classList.add('half');
        }
        // Low health animation
        if (player.health <= 6) {
            el.classList.add('low');
        }
        healthBarEl.appendChild(el);
    }
}

function buildHungerBar() {
    hungerBarEl.innerHTML = '';
    const shanks = 10; // 10 shank icons for 20 hunger
    for (let i = 0; i < shanks; i++) {
        const el = document.createElement('div');
        el.className = 'shank';
        const hungerForThis = player.hunger - i * 2;
        if (hungerForThis >= 2) {
            el.classList.add('full');
        } else if (hungerForThis >= 1) {
            el.classList.add('half');
        }
        hungerBarEl.appendChild(el);
    }
}

function buildXPBar() {
    const xpBar = document.getElementById('xp-bar');
    const xpFill = document.getElementById('xp-fill');
    const xpLevel = document.getElementById('xp-level');
    if (!xpBar) return;
    const pct = inventory.xpProgress() * 100;
    xpFill.style.width = pct + '%';
    xpLevel.textContent = inventory.level > 0 ? inventory.level : '';
}

function buildArmorBar() {
    const armorBar = document.getElementById('armor-bar');
    if (!armorBar) return;
    const defense = inventory.getArmorDefense();
    armorBar.innerHTML = '';
    if (defense <= 0) { armorBar.style.display = 'none'; return; }
    armorBar.style.display = 'flex';
    const icons = Math.ceil(defense / 2);
    for (let i = 0; i < 10; i++) {
        const el = document.createElement('div');
        el.className = 'armor-icon';
        const val = defense - i * 2;
        if (val >= 2) el.classList.add('full');
        else if (val >= 1) el.classList.add('half');
        armorBar.appendChild(el);
    }
}

// ——— Death / Respawn ———
player.onDeath = () => {
    deathScreen.classList.add('open');
    document.exitPointerLock();
};

player.onDamage = () => {
    // Flash handled in game loop via player.damageFlash
    sound.playPlayerHurt();
};
player.onBurnChange = () => {
    // Burn overlay handled in game loop
};

respawnBtn.addEventListener('click', () => {
    deathScreen.classList.remove('open');
    player.respawn();
});

// Initialize bars
buildHealthBar();
buildHungerBar();

// ——— Debug Info ———
let frameCount = 0;
let fps = 0;
let lastFpsTime = performance.now();

// ——— Resize ———
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    handCamera.aspect = window.innerWidth / window.innerHeight;
    handCamera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// ——— Game Loop ———
let lastTime = performance.now();

// Day/night sky & light interpolation helper
function updateDayNightCycle(dt) {
    // Advance time
    if (sleeping) {
        sleepTimer += dt;
        // Fast-forward to morning (0.3 = sunrise)
        timeOfDay += dt * 2; // fast
        if (timeOfDay > 1) timeOfDay -= 1;
        // Stop sleeping when we reach morning
        if (timeOfDay >= 0.25 && timeOfDay <= 0.75) {
            sleeping = false;
            timeOfDay = 0.3;
        }
        if (sleepTimer > 5) {
            sleeping = false;
            timeOfDay = 0.3;
        }
    } else {
        timeOfDay += dt / DAY_LENGTH;
        if (timeOfDay > 1) timeOfDay -= 1;
    }

    // Calculate sun angle (0.5 = noon = sun overhead, 0.0/1.0 = midnight)
    const sunAngle = timeOfDay * Math.PI * 2;

    // Brightness: 1 at noon, 0 at midnight, smooth transition
    // Use sine wave shifted so 0.5 (noon) = peak
    let brightness = Math.sin(timeOfDay * Math.PI); // 0 at 0 and 1, 1 at 0.5
    brightness = Math.max(0, brightness);
    const nightFactor = 1 - brightness;

    // Sky colors
    const dayTop = new THREE.Color(0x4488ff);
    const dayBottom = new THREE.Color(0x87CEEB);
    const nightTop = new THREE.Color(0x0a0a2e);
    const nightBottom = new THREE.Color(0x0a0a1a);
    const sunsetTop = new THREE.Color(0xff6633);
    const sunsetBottom = new THREE.Color(0xff9966);

    // Detect sunrise/sunset (around 0.2-0.3 and 0.7-0.8)
    let sunsetFactor = 0;
    if (timeOfDay > 0.18 && timeOfDay < 0.32) {
        sunsetFactor = 1 - Math.abs(timeOfDay - 0.25) / 0.07;
        sunsetFactor = Math.max(0, Math.min(1, sunsetFactor)) * 0.6;
    } else if (timeOfDay > 0.68 && timeOfDay < 0.82) {
        sunsetFactor = 1 - Math.abs(timeOfDay - 0.75) / 0.07;
        sunsetFactor = Math.max(0, Math.min(1, sunsetFactor)) * 0.6;
    }

    const topColor = new THREE.Color().lerpColors(nightTop, dayTop, brightness);
    const bottomColor = new THREE.Color().lerpColors(nightBottom, dayBottom, brightness);
    if (sunsetFactor > 0) {
        topColor.lerp(sunsetTop, sunsetFactor);
        bottomColor.lerp(sunsetBottom, sunsetFactor);
    }

    skyMat.uniforms.topColor.value.copy(topColor);
    skyMat.uniforms.bottomColor.value.copy(bottomColor);

    // Fog color
    const fogColor = new THREE.Color().copy(bottomColor);
    scene.fog.color.copy(fogColor);
    renderer.setClearColor(fogColor);

    // Lighting
    const ambientMin = 0.08;
    const ambientMax = 0.6;
    ambientLight.intensity = ambientMin + (ambientMax - ambientMin) * brightness;

    const sunMin = 0.0;
    const sunMax = 0.9;
    sunLight.intensity = sunMin + (sunMax - sunMin) * brightness;

    // Sun position (rotate around) — noon (t=0.5) = overhead, midnight (t=0) = below
    const sunX = -Math.sin(sunAngle) * 80;
    const sunY = -Math.cos(sunAngle) * 100 + 20;
    sunLight.position.set(sunX, sunY, 30);

    // Position sun/moon visuals (orbit radius inside the sky sphere)
    const orbitR = 140;
    const sunVisX = -Math.sin(sunAngle) * orbitR;
    const sunVisY = -Math.cos(sunAngle) * orbitR;
    const sunVisZ = 0;

    sunGroup.position.copy(camera.position);
    sunMesh.position.set(sunVisX, sunVisY, sunVisZ);
    sunGlowMesh.position.set(sunVisX, sunVisY, sunVisZ - 0.1);
    sunMesh.lookAt(camera.position);
    sunGlowMesh.lookAt(camera.position);

    // Moon is opposite the sun
    moonMesh.position.set(-sunVisX, -sunVisY, sunVisZ);
    moonGlowMesh.position.set(-sunVisX, -sunVisY, sunVisZ - 0.1);
    moonMesh.lookAt(camera.position);
    moonGlowMesh.lookAt(camera.position);

    // Fade sun/moon when below horizon
    const sunAbove = -Math.cos(sunAngle); // >0 = sun above horizon (noon=1, midnight=-1)
    sunMesh.visible = sunAbove > -0.1;
    sunGlowMesh.visible = sunAbove > -0.1;
    sunMat.opacity = Math.max(0, Math.min(1, sunAbove * 3 + 0.3));
    sunMat.transparent = true;
    sunGlowMat.opacity = Math.max(0, Math.min(0.25, sunAbove * 0.5 + 0.1));

    moonMesh.visible = sunAbove < 0.1;
    moonGlowMesh.visible = sunAbove < 0.1;
    moonMat.opacity = Math.max(0, Math.min(1, -sunAbove * 3 + 0.3));
    moonMat.transparent = true;
    moonGlowMat.opacity = Math.max(0, Math.min(0.15, -sunAbove * 0.3 + 0.05));

    const hemiMin = 0.02;
    const hemiMax = 0.3;
    hemiLight.intensity = hemiMin + (hemiMax - hemiMin) * brightness;

    // Night overlay tint
    const nightOverlay = document.getElementById('night-overlay');
    if (nightOverlay) {
        nightOverlay.style.opacity = nightFactor * 0.35;
    }

    // Sleep overlay
    const sleepOverlay = document.getElementById('sleep-overlay');
    if (sleepOverlay) {
        sleepOverlay.style.display = sleeping ? 'flex' : 'none';
    }
}

// Get time-of-day label
function getTimeLabel() {
    if (timeOfDay >= 0.2 && timeOfDay < 0.35) return 'Sunrise';
    if (timeOfDay >= 0.35 && timeOfDay < 0.65) return 'Day';
    if (timeOfDay >= 0.65 && timeOfDay < 0.8) return 'Sunset';
    return 'Night';
}

// Left-click attack mobs
document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (player.dead || player.inventoryOpen) return;
    if (!document.pointerLockElement) return;

    const held = inventory.getHeldItem();
    const damage = (held && ToolData[held.id]) ? ToolData[held.id].damage : 1;
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const result = mobManager.hitMob(player.position, dir, damage, droppedItems);
    if (result && result.hit) {
        triggerSwing();
        sound.playMobHurt();
        // Award XP when mob dies
        if (result.mob && result.mob.health <= 0) {
            const xpAmount = MobXP[result.mob.type] || 3;
            inventory.addXP(xpAmount);
        }
    }
});

function gameLoop(now) {
    requestAnimationFrame(gameLoop);

    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    // FPS counter
    frameCount++;
    if (now - lastFpsTime >= 1000) {
        fps = frameCount;
        frameCount = 0;
        lastFpsTime = now;
    }

    // Day/night
    updateDayNightCycle(dt);

    // Update
    player.update(dt);
    world.update(player.position.x, player.position.z, dt);
    natureRenderer.update(player.position.x, player.position.z, dt);

    // Spawn pending villagers from newly generated villages
    while (world.pendingVillagers.length > 0) {
        const v = world.pendingVillagers.pop();
        mobManager.spawnVillager(v.x, v.y, v.z, v.homeX, v.homeZ);
    }

    sky.position.copy(camera.position);
    torchLights.update(dt, player.position);
    updateFurnace(dt);

    // Update dropped items
    droppedItems.update(dt, player.position, inventory);

    // Update mobs
    mobManager.update(dt, player.position, player.dead, timeOfDay, (damage) => {
        player.takeDamage(damage);
    }, droppedItems, (pos, radius) => {
        // Explosion handler - destroy blocks in a sphere
        const cx = Math.floor(pos.x);
        const cy = Math.floor(pos.y);
        const cz = Math.floor(pos.z);
        for (let dy = -radius; dy <= radius; dy++) {
            for (let dz = -radius; dz <= radius; dz++) {
                for (let dx = -radius; dx <= radius; dx++) {
                    if (dx*dx + dy*dy + dz*dz <= radius*radius) {
                        const bx = cx + dx, by = cy + dy, bz = cz + dz;
                        const block = world.getBlock(bx, by, bz);
                        if (block !== BlockType.AIR && block !== BlockType.BEDROCK && block !== BlockType.WATER && block !== BlockType.LAVA) {
                            if (Math.random() < 0.3) {
                                droppedItems.spawn(block, 1, bx + 0.5, by + 0.5, bz + 0.5);
                            }
                            world.setBlock(bx, by, bz, BlockType.AIR);
                        }
                    }
                }
            }
        }
        sound.noise({ duration: 0.2, gain: 0.15 });
        sound.tone({ freq: 80, slideTo: 40, duration: 0.3, type: 'sawtooth', gain: 0.1 });
    });

    // Ambient mob sounds (nearby, occasional)
    if (sound.ctx && now - sound.lastMobAmbientAt > 1500 && Math.random() < 0.12) {
        let nearest = null;
        let nearestDist = 14;
        for (const mob of mobManager.mobs) {
            const d = mob.position.distanceTo(player.position);
            if (d < nearestDist) {
                nearest = mob;
                nearestDist = d;
            }
        }
        if (nearest) {
            sound.playMobAmbient(nearest.type);
            sound.lastMobAmbientAt = now;
        }
    }

    // Update held item
    updateHandItem();
    updateHandTransform(dt);

    // Trigger swing when mining
    if (player.mining && player.mineTarget && !swingActive) {
        triggerSwing();
    }

    // Update HUD
    buildHotbar();
    buildHealthBar();
    buildHungerBar();
    buildXPBar();
    buildArmorBar();

    // Damage flash
    damageFlashEl.style.opacity = player.damageFlash;

    // Burn overlay pulse while burning
    if (player.burnTime > 0) {
        const pulse = 0.35 + 0.2 * (0.5 + 0.5 * Math.sin(now * 0.02));
        burnOverlayEl.style.opacity = pulse.toFixed(3);
    } else {
        burnOverlayEl.style.opacity = '0';
    }

    // Mining progress bar
    if (player.mining && player.mineTarget && player.mineTime > 0) {
        mineProgressBar.classList.add('active');
        const displayMineTime = Math.max(player.mineTime, 0.12);
        const pct = Math.min(100, (player.mineProgress / displayMineTime) * 100);
        mineProgressFill.style.width = pct + '%';
    } else {
        mineProgressBar.classList.remove('active');
        mineProgressFill.style.width = '0%';
    }

    // Water overlay
    if (player.headInWater) {
        waterOverlay.classList.add('active');
    } else {
        waterOverlay.classList.remove('active');
    }

    // Cave darkness (reduced by nearby torches)
    const px = Math.floor(player.position.x);
    const pz = Math.floor(player.position.z);
    const surfaceY = natureReady ? natureRenderer.getHeightAt(player.position.x, player.position.z)
                                 : world.getHeight(px, pz);
    const depth = surfaceY - player.position.y;
    const underground = Math.max(0, Math.min(1, (depth - 2) / 16));
    const nearestTorch = torchLights.getNearestTorchDistance(player.position);
    const torchBoost = isFinite(nearestTorch) ? Math.max(0, 1 - nearestTorch / 9) : 0;
    const caveDarkness = Math.max(0, Math.min(0.8, underground * 0.78 - torchBoost * 0.65));
    if (caveOverlay) caveOverlay.style.opacity = String(caveDarkness);

    // Debug
    const pos = player.position;
    const held = inventory.getHeldItem();
    const heldName = held ? getItemName(held.id) : 'Empty';
    const isNight = timeOfDay < 0.25 || timeOfDay > 0.75;
    debugEl.innerHTML = [
        `FPS: ${fps}`,
        `XYZ: ${pos.x.toFixed(1)} / ${pos.y.toFixed(1)} / ${pos.z.toFixed(1)}`,
        `Chunks: ${world.chunks.size} | Nature: ${natureRenderer.chunks.size}`,
        `Biome: ${natureRenderer.getBiomeAt(pos.x, pos.z)}`,
        `Held: ${heldName}`,
        `HP: ${player.health}/${Player.MAX_HEALTH} | Food: ${player.hunger}/${Player.MAX_HUNGER}`,
        `Armor: ${inventory.getArmorDefense()} | XP: Lv${inventory.level} (${inventory.xp}/${inventory.xpForNextLevel()})`,
        `Time: ${getTimeLabel()} | Mobs: ${mobManager.mobs.length}`,
        `Dim: ${world.dimension || 'overworld'}`,
        `Furnace: ${furnaceState.burnTime > 0 ? 'Burning' : 'Idle'}`,
        `Cave Dark: ${(caveDarkness * 100).toFixed(0)}%`,
    ].join('<br>');

    // Render — world first, then hand item on top
    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(handScene, handCamera);
}

requestAnimationFrame(gameLoop);

/**
 * Main entry point — sets up Three.js scene, sky, lighting, HUD, inventory UI, crafting, and game loop.
 */
import * as THREE from 'three';
import { World } from './world.js';
import { Player } from './player.js';
import { BlockType, BlockData, ItemData, ItemType, getItemName, getItemColor, isPlaceable, isFood, isTool, isArmor, ToolData, SmeltingRecipes, FuelValues, MobXP } from './blocks.js';
import { Inventory, HOTBAR_SIZE, BACKPACK_SIZE, TOTAL_SLOTS, ARMOR_SLOTS } from './inventory.js';
import { CraftingGrid, RECIPES } from './crafting.js';
import { ResourceType, ResourceData, HUD_RESOURCES, TreeWoodYield, getTreeSize,
         initBlockResourceYields, rollBlockResources,
         RESOURCE_RECIPES, initResourceRecipes, getRecipeCategories, filterRecipes,
         canCraft, consumeCraft,
         initItemToResource, getItemResourceConversion } from './resources.js';
import { DroppedItemManager } from './entities.js';
import { MobManager } from './mobs.js';
import { getBlockMaterials } from './textures.js';
import { NatureRenderer } from './nature/NatureRenderer.js';
import { TreeChopManager } from './nature/treeChopping.js';
import { TreeSpecies, buildTree } from './nature/trees.js';
import { SeededRandom, SEA_LEVEL } from './nature/core.js';

const _urlSeed = Number(new URLSearchParams(window.location.search).get('seed'));
const WORLD_SEED = Number.isFinite(_urlSeed) ? Math.floor(_urlSeed) : 42;

// ——— Scene Setup ———
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setClearColor(0x87CEEB);
renderer.autoClear = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x87CEEB, 0.018);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 300);

// ——— Lighting ———
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);

const sunLight = new THREE.DirectionalLight(0xfff4e0, 0.9);
sunLight.position.set(50, 100, 30);
scene.add(sunLight);

const hemiLight = new THREE.HemisphereLight(0x87CEEB, 0x5a8f3c, 0.3);
scene.add(hemiLight);

// ——— Sky ———
const skyGeo = new THREE.SphereGeometry(280, 16, 16);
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

// ——— Resource System Init ———
initBlockResourceYields(BlockType);
initResourceRecipes(ItemType, BlockType);
initItemToResource(ItemType, BlockType);

// Give starter items
inventory.addItem(ItemType.WOODEN_PICKAXE, 1);
inventory.addItem(ItemType.WOODEN_AXE, 1);
inventory.addItem(ItemType.WOODEN_SWORD, 1);
inventory.addItem(ItemType.WOODEN_SHOVEL, 1);
inventory.addItem(BlockType.BED, 1);
inventory.addItem(ItemType.APPLE, 10);
// Give starter resources
inventory.addResource(ResourceType.WOOD, 30);
inventory.addResource(ResourceType.STONE, 10);
inventory.addItem(BlockType.WOOD, 16);
inventory.addItem(BlockType.COBBLESTONE, 24);
inventory.addItem(BlockType.DIRT, 32);
inventory.addItem(BlockType.TORCH, 16);
inventory.addItem(BlockType.PLANK_BEAM_NS, 16);
inventory.addItem(BlockType.VERT_PLANK_NS, 16);

// ——— World & Player ———
const world = new World(scene, WORLD_SEED);
const player = new Player(camera, world, inventory);
const spawnX = 0.5;
const spawnZ = 0.5;

// ——— Nature Renderer (realistic world) ———
const natureRenderer = new NatureRenderer(scene, WORLD_SEED);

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
    try {
        treeChopManager = new TreeChopManager(scene, natureRenderer, {
            onTreeFallStart: () => {
                sound.playTreeCreak();
            },
            onToppledPiece: ({ x, z, barkColor, species, trunkRadius, stumpLen, stumpBaseY }) => {
                // Only spawn the stump; the tree itself falls via animation
                treePieceManager.spawnStump(x, stumpBaseY, z, barkColor, Math.max(0.12, trunkRadius * 0.9), Math.max(0.4, stumpLen));
                natureRenderer.removeGrassAt(x, z, 1.3);
            },
            onTreeFallen: ({ pivot, treeGroup, species, barkColor, trunkRadius, height, treeBaseY, fallDir }) => {
                // Tree has finished falling — award wood resources based on size
                const treeSize = getTreeSize(trunkRadius);
                const yields = TreeWoodYield[treeSize];
                const woodAmount = yields.wood;
                inventory.addResource(ResourceType.WOOD, woodAmount);
                showResourceGain(ResourceType.WOOD, woodAmount);
                updateResourceHUD();

                // Clean up the fallen tree visual after a moment
                setTimeout(() => {
                    if (pivot.parent) pivot.parent.remove(pivot);
                }, 2000);
            },
        });
    } catch (err) {
        console.error('[Main] TreeChopManager initialization failed', err);
    }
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

// Fallback: if onReady never fires within 30 s, force-hide the loading screen
setTimeout(() => {
    if (!natureReady) {
        console.warn('[Main] onReady never fired — forcing loading screen hide after 30s timeout');
        if (loadingStatus) loadingStatus.textContent = 'Done! (fallback)';
        if (loadingScreen) loadingScreen.classList.add('hidden');
        setTimeout(() => { if (loadingScreen) loadingScreen.style.display = 'none'; }, 900);
    }
}, 30000);

// Use nature terrain for spawn height
const spawnY = natureRenderer.getSpawnHeight(spawnX, spawnZ);
player.position.set(spawnX, spawnY, spawnZ);
player.spawnPoint.set(spawnX, spawnY, spawnZ);
scene.add(player.highlightBox);
scene.add(player.placementPreview);
scene.add(player.mineBreakOverlay);

// ——— Dropped Items & Mobs ———
const droppedItems = new DroppedItemManager(scene, world);
const mobManager = new MobManager(scene, world);

// ——— Placed Block Visual Manager ———
// The old chunk mesh system is hidden; this renders player-placed blocks as cubes.
class PlacedBlockManager {
    constructor(scene) {
        this.scene = scene;
        this.blocks = new Map(); // "x,y,z" → THREE.Mesh | THREE.Group
        this._boxGeo = new THREE.BoxGeometry(1, 1, 1);
        this._slabGeo = new THREE.BoxGeometry(1, 0.5, 1);
        this._plankBeamNSGeo = new THREE.BoxGeometry(0.5, 0.0625, 1);  // half-wide X, 1/16 tall, full Z
        this._plankBeamEWGeo = new THREE.BoxGeometry(1, 0.0625, 0.5);  // full X, 1/16 tall, half-wide Z
        this._plankBeamNSDoubleGeo = new THREE.BoxGeometry(1, 0.0625, 1);  // full X, 1/16 tall, full Z
        this._plankBeamEWDoubleGeo = new THREE.BoxGeometry(1, 0.0625, 1);  // full X, 1/16 tall, full Z
        // Vertical plank geometries (wall panels)
        this._vertNSGeo = new THREE.BoxGeometry(0.5, 1, 0.0625);       // half X, full Y, thin Z
        this._vertEWGeo = new THREE.BoxGeometry(0.0625, 1, 0.5);       // thin X, full Y, half Z
        this._vertNSDoubleGeo = new THREE.BoxGeometry(1, 1, 0.0625);   // full X, full Y, thin Z
        this._vertEWDoubleGeo = new THREE.BoxGeometry(0.0625, 1, 1);   // thin X, full Y, full Z
    }

    _key(x, y, z) { return `${x},${y},${z}`; }

    _getMats(blockType) {
        // Use the procedural textured materials from the texture system
        const mats = getBlockMaterials(blockType);
        if (mats) return mats;
        // Fallback: simple color-based materials if texture system has no entry
        const data = BlockData[blockType];
        if (!data) return null;
        return [
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.top }),
            new THREE.MeshLambertMaterial({ color: data.bottom }),
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.side }),
        ];
    }

    _getGeo(blockType) {
        if (blockType === BlockType.PLANK_BEAM_NS || blockType === BlockType.BIRCH_PLANK_BEAM_NS || blockType === BlockType.SPRUCE_PLANK_BEAM_NS)
            return this._plankBeamNSGeo;
        if (blockType === BlockType.PLANK_BEAM_EW || blockType === BlockType.BIRCH_PLANK_BEAM_EW || blockType === BlockType.SPRUCE_PLANK_BEAM_EW)
            return this._plankBeamEWGeo;
        if (blockType === BlockType.PLANK_BEAM_NS_DOUBLE || blockType === BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE || blockType === BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE)
            return this._plankBeamNSDoubleGeo;
        if (blockType === BlockType.PLANK_BEAM_EW_DOUBLE || blockType === BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE || blockType === BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE)
            return this._plankBeamEWDoubleGeo;
        // Vertical planks
        if (blockType === BlockType.VERT_PLANK_NS || blockType === BlockType.BIRCH_VERT_PLANK_NS || blockType === BlockType.SPRUCE_VERT_PLANK_NS)
            return this._vertNSGeo;
        if (blockType === BlockType.VERT_PLANK_EW || blockType === BlockType.BIRCH_VERT_PLANK_EW || blockType === BlockType.SPRUCE_VERT_PLANK_EW)
            return this._vertEWGeo;
        if (blockType === BlockType.VERT_PLANK_NS_DOUBLE || blockType === BlockType.BIRCH_VERT_PLANK_NS_DOUBLE || blockType === BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE)
            return this._vertNSDoubleGeo;
        if (blockType === BlockType.VERT_PLANK_EW_DOUBLE || blockType === BlockType.BIRCH_VERT_PLANK_EW_DOUBLE || blockType === BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE)
            return this._vertEWDoubleGeo;
        if (blockType === BlockType.OAK_SLAB || blockType === BlockType.COBBLE_SLAB) return this._slabGeo;
        if (blockType === BlockType.ENCHANTING_TABLE) return new THREE.BoxGeometry(1, 0.75, 1);
        return this._boxGeo;
    }

    _isBeam(blockType) {
        return this._isNSBeam(blockType) || this._isEWBeam(blockType);
    }
    _isNSBeam(bt) {
        return [BlockType.PLANK_BEAM_NS, BlockType.BIRCH_PLANK_BEAM_NS, BlockType.SPRUCE_PLANK_BEAM_NS,
                BlockType.PLANK_BEAM_NS_DOUBLE, BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE, BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE].includes(bt);
    }
    _isEWBeam(bt) {
        return [BlockType.PLANK_BEAM_EW, BlockType.BIRCH_PLANK_BEAM_EW, BlockType.SPRUCE_PLANK_BEAM_EW,
                BlockType.PLANK_BEAM_EW_DOUBLE, BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE, BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE].includes(bt);
    }
    _isDoubleBeam(bt) {
        return [BlockType.PLANK_BEAM_NS_DOUBLE, BlockType.PLANK_BEAM_EW_DOUBLE,
                BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE, BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE,
                BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE, BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE].includes(bt);
    }
    // Vertical plank helpers
    _isVertPlank(bt) { return this._isVertNS(bt) || this._isVertEW(bt); }
    _isVertNS(bt) {
        return [BlockType.VERT_PLANK_NS, BlockType.BIRCH_VERT_PLANK_NS, BlockType.SPRUCE_VERT_PLANK_NS,
                BlockType.VERT_PLANK_NS_DOUBLE, BlockType.BIRCH_VERT_PLANK_NS_DOUBLE, BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE].includes(bt);
    }
    _isVertEW(bt) {
        return [BlockType.VERT_PLANK_EW, BlockType.BIRCH_VERT_PLANK_EW, BlockType.SPRUCE_VERT_PLANK_EW,
                BlockType.VERT_PLANK_EW_DOUBLE, BlockType.BIRCH_VERT_PLANK_EW_DOUBLE, BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE].includes(bt);
    }
    _isDoubleVert(bt) {
        return [BlockType.VERT_PLANK_NS_DOUBLE, BlockType.VERT_PLANK_EW_DOUBLE,
                BlockType.BIRCH_VERT_PLANK_NS_DOUBLE, BlockType.BIRCH_VERT_PLANK_EW_DOUBLE,
                BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE, BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE].includes(bt);
    }

    _getYOffset(blockType) {
        if (this._isBeam(blockType)) return 0.03125; // 0.0625/2
        if (this._isVertPlank(blockType)) return 0.5; // centered vertically
        if (blockType === BlockType.OAK_SLAB || blockType === BlockType.COBBLE_SLAB) return 0.25;
        if (blockType === BlockType.ENCHANTING_TABLE) return 0.375;
        return 0.5;
    }

    add(x, y, z, blockType) {
        const key = this._key(x, y, z);
        // Remove existing if any
        this.remove(x, y, z);

        const mats = this._getMats(blockType);
        if (!mats) return; // unknown block type

        const yOff = this._getYOffset(blockType);

        // Double beams: single full-width mesh (1 block × 2 blocks × 1/16)
        if (this._isDoubleBeam(blockType)) {
            const geo = this._getGeo(blockType);
            const mesh = new THREE.Mesh(geo, mats);
            mesh.position.set(x + 0.5, y + yOff, z + 0.5);
            mesh.castShadow = false;
            mesh.receiveShadow = true;
            this.scene.add(mesh);
            this.blocks.set(key, mesh);
            return;
        }

        // Single beams: left-aligned
        if (this._isNSBeam(blockType) || this._isEWBeam(blockType)) {
            const geo = this._getGeo(blockType);
            const mesh = new THREE.Mesh(geo, mats);
            let px = this._isNSBeam(blockType) ? (x + 0.25) : (x + 0.5);
            let pz = this._isEWBeam(blockType) ? (z + 0.25) : (z + 0.5);
            mesh.position.set(px, y + yOff, pz);
            mesh.castShadow = false;
            mesh.receiveShadow = true;
            this.scene.add(mesh);
            this.blocks.set(key, mesh);
            return;
        }

        // Vertical planks — flush to edge on thin axis, left-aligned on width
        if (this._isVertPlank(blockType)) {
            const T = 0.0625;
            const geo = this._getGeo(blockType);
            const mesh = new THREE.Mesh(geo, mats);
            if (this._isDoubleVert(blockType)) {
                // Full-width, flush to edge
                const px = this._isVertNS(blockType) ? (x + 0.5) : (x + T / 2);
                const pz = this._isVertNS(blockType) ? (z + T / 2) : (z + 0.5);
                mesh.position.set(px, y + 0.5, pz);
            } else if (this._isVertNS(blockType)) {
                mesh.position.set(x + 0.25, y + 0.5, z + T / 2);
            } else {
                mesh.position.set(x + T / 2, y + 0.5, z + 0.25);
            }
            mesh.castShadow = false;
            mesh.receiveShadow = true;
            this.scene.add(mesh);
            this.blocks.set(key, mesh);
            return;
        }

        // Default blocks
        const geo = this._getGeo(blockType);
        const mesh = new THREE.Mesh(geo, mats);
        mesh.position.set(x + 0.5, y + yOff, z + 0.5);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        this.blocks.set(key, mesh);
    }

    remove(x, y, z) {
        const key = this._key(x, y, z);
        const mesh = this.blocks.get(key);
        if (mesh !== undefined) {
            if (mesh) this.scene.remove(mesh);
            this.blocks.delete(key);
        }
    }

    /** Register a block position for collision without rendering a visible cube (used by log placement). */
    addInvisible(x, y, z) {
        const key = this._key(x, y, z);
        if (!this.blocks.has(key)) {
            this.blocks.set(key, null); // null = no mesh, but key exists for collision checks
        }
    }
}

const placedBlockManager = new PlacedBlockManager(scene);

const spawnPortal = {
    baseX: Math.floor(spawnX) + 8,
    baseY: Math.max(2, Math.floor(spawnY) - 1),
    baseZ: Math.floor(spawnZ) + 3,
    axis: 'x',
};

function placePortalNearSpawn() {
    const { baseX, baseY, baseZ, axis } = spawnPortal;

    // Small platform for reliable footing
    for (let dx = -1; dx <= 4; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
            world.setBlock(baseX + dx, baseY - 1, baseZ + dz, BlockType.STONE_BRICKS);
            placedBlockManager.add(baseX + dx, baseY - 1, baseZ + dz, BlockType.STONE_BRICKS);
        }
    }

    // Frame + interior portal blocks (pre-lit)
    for (let dy = 0; dy < 5; dy++) {
        for (let d = 0; d < 4; d++) {
            const isFrame = dy === 0 || dy === 4 || d === 0 || d === 3;
            const wx = axis === 'x' ? baseX + d : baseX;
            const wz = axis === 'x' ? baseZ : baseZ + d;
            const type = isFrame ? BlockType.OBSIDIAN : BlockType.PORTAL;
            world.setBlock(wx, baseY + dy, wz, type);
            placedBlockManager.add(wx, baseY + dy, wz, type);
        }
    }

    // Tell world where to return when coming back from Nether
    world.overworldPortalReturn = {
        x: baseX + 1.5,
        y: baseY + 2.1,
        z: baseZ + 0.5,
        baseX,
        baseY,
        baseZ,
        axis,
    };
}

placePortalNearSpawn();

// ——— Tree Chopping Manager ———
let treeChopManager = null; // initialised after natureRenderer is ready
const TREE_PIECE_IDS = new Set([ItemType.LOG_PIECE_LARGE, ItemType.LOG_PIECE_MEDIUM, ItemType.LOG_PIECE_SMALL]);

// Wire up player block placement callbacks
player.onBlockPlace = (x, y, z, blockType, heldItem) => {
    if (blockType === ItemType.FALLEN_TREE) {
        // Place a full standing tree at this position
        const meta = heldItem?.meta || (fallenTreeQueue.length > 0 ? fallenTreeQueue.shift() : { species: 'oak', barkColor: 0x6b4226 });
        const rng = new SeededRandom(Math.floor(Math.random() * 999999));
        const groundY = natureRenderer.getHeightAt(x + 0.5, z + 0.5) || y;
        const treeGroup = buildTree(meta.species, x + 0.5, groundY, z + 0.5, rng);
        if (treeGroup) {
            scene.add(treeGroup);
            // Store metadata for removal
            placedTreeMeta.set(`${x},${y},${z}`, { treeGroup, species: meta.species, barkColor: meta.barkColor });
            // Add invisible collision block
            placedBlockManager.addInvisible(x, y, z);
            natureRenderer.removeGrassAt(x + 0.5, z + 0.5, 1.5);
        }
    } else if (blockType === ItemType.LOG || TREE_PIECE_IDS.has(blockType)) {
        // Use LogBlockManager for natural cylindrical shape
        const metaQueue = getPieceQueue(blockType);
        const meta = heldItem?.meta || (metaQueue.length > 0 ? metaQueue.shift() : { barkColor: 0x6b4226, species: 'oak', itemId: blockType });
        logBlockManager.add(x, y, z, meta.barkColor, meta.species, meta.itemId || blockType, logPlacementAxis);
        placedLogMeta.set(`${x},${y},${z}`, { ...meta, itemId: meta.itemId || blockType, axis: logPlacementAxis });
        // Also tell placedBlockManager about it for collision purposes
        placedBlockManager.addInvisible(x, y, z);
        natureRenderer.removeGrassAt(x + 0.5, z + 0.5, 0.7);
    } else {
        placedBlockManager.add(x, y, z, blockType);
        // Remove grass at the placed block position
        natureRenderer.removeGrassAt(x + 0.5, z + 0.5, 0.7);
    }
};

player.onBlockRemove = (x, y, z) => {
    // Check if this was a placed tree
    const treeKey = `${x},${y},${z}`;
    const tm = placedTreeMeta.get(treeKey);
    if (tm) {
        scene.remove(tm.treeGroup);
        placedTreeMeta.delete(treeKey);
        // Give back a FALLEN_TREE item with species meta
        inventory.addItem(ItemType.FALLEN_TREE, 1, { species: tm.species, barkColor: tm.barkColor });
    }
    // Check if this was a placed log
    const logKey = `${x},${y},${z}`;
    const lm = placedLogMeta.get(logKey);
    if (lm) {
        logBlockManager.remove(x, y, z);
        placedLogMeta.delete(logKey);
        // Drop the log back as an item
        spawnLogDrop(x + 0.5, y + 0.5, z + 0.5, lm.barkColor, lm.species, lm.itemId || ItemType.LOG);
    }
    placedBlockManager.remove(x, y, z);
};

// ——— Log Drop System ———
// Logs are special dropped items with a cylindrical mesh matching the tree bark colour.
// We track each log's metadata (bark colour, species) so placement uses the right look.
const logDropMeta = new Map(); // droppedItem → { barkColor, species }

// ——— Tree Ring Texture for Log End Caps ———
const _ringTextureCache = new Map();
function createRingTexture(barkColor, size = 128) {
    const key = typeof barkColor === 'number' ? barkColor : new THREE.Color(barkColor).getHex();
    if (_ringTextureCache.has(key)) return _ringTextureCache.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const bark = new THREE.Color(key);
    const cx = size / 2, cy = size / 2;
    const maxR = size / 2;

    // Inner wood base colour (much lighter than bark)
    const woodBase = bark.clone().multiplyScalar(1.8);
    woodBase.r = Math.min(1, woodBase.r + 0.15);
    woodBase.g = Math.min(1, woodBase.g + 0.12);
    woodBase.b = Math.min(1, woodBase.b + 0.03);

    const toCSS = (c) => `rgb(${Math.min(255, Math.floor(c.r * 255))},${Math.min(255, Math.floor(c.g * 255))},${Math.min(255, Math.floor(c.b * 255))})`;

    // Fill with wood base
    ctx.fillStyle = toCSS(woodBase);
    ctx.fillRect(0, 0, size, size);

    // Draw growth rings (alternating light/dark bands)
    const numRings = 10;
    for (let i = 1; i <= numRings; i++) {
        const t = i / (numRings + 0.5);
        const ringR = maxR * t;
        const darken = (i % 2 === 0) ? 0.72 : 0.86;
        const ringColor = woodBase.clone().multiplyScalar(darken);
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = toCSS(ringColor);
        ctx.lineWidth = Math.max(1.2, maxR / numRings * 0.35);
        ctx.stroke();
    }

    // Pith (dark centre dot)
    const pith = bark.clone().multiplyScalar(0.55);
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, maxR * 0.05), 0, Math.PI * 2);
    ctx.fillStyle = toCSS(pith);
    ctx.fill();

    // Outer bark-edge ring
    const barkEdge = bark.clone().multiplyScalar(0.75);
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * 0.95, 0, Math.PI * 2);
    ctx.strokeStyle = toCSS(barkEdge);
    ctx.lineWidth = Math.max(2, maxR * 0.1);
    ctx.stroke();

    const texture = new THREE.CanvasTexture(canvas);
    _ringTextureCache.set(key, texture);
    return texture;
}

function spawnLogDrop(x, y, z, barkColor, species, itemId = ItemType.LOG) {
    // Create a cylindrical log mesh instead of a generic box
    const radius = itemId === ItemType.LOG_PIECE_LARGE ? 0.17 : itemId === ItemType.LOG_PIECE_MEDIUM ? 0.145 : 0.12;
    const logLen = itemId === ItemType.LOG_PIECE_LARGE ? 0.62 : itemId === ItemType.LOG_PIECE_MEDIUM ? 0.42 : 0.28;
    const geo = new THREE.CylinderGeometry(radius, radius * 1.08, logLen, 8, 1);

    // Bark vertex colours for the barrel
    const positions = geo.getAttribute('position');
    const colors = new Float32Array(positions.count * 3);
    const bark = new THREE.Color(barkColor);
    for (let i = 0; i < positions.count; i++) {
        colors[i * 3] = bark.r;
        colors[i * 3 + 1] = bark.g;
        colors[i * 3 + 2] = bark.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const barkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85, metalness: 0 });
    const ringTex = createRingTexture(barkColor);
    const capMat = new THREE.MeshStandardMaterial({ map: ringTex, roughness: 0.85, metalness: 0 });
    const mesh = new THREE.Mesh(geo, [barkMat, capMat, capMat]);
    // Lay on side for natural look
    mesh.rotation.z = Math.PI / 2;
    mesh.castShadow = true;

    // Wrap in a group so dropped item spinning looks right
    const group = new THREE.Group();
    group.add(mesh);

    // Spawn via the dropped items system (with custom mesh)
    const item = droppedItems.spawnCustom(itemId, 1, x, y, z, group);

    // Attach metadata for pickup transfer
    if (item) {
        item.meta = { barkColor, species, itemId };
        logDropMeta.set(item, { barkColor, species });
    }
}

// ——— Log Placement (Natural Shape) ———
// When placing a LOG item, render a full-size cylindrical log instead of a cube.
class LogBlockManager {
    constructor(scene) {
        this.scene = scene;
        this.logs = new Map(); // "x,y,z" → { mesh, barkColor, species }
    }

    _key(x, y, z) { return `${x},${y},${z}`; }

    add(x, y, z, barkColor, species, itemId = ItemType.LOG) {
        const key = this._key(x, y, z);
        this.remove(x, y, z);

        const sp = TreeSpecies[species];
        const color = barkColor || (sp ? sp.bark : 0x6b4226);

        const radius = itemId === ItemType.LOG_PIECE_LARGE ? 0.32 : itemId === ItemType.LOG_PIECE_MEDIUM ? 0.28 : itemId === ItemType.LOG_PIECE_SMALL ? 0.24 : 0.42;
        const height = itemId === ItemType.LOG_PIECE_LARGE ? 1.7 : itemId === ItemType.LOG_PIECE_MEDIUM ? 1.2 : itemId === ItemType.LOG_PIECE_SMALL ? 0.85 : 1.0;
        const geo = new THREE.CylinderGeometry(radius * 0.92, radius, height, 10, 1);

        // Bark vertex colours for the barrel
        const positions = geo.getAttribute('position');
        const colors = new Float32Array(positions.count * 3);
        const bark = new THREE.Color(color);

        for (let i = 0; i < positions.count; i++) {
            const py = positions.getY(i);
            const isEndCap = Math.abs(py) > height * 0.45;
            const shade = isEndCap ? bark : bark.clone().multiplyScalar(0.85 + Math.random() * 0.3);
            colors[i * 3] = Math.min(1, shade.r);
            colors[i * 3 + 1] = Math.min(1, shade.g);
            colors[i * 3 + 2] = Math.min(1, shade.b);
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        const barkMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: true,
            roughness: 0.88,
            metalness: 0,
        });
        const ringTex = createRingTexture(color);
        const capMat = new THREE.MeshStandardMaterial({ map: ringTex, roughness: 0.85, metalness: 0 });

        const mesh = new THREE.Mesh(geo, [barkMat, capMat, capMat]);
        mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
        // Apply axis orientation: 0 = Y (vertical, default), 1 = X (horizontal), 2 = Z (horizontal)
        const axis = arguments.length >= 7 ? arguments[6] : 0;
        if (axis === 1) {
            mesh.rotation.z = Math.PI * 0.5; // horizontal along X
        } else if (axis === 2) {
            mesh.rotation.x = Math.PI * 0.5; // horizontal along Z
        }
        // axis === 0: CylinderGeometry is already vertical
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        this.logs.set(key, { mesh, barkColor: color, species, itemId });
    }

    remove(x, y, z) {
        const key = this._key(x, y, z);
        const entry = this.logs.get(key);
        if (entry) {
            this.scene.remove(entry.mesh);
            entry.mesh.geometry.dispose();
            const mats = Array.isArray(entry.mesh.material) ? entry.mesh.material : [entry.mesh.material];
            mats.forEach(m => { if (m && m.dispose) m.dispose(); });
            this.logs.delete(key);
        }
    }
}

const logBlockManager = new LogBlockManager(scene);

// Log placement axis: 0 = vertical (Y), 1 = horizontal-X, 2 = horizontal-Z
let logPlacementAxis = 0;
const LOG_AXIS_LABELS = ['Vertical (Y)', 'Horizontal (X)', 'Horizontal (Z)'];

// Per-log metadata for placed logs (bark colour + species)
const placedLogMeta = new Map(); // "x,y,z" → { barkColor, species, axis }
const placedTreeMeta = new Map(); // "x,y,z" → { treeGroup, species, barkColor }

// Queue of log colours: when a LOG is picked up, push metadata; when placed, shift
const logColorQueue = [];
const pieceLargeQueue = [];
const pieceMediumQueue = [];
const pieceSmallQueue = [];

function getPieceQueue(itemId) {
    if (itemId === ItemType.LOG_PIECE_LARGE) return pieceLargeQueue;
    if (itemId === ItemType.LOG_PIECE_MEDIUM) return pieceMediumQueue;
    if (itemId === ItemType.LOG_PIECE_SMALL) return pieceSmallQueue;
    return logColorQueue;
}

class TreePieceManager {
    constructor(scene) {
        this.scene = scene;
        this.pieces = [];
        this.stumps = [];
        this._raycaster = new THREE.Raycaster();
        this._dir = new THREE.Vector3();
    }

    _sizeFor(itemId) {
        if (itemId === ItemType.LOG_PIECE_LARGE) return { radius: 0.33, length: 1.7 };
        if (itemId === ItemType.LOG_PIECE_MEDIUM) return { radius: 0.28, length: 1.2 };
        if (itemId === ItemType.LOG_PIECE_SMALL) return { radius: 0.24, length: 0.85 };
        return { radius: 0.2, length: 0.75 };
    }

    spawn(itemId, x, y, z, barkColor, species, options = {}) {
        const size = this._sizeFor(itemId);
        const geo = new THREE.CylinderGeometry(size.radius * 0.92, size.radius, size.length, 10, 1);
        const bark = new THREE.Color(barkColor || 0x6b4226).multiplyScalar(0.82);

        const pos = geo.getAttribute('position');
        const colors = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
            colors[i * 3] = bark.r;
            colors[i * 3 + 1] = bark.g;
            colors[i * 3 + 2] = bark.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        const barkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0 });
        const ringTex = createRingTexture(barkColor || 0x6b4226);
        const capMat = new THREE.MeshStandardMaterial({ map: ringTex, roughness: 0.85, metalness: 0 });
        const mesh = new THREE.Mesh(geo, [barkMat, capMat, capMat]);
        mesh.rotation.z = Math.PI * 0.5;
        mesh.rotation.y = Math.random() * Math.PI;
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.treePiece = true;
        this.scene.add(mesh);

        this.pieces.push({
            mesh,
            itemId,
            barkColor: barkColor || 0x6b4226,
            species: species || 'oak',
            age: 0,
            baseY: y,
            velocity: options.velocity ? options.velocity.clone() : new THREE.Vector3(0, 0, 0),
            spin: options.spin || (Math.random() - 0.5) * 3,
            airborne: !!options.velocity,
        });
    }

    spawnStump(x, y, z, barkColor, radius = 0.22, height = 0.7) {
        const geo = new THREE.CylinderGeometry(radius * 0.9, radius, height, 10, 1);
        const bark = new THREE.Color(barkColor || 0x6b4226).multiplyScalar(0.7);

        const pos = geo.getAttribute('position');
        const colors = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
            const py = pos.getY(i);
            const isTopCap = py > height * 0.45;
            const shade = isTopCap ? bark : bark.clone().multiplyScalar(0.85 + Math.random() * 0.2);
            colors[i * 3] = Math.min(1, shade.r);
            colors[i * 3 + 1] = Math.min(1, shade.g);
            colors[i * 3 + 2] = Math.min(1, shade.b);
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        const barkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.93, metalness: 0 });
        const ringTex = createRingTexture(barkColor || 0x6b4226);
        const capMat = new THREE.MeshStandardMaterial({ map: ringTex, roughness: 0.85, metalness: 0 });
        // Bottom cap buried in ground uses bark; top cap shows rings
        const bottomMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.93, metalness: 0 });
        const mesh = new THREE.Mesh(geo, [barkMat, capMat, bottomMat]);
        mesh.position.set(x, y + height * 0.5, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        this.stumps.push(mesh);
    }

    _raycast(camera, reach = 6) {
        if (this.pieces.length === 0) return null;
        camera.getWorldDirection(this._dir);
        this._raycaster.set(camera.position, this._dir);
        this._raycaster.far = reach;
        const meshes = this.pieces.map(p => p.mesh);
        const hits = this._raycaster.intersectObjects(meshes, false);
        if (!hits.length) return null;
        const hitMesh = hits[0].object;
        const piece = this.pieces.find(p => p.mesh === hitMesh);
        return piece ? { piece, hit: hits[0] } : null;
    }

    tryPickup(camera, inventory) {
        const r = this._raycast(camera, 6);
        if (!r) return false;
        const piece = r.piece;
        const meta = { species: piece.species, barkColor: piece.barkColor };
        const remaining = inventory.addItem(piece.itemId, 1, meta);
        if (remaining > 0) return false;
        const q = getPieceQueue(piece.itemId);
        q.push({ barkColor: piece.barkColor, species: piece.species, itemId: piece.itemId });
        this.remove(piece);
        return true;
    }

    tryChop(camera) {
        const r = this._raycast(camera, 6);
        if (!r) return false;
        const piece = r.piece;
        const p = piece.mesh.position;
        const jitter = () => (Math.random() - 0.5) * 0.4;

        if (piece.itemId === ItemType.LOG_PIECE_LARGE) {
            // Large log → several small pickupable LOG drops
            this.remove(piece);
            const numLogs = 2 + Math.floor(Math.random() * 2); // 2-3
            for (let i = 0; i < numLogs; i++) {
                spawnLogDrop(p.x + jitter(), p.y + 0.08, p.z + jitter(), piece.barkColor, piece.species, ItemType.LOG);
            }
            return true;
        }
        // Any other piece type → single LOG drop
        if (piece.itemId === ItemType.LOG_PIECE_MEDIUM || piece.itemId === ItemType.LOG_PIECE_SMALL) {
            this.remove(piece);
            spawnLogDrop(p.x + jitter() * 0.5, p.y + 0.05, p.z + jitter() * 0.5, piece.barkColor, piece.species, ItemType.LOG);
            return true;
        }
        return false;
    }

    remove(piece) {
        this.scene.remove(piece.mesh);
        piece.mesh.geometry.dispose();
        const mats = Array.isArray(piece.mesh.material) ? piece.mesh.material : [piece.mesh.material];
        mats.forEach(m => { if (m && m.dispose) m.dispose(); });
        const idx = this.pieces.indexOf(piece);
        if (idx !== -1) this.pieces.splice(idx, 1);
    }

    update(dt) {
        for (const p of this.pieces) {
            p.age += dt;
            if (p.airborne) {
                p.velocity.y -= 9.8 * dt;
                p.mesh.position.addScaledVector(p.velocity, dt);
                p.mesh.rotation.y += p.spin * dt;
                if (p.mesh.position.y <= p.baseY) {
                    p.mesh.position.y = p.baseY;
                    p.airborne = false;
                    p.velocity.set(0, 0, 0);
                }
            } else {
                const bob = Math.sin(p.age * 2.4) * 0.04;
                p.mesh.position.y = p.baseY + bob;
            }
        }
    }
}

const treePieceManager = new TreePieceManager(scene);

// ——— Fallen Tree Manager (whole trees lying on the ground) ———
const _ftRaycaster = new THREE.Raycaster();
const _ftDir = new THREE.Vector3();

class FallenTreeManager {
    constructor(scene) {
        this.scene = scene;
        /** @type {Array<{pivot:THREE.Group, meta:{species:string, barkColor:number, trunkRadius:number, height:number, treeBaseY:number, fallDir:{x:number,y:number,z:number}}}>} */
        this.fallen = [];
    }

    /** Register a tree pivot group that has finished falling */
    register(pivot, meta) {
        pivot.userData.fallenTree = true;
        this.fallen.push({ pivot, meta, stage: 0 }); // stage 0 = with foliage, 1 = stripped trunk
    }

    /** Raycast from camera and try to pick up a fallen tree.  Returns true if consumed. */
    tryPickup(camera, inventory, reach = 8) {
        if (this.fallen.length === 0) return false;

        camera.getWorldDirection(_ftDir);
        _ftRaycaster.set(camera.position, _ftDir);
        _ftRaycaster.far = reach;

        // Collect all meshes from all fallen tree pivots
        const meshToPivot = new Map();
        for (const entry of this.fallen) {
            entry.pivot.traverse(child => {
                if (child.isMesh || child.isInstancedMesh) {
                    meshToPivot.set(child, entry);
                }
            });
        }
        if (meshToPivot.size === 0) return false;

        const meshes = Array.from(meshToPivot.keys());
        const hits = _ftRaycaster.intersectObjects(meshes, false);
        if (!hits.length) return false;

        const entry = meshToPivot.get(hits[0].object);
        if (!entry) return false;

        // Try adding to inventory with species metadata
        const meta = { species: entry.meta.species, barkColor: entry.meta.barkColor };
        const remaining = inventory.addItem(ItemType.FALLEN_TREE, 1, meta);
        if (remaining > 0) return false;

        // Store metadata for placement (fallback for old queue system)
        const q = fallenTreeQueue;
        q.push({ ...entry.meta });

        // Remove from scene
        this.scene.remove(entry.pivot);
        const idx = this.fallen.indexOf(entry);
        if (idx !== -1) this.fallen.splice(idx, 1);
        return true;
    }

    /** Raycast from camera and try to chop a fallen tree. Returns result object or false.
     *  Stage 0 → strip foliage, become stripped trunk (returns { stripped: true })
     *  Stage 1 → break into two log pieces (returns { chopped: true, ... })
     */
    tryChop(camera, reach = 6) {
        if (this.fallen.length === 0) return false;

        camera.getWorldDirection(_ftDir);
        _ftRaycaster.set(camera.position, _ftDir);
        _ftRaycaster.far = reach;

        const meshToPivot = new Map();
        for (const entry of this.fallen) {
            entry.pivot.traverse(child => {
                if (child.isMesh || child.isInstancedMesh) {
                    meshToPivot.set(child, entry);
                }
            });
        }
        if (meshToPivot.size === 0) return false;

        const meshes = Array.from(meshToPivot.keys());
        const hits = _ftRaycaster.intersectObjects(meshes, false);
        if (!hits.length) return false;

        const entry = meshToPivot.get(hits[0].object);
        if (!entry) return false;

        if (entry.stage === 0) {
            // Stage 0: strip foliage — remove leaf meshes, keep trunk
            const toRemove = [];
            entry.pivot.traverse(child => {
                if (child.userData && child.userData.part === 'leaves') {
                    toRemove.push(child);
                }
            });
            for (const leaf of toRemove) {
                if (leaf.parent) leaf.parent.remove(leaf);
                if (leaf.geometry) leaf.geometry.dispose();
                if (leaf.material) {
                    if (Array.isArray(leaf.material)) leaf.material.forEach(m => m.dispose());
                    else leaf.material.dispose();
                }
            }
            entry.stage = 1;
            return { stripped: true };
        }

        // Stage 1: break the stripped trunk into two large log pieces
        const pivotPos = entry.pivot.position.clone();
        const result = {
            chopped: true,
            species: entry.meta.species,
            barkColor: entry.meta.barkColor,
            trunkRadius: entry.meta.trunkRadius,
            height: entry.meta.height,
            pivotPos,
        };

        // Remove from scene
        this.scene.remove(entry.pivot);
        const idx = this.fallen.indexOf(entry);
        if (idx !== -1) this.fallen.splice(idx, 1);

        return result;
    }
}

const fallenTreeManager = new FallenTreeManager(scene);

// Queue of tree metadata: when a FALLEN_TREE is picked up, push metadata; when placed, shift
const fallenTreeQueue = [];

class TorchLightManager {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        this.lights = new Map();
        this.scanTimer = 0;
    }

    update(dt, playerPos) {
        this.scanTimer += dt;
        if (this.scanTimer < 0.5) return;
        this.scanTimer = 0;

        const px = Math.floor(playerPos.x);
        const py = Math.floor(playerPos.y);
        const pz = Math.floor(playerPos.z);
        const radius = 14;
        const vRadius = 8;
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

    playTreeCreak() {
        this.noise({ duration: 0.18, gain: 0.05 });
        this.tone({ freq: 160, slideTo: 95, duration: 0.32, type: 'sawtooth', gain: 0.05 });
        this.tone({ freq: 110, slideTo: 72, duration: 0.42, type: 'triangle', gain: 0.04 });
    }
}

const sound = new SoundManager();
document.addEventListener('pointerdown', () => sound.unlock(), { once: true });
document.addEventListener('keydown', () => sound.unlock(), { once: true });

// ——— Background Music ———
const musicSystem = {
    audio: null,
    playing: false,
    mode: 'overworld',
    cooldownTimer: 0,         // seconds until next track can start
    minCooldown: 120,         // minimum 2 min between tracks
    maxCooldown: 420,         // maximum 7 min between tracks
    overworldTracks: ['music/overworld/daytime_ambiance.wav', 'music/overworld/piano_ambiance.wav', 'music/overworld/beeps.wav', 'music/overworld/soft_bells.wav'],
    volume: 0.3,
    unlocked: false,

    init() {
        // Schedule first track after a short initial delay (30-90s)
        this.cooldownTimer = 30 + Math.random() * 60;
    },

    unlock() { this.unlocked = true; },

    stopCurrentTrack() {
        if (this.audio) {
            this.audio.pause();
            this.audio.currentTime = 0;
        }
        this.audio = null;
        this.playing = false;
    },

    update(dt, isDaytime) {
        if (!this.unlocked) return;

        // If currently playing, check if track ended
        if (this.playing) {
            if (this.audio && this.audio.ended) {
                this.playing = false;
                this.audio = null;
                // Set cooldown before next track
                this.cooldownTimer = this.minCooldown + Math.random() * (this.maxCooldown - this.minCooldown);
            }
            return;
        }

        // Count down cooldown
        this.cooldownTimer -= dt;
        if (this.cooldownTimer > 0) return;

        // Overworld tracks only play during day
        if (this.mode === 'overworld' && !isDaytime) {
            this.cooldownTimer = 10; // re-check in 10s
            return;
        }

        const tracks = this.overworldTracks;
        if (!tracks || tracks.length === 0) {
            this.cooldownTimer = 20;
            return;
        }

        // Pick and play a random track
        const track = tracks[Math.floor(Math.random() * tracks.length)];
        this.audio = new Audio(track);
        this.audio.volume = this.volume;
        this.playing = true; // set immediately to prevent double-play
        this.audio.play().catch(() => {
            // Autoplay blocked — retry later
            this.playing = false;
            this.audio = null;
            this.cooldownTimer = 5;
        });
    }
};
musicSystem.init();
document.addEventListener('pointerdown', () => musicSystem.unlock(), { once: true });
document.addEventListener('keydown', () => musicSystem.unlock(), { once: true });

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

    // PBR materials for proper light reflection
    const handleMat = new THREE.MeshStandardMaterial({ color: STICK_COLOR, roughness: 0.82, metalness: 0.0 });
    const headMat   = new THREE.MeshStandardMaterial({ color: headColor, roughness: 0.28, metalness: 0.7 });
    const darkMat   = new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.35, metalness: 0.6 });

    // ── Handle (tapered round shaft) ──
    const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.019, 0.42, 10),
        handleMat
    );
    shaft.position.set(0, -0.02, 0);
    group.add(shaft);

    // ── Single binding collar — blade emerges from its middle ──
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.065, 0.052), darkMat);
    collar.position.set(0, 0.205, 0);
    group.add(collar);

    // ── Blade: one continuous shape — pointed prongs left & right ──
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.22, -0.055);
    bladeShape.lineTo(-0.17, -0.010);
    bladeShape.lineTo(-0.10, 0.018);
    bladeShape.lineTo(-0.04, 0.032);
    bladeShape.lineTo(0.00, 0.035);
    bladeShape.lineTo(0.04, 0.032);
    bladeShape.lineTo(0.10, 0.018);
    bladeShape.lineTo(0.17, -0.010);
    bladeShape.lineTo(0.22, -0.055);
    bladeShape.lineTo(0.205, -0.048);
    bladeShape.lineTo(0.15, -0.018);
    bladeShape.lineTo(0.08, 0.002);
    bladeShape.lineTo(0.025, 0.012);
    bladeShape.lineTo(0.00, 0.014);
    bladeShape.lineTo(-0.025, 0.012);
    bladeShape.lineTo(-0.08, 0.002);
    bladeShape.lineTo(-0.15, -0.018);
    bladeShape.lineTo(-0.205, -0.048);
    bladeShape.closePath();

    const blade = new THREE.Mesh(
        new THREE.ExtrudeGeometry(bladeShape, {
            depth: 0.032,
            bevelEnabled: true,
            bevelThickness: 0.003,
            bevelSize: 0.003,
            bevelSegments: 2
        }),
        headMat
    );
    blade.position.set(0, 0.19, -0.016);
    group.add(blade);

    return group;
}

/**
 * Build a more realistic axe mesh (shaft, eye, forged blade, and poll).
 */
function buildAxeMesh(headColor, itemId) {
    const group = new THREE.Group();

    const profile = (() => {
        switch (itemId) {
            case ItemType.WOODEN_AXE:   return { shaftH: 0.40, bladeW: 0.18, bladeH: 0.16, beardDrop: 0.05 };
            case ItemType.STONE_AXE:    return { shaftH: 0.41, bladeW: 0.20, bladeH: 0.175, beardDrop: 0.06 };
            case ItemType.IRON_AXE:     return { shaftH: 0.42, bladeW: 0.22, bladeH: 0.19, beardDrop: 0.07 };
            case ItemType.DIAMOND_AXE:  return { shaftH: 0.43, bladeW: 0.24, bladeH: 0.20, beardDrop: 0.08 };
            case ItemType.GOLD_AXE:     return { shaftH: 0.42, bladeW: 0.23, bladeH: 0.195, beardDrop: 0.075 };
            default:                    return { shaftH: 0.42, bladeW: 0.22, bladeH: 0.19, beardDrop: 0.07 };
        }
    })();

    // PBR materials for proper light reflection
    const woodMat  = new THREE.MeshStandardMaterial({ color: STICK_COLOR, roughness: 0.82, metalness: 0.0 });
    const headMat  = new THREE.MeshStandardMaterial({ color: headColor, roughness: 0.30, metalness: 0.65 });
    const darkMat  = new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.35, metalness: 0.6 });
    const edgeMat  = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.15, metalness: 0.85 });

    // ── Shaft (tapered round handle) ──
    const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.019, profile.shaftH, 10),
        woodMat
    );
    shaft.position.y = -0.01;
    group.add(shaft);

    // ── Eye / socket (dark collar where blade mounts) ──
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.065, 0.052), darkMat);
    eye.position.set(0, 0.19, 0);
    group.add(eye);

    // ── Blade: trapezoidal axe-head, widens toward cutting edge ──
    const bw = profile.bladeW;
    const bh = profile.bladeH;
    const bd = profile.beardDrop;

    const bladeShape = new THREE.Shape();
    // Narrow back near the eye, wide at the cutting edge
    bladeShape.moveTo(0, bh * 0.30);          // top back (narrow)
    bladeShape.lineTo(bw * 0.35, bh * 0.42);  // angled out
    bladeShape.lineTo(bw * 0.70, bh * 0.52);  // expanding
    bladeShape.lineTo(bw, bh * 0.58);          // cutting edge top (wide)
    bladeShape.lineTo(bw * 1.02, 0);           // cutting edge middle
    bladeShape.lineTo(bw, -bh * 0.58);         // cutting edge bottom (wide)
    bladeShape.lineTo(bw * 0.70, -bh * 0.52);  // narrowing back
    bladeShape.lineTo(bw * 0.35, -bd);          // beard area
    bladeShape.lineTo(0, -bh * 0.30);           // bottom back (narrow)
    bladeShape.closePath();

    const blade = new THREE.Mesh(
        new THREE.ExtrudeGeometry(bladeShape, {
            depth: 0.035,
            bevelEnabled: true,
            bevelThickness: 0.004,
            bevelSize: 0.004,
            bevelSegments: 2
        }),
        headMat
    );
    blade.position.set(0, 0.19, -0.0175);
    group.add(blade);

    // ── Cutting edge highlight strip ──
    const edgeShape = new THREE.Shape();
    edgeShape.moveTo(bw * 0.93, bh * 0.52);
    edgeShape.lineTo(bw * 1.03, 0);
    edgeShape.lineTo(bw * 0.93, -bh * 0.52);
    edgeShape.lineTo(bw * 0.89, -bh * 0.48);
    edgeShape.lineTo(bw * 0.98, 0);
    edgeShape.lineTo(bw * 0.89, bh * 0.48);
    edgeShape.closePath();

    const edgeStrip = new THREE.Mesh(
        new THREE.ExtrudeGeometry(edgeShape, {
            depth: 0.038,
            bevelEnabled: false
        }),
        edgeMat
    );
    edgeStrip.position.set(0, 0.19, -0.019);
    group.add(edgeStrip);

    // ── Poll / hammer back ──
    const poll = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.065, 0.048), darkMat);
    poll.position.set(-0.025, 0.19, 0);
    group.add(poll);

    // Carry orientation
    group.rotation.y = Math.PI * 0.75;

    return group;
}

/**
 * Build a more detailed medieval-style sword mesh.
 */
function buildSwordMesh(bladeColor, itemId) {
    const group = new THREE.Group();

    const profile = (() => {
        switch (itemId) {
            case ItemType.WOODEN_SWORD:
                return { bladeH: 0.32, bladeW: 0.048, tipH: 0.06, quillonLen: 0.095, pommelR: 0.022, addGem: false, fuller: false, guardColor: 0x5b4630, gripColor: 0x6f4a2a, trimColor: 0x8d6b42 };
            case ItemType.STONE_SWORD:
                return { bladeH: 0.34, bladeW: 0.045, tipH: 0.065, quillonLen: 0.105, pommelR: 0.026, addGem: false, fuller: false, guardColor: 0x585858, gripColor: 0x5c3e24, trimColor: 0x8b6f3d };
            case ItemType.IRON_SWORD:
                return { bladeH: 0.36, bladeW: 0.042, tipH: 0.07, quillonLen: 0.115, pommelR: 0.028, addGem: false, fuller: true, guardColor: 0x60656f, gripColor: 0x4f3620, trimColor: 0xb3b3b3 };
            case ItemType.DIAMOND_SWORD:
                return { bladeH: 0.38, bladeW: 0.044, tipH: 0.075, quillonLen: 0.12, pommelR: 0.03, addGem: true, fuller: true, guardColor: 0x2f7f8a, gripColor: 0x2b2216, trimColor: 0x5de0e6 };
            case ItemType.GOLD_SWORD:
                return { bladeH: 0.35, bladeW: 0.043, tipH: 0.07, quillonLen: 0.122, pommelR: 0.03, addGem: true, fuller: true, guardColor: 0x9a7a2a, gripColor: 0x3b2a1b, trimColor: 0xffd36e };
            default:
                return { bladeH: 0.35, bladeW: 0.042, tipH: 0.07, quillonLen: 0.11, pommelR: 0.028, addGem: false, fuller: true, guardColor: 0x4f545d, gripColor: 0x5c3e24, trimColor: 0x8b6f3d };
        }
    })();

    // PBR materials for proper light reflection
    const bladeMat     = new THREE.MeshStandardMaterial({ color: bladeColor, roughness: 0.25, metalness: 0.75 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: profile.guardColor, roughness: 0.35, metalness: 0.6 });
    const leatherMat   = new THREE.MeshStandardMaterial({ color: profile.gripColor, roughness: 0.85, metalness: 0.0 });
    const brassMat     = new THREE.MeshStandardMaterial({ color: profile.trimColor, roughness: 0.30, metalness: 0.5 });
    const edgeMat      = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.15, metalness: 0.85 });

    // ── Grip (leather-wrapped handle) ──
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.18, 10), leatherMat);
    grip.position.set(0, -0.07, 0);
    group.add(grip);

    // Grip wraps
    const wrapGeo = new THREE.TorusGeometry(0.0185, 0.003, 8, 12);
    for (let i = 0; i < 4; i++) {
        const wrap = new THREE.Mesh(wrapGeo, brassMat);
        wrap.rotation.x = Math.PI / 2;
        wrap.position.set(0, -0.13 + i * 0.04, 0);
        group.add(wrap);
    }

    // ── Pommel ──
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(profile.pommelR, 10, 10), darkSteelMat);
    pommel.position.set(0, -0.17, 0);
    group.add(pommel);

    if (profile.addGem) {
        const gem = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.011, 0),
            new THREE.MeshStandardMaterial({ color: itemId === ItemType.DIAMOND_SWORD ? 0x7aeef2 : 0xffe38a, emissive: itemId === ItemType.DIAMOND_SWORD ? 0x1a5a66 : 0x4a3a10, emissiveIntensity: 0.25, roughness: 0.2, metalness: 0.4 })
        );
        gem.position.set(0, -0.17, profile.pommelR * 0.6);
        group.add(gem);
    }

    // ── Guard / crossguard ──
    const guardBlock = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.026, 0.052), darkSteelMat);
    guardBlock.position.set(0, 0.02, 0);
    group.add(guardBlock);

    const quillonGeo = new THREE.CylinderGeometry(0.008, 0.012, profile.quillonLen, 8);
    const qLeft = new THREE.Mesh(quillonGeo, darkSteelMat);
    qLeft.rotation.z = Math.PI * 0.5;
    qLeft.position.set(-0.075, 0.02, 0.004);
    group.add(qLeft);

    const qRight = new THREE.Mesh(quillonGeo, darkSteelMat);
    qRight.rotation.z = Math.PI * 0.5;
    qRight.position.set(0.075, 0.02, 0.004);
    group.add(qRight);

    // ── Blade: single extruded shape (tapers to point) ──
    const bw = profile.bladeW;
    const bh = profile.bladeH;
    const th = profile.tipH;

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-bw / 2, 0);               // bottom-left (at guard)
    bladeShape.lineTo(-bw / 2, bh);               // top-left of straight section
    bladeShape.lineTo(-bw * 0.3, bh + th * 0.4); // taper start
    bladeShape.lineTo(0, bh + th);                // pointed tip
    bladeShape.lineTo(bw * 0.3, bh + th * 0.4);  // taper right
    bladeShape.lineTo(bw / 2, bh);                // top-right of straight section
    bladeShape.lineTo(bw / 2, 0);                 // bottom-right
    bladeShape.closePath();

    const blade = new THREE.Mesh(
        new THREE.ExtrudeGeometry(bladeShape, {
            depth: 0.018,
            bevelEnabled: true,
            bevelThickness: 0.003,
            bevelSize: 0.003,
            bevelSegments: 2
        }),
        bladeMat
    );
    blade.position.set(0, 0.04, -0.009);
    group.add(blade);

    // ── Edge highlights (thin bright strips along each side) ──
    const edgeGeo = new THREE.BoxGeometry(0.004, bh * 0.85, 0.020);
    const edgeL = new THREE.Mesh(edgeGeo, edgeMat);
    edgeL.position.set(-bw / 2 - 0.002, 0.04 + bh * 0.42, 0);
    group.add(edgeL);
    const edgeR = new THREE.Mesh(edgeGeo, edgeMat);
    edgeR.position.set(bw / 2 + 0.002, 0.04 + bh * 0.42, 0);
    group.add(edgeR);

    // ── Fuller (groove) for iron+ tiers ──
    if (profile.fuller) {
        const fullerMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5, metalness: 0.4 });
        const fuller = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.28, bh * 0.65, 0.025), fullerMat);
        fuller.position.set(0, 0.04 + bh * 0.35, 0);
        group.add(fuller);
    }

    group.position.z += 0.004;

    return group;
}

/**
 * Build a realistic shovel mesh matching the reference image.
 * Classic pointed spade: wide shoulders, tapers to a point, with step plates.
 */
function buildShovelMesh(headColor, itemId) {
    const group = new THREE.Group();

    const profile = (() => {
        switch (itemId) {
            case ItemType.WOODEN_SHOVEL:
                return { shaftH: 0.42, bladeW: 0.17, bladeH: 0.22, edgeColor: 0xb89063 };
            case ItemType.STONE_SHOVEL:
                return { shaftH: 0.43, bladeW: 0.175, bladeH: 0.225, edgeColor: 0xb9b9b9 };
            case ItemType.IRON_SHOVEL:
                return { shaftH: 0.44, bladeW: 0.18, bladeH: 0.23, edgeColor: 0xd6d6d6 };
            case ItemType.DIAMOND_SHOVEL:
                return { shaftH: 0.45, bladeW: 0.185, bladeH: 0.235, edgeColor: 0x9bf1f3 };
            case ItemType.GOLD_SHOVEL:
                return { shaftH: 0.44, bladeW: 0.182, bladeH: 0.232, edgeColor: 0xffe186 };
            default:
                return { shaftH: 0.44, bladeW: 0.18, bladeH: 0.23, edgeColor: 0xcfcfcf };
        }
    })();

    // PBR materials
    const woodMat  = new THREE.MeshStandardMaterial({ color: STICK_COLOR, roughness: 0.82, metalness: 0.0 });
    const headMat  = new THREE.MeshStandardMaterial({ color: headColor, roughness: 0.30, metalness: 0.65 });
    const darkMat  = new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.35, metalness: 0.6 });
    const edgeMat  = new THREE.MeshStandardMaterial({ color: profile.edgeColor, roughness: 0.20, metalness: 0.75 });
    const scoopMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(headColor).multiplyScalar(0.72).getHex(),
        roughness: 0.42, metalness: 0.5, side: THREE.FrontSide
    });

    const bw = profile.bladeW;
    const bh = profile.bladeH;

    // ── Long wooden shaft ──
    const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.013, 0.017, profile.shaftH, 10),
        woodMat
    );
    shaft.position.set(0, -0.02, 0);
    group.add(shaft);

    // ── Socket (tapered tube connecting shaft to blade) ──
    const socket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.020, 0.035, 0.08, 10),
        darkMat
    );
    socket.position.set(0, 0.21, 0);
    group.add(socket);

    // ── Step plates (foot rests on either side of socket top) ──
    const stepGeo = new THREE.BoxGeometry(bw * 0.42, 0.012, 0.035);
    const stepL = new THREE.Mesh(stepGeo, darkMat);
    stepL.position.set(-bw * 0.22, 0.255, 0);
    group.add(stepL);
    const stepR = new THREE.Mesh(stepGeo, darkMat);
    stepR.position.set(bw * 0.22, 0.255, 0);
    group.add(stepR);

    // ── Blade: pointed spade shape (peaked top, tapers to point at bottom) ──
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, bh * 0.48);                 // top peak (pointed)
    bladeShape.lineTo(bw * 0.35, bh * 0.28);         // right shoulder
    bladeShape.lineTo(bw * 0.48, bh * 0.08);         // widest point right
    bladeShape.lineTo(bw * 0.42, -bh * 0.12);        // right taper
    bladeShape.lineTo(bw * 0.28, -bh * 0.30);        // narrowing right
    bladeShape.lineTo(bw * 0.12, -bh * 0.42);        // approaching bottom
    bladeShape.lineTo(0, -bh * 0.50);                 // bottom pointed tip
    bladeShape.lineTo(-bw * 0.12, -bh * 0.42);       // left of bottom
    bladeShape.lineTo(-bw * 0.28, -bh * 0.30);       // narrowing left
    bladeShape.lineTo(-bw * 0.42, -bh * 0.12);       // left taper
    bladeShape.lineTo(-bw * 0.48, bh * 0.08);        // widest point left
    bladeShape.lineTo(-bw * 0.35, bh * 0.28);        // left shoulder
    bladeShape.closePath();

    const blade = new THREE.Mesh(
        new THREE.ExtrudeGeometry(bladeShape, {
            depth: 0.018,
            bevelEnabled: true,
            bevelThickness: 0.003,
            bevelSize: 0.003,
            bevelSegments: 2
        }),
        headMat
    );
    blade.position.set(0, 0.30, -0.009);
    group.add(blade);

    // ── Concave scoop on blade face ──
    const craterGeo = new THREE.SphereGeometry(bw * 0.34, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const crater = new THREE.Mesh(craterGeo, scoopMat);
    crater.rotation.x = Math.PI;
    crater.scale.set(1, 1.4, 0.3);
    crater.position.set(0, 0.33, 0.012);
    group.add(crater);

    // ── Edge highlight along the tapered sides and point ──
    const edgeShape = new THREE.Shape();
    edgeShape.moveTo(bw * 0.47, bh * 0.35);
    edgeShape.lineTo(bw * 0.42, bh * 0.18);
    edgeShape.lineTo(bw * 0.30, -bh * 0.12);
    edgeShape.lineTo(bw * 0.10, -bh * 0.40);
    edgeShape.lineTo(0, -bh * 0.50);
    edgeShape.lineTo(-bw * 0.10, -bh * 0.40);
    edgeShape.lineTo(-bw * 0.30, -bh * 0.12);
    edgeShape.lineTo(-bw * 0.42, bh * 0.18);
    edgeShape.lineTo(-bw * 0.47, bh * 0.35);
    // return inner path
    edgeShape.lineTo(-bw * 0.40, bh * 0.32);
    edgeShape.lineTo(-bw * 0.36, bh * 0.16);
    edgeShape.lineTo(-bw * 0.25, -bh * 0.10);
    edgeShape.lineTo(-bw * 0.08, -bh * 0.35);
    edgeShape.lineTo(0, -bh * 0.42);
    edgeShape.lineTo(bw * 0.08, -bh * 0.35);
    edgeShape.lineTo(bw * 0.25, -bh * 0.10);
    edgeShape.lineTo(bw * 0.36, bh * 0.16);
    edgeShape.lineTo(bw * 0.40, bh * 0.32);
    edgeShape.closePath();

    const edgeStrip = new THREE.Mesh(
        new THREE.ExtrudeGeometry(edgeShape, { depth: 0.020, bevelEnabled: false }),
        edgeMat
    );
    edgeStrip.position.set(0, 0.30, -0.010);
    group.add(edgeStrip);

    // ── Center rib / spine ──
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.010, bh * 0.50, 0.022), darkMat);
    rib.position.set(0, 0.34, 0);
    group.add(rib);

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

    // Use textured materials for a faithful look
    const texMats = getBlockMaterials(id);

    // Special shape for plank beams — thin flat piece (singles and doubles)
    const beamTypes = [BlockType.PLANK_BEAM_NS, BlockType.PLANK_BEAM_EW,
        BlockType.BIRCH_PLANK_BEAM_NS, BlockType.BIRCH_PLANK_BEAM_EW,
        BlockType.SPRUCE_PLANK_BEAM_NS, BlockType.SPRUCE_PLANK_BEAM_EW,
        BlockType.PLANK_BEAM_NS_DOUBLE, BlockType.PLANK_BEAM_EW_DOUBLE,
        BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE, BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE,
        BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE, BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE];
    if (beamTypes.includes(id)) {
        const doubleBeamTypes = [BlockType.PLANK_BEAM_NS_DOUBLE, BlockType.PLANK_BEAM_EW_DOUBLE,
            BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE, BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE,
            BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE, BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE];
        const isDouble = doubleBeamTypes.includes(id);
        // Horizontal beam icon: -- shape (wide × thin × narrow depth)
        const geo = new THREE.BoxGeometry(0.22, 0.012, isDouble ? 0.14 : 0.08);
        const mats = texMats || [
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.top }),
            new THREE.MeshLambertMaterial({ color: data.bottom }),
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.side }),
        ];
        return new THREE.Mesh(geo, mats);
    }

    // Vertical plank icons — thin tall piece
    const vertTypes = [BlockType.VERT_PLANK_NS, BlockType.VERT_PLANK_EW,
        BlockType.BIRCH_VERT_PLANK_NS, BlockType.BIRCH_VERT_PLANK_EW,
        BlockType.SPRUCE_VERT_PLANK_NS, BlockType.SPRUCE_VERT_PLANK_EW,
        BlockType.VERT_PLANK_NS_DOUBLE, BlockType.VERT_PLANK_EW_DOUBLE,
        BlockType.BIRCH_VERT_PLANK_NS_DOUBLE, BlockType.BIRCH_VERT_PLANK_EW_DOUBLE,
        BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE, BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE];
    if (vertTypes.includes(id)) {
        const doubleVertTypes = [BlockType.VERT_PLANK_NS_DOUBLE, BlockType.VERT_PLANK_EW_DOUBLE,
            BlockType.BIRCH_VERT_PLANK_NS_DOUBLE, BlockType.BIRCH_VERT_PLANK_EW_DOUBLE,
            BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE, BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE];
        const isDouble = doubleVertTypes.includes(id);
        // Vertical plank icon: | shape (narrow × tall × thin depth)
        const geo = new THREE.BoxGeometry(isDouble ? 0.14 : 0.08, 0.22, 0.012);
        const mats = texMats || [
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.top }),
            new THREE.MeshLambertMaterial({ color: data.bottom }),
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.side }),
        ];
        return new THREE.Mesh(geo, mats);
    }

    // Slabs — half-height in hand
    if (id === BlockType.OAK_SLAB || id === BlockType.COBBLE_SLAB) {
        const geo = new THREE.BoxGeometry(0.22, 0.11, 0.22);
        const mats = texMats || [
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.top }),
            new THREE.MeshLambertMaterial({ color: data.bottom }),
            new THREE.MeshLambertMaterial({ color: data.side }),
            new THREE.MeshLambertMaterial({ color: data.side }),
        ];
        return new THREE.Mesh(geo, mats);
    }

    const geo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    const mats = texMats || [
        new THREE.MeshLambertMaterial({ color: data.side }),
        new THREE.MeshLambertMaterial({ color: data.side }),
        new THREE.MeshLambertMaterial({ color: data.top }),
        new THREE.MeshLambertMaterial({ color: data.bottom }),
        new THREE.MeshLambertMaterial({ color: data.side }),
        new THREE.MeshLambertMaterial({ color: data.side }),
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
function buildHandItemMesh(itemId, meta) {
    if (itemId === null || itemId === undefined) return null;

    const headColor = getToolHeadColor(itemId);

    if (PICKAXE_IDS.has(itemId)) return buildPickaxeMesh(headColor);
    if (AXE_IDS.has(itemId)) return buildAxeMesh(headColor, itemId);
    if (SWORD_IDS.has(itemId)) return buildSwordMesh(headColor, itemId);
    if (SHOVEL_IDS.has(itemId)) return buildShovelMesh(headColor, itemId);

    if (itemId === BlockType.TORCH) return buildTorchMesh();

    // Fallen tree — miniature tree in hand (species-colored)
    if (itemId === ItemType.FALLEN_TREE) {
        const sp = meta?.species ? TreeSpecies[meta.species] : null;
        const barkColor = sp ? sp.bark : 0x6b4226;
        const leafColor = sp && sp.leafColors ? sp.leafColors[0] : 0x4a8c3f;
        const group = new THREE.Group();
        // Mini trunk
        const trunkGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.22, 6);
        const trunkMat = new THREE.MeshLambertMaterial({ color: barkColor });
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 0.0;
        group.add(trunk);
        // Mini canopy
        const canopyGeo = new THREE.ConeGeometry(0.1, 0.18, 6);
        const canopyMat = new THREE.MeshLambertMaterial({ color: leafColor });
        const canopy = new THREE.Mesh(canopyGeo, canopyMat);
        canopy.position.y = 0.14;
        group.add(canopy);
        return group;
    }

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
    const species = held?.meta?.species || null;

    // Rebuild if item id changes OR species changes (different tree type)
    const handKey = id !== null ? `${id}:${species || ''}` : null;
    if (handKey === currentHandItemId) return;
    currentHandItemId = handKey;

    // Clear old children
    while (handItemGroup.children.length > 0) {
        handItemGroup.remove(handItemGroup.children[0]);
    }

    if (id === null) return;

    const mesh = buildHandItemMesh(id, held?.meta);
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
const newWorldBtn = document.getElementById('new-world-btn');
const worldSeedDisplay = document.getElementById('world-seed-display');
const damageFlashEl = document.getElementById('damage-flash');
const burnOverlayEl = document.getElementById('burn-overlay');
const deathScreen = document.getElementById('death-screen');
const respawnBtn = document.getElementById('respawn-btn');
const mineProgressBar = document.getElementById('mine-progress-bar');
const mineProgressFill = document.getElementById('mine-progress-fill');
const waterOverlay = document.getElementById('water-overlay');

const recipeBookBtn = document.getElementById('recipe-book-btn');
const recipeBookEl = document.getElementById('recipe-book');
const recipeListEl = document.getElementById('recipe-list');
const recipeSearchEl = document.getElementById('recipe-search');

if (worldSeedDisplay) worldSeedDisplay.textContent = `Seed: ${WORLD_SEED}`;
if (newWorldBtn) {
    newWorldBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const nextSeed = Math.floor(Math.random() * 2147483646) + 1;
        const url = new URL(window.location.href);
        url.searchParams.set('seed', String(nextSeed));
        window.location.href = url.toString();
    });
}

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

// ——— Resource HUD ———
const resHudWood = document.querySelector('#res-wood .res-amount');
const resHudStone = document.querySelector('#res-stone .res-amount');
const resHudIron = document.querySelector('#res-iron .res-amount');

function updateResourceHUD() {
    if (resHudWood) resHudWood.textContent = inventory.getResource(ResourceType.WOOD);
    if (resHudStone) resHudStone.textContent = inventory.getResource(ResourceType.STONE);
    if (resHudIron) resHudIron.textContent = inventory.getResource(ResourceType.IRON);
}
// Update HUD whenever resources change
inventory.onResourceChange = () => updateResourceHUD();
updateResourceHUD();

function showResourceGain(resourceType, amount) {
    const data = ResourceData[resourceType];
    if (!data) return;
    const popup = document.createElement('div');
    popup.className = 'resource-gain-popup';
    const colorHex = '#' + data.color.toString(16).padStart(6, '0');
    popup.style.color = colorHex;
    popup.textContent = `+${amount} ${data.name}`;
    // Position near center of screen, slightly randomized
    popup.style.left = (window.innerWidth / 2 - 40 + (Math.random() - 0.5) * 60) + 'px';
    popup.style.top = (window.innerHeight / 2 + 30 + (Math.random() - 0.5) * 20) + 'px';
    document.body.appendChild(popup);
    setTimeout(() => popup.remove(), 1300);
}

// ——— Resource Crafting UI ———
const craftCategoriesEl = document.getElementById('craft-categories');
const craftRecipesEl = document.getElementById('craft-recipes');
const resourcesPanelEl = document.getElementById('resources-panel');
let selectedCraftCategory = 'All';

function renderResourceCraftUI() {
    if (!craftCategoriesEl || !craftRecipesEl) return;

    // Render category tabs
    const categories = ['All', ...getRecipeCategories()];
    craftCategoriesEl.innerHTML = '';
    for (const cat of categories) {
        const btn = document.createElement('button');
        btn.className = 'craft-cat-btn' + (cat === selectedCraftCategory ? ' active' : '');
        btn.textContent = cat;
        btn.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            selectedCraftCategory = cat;
            renderResourceCraftUI();
        });
        craftCategoriesEl.appendChild(btn);
    }

    // Filter recipes
    const isCraftingTable = player.craftingTableOpen;
    const maxTier = isCraftingTable ? 1 : 0;
    let recipes = selectedCraftCategory === 'All'
        ? RESOURCE_RECIPES.filter(r => r.tier <= maxTier)
        : filterRecipes(selectedCraftCategory, null, getItemName).filter(r => r.tier <= maxTier);

    // Render recipe list
    craftRecipesEl.innerHTML = '';
    for (const recipe of recipes) {
        const affordable = canCraft(recipe, inventory.resources);
        const row = document.createElement('div');
        row.className = 'craft-recipe-row' + (affordable ? '' : ' disabled');

        // Item icon
        const icon = makeItemIcon(recipe.result.id);
        icon.classList.add('craft-recipe-icon');
        row.appendChild(icon);

        // Item name + count
        const nameEl = document.createElement('span');
        nameEl.className = 'craft-recipe-name';
        nameEl.textContent = getItemName(recipe.result.id);
        if (recipe.result.count > 1) nameEl.textContent += ` x${recipe.result.count}`;
        row.appendChild(nameEl);

        // Cost display
        const costEl = document.createElement('span');
        costEl.className = 'craft-recipe-cost';
        for (const [res, amount] of Object.entries(recipe.cost)) {
            const ci = document.createElement('span');
            const rd = ResourceData[res];
            const playerHas = inventory.getResource(res);
            ci.className = 'craft-cost-item' + (playerHas < amount ? ' insufficient' : '');
            const swatch = document.createElement('span');
            swatch.className = 'craft-cost-swatch';
            swatch.style.background = '#' + (rd ? rd.color.toString(16).padStart(6, '0') : 'fff');
            ci.appendChild(swatch);
            ci.appendChild(document.createTextNode(amount));
            costEl.appendChild(ci);
        }
        row.appendChild(costEl);

        // Craft button
        const btn = document.createElement('button');
        btn.className = 'craft-btn' + (affordable ? '' : ' disabled');
        btn.textContent = 'Craft';
        btn.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            if (!canCraft(recipe, inventory.resources)) return;
            consumeCraft(recipe, inventory.resources);
            inventory.addItem(recipe.result.id, recipe.result.count);
            sound.playMineBreak();
            updateResourceHUD();
            renderResourceCraftUI();
            renderInventoryUI();
            showStatusToast(`Crafted ${getItemName(recipe.result.id)}!`, 800);
        });
        row.appendChild(btn);

        craftRecipesEl.appendChild(row);
    }

    // Render resources panel
    renderResourcesPanel();
}

function renderResourcesPanel() {
    if (!resourcesPanelEl) return;
    resourcesPanelEl.innerHTML = '';
    for (const [key, amount] of Object.entries(inventory.resources)) {
        if (amount <= 0) continue;
        const rd = ResourceData[key];
        if (!rd) continue;
        const item = document.createElement('div');
        item.className = 'res-panel-item';
        const dot = document.createElement('span');
        dot.className = 'res-dot';
        dot.style.background = '#' + rd.color.toString(16).padStart(6, '0');
        item.appendChild(dot);
        const name = document.createElement('span');
        name.textContent = rd.name;
        item.appendChild(name);
        const val = document.createElement('span');
        val.className = 'res-val';
        val.textContent = amount;
        item.appendChild(val);
        resourcesPanelEl.appendChild(item);
    }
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

function makeItemIcon(id, size, meta) {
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

    // Tree (fallen tree item) — miniature tree icon
    if (Number(id) === ItemType.FALLEN_TREE) {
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

        // Use species bark and leaf colors if available
        const sp = meta?.species ? TreeSpecies[meta.species] : null;
        const barkHex = sp ? '#' + new THREE.Color(sp.bark).getHexString() : '#6b4226';
        const barkDark = sp ? '#' + new THREE.Color(sp.bark).multiplyScalar(0.6).getHexString() : '#4a2e18';
        const leafHex = sp && sp.leafColors ? '#' + new THREE.Color(sp.leafColors[0]).getHexString() : '#3a7a2a';
        const leafDark = sp && sp.leafColors ? '#' + new THREE.Color(sp.leafColors[0]).multiplyScalar(0.7).getHexString() : '#2a5a1a';
        const leafMid = sp && sp.leafColors?.length > 1 ? '#' + new THREE.Color(sp.leafColors[1]).getHexString() : '#4a8c3f';

        // Trunk
        add('rect', { x: '14', y: '16', width: '4', height: '14', rx: '1', fill: barkHex, stroke: barkDark, 'stroke-width': '0.7' });
        // Foliage layers (triangle canopy)
        add('polygon', { points: '16,2 6,14 26,14', fill: leafHex, stroke: leafDark, 'stroke-width': '0.7' });
        add('polygon', { points: '16,6 8,17 24,17', fill: leafMid, stroke: leafDark, 'stroke-width': '0.5' });
        add('polygon', { points: '16,10 9,20 23,20', fill: leafHex, stroke: leafDark, 'stroke-width': '0.5' });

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
    if (isPlaceable(id) && BlockData[id]) {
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
        // Handle (diagonal shaft)
        add('line', { x1: '7', y1: '28', x2: '16', y2: '14', stroke: '#3d2811', 'stroke-width': '4.2', 'stroke-linecap': 'round' });
        add('line', { x1: '7', y1: '28', x2: '16', y2: '14', stroke: '#6b4c2a', 'stroke-width': '2.9', 'stroke-linecap': 'round' });
        add('line', { x1: '7', y1: '28', x2: '16', y2: '14', stroke: '#9c7c4e', 'stroke-width': '1.7', 'stroke-linecap': 'round' });

        // Single collar block where blade meets handle
        add('rect', { x: '13', y: '10', width: '6', height: '6', rx: '1', fill: '#4a4f58', stroke: '#333', 'stroke-width': '0.6' });

        // One continuous blade — pointed prongs left & right
        add('path', {
            d: 'M3 14.5 L7 11 L11 9.5 L16 8.5 L21 9.5 L25 11 L29 14.5 L27.5 15.5 L23 13 L19 12 L16 11.8 L13 12 L9 13 L4.5 15.5 Z',
            fill: headC,
            stroke: headDk,
            'stroke-width': '0.8',
            'stroke-linejoin': 'round'
        });

        // Highlight along top edge of blade
        add('path', {
            d: 'M7 11.3 L11 9.8 L16 8.8 L21 9.8 L25 11.3 L21 10.4 L16 9.6 L11 10.4 Z',
            fill: '#ffffff',
            opacity: '0.2'
        });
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
        let headC = '#bc9458', headDk = '#8a6838', headLt = '#d4ad72', headEdge = '#e0c088';
        if (id === ItemType.STONE_AXE)   { headC = '#888'; headDk = '#666'; headLt = '#aaa'; headEdge = '#bbb'; }
        if (id === ItemType.IRON_AXE)    { headC = '#d8d8d8'; headDk = '#aaa'; headLt = '#f0f0f0'; headEdge = '#fff'; }
        if (id === ItemType.DIAMOND_AXE) { headC = '#5de0e6'; headDk = '#30a0a8'; headLt = '#9cf5ff'; headEdge = '#c0ffff'; }
        if (id === ItemType.GOLD_AXE)    { headC = '#ffd700'; headDk = '#b89600'; headLt = '#ffe44d'; headEdge = '#fff0a0'; }

        // Handle — tapered wooden shaft
        add('line', { x1: '6', y1: '29', x2: '16', y2: '14', stroke: '#3d2811', 'stroke-width': '4.2', 'stroke-linecap': 'round' });
        add('line', { x1: '6', y1: '29', x2: '16', y2: '14', stroke: '#6b4c2a', 'stroke-width': '2.9', 'stroke-linecap': 'round' });
        add('line', { x1: '6', y1: '29', x2: '16', y2: '14', stroke: '#9c7c4e', 'stroke-width': '1.7', 'stroke-linecap': 'round' });

        // Eye / collar where blade meets handle
        add('rect', { x: '14', y: '11', width: '5', height: '6', rx: '1', fill: '#4a4f58', stroke: '#333', 'stroke-width': '0.6' });

        // Trapezoidal blade — narrow at eye, wide at cutting edge
        add('path', {
            d: 'M18 8 L27 5 L29 14 L18 19 Z',
            fill: headC,
            stroke: headDk,
            'stroke-width': '0.9',
            'stroke-linejoin': 'round'
        });

        // Cutting edge highlight
        add('path', {
            d: 'M27.5 5.5 L29.5 14 L28 13.5 L26.2 6.2 Z',
            fill: headEdge,
            opacity: '0.85'
        });

        // Inner shading
        add('path', {
            d: 'M19 9.5 L24 7.5 L26 12 L20 16 Z',
            fill: headDk,
            opacity: '0.18'
        });

        // Top highlight
        add('path', {
            d: 'M19 8.5 L26 5.8 L25.5 7 L19 9.5 Z',
            fill: headLt,
            opacity: '0.35'
        });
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
    // ——— Log / Tree Pieces ———
    else if (id === ItemType.LOG || id === ItemType.LOG_PIECE_LARGE || id === ItemType.LOG_PIECE_MEDIUM || id === ItemType.LOG_PIECE_SMALL) {
        const h = id === ItemType.LOG_PIECE_LARGE ? 20 : id === ItemType.LOG_PIECE_MEDIUM ? 16 : id === ItemType.LOG_PIECE_SMALL ? 12 : 16;
        const y = 16 - Math.floor(h * 0.5);
        const rx = id === ItemType.LOG_PIECE_LARGE ? 10 : id === ItemType.LOG_PIECE_MEDIUM ? 8 : id === ItemType.LOG_PIECE_SMALL ? 6 : 8;
        // Use species bark color if available via meta
        const sp = meta?.species ? TreeSpecies[meta.species] : null;
        const barkFill = sp ? '#' + new THREE.Color(sp.bark).getHexString() : '#6b4226';
        const barkStroke = sp ? '#' + new THREE.Color(sp.bark).multiplyScalar(0.6).getHexString() : '#4a2e17';
        const barkLine = sp ? '#' + new THREE.Color(sp.bark).multiplyScalar(0.75).getHexString() : '#5a3820';
        // Cylindrical log icon — bark exterior with lighter end-grain circles
        add('rect', { x: String(16 - rx - 2), y: String(y), width: String((rx + 2) * 2), height: String(h), rx: String(Math.max(4, rx - 1)), fill: barkFill, stroke: barkStroke, 'stroke-width': '1' });
        // Bark texture lines
        add('line', { x1: String(16 - rx * 0.6), y1: String(y + 2), x2: String(16 - rx * 0.6), y2: String(y + h - 2), stroke: barkLine, 'stroke-width': '0.7', opacity: '0.5' });
        add('line', { x1: '16', y1: String(y + 1), x2: '16', y2: String(y + h - 1), stroke: barkLine, 'stroke-width': '0.7', opacity: '0.5' });
        add('line', { x1: String(16 + rx * 0.6), y1: String(y + 1), x2: String(16 + rx * 0.6), y2: String(y + h - 1), stroke: barkLine, 'stroke-width': '0.7', opacity: '0.5' });
        // Right end-grain circle
        add('ellipse', { cx: String(16 + rx), cy: '16', rx: String(Math.max(3, rx * 0.45)), ry: String(Math.max(5, h * 0.45)), fill: '#c4a06a', stroke: barkFill, 'stroke-width': '1' });
        add('ellipse', { cx: String(16 + rx), cy: '16', rx: String(Math.max(2, rx * 0.27)), ry: String(Math.max(3, h * 0.31)), fill: '#b89058', opacity: '0.7' });
        add('ellipse', { cx: String(16 + rx), cy: '16', rx: String(Math.max(1, rx * 0.12)), ry: String(Math.max(1.7, h * 0.14)), fill: '#a07a45', opacity: '0.6' });
        // Left end-grain (partial)
        add('ellipse', { cx: String(16 - rx), cy: '16', rx: String(Math.max(2, rx * 0.36)), ry: String(Math.max(4, h * 0.42)), fill: '#b89058', stroke: barkFill, 'stroke-width': '0.8' });
        // Bark highlight
        add('rect', { x: String(16 - rx * 0.6), y: String(y + 1), width: String(rx * 1.2), height: '3', rx: '1', fill: '#fff', opacity: '0.08' });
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
let _hotbarDirty = true;
let _prevHotbarState = '';
function markHotbarDirty() { _hotbarDirty = true; }

function buildHotbar() {
    // Build a lightweight fingerprint of hotbar state
    let state = inventory.selectedSlot + '|';
    for (let i = 0; i < HOTBAR_SIZE; i++) {
        const item = inventory.slots[i];
        state += item ? `${item.id}:${item.count}` : '_';
        state += ',';
    }
    if (state === _prevHotbarState && !_hotbarDirty) return;
    _prevHotbarState = state;
    _hotbarDirty = false;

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
            const icon = makeItemIcon(item.id, 30, item.meta);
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
    craftAreaEl.style.display = furnaceOpen ? 'none' : 'block';
    furnaceAreaEl.classList.toggle('open', furnaceOpen);
    recipeBookBtn.style.display = 'none'; // Recipe book replaced by resource crafting

    // Add resource-mode class for wider panel
    const invPanel = document.getElementById('inv-panel');
    if (invPanel) invPanel.classList.toggle('resource-mode', !furnaceOpen);

    // Show/hide resources panel
    if (resourcesPanelEl) resourcesPanelEl.style.display = furnaceOpen ? 'none' : 'grid';

    selectedCraftCategory = 'All';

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
    craftAreaEl.style.display = 'block';
    recipeBookBtn.style.display = 'none';

    // Remove resource-mode class
    const invPanel = document.getElementById('inv-panel');
    if (invPanel) invPanel.classList.remove('resource-mode');

    // Re-engage pointer lock
    document.body.requestPointerLock();
}

player.onToggleInventory = (open) => {
    if (open) openInventory('inventory');
    else closeInventory();
};
player.onRotatePlacement = () => {
    logPlacementAxis = (logPlacementAxis + 1) % 3;
    showStatusToast(`Log Axis: ${LOG_AXIS_LABELS[logPlacementAxis]}`, 1000);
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

// Block drop spawning — resources first, then item drops for non-resource blocks
player.onBlockBreak = (id, count, x, y, z) => {
    // Try yielding resources from the block
    const resourceYields = rollBlockResources(id);
    if (resourceYields) {
        for (const ry of resourceYields) {
            inventory.addResource(ry.resource, ry.amount);
            showResourceGain(ry.resource, ry.amount);
        }
        updateResourceHUD();
    } else {
        // No resource yield — use the old item drop system
        droppedItems.spawn(id, count, x, y, z);
    }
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

// Nature terrain mining — boulders, ore nodes, dirt
player.onGetNatureMineTarget = (origin, direction, reach = 6) => {
    const mgr = natureRenderer.mineableNodes;
    if (!mgr) return null;
    return mgr.raycastNode(origin, direction, reach);
};

player.onMineNature = (wx, wy, wz, toolKind, tier = null) => {
    const mgr = natureRenderer.mineableNodes;
    if (!mgr) return { mined: false };

    let result = null;
    if (toolKind === 'pickaxe') {
        // Try mineable node first (boulder / ore)
        // Use exact-position lookup, then spatial index, then brute-force
        let node = mgr.getNodeAt(wx, wy, wz);
        if (!node) {
            // Raycast fallback — the wx/wy/wz might be the node centre from
            // the ray-sphere test; try a tight brute-force radius search
            for (const [, nodes] of mgr.chunkNodes) {
                for (const n of nodes) {
                    if (n.destroyed) continue;
                    const dx = wx - n.x, dy = wy - n.y, dz = wz - n.z;
                    if (dx * dx + dy * dy + dz * dz < (n.radius + 0.5) * (n.radius + 0.5)) {
                        node = n;
                        break;
                    }
                }
                if (node) break;
            }
        }
        if (node) {
            result = mgr.mineNode(node, tier);
        }
    } else if (toolKind === 'shovel') {
        const getH = (x, z) => natureRenderer.getHeightAt(x, z);
        result = mgr.digDirt(wx, wy, wz, getH);
    }

    if (result && result.mined && result.yields) {
        for (const y of result.yields) {
            inventory.addResource(y.resource, y.amount);
            showResourceGain(y.resource, y.amount);
        }
        updateResourceHUD();
        sound.playMineBreak();
    }
    return result || { mined: false };
};

// Shovel dig — deform terrain, remove grass, give dirt
player.onDigTerrain = (wx, wz) => {
    if (!natureRenderer) return;
    const dug = natureRenderer.digHoleAt(wx, wz, 0.55, 0.35);
    if (dug) {
        // Surface-aware scoop: sand on sandy terrain, dirt otherwise
        const surfaceY = natureRenderer.getHeightAt(wx, wz);
        const surfaceMat = world.sampleGeneratedMicroMaterial(wx, surfaceY, wz, false);
        const resourceType = surfaceMat === BlockType.SAND ? ResourceType.SAND : ResourceType.DIRT;
        inventory.addResource(resourceType, 1);
        updateResourceHUD();
        showResourceGain(resourceType, 1);
        sound.playMineBreak();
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
        const dest = world.switchDimension(player.position, scene);
        if (dest && Number.isFinite(dest.x) && Number.isFinite(dest.y) && Number.isFinite(dest.z)) {
            player.position.set(dest.x, dest.y, dest.z);
            player.velocity.set(0, 0, 0);
        }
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
/** Get display name for an inventory item, including species-specific tree names */
function getDisplayName(item) {
    if (!item) return '';
    if (item.id === ItemType.FALLEN_TREE && item.meta?.species) {
        const sp = TreeSpecies[item.meta.species];
        return sp ? `${sp.name} Tree` : 'Tree';
    }
    return getItemName(item.id);
}

function renderInventoryUI() {
    if (furnaceOpen) {
        renderFurnaceUI();
    } else {
        // Use the new resource-based crafting UI
        renderResourceCraftUI();
    }
    renderBackpack();
    renderInvHotbar();
}

function createSlotEl(item, onClick, slotKey) {
    const slot = document.createElement('div');
    slot.className = 'inv-slot';
    if (item) {
        slot.appendChild(makeItemIcon(item.id, undefined, item.meta));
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
            tooltipEl.textContent = getDisplayName(item);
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
            const slot = { id: cursorItem.id, count: 1 };
            if (cursorItem.meta) slot.meta = cursorItem.meta;
            craftingGrid.slots[idx] = slot;
            cursorItem.count--;
            if (cursorItem.count <= 0) cursorItem = null;
        } else if (gridItem.id === cursorItem.id && inventory._metaMatch(gridItem.meta, cursorItem.meta) && gridItem.count < 64) {
            gridItem.count++;
            cursorItem.count--;
            if (cursorItem.count <= 0) cursorItem = null;
        } else {
            return; // incompatible slot, skip
        }
    } else if (source === 'inv') {
        const invItem = inventory.slots[idx];
        if (!invItem) {
            const slot = { id: cursorItem.id, count: 1 };
            if (cursorItem.meta) slot.meta = cursorItem.meta;
            inventory.slots[idx] = slot;
            cursorItem.count--;
            if (cursorItem.count <= 0) cursorItem = null;
        } else if (invItem.id === cursorItem.id && inventory._metaMatch(invItem.meta, cursorItem.meta) && invItem.count < 64) {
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
            if (cursorItem.id === gridItem.id && inventory._metaMatch(cursorItem.meta, gridItem.meta)) {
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
                if (gridItem.meta) cursorItem.meta = gridItem.meta;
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
                const slot = { id: cursorItem.id, count: 1 };
                if (cursorItem.meta) slot.meta = cursorItem.meta;
                inventory.slots[idx] = slot;
                cursorItem.count--;
                if (cursorItem.count <= 0) cursorItem = null;
            } else {
                inventory.slots[idx] = { ...cursorItem };
                cursorItem = null;
            }
        } else if (cursorItem && invItem) {
            if (cursorItem.id === invItem.id && inventory._metaMatch(cursorItem.meta, invItem.meta)) {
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
                if (invItem.meta) cursorItem.meta = invItem.meta;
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
        cursorItemEl.appendChild(makeItemIcon(cursorItem.id, undefined, cursorItem.meta));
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
let _prevHealth = -1;
function buildHealthBar() {
    if (player.health === _prevHealth) return;
    _prevHealth = player.health;
    const pct = Math.max(0, Math.min(100, (player.health / 20) * 100));
    const fill = document.getElementById('health-fill');
    const val = document.getElementById('health-value');
    const track = document.getElementById('health-track');
    if (fill) fill.style.width = pct + '%';
    if (val) val.textContent = Math.round(pct);
    if (track) {
        if (player.health <= 6) track.classList.add('low-health');
        else track.classList.remove('low-health');
    }
}

let _prevHunger = -1;
function buildHungerBar() {
    if (player.hunger === _prevHunger) return;
    _prevHunger = player.hunger;
    const pct = Math.max(0, Math.min(100, (player.hunger / 20) * 100));
    const fill = document.getElementById('hunger-fill');
    const val = document.getElementById('hunger-value');
    if (fill) fill.style.width = pct + '%';
    if (val) val.textContent = Math.round(pct);
}

let _prevXP = '';
function buildXPBar() {
    const xpFill = document.getElementById('status-xp-fill');
    const xpVal = document.getElementById('status-xp-value');
    if (!xpFill) return;
    const pct = inventory.xpProgress() * 100;
    const key = `${pct}|${inventory.level}`;
    if (key === _prevXP) return;
    _prevXP = key;
    xpFill.style.width = pct + '%';
    if (xpVal) xpVal.textContent = inventory.level > 0 ? `Lv ${inventory.level}` : Math.round(pct) + '%';
}

let _prevArmor = -1;
function buildArmorBar() {
    const armorBar = document.getElementById('armor-bar');
    if (!armorBar) return;
    const defense = inventory.getArmorDefense();
    if (defense === _prevArmor) return;
    _prevArmor = defense;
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

    // Ensure player is on the surface at their spawn point
    const surfH = natureRenderer.getHeightAt(player.position.x, player.position.z);
    player.position.y = Math.max(surfH, SEA_LEVEL) + 1.8;
    player.velocity.set(0, 0, 0);
    player.fallStartY = null;
});

// Initialize bars
buildHealthBar();
buildHungerBar();

// ——— Debug Info ———
let frameCount = 0;
let fps = 0;
let lastFpsTime = performance.now();
let _lastDebugUpdate = 0;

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

document.addEventListener('contextmenu', (e) => {
    if (document.pointerLockElement) e.preventDefault();
});

player.onRightClickWorld = () => {
    // Try picking up a fallen tree — gives wood resources
    if (fallenTreeManager.fallen.length > 0) {
        camera.getWorldDirection(_ftDir);
        _ftRaycaster.set(camera.position, _ftDir);
        _ftRaycaster.far = 8;
        const meshToPivot = new Map();
        for (const entry of fallenTreeManager.fallen) {
            entry.pivot.traverse(child => {
                if (child.isMesh || child.isInstancedMesh) meshToPivot.set(child, entry);
            });
        }
        if (meshToPivot.size > 0) {
            const meshes = Array.from(meshToPivot.keys());
            const hits = _ftRaycaster.intersectObjects(meshes, false);
            if (hits.length) {
                const entry = meshToPivot.get(hits[0].object);
                if (entry) {
                    const tSize = getTreeSize(entry.meta.trunkRadius);
                    const woodGain = TreeWoodYield[tSize].wood;
                    inventory.addResource(ResourceType.WOOD, woodGain);
                    showResourceGain(ResourceType.WOOD, woodGain);
                    updateResourceHUD();
                    fallenTreeManager.scene.remove(entry.pivot);
                    const idx = fallenTreeManager.fallen.indexOf(entry);
                    if (idx !== -1) fallenTreeManager.fallen.splice(idx, 1);
                    return true;
                }
            }
        }
    }
    // Try picking up tree pieces — gives wood resources
    if (treePieceManager.pieces.length > 0) {
        const r = treePieceManager._raycast(camera, 6);
        if (r) {
            inventory.addResource(ResourceType.WOOD, 5);
            showResourceGain(ResourceType.WOOD, 5);
            updateResourceHUD();
            treePieceManager.remove(r.piece);
            return true;
        }
    }
    return false;
};

// Left-click attack mobs
document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (player.dead || player.inventoryOpen) return;
    if (!document.pointerLockElement) return;

    const held = inventory.getHeldItem();
    const damage = (held && ToolData[held.id]) ? ToolData[held.id].damage : 1;
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    // ── Try tree chopping first if holding an axe ──
    if (held && AXE_IDS.has(held.id) && treeChopManager) {
        // Try chopping a fallen tree — award wood resources
        const chopFallen = fallenTreeManager.tryChop(camera);
        if (chopFallen) {
            if (chopFallen.stripped) {
                // Stage 0→1: foliage stripped, small wood bonus
                inventory.addResource(ResourceType.WOOD, 5);
                showResourceGain(ResourceType.WOOD, 5);
                updateResourceHUD();
                triggerSwing();
                return;
            }
            if (chopFallen.chopped) {
                // Stage 1→removed: large wood bonus
                inventory.addResource(ResourceType.WOOD, 30);
                showResourceGain(ResourceType.WOOD, 30);
                updateResourceHUD();
                triggerSwing();
                return;
            }
        }
        // Try chopping tree pieces — award wood resources
        if (treePieceManager.tryChop(camera)) {
            inventory.addResource(ResourceType.WOOD, 8);
            showResourceGain(ResourceType.WOOD, 8);
            updateResourceHUD();
            triggerSwing();
            return;
        }
        const chopResult = treeChopManager.tryChop(camera);
        if (chopResult.hit) {
            // Small per-chop wood trickle
            inventory.addResource(ResourceType.WOOD, 2);
            showResourceGain(ResourceType.WOOD, 2);
            updateResourceHUD();
            triggerSwing();
            return; // consumed the click
        }
    }

    const result = mobManager.hitMob(player.position, dir, damage, droppedItems);
    if (result && result.hit) {
        triggerSwing();
        sound.playMobHurt();
        // Award XP when mob dies
        if (result.mob && result.mob.health <= 0) {
            const xpAmount = MobXP[result.mob.type] || 3;
            inventory.addXP(xpAmount);
        }
        return;
    }

    // Sword/pickaxe/axe should still swing on click even if nothing was hit
    if (held && (SWORD_IDS.has(held.id) || PICKAXE_IDS.has(held.id) || AXE_IDS.has(held.id))) {
        triggerSwing();
    }
});

function gameLoop(now) {
    requestAnimationFrame(gameLoop);
    if (!gameLoop._started) { gameLoop._started = true; console.log('[Main] Game loop started'); }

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

    // Background music
    const isDaytime = timeOfDay >= 0.25 && timeOfDay <= 0.75;
    musicSystem.update(dt, isDaytime);

    // Update
    player.update(dt);
    world.update(player.position.x, player.position.z, dt);
    natureRenderer.update(player.position.x, player.position.z, dt);
    if (treeChopManager) treeChopManager.update(dt);

    // Spawn pending villagers from newly generated villages
    while (world.pendingVillagers.length > 0) {
        const v = world.pendingVillagers.pop();
        mobManager.spawnVillager(v.x, v.y, v.z, v.homeX, v.homeZ);
    }

    sky.position.copy(camera.position);
    torchLights.update(dt, player.position);
    updateFurnace(dt);
    treePieceManager.update(dt);

    // Update dropped items
    const pickedUp = droppedItems.update(dt, player.position, inventory);
    if (pickedUp && pickedUp.length > 0) {
        for (const pu of pickedUp) {
            // Resource conversion pickup — show popup
            if (pu._resource) {
                showResourceGain(pu._resource, pu._amount);
                updateResourceHUD();
            }
            // Old log metadata transfer for placement queue
            else if (pu.id === ItemType.LOG || TREE_PIECE_IDS.has(pu.id)) {
                const meta = pu._logMeta || { barkColor: 0x6b4226, species: 'oak', itemId: pu.id };
                const q = getPieceQueue(pu.id);
                for (let c = 0; c < pu.count; c++) q.push({ ...meta, itemId: pu.id });
            }
        }
    }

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

    // Debug (throttled — update 4x/sec instead of 60x)
    if (now - _lastDebugUpdate > 250) {
        _lastDebugUpdate = now;
        const pos = player.position;
        const held = inventory.getHeldItem();
        const heldName = held ? getDisplayName(held) : 'Empty';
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
        ].join('<br>');
    }

    // Render — world first, then hand item on top
    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(handScene, handCamera);
}

requestAnimationFrame(gameLoop);

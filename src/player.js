/**
 * Player — first-person camera, movement, physics, block interaction with inventory.
 * Now includes health, hunger, fall damage, food eating, and death/respawn.
 */
import * as THREE from 'three';
import { BlockType, BlockData, BlockDrops, ItemType, isSolid, isPlaceable, isFood, isArmor, FoodData, getMineTime, ToolData, canGetDrop } from './blocks.js';
import { CHUNK_HEIGHT } from './chunk.js';
import { MICRO_UNIT } from './microvoxel.js';

const GRAVITY = 28;
const JUMP_VELOCITY = 9;
const MOVE_SPEED = 5.5;
const SPRINT_SPEED = 8;
const CROUCH_SPEED = 1.8;
const MOUSE_SENSITIVITY = 0.002;
const PLAYER_HEIGHT = 1.62;
const PLAYER_CROUCH_HEIGHT = 0.81;
const PLAYER_WIDTH = 0.3;
const REACH_DISTANCE = 6;
const SWIM_SPEED = 3.0;
const WATER_GRAVITY = 5;       // reduced gravity in water
const SWIM_UP_VELOCITY = 4.5;  // speed when pressing space in water
const HOTBAR_SCROLL_STEP = 85;
const HOTBAR_SCROLL_COOLDOWN = 55; // ms between slot changes
const LAVA_DAMAGE_INTERVAL = 0.6;
const LAVA_DAMAGE = 2;
const BURN_DURATION_AFTER_LAVA = 4.0;
const BURN_DAMAGE_INTERVAL = 1.0;
const BURN_DAMAGE = 1;

// Health & hunger constants
const MAX_HEALTH = 20;       // 10 hearts * 2 half-hearts
const MAX_HUNGER = 20;       // 10 shanks * 2 half-shanks
const MAX_SATURATION = 20;
const HUNGER_DRAIN_INTERVAL = 8.0; // seconds between hunger ticks
const HUNGER_SPRINT_MULT = 2.0;    // sprinting drains hunger faster
const HEALTH_REGEN_INTERVAL = 2.0; // seconds between regen ticks when hunger >= 18
const STARVATION_INTERVAL = 3.0;   // seconds between starvation damage ticks
const FALL_DAMAGE_THRESHOLD = 3.5; // blocks fallen before taking damage
const FALL_DAMAGE_MULTIPLIER = 1;  // damage per block past threshold (half-hearts)
const TOOL_ACTION_INTERVAL = 0.16;
const SHOVEL_BRUSH_RADIUS = 0.38;
const PICKAXE_FRACTURE_RADIUS = 0.34;
const SHOVEL_DUMP_RADIUS = 0.28;
const STEP_HEIGHT = 1.05;
const MAX_ADAPTIVE_STEP_HEIGHT = 1.12;
const GROUND_SNAP_DISTANCE = 0.18;
const SUPPORT_PROBE_EPSILON = MICRO_UNIT * 0.2;

export class Player {
    constructor(camera, world, inventory) {
        this.camera = camera;
        this.world = world;
        this.inventory = inventory;

        this.position = new THREE.Vector3(0, 60, 0);
        this.spawnPoint = this.position.clone();
        this.hasBedSpawn = false;
        this.velocity = new THREE.Vector3(0, 0, 0);
        this.rotation = { yaw: 0, pitch: 0 };
        this.onGround = false;
        this._isCrouching = false;
        this._prevCamY = undefined;

        // Input state
        this.keys = { forward: false, backward: false, left: false, right: false, jump: false, sprint: false, crouch: false };
        this.locked = false;

        // Block interaction
        this.raycaster = new THREE.Raycaster();
        this.highlightBox = null;
        this.placementPreview = null; // wireframe showing where plank will be placed

        // UI state
        this.inventoryOpen = false;
        this.craftingTableOpen = false;

        // Health & Hunger
        this.health = MAX_HEALTH;
        this.hunger = MAX_HUNGER;
        this.saturation = 5.0;  // initial saturation bonus
        this.hungerTimer = 0;
        this.regenTimer = 0;
        this.starvationTimer = 0;
        this.dead = false;

        // Fall tracking
        this.fallStartY = null;     // Y when we left the ground
        this.wasFalling = false;

        // Damage flash
        this.damageFlash = 0;       // counts down from 1

        // Spawn point
        this.spawnPoint = new THREE.Vector3(0, 60, 0);

        // Mining state
        this.mining = false;            // is left mouse held
        this.mineTarget = null;         // { x, y, z, block }
        this.mineProgress = 0;          // seconds accumulated
        this.mineTime = 0;              // total seconds needed
        this.mineBreakOverlay = null;   // THREE.Mesh for crack overlay

        // Water / swimming
        this.inWater = false;
        this.headInWater = false;
        this.inLava = false;
        this.lavaDamageTimer = 0;
        this.burnTime = 0;
        this.burnTickTimer = 0;

        // Callbacks set by main.js
        this.onToggleInventory = null;
        this.onOpenCraftingTable = null;
        this.onOpenFurnace = null;
        this.onDeath = null;
        this.onDamage = null;
        this.onHealthChange = null;
        this.onBlockBreak = null;   // (id, count, x, y, z) - spawn dropped items
        this.onSleep = null;        // () - sleep in bed
        this.onEat = null;
        this.onBurnChange = null;
        this.onPortalTravel = null;
        this.onOpenEnchantingTable = null;
        this.onBlockPlace = null;   // (x, y, z, blockType) - block placed by player
        this.onBlockRemove = null;  // (x, y, z) - block removed by player
        this.onRightClickWorld = null; // () => boolean, return true to consume right-click
        this.onRotatePlacement = null; // () - rotate log placement axis
        this.onMineNature = null;   // (wx, wy, wz, toolKind) => {mined, yields} — mine nature terrain nodes
        this.onGetNatureMineTarget = null; // (origin, direction, reach) => {x,y,z,hitPoint,radius,nodeType}|null
        this.onDigTerrain = null;   // (wx, wz) — dig hole in smooth terrain and get dirt

        // Hotbar wheel smoothing
        this.hotbarScrollAccumulator = 0;
        this.hotbarLastScrollAt = 0;

        // Volumetric terrain interaction state
        this.toolActionTimer = 0;
        this.looseMaterialPouch = new Map();
        this.microDropRemainders = new Map();

        this.setupControls();
        this.setupHighlight();
    }

    setupControls() {
        document.addEventListener('keydown', (e) => {
            if (this.dead) return;

            // Prevent browser shortcuts when pointer is locked (Ctrl+W, etc.)
            if (this.locked && (e.code === 'ControlLeft' || e.code === 'ControlRight')) {
                e.preventDefault();
            }

            if (this.inventoryOpen) {
                if (e.code === 'KeyE' || e.code === 'Escape') {
                    e.preventDefault();
                    if (this.onToggleInventory) this.onToggleInventory(false);
                }
                return;
            }

            switch (e.code) {
                case 'KeyW': this.keys.forward = true; break;
                case 'KeyS': this.keys.backward = true; break;
                case 'KeyA': this.keys.left = true; break;
                case 'KeyD': this.keys.right = true; break;
                case 'Space': this.keys.jump = true; break;
                case 'ShiftLeft': case 'ShiftRight': this.keys.crouch = true; break;
                case 'ControlLeft': case 'ControlRight': this.keys.sprint = true; break;
                case 'KeyE':
                    if (this.locked && this.onToggleInventory) {
                        this.onToggleInventory(true);
                    }
                    break;
                case 'Digit1': this.inventory.selectedSlot = 0; break;
                case 'Digit2': this.inventory.selectedSlot = 1; break;
                case 'Digit3': this.inventory.selectedSlot = 2; break;
                case 'Digit4': this.inventory.selectedSlot = 3; break;
                case 'Digit5': this.inventory.selectedSlot = 4; break;
                case 'Digit6': this.inventory.selectedSlot = 5; break;
                case 'Digit7': this.inventory.selectedSlot = 6; break;
                case 'Digit8': this.inventory.selectedSlot = 7; break;
                case 'Digit9': this.inventory.selectedSlot = 8; break;
                case 'KeyR':
                    if (this.locked && this.onRotatePlacement) {
                        this.onRotatePlacement();
                    }
                    break;
            }
        });

        document.addEventListener('keyup', (e) => {
            switch (e.code) {
                case 'KeyW': this.keys.forward = false; break;
                case 'KeyS': this.keys.backward = false; break;
                case 'KeyA': this.keys.left = false; break;
                case 'KeyD': this.keys.right = false; break;
                case 'Space': this.keys.jump = false; break;
                case 'ShiftLeft': case 'ShiftRight': this.keys.crouch = false; break;
                case 'ControlLeft': case 'ControlRight': this.keys.sprint = false; break;
            }
        });

        document.addEventListener('mousemove', (e) => {
            if (!this.locked) return;
            this.rotation.yaw -= e.movementX * MOUSE_SENSITIVITY;
            this.rotation.pitch -= e.movementY * MOUSE_SENSITIVITY;
            this.rotation.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, this.rotation.pitch));
        });

        // Pointer lock
        const overlay = document.getElementById('overlay');
        document.addEventListener('click', (e) => {
            if (this.inventoryOpen || this.dead) return;
            if (e.target && e.target.closest && e.target.closest('[data-no-pointerlock="true"]')) return;
            if (!this.locked) {
                document.body.requestPointerLock();
            }
        });

        document.addEventListener('pointerlockchange', () => {
            this.locked = !!document.pointerLockElement;
            if (!this.locked && !this.inventoryOpen && !this.dead) {
                overlay.style.display = 'flex';
            } else if (this.locked) {
                overlay.style.display = 'none';
            }
        });

        // Block break/place/eat
        document.addEventListener('mousedown', (e) => {
            if (!this.locked || this.inventoryOpen || this.dead) return;
            if (e.button === 0) this.startMining();
            if (e.button === 2) {
                e.preventDefault();
                try {
                    if (this.onRightClickWorld && this.onRightClickWorld(e)) return;
                } catch (err) {
                    console.error('onRightClickWorld failed:', err);
                    return;
                }
                this.interactBlock();
            }
        });

        document.addEventListener('mouseup', (e) => {
            if (e.button === 0) this.stopMining();
        });

        // Scroll wheel for hotbar (smoothed and slower)
        document.addEventListener('wheel', (e) => {
            if (this.inventoryOpen || this.dead) return;
            e.preventDefault();

            this.hotbarScrollAccumulator += e.deltaY;

            const now = performance.now();
            if (now - this.hotbarLastScrollAt < HOTBAR_SCROLL_COOLDOWN) return;

            while (Math.abs(this.hotbarScrollAccumulator) >= HOTBAR_SCROLL_STEP) {
                if (this.hotbarScrollAccumulator > 0) {
                    this.inventory.selectedSlot = (this.inventory.selectedSlot + 1) % 9;
                    this.hotbarScrollAccumulator -= HOTBAR_SCROLL_STEP;
                } else {
                    this.inventory.selectedSlot = (this.inventory.selectedSlot + 8) % 9;
                    this.hotbarScrollAccumulator += HOTBAR_SCROLL_STEP;
                }
                this.hotbarLastScrollAt = now;

                // one slot per cooldown for smoother/slower feel
                break;
            }
        }, { passive: false });

        document.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    setupHighlight() {
        const geo = new THREE.BoxGeometry(1.005, 1.005, 1.005);
        const mat = new THREE.MeshBasicMaterial({
            color: 0x000000,
            wireframe: true,
            transparent: true,
            opacity: 0.4,
        });
        this.highlightBox = new THREE.Mesh(geo, mat);
        this.highlightBox.visible = false;

        // Placement preview wireframe for planks (shows where block will go)
        const previewMat = new THREE.MeshBasicMaterial({
            color: 0x00ff00,
            wireframe: true,
            transparent: true,
            opacity: 0.5,
        });
        // Default 1x1x1; we'll swap geometry dynamically
        this.placementPreview = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), previewMat);
        this.placementPreview.visible = false;

        // Mining break overlay (darkens as you mine)
        const breakGeo = new THREE.BoxGeometry(1.01, 1.01, 1.01);
        const breakMat = new THREE.MeshBasicMaterial({
            color: 0x000000,
            transparent: true,
            opacity: 0,
            depthTest: true,
        });
        this.mineBreakOverlay = new THREE.Mesh(breakGeo, breakMat);
        this.mineBreakOverlay.visible = false;
    }

    // ——— Damage / Health ———

    takeDamage(amount) {
        if (this.dead) return;
        // Armor damage reduction: each defense point = 4% reduction
        const armorDef = this.inventory.getArmorDefense();
        const reduction = Math.min(0.8, armorDef * 0.04); // max 80% reduction
        const reduced = Math.max(1, Math.round(amount * (1 - reduction)));
        this.health = Math.max(0, this.health - reduced);
        this.damageFlash = 1.0;
        if (this.onDamage) this.onDamage(reduced);
        if (this.onHealthChange) this.onHealthChange();
        if (this.health <= 0) {
            this.die();
        }
    }

    heal(amount) {
        if (this.dead) return;
        this.health = Math.min(MAX_HEALTH, this.health + amount);
        if (this.onHealthChange) this.onHealthChange();
    }

    die() {
        this.dead = true;
        this.keys = { forward: false, backward: false, left: false, right: false, jump: false, sprint: false, crouch: false };
        this.velocity.set(0, 0, 0);
        this.highlightBox.visible = false;
        if (this.onDeath) this.onDeath();
    }

    respawn() {
        this.dead = false;
        this.health = MAX_HEALTH;
        this.hunger = MAX_HUNGER;
        this.saturation = 5.0;
        this.damageFlash = 0;
        this.hungerTimer = 0;
        this.regenTimer = 0;
        this.starvationTimer = 0;
        this.fallStartY = null;
        this.wasFalling = false;
        this.mining = false;
        this.mineProgress = 0;
        this.mineTarget = null;
        this.mineBreakOverlay.visible = false;
        if (this.hasBedSpawn) {
            this.position.copy(this.spawnPoint);
            if (this.collides(this.position.x, this.position.y, this.position.z)) {
                this.hasBedSpawn = false;
                this.position.y = this.world.getSpawnHeight(this.spawnPoint.x, this.spawnPoint.z);
            }
        } else {
            this.position.copy(this.spawnPoint);
            this.position.y = this.world.getSpawnHeight(this.spawnPoint.x, this.spawnPoint.z);
        }
        this.velocity.set(0, 0, 0);
        if (this.onHealthChange) this.onHealthChange();
        document.body.requestPointerLock();
    }

    setRespawnPoint(x, y, z, isBed = false) {
        this.spawnPoint.set(x, y, z);
        this.hasBedSpawn = isBed;
    }

    clearBedRespawn() {
        this.hasBedSpawn = false;
    }

    // ——— Food ———

    eatFood() {
        const held = this.inventory.getHeldItem();
        if (!held) return false;
        if (!isFood(held.id)) return false;
        if (this.hunger >= MAX_HUNGER) return false; // already full

        const food = FoodData[held.id];
        this.hunger = Math.min(MAX_HUNGER, this.hunger + food.hunger);
        this.saturation = Math.min(this.hunger, this.saturation + food.saturation);
        this.inventory.useHeldItem();
        if (this.onEat) this.onEat(held.id);
        return true;
    }

    // ——— Mining ———

    startMining() {
        this.mining = true;
        this.mineProgress = 0;
        this.mineTarget = null;
    }

    stopMining() {
        this.mining = false;
        this.mineProgress = 0;
        this.mineTarget = null;
        this.mineBreakOverlay.visible = false;
    }

    getActiveToolKind() {
        const held = this.inventory.getHeldItem();
        return held ? ToolData[held.id]?.type || null : null;
    }

    storeLooseMaterial(type, cellCount) {
        if (!cellCount) return;
        this.looseMaterialPouch.set(type, (this.looseMaterialPouch.get(type) || 0) + cellCount);
    }

    getLooseMaterialSelection() {
        let bestType = null;
        let bestCount = 0;
        for (const [type, count] of this.looseMaterialPouch) {
            if (count > bestCount) {
                bestType = type;
                bestCount = count;
            }
        }
        return bestType ? { type: bestType, count: bestCount } : null;
    }

    addMicroDrops(removedByType, dropDivisor = 4096) {
        for (const [type, cells] of removedByType.entries()) {
            const next = (this.microDropRemainders.get(type) || 0) + cells;
            const wholeDrops = Math.floor(next / dropDivisor);
            this.microDropRemainders.set(type, next % dropDivisor);
            if (!wholeDrops) continue;

            const drops = BlockDrops[type];
            if (!drops) continue;
            for (const drop of drops) {
                const count = drop.count * wholeDrops;
                if (this.onBlockBreak) {
                    this.onBlockBreak(drop.type, count, this.position.x, this.position.y, this.position.z);
                } else {
                    this.inventory.addItem(drop.type, count);
                }
            }
        }
    }

    updateToolAction(dt) {
        this.toolActionTimer = Math.max(0, this.toolActionTimer - dt);
        const target = this.getTargetVoxel();
        const held = this.inventory.getHeldItem();
        const tool = held ? ToolData[held.id] : null;
        if (!target || !tool) {
            this.mineBreakOverlay.visible = false;
            return;
        }

        const radius = tool.type === 'shovel' ? SHOVEL_BRUSH_RADIUS : PICKAXE_FRACTURE_RADIUS;
        this.mineBreakOverlay.position.copy(target.hitPoint);
        this.mineBreakOverlay.scale.set(radius * 2, radius * 2, radius * 2);
        this.mineBreakOverlay.visible = true;
        this.mineBreakOverlay.material.opacity = 0.2;

        if (this.toolActionTimer > 0) return;

        if (tool.type === 'shovel') {
            const removed = this.world.scoopLooseMaterial(target.hitPoint, SHOVEL_BRUSH_RADIUS + tool.tier * 0.02);
            let changed = false;
            for (const [type, cells] of removed.entries()) {
                this.storeLooseMaterial(type, cells);
                changed = true;
            }
            if (changed) {
                this.toolActionTimer = TOOL_ACTION_INTERVAL;
            } else if (this.onMineNature) {
                // If no loose material was scooped, try digging nature dirt
                const wx = Math.floor(target.hitPoint.x);
                const wy = Math.floor(target.hitPoint.y);
                const wz = Math.floor(target.hitPoint.z);
                const result = this.onMineNature(wx, wy, wz, 'shovel');
                if (result && result.mined) {
                    this.toolActionTimer = TOOL_ACTION_INTERVAL;
                }
            }
            return;
        }

        if (tool.type === 'pickaxe') {
            const removed = this.world.fractureHardMaterial(target.hitPoint, PICKAXE_FRACTURE_RADIUS + tool.tier * 0.025);
            if (removed.size > 0) {
                this.addMicroDrops(removed, 3072);
                this.toolActionTimer = TOOL_ACTION_INTERVAL + 0.04;
            }
            return;
        }

        if (tool.type === 'axe' && target.block !== BlockType.AIR) {
            if (target.micro) {
                const tree = this.world.fellNativeTreeAt(target.hitPoint.x, target.hitPoint.y, target.hitPoint.z);
                if (tree) {
                    const trunkType = tree.type === 'birch' ? BlockType.BIRCH_WOOD : tree.type === 'spruce' ? BlockType.SPRUCE_WOOD : BlockType.WOOD;
                    const logDrops = Math.max(3, Math.round(tree.trunkHeight));
                    if (this.onBlockBreak) this.onBlockBreak(trunkType, logDrops, tree.x, tree.baseY + 1, tree.z);
                    else this.inventory.addItem(trunkType, logDrops);
                    this.toolActionTimer = TOOL_ACTION_INTERVAL + 0.08;
                    return;
                }
            }

            const removed = this.world.chopWoodCluster(target.x, target.y, target.z, 28);
            if (removed.length > 0) {
                for (const part of removed) {
                    const drops = BlockDrops[part.type];
                    if (!drops) continue;
                    for (const drop of drops) {
                        if (this.onBlockBreak) this.onBlockBreak(drop.type, drop.count, part.x + 0.5, part.y + 0.5, part.z + 0.5);
                        else this.inventory.addItem(drop.type, drop.count);
                    }
                }
                this.toolActionTimer = TOOL_ACTION_INTERVAL + 0.08;
            }
        }
    }

    updateMining(dt) {
        if (!this.mining || this.dead || this.inventoryOpen) {
            if (this.mineBreakOverlay.visible) this.mineBreakOverlay.visible = false;
            return;
        }

        const activeToolKind = this.getActiveToolKind();
        if (activeToolKind === 'shovel') {
            this._updateShovelDig(dt);
            return;
        }
        if (activeToolKind === 'axe') {
            this.updateToolAction(dt);
            return;
        }

        if (activeToolKind === 'pickaxe' && this.onMineNature) {
            const natureNodeTarget = this.getTargetNatureNode();
            if (natureNodeTarget) {
                this._updateNatureMining(dt, natureNodeTarget);
                return;
            }
        }

        const target = this.getTargetBlock();
        if (!target || target.block === BlockType.BEDROCK) {
            this.mineProgress = 0;
            this.mineTarget = null;
            this.mineBreakOverlay.visible = false;
            return;
        }

        // Don't allow mining nature terrain ground — only real (placed) blocks
        // BUT allow mining mineable nature nodes (boulders, ore)
        const placedBlock = this.world.getBlock(target.x, target.y, target.z);
        if (placedBlock === BlockType.AIR) {
            // Check for mineable nature node at this location
            if (this.onMineNature && activeToolKind === 'pickaxe') {
                this._updateNatureMining(dt, target);
            } else {
                this.mineProgress = 0;
                this.mineTarget = null;
                this.mineBreakOverlay.visible = false;
            }
            return;
        }

        // If we're looking at a different block, reset progress
        if (!this.mineTarget ||
            this.mineTarget.x !== target.x ||
            this.mineTarget.y !== target.y ||
            this.mineTarget.z !== target.z) {
            this.mineTarget = { x: target.x, y: target.y, z: target.z, block: target.block };
            this.mineProgress = 0;

            // Calculate mine time based on held tool
            const held = this.inventory.getHeldItem();
            this.mineTime = getMineTime(target.block, held ? held.id : null);
        }

        if (this.mineTime < 0) return; // unbreakable

        this.mineProgress += dt;

        // Show break overlay
        const overlayScale = Math.max(1, (target.radius || 0.5) * 2);
        this.mineBreakOverlay.scale.set(overlayScale, overlayScale, overlayScale);
        if (target.hitPoint) {
            this.mineBreakOverlay.position.copy(target.hitPoint);
        } else {
            this.mineBreakOverlay.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
        }
        this.mineBreakOverlay.visible = true;
        this.mineBreakOverlay.material.opacity = Math.min(0.6, (this.mineProgress / this.mineTime) * 0.6);

        if (this.mineProgress >= this.mineTime) {
            this.completeBreak(target);
        }
    }

    /**
     * Handle mining nature terrain nodes (boulders, ore).
     * Called from updateMining when the target is nature terrain and player has a pickaxe.
     */
    _updateNatureMining(dt, target) {
        const held = this.inventory.getHeldItem();
        const tool = held ? ToolData[held.id] : null;
        const tier = (tool && tool.type === 'pickaxe') ? tool.tier : null;

        // Faster swing with better pickaxe
        const speed = tool ? tool.speed : 1.0;
        const NATURE_MINE_TIME = 1.4 / speed; // base 1.4s scaled by tool speed

        // Stable identity: use rounded node center so float jitter doesn't reset progress
        const nx = Math.round(target.x * 100);
        const ny = Math.round(target.y * 100);
        const nz = Math.round(target.z * 100);

        if (!this.mineTarget ||
            this.mineTarget._nx !== nx ||
            this.mineTarget._ny !== ny ||
            this.mineTarget._nz !== nz ||
            !this.mineTarget.isNature) {
            this.mineTarget = { x: target.x, y: target.y, z: target.z, _nx: nx, _ny: ny, _nz: nz, isNature: true };
            this.mineProgress = 0;
            this.mineTime = NATURE_MINE_TIME;
        }

        this.mineProgress += dt;

        // Show break overlay centred on the node
        const overlayScale = Math.max(1, (target.radius || 0.5) * 2.2);
        this.mineBreakOverlay.scale.set(overlayScale, overlayScale, overlayScale);
        this.mineBreakOverlay.position.set(target.x, target.y, target.z);
        this.mineBreakOverlay.visible = true;
        this.mineBreakOverlay.material.opacity = Math.min(0.6, (this.mineProgress / this.mineTime) * 0.6);

        if (this.mineProgress >= this.mineTime) {
            // Call the nature mining handler with tier info
            const result = this.onMineNature(target.x, target.y, target.z, 'pickaxe', tier);
            if (result && result.mined) {
                // Yields are handled by main.js via the callback
            }
            this.mineProgress = 0;
            this.mineTarget = null;
            this.mineBreakOverlay.visible = false;
        }
    }

    /**
     * Handle shovel digging on terrain surface.
     * Timed action: 1.0s base for wooden shovel, faster for better shovels.
     * On completion, calls onDigTerrain to deform terrain + give dirt.
     */
    _updateShovelDig(dt) {
        // Use getTargetBlock first (works for nature terrain surface hits)
        const target = this.getTargetBlock();
        if (!target || !target.natureHit) {
            this.mineProgress = 0;
            this.mineTarget = null;
            this.mineBreakOverlay.visible = false;
            return;
        }

        const held = this.inventory.getHeldItem();
        const tool = held ? ToolData[held.id] : null;
        if (!tool || tool.type !== 'shovel') {
            this.mineProgress = 0;
            this.mineTarget = null;
            this.mineBreakOverlay.visible = false;
            return;
        }

        // Base dig time 1.0s for wooden shovel, scaled by tool speed
        const SHOVEL_DIG_BASE = 1.0;
        const digTime = SHOVEL_DIG_BASE / tool.speed;

        // If looking at a different block, reset progress
        if (!this.mineTarget ||
            this.mineTarget.x !== target.x ||
            this.mineTarget.y !== target.y ||
            this.mineTarget.z !== target.z ||
            !this.mineTarget.isShovelDig) {
            this.mineTarget = { x: target.x, y: target.y, z: target.z, block: target.block, isShovelDig: true };
            this.mineProgress = 0;
            this.mineTime = digTime;
        }

        this.mineProgress += dt;

        // Show break overlay
        this.mineBreakOverlay.scale.set(1, 1, 1);
        this.mineBreakOverlay.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
        this.mineBreakOverlay.visible = true;
        this.mineBreakOverlay.material.opacity = Math.min(0.6, (this.mineProgress / this.mineTime) * 0.6);

        if (this.mineProgress >= this.mineTime) {
            // Dig completed — call terrain dig handler
            if (this.onDigTerrain) {
                this.onDigTerrain(target.x + 0.5, target.z + 0.5);
            }
            this.mineProgress = 0;
            this.mineTarget = null;
            this.mineBreakOverlay.visible = false;
        }
    }

    completeBreak(target) {
        const held = this.inventory.getHeldItem();
        const heldId = held ? held.id : null;
        const pairedBed = target.block === BlockType.BED ? this.findAdjacentBedPart(target.x, target.y, target.z) : null;

        // Only give drops if the player has the correct tool
        if (canGetDrop(target.block, heldId)) {
            const drops = BlockDrops[target.block];
            if (drops) {
                for (const drop of drops) {
                    if (this.onBlockBreak) {
                        this.onBlockBreak(drop.type, drop.count, target.x + 0.5, target.y + 0.5, target.z + 0.5);
                    } else {
                        this.inventory.addItem(drop.type, drop.count);
                    }
                }
            }
            // Leaves have a random chance to drop sticks or apples
            const isLeafBlock = target.block === BlockType.LEAVES || target.block === BlockType.BIRCH_LEAVES || target.block === BlockType.SPRUCE_LEAVES;
            if (isLeafBlock) {
                if (Math.random() < 0.15) {
                    if (this.onBlockBreak) this.onBlockBreak(ItemType.STICK, 1, target.x + 0.5, target.y + 0.5, target.z + 0.5);
                    else this.inventory.addItem(ItemType.STICK, 1);
                }
                if (Math.random() < 0.05) {
                    if (this.onBlockBreak) this.onBlockBreak(ItemType.APPLE, 1, target.x + 0.5, target.y + 0.5, target.z + 0.5);
                    else this.inventory.addItem(ItemType.APPLE, 1);
                }
            }
        }

        this.world.setBlock(target.x, target.y, target.z, BlockType.AIR);
        if (this.onBlockRemove) this.onBlockRemove(target.x, target.y, target.z);
        if (pairedBed) {
            this.world.setBlock(pairedBed.x, pairedBed.y, pairedBed.z, BlockType.AIR);
            if (this.onBlockRemove) this.onBlockRemove(pairedBed.x, pairedBed.y, pairedBed.z);
        }

        // Reset for continuous mining
        this.mineProgress = 0;
        this.mineTarget = null;
        this.mineBreakOverlay.visible = false;
    }

    findAdjacentBedPart(x, y, z) {
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dz] of dirs) {
            if (this.world.getBlock(x + dx, y, z + dz) === BlockType.BED) {
                return { x: x + dx, y, z: z + dz };
            }
        }
        return null;
    }

    isReplaceableAt(x, y, z) {
        const block = this.world.getBlock(x, y, z);
        const material = this.world.getMaterialAtPosition(x + 0.5, y + 0.5, z + 0.5, true);
        const structuralReplaceable = block === BlockType.AIR || block === BlockType.WATER || block === BlockType.LAVA;
        const materialReplaceable = material === BlockType.AIR || material === BlockType.WATER || material === BlockType.LAVA;
        return structuralReplaceable && materialReplaceable;
    }

    isCellInsidePlayer(x, y, z) {
        const h = this._isCrouching ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;
        const playerMin = this.position.clone().sub(new THREE.Vector3(PLAYER_WIDTH, h, PLAYER_WIDTH));
        const playerMax = this.position.clone().add(new THREE.Vector3(PLAYER_WIDTH, 0.18, PLAYER_WIDTH));
        return x >= Math.floor(playerMin.x) && x <= Math.floor(playerMax.x) &&
            y >= Math.floor(playerMin.y) && y <= Math.floor(playerMax.y) &&
            z >= Math.floor(playerMin.z) && z <= Math.floor(playerMax.z);
    }

    getTallestSupportUnder(x, z, footY, maxStepUp = STEP_HEIGHT, maxDrop = GROUND_SNAP_DISTANCE + MICRO_UNIT, minSupportSamples = 2) {
        const probeRadius = PLAYER_WIDTH * 0.84;
        const samples = [];
        const gridSteps = [-1, -0.5, 0, 0.5, 1];
        for (const gx of gridSteps) {
            for (const gz of gridSteps) {
                samples.push([x + gx * probeRadius, z + gz * probeRadius]);
            }
        }

        const startBoundary = Math.ceil((footY + maxStepUp) / MICRO_UNIT) * MICRO_UNIT;
        const endBoundary = Math.floor((footY - maxDrop) / MICRO_UNIT) * MICRO_UNIT;
        let bestBoundary = null;
        let bestCount = 0;

        for (let boundary = startBoundary; boundary >= endBoundary; boundary -= MICRO_UNIT) {
            let supportCount = 0;
            for (const [sx, sz] of samples) {
                const belowSolid = this.world.isSolidAtPosition(sx, boundary - SUPPORT_PROBE_EPSILON, sz);
                if (!belowSolid) continue;

                const aboveSolid = this.world.isSolidAtPosition(sx, boundary + SUPPORT_PROBE_EPSILON, sz);
                if (aboveSolid) continue;

                supportCount++;
            }

            if (supportCount >= minSupportSamples) return boundary;
            if (supportCount > bestCount) {
                bestCount = supportCount;
                bestBoundary = boundary;
            }
        }

        return bestCount > 0 ? bestBoundary : null;
    }

    collidesForStep(x, y, z) {
        const hw = PLAYER_WIDTH - MICRO_UNIT * 0.5;
        const h = this._isCrouching ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;
        const ySamples = [y - h * 0.45, y - 0.2, y + 0.1];
        const xSamples = [x - hw, x, x + hw];
        const zSamples = [z - hw, z, z + hw];

        for (const sy of ySamples) {
            for (const sx of xSamples) {
                for (const sz of zSamples) {
                    if (this.world.isSolidAtPosition(sx, sy, sz)) return true;
                }
            }
        }
        return false;
    }

    getAdaptiveStepHeight(horizontalSpeed) {
        let stepHeight = STEP_HEIGHT;
        if (horizontalSpeed > MOVE_SPEED * 0.75) stepHeight += MICRO_UNIT * 2;
        if (horizontalSpeed > MOVE_SPEED * 1.05) stepHeight += MICRO_UNIT * 2;
        if (this.keys.sprint) stepHeight += MICRO_UNIT * 2;
        return Math.min(MAX_ADAPTIVE_STEP_HEIGHT, stepHeight);
    }

    tryStepMove(nextX, nextZ, maxStepHeight = STEP_HEIGHT) {
        if (this.inWater) return false;

        const h = this._isCrouching ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;
        const currentFootY = this.position.y - h;
        const currentSupport = this.getTallestSupportUnder(this.position.x, this.position.z, currentFootY, 0, GROUND_SNAP_DISTANCE + MICRO_UNIT, 2);
        const nearGround = currentSupport !== null && currentFootY - currentSupport <= GROUND_SNAP_DISTANCE + MICRO_UNIT;
        if (!this.onGround && !nearGround) return false;

        const footY = currentFootY;
        const raisedY = this.position.y + maxStepHeight;

        // First verify there is enough headroom to lift the body.
        if (this.collidesForStep(this.position.x, raisedY, this.position.z)) return false;

        // Then verify the player can move forward while lifted.
        if (this.collidesForStep(nextX, raisedY, nextZ)) return false;

        // After moving forward at the raised height, settle onto the highest support underfoot.
        const raisedFootY = raisedY - h;
        const supportY = this.getTallestSupportUnder(
            nextX,
            nextZ,
            raisedFootY,
            0,
            maxStepHeight + GROUND_SNAP_DISTANCE + MICRO_UNIT,
            3,
        );
        if (supportY === null) return false;

        const stepUp = supportY - footY;
        if (stepUp < -SUPPORT_PROBE_EPSILON || stepUp > maxStepHeight + SUPPORT_PROBE_EPSILON) return false;

        this.position.y = supportY + h;
        this.position.x = nextX;
        this.position.z = nextZ;
        this.onGround = true;
        this.velocity.y = 0;
        return true;
    }

    // ——— Block Interaction ———

    getTargetBlock(targetFluids = false) {
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        this.raycaster.set(this.camera.position, dir);
        this.raycaster.far = REACH_DISTANCE;

        const step = 0.05;
        const pos = new THREE.Vector3();

        for (let t = 0; t < REACH_DISTANCE; t += step) {
            pos.copy(this.camera.position).addScaledVector(dir, t);
            const bx = Math.floor(pos.x);
            const by = Math.floor(pos.y);
            const bz = Math.floor(pos.z);

            // Check structural / placed blocks
            let block = this.world.getBlock(bx, by, bz);
            let fromNatureTerrain = false;

            // Also check nature terrain surface (returns STONE below surface)
            if (block === BlockType.AIR) {
                block = this.world.getMaterialAtPosition(pos.x, pos.y, pos.z, targetFluids);
                if (block !== BlockType.AIR) fromNatureTerrain = true;
            }

            if (block === BlockType.AIR) continue;
            const isFluid = (block === BlockType.WATER || block === BlockType.LAVA);
            if (isFluid && !targetFluids) continue;

            let nx, ny, nz;
            if (fromNatureTerrain) {
                // Nature terrain hit — compute proper placement normal from ray step
                const prev = new THREE.Vector3().copy(this.camera.position).addScaledVector(dir, t - step);
                const pbx = Math.floor(prev.x);
                const pby = Math.floor(prev.y);
                const pbz = Math.floor(prev.z);
                nx = pbx - bx;
                ny = pby - by;
                nz = pbz - bz;

                // If normal is zero (same block cell — terrain surface is mid-cell),
                // derive from the ray direction: the outward face of terrain is
                // opposite to the dominant component of the look direction.
                if (nx === 0 && ny === 0 && nz === 0) {
                    const adx = Math.abs(dir.x), ady = Math.abs(dir.y), adz = Math.abs(dir.z);
                    if (ady >= adx && ady >= adz) ny = dir.y < 0 ? 1 : -1;
                    else if (adx >= adz) nx = dir.x < 0 ? 1 : -1;
                    else nz = dir.z < 0 ? 1 : -1;
                }

                return {
                    x: bx, y: by, z: bz,
                    nx, ny, nz,
                    block,
                    natureHit: true
                };
            } else {
                const prev = new THREE.Vector3().copy(this.camera.position).addScaledVector(dir, t - step);
                const pbx = Math.floor(prev.x);
                const pby = Math.floor(prev.y);
                const pbz = Math.floor(prev.z);
                nx = pbx - bx;
                ny = pby - by;
                nz = pbz - bz;
            }

            return {
                x: bx, y: by, z: bz,
                nx, ny, nz,
                block
            };
        }
        return null;
    }

    getTargetVoxel(targetFluids = false) {
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        return this.world.raycastVoxel(this.camera.position, dir, REACH_DISTANCE, targetFluids);
    }

    getTargetNatureNode() {
        if (!this.onGetNatureMineTarget) return null;
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        return this.onGetNatureMineTarget(this.camera.position, dir, REACH_DISTANCE) || null;
    }

    getPlacementTarget(targetFluids = false) {
        const coarse = this.getTargetBlock(targetFluids);
        if (coarse) return coarse;

        const voxel = this.getTargetVoxel(targetFluids);
        if (!voxel) return null;

        const delta = voxel.prevPoint.clone().sub(voxel.hitPoint);
        let nx = 0, ny = 0, nz = 0;
        const ax = Math.abs(delta.x);
        const ay = Math.abs(delta.y);
        const az = Math.abs(delta.z);
        if (ax >= ay && ax >= az) nx = Math.sign(delta.x) || 1;
        else if (ay >= ax && ay >= az) ny = Math.sign(delta.y) || 1;
        else nz = Math.sign(delta.z) || 1;

        return {
            x: Math.floor(voxel.hitPoint.x),
            y: Math.floor(voxel.hitPoint.y),
            z: Math.floor(voxel.hitPoint.z),
            nx, ny, nz,
            block: voxel.block,
        };
    }

    breakBlock() {
        // Legacy — now handled by updateMining()
    }

    /** Right-click: interact with block (crafting table), eat food, or place block */
    interactBlock() {
        const target = this.getTargetBlock();
        const voxelTarget = this.getTargetVoxel();
        const held = this.inventory.getHeldItem();

        if (held && ToolData[held.id]?.type === 'shovel') {
            const stored = this.getLooseMaterialSelection();
            if (stored) {
                const placePoint = voxelTarget
                    ? voxelTarget.prevPoint.clone()
                    : this.camera.position.clone().add(this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(1.5));
                const placed = this.world.depositLooseMaterial(placePoint, SHOVEL_DUMP_RADIUS, stored.type, Math.min(stored.count, 768));
                if (placed > 0) {
                    this.looseMaterialPouch.set(stored.type, stored.count - placed);
                    if (this.looseMaterialPouch.get(stored.type) <= 0) this.looseMaterialPouch.delete(stored.type);
                    return;
                }
            }
        }

        // If looking at a crafting table, open 3x3 crafting UI
        if (target && target.block === BlockType.CRAFTING_TABLE) {
            if (this.onOpenCraftingTable) {
                this.onOpenCraftingTable();
            }
            return;
        }

        // If looking at a furnace, open furnace UI
        if (target && target.block === BlockType.FURNACE) {
            if (this.onOpenFurnace) {
                this.onOpenFurnace();
            }
            return;
        }

        // If looking at a bed, try to sleep
        if (target && target.block === BlockType.BED) {
            if (this.onSleep) {
                this.onSleep(target);
            }
            return;
        }

        // If looking at a door, toggle open/close
        if (target && target.block === BlockType.DOOR) {
            this.world.toggleDoor(target.x, target.y, target.z);
            return;
        }

        // If looking at an enchanting table, open enchanting
        if (target && target.block === BlockType.ENCHANTING_TABLE) {
            if (this.onOpenEnchantingTable) {
                this.onOpenEnchantingTable();
            }
            return;
        }

        // Flint and steel - place fire or light nether portal
        if (held && held.id === ItemType.FLINT_AND_STEEL) {
            if (!target) return;
            const px = target.x + target.nx;
            const py = target.y + target.ny;
            const pz = target.z + target.nz;
            if (!this.isReplaceableAt(px, py, pz)) return;

            // Try to light a nether portal
            if (this.world.tryLightPortal && this.world.tryLightPortal(px, py, pz)) {
                // Portal lit!
            } else {
                this.world.setBlock(px, py, pz, BlockType.FIRE);
            }
            return;
        }

        // Armor equipping - right click with armor piece
        if (held && isArmor(held.id)) {
            const prev = this.inventory.equipArmor(held.id);
            this.inventory.useHeldItem();
            if (prev) this.inventory.addItem(prev.id, 1);
            return;
        }

        if (held && held.id === ItemType.BUCKET) {
            const fluidTarget = this.getPlacementTarget(true);
            if (!fluidTarget) return;
            if (fluidTarget.block === BlockType.WATER) {
                this.world.setBlock(fluidTarget.x, fluidTarget.y, fluidTarget.z, BlockType.AIR);
                this.world.removeFluidSource(fluidTarget.x, fluidTarget.y, fluidTarget.z);
                this.inventory.setHeldItemId(ItemType.WATER_BUCKET);
                return;
            }
            if (fluidTarget.block === BlockType.LAVA) {
                this.world.setBlock(fluidTarget.x, fluidTarget.y, fluidTarget.z, BlockType.AIR);
                this.inventory.setHeldItemId(ItemType.LAVA_BUCKET);
                return;
            }
            return;
        }

        if (held && held.id === ItemType.WATER_BUCKET) {
            if (!target) return;

            if (target.block === BlockType.WATER) return;

            const px = target.x + target.nx;
            const py = target.y + target.ny;
            const pz = target.z + target.nz;

            if (!this.isReplaceableAt(px, py, pz)) return;
            if (this.isCellInsidePlayer(px, py, pz)) return;

            this.world.setBlock(px, py, pz, BlockType.WATER);
            this.world.addFluidSource(px, py, pz);
            this.inventory.setHeldItemId(ItemType.BUCKET);
            return;
        }

        if (held && isFood(held.id)) {
            if (this.eatFood()) return;
        }

        // Otherwise, place block from held item
        const placementTarget = target || this.getPlacementTarget();
        if (!placementTarget) return;
        if (!held || !isPlaceable(held.id)) return;

        let px = placementTarget.x + placementTarget.nx;
        let py = placementTarget.y + placementTarget.ny;
        let pz = placementTarget.z + placementTarget.nz;

        // For nature terrain, place at the target cell directly (where the highlight is).
        // Nature terrain surfaces are smooth and don't align to the block grid, so the
        // normal-offset approach used for placed blocks doesn't work — the target cell
        // already straddles the visible terrain surface at the right level.
        if (placementTarget.natureHit) {
            px = placementTarget.x;
            py = placementTarget.y;
            pz = placementTarget.z;
        }

        if (held.id === BlockType.TORCH) {
            if (!isSolid(placementTarget.block)) return;

            if (placementTarget.ny < 0) return;

            if (placementTarget.ny > 0) {
                px = placementTarget.x;
                py = placementTarget.y + 1;
                pz = placementTarget.z;
            }

            const supportX = px - placementTarget.nx;
            const supportY = py - placementTarget.ny;
            const supportZ = pz - placementTarget.nz;
                if (!this.world.isSolidAtPosition(supportX + 0.5, supportY + 0.5, supportZ + 0.5)) return;
        }

        if (held.id === BlockType.BED) {
            if (placementTarget.ny <= 0 || !isSolid(placementTarget.block)) return;

            px = placementTarget.x;
            py = placementTarget.y + 1;
            pz = placementTarget.z;

            const forward = new THREE.Vector3();
            this.camera.getWorldDirection(forward);
            let dx = 0;
            let dz = 0;
            if (Math.abs(forward.x) > Math.abs(forward.z)) {
                dx = forward.x >= 0 ? 1 : -1;
            } else {
                dz = forward.z >= 0 ? 1 : -1;
            }

            const px2 = px + dx;
            const py2 = py;
            const pz2 = pz + dz;

            if (!this.isReplaceableAt(px, py, pz) || !this.isReplaceableAt(px2, py2, pz2)) return;
                if (!this.world.isSolidAtPosition(px + 0.5, py - 1, pz + 0.5)) return;
                if (!this.world.isSolidAtPosition(px2 + 0.5, py2 - 1, pz2 + 0.5)) return;
            if (this.isCellInsidePlayer(px, py, pz) || this.isCellInsidePlayer(px2, py2, pz2)) return;

            this.world.setBlock(px, py, pz, BlockType.BED);
            this.world.setBlock(px2, py2, pz2, BlockType.BED);
            this.inventory.useHeldItem();
            if (this.onBlockPlace) {
                this.onBlockPlace(px, py, pz, BlockType.BED);
                this.onBlockPlace(px2, py2, pz2, BlockType.BED);
            }
            return;
        }

        // Plank Beam — 2 blocks long, half-width, orientation from facing
        // Covers all wood types: oak, birch, spruce
        // Also supports upgrading single → double when placing into existing single beam
        const BEAM_NS_TYPES = new Set([BlockType.PLANK_BEAM_NS, BlockType.BIRCH_PLANK_BEAM_NS, BlockType.SPRUCE_PLANK_BEAM_NS]);
        const BEAM_EW_TYPES = new Set([BlockType.PLANK_BEAM_EW, BlockType.BIRCH_PLANK_BEAM_EW, BlockType.SPRUCE_PLANK_BEAM_EW]);
        const ALL_SINGLE_BEAMS = new Set([...BEAM_NS_TYPES, ...BEAM_EW_TYPES]);
        const BEAM_EW_MAP = {
            [BlockType.PLANK_BEAM_NS]: BlockType.PLANK_BEAM_EW,
            [BlockType.BIRCH_PLANK_BEAM_NS]: BlockType.BIRCH_PLANK_BEAM_EW,
            [BlockType.SPRUCE_PLANK_BEAM_NS]: BlockType.SPRUCE_PLANK_BEAM_EW,
        };
        const SINGLE_TO_DOUBLE = {
            [BlockType.PLANK_BEAM_NS]: BlockType.PLANK_BEAM_NS_DOUBLE,
            [BlockType.PLANK_BEAM_EW]: BlockType.PLANK_BEAM_EW_DOUBLE,
            [BlockType.BIRCH_PLANK_BEAM_NS]: BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE,
            [BlockType.BIRCH_PLANK_BEAM_EW]: BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE,
            [BlockType.SPRUCE_PLANK_BEAM_NS]: BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE,
            [BlockType.SPRUCE_PLANK_BEAM_EW]: BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE,
        };

        if (BEAM_NS_TYPES.has(held.id) || BEAM_EW_TYPES.has(held.id)) {
            // First check: are we targeting an existing single beam? → upgrade BOTH cells to double
            const targetBlock = this.world.getBlock(placementTarget.x, placementTarget.y, placementTarget.z);
            if (ALL_SINGLE_BEAMS.has(targetBlock)) {
                const doubleType = SINGLE_TO_DOUBLE[targetBlock];
                if (doubleType) {
                    const tx = placementTarget.x, ty = placementTarget.y, tz = placementTarget.z;
                    // Upgrade the targeted cell
                    this.world.setBlock(tx, ty, tz, doubleType);
                    if (this.onBlockPlace) this.onBlockPlace(tx, ty, tz, doubleType, held);

                    // Find and upgrade the companion cell (the other half of the 2-block beam)
                    const isNS = BEAM_NS_TYPES.has(targetBlock);
                    const companionOffsets = isNS ? [[0,0,1],[0,0,-1]] : [[1,0,0],[-1,0,0]];
                    for (const [cdx, cdy, cdz] of companionOffsets) {
                        const cx = tx + cdx, cy = ty + cdy, cz = tz + cdz;
                        const companionBlock = this.world.getBlock(cx, cy, cz);
                        if (companionBlock === targetBlock) {
                            const companionDouble = SINGLE_TO_DOUBLE[companionBlock];
                            if (companionDouble) {
                                this.world.setBlock(cx, cy, cz, companionDouble);
                                if (this.onBlockPlace) this.onBlockPlace(cx, cy, cz, companionDouble, held);
                            }
                            break;
                        }
                    }

                    this.inventory.useHeldItem();
                    return;
                }
            }

            if (!isSolid(placementTarget.block) && !ALL_SINGLE_BEAMS.has(placementTarget.block)) return;

            px = placementTarget.x + placementTarget.nx;
            py = placementTarget.y + placementTarget.ny;
            pz = placementTarget.z + placementTarget.nz;

            // Find the NS base type for this beam family
            let nsBase = held.id;
            for (const [ns, ew] of Object.entries(BEAM_EW_MAP)) {
                if (Number(ns) === held.id || ew === held.id) { nsBase = Number(ns); break; }
            }
            const ewVariant = BEAM_EW_MAP[nsBase];

            // Determine beam direction from player facing
            const forward = new THREE.Vector3();
            this.camera.getWorldDirection(forward);
            let dx = 0, dz = 0;
            let beamType;
            if (Math.abs(forward.x) > Math.abs(forward.z)) {
                dx = forward.x >= 0 ? 1 : -1;
                beamType = ewVariant;
            } else {
                dz = forward.z >= 0 ? 1 : -1;
                beamType = nsBase;
            }

            const px2 = px + dx;
            const py2 = py;
            const pz2 = pz + dz;

            // Check if landing on existing single beams → upgrade those too
            const existing1 = this.world.getBlock(px, py, pz);
            const existing2 = this.world.getBlock(px2, py2, pz2);
            const canPlace1 = this.isReplaceableAt(px, py, pz) || (ALL_SINGLE_BEAMS.has(existing1) && SINGLE_TO_DOUBLE[existing1]);
            const canPlace2 = this.isReplaceableAt(px2, py2, pz2) || (ALL_SINGLE_BEAMS.has(existing2) && SINGLE_TO_DOUBLE[existing2]);

            if (!canPlace1 || !canPlace2) return;
            if (this.isCellInsidePlayer(px, py, pz) || this.isCellInsidePlayer(px2, py2, pz2)) return;

            const type1 = ALL_SINGLE_BEAMS.has(existing1) ? SINGLE_TO_DOUBLE[existing1] : beamType;
            const type2 = ALL_SINGLE_BEAMS.has(existing2) ? SINGLE_TO_DOUBLE[existing2] : beamType;

            this.world.setBlock(px, py, pz, type1);
            this.world.setBlock(px2, py2, pz2, type2);
            this.inventory.useHeldItem();
            if (this.onBlockPlace) {
                this.onBlockPlace(px, py, pz, type1, held);
                this.onBlockPlace(px2, py2, pz2, type2, held);
            }
            return;
        }

        // Vertical Plank — 2 blocks tall, half-width wall panel, orientation from facing
        const VERT_NS_TYPES = new Set([BlockType.VERT_PLANK_NS, BlockType.BIRCH_VERT_PLANK_NS, BlockType.SPRUCE_VERT_PLANK_NS]);
        const VERT_EW_TYPES = new Set([BlockType.VERT_PLANK_EW, BlockType.BIRCH_VERT_PLANK_EW, BlockType.SPRUCE_VERT_PLANK_EW]);
        const ALL_SINGLE_VERTS = new Set([...VERT_NS_TYPES, ...VERT_EW_TYPES]);
        const VERT_EW_MAP = {
            [BlockType.VERT_PLANK_NS]: BlockType.VERT_PLANK_EW,
            [BlockType.BIRCH_VERT_PLANK_NS]: BlockType.BIRCH_VERT_PLANK_EW,
            [BlockType.SPRUCE_VERT_PLANK_NS]: BlockType.SPRUCE_VERT_PLANK_EW,
        };
        const VERT_SINGLE_TO_DOUBLE = {
            [BlockType.VERT_PLANK_NS]: BlockType.VERT_PLANK_NS_DOUBLE,
            [BlockType.VERT_PLANK_EW]: BlockType.VERT_PLANK_EW_DOUBLE,
            [BlockType.BIRCH_VERT_PLANK_NS]: BlockType.BIRCH_VERT_PLANK_NS_DOUBLE,
            [BlockType.BIRCH_VERT_PLANK_EW]: BlockType.BIRCH_VERT_PLANK_EW_DOUBLE,
            [BlockType.SPRUCE_VERT_PLANK_NS]: BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE,
            [BlockType.SPRUCE_VERT_PLANK_EW]: BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE,
        };

        if (VERT_NS_TYPES.has(held.id) || VERT_EW_TYPES.has(held.id)) {
            // First check: targeting existing single vert plank → upgrade both cells to double
            const targetBlock = this.world.getBlock(placementTarget.x, placementTarget.y, placementTarget.z);
            if (ALL_SINGLE_VERTS.has(targetBlock)) {
                const doubleType = VERT_SINGLE_TO_DOUBLE[targetBlock];
                if (doubleType) {
                    const tx = placementTarget.x, ty = placementTarget.y, tz = placementTarget.z;
                    this.world.setBlock(tx, ty, tz, doubleType);
                    if (this.onBlockPlace) this.onBlockPlace(tx, ty, tz, doubleType, held);

                    // Find and upgrade the companion cell (the other block in the 2-tall span)
                    const companionOffsets = [[0,1,0],[0,-1,0]];
                    for (const [cdx, cdy, cdz] of companionOffsets) {
                        const cx = tx + cdx, cy = ty + cdy, cz = tz + cdz;
                        const companionBlock = this.world.getBlock(cx, cy, cz);
                        if (companionBlock === targetBlock) {
                            const companionDouble = VERT_SINGLE_TO_DOUBLE[companionBlock];
                            if (companionDouble) {
                                this.world.setBlock(cx, cy, cz, companionDouble);
                                if (this.onBlockPlace) this.onBlockPlace(cx, cy, cz, companionDouble, held);
                            }
                            break;
                        }
                    }

                    this.inventory.useHeldItem();
                    return;
                }
            }

            if (!isSolid(placementTarget.block) && !ALL_SINGLE_VERTS.has(placementTarget.block)) return;

            px = placementTarget.x + placementTarget.nx;
            py = placementTarget.y + placementTarget.ny;
            pz = placementTarget.z + placementTarget.nz;

            // Find the NS base type for this vert family
            let nsBase = held.id;
            for (const [ns, ew] of Object.entries(VERT_EW_MAP)) {
                if (Number(ns) === held.id || ew === held.id) { nsBase = Number(ns); break; }
            }
            const ewVariant = VERT_EW_MAP[nsBase];

            // Determine wall orientation from player facing (NS wall = thin on Z, EW wall = thin on X)
            const forward = new THREE.Vector3();
            this.camera.getWorldDirection(forward);
            let vertType;
            if (Math.abs(forward.z) > Math.abs(forward.x)) {
                // Looking mostly N/S → place NS wall (thin on Z)
                vertType = nsBase;
            } else {
                // Looking mostly E/W → place EW wall (thin on X)
                vertType = ewVariant;
            }

            // Vertical planks span 2 blocks vertically: (px,py,pz) and (px,py+1,pz)
            const py2 = py + 1;

            const existing1 = this.world.getBlock(px, py, pz);
            const existing2 = this.world.getBlock(px, py2, pz);
            const canPlace1 = this.isReplaceableAt(px, py, pz) || (ALL_SINGLE_VERTS.has(existing1) && VERT_SINGLE_TO_DOUBLE[existing1]);
            const canPlace2 = this.isReplaceableAt(px, py2, pz) || (ALL_SINGLE_VERTS.has(existing2) && VERT_SINGLE_TO_DOUBLE[existing2]);

            if (!canPlace1 || !canPlace2) return;
            if (this.isCellInsidePlayer(px, py, pz) || this.isCellInsidePlayer(px, py2, pz)) return;

            const type1 = ALL_SINGLE_VERTS.has(existing1) ? VERT_SINGLE_TO_DOUBLE[existing1] : vertType;
            const type2 = ALL_SINGLE_VERTS.has(existing2) ? VERT_SINGLE_TO_DOUBLE[existing2] : vertType;

            this.world.setBlock(px, py, pz, type1);
            this.world.setBlock(px, py2, pz, type2);
            this.inventory.useHeldItem();
            if (this.onBlockPlace) {
                this.onBlockPlace(px, py, pz, type1, held);
                this.onBlockPlace(px, py2, pz, type2, held);
            }
            return;
        }

        // When crouching, allow placement at foot level (Minecraft bridging)
        if (this.isCellInsidePlayer(px, py, pz)) {
            if (!this._isCrouching) return;
            const footBlockY = Math.floor(this.position.y - PLAYER_CROUCH_HEIGHT);
            if (py > footBlockY) return;
        }

        // For nature terrain targets, skip isReplaceableAt (smooth terrain has no real blocks)
        // Just check there's no placed block already at this position
        if (placementTarget.natureHit) {
            const existingBlock = this.world.getBlock(px, py, pz);
            if (existingBlock !== BlockType.AIR) return;
        } else {
            if (!this.isReplaceableAt(px, py, pz)) return;
        }

        this.world.setBlock(px, py, pz, held.id);
        this.inventory.useHeldItem();
        if (this.onBlockPlace) this.onBlockPlace(px, py, pz, held.id, held);
    }

    /** Simple AABB collision against world blocks (water = non-solid) */
    collides(x, y, z) {
        const hw = PLAYER_WIDTH;
        const h = this._isCrouching ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;
        const ySamples = [y - h + 0.05, y - h * 0.45, y - 0.2, y + 0.1];
        const xSamples = [x - hw, x, x + hw];
        const zSamples = [z - hw, z, z + hw];

        for (const sy of ySamples) {
            for (const sx of xSamples) {
                for (const sz of zSamples) {
                    if (this.world.isSolidAtPosition(sx, sy, sz)) return true;
                }
            }
        }
        return false;
    }

    /** Check if the player is currently standing on a placed block */
    _isOnPlacedBlock() {
        if (!this.world.placedBlocks) return false;
        const height = this._isCrouching ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;
        const footY = this.position.y - height;
        const hw = PLAYER_WIDTH;
        // Check a range of Y levels below feet (placed blocks are at integer Y)
        for (let yOff = 0; yOff <= 1; yOff++) {
            const by = Math.floor(footY - 0.05) - yOff;
            for (const dx of [-hw, 0, hw]) {
                for (const dz of [-hw, 0, hw]) {
                    const bx = Math.floor(this.position.x + dx);
                    const bz = Math.floor(this.position.z + dz);
                    const key = `${bx},${by},${bz}`;
                    if (this.world.placedBlocks.has(key)) return true;
                }
            }
        }
        return false;
    }

    /**
     * Check if position (x, z) has a placed block underneath ANY corner of
     * the player hitbox. This is used by the crouch edge guard.
     */
    _hasPlacedBlockBelow(x, z, height) {
        if (!this.world.placedBlocks) return false;
        const footY = this.position.y - height;
        const hw = PLAYER_WIDTH;
        for (let yOff = 0; yOff <= 1; yOff++) {
            const by = Math.floor(footY - 0.05) - yOff;
            for (const dx of [-hw, 0, hw]) {
                for (const dz of [-hw, 0, hw]) {
                    const bx = Math.floor(x + dx);
                    const bz = Math.floor(z + dz);
                    const key = `${bx},${by},${bz}`;
                    if (this.world.placedBlocks.has(key)) return true;
                }
            }
        }
        return false;
    }

    /** Check if position overlaps water blocks */
    isPositionInWater(x, y, z) {
        const hw = PLAYER_WIDTH;
        const h = this._isCrouching ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;
        const ySamples = [y - h + 0.05, y - h * 0.45, y - 0.2, y + 0.1];
        const xSamples = [x - hw, x, x + hw];
        const zSamples = [z - hw, z, z + hw];

        for (const sy of ySamples) {
            for (const sx of xSamples) {
                for (const sz of zSamples) {
                    if (this.world.getMaterialAtPosition(sx, sy, sz, true) === BlockType.WATER) return true;
                }
            }
        }
        return false;
    }

    isPositionInLava(x, y, z) {
        const hw = PLAYER_WIDTH;
        const h = this._isCrouching ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;
        const ySamples = [y - h + 0.05, y - h * 0.45, y - 0.2, y + 0.1];
        const xSamples = [x - hw, x, x + hw];
        const zSamples = [z - hw, z, z + hw];

        for (const sy of ySamples) {
            for (const sx of xSamples) {
                for (const sz of zSamples) {
                    if (this.world.getMaterialAtPosition(sx, sy, sz, true) === BlockType.LAVA) return true;
                }
            }
        }
        return false;
    }

    /** Check if the head (eye level) is submerged */
    isHeadInWater() {
        return this.world.getMaterialAtPosition(this.position.x, this.position.y, this.position.z, true) === BlockType.WATER;
    }

    /** Check if player is on a ladder */
    isOnLadder() {
        return this.world.getMaterialAtPosition(this.position.x, this.position.y - 0.5, this.position.z, true) === BlockType.LADDER;
    }

    // ——— Update ———

    update(dt) {
        if (this.dead) {
            // Slowly look down when dead
            this.rotation.pitch = Math.max(this.rotation.pitch - dt * 0.5, -1.2);
            this.camera.position.copy(this.position);
            const euler = new THREE.Euler(this.rotation.pitch, this.rotation.yaw, 0, 'YXZ');
            this.camera.quaternion.setFromEuler(euler);
            return;
        }

        if (this.inventoryOpen) return;

        dt = Math.min(dt, 0.05);

        // ——— Hunger drain ———
        this.hungerTimer += dt;
        const isSprinting = this.keys.sprint && (this.keys.forward || this.keys.backward || this.keys.left || this.keys.right);
        const drainInterval = isSprinting ? HUNGER_DRAIN_INTERVAL / HUNGER_SPRINT_MULT : HUNGER_DRAIN_INTERVAL;

        if (this.hungerTimer >= drainInterval) {
            this.hungerTimer -= drainInterval;
            if (this.saturation > 0) {
                this.saturation = Math.max(0, this.saturation - 1);
            } else if (this.hunger > 0) {
                this.hunger = Math.max(0, this.hunger - 1);
            }
        }

        // ——— Health regen (when hunger >= 18) ———
        if (this.hunger >= 18 && this.health < MAX_HEALTH) {
            this.regenTimer += dt;
            if (this.regenTimer >= HEALTH_REGEN_INTERVAL) {
                this.regenTimer -= HEALTH_REGEN_INTERVAL;
                this.heal(1);
                // Regen costs saturation/hunger
                if (this.saturation > 0) {
                    this.saturation = Math.max(0, this.saturation - 1.5);
                } else {
                    this.hunger = Math.max(0, this.hunger - 1);
                }
            }
        } else {
            this.regenTimer = 0;
        }

        // ——— Starvation damage (when hunger == 0) ———
        if (this.hunger <= 0) {
            this.starvationTimer += dt;
            if (this.starvationTimer >= STARVATION_INTERVAL) {
                this.starvationTimer -= STARVATION_INTERVAL;
                if (this.health > 1) { // starvation won't kill on easy (leave at 1 hp)
                    this.takeDamage(1);
                }
            }
        } else {
            this.starvationTimer = 0;
        }

        // ——— Damage flash decay ———
        if (this.damageFlash > 0) {
            this.damageFlash = Math.max(0, this.damageFlash - dt * 4);
        }

        // ——— Mining ———
        this.updateMining(dt);

        // ——— Water detection ———
        this.inWater = this.isPositionInWater(this.position.x, this.position.y, this.position.z);
        this.headInWater = this.isHeadInWater();
        this.inLava = this.isPositionInLava(this.position.x, this.position.y, this.position.z);

        // Ladder climbing
        const onLadder = this.isOnLadder();
        if (onLadder) {
            this.velocity.y = this.keys.jump ? 4 : (this.keys.forward ? 2 : -1);
            this.velocity.y = Math.max(-2, this.velocity.y);
            this.fallStartY = null; // no fall damage on ladders
        }

        // Nether portal detection
        const portalBlock = this.world.getBlock(
            Math.floor(this.position.x),
            Math.floor(this.position.y - 0.5),
            Math.floor(this.position.z)
        );
        if (portalBlock === BlockType.PORTAL) {
            if (!this._portalTimer) this._portalTimer = 0;
            this._portalTimer += dt;
            if (this._portalTimer > 3.0 && this.onPortalTravel) {
                this._portalTimer = 0;
                this.onPortalTravel();
            }
        } else {
            this._portalTimer = 0;
        }

        if (this.inLava) {
            this.lavaDamageTimer += dt;
            if (this.lavaDamageTimer >= LAVA_DAMAGE_INTERVAL) {
                this.lavaDamageTimer -= LAVA_DAMAGE_INTERVAL;
                this.takeDamage(LAVA_DAMAGE);
            }
            if (this.burnTime < BURN_DURATION_AFTER_LAVA) {
                this.burnTime = BURN_DURATION_AFTER_LAVA;
                if (this.onBurnChange) this.onBurnChange(this.burnTime);
            }
        } else {
            this.lavaDamageTimer = 0;
        }

        if (this.burnTime > 0) {
            this.burnTime = Math.max(0, this.burnTime - dt);
            this.burnTickTimer += dt;
            if (this.burnTickTimer >= BURN_DAMAGE_INTERVAL) {
                this.burnTickTimer -= BURN_DAMAGE_INTERVAL;
                this.takeDamage(BURN_DAMAGE);
            }
            if (this.onBurnChange) this.onBurnChange(this.burnTime);
        } else {
            this.burnTickTimer = 0;
        }

        // ——— Crouching ———
        // Explicit state transitions — adjust position.y to keep feet anchored
        const wantsCrouch = this.keys.crouch && !this.inWater;
        if (wantsCrouch && !this._isCrouching) {
            // Enter crouch: lower eye position so feet stay on the ground
            this._isCrouching = true;
            this.position.y -= (PLAYER_HEIGHT - PLAYER_CROUCH_HEIGHT);
        } else if (!wantsCrouch && this._isCrouching) {
            // Leave crouch: raise eye position (check headroom first)
            const raisedY = this.position.y + (PLAYER_HEIGHT - PLAYER_CROUCH_HEIGHT);
            // Temporarily pretend we're standing to test collision
            this._isCrouching = false;
            if (!this.collides(this.position.x, raisedY, this.position.z)) {
                this.position.y = raisedY;
            } else {
                // Head bonk — stay crouched
                this._isCrouching = true;
            }
        }
        const isCrouching = this._isCrouching;
        const currentHeight = isCrouching ? PLAYER_CROUCH_HEIGHT : PLAYER_HEIGHT;

        // ——— Movement ———
        // Can't sprint if hunger <= 6 or crouching
        const canSprint = this.hunger > 6 && !isCrouching;
        let baseSpeed;
        if (isCrouching) baseSpeed = CROUCH_SPEED;
        else if (this.keys.sprint && canSprint) baseSpeed = SPRINT_SPEED;
        else baseSpeed = MOVE_SPEED;
        const speed = this.inWater ? SWIM_SPEED : baseSpeed;
        const forward = new THREE.Vector3(-Math.sin(this.rotation.yaw), 0, -Math.cos(this.rotation.yaw));
        const right = new THREE.Vector3(Math.cos(this.rotation.yaw), 0, -Math.sin(this.rotation.yaw));

        const move = new THREE.Vector3(0, 0, 0);
        if (this.keys.forward) move.add(forward);
        if (this.keys.backward) move.sub(forward);
        if (this.keys.right) move.add(right);
        if (this.keys.left) move.sub(right);

        if (move.length() > 0) move.normalize().multiplyScalar(speed);
        const horizontalSpeed = move.length();
        const adaptiveStepHeight = this.getAdaptiveStepHeight(horizontalSpeed);

        this.velocity.x = move.x;
        this.velocity.z = move.z;

        if (this.inWater) {
            // Water physics: reduced gravity, swim up with space, slow sinking
            this.velocity.y -= WATER_GRAVITY * dt;
            // Apply water drag to vertical velocity
            this.velocity.y *= (1 - 3 * dt);

            if (this.keys.jump) {
                this.velocity.y = SWIM_UP_VELOCITY;
            }
        } else {
            this.velocity.y -= GRAVITY * dt;

            if (this.keys.jump && this.onGround) {
                this.velocity.y = JUMP_VELOCITY;
                this.onGround = false;
            }
        }

        // ——— Fall tracking ———
        const wasOnGround = this.onGround;

        const newX = this.position.x + this.velocity.x * dt;
        const newZ = this.position.z + this.velocity.z * dt;
        const attemptedCombinedMove = Math.abs(this.velocity.x) > 0 || Math.abs(this.velocity.z) > 0;

        // ——— Crouch edge guard ———
        // Minecraft-style: when crouching on placed blocks, don't let the player
        // move to a position that has no placed block under any hitbox corner.
        // Use direct support probing (not onGround) to avoid one-frame flicker
        // while bridging at edges.
        const crouchGuard = isCrouching && this._hasPlacedBlockBelow(this.position.x, this.position.z, currentHeight);

        if (attemptedCombinedMove && !this.collides(newX, this.position.y, newZ)) {
            if (crouchGuard && !this._hasPlacedBlockBelow(newX, newZ, currentHeight)) {
                // Try axis-separated: maybe one axis is OK
                const xOk = this._hasPlacedBlockBelow(newX, this.position.z, currentHeight);
                const zOk = this._hasPlacedBlockBelow(this.position.x, newZ, currentHeight);
                if (xOk) this.position.x = newX;
                if (zOk) this.position.z = newZ;
                if (!xOk) this.velocity.x = 0;
                if (!zOk) this.velocity.z = 0;
            } else {
                this.position.x = newX;
                this.position.z = newZ;
            }
        } else if (attemptedCombinedMove && this.tryStepMove(newX, newZ, adaptiveStepHeight)) {
            // handled by adaptive stepping over uphill micro terrain
        } else {
            if (!this.collides(newX, this.position.y, this.position.z)) {
                if (crouchGuard && !this._hasPlacedBlockBelow(newX, this.position.z, currentHeight)) {
                    this.velocity.x = 0;
                } else {
                    this.position.x = newX;
                }
            } else if (this.tryStepMove(newX, this.position.z, adaptiveStepHeight)) {
                // handled by axis-aligned step
            } else {
                this.velocity.x = 0;
            }

            const slideZ = this.position.z + this.velocity.z * dt;
            if (!this.collides(this.position.x, this.position.y, slideZ)) {
                if (crouchGuard && !this._hasPlacedBlockBelow(this.position.x, slideZ, currentHeight)) {
                    this.velocity.z = 0;
                } else {
                    this.position.z = slideZ;
                }
            } else if (this.tryStepMove(this.position.x, slideZ, adaptiveStepHeight)) {
                // handled by axis-aligned step
            } else {
                this.velocity.z = 0;
            }
        }

        const newY = this.position.y + this.velocity.y * dt;
        if (!this.collides(this.position.x, newY, this.position.z)) {
            // When crouch-guarding, don't fall off placed blocks
            if (crouchGuard && this.velocity.y < 0 && !this._hasPlacedBlockBelow(this.position.x, this.position.z, currentHeight - (this.position.y - newY))) {
                // Would drop past placed block support — stay put
                this.velocity.y = 0;
                this.onGround = true;
            } else {
                this.position.y = newY;
                this.onGround = false;
            }
        } else {
            if (this.velocity.y < 0) this.onGround = true;
            this.velocity.y = 0;
        }

        if (!this.inWater && this.velocity.y <= 0) {
            const footY = this.position.y - currentHeight;
            const supportY = this.getTallestSupportUnder(
                this.position.x,
                this.position.z,
                footY,
                0,
                GROUND_SNAP_DISTANCE + MICRO_UNIT,
                2,
            );

            if (supportY !== null) {
                const desiredY = supportY + currentHeight;
                const footDelta = footY - supportY;
                if (footDelta >= -SUPPORT_PROBE_EPSILON && footDelta <= GROUND_SNAP_DISTANCE + MICRO_UNIT) {
                    this.position.y = desiredY;
                    this.onGround = true;
                    this.velocity.y = 0;
                }
            }
        }

        // ——— Fall damage ———
        if (!wasOnGround && !this.onGround && this.velocity.y < 0) {
            // We're falling
            if (this.fallStartY === null) {
                this.fallStartY = this.position.y;
            }
        }
        // Landing in water cancels fall damage
        if (this.inWater && this.fallStartY !== null) {
            this.fallStartY = null;
        }
        if (this.onGround && this.fallStartY !== null) {
            // Just landed
            const fallDistance = this.fallStartY - this.position.y;
            if (fallDistance > FALL_DAMAGE_THRESHOLD) {
                const damage = Math.floor((fallDistance - FALL_DAMAGE_THRESHOLD) * FALL_DAMAGE_MULTIPLIER);
                if (damage > 0) this.takeDamage(damage);
            }
            this.fallStartY = null;
        }
        if (this.onGround && this.velocity.y >= 0) {
            this.fallStartY = null; // reset when on ground not falling
        }
        // Track when leaving ground
        if (wasOnGround && !this.onGround && this.velocity.y <= 0) {
            this.fallStartY = this.position.y;
        }

        // Void death
        if (this.position.y < -20) {
            this.takeDamage(MAX_HEALTH); // instant death
            if (!this.dead) {
                this.position.y = this.world.getSpawnHeight(this.position.x, this.position.z);
                this.velocity.set(0, 0, 0);
            }
            return;
        }

        // ——— Camera ———
        // Smooth camera for crouch transitions
        if (this._prevCamY === undefined) this._prevCamY = this.position.y;
        this._prevCamY += (this.position.y - this._prevCamY) * Math.min(1, dt * 14);
        this.camera.position.set(this.position.x, this._prevCamY, this.position.z);
        const euler = new THREE.Euler(this.rotation.pitch, this.rotation.yaw, 0, 'YXZ');
        this.camera.quaternion.setFromEuler(euler);

        const nodeTarget = this.getTargetNatureNode();
        // Check if holding a plank type — if so, hide the highlight box
        // (the green placement preview is shown instead)
        const heldItem = this.inventory.getHeldItem();
        const PLANK_IDS = new Set([
            BlockType.PLANK_BEAM_NS, BlockType.PLANK_BEAM_EW,
            BlockType.BIRCH_PLANK_BEAM_NS, BlockType.BIRCH_PLANK_BEAM_EW,
            BlockType.SPRUCE_PLANK_BEAM_NS, BlockType.SPRUCE_PLANK_BEAM_EW,
            BlockType.VERT_PLANK_NS, BlockType.VERT_PLANK_EW,
            BlockType.BIRCH_VERT_PLANK_NS, BlockType.BIRCH_VERT_PLANK_EW,
            BlockType.SPRUCE_VERT_PLANK_NS, BlockType.SPRUCE_VERT_PLANK_EW,
        ]);
        const holdingPlank = heldItem && PLANK_IDS.has(heldItem.id);

        if (holdingPlank) {
            this.highlightBox.visible = false;
        } else if (nodeTarget) {
            const size = Math.max(0.9, (nodeTarget.radius || 0.45) * 2);
            this.highlightBox.scale.set(size, size, size);
            this.highlightBox.position.set(nodeTarget.x, nodeTarget.y, nodeTarget.z);
            this.highlightBox.visible = true;
        } else {
            const target = this.getTargetBlock() || this.getTargetVoxel();
            if (target) {
                if (target.micro) {
                    const size = MICRO_UNIT * 1.05;
                    this.highlightBox.scale.set(size, size, size);
                    this.highlightBox.position.set(
                        Math.floor(target.hitPoint.x / MICRO_UNIT) * MICRO_UNIT + MICRO_UNIT * 0.5,
                        Math.floor(target.hitPoint.y / MICRO_UNIT) * MICRO_UNIT + MICRO_UNIT * 0.5,
                        Math.floor(target.hitPoint.z / MICRO_UNIT) * MICRO_UNIT + MICRO_UNIT * 0.5,
                    );
                } else {
                    this.highlightBox.scale.set(1, 1, 1);
                    this.highlightBox.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
                }
                this.highlightBox.visible = true;
            } else {
                this.highlightBox.visible = false;
            }
        }

        // ——— Placement preview for planks ———
        this._updatePlacementPreview();
    }

    _updatePlacementPreview() {
        const held = this.inventory.getHeldItem();
        if (!held) { this.placementPreview.visible = false; return; }

        const HORIZ_BEAMS = new Set([
            BlockType.PLANK_BEAM_NS, BlockType.PLANK_BEAM_EW,
            BlockType.BIRCH_PLANK_BEAM_NS, BlockType.BIRCH_PLANK_BEAM_EW,
            BlockType.SPRUCE_PLANK_BEAM_NS, BlockType.SPRUCE_PLANK_BEAM_EW,
        ]);
        const VERT_PLANKS = new Set([
            BlockType.VERT_PLANK_NS, BlockType.VERT_PLANK_EW,
            BlockType.BIRCH_VERT_PLANK_NS, BlockType.BIRCH_VERT_PLANK_EW,
            BlockType.SPRUCE_VERT_PLANK_NS, BlockType.SPRUCE_VERT_PLANK_EW,
        ]);

        const isHoriz = HORIZ_BEAMS.has(held.id);
        const isVert = VERT_PLANKS.has(held.id);
        if (!isHoriz && !isVert) { this.placementPreview.visible = false; return; }

        const target = this.getTargetBlock();
        if (!target) { this.placementPreview.visible = false; return; }

        // Check if targeting an existing single beam/vert (upgrade scenario)
        const ALL_SINGLE_BEAMS = new Set([...HORIZ_BEAMS]);
        const ALL_SINGLE_VERTS = new Set([...VERT_PLANKS]);
        const targetBlock = this.world.getBlock(target.x, target.y, target.z);

        const forward = new THREE.Vector3();
        this.camera.getWorldDirection(forward);

        if (isHoriz) {
            // Check for upgrade (clicking on existing single beam)
            if (ALL_SINGLE_BEAMS.has(targetBlock)) {
                // Show double preview at target + companion
                const BEAM_NS_TYPES = new Set([BlockType.PLANK_BEAM_NS, BlockType.BIRCH_PLANK_BEAM_NS, BlockType.SPRUCE_PLANK_BEAM_NS]);
                const isNS = BEAM_NS_TYPES.has(targetBlock);
                // Show full-width preview over the targeted block
                const geo = isNS
                    ? new THREE.BoxGeometry(1.01, 0.07, 1.01)
                    : new THREE.BoxGeometry(1.01, 0.07, 1.01);
                this.placementPreview.geometry.dispose();
                this.placementPreview.geometry = geo;
                this.placementPreview.position.set(
                    target.x + 0.5,
                    target.y + 0.03125,
                    target.z + 0.5
                );
                this.placementPreview.visible = true;
                return;
            }

            // Normal placement: show two-cell preview
            if (!isSolid(target.block) && !ALL_SINGLE_BEAMS.has(target.block)) {
                this.placementPreview.visible = false; return;
            }
            const px = target.x + target.nx;
            const py = target.y + target.ny;
            const pz = target.z + target.nz;

            let dx = 0, dz = 0;
            let isNSDir;
            if (Math.abs(forward.x) > Math.abs(forward.z)) {
                dx = forward.x >= 0 ? 1 : -1;
                isNSDir = false; // EW
            } else {
                dz = forward.z >= 0 ? 1 : -1;
                isNSDir = true; // NS
            }

            const px2 = px + dx, pz2 = pz + dz;
            // Preview = two-cell span, half-width, thin
            const geo = isNSDir
                ? new THREE.BoxGeometry(0.51, 0.07, 2.01) // NS: half-wide X, 2 cells Z
                : new THREE.BoxGeometry(2.01, 0.07, 0.51); // EW: 2 cells X, half-wide Z
            this.placementPreview.geometry.dispose();
            this.placementPreview.geometry = geo;
            const cx = isNSDir ? (px + 0.25) : (px + dx * 0.5 + 0.5);
            const cz = isNSDir ? (pz + dz * 0.5 + 0.5) : (pz + 0.25);
            this.placementPreview.position.set(cx, py + 0.03125, cz);
            this.placementPreview.visible = true;

        } else {
            // Vertical plank
            if (ALL_SINGLE_VERTS.has(targetBlock)) {
                // Upgrade preview
                const VERT_NS_TYPES = new Set([BlockType.VERT_PLANK_NS, BlockType.BIRCH_VERT_PLANK_NS, BlockType.SPRUCE_VERT_PLANK_NS]);
                const isNS = VERT_NS_TYPES.has(targetBlock);
                const T = 0.07;
                const geo = isNS
                    ? new THREE.BoxGeometry(1.01, 1.01, T)
                    : new THREE.BoxGeometry(T, 1.01, 1.01);
                this.placementPreview.geometry.dispose();
                this.placementPreview.geometry = geo;
                const pz = isNS ? (target.z + T / 2) : (target.z + 0.5);
                const px = isNS ? (target.x + 0.5) : (target.x + T / 2);
                this.placementPreview.position.set(px, target.y + 0.5, pz);
                this.placementPreview.visible = true;
                return;
            }

            if (!isSolid(target.block) && !ALL_SINGLE_VERTS.has(target.block)) {
                this.placementPreview.visible = false; return;
            }
            const px = target.x + target.nx;
            const py = target.y + target.ny;
            const pz = target.z + target.nz;

            const T = 0.07;
            let isNSDir;
            if (Math.abs(forward.z) > Math.abs(forward.x)) {
                isNSDir = true;
            } else {
                isNSDir = false;
            }
            // Preview = two-cell tall, half-width, thin
            const geo = isNSDir
                ? new THREE.BoxGeometry(0.51, 2.01, T) // NS: half X, 2 tall, thin Z
                : new THREE.BoxGeometry(T, 2.01, 0.51); // EW: thin X, 2 tall, half Z
            this.placementPreview.geometry.dispose();
            this.placementPreview.geometry = geo;
            const ppx = isNSDir ? (px + 0.25) : (px + T / 2);
            const ppz = isNSDir ? (pz + T / 2) : (pz + 0.25);
            this.placementPreview.position.set(ppx, py + 1.0, ppz);
            this.placementPreview.visible = true;
        }
    }

    // Constants exposed for HUD
    static get MAX_HEALTH() { return MAX_HEALTH; }
    static get MAX_HUNGER() { return MAX_HUNGER; }
}

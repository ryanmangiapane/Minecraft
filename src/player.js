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
            if (e.button === 2) this.interactBlock();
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
            if (changed) this.toolActionTimer = TOOL_ACTION_INTERVAL;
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
        if (activeToolKind === 'shovel' || activeToolKind === 'pickaxe' || activeToolKind === 'axe') {
            this.updateToolAction(dt);
            return;
        }

        const target = this.getTargetBlock();
        if (!target || target.block === BlockType.BEDROCK) {
            this.mineProgress = 0;
            this.mineTarget = null;
            this.mineBreakOverlay.visible = false;
            return;
        }

        // Don't allow mining nature terrain ground — only real (placed) blocks
        const placedBlock = this.world.getBlock(target.x, target.y, target.z);
        if (placedBlock === BlockType.AIR) {
            this.mineProgress = 0;
            this.mineTarget = null;
            this.mineBreakOverlay.visible = false;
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
        this.mineBreakOverlay.scale.set(1, 1, 1);
        this.mineBreakOverlay.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
        this.mineBreakOverlay.visible = true;
        this.mineBreakOverlay.material.opacity = Math.min(0.6, (this.mineProgress / this.mineTime) * 0.6);

        if (this.mineProgress >= this.mineTime) {
            this.completeBreak(target);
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
                // Nature terrain hit — place the block AT the surface level
                // (partially embedded in the terrain, matching the highlight outline)
                const surfaceH = this.world.natureRenderer
                    ? this.world.natureRenderer.getHeightAt(pos.x, pos.z)
                    : pos.y;
                const surfaceBy = Math.floor(surfaceH);

                return {
                    x: bx, y: surfaceBy, z: bz,
                    nx: 0, ny: 0, nz: 0,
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

        if (this.isCellInsidePlayer(px, py, pz)) return;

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
        if (this.onBlockPlace) this.onBlockPlace(px, py, pz, held.id);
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
        const by = Math.floor(footY - 0.05);
        const hw = PLAYER_WIDTH;
        for (const dx of [-hw, 0, hw]) {
            for (const dz of [-hw, 0, hw]) {
                const bx = Math.floor(this.position.x + dx);
                const bz = Math.floor(this.position.z + dz);
                const key = `${bx},${by},${bz}`;
                if (this.world.placedBlocks.has(key)) return true;
            }
        }
        return false;
    }

    /**
     * Minecraft-style crouch edge clamp: given a desired (x, z), clamp it so the
     * player's centre stays within 0.3 blocks of the nearest placed-block edge.
     * Returns { x, z } — the clamped position (unchanged if support exists).
     */
    _crouchClampPosition(desiredX, desiredZ, height) {
        if (!this.world.placedBlocks) return { x: desiredX, z: desiredZ };
        const footY = this.position.y - height;
        const by = Math.floor(footY - 0.05);
        const OVERHANG = 0.30; // how far past the block edge you can lean

        // Find the bounding box of all placed blocks under the original position
        const origBx = Math.floor(this.position.x);
        const origBz = Math.floor(this.position.z);
        // Gather all connected placed blocks at foot level (flood-fill from current pos)
        const supportBlocks = new Set();
        const queue = [`${origBx},${origBz}`];
        const visited = new Set(queue);
        while (queue.length > 0) {
            const curr = queue.pop();
            const [cx, cz] = curr.split(',').map(Number);
            const key = `${cx},${by},${cz}`;
            if (this.world.placedBlocks.has(key)) {
                supportBlocks.add(curr);
                // Check neighbors (only within 2 blocks to limit search)
                for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                    const nx = cx + dx, nz = cz + dz;
                    const nk = `${nx},${nz}`;
                    if (!visited.has(nk) && Math.abs(nx - origBx) <= 3 && Math.abs(nz - origBz) <= 3) {
                        visited.add(nk);
                        queue.push(nk);
                    }
                }
            }
        }

        if (supportBlocks.size === 0) return { x: desiredX, z: desiredZ };

        // Build bounding box of support blocks
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const s of supportBlocks) {
            const [sx, sz] = s.split(',').map(Number);
            if (sx < minX) minX = sx;
            if (sx + 1 > maxX) maxX = sx + 1;
            if (sz < minZ) minZ = sz;
            if (sz + 1 > maxZ) maxZ = sz + 1;
        }

        // Clamp desired position: player centre must stay within OVERHANG of support edge
        let clampedX = desiredX;
        let clampedZ = desiredZ;
        clampedX = Math.max(minX - OVERHANG, Math.min(maxX + OVERHANG, clampedX));
        clampedZ = Math.max(minZ - OVERHANG, Math.min(maxZ + OVERHANG, clampedZ));

        return { x: clampedX, z: clampedZ };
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
        if (portalBlock === BlockType.NETHER_PORTAL) {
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
        // Minecraft-style: when crouching on placed blocks, clamp position to
        // stay near support — allows leaning over edges and bridging.
        const crouchGuard = isCrouching && this.onGround && this._isOnPlacedBlock();

        if (attemptedCombinedMove && !this.collides(newX, this.position.y, newZ)) {
            if (crouchGuard) {
                const clamped = this._crouchClampPosition(newX, newZ, currentHeight);
                this.position.x = clamped.x;
                this.position.z = clamped.z;
            } else {
                this.position.x = newX;
                this.position.z = newZ;
            }
        } else if (attemptedCombinedMove && this.tryStepMove(newX, newZ, adaptiveStepHeight)) {
            // handled by adaptive stepping over uphill micro terrain
        } else {
            if (!this.collides(newX, this.position.y, this.position.z)) {
                if (crouchGuard) {
                    const clamped = this._crouchClampPosition(newX, this.position.z, currentHeight);
                    this.position.x = clamped.x;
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
                if (crouchGuard) {
                    const clamped = this._crouchClampPosition(this.position.x, slideZ, currentHeight);
                    this.position.z = clamped.z;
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
            this.position.y = newY;
            this.onGround = false;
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

    // Constants exposed for HUD
    static get MAX_HEALTH() { return MAX_HEALTH; }
    static get MAX_HUNGER() { return MAX_HUNGER; }
}

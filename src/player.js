/**
 * Player — first-person camera, movement, physics, block interaction with inventory.
 * Now includes health, hunger, fall damage, food eating, and death/respawn.
 */
import * as THREE from 'three';
import { BlockType, BlockData, BlockDrops, ItemType, isSolid, isPlaceable, isFood, isArmor, FoodData, getMineTime, ToolData, canGetDrop } from './blocks.js';
import { CHUNK_HEIGHT } from './chunk.js';

const GRAVITY = 28;
const JUMP_VELOCITY = 9;
const MOVE_SPEED = 5.5;
const SPRINT_SPEED = 8;
const MOUSE_SENSITIVITY = 0.002;
const PLAYER_HEIGHT = 1.62;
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

        // Input state
        this.keys = { forward: false, backward: false, left: false, right: false, jump: false, sprint: false };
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

        // Hotbar wheel smoothing
        this.hotbarScrollAccumulator = 0;
        this.hotbarLastScrollAt = 0;

        this.setupControls();
        this.setupHighlight();
    }

    setupControls() {
        document.addEventListener('keydown', (e) => {
            if (this.dead) return;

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
                case 'ShiftLeft': this.keys.sprint = true; break;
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
                case 'ShiftLeft': this.keys.sprint = false; break;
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
        this.keys = { forward: false, backward: false, left: false, right: false, jump: false, sprint: false };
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

    updateMining(dt) {
        if (!this.mining || this.dead || this.inventoryOpen) {
            if (this.mineBreakOverlay.visible) this.mineBreakOverlay.visible = false;
            return;
        }

        const target = this.getTargetBlock();
        if (!target || target.block === BlockType.BEDROCK) {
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
        if (pairedBed) {
            this.world.setBlock(pairedBed.x, pairedBed.y, pairedBed.z, BlockType.AIR);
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
        return block === BlockType.AIR || block === BlockType.WATER || block === BlockType.LAVA;
    }

    isCellInsidePlayer(x, y, z) {
        const playerMin = this.position.clone().sub(new THREE.Vector3(PLAYER_WIDTH, PLAYER_HEIGHT, PLAYER_WIDTH));
        const playerMax = this.position.clone().add(new THREE.Vector3(PLAYER_WIDTH, 0.18, PLAYER_WIDTH));
        return x >= Math.floor(playerMin.x) && x <= Math.floor(playerMax.x) &&
            y >= Math.floor(playerMin.y) && y <= Math.floor(playerMax.y) &&
            z >= Math.floor(playerMin.z) && z <= Math.floor(playerMax.z);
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

            const block = this.world.getBlock(bx, by, bz);
            if (block === BlockType.AIR) continue;
            const isFluid = (block === BlockType.WATER || block === BlockType.LAVA);
            if (isFluid && !targetFluids) continue;
            const prev = new THREE.Vector3().copy(this.camera.position).addScaledVector(dir, t - step);
            const pbx = Math.floor(prev.x);
            const pby = Math.floor(prev.y);
            const pbz = Math.floor(prev.z);

            return {
                x: bx, y: by, z: bz,
                nx: pbx - bx, ny: pby - by, nz: pbz - bz,
                block
            };
        }
        return null;
    }

    breakBlock() {
        // Legacy — now handled by updateMining()
    }

    /** Right-click: interact with block (crafting table), eat food, or place block */
    interactBlock() {
        const target = this.getTargetBlock();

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

        // Try eating food first if holding food
        const held = this.inventory.getHeldItem();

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
            const fluidTarget = this.getTargetBlock(true);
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
        if (!target) return;
        if (!held || !isPlaceable(held.id)) return;

        let px = target.x + target.nx;
        let py = target.y + target.ny;
        let pz = target.z + target.nz;

        if (held.id === BlockType.TORCH) {
            if (!isSolid(target.block)) return;

            if (target.ny < 0) return;

            if (target.ny > 0) {
                px = target.x;
                py = target.y + 1;
                pz = target.z;
            }

            const supportX = px - target.nx;
            const supportY = py - target.ny;
            const supportZ = pz - target.nz;
            if (!isSolid(this.world.getBlock(supportX, supportY, supportZ))) return;
        }

        if (held.id === BlockType.BED) {
            if (target.ny <= 0 || !isSolid(target.block)) return;

            px = target.x;
            py = target.y + 1;
            pz = target.z;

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
            if (!isSolid(this.world.getBlock(px, py - 1, pz))) return;
            if (!isSolid(this.world.getBlock(px2, py2 - 1, pz2))) return;
            if (this.isCellInsidePlayer(px, py, pz) || this.isCellInsidePlayer(px2, py2, pz2)) return;

            this.world.setBlock(px, py, pz, BlockType.BED);
            this.world.setBlock(px2, py2, pz2, BlockType.BED);
            this.inventory.useHeldItem();
            return;
        }

        if (this.isCellInsidePlayer(px, py, pz)) return;

        if (!this.isReplaceableAt(px, py, pz)) return;

        this.world.setBlock(px, py, pz, held.id);
        this.inventory.useHeldItem();
    }

    /** Simple AABB collision against world blocks (water = non-solid) */
    collides(x, y, z) {
        const hw = PLAYER_WIDTH;
        const minX = Math.floor(x - hw);
        const maxX = Math.floor(x + hw);
        const minY = Math.floor(y - PLAYER_HEIGHT);
        const maxY = Math.floor(y + 0.18);
        const minZ = Math.floor(z - hw);
        const maxZ = Math.floor(z + hw);

        for (let by = minY; by <= maxY; by++) {
            for (let bz = minZ; bz <= maxZ; bz++) {
                for (let bx = minX; bx <= maxX; bx++) {
                    if (isSolid(this.world.getBlock(bx, by, bz))) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    /** Check if position overlaps water blocks */
    isPositionInWater(x, y, z) {
        const hw = PLAYER_WIDTH;
        const minX = Math.floor(x - hw);
        const maxX = Math.floor(x + hw);
        const minY = Math.floor(y - PLAYER_HEIGHT);
        const maxY = Math.floor(y + 0.18);
        const minZ = Math.floor(z - hw);
        const maxZ = Math.floor(z + hw);

        for (let by = minY; by <= maxY; by++) {
            for (let bz = minZ; bz <= maxZ; bz++) {
                for (let bx = minX; bx <= maxX; bx++) {
                    if (this.world.getBlock(bx, by, bz) === BlockType.WATER) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    isPositionInLava(x, y, z) {
        const hw = PLAYER_WIDTH;
        const minX = Math.floor(x - hw);
        const maxX = Math.floor(x + hw);
        const minY = Math.floor(y - PLAYER_HEIGHT);
        const maxY = Math.floor(y + 0.18);
        const minZ = Math.floor(z - hw);
        const maxZ = Math.floor(z + hw);

        for (let by = minY; by <= maxY; by++) {
            for (let bz = minZ; bz <= maxZ; bz++) {
                for (let bx = minX; bx <= maxX; bx++) {
                    if (this.world.getBlock(bx, by, bz) === BlockType.LAVA) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    /** Check if the head (eye level) is submerged */
    isHeadInWater() {
        const bx = Math.floor(this.position.x);
        const by = Math.floor(this.position.y);
        const bz = Math.floor(this.position.z);
        return this.world.getBlock(bx, by, bz) === BlockType.WATER;
    }

    /** Check if player is on a ladder */
    isOnLadder() {
        const bx = Math.floor(this.position.x);
        const by = Math.floor(this.position.y - 0.5);
        const bz = Math.floor(this.position.z);
        return this.world.getBlock(bx, by, bz) === BlockType.LADDER;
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

        // ——— Movement ———
        // Can't sprint if hunger <= 6
        const canSprint = this.hunger > 6;
        const baseSpeed = (this.keys.sprint && canSprint) ? SPRINT_SPEED : MOVE_SPEED;
        const speed = this.inWater ? SWIM_SPEED : baseSpeed;
        const forward = new THREE.Vector3(-Math.sin(this.rotation.yaw), 0, -Math.cos(this.rotation.yaw));
        const right = new THREE.Vector3(Math.cos(this.rotation.yaw), 0, -Math.sin(this.rotation.yaw));

        const move = new THREE.Vector3(0, 0, 0);
        if (this.keys.forward) move.add(forward);
        if (this.keys.backward) move.sub(forward);
        if (this.keys.right) move.add(right);
        if (this.keys.left) move.sub(right);

        if (move.length() > 0) move.normalize().multiplyScalar(speed);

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
        if (!this.collides(newX, this.position.y, this.position.z)) {
            this.position.x = newX;
        } else {
            this.velocity.x = 0;
        }

        const newZ = this.position.z + this.velocity.z * dt;
        if (!this.collides(this.position.x, this.position.y, newZ)) {
            this.position.z = newZ;
        } else {
            this.velocity.z = 0;
        }

        const newY = this.position.y + this.velocity.y * dt;
        if (!this.collides(this.position.x, newY, this.position.z)) {
            this.position.y = newY;
            this.onGround = false;
        } else {
            if (this.velocity.y < 0) this.onGround = true;
            this.velocity.y = 0;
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
        this.camera.position.copy(this.position);
        const euler = new THREE.Euler(this.rotation.pitch, this.rotation.yaw, 0, 'YXZ');
        this.camera.quaternion.setFromEuler(euler);

        const target = this.getTargetBlock();
        if (target) {
            this.highlightBox.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
            this.highlightBox.visible = true;
        } else {
            this.highlightBox.visible = false;
        }
    }

    // Constants exposed for HUD
    static get MAX_HEALTH() { return MAX_HEALTH; }
    static get MAX_HUNGER() { return MAX_HUNGER; }
}

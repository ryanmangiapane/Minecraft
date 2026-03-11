/**
 * DroppedItem — floating item entities in the world.
 * Items bob up and down, spin, and get picked up by the player.
 */
import * as THREE from 'three';
import { BlockType, BlockData, ItemData, getItemColor, isPlaceable } from './blocks.js';

const PICKUP_RANGE = 1.5;
const PICKUP_DELAY = 0.5; // seconds before item can be picked up
const ITEM_GRAVITY = 18;
const ITEM_LAUNCH_UP = 1.2;
const ITEM_LAUNCH_SPREAD = 1.2;
const BOB_SPEED = 2.5;
const BOB_HEIGHT = 0.08;
const SPIN_SPEED = 1.8;
const DESPAWN_TIME = 300; // seconds

export class DroppedItemManager {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        /** @type {DroppedItem[]} */
        this.items = [];
    }

    /**
     * Spawn a dropped item at a world position.
     * @param {number} id - item/block ID
     * @param {number} count
     * @param {number} x
     * @param {number} y
     * @param {number} z
     */
    spawn(id, count, x, y, z) {
        const item = new DroppedItem(id, count, x, y, z);
        this.scene.add(item.mesh);
        this.items.push(item);
    }

    /**
     * Update all dropped items. Returns array of { id, count } picked up.
     */
    update(dt, playerPos, inventory) {
        const pickedUp = [];

        for (let i = this.items.length - 1; i >= 0; i--) {
            const item = this.items[i];
            item.update(dt, this.world);

            // Check despawn
            if (item.age > DESPAWN_TIME) {
                this.scene.remove(item.mesh);
                item.dispose();
                this.items.splice(i, 1);
                continue;
            }

            // Check pickup
            if (item.age < PICKUP_DELAY) continue;

            const dx = playerPos.x - item.position.x;
            const dy = playerPos.y - item.position.y - 0.8; // player center
            const dz = playerPos.z - item.position.z;
            let dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

            if (dist < PICKUP_RANGE) {
                // Magnetic pull when close
                const pullStrength = Math.max(0, 1 - dist / PICKUP_RANGE) * 8;
                item.position.x += dx * pullStrength * dt;
                item.position.y += dy * pullStrength * dt;
                item.position.z += dz * pullStrength * dt;
                item.mesh.position.copy(item.position);

                // Recompute distance after pull
                const dx2 = playerPos.x - item.position.x;
                const dy2 = playerPos.y - item.position.y - 0.8;
                const dz2 = playerPos.z - item.position.z;
                dist = Math.sqrt(dx2 * dx2 + dy2 * dy2 + dz2 * dz2);
            }

            if (dist < 0.8) {
                const remaining = inventory.addItem(item.id, item.count);
                if (remaining < item.count) {
                    pickedUp.push({ id: item.id, count: item.count - remaining });
                    if (remaining <= 0) {
                        this.scene.remove(item.mesh);
                        item.dispose();
                        this.items.splice(i, 1);
                    } else {
                        item.count = remaining;
                    }
                }
            }
        }

        return pickedUp;
    }

    clear() {
        for (const item of this.items) {
            this.scene.remove(item.mesh);
            item.dispose();
        }
        this.items = [];
    }
}

class DroppedItem {
    constructor(id, count, x, y, z) {
        this.id = id;
        this.count = count;
        this.position = new THREE.Vector3(x, y, z);
        this.velocity = new THREE.Vector3(
            (Math.random() - 0.5) * ITEM_LAUNCH_SPREAD,
            ITEM_LAUNCH_UP + Math.random() * 0.4,
            (Math.random() - 0.5) * ITEM_LAUNCH_SPREAD
        );
        this.age = 0;
        this.onGround = false;

        // Build mesh
        this.mesh = this.buildMesh();
        this.mesh.position.copy(this.position);
    }

    buildMesh() {
        const color = getItemColor(this.id);
        const group = new THREE.Group();

        if (Number(this.id) === BlockType.TORCH) {
            const stickGeo = new THREE.BoxGeometry(0.06, 0.26, 0.06);
            const stickMat = new THREE.MeshLambertMaterial({ color: 0x7d5a33 });
            const stick = new THREE.Mesh(stickGeo, stickMat);
            stick.position.set(0, -0.02, 0);
            group.add(stick);

            const headGeo = new THREE.BoxGeometry(0.1, 0.08, 0.1);
            const headMat = new THREE.MeshLambertMaterial({
                color: 0xffb26b,
                emissive: 0xff7a1a,
                emissiveIntensity: 0.8,
            });
            const head = new THREE.Mesh(headGeo, headMat);
            head.position.set(0, 0.16, 0);
            group.add(head);

            return group;
        }

        if (isPlaceable(this.id)) {
            // Small block
            const data = BlockData[this.id];
            const geo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
            const mats = [
                new THREE.MeshLambertMaterial({ color: data.side }),
                new THREE.MeshLambertMaterial({ color: data.side }),
                new THREE.MeshLambertMaterial({ color: data.top }),
                new THREE.MeshLambertMaterial({ color: data.bottom }),
                new THREE.MeshLambertMaterial({ color: data.side }),
                new THREE.MeshLambertMaterial({ color: data.side }),
            ];
            const mesh = new THREE.Mesh(geo, mats);
            group.add(mesh);
        } else {
            // Flat item
            const geo = new THREE.BoxGeometry(0.18, 0.18, 0.04);
            const mat = new THREE.MeshLambertMaterial({ color });
            const mesh = new THREE.Mesh(geo, mat);
            group.add(mesh);
        }

        return group;
    }

    update(dt, world) {
        this.age += dt;

        // Apply gravity
        this.velocity.y -= ITEM_GRAVITY * dt;

        // Move
        const newX = this.position.x + this.velocity.x * dt;
        const newY = this.position.y + this.velocity.y * dt;
        const newZ = this.position.z + this.velocity.z * dt;

        // Simple collision with world
        const bx = Math.floor(newX);
        const by = Math.floor(newY);
        const bz = Math.floor(newZ);

        const blockBelow = world.getBlock(bx, by, bz);
        const { isBlockSolid } = require_isBlockSolid(blockBelow);

        if (isBlockSolid) {
            // Land on top of block
            this.position.y = by + 1.05;
            this.velocity.y = 0;
            this.velocity.x *= 0.85;
            this.velocity.z *= 0.85;
            this.onGround = true;
        } else {
            this.position.x = newX;
            this.position.y = newY;
            this.position.z = newZ;
            this.onGround = false;
        }

        // Friction on ground
        if (this.onGround) {
            this.velocity.x *= (1 - 5 * dt);
            this.velocity.z *= (1 - 5 * dt);
        }

        // Bob and spin
        const bobOffset = this.onGround ? Math.sin(this.age * BOB_SPEED) * BOB_HEIGHT : 0;
        this.mesh.position.set(this.position.x, this.position.y + bobOffset, this.position.z);
        this.mesh.rotation.y = this.age * SPIN_SPEED;
    }

    dispose() {
        this.mesh.traverse(child => {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
                else child.material.dispose();
            }
        });
    }
}

// Helper since we can't import isBlockSolid at the entity level without circular deps
function require_isBlockSolid(blockType) {
    // Inline check: solid blocks are > 0 with solid flag in BlockData
    const data = BlockData[blockType];
    return { isBlockSolid: data ? data.solid : false };
}

/**
 * DroppedItem — floating item entities in the world.
 * Items bob up and down, spin, and get picked up by the player.
 */
import * as THREE from 'three';
import { BlockType, ItemType, BlockData, ItemData, getItemColor, isPlaceable, isSolid } from './blocks.js';
import { getItemResourceConversion } from './resources.js';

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
        return item;
    }

    /**
     * Spawn a dropped item with a custom mesh (e.g. cylindrical log).
     */
    spawnCustom(id, count, x, y, z, customMeshGroup) {
        const item = new DroppedItem(id, count, x, y, z, customMeshGroup);
        this.scene.add(item.mesh);
        this.items.push(item);
        return item;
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
                // Check if this item should convert to a resource
                const resConv = getItemResourceConversion(item.id);
                if (resConv && inventory.addResource) {
                    const amount = item.count * resConv.multiplier;
                    inventory.addResource(resConv.resource, amount);
                    const pickup = { id: item.id, count: item.count, _resource: resConv.resource, _amount: amount };
                    pickedUp.push(pickup);
                    this.scene.remove(item.mesh);
                    item.dispose();
                    this.items.splice(i, 1);
                } else {
                    const remaining = inventory.addItem(item.id, item.count);
                    if (remaining < item.count) {
                        const pickup = { id: item.id, count: item.count - remaining };
                        if (item.meta) pickup._logMeta = item.meta;
                        pickedUp.push(pickup);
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
    constructor(id, count, x, y, z, customMeshGroup) {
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

        // Build mesh (or use custom if provided)
        this.mesh = customMeshGroup || this.buildMesh();
        this.mesh.position.copy(this.position);

        // Optional metadata (used for LOG items to track bark colour/species)
        this.meta = null;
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

        if (this.id === ItemType.LOG || this.id === ItemType.LOG_PIECE_LARGE || this.id === ItemType.LOG_PIECE_MEDIUM || this.id === ItemType.LOG_PIECE_SMALL) {
            // LOG items use custom mesh provided at spawn; fallback generic cylinder
            const size = this.id === ItemType.LOG_PIECE_LARGE ? 0.18 : this.id === ItemType.LOG_PIECE_MEDIUM ? 0.14 : this.id === ItemType.LOG_PIECE_SMALL ? 0.11 : 0.1;
            const len = this.id === ItemType.LOG_PIECE_LARGE ? 0.34 : this.id === ItemType.LOG_PIECE_MEDIUM ? 0.28 : this.id === ItemType.LOG_PIECE_SMALL ? 0.22 : 0.24;
            const geo = new THREE.CylinderGeometry(size, size * 1.1, len, 6, 1);
            const mat = new THREE.MeshLambertMaterial({ color: 0x6b4226 });
            const m = new THREE.Mesh(geo, mat);
            m.rotation.z = Math.PI / 2;
            group.add(m);
        } else if (this.id === ItemType.FALLEN_TREE) {
            // Miniature tree for dropped item
            const trunkGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.2, 5);
            const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4226 });
            const trunk = new THREE.Mesh(trunkGeo, trunkMat);
            group.add(trunk);
            const canopyGeo = new THREE.ConeGeometry(0.09, 0.15, 5);
            const canopyMat = new THREE.MeshLambertMaterial({ color: 0x4a8c3f });
            const canopy = new THREE.Mesh(canopyGeo, canopyMat);
            canopy.position.y = 0.12;
            group.add(canopy);
        } else if (isPlaceable(this.id)) {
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

        const isBlockSolidHere = world.isSolidAtPosition(newX, newY, newZ);

        if (isBlockSolidHere) {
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

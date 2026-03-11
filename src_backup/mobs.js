/**
 * Mobs — simple hostile and passive mobs.
 * Zombies (hostile, spawn at night), Pigs (passive, drop pork), Skeletons (hostile, ranged).
 */
import * as THREE from 'three';
import { BlockData, BlockType, ItemType } from './blocks.js';

const MOB_SPEED = 2.0;
const ZOMBIE_SPEED = 2.5;
const SKELETON_SPEED = 2.0;
const PIG_SPEED = 1.5;
const MOB_GRAVITY = 22;
const AGGRO_RANGE = 16;
const ATTACK_RANGE = 1.8;
const ATTACK_COOLDOWN = 1.0;
const ARROW_RANGE = 20;
const SKELETON_SHOOT_COOLDOWN = 2.5;
const SPAWN_RANGE = 30;
const DESPAWN_RANGE = 60;
const MAX_MOBS = 20;
const SPAWN_INTERVAL = 3.0;
const WANDER_CHANGE_TIME = 3.0;
const PASSIVE_FLEE_TIME = 2.8;
const HIT_FLASH_TIME = 0.18;
const HOSTILE_SPAWN_LIGHT_RADIUS = 7;
const HOSTILE_SPAWN_LIGHT_Y_RADIUS = 4;

export class MobManager {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        /** @type {Mob[]} */
        this.mobs = [];
        this.spawnTimer = 0;
        this.arrows = []; // { mesh, position, velocity, age }
    }

    update(dt, playerPos, playerDead, timeOfDay, onHitPlayer, droppedItems) {
        this.spawnTimer += dt;

        // Spawn mobs periodically
        if (this.spawnTimer >= SPAWN_INTERVAL && this.mobs.length < MAX_MOBS) {
            this.spawnTimer = 0;
            this.trySpawn(playerPos, timeOfDay);
        }

        // Update mobs
        for (let i = this.mobs.length - 1; i >= 0; i--) {
            const mob = this.mobs[i];
            mob.update(dt, playerPos, playerDead, this.world);

            // Despawn far mobs
            const dx = mob.position.x - playerPos.x;
            const dz = mob.position.z - playerPos.z;
            if (dx * dx + dz * dz > DESPAWN_RANGE * DESPAWN_RANGE) {
                this.scene.remove(mob.mesh);
                mob.dispose();
                this.mobs.splice(i, 1);
                continue;
            }

            // Hostile attack — use horizontal distance for melee range
            if (mob.hostile && !playerDead) {
                const adx = mob.position.x - playerPos.x;
                const adz = mob.position.z - playerPos.z;
                const horizDist = Math.sqrt(adx * adx + adz * adz);
                const dist3d = mob.position.distanceTo(playerPos);

                if (mob.type === 'skeleton' && dist3d < ARROW_RANGE && dist3d > 4) {
                    mob.shootTimer += dt;
                    if (mob.shootTimer >= SKELETON_SHOOT_COOLDOWN) {
                        mob.shootTimer = 0;
                        this.shootArrow(mob.position, playerPos);
                    }
                } else if (horizDist < ATTACK_RANGE) {
                    mob.attackTimer += dt;
                    if (mob.attackTimer >= ATTACK_COOLDOWN) {
                        mob.attackTimer = 0;
                        onHitPlayer(mob.damage);
                    }
                }
            }

            // Kill mobs that fall into void
            if (mob.position.y < -20) {
                this.scene.remove(mob.mesh);
                mob.dispose();
                this.mobs.splice(i, 1);
                continue;
            }

            // Despawn hostile mobs during the day (burn)
            if (mob.hostile && timeOfDay > 0.25 && timeOfDay < 0.75) {
                mob.health -= dt * 4;
                if (mob.health <= 0) {
                    this.spawnDrops(mob, droppedItems);
                    this.scene.remove(mob.mesh);
                    mob.dispose();
                    this.mobs.splice(i, 1);
                }
            }
        }

        // Update arrows
        for (let i = this.arrows.length - 1; i >= 0; i--) {
            const arrow = this.arrows[i];
            arrow.age += dt;
            arrow.velocity.y -= 15 * dt;
            arrow.position.addScaledVector(arrow.velocity, dt);
            arrow.mesh.position.copy(arrow.position);

            // Hit player
            if (!playerDead) {
                const dist = arrow.position.distanceTo(playerPos);
                if (dist < 1.0) {
                    onHitPlayer(3); // 1.5 hearts
                    this.scene.remove(arrow.mesh);
                    arrow.mesh.geometry?.dispose();
                    arrow.mesh.material?.dispose();
                    this.arrows.splice(i, 1);
                    continue;
                }
            }

            // Hit world
            const bx = Math.floor(arrow.position.x);
            const by = Math.floor(arrow.position.y);
            const bz = Math.floor(arrow.position.z);
            const block = this.world.getBlock(bx, by, bz);
            if (BlockData[block]?.solid || arrow.age > 5) {
                this.scene.remove(arrow.mesh);
                arrow.mesh.geometry?.dispose();
                arrow.mesh.material?.dispose();
                this.arrows.splice(i, 1);
            }
        }
    }

    shootArrow(fromPos, toPos) {
        const dir = new THREE.Vector3().subVectors(toPos, fromPos).normalize();
        dir.y += 0.15; // arc up a bit
        dir.normalize();

        const geo = new THREE.CylinderGeometry(0.03, 0.03, 0.5, 4);
        geo.rotateX(Math.PI / 2);
        const mat = new THREE.MeshLambertMaterial({ color: 0x5a3a1a });
        const mesh = new THREE.Mesh(geo, mat);
        const pos = fromPos.clone().add(new THREE.Vector3(0, 1.2, 0));
        mesh.position.copy(pos);
        mesh.lookAt(toPos);
        this.scene.add(mesh);

        this.arrows.push({
            mesh,
            position: pos.clone(),
            velocity: dir.multiplyScalar(18),
            age: 0,
        });
    }

    trySpawn(playerPos, timeOfDay) {
        const isNight = timeOfDay < 0.25 || timeOfDay > 0.75;
        const angle = Math.random() * Math.PI * 2;
        const dist = 15 + Math.random() * 15;
        const x = playerPos.x + Math.cos(angle) * dist;
        const z = playerPos.z + Math.sin(angle) * dist;
        const height = this.world.getHeight(Math.floor(x), Math.floor(z));
        const y = height + 1;

        // Don't spawn in water
        if (this.world.getBlock(Math.floor(x), y, Math.floor(z)) === BlockType.WATER) return;

        if (isNight) {
            if (this.isBrightForHostileSpawn(Math.floor(x), y, Math.floor(z))) return;

            // Hostile mobs at night
            const type = Math.random() < 0.6 ? 'zombie' : 'skeleton';
            this.spawnMob(type, x, y, z);
        } else {
            // Passive mobs during day
            if (Math.random() < 0.3) {
                this.spawnMob('pig', x, y, z);
            }
        }
    }

    isBrightForHostileSpawn(x, y, z) {
        for (let oy = -HOSTILE_SPAWN_LIGHT_Y_RADIUS; oy <= HOSTILE_SPAWN_LIGHT_Y_RADIUS; oy++) {
            const by = y + oy;
            if (by < 1) continue;

            for (let oz = -HOSTILE_SPAWN_LIGHT_RADIUS; oz <= HOSTILE_SPAWN_LIGHT_RADIUS; oz++) {
                for (let ox = -HOSTILE_SPAWN_LIGHT_RADIUS; ox <= HOSTILE_SPAWN_LIGHT_RADIUS; ox++) {
                    const bx = x + ox;
                    const bz = z + oz;
                    const block = this.world.getBlock(bx, by, bz);

                    if (block === BlockType.TORCH || block === BlockType.LAVA) {
                        const d2 = ox * ox + oy * oy + oz * oz;
                        if (d2 <= HOSTILE_SPAWN_LIGHT_RADIUS * HOSTILE_SPAWN_LIGHT_RADIUS) {
                            return true;
                        }
                    }
                }
            }
        }

        return false;
    }

    spawnMob(type, x, y, z) {
        const mob = new Mob(type, x, y, z);
        this.scene.add(mob.mesh);
        this.mobs.push(mob);
    }

    /**
     * Hit a mob. Returns true if hit.
     */
    hitMob(position, direction, damage, droppedItems) {
        const ray = new THREE.Vector3().copy(direction).normalize();
        let closest = null;
        let closestDist = 5;

        for (const mob of this.mobs) {
            const toMob = new THREE.Vector3().subVectors(mob.position, position);
            toMob.y += 0.9; // aim at mob center mass
            const dist = toMob.length();
            if (dist > 5) continue;

            // Cone check — more forgiving at close range
            const dot = toMob.clone().normalize().dot(ray);
            const minDot = dist < 2 ? 0.6 : 0.75; // wider cone when close
            if (dot > minDot && dist < closestDist) {
                closest = mob;
                closestDist = dist;
            }
        }

        if (closest) {
            closest.health -= damage;
            closest.knockback(direction);
            closest.onHit(position);
            if (closest.health <= 0) {
                this.spawnDrops(closest, droppedItems);
                this.scene.remove(closest.mesh);
                closest.dispose();
                this.mobs.splice(this.mobs.indexOf(closest), 1);
            }
            return true;
        }
        return false;
    }

    spawnDrops(mob, droppedItems) {
        if (!droppedItems) return;
        const drops = mob.getDrops();
        for (const drop of drops) {
            droppedItems.spawn(drop.id, drop.count, mob.position.x, mob.position.y + 0.5, mob.position.z);
        }
    }

    clear() {
        for (const mob of this.mobs) {
            this.scene.remove(mob.mesh);
            mob.dispose();
        }
        this.mobs = [];
        for (const arrow of this.arrows) {
            this.scene.remove(arrow.mesh);
            arrow.mesh.geometry?.dispose();
            arrow.mesh.material?.dispose();
        }
        this.arrows = [];
    }
}

class Mob {
    constructor(type, x, y, z) {
        this.type = type;
        this.position = new THREE.Vector3(x, y, z);
        this.velocity = new THREE.Vector3(0, 0, 0);
        this.onGround = false;
        this.attackTimer = 0;
        this.shootTimer = 0;
        this.wanderDir = new THREE.Vector2(Math.random() - 0.5, Math.random() - 0.5).normalize();
        this.wanderTimer = 0;
        this.animTimer = 0;
        this.fleeTimer = 0;
        this.fleeDir = new THREE.Vector2(0, 0);
        this.hitFlashTimer = 0;

        switch (type) {
            case 'zombie':
                this.health = 20;
                this.damage = 3;
                this.speed = ZOMBIE_SPEED;
                this.hostile = true;
                break;
            case 'skeleton':
                this.health = 20;
                this.damage = 2;
                this.speed = SKELETON_SPEED;
                this.hostile = true;
                break;
            case 'pig':
                this.health = 10;
                this.damage = 0;
                this.speed = PIG_SPEED;
                this.hostile = false;
                break;
            default:
                this.health = 10;
                this.damage = 0;
                this.speed = MOB_SPEED;
                this.hostile = false;
        }

        this.mesh = this.buildMesh();
        this.mesh.position.copy(this.position);
    }

    buildMesh() {
        const group = new THREE.Group();

        if (this.type === 'zombie') {
            // Body
            const bodyGeo = new THREE.BoxGeometry(0.6, 1.0, 0.3);
            const bodyMat = new THREE.MeshLambertMaterial({ color: 0x2a6e2a });
            const body = new THREE.Mesh(bodyGeo, bodyMat);
            body.position.y = 1.0;
            group.add(body);

            // Head
            const headGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
            const headMat = new THREE.MeshLambertMaterial({ color: 0x3a8a3a });
            const head = new THREE.Mesh(headGeo, headMat);
            head.position.y = 1.75;
            group.add(head);

            // Eyes
            const eyeGeo = new THREE.BoxGeometry(0.1, 0.06, 0.05);
            const eyeMat = new THREE.MeshLambertMaterial({ color: 0x000000 });
            const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
            eyeL.position.set(-0.1, 1.78, 0.26);
            group.add(eyeL);
            const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
            eyeR.position.set(0.1, 1.78, 0.26);
            group.add(eyeR);

            // Arms (outstretched)
            const armGeo = new THREE.BoxGeometry(0.25, 0.7, 0.25);
            const armMat = new THREE.MeshLambertMaterial({ color: 0x2a6e2a });
            const armL = new THREE.Mesh(armGeo, armMat);
            armL.position.set(-0.425, 1.15, 0.3);
            armL.rotation.x = -Math.PI / 4;
            group.add(armL);
            const armR = new THREE.Mesh(armGeo, armMat);
            armR.position.set(0.425, 1.15, 0.3);
            armR.rotation.x = -Math.PI / 4;
            group.add(armR);

            // Legs
            const legGeo = new THREE.BoxGeometry(0.25, 0.7, 0.25);
            const legMat = new THREE.MeshLambertMaterial({ color: 0x2244aa });
            this.legL = new THREE.Mesh(legGeo, legMat);
            this.legL.position.set(-0.15, 0.35, 0);
            group.add(this.legL);
            this.legR = new THREE.Mesh(legGeo, legMat);
            this.legR.position.set(0.15, 0.35, 0);
            group.add(this.legR);

        } else if (this.type === 'skeleton') {
            // Body
            const bodyGeo = new THREE.BoxGeometry(0.5, 0.9, 0.25);
            const bodyMat = new THREE.MeshLambertMaterial({ color: 0xd8d0c0 });
            const body = new THREE.Mesh(bodyGeo, bodyMat);
            body.position.y = 1.0;
            group.add(body);

            // Head (skull)
            const headGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
            const headMat = new THREE.MeshLambertMaterial({ color: 0xe8e0d0 });
            const head = new THREE.Mesh(headGeo, headMat);
            head.position.y = 1.7;
            group.add(head);

            // Eye sockets
            const socketGeo = new THREE.BoxGeometry(0.1, 0.1, 0.05);
            const socketMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
            const sockL = new THREE.Mesh(socketGeo, socketMat);
            sockL.position.set(-0.12, 1.73, 0.26);
            group.add(sockL);
            const sockR = new THREE.Mesh(socketGeo, socketMat);
            sockR.position.set(0.12, 1.73, 0.26);
            group.add(sockR);

            // Arms (holding bow pose)
            const armGeo = new THREE.BoxGeometry(0.15, 0.7, 0.15);
            const armMat = new THREE.MeshLambertMaterial({ color: 0xd8d0c0 });
            const armL = new THREE.Mesh(armGeo, armMat);
            armL.position.set(-0.35, 1.1, 0.15);
            armL.rotation.x = -0.3;
            group.add(armL);
            const armR = new THREE.Mesh(armGeo, armMat);
            armR.position.set(0.35, 1.1, 0.15);
            armR.rotation.x = -0.3;
            group.add(armR);

            // Legs
            const legGeo = new THREE.BoxGeometry(0.15, 0.7, 0.15);
            const legMat = new THREE.MeshLambertMaterial({ color: 0xd8d0c0 });
            this.legL = new THREE.Mesh(legGeo, legMat);
            this.legL.position.set(-0.12, 0.35, 0);
            group.add(this.legL);
            this.legR = new THREE.Mesh(legGeo, legMat);
            this.legR.position.set(0.12, 0.35, 0);
            group.add(this.legR);

        } else if (this.type === 'pig') {
            // Body
            const bodyGeo = new THREE.BoxGeometry(0.6, 0.5, 0.9);
            const bodyMat = new THREE.MeshLambertMaterial({ color: 0xf0a0a0 });
            const body = new THREE.Mesh(bodyGeo, bodyMat);
            body.position.y = 0.6;
            group.add(body);

            // Head
            const headGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
            const headMat = new THREE.MeshLambertMaterial({ color: 0xf0a0a0 });
            const head = new THREE.Mesh(headGeo, headMat);
            head.position.set(0, 0.75, 0.55);
            group.add(head);

            // Snout
            const snoutGeo = new THREE.BoxGeometry(0.25, 0.15, 0.1);
            const snoutMat = new THREE.MeshLambertMaterial({ color: 0xd08888 });
            const snout = new THREE.Mesh(snoutGeo, snoutMat);
            snout.position.set(0, 0.68, 0.8);
            group.add(snout);

            // Eyes
            const eyeGeo = new THREE.BoxGeometry(0.08, 0.06, 0.05);
            const eyeMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
            const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
            eyeL.position.set(-0.12, 0.82, 0.76);
            group.add(eyeL);
            const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
            eyeR.position.set(0.12, 0.82, 0.76);
            group.add(eyeR);

            // Legs
            const legGeo = new THREE.BoxGeometry(0.2, 0.35, 0.2);
            const legMat = new THREE.MeshLambertMaterial({ color: 0xf0a0a0 });
            this.legL = new THREE.Mesh(legGeo, legMat);
            this.legL.position.set(-0.17, 0.175, 0.25);
            group.add(this.legL);
            this.legR = new THREE.Mesh(legGeo, legMat);
            this.legR.position.set(0.17, 0.175, 0.25);
            group.add(this.legR);
            const legBL = new THREE.Mesh(legGeo, legMat);
            legBL.position.set(-0.17, 0.175, -0.25);
            group.add(legBL);
            const legBR = new THREE.Mesh(legGeo, legMat);
            legBR.position.set(0.17, 0.175, -0.25);
            group.add(legBR);
        }

        return group;
    }

    getDrops() {
        switch (this.type) {
            case 'zombie': return [{ id: ItemType.RAW_PORK, count: 1 }];
            case 'skeleton': return [{ id: ItemType.STICK, count: Math.ceil(Math.random() * 2) }];
            case 'pig': return [{ id: ItemType.RAW_PORK, count: 1 + (Math.random() < 0.5 ? 1 : 0) }];
            default: return [];
        }
    }

    knockback(direction) {
        this.velocity.x = direction.x * 5;
        this.velocity.y = 4;
        this.velocity.z = direction.z * 5;
    }

    onHit(attackerPosition) {
        this.hitFlashTimer = HIT_FLASH_TIME;

        if (!this.hostile && attackerPosition) {
            const awayX = this.position.x - attackerPosition.x;
            const awayZ = this.position.z - attackerPosition.z;
            this.fleeDir.set(awayX, awayZ);
            if (this.fleeDir.lengthSq() < 0.0001) {
                this.fleeDir.set(Math.random() - 0.5, Math.random() - 0.5);
            }
            this.fleeDir.normalize();
            this.fleeTimer = PASSIVE_FLEE_TIME;
            this.wanderTimer = 0;
        }
    }

    updateHitFlash(dt) {
        if (this.hitFlashTimer > 0) {
            this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
        }

        const t = this.hitFlashTimer > 0 ? 1 : 0;
        this.mesh.traverse(child => {
            if (!child.material) return;
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            for (const mat of materials) {
                if (!mat || !mat.color) continue;
                if (!mat.userData.baseColor) {
                    mat.userData.baseColor = mat.color.clone();
                }
                mat.color.copy(mat.userData.baseColor).lerp(new THREE.Color(0xff3030), t * 0.7);
            }
        });
    }

    update(dt, playerPos, playerDead, world) {
        this.animTimer += dt;
        this.updateHitFlash(dt);

        // AI
        if (this.hostile && !playerDead) {
            const dx = playerPos.x - this.position.x;
            const dz = playerPos.z - this.position.z;
            const dist = Math.sqrt(dx * dx + dz * dz);

            if (dist < AGGRO_RANGE) {
                // Chase player
                const dir = new THREE.Vector2(dx, dz).normalize();
                this.velocity.x = dir.x * this.speed;
                this.velocity.z = dir.y * this.speed;

                // Face player
                this.mesh.rotation.y = Math.atan2(dx, dz);

                // Jump over blocks
                if (this.onGround && this.isBlockedAhead(world, dx, dz)) {
                    this.velocity.y = 7;
                    this.onGround = false;
                }
            } else {
                this.wander(dt, world);
            }
        } else {
            if (this.fleeTimer > 0) {
                this.fleeTimer = Math.max(0, this.fleeTimer - dt);
                this.velocity.x = this.fleeDir.x * this.speed * 1.8;
                this.velocity.z = this.fleeDir.y * this.speed * 1.8;
                this.mesh.rotation.y = Math.atan2(this.fleeDir.x, this.fleeDir.y);

                if (this.onGround && this.isBlockedAhead(world, this.fleeDir.x, this.fleeDir.y)) {
                    this.velocity.y = 6.5;
                    this.onGround = false;
                }
            } else {
                this.wander(dt, world);
            }
        }

        // Gravity
        this.velocity.y -= MOB_GRAVITY * dt;

        // Move X
        const newX = this.position.x + this.velocity.x * dt;
        if (!this.collidesAt(world, newX, this.position.y, this.position.z)) {
            this.position.x = newX;
        } else {
            this.velocity.x = 0;
        }

        // Move Z
        const newZ = this.position.z + this.velocity.z * dt;
        if (!this.collidesAt(world, this.position.x, this.position.y, newZ)) {
            this.position.z = newZ;
        } else {
            this.velocity.z = 0;
        }

        // Move Y
        const newY = this.position.y + this.velocity.y * dt;
        if (!this.collidesAt(world, this.position.x, newY, this.position.z)) {
            this.position.y = newY;
            this.onGround = false;
        } else {
            if (this.velocity.y < 0) this.onGround = true;
            this.velocity.y = 0;
        }

        // Leg animation
        if (this.legL && this.legR) {
            const walkSpeed = Math.sqrt(this.velocity.x ** 2 + this.velocity.z ** 2);
            if (walkSpeed > 0.3) {
                const swing = Math.sin(this.animTimer * 6) * 0.5;
                this.legL.rotation.x = swing;
                this.legR.rotation.x = -swing;
            } else {
                this.legL.rotation.x = 0;
                this.legR.rotation.x = 0;
            }
        }

        this.mesh.position.copy(this.position);
    }

    wander(dt, world) {
        this.wanderTimer += dt;
        if (this.wanderTimer > WANDER_CHANGE_TIME) {
            this.wanderTimer = 0;
            if (Math.random() < 0.5) {
                this.wanderDir.set(Math.random() - 0.5, Math.random() - 0.5).normalize();
            } else {
                this.wanderDir.set(0, 0); // stand still
            }
        }

        this.velocity.x = this.wanderDir.x * this.speed * 0.4;
        this.velocity.z = this.wanderDir.y * this.speed * 0.4;

        if (this.wanderDir.length() > 0.1) {
            this.mesh.rotation.y = Math.atan2(this.wanderDir.x, this.wanderDir.y);
        }
    }

    isBlockedAhead(world, dx, dz) {
        const dir = new THREE.Vector2(dx, dz).normalize();
        const checkX = Math.floor(this.position.x + dir.x * 0.6);
        const checkY = Math.floor(this.position.y);
        const checkZ = Math.floor(this.position.z + dir.y * 0.6);
        const block = world.getBlock(checkX, checkY, checkZ);
        return BlockData[block]?.solid;
    }

    collidesAt(world, x, y, z) {
        const hw = 0.3;
        const height = this.type === 'pig' ? 0.9 : 1.8;
        const minX = Math.floor(x - hw);
        const maxX = Math.floor(x + hw);
        const minY = Math.floor(y);
        const maxY = Math.floor(y + height);
        const minZ = Math.floor(z - hw);
        const maxZ = Math.floor(z + hw);

        for (let by = minY; by <= maxY; by++) {
            for (let bz = minZ; bz <= maxZ; bz++) {
                for (let bx = minX; bx <= maxX; bx++) {
                    const block = world.getBlock(bx, by, bz);
                    if (BlockData[block]?.solid) return true;
                }
            }
        }
        return false;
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

/**
 * Mobs - hostile and passive mobs.
 * Zombie, Skeleton, Creeper (hostile), Pig, Cow, Chicken, Spider (passive/hostile).
 */
import * as THREE from 'three';
import { BlockData, BlockType, ItemType, isSolid } from './blocks.js';

const MOB_GRAVITY = 22;
const AGGRO_RANGE = 16;
const ATTACK_RANGE = 1.8;
const ATTACK_COOLDOWN = 1.0;
const ARROW_RANGE = 20;
const SKELETON_SHOOT_COOLDOWN = 2.5;
const SPAWN_RANGE = 30;
const DESPAWN_RANGE = 60;
const MAX_MOBS = 25;
const SPAWN_INTERVAL = 3.0;
const WANDER_CHANGE_TIME = 3.0;
const PASSIVE_FLEE_TIME = 2.8;
const HIT_FLASH_TIME = 0.18;
const HOSTILE_SPAWN_LIGHT_RADIUS = 7;
const HOSTILE_SPAWN_LIGHT_Y_RADIUS = 4;
const CREEPER_FUSE_TIME = 1.5;
const CREEPER_EXPLODE_RANGE = 3.0;

const MOB_DEFS = {
    zombie:   { health: 20, damage: 3, speed: 2.5, hostile: true },
    skeleton: { health: 20, damage: 2, speed: 2.0, hostile: true },
    creeper:  { health: 20, damage: 0, speed: 1.8, hostile: true },
    spider:   { health: 16, damage: 2, speed: 2.8, hostile: true },
    pig:      { health: 10, damage: 0, speed: 1.5, hostile: false },
    cow:      { health: 10, damage: 0, speed: 1.4, hostile: false },
    chicken:  { health: 4,  damage: 0, speed: 1.2, hostile: false },
    villager: { health: 20, damage: 0, speed: 1.0, hostile: false },
};

export class MobManager {
    constructor(scene, world) {
        this.scene = scene;
        this.world = world;
        this.mobs = [];
        this.spawnTimer = 0;
        this.arrows = [];
    }

    update(dt, playerPos, playerDead, timeOfDay, onHitPlayer, droppedItems, onExplosion) {
        this.spawnTimer += dt;
        const nonVillagerCount = this.mobs.filter(m => m.type !== 'villager').length;
        if (this.spawnTimer >= SPAWN_INTERVAL && nonVillagerCount < MAX_MOBS) {
            this.spawnTimer = 0;
            this.trySpawn(playerPos, timeOfDay);
        }

        for (let i = this.mobs.length - 1; i >= 0; i--) {
            const mob = this.mobs[i];
            mob.update(dt, playerPos, playerDead, this.world);

            // Despawn far mobs (not villagers)
            const dx = mob.position.x - playerPos.x;
            const dz = mob.position.z - playerPos.z;
            if (dx * dx + dz * dz > DESPAWN_RANGE * DESPAWN_RANGE && mob.type !== 'villager') {
                this.removeMob(i); continue;
            }

            // Hostile attack
            if (mob.hostile && !playerDead) {
                const hdx = mob.position.x - playerPos.x;
                const hdz = mob.position.z - playerPos.z;
                const horizDist = Math.sqrt(hdx * hdx + hdz * hdz);
                const dist3d = mob.position.distanceTo(playerPos);

                // Creeper fuse/explosion
                if (mob.type === 'creeper') {
                    if (horizDist < CREEPER_EXPLODE_RANGE) {
                        mob.fuseTimer += dt;
                        // Flash white as fuse progresses
                        const flashRate = mob.fuseTimer > CREEPER_FUSE_TIME * 0.7 ? 8 : 4;
                        const flash = Math.sin(mob.fuseTimer * flashRate * Math.PI) > 0 ? 0.6 : 0;
                        mob.mesh.traverse(child => {
                            if (child.material && child.material.emissive) {
                                child.material.emissive.setScalar(flash);
                            }
                        });
                        if (mob.fuseTimer >= CREEPER_FUSE_TIME) {
                            // Explode
                            if (onExplosion) onExplosion(mob.position, 3);
                            onHitPlayer(Math.max(0, Math.floor(14 * (1 - horizDist / 4))));
                            this.spawnDrops(mob, droppedItems);
                            this.removeMob(i);
                            continue;
                        }
                    } else {
                        mob.fuseTimer = Math.max(0, mob.fuseTimer - dt * 2);
                    }
                } else if (mob.type === 'skeleton' && dist3d < ARROW_RANGE && dist3d > 4) {
                    mob.shootTimer += dt;
                    if (mob.shootTimer >= SKELETON_SHOOT_COOLDOWN) {
                        mob.shootTimer = 0;
                        this.shootArrow(mob.position, playerPos);
                    }
                } else if (mob.type !== 'creeper' && horizDist < ATTACK_RANGE) {
                    mob.attackTimer += dt;
                    if (mob.attackTimer >= ATTACK_COOLDOWN) {
                        mob.attackTimer = 0;
                        onHitPlayer(mob.damage);
                    }
                }
            }

            // Void kill
            if (mob.position.y < -20) { this.removeMob(i); continue; }

            // Burn hostile mobs during day (except spiders)
            if (mob.hostile && mob.type !== 'spider' && timeOfDay > 0.25 && timeOfDay < 0.75) {
                mob.health -= dt * 4;
                if (mob.health <= 0) {
                    this.spawnDrops(mob, droppedItems);
                    this.removeMob(i);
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
            if (!playerDead && arrow.position.distanceTo(playerPos) < 1.0) {
                onHitPlayer(3);
                this.removeArrow(i); continue;
            }
            const bx = Math.floor(arrow.position.x);
            const by = Math.floor(arrow.position.y);
            const bz = Math.floor(arrow.position.z);
            if (isSolid(this.world.getBlock(bx, by, bz)) || arrow.age > 5) {
                this.removeArrow(i);
            }
        }
    }

    removeMob(i) {
        const mob = this.mobs[i];
        this.scene.remove(mob.mesh);
        mob.dispose();
        this.mobs.splice(i, 1);
    }

    removeArrow(i) {
        const arrow = this.arrows[i];
        this.scene.remove(arrow.mesh);
        arrow.mesh.geometry?.dispose();
        arrow.mesh.material?.dispose();
        this.arrows.splice(i, 1);
    }

    shootArrow(fromPos, toPos) {
        const dir = new THREE.Vector3().subVectors(toPos, fromPos).normalize();
        dir.y += 0.15;
        dir.normalize();
        const geo = new THREE.CylinderGeometry(0.03, 0.03, 0.5, 4);
        geo.rotateX(Math.PI / 2);
        const mat = new THREE.MeshLambertMaterial({ color: 0x5a3a1a });
        const mesh = new THREE.Mesh(geo, mat);
        const pos = fromPos.clone().add(new THREE.Vector3(0, 1.2, 0));
        mesh.position.copy(pos);
        mesh.lookAt(toPos);
        this.scene.add(mesh);
        this.arrows.push({ mesh, position: pos.clone(), velocity: dir.multiplyScalar(18), age: 0 });
    }

    trySpawn(playerPos, timeOfDay) {
        const isNight = timeOfDay < 0.25 || timeOfDay > 0.75;
        const angle = Math.random() * Math.PI * 2;
        const dist = 15 + Math.random() * 15;
        const x = playerPos.x + Math.cos(angle) * dist;
        const z = playerPos.z + Math.sin(angle) * dist;
        const height = this.world.getHeight(Math.floor(x), Math.floor(z));
        const y = height + 1;

        if (this.world.getBlock(Math.floor(x), y, Math.floor(z)) === BlockType.WATER) return;

        if (isNight) {
            if (this.isBrightForHostileSpawn(Math.floor(x), y, Math.floor(z))) return;
            const r = Math.random();
            let type;
            if (r < 0.35) type = 'zombie';
            else if (r < 0.6) type = 'skeleton';
            else if (r < 0.8) type = 'creeper';
            else type = 'spider';
            this.spawnMob(type, x, y, z);
        } else {
            if (Math.random() < 0.35) {
                const r = Math.random();
                let type;
                if (r < 0.4) type = 'pig';
                else if (r < 0.7) type = 'cow';
                else type = 'chicken';
                this.spawnMob(type, x, y, z);
            }
        }
    }

    isBrightForHostileSpawn(x, y, z) {
        for (let oy = -HOSTILE_SPAWN_LIGHT_Y_RADIUS; oy <= HOSTILE_SPAWN_LIGHT_Y_RADIUS; oy++) {
            const by = y + oy;
            if (by < 1) continue;
            for (let oz = -HOSTILE_SPAWN_LIGHT_RADIUS; oz <= HOSTILE_SPAWN_LIGHT_RADIUS; oz++) {
                for (let ox = -HOSTILE_SPAWN_LIGHT_RADIUS; ox <= HOSTILE_SPAWN_LIGHT_RADIUS; ox++) {
                    const block = this.world.getBlock(x+ox, by, z+oz);
                    if (block === BlockType.TORCH || block === BlockType.LAVA || block === BlockType.GLOWSTONE || block === BlockType.JACK_O_LANTERN) {
                        const d2 = ox*ox + oy*oy + oz*oz;
                        if (d2 <= HOSTILE_SPAWN_LIGHT_RADIUS * HOSTILE_SPAWN_LIGHT_RADIUS) return true;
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

    spawnVillager(x, y, z, homeX, homeZ) {
        const mob = new Mob('villager', x, y, z);
        mob.homePosition = new THREE.Vector3(homeX, y, homeZ);
        this.scene.add(mob.mesh);
        this.mobs.push(mob);
    }

    hitMob(position, direction, damage, droppedItems) {
        const ray = new THREE.Vector3().copy(direction).normalize();
        let closest = null, closestDist = 5;
        for (const mob of this.mobs) {
            const toMob = new THREE.Vector3().subVectors(mob.position, position);
            toMob.y += 0.9;
            const dist = toMob.length();
            if (dist > 5) continue;
            const dot = toMob.clone().normalize().dot(ray);
            const minDot = dist < 2 ? 0.6 : 0.75;
            if (dot > minDot && dist < closestDist) { closest = mob; closestDist = dist; }
        }
        if (closest) {
            closest.health -= damage;
            closest.knockback(direction);
            closest.onHit(position);
            if (closest.health <= 0) {
                this.spawnDrops(closest, droppedItems);
                this.removeMob(this.mobs.indexOf(closest));
            }
            return { hit: true, mob: closest };
        }
        return { hit: false };
    }

    spawnDrops(mob, droppedItems) {
        if (!droppedItems) return;
        const drops = mob.getDrops();
        for (const drop of drops) {
            droppedItems.spawn(drop.id, drop.count, mob.position.x, mob.position.y + 0.5, mob.position.z);
        }
    }

    clear() {
        for (const mob of this.mobs) { this.scene.remove(mob.mesh); mob.dispose(); }
        this.mobs = [];
        for (const arrow of this.arrows) { this.scene.remove(arrow.mesh); arrow.mesh.geometry?.dispose(); arrow.mesh.material?.dispose(); }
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
        this.fuseTimer = 0;
        this.wanderDir = new THREE.Vector2(Math.random() - 0.5, Math.random() - 0.5).normalize();
        this.wanderTimer = 0;
        this.animTimer = 0;
        this.fleeTimer = 0;
        this.fleeDir = new THREE.Vector2(0, 0);
        this.hitFlashTimer = 0;
        this.homePosition = null; // for villagers - they stay near home

        const def = MOB_DEFS[type] || MOB_DEFS.pig;
        this.health = def.health;
        this.damage = def.damage;
        this.speed = def.speed;
        this.hostile = def.hostile;

        this.mesh = this.buildMesh();
        this.mesh.position.copy(this.position);
    }

    buildMesh() {
        const group = new THREE.Group();
        if (this.type === 'zombie') {
            this.buildHumanoid(group, 0x2a6e2a, 0x3a8a3a, 0x2244aa);
        } else if (this.type === 'skeleton') {
            this.buildSkeleton(group);
        } else if (this.type === 'creeper') {
            this.buildCreeper(group);
        } else if (this.type === 'spider') {
            this.buildSpider(group);
        } else if (this.type === 'pig') {
            this.buildQuadruped(group, 0xf0a0a0, 0xd08888, 0.6, 0.5, 0.9);
        } else if (this.type === 'cow') {
            this.buildQuadruped(group, 0x6b4226, 0xf0f0f0, 0.7, 0.6, 1.0);
        } else if (this.type === 'chicken') {
            this.buildChicken(group);
        } else if (this.type === 'villager') {
            this.buildVillager(group);
        }
        return group;
    }

    buildHumanoid(group, bodyColor, headColor, legColor) {
        const bodyGeo = new THREE.BoxGeometry(0.6, 1.0, 0.3);
        const body = new THREE.Mesh(bodyGeo, new THREE.MeshLambertMaterial({ color: bodyColor }));
        body.position.y = 1.0; group.add(body);
        const headGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
        const head = new THREE.Mesh(headGeo, new THREE.MeshLambertMaterial({ color: headColor }));
        head.position.y = 1.75; group.add(head);
        const eyeGeo = new THREE.BoxGeometry(0.1, 0.06, 0.05);
        const eyeMat = new THREE.MeshLambertMaterial({ color: 0x000000 });
        const eL = new THREE.Mesh(eyeGeo, eyeMat); eL.position.set(-0.1, 1.78, 0.26); group.add(eL);
        const eR = new THREE.Mesh(eyeGeo, eyeMat); eR.position.set(0.1, 1.78, 0.26); group.add(eR);
        const armGeo = new THREE.BoxGeometry(0.25, 0.7, 0.25);
        const armMat = new THREE.MeshLambertMaterial({ color: bodyColor });
        const aL = new THREE.Mesh(armGeo, armMat); aL.position.set(-0.425, 1.15, 0.3); aL.rotation.x = -Math.PI/4; group.add(aL);
        const aR = new THREE.Mesh(armGeo, armMat); aR.position.set(0.425, 1.15, 0.3); aR.rotation.x = -Math.PI/4; group.add(aR);
        const legGeo = new THREE.BoxGeometry(0.25, 0.7, 0.25);
        const legMat = new THREE.MeshLambertMaterial({ color: legColor });
        this.legL = new THREE.Mesh(legGeo, legMat); this.legL.position.set(-0.15, 0.35, 0); group.add(this.legL);
        this.legR = new THREE.Mesh(legGeo, legMat); this.legR.position.set(0.15, 0.35, 0); group.add(this.legR);
    }

    buildSkeleton(group) {
        const boneMat = new THREE.MeshLambertMaterial({ color: 0xd8d0c0 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.25), boneMat);
        body.position.y = 1.0; group.add(body);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshLambertMaterial({ color: 0xe8e0d0 }));
        head.position.y = 1.7; group.add(head);
        const sockMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
        const sL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), sockMat); sL.position.set(-0.12, 1.73, 0.26); group.add(sL);
        const sR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), sockMat); sR.position.set(0.12, 1.73, 0.26); group.add(sR);
        const armGeo = new THREE.BoxGeometry(0.15, 0.7, 0.15);
        const aL = new THREE.Mesh(armGeo, boneMat); aL.position.set(-0.35, 1.1, 0.15); aL.rotation.x = -0.3; group.add(aL);
        const aR = new THREE.Mesh(armGeo, boneMat); aR.position.set(0.35, 1.1, 0.15); aR.rotation.x = -0.3; group.add(aR);
        const legGeo = new THREE.BoxGeometry(0.15, 0.7, 0.15);
        this.legL = new THREE.Mesh(legGeo, boneMat); this.legL.position.set(-0.12, 0.35, 0); group.add(this.legL);
        this.legR = new THREE.Mesh(legGeo, boneMat); this.legR.position.set(0.12, 0.35, 0); group.add(this.legR);
    }

    buildCreeper(group) {
        const green = new THREE.MeshLambertMaterial({ color: 0x2ea02e });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.0, 0.4), green);
        body.position.y = 0.9; group.add(body);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), green);
        head.position.y = 1.65; group.add(head);
        // Face
        const faceMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
        const eL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), faceMat);
        eL.position.set(-0.1, 1.72, 0.26); group.add(eL);
        const eR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), faceMat);
        eR.position.set(0.1, 1.72, 0.26); group.add(eR);
        const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.2, 0.05), faceMat);
        mouth.position.set(0, 1.55, 0.26); group.add(mouth);
        // 4 legs
        const legGeo = new THREE.BoxGeometry(0.2, 0.4, 0.2);
        this.legL = new THREE.Mesh(legGeo, green); this.legL.position.set(-0.15, 0.2, 0.1); group.add(this.legL);
        this.legR = new THREE.Mesh(legGeo, green); this.legR.position.set(0.15, 0.2, 0.1); group.add(this.legR);
        const bl = new THREE.Mesh(legGeo, green); bl.position.set(-0.15, 0.2, -0.1); group.add(bl);
        const br = new THREE.Mesh(legGeo, green); br.position.set(0.15, 0.2, -0.1); group.add(br);
    }

    buildSpider(group) {
        const dark = new THREE.MeshLambertMaterial({ color: 0x3a2a2a });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.4, 0.5), dark);
        body.position.y = 0.4; group.add(body);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.35, 0.35), dark);
        head.position.set(0, 0.45, 0.35); group.add(head);
        const eyeMat = new THREE.MeshLambertMaterial({ color: 0xff0000, emissive: 0x880000, emissiveIntensity: 0.5 });
        const eL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.05), eyeMat);
        eL.position.set(-0.1, 0.5, 0.52); group.add(eL);
        const eR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.05), eyeMat);
        eR.position.set(0.1, 0.5, 0.52); group.add(eR);
        // Legs (simplified)
        const legGeo = new THREE.BoxGeometry(0.08, 0.3, 0.08);
        for (let side = -1; side <= 1; side += 2) {
            for (let i = 0; i < 4; i++) {
                const leg = new THREE.Mesh(legGeo, dark);
                leg.position.set(side * 0.5, 0.15, 0.2 - i * 0.15);
                leg.rotation.z = side * 0.5;
                group.add(leg);
            }
        }
        this.legL = null; this.legR = null;
    }

    buildQuadruped(group, bodyColor, spotColor, bw, bh, bl) {
        const bodyMat = new THREE.MeshLambertMaterial({ color: bodyColor });
        const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bl), bodyMat);
        body.position.y = bh / 2 + 0.35; group.add(body);
        const headMat = new THREE.MeshLambertMaterial({ color: bodyColor });
        const head = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.7, bh * 0.8, bh * 0.8), headMat);
        head.position.set(0, bh * 0.7 + 0.35, bl * 0.55); group.add(head);
        // Eyes
        const eyeMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
        const eL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.05), eyeMat);
        eL.position.set(-bw * 0.2, bh * 0.8 + 0.35, bl * 0.55 + bh * 0.4); group.add(eL);
        const eR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.05), eyeMat);
        eR.position.set(bw * 0.2, bh * 0.8 + 0.35, bl * 0.55 + bh * 0.4); group.add(eR);
        // Spots for cow
        if (this.type === 'cow') {
            const spotMat = new THREE.MeshLambertMaterial({ color: spotColor });
            const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.2, 0.01), spotMat);
            s1.position.set(0, bh / 2 + 0.4, bl * 0.45 + 0.01); group.add(s1);
            const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.01), spotMat);
            s2.position.set(-0.15, bh / 2 + 0.5, -bl * 0.3 + 0.01); group.add(s2);
        }
        // Snout for pig
        if (this.type === 'pig') {
            const snout = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.1), new THREE.MeshLambertMaterial({ color: spotColor }));
            snout.position.set(0, bh * 0.6 + 0.35, bl * 0.55 + bh * 0.5); group.add(snout);
        }
        // Legs
        const legGeo = new THREE.BoxGeometry(0.2, 0.35, 0.2);
        const legMat = new THREE.MeshLambertMaterial({ color: bodyColor });
        this.legL = new THREE.Mesh(legGeo, legMat); this.legL.position.set(-bw * 0.3, 0.175, bl * 0.3); group.add(this.legL);
        this.legR = new THREE.Mesh(legGeo, legMat); this.legR.position.set(bw * 0.3, 0.175, bl * 0.3); group.add(this.legR);
        const bLeg = new THREE.Mesh(legGeo, legMat); bLeg.position.set(-bw * 0.3, 0.175, -bl * 0.3); group.add(bLeg);
        const bReg = new THREE.Mesh(legGeo, legMat); bReg.position.set(bw * 0.3, 0.175, -bl * 0.3); group.add(bReg);
    }

    buildChicken(group) {
        const white = new THREE.MeshLambertMaterial({ color: 0xf0f0f0 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.45), white);
        body.position.y = 0.4; group.add(body);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), white);
        head.position.set(0, 0.65, 0.2); group.add(head);
        // Beak
        const beak = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.1), new THREE.MeshLambertMaterial({ color: 0xcc8800 }));
        beak.position.set(0, 0.6, 0.37); group.add(beak);
        // Wattle
        const wattle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.04), new THREE.MeshLambertMaterial({ color: 0xcc2222 }));
        wattle.position.set(0, 0.55, 0.33); group.add(wattle);
        // Eyes
        const eyeMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
        const eL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.03), eyeMat); eL.position.set(-0.08, 0.68, 0.32); group.add(eL);
        const eR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.03), eyeMat); eR.position.set(0.08, 0.68, 0.32); group.add(eR);
        // Legs
        const legGeo = new THREE.BoxGeometry(0.06, 0.25, 0.06);
        const legMat = new THREE.MeshLambertMaterial({ color: 0xcc8800 });
        this.legL = new THREE.Mesh(legGeo, legMat); this.legL.position.set(-0.08, 0.125, 0); group.add(this.legL);
        this.legR = new THREE.Mesh(legGeo, legMat); this.legR.position.set(0.08, 0.125, 0); group.add(this.legR);
    }

    buildVillager(group) {
        // Brown robe body
        const robeMat = new THREE.MeshLambertMaterial({ color: 0x8B6914 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.1, 0.35), robeMat);
        body.position.y = 0.95; group.add(body);
        // Head (skin color)
        const skinMat = new THREE.MeshLambertMaterial({ color: 0xc8a882 });
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), skinMat);
        head.position.y = 1.75; group.add(head);
        // Nose (big villager nose)
        const noseMat = new THREE.MeshLambertMaterial({ color: 0xb09070 });
        const nose = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.15), noseMat);
        nose.position.set(0, 1.68, 0.3); group.add(nose);
        // Eyes
        const eyeMat = new THREE.MeshLambertMaterial({ color: 0x2a5a2a });
        const eL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.05), eyeMat);
        eL.position.set(-0.1, 1.78, 0.26); group.add(eL);
        const eR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.05), eyeMat);
        eR.position.set(0.1, 1.78, 0.26); group.add(eR);
        // Eyebrows (unibrow)
        const browMat = new THREE.MeshLambertMaterial({ color: 0x3a2a1a });
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.05), browMat);
        brow.position.set(0, 1.84, 0.26); group.add(brow);
        // Arms (crossed, inside robe)
        const armGeo = new THREE.BoxGeometry(0.25, 0.6, 0.25);
        const aL = new THREE.Mesh(armGeo, robeMat);
        aL.position.set(-0.425, 0.95, 0.05); group.add(aL);
        const aR = new THREE.Mesh(armGeo, robeMat);
        aR.position.set(0.425, 0.95, 0.05); group.add(aR);
        // Legs (hidden under robe, brown)
        const legGeo = new THREE.BoxGeometry(0.25, 0.5, 0.25);
        const legMat = new THREE.MeshLambertMaterial({ color: 0x6b4e14 });
        this.legL = new THREE.Mesh(legGeo, legMat); this.legL.position.set(-0.15, 0.25, 0); group.add(this.legL);
        this.legR = new THREE.Mesh(legGeo, legMat); this.legR.position.set(0.15, 0.25, 0); group.add(this.legR);
    }

    getDrops() {
        switch (this.type) {
            case 'zombie': return [
                { id: ItemType.RAW_PORK, count: 1 },
                ...(Math.random() < 0.1 ? [{ id: ItemType.IRON_INGOT, count: 1 }] : []),
            ];
            case 'skeleton': return [
                { id: ItemType.BONE, count: 1 + (Math.random() < 0.5 ? 1 : 0) },
                { id: ItemType.ARROW, count: Math.ceil(Math.random() * 2) },
            ];
            case 'creeper': return [{ id: ItemType.GUNPOWDER, count: 1 + (Math.random() < 0.5 ? 1 : 0) }];
            case 'spider': return [{ id: ItemType.STRING, count: 1 + (Math.random() < 0.5 ? 1 : 0) }];
            case 'pig': return [{ id: ItemType.RAW_PORK, count: 1 + (Math.random() < 0.5 ? 1 : 0) }];
            case 'cow': return [
                { id: ItemType.RAW_BEEF, count: 1 + (Math.random() < 0.5 ? 1 : 0) },
                { id: ItemType.LEATHER, count: 1 },
            ];
            case 'chicken': return [
                { id: ItemType.RAW_CHICKEN, count: 1 },
                { id: ItemType.FEATHER, count: 1 + (Math.random() < 0.5 ? 1 : 0) },
            ];
            case 'villager': return [
                ...(Math.random() < 0.15 ? [{ id: ItemType.EMERALD, count: 1 }] : []),
            ];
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
            if (this.fleeDir.lengthSq() < 0.0001) this.fleeDir.set(Math.random()-0.5, Math.random()-0.5);
            this.fleeDir.normalize();
            this.fleeTimer = PASSIVE_FLEE_TIME;
            this.wanderTimer = 0;
        }
    }

    updateHitFlash(dt) {
        if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
        const t = this.hitFlashTimer > 0 ? 1 : 0;
        this.mesh.traverse(child => {
            if (!child.material) return;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            for (const mat of mats) {
                if (!mat || !mat.color) continue;
                if (!mat.userData.baseColor) mat.userData.baseColor = mat.color.clone();
                mat.color.copy(mat.userData.baseColor).lerp(new THREE.Color(0xff3030), t * 0.7);
            }
        });
    }

    update(dt, playerPos, playerDead, world) {
        this.animTimer += dt;
        this.updateHitFlash(dt);

        if (this.hostile && !playerDead) {
            const dx = playerPos.x - this.position.x;
            const dz = playerPos.z - this.position.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            if (dist < AGGRO_RANGE) {
                const dir = new THREE.Vector2(dx, dz).normalize();
                this.velocity.x = dir.x * this.speed;
                this.velocity.z = dir.y * this.speed;
                this.mesh.rotation.y = Math.atan2(dx, dz);
                if (this.onGround && this.isBlockedAhead(world, dx, dz)) {
                    this.velocity.y = 7; this.onGround = false;
                }
            } else this.wander(dt, world);
        } else {
            if (this.fleeTimer > 0) {
                this.fleeTimer = Math.max(0, this.fleeTimer - dt);
                this.velocity.x = this.fleeDir.x * this.speed * 1.8;
                this.velocity.z = this.fleeDir.y * this.speed * 1.8;
                this.mesh.rotation.y = Math.atan2(this.fleeDir.x, this.fleeDir.y);
                if (this.onGround && this.isBlockedAhead(world, this.fleeDir.x, this.fleeDir.y)) {
                    this.velocity.y = 6.5; this.onGround = false;
                }
            } else this.wander(dt, world);
        }

        // Physics
        this.velocity.y -= MOB_GRAVITY * dt;
        const newX = this.position.x + this.velocity.x * dt;
        if (!this.collidesAt(world, newX, this.position.y, this.position.z)) this.position.x = newX;
        else this.velocity.x = 0;
        const newZ = this.position.z + this.velocity.z * dt;
        if (!this.collidesAt(world, this.position.x, this.position.y, newZ)) this.position.z = newZ;
        else this.velocity.z = 0;
        const newY = this.position.y + this.velocity.y * dt;
        if (!this.collidesAt(world, this.position.x, newY, this.position.z)) { this.position.y = newY; this.onGround = false; }
        else { if (this.velocity.y < 0) this.onGround = true; this.velocity.y = 0; }

        // Leg animation
        if (this.legL && this.legR) {
            const walkSpeed = Math.sqrt(this.velocity.x ** 2 + this.velocity.z ** 2);
            if (walkSpeed > 0.3) {
                const swing = Math.sin(this.animTimer * 6) * 0.5;
                this.legL.rotation.x = swing; this.legR.rotation.x = -swing;
            } else { this.legL.rotation.x = 0; this.legR.rotation.x = 0; }
        }
        this.mesh.position.copy(this.position);
    }

    wander(dt, world) {
        this.wanderTimer += dt;
        if (this.wanderTimer > WANDER_CHANGE_TIME) {
            this.wanderTimer = 0;
            // Villagers with a home position bias toward home
            if (this.type === 'villager' && this.homePosition) {
                const toHomeX = this.homePosition.x - this.position.x;
                const toHomeZ = this.homePosition.z - this.position.z;
                const distHome = Math.sqrt(toHomeX * toHomeX + toHomeZ * toHomeZ);
                if (distHome > 15) {
                    // Too far - head toward home
                    this.wanderDir.set(toHomeX, toHomeZ).normalize();
                } else if (distHome > 8 && Math.random() < 0.6) {
                    // Bias toward home
                    this.wanderDir.set(
                        toHomeX + (Math.random() - 0.5) * distHome,
                        toHomeZ + (Math.random() - 0.5) * distHome
                    ).normalize();
                } else if (Math.random() < 0.5) {
                    this.wanderDir.set(Math.random()-0.5, Math.random()-0.5).normalize();
                } else {
                    this.wanderDir.set(0, 0);
                }
            } else {
                if (Math.random() < 0.5) this.wanderDir.set(Math.random()-0.5, Math.random()-0.5).normalize();
                else this.wanderDir.set(0, 0);
            }
        }
        this.velocity.x = this.wanderDir.x * this.speed * 0.4;
        this.velocity.z = this.wanderDir.y * this.speed * 0.4;
        if (this.wanderDir.length() > 0.1) this.mesh.rotation.y = Math.atan2(this.wanderDir.x, this.wanderDir.y);
    }

    isBlockedAhead(world, dx, dz) {
        const dir = new THREE.Vector2(dx, dz).normalize();
        const checkX = Math.floor(this.position.x + dir.x * 0.6);
        const checkY = Math.floor(this.position.y);
        const checkZ = Math.floor(this.position.z + dir.y * 0.6);
        return isSolid(world.getBlock(checkX, checkY, checkZ));
    }

    collidesAt(world, x, y, z) {
        const hw = 0.3;
        const height = (this.type === 'pig' || this.type === 'cow') ? 0.9 :
                       (this.type === 'chicken' || this.type === 'spider') ? 0.6 : 1.8;
        const minX = Math.floor(x - hw), maxX = Math.floor(x + hw);
        const minY = Math.floor(y), maxY = Math.floor(y + height);
        const minZ = Math.floor(z - hw), maxZ = Math.floor(z + hw);
        for (let by = minY; by <= maxY; by++) {
            for (let bz = minZ; bz <= maxZ; bz++) {
                for (let bx = minX; bx <= maxX; bx++) {
                    if (isSolid(world.getBlock(bx, by, bz))) return true;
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

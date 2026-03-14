import * as THREE from 'three';
import { TreeSpecies } from './trees.js';

const _raycaster = new THREE.Raycaster();
const _dir = new THREE.Vector3();
const _tmpV = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpQ = new THREE.Quaternion();

export class TreeChopManager {
    /**
     * @param {THREE.Scene} scene
     * @param {import('./NatureRenderer.js').NatureRenderer} natureRenderer
     * @param {{ onTreeFallStart?: Function, onToppledPiece?: Function, onTreeFallen?: Function }} options
     */
    constructor(scene, natureRenderer, options = {}) {
        this.scene = scene;
        this.nr = natureRenderer;
        this.onTreeFallStart = typeof options.onTreeFallStart === 'function' ? options.onTreeFallStart : null;
        this.onToppledPiece = typeof options.onToppledPiece === 'function' ? options.onToppledPiece : null;
        this.onTreeFallen = typeof options.onTreeFallen === 'function' ? options.onTreeFallen : null;

        /** @type {Map<THREE.Group, { chops:number, maxChops:number, scars:THREE.Mesh[] }>} */
        this.treeState = new Map();
        this.hitShake = new Map();
        /** @type {Array<{pivot:THREE.Group, treeGroup:THREE.Group, axis:THREE.Vector3, angle:number, targetAngle:number, angularVelocity:number, angularAcceleration:number, species:string, barkColor:number, trunkRadius:number, height:number, stumpLen:number, stumpBaseY:number, treeBaseY:number, fallDir:{x:number,y:number,z:number}}>} */
        this.fallingTrees = [];

        this.chopCooldown = 0;
        this.CHOP_INTERVAL = 0.35;
    }

    _maxChops(trunkRadius) {
        // Aligned with TreeWoodYield: small=4, medium=7, large=10
        if (trunkRadius < 0.15) return 4;
        if (trunkRadius < 0.30) return 7;
        return 10;
    }

    tryChop(camera, reach = 6) {
        if (this.chopCooldown > 0) return { hit: false };

        camera.getWorldDirection(_dir);
        _raycaster.set(camera.position, _dir);
        _raycaster.far = reach;

        const treeGroups = this._getVisibleTreeGroups();
        const meshes = [];
        for (const g of treeGroups) {
            g.traverse(child => {
                if (child.isMesh || child.isInstancedMesh) meshes.push(child);
            });
        }
        if (!meshes.length) return { hit: false };

        const hits = _raycaster.intersectObjects(meshes, false);
        if (!hits.length) return { hit: false };

        let treeGroup = null;
        let obj = hits[0].object;
        while (obj) {
            if (obj.isGroup && obj.userData && obj.userData.type === 'tree') {
                treeGroup = obj;
                break;
            }
            obj = obj.parent;
        }
        if (!treeGroup) return { hit: false };
        if (treeGroup.userData?.falling || treeGroup.userData?.fallen) return { hit: false };

        const hitPoint = hits[0].point;
        const trunkBase = treeGroup.position;
        const dx = hitPoint.x - trunkBase.x;
        const dz = hitPoint.z - trunkBase.z;
        const horizontalDist = Math.sqrt(dx * dx + dz * dz);
        const trunkR = treeGroup.userData.trunkRadius || 0.2;
        if (horizontalDist > trunkR * 4 + 0.3) return { hit: false };

        this.chopCooldown = this.CHOP_INTERVAL;
        this._startHitShake(treeGroup, trunkR);

        if (!this.treeState.has(treeGroup)) {
            this.treeState.set(treeGroup, {
                chops: 0,
                maxChops: this._maxChops(trunkR),
                scars: [],
            });
        }

        const state = this.treeState.get(treeGroup);
        state.chops++;
        this._addChipScar(treeGroup, hitPoint, trunkR, state);

        if (state.chops >= state.maxChops) {
            this._splitTreeAtCut(treeGroup, state, hitPoint);
            return { hit: true, felled: true, species: treeGroup.userData.species };
        }

        return { hit: true, felled: false, species: treeGroup.userData.species };
    }

    _addChipScar(treeGroup, hitPoint, trunkR, state) {
        const sp = TreeSpecies[treeGroup.userData.species];
        const barkColor = sp ? sp.bark : 0x6b4226;

        const innerColor = new THREE.Color(barkColor).multiplyScalar(1.35);
        innerColor.r = Math.min(1, innerColor.r + 0.18);
        innerColor.g = Math.min(1, innerColor.g + 0.12);
        innerColor.b = Math.min(1, innerColor.b + 0.04);

        const scarR = Math.max(0.08, trunkR * 0.45);
        const geo = new THREE.CircleGeometry(scarR, 12);
        const mat = new THREE.MeshStandardMaterial({
            color: innerColor,
            roughness: 0.95,
            metalness: 0,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
        });
        const scar = new THREE.Mesh(geo, mat);

        const localPos = treeGroup.worldToLocal(hitPoint.clone());
        const radial = _tmpV.set(localPos.x, 0, localPos.z);
        if (radial.lengthSq() < 1e-6) radial.set(1, 0, 0);
        radial.normalize();

        localPos.x = radial.x * trunkR * 0.83;
        localPos.z = radial.z * trunkR * 0.83;
        localPos.y = Math.max(0.35, Math.min(localPos.y, (treeGroup.userData.height || 4) * 0.62));
        localPos.y += (state.chops - 1) * 0.14;

        scar.position.copy(localPos);
        _tmpQ.setFromUnitVectors(_tmpV2.set(0, 0, 1), radial);
        scar.quaternion.copy(_tmpQ);
        scar.position.addScaledVector(radial, -Math.max(0.02, trunkR * 0.08));

        treeGroup.add(scar);
        state.scars.push(scar);
    }

    _startHitShake(treeGroup, trunkR) {
        this.hitShake.set(treeGroup, {
            elapsed: 0,
            duration: 0.22,
            amp: Math.min(0.06, 0.02 + trunkR * 0.08),
            phase: Math.random() * Math.PI * 2,
        });
    }

    _splitTreeAtCut(treeGroup, state, hitPoint) {
        const pos = treeGroup.position.clone();
        const species = treeGroup.userData.species;
        const sp = TreeSpecies[species];
        const trunkRadius = treeGroup.userData.trunkRadius || 0.2;
        const height = treeGroup.userData.height || 4;

        for (const scar of state.scars) {
            treeGroup.remove(scar);
            scar.geometry.dispose();
            scar.material.dispose();
        }
        this.treeState.delete(treeGroup);

        const hitDir = _tmpV.set(hitPoint.x - pos.x, 0, hitPoint.z - pos.z);
        if (hitDir.lengthSq() < 1e-6) hitDir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
        hitDir.normalize();

        // Fall direction is opposite to hit direction (tree falls away from player)
        const fallDir = hitDir.clone().negate();

        const axis = _tmpV2.set(0, 1, 0).cross(fallDir).normalize();
        const cutY = Math.max(pos.y + 0.35, Math.min(hitPoint.y, pos.y + height * 0.65));
        const stumpLen = Math.max(0.45, cutY - pos.y);
        const barkColor = sp ? sp.bark : 0x6b4226;

        // Remove from chunk mesh lists and colliders so NatureRenderer no longer tracks it
        this._removeTreeFromChunkMeshes(pos.x, pos.z, treeGroup);
        this._removeTreeColliderFromChunks(pos.x, pos.z);

        // Create a pivot group at the cut point; reparent the tree under it
        const pivot = new THREE.Group();
        pivot.position.set(pos.x, cutY, pos.z);
        this.scene.add(pivot);

        // Move tree from scene into pivot local space
        // Tree world pos = (pos.x, pos.y, pos.z) → pivot local = (0, pos.y - cutY, 0)
        this.scene.remove(treeGroup);
        treeGroup.position.set(0, pos.y - cutY, 0);
        pivot.add(treeGroup);

        // Mark so it can't be chopped again while falling
        treeGroup.userData.falling = true;

        // Add to falling animation queue
        this.fallingTrees.push({
            pivot,
            treeGroup,
            axis: new THREE.Vector3(axis.x, axis.y, axis.z),
            angle: 0,
            targetAngle: Math.PI / 2,
            angularVelocity: 0.15,
            angularAcceleration: 3.5,
            species,
            barkColor,
            trunkRadius,
            height,
            stumpLen,
            stumpBaseY: cutY - stumpLen,
            treeBaseY: pos.y,
            fallDir: { x: fallDir.x, y: 0, z: fallDir.z },
        });

        // Play creak sound
        if (this.onTreeFallStart) this.onTreeFallStart();

        // Spawn stump
        if (this.onToppledPiece) {
            this.onToppledPiece({
                x: pos.x,
                z: pos.z,
                stumpBaseY: cutY - stumpLen,
                barkColor,
                species,
                trunkRadius,
                stumpLen,
            });
        }
    }

    _removeTreeColliderFromChunks(wx, wz) {
        const CHUNK_SIZE = 16;
        const cx = Math.floor(wx / CHUNK_SIZE);
        const cz = Math.floor(wz / CHUNK_SIZE);

        for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
                const key = `${cx + dx},${cz + dz}`;
                const cd = this.nr.chunks.get(key);
                if (!cd) continue;

                for (let i = cd.treeColliders.length - 1; i >= 0; i--) {
                    const tc = cd.treeColliders[i];
                    const ddx = tc.x - wx;
                    const ddz = tc.z - wz;
                    if (ddx * ddx + ddz * ddz < 2) {
                        cd.treeColliders.splice(i, 1);
                        break;
                    }
                }
            }
        }
    }

    _removeTreeCompletely(treeGroup) {
        this.hitShake.delete(treeGroup);
        treeGroup.userData.falling = false;
        treeGroup.userData.fallen = false;
        this.scene.remove(treeGroup);

        const pos = treeGroup.position;
        this._removeTreeFromChunkMeshes(pos.x, pos.z, treeGroup);
    }

    _removeTreeFromChunkMeshes(wx, wz, treeGroup) {
        const CHUNK_SIZE = 16;
        const cx = Math.floor(wx / CHUNK_SIZE);
        const cz = Math.floor(wz / CHUNK_SIZE);

        for (let dx = -1; dx <= 1; dx++) {
            for (let dz = -1; dz <= 1; dz++) {
                const key = `${cx + dx},${cz + dz}`;
                const cd = this.nr.chunks.get(key);
                if (!cd) continue;
                const idx = cd.meshes.indexOf(treeGroup);
                if (idx !== -1) cd.meshes.splice(idx, 1);
            }
        }
    }

    _getVisibleTreeGroups() {
        const groups = [];
        for (const [, cd] of this.nr.chunks) {
            if (!cd.built) continue;
            for (const mesh of cd.meshes) {
                if (mesh.isGroup && mesh.userData && mesh.userData.type === 'tree') {
                    groups.push(mesh);
                }
            }
        }
        return groups;
    }

    update(dt) {
        if (this.chopCooldown > 0) {
            this.chopCooldown = Math.max(0, this.chopCooldown - dt);
        }

        // Animate hit shakes
        for (const [treeGroup, s] of this.hitShake.entries()) {
            if (!treeGroup.parent || treeGroup.userData.falling) {
                this.hitShake.delete(treeGroup);
                continue;
            }
            s.elapsed += dt;
            const p = s.elapsed / s.duration;
            if (p >= 1) {
                treeGroup.rotation.x = 0;
                treeGroup.rotation.z = 0;
                this.hitShake.delete(treeGroup);
                continue;
            }
            const damping = 1 - p;
            const wobble = Math.sin((p * 18 + s.phase) * Math.PI) * s.amp * damping;
            treeGroup.rotation.x = wobble * 0.6;
            treeGroup.rotation.z = wobble;
        }

        // Animate falling trees
        for (let i = this.fallingTrees.length - 1; i >= 0; i--) {
            const ft = this.fallingTrees[i];
            ft.angularVelocity += ft.angularAcceleration * dt;
            ft.angle += ft.angularVelocity * dt;

            if (ft.angle >= ft.targetAngle) {
                ft.angle = ft.targetAngle;
                ft.pivot.quaternion.setFromAxisAngle(ft.axis, ft.angle);

                // Tree has landed — fire callback with the pivot group
                if (this.onTreeFallen) {
                    this.onTreeFallen({
                        pivot: ft.pivot,
                        treeGroup: ft.treeGroup,
                        species: ft.species,
                        barkColor: ft.barkColor,
                        trunkRadius: ft.trunkRadius,
                        height: ft.height,
                        treeBaseY: ft.treeBaseY,
                        fallDir: ft.fallDir,
                    });
                }
                this.fallingTrees.splice(i, 1);
                continue;
            }

            ft.pivot.quaternion.setFromAxisAngle(ft.axis, ft.angle);
        }
    }
}

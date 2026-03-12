/**
 * Water system — flat water planes at sea level for lakes and oceans.
 * Semi-transparent animated water surface.
 */
import * as THREE from 'three';
import { NATURE_CHUNK_SIZE, SEA_LEVEL } from './core.js';

let _waterGeo = null;
function getWaterGeo() {
    if (!_waterGeo) {
        _waterGeo = new THREE.PlaneGeometry(
            NATURE_CHUNK_SIZE,
            NATURE_CHUNK_SIZE,
            32, 32
        );
        _waterGeo.rotateX(-Math.PI / 2);
    }
    return _waterGeo;
}

let _waterMat = null;
function getWaterMat() {
    if (!_waterMat) {
        _waterMat = new THREE.MeshPhongMaterial({
            color: 0x1a6a9a,
            transparent: true,
            opacity: 0.55,
            shininess: 90,
            specular: 0x555577,
            flatShading: false,
            side: THREE.DoubleSide,
            depthWrite: false,
        });
    }
    return _waterMat;
}

/**
 * Build a water plane for a chunk if any part is below sea level.
 * @param {number} cx chunk x
 * @param {number} cz chunk z
 * @param {Function} getMinHeight - (cx,cz) => minimum terrain height in chunk
 * @returns {THREE.Mesh | null}
 */
export function buildWater(cx, cz, getMinHeight) {
    const minH = getMinHeight(cx, cz);
    if (minH >= SEA_LEVEL) return null;

    const worldX = cx * NATURE_CHUNK_SIZE + NATURE_CHUNK_SIZE * 0.5;
    const worldZ = cz * NATURE_CHUNK_SIZE + NATURE_CHUNK_SIZE * 0.5;

    const mesh = new THREE.Mesh(getWaterGeo(), getWaterMat());
    mesh.position.set(worldX, SEA_LEVEL - 0.1, worldZ);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    mesh.name = `water_${cx}_${cz}`;
    return mesh;
}

/**
 * Animate water surfaces — gentle vertex offset wave.
 * Call once per frame. Mutates the shared geometry.
 * @param {number} time - elapsed seconds
 */
export function animateWater(time) {
    const geo = _waterGeo;
    if (!geo) return;
    const pos = geo.getAttribute('position');
    if (!pos) return;
    const arr = pos.array;
    for (let i = 0; i < arr.length; i += 3) {
        const x = arr[i], z = arr[i + 2];
        // Simple sine wave
        arr[i + 1] = Math.sin(x * 0.6 + time * 1.2) * 0.04
                    + Math.sin(z * 0.5 + time * 0.9 + 1.3) * 0.03;
    }
    pos.needsUpdate = true;
}

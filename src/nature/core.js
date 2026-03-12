/**
 * Core classes for the nature world system.
 * WorldObject — base class for every entity in the world (tree, rock, bush, etc.)
 * Part — links a group of rendered elements to their parent object
 * SeededRandom — deterministic random number generator
 */

// ─── Seeded deterministic RNG ────────────────────────────────────────────────
export class SeededRandom {
    constructor(seed) {
        this.seed = seed >>> 0 || 1;
        this._state = this.seed;
    }
    /** Returns a float in [0, 1) */
    next() {
        this._state = (this._state * 1664525 + 1013904223) >>> 0;
        return this._state / 4294967296;
    }
    /** Returns a float in [min, max) */
    range(min, max) { return min + this.next() * (max - min); }
    /** Returns an integer in [min, max] inclusive */
    int(min, max) { return Math.floor(this.range(min, max + 1)); }
    /** Pick a random element from an array */
    pick(arr) { return arr[this.int(0, arr.length - 1)]; }
    /** Returns true with the given probability (0-1) */
    chance(p) { return this.next() < p; }
    /** Gaussian-ish distribution via Box-Muller */
    gaussian(mean = 0, stddev = 1) {
        const u1 = this.next() || 0.0001;
        const u2 = this.next();
        return mean + stddev * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    }
    /** Fork a child RNG with a derived seed */
    fork(offset = 0) {
        return new SeededRandom(this.seed ^ (offset * 2654435761 >>> 0));
    }
}

// ─── Part — a renderable piece that belongs to a WorldObject ─────────────────
// Parts track which 3D meshes represent a single logical entity.
// Later, when we implement interactions (pick up, break, burn), the Part linkage
// lets us affect all meshes of an object at once.
let nextPartGroupId = 1;

export class Part {
    constructor(object, tag, mesh) {
        this.object = object;     // parent WorldObject
        this.tag = tag;           // e.g. 'trunk', 'branch', 'leaf', 'root'
        this.mesh = mesh;         // Three.js Mesh / InstancedMesh
        this.groupId = object ? object.groupId : 0;
    }
}

// ─── WorldObject — base class for every natural entity ───────────────────────
// Subclasses: Tree, Rock, Bush, Flower, GrassPatch, etc.
// Each instance has randomized attributes and tracks its rendered Parts.
export class WorldObject {
    /**
     * @param {string}       type     — 'tree', 'rock', 'bush', 'flower', 'grass'
     * @param {string}       species  — e.g. 'oak', 'pine', 'granite_boulder'
     * @param {number}       x        — world x
     * @param {number}       y        — world y (base)
     * @param {number}       z        — world z
     * @param {SeededRandom}  rng     — seeded RNG for deterministic attributes
     */
    constructor(type, species, x, y, z, rng) {
        this.type = type;
        this.species = species;
        this.x = x;
        this.y = y;
        this.z = z;
        this.groupId = nextPartGroupId++;
        this.parts = [];          // Part[]
        this.disposed = false;

        // Bounding sphere radius (set by subclass builders)
        this.boundRadius = 1;
    }

    /** Register a Part mesh under this object */
    addPart(tag, mesh) {
        const part = new Part(this, tag, mesh);
        this.parts.push(part);
        return part;
    }

    /** Remove all meshes from the scene */
    dispose(scene) {
        for (const part of this.parts) {
            if (part.mesh) {
                scene.remove(part.mesh);
                if (part.mesh.geometry) part.mesh.geometry.dispose();
                if (part.mesh.material) {
                    if (Array.isArray(part.mesh.material)) part.mesh.material.forEach(m => m.dispose());
                    else part.mesh.material.dispose();
                }
            }
        }
        this.parts.length = 0;
        this.disposed = true;
    }
}

// ─── Constants ───────────────────────────────────────────────────────────────
export const NATURE_CHUNK_SIZE = 16;       // same as Minecraft chunk
export const TERRAIN_RESOLUTION = 48;      // vertices per side of terrain mesh
export const SEA_LEVEL = 38;               // matches existing world
export const NATURE_RENDER_DISTANCE = 6;   // chunks in each direction


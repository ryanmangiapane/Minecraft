/**
 * Inventory — manages player items across hotbar and backpack,
 * plus a Fortnite-style numeric resource system.
 *
 * Slots: 9 hotbar + 27 backpack = 36 total (holds tools, armor, food, special items).
 * Resources: numeric quantities gathered from the world (wood, stone, iron, etc.).
 */
import { getItemName, getItemColor, isPlaceable, isArmor, getArmorSlot, ArmorData } from './blocks.js';
import { ResourceType, ResourceData } from './resources.js';

export const HOTBAR_SIZE = 9;
export const BACKPACK_SIZE = 27;
export const TOTAL_SLOTS = HOTBAR_SIZE + BACKPACK_SIZE;
export const ARMOR_SLOTS = 4; // helmet, chestplate, leggings, boots

/**
 * An inventory slot: { id: number, count: number } or null.
 */
export class Inventory {
    constructor() {
        /** @type {(null|{id:number, count:number})[]} */
        this.slots = new Array(TOTAL_SLOTS).fill(null);
        this.selectedSlot = 0; // hotbar index 0-8
        this.maxStack = 64;

        /** Armor: [helmet, chestplate, leggings, boots] */
        this.armor = new Array(ARMOR_SLOTS).fill(null);

        /** XP system */
        this.xp = 0;
        this.level = 0;

        /**
         * Numeric resources — Fortnite-style counters.
         * @type {Object<string, number>}
         */
        this.resources = {};
        // Initialise all resource types to 0
        for (const key of Object.values(ResourceType)) {
            this.resources[key] = 0;
        }

        /** Pending resource gain popup queue: [{resource, amount, time}] */
        this.resourceGainQueue = [];

        // Callbacks
        this.onChange = null;
        this.onResourceChange = null;
    }

    /* ═══════════ Resource methods ═══════════ */

    /** Add a numeric resource. Returns the new total. */
    addResource(type, amount = 1) {
        if (amount <= 0) return this.resources[type] || 0;
        this.resources[type] = (this.resources[type] || 0) + amount;
        this.resourceGainQueue.push({ resource: type, amount, time: performance.now() });
        if (this.onResourceChange) this.onResourceChange(type, amount);
        this._notify();
        return this.resources[type];
    }

    /** Remove a numeric resource. Returns true if enough was available. */
    removeResource(type, amount = 1) {
        if ((this.resources[type] || 0) < amount) return false;
        this.resources[type] -= amount;
        if (this.onResourceChange) this.onResourceChange(type, -amount);
        this._notify();
        return true;
    }

    /** Get current amount of a resource. */
    getResource(type) {
        return this.resources[type] || 0;
    }

    /** Check if player has enough of multiple resources.
     *  @param {Object<string, number>} cost — e.g. { wood: 10, stone: 5 }
     */
    hasResources(cost) {
        for (const [res, amount] of Object.entries(cost)) {
            if ((this.resources[res] || 0) < amount) return false;
        }
        return true;
    }

    /** Consume multiple resources at once. Returns true on success. */
    consumeResources(cost) {
        if (!this.hasResources(cost)) return false;
        for (const [res, amount] of Object.entries(cost)) {
            this.resources[res] -= amount;
        }
        this._notify();
        return true;
    }

    /** Get the item in the currently selected hotbar slot */
    getHeldItem() {
        return this.slots[this.selectedSlot];
    }

    /** Get the id of the currently held item, or 0 for empty */
    getHeldId() {
        const item = this.getHeldItem();
        return item ? item.id : 0;
    }

    /**
     * Add an item to inventory. Returns the number that couldn't fit.
     * @param {number} id
     * @param {number} count
     * @param {object|null} meta - optional metadata (e.g. { species, barkColor } for trees)
     */
    addItem(id, count = 1, meta = null) {
        let remaining = count;

        // First pass: stack into existing slots with the same id AND matching meta
        for (let i = 0; i < TOTAL_SLOTS && remaining > 0; i++) {
            const slot = this.slots[i];
            if (slot && slot.id === id && slot.count < this.maxStack && this._metaMatch(slot.meta, meta)) {
                const canAdd = Math.min(remaining, this.maxStack - slot.count);
                slot.count += canAdd;
                remaining -= canAdd;
            }
        }

        // Second pass: fill empty slots
        for (let i = 0; i < TOTAL_SLOTS && remaining > 0; i++) {
            if (!this.slots[i]) {
                const canAdd = Math.min(remaining, this.maxStack);
                const slot = { id, count: canAdd };
                if (meta) slot.meta = meta;
                this.slots[i] = slot;
                remaining -= canAdd;
            }
        }

        this._notify();
        return remaining;
    }

    /** Compare two meta objects for stacking compatibility */
    _metaMatch(a, b) {
        if (!a && !b) return true;
        if (!a || !b) return false;
        // For trees/logs: match by species
        if (a.species !== undefined || b.species !== undefined) return a.species === b.species;
        return JSON.stringify(a) === JSON.stringify(b);
    }

    /**
     * Remove count of item from inventory. Returns true if successful.
     */
    removeItem(id, count = 1) {
        // Check if we have enough
        let total = 0;
        for (const slot of this.slots) {
            if (slot && slot.id === id) total += slot.count;
        }
        if (total < count) return false;

        let remaining = count;
        for (let i = 0; i < TOTAL_SLOTS && remaining > 0; i++) {
            const slot = this.slots[i];
            if (slot && slot.id === id) {
                const take = Math.min(remaining, slot.count);
                slot.count -= take;
                remaining -= take;
                if (slot.count <= 0) this.slots[i] = null;
            }
        }

        this._notify();
        return true;
    }

    /**
     * Count how many of a given item we have.
     */
    countItem(id) {
        let total = 0;
        for (const slot of this.slots) {
            if (slot && slot.id === id) total += slot.count;
        }
        return total;
    }

    /**
     * Check if we have at least `count` of `id`.
     */
    hasItem(id, count = 1) {
        return this.countItem(id) >= count;
    }

    /**
     * Take up to `count` of item `id` from inventory. Returns how many were actually taken.
     */
    takeItem(id, count = 1) {
        const available = this.countItem(id);
        const toTake = Math.min(count, available);
        if (toTake <= 0) return 0;
        let remaining = toTake;
        for (let i = 0; i < TOTAL_SLOTS && remaining > 0; i++) {
            const slot = this.slots[i];
            if (slot && slot.id === id) {
                const take = Math.min(remaining, slot.count);
                slot.count -= take;
                remaining -= take;
                if (slot.count <= 0) this.slots[i] = null;
            }
        }
        this._notify();
        return toTake;
    }

    /**
     * Use one item from the selected hotbar slot (e.g., placing a block).
     * Returns the id that was used, or 0 if empty.
     */
    useHeldItem() {
        const slot = this.slots[this.selectedSlot];
        if (!slot) return 0;
        const id = slot.id;
        slot.count--;
        if (slot.count <= 0) this.slots[this.selectedSlot] = null;
        this._notify();
        return id;
    }

    setHeldItemId(id) {
        const slot = this.slots[this.selectedSlot];
        if (!slot) return false;
        slot.id = id;
        this._notify();
        return true;
    }

    /**
     * Swap two slots (for drag-and-drop in inventory UI).
     */
    swapSlots(a, b) {
        [this.slots[a], this.slots[b]] = [this.slots[b], this.slots[a]];
        this._notify();
    }

    /**
     * Move item from one slot to another, optionally splitting.
     */
    moveSlot(from, to) {
        const src = this.slots[from];
        const dst = this.slots[to];

        if (!src) return;

        if (!dst) {
            this.slots[to] = src;
            this.slots[from] = null;
        } else if (dst.id === src.id && this._metaMatch(dst.meta, src.meta) && dst.count < this.maxStack) {
            const canAdd = Math.min(src.count, this.maxStack - dst.count);
            dst.count += canAdd;
            src.count -= canAdd;
            if (src.count <= 0) this.slots[from] = null;
        } else {
            // Swap
            this.slots[from] = dst;
            this.slots[to] = src;
        }

        this._notify();
    }

    _notify() {
        if (this.onChange) this.onChange();
    }

    /**
     * Equip armor from a slot index, or directly from an item.
     * Returns the previously equipped item (or null).
     */
    equipArmor(itemId) {
        if (!isArmor(itemId)) return null;
        const slotIdx = getArmorSlot(itemId); // 0=helmet, 1=chest, 2=legs, 3=boots
        if (slotIdx === -1) return null;
        const prev = this.armor[slotIdx];
        this.armor[slotIdx] = { id: itemId, count: 1 };
        this._notify();
        return prev;
    }

    /**
     * Unequip armor from a slot. Returns the item or null.
     */
    unequipArmor(slotIdx) {
        const item = this.armor[slotIdx];
        this.armor[slotIdx] = null;
        this._notify();
        return item;
    }

    /**
     * Get total armor defense points.
     */
    getArmorDefense() {
        let total = 0;
        for (const slot of this.armor) {
            if (slot && ArmorData[slot.id]) {
                total += ArmorData[slot.id].defense;
            }
        }
        return total;
    }

    /**
     * Add XP and recalculate level.
     */
    addXP(amount) {
        this.xp += amount;
        // Simple leveling: each level requires level*7+7 xp
        while (this.xp >= this.xpForNextLevel()) {
            this.xp -= this.xpForNextLevel();
            this.level++;
        }
        this._notify();
    }

    xpForNextLevel() {
        return this.level * 7 + 7;
    }

    xpProgress() {
        const needed = this.xpForNextLevel();
        return needed > 0 ? this.xp / needed : 0;
    }
}

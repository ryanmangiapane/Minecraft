/**
 * Inventory — manages player items across hotbar and backpack.
 * 9 hotbar slots + 27 backpack slots = 36 total (like Minecraft).
 */
import { getItemName, getItemColor, isPlaceable } from './blocks.js';

export const HOTBAR_SIZE = 9;
export const BACKPACK_SIZE = 27;
export const TOTAL_SLOTS = HOTBAR_SIZE + BACKPACK_SIZE;

/**
 * An inventory slot: { id: number, count: number } or null.
 */
export class Inventory {
    constructor() {
        /** @type {(null|{id:number, count:number})[]} */
        this.slots = new Array(TOTAL_SLOTS).fill(null);
        this.selectedSlot = 0; // hotbar index 0-8
        this.maxStack = 64;

        // Callbacks
        this.onChange = null;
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
     */
    addItem(id, count = 1) {
        let remaining = count;

        // First pass: stack into existing slots with the same id
        for (let i = 0; i < TOTAL_SLOTS && remaining > 0; i++) {
            const slot = this.slots[i];
            if (slot && slot.id === id && slot.count < this.maxStack) {
                const canAdd = Math.min(remaining, this.maxStack - slot.count);
                slot.count += canAdd;
                remaining -= canAdd;
            }
        }

        // Second pass: fill empty slots
        for (let i = 0; i < TOTAL_SLOTS && remaining > 0; i++) {
            if (!this.slots[i]) {
                const canAdd = Math.min(remaining, this.maxStack);
                this.slots[i] = { id, count: canAdd };
                remaining -= canAdd;
            }
        }

        this._notify();
        return remaining;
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
        } else if (dst.id === src.id && dst.count < this.maxStack) {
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
}

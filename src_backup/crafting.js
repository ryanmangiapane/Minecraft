/**
 * Crafting system — recipes, 2x2 (inventory) and 3x3 (crafting table) grids.
 */
import { BlockType, ItemType } from './blocks.js';

/**
 * A recipe: { pattern, result }
 * pattern: 2D array of item ids (0 = empty). Rows can vary in length.
 * result: { id, count }
 * shapeless: if true, order doesn't matter (just need the ingredients)
 */
export const RECIPES = [
    // ——— Basic ———
    {
        name: 'Planks',
        pattern: [[BlockType.WOOD]],
        result: { id: BlockType.PLANKS, count: 4 },
    },
    {
        name: 'Sticks',
        pattern: [
            [BlockType.PLANKS],
            [BlockType.PLANKS],
        ],
        result: { id: ItemType.STICK, count: 4 },
    },
    {
        name: 'Torch',
        pattern: [
            [ItemType.COAL],
            [ItemType.STICK],
        ],
        result: { id: BlockType.TORCH, count: 4 },
    },
    {
        name: 'Crafting Table',
        pattern: [
            [BlockType.PLANKS, BlockType.PLANKS],
            [BlockType.PLANKS, BlockType.PLANKS],
        ],
        result: { id: BlockType.CRAFTING_TABLE, count: 1 },
    },

    // ——— Tools ———
    {
        name: 'Wooden Pickaxe',
        pattern: [
            [BlockType.PLANKS, BlockType.PLANKS, BlockType.PLANKS],
            [0, ItemType.STICK, 0],
            [0, ItemType.STICK, 0],
        ],
        result: { id: ItemType.WOODEN_PICKAXE, count: 1 },
    },
    {
        name: 'Stone Pickaxe',
        pattern: [
            [BlockType.COBBLESTONE, BlockType.COBBLESTONE, BlockType.COBBLESTONE],
            [0, ItemType.STICK, 0],
            [0, ItemType.STICK, 0],
        ],
        result: { id: ItemType.STONE_PICKAXE, count: 1 },
    },
    {
        name: 'Wooden Sword',
        pattern: [
            [BlockType.PLANKS],
            [BlockType.PLANKS],
            [ItemType.STICK],
        ],
        result: { id: ItemType.WOODEN_SWORD, count: 1 },
    },
    {
        name: 'Stone Sword',
        pattern: [
            [BlockType.COBBLESTONE],
            [BlockType.COBBLESTONE],
            [ItemType.STICK],
        ],
        result: { id: ItemType.STONE_SWORD, count: 1 },
    },
    {
        name: 'Wooden Axe',
        pattern: [
            [BlockType.PLANKS, BlockType.PLANKS],
            [BlockType.PLANKS, ItemType.STICK],
            [0, ItemType.STICK],
        ],
        result: { id: ItemType.WOODEN_AXE, count: 1 },
    },
    {
        name: 'Stone Axe',
        pattern: [
            [BlockType.COBBLESTONE, BlockType.COBBLESTONE],
            [BlockType.COBBLESTONE, ItemType.STICK],
            [0, ItemType.STICK],
        ],
        result: { id: ItemType.STONE_AXE, count: 1 },
    },
    {
        name: 'Iron Pickaxe',
        pattern: [
            [ItemType.IRON_INGOT, ItemType.IRON_INGOT, ItemType.IRON_INGOT],
            [0, ItemType.STICK, 0],
            [0, ItemType.STICK, 0],
        ],
        result: { id: ItemType.IRON_PICKAXE, count: 1 },
    },
    {
        name: 'Iron Axe',
        pattern: [
            [ItemType.IRON_INGOT, ItemType.IRON_INGOT],
            [ItemType.IRON_INGOT, ItemType.STICK],
            [0, ItemType.STICK],
        ],
        result: { id: ItemType.IRON_AXE, count: 1 },
    },
    {
        name: 'Iron Sword',
        pattern: [
            [ItemType.IRON_INGOT],
            [ItemType.IRON_INGOT],
            [ItemType.STICK],
        ],
        result: { id: ItemType.IRON_SWORD, count: 1 },
    },
    {
        name: 'Stone Shovel',
        pattern: [
            [BlockType.COBBLESTONE],
            [ItemType.STICK],
            [ItemType.STICK],
        ],
        result: { id: ItemType.STONE_SHOVEL, count: 1 },
    },
    {
        name: 'Wooden Shovel',
        pattern: [
            [BlockType.PLANKS],
            [ItemType.STICK],
            [ItemType.STICK],
        ],
        result: { id: ItemType.WOODEN_SHOVEL, count: 1 },
    },

    // ——— Building Blocks ———
    {
        name: 'Sandstone',
        pattern: [
            [BlockType.SAND, BlockType.SAND],
            [BlockType.SAND, BlockType.SAND],
        ],
        result: { id: BlockType.SANDSTONE, count: 1 },
    },
    {
        name: 'Furnace',
        pattern: [
            [BlockType.COBBLESTONE, BlockType.COBBLESTONE, BlockType.COBBLESTONE],
            [BlockType.COBBLESTONE, 0, BlockType.COBBLESTONE],
            [BlockType.COBBLESTONE, BlockType.COBBLESTONE, BlockType.COBBLESTONE],
        ],
        result: { id: BlockType.FURNACE, count: 1 },
    },
    {
        name: 'Chest',
        pattern: [
            [BlockType.PLANKS, BlockType.PLANKS, BlockType.PLANKS],
            [BlockType.PLANKS, 0, BlockType.PLANKS],
            [BlockType.PLANKS, BlockType.PLANKS, BlockType.PLANKS],
        ],
        result: { id: BlockType.CHEST, count: 1 },
    },
    {
        name: 'Glass (from sand + coal)',
        shapeless: true,
        ingredients: [
            { id: BlockType.SAND, count: 1 },
            { id: ItemType.COAL, count: 1 },
        ],
        result: { id: BlockType.GLASS, count: 1 },
    },
    {
        name: 'Brick (from sand + cobblestone)',
        pattern: [
            [BlockType.COBBLESTONE, BlockType.SAND],
            [BlockType.SAND, BlockType.COBBLESTONE],
        ],
        result: { id: BlockType.BRICK, count: 4 },
    },
    {
        name: 'Bookshelf',
        pattern: [
            [BlockType.PLANKS, BlockType.PLANKS, BlockType.PLANKS],
            [BlockType.PLANKS, BlockType.PLANKS, BlockType.PLANKS],
            [BlockType.PLANKS, BlockType.PLANKS, BlockType.PLANKS],
        ],
        result: { id: BlockType.BOOKSHELF, count: 1 },
    },

    // ——— Bed ———
    {
        name: 'Bed',
        pattern: [
            [BlockType.PLANKS, BlockType.PLANKS, BlockType.PLANKS],
            [BlockType.WOOD, BlockType.WOOD, BlockType.WOOD],
        ],
        result: { id: BlockType.BED, count: 1 },
    },
];

/**
 * CraftingGrid — manages a crafting grid (2x2 or 3x3).
 */
export class CraftingGrid {
    constructor(size = 3) {
        this.size = size; // 2 or 3
        /** @type {(null|{id:number, count:number})[]} */
        this.slots = new Array(size * size).fill(null);
    }

    clear() {
        this.slots.fill(null);
    }

    getSlot(row, col) {
        return this.slots[row * this.size + col];
    }

    setSlot(row, col, item) {
        this.slots[row * this.size + col] = item;
    }

    /** Set a slot by flat index */
    setSlotByIndex(idx, item) {
        this.slots[idx] = item;
    }

    getSlotByIndex(idx) {
        return this.slots[idx];
    }

    /**
     * Find the bounding box of non-empty cells in the grid.
     * Returns { minRow, maxRow, minCol, maxCol } or null if empty.
     */
    getBounds() {
        let minR = this.size, maxR = -1, minC = this.size, maxC = -1;
        for (let r = 0; r < this.size; r++) {
            for (let c = 0; c < this.size; c++) {
                if (this.getSlot(r, c)) {
                    minR = Math.min(minR, r);
                    maxR = Math.max(maxR, r);
                    minC = Math.min(minC, c);
                    maxC = Math.max(maxC, c);
                }
            }
        }
        if (maxR === -1) return null;
        return { minRow: minR, maxRow: maxR, minCol: minC, maxCol: maxC };
    }

    /**
     * Try to match the current grid against all recipes.
     * Returns { recipe, result } or null.
     */
    findMatch() {
        for (const recipe of RECIPES) {
            if (recipe.shapeless) {
                if (this.matchShapeless(recipe)) return recipe;
            } else {
                if (this.matchShaped(recipe)) return recipe;
            }
        }
        return null;
    }

    matchShaped(recipe) {
        const pattern = recipe.pattern;
        const pH = pattern.length;
        const pW = Math.max(...pattern.map(r => r.length));

        // Check pattern fits in our grid
        if (pH > this.size || pW > this.size) return false;

        const bounds = this.getBounds();
        if (!bounds) return false; // grid is empty

        const gridH = bounds.maxRow - bounds.minRow + 1;
        const gridW = bounds.maxCol - bounds.minCol + 1;

        if (gridH !== pH || gridW !== pW) return false;

        for (let r = 0; r < pH; r++) {
            for (let c = 0; c < pW; c++) {
                const expected = (pattern[r] && pattern[r][c]) ? pattern[r][c] : 0;
                const slot = this.getSlot(bounds.minRow + r, bounds.minCol + c);
                const actual = slot ? slot.id : 0;
                if (expected !== actual) return false;
            }
        }

        return true;
    }

    matchShapeless(recipe) {
        if (!recipe.ingredients) return false;

        // Collect all items in the grid
        const gridItems = {};
        for (const slot of this.slots) {
            if (slot) {
                gridItems[slot.id] = (gridItems[slot.id] || 0) + slot.count;
            }
        }

        // Check all ingredients are present
        const needed = {};
        for (const ing of recipe.ingredients) {
            needed[ing.id] = (needed[ing.id] || 0) + ing.count;
        }

        // Check exact match
        const gridKeys = Object.keys(gridItems).map(Number);
        const neededKeys = Object.keys(needed).map(Number);

        if (gridKeys.length !== neededKeys.length) return false;

        for (const key of neededKeys) {
            if ((gridItems[key] || 0) < needed[key]) return false;
        }
        for (const key of gridKeys) {
            if (!needed[key]) return false;
        }

        return true;
    }

    /**
     * Consume one craft — decrement each slot by 1.
     * Returns items that should be returned to inventory (e.g., nothing typically).
     */
    consumeCraft() {
        for (let i = 0; i < this.slots.length; i++) {
            const slot = this.slots[i];
            if (slot) {
                slot.count--;
                if (slot.count <= 0) this.slots[i] = null;
            }
        }
    }
}

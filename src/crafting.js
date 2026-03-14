/**
 * Crafting system - recipes, 2x2 (inventory) and 3x3 (crafting table) grids.
 * EXPANDED with diamond/gold tools, armor, new blocks, and more.
 */
import { BlockType, ItemType } from './blocks.js';

export const RECIPES = [
    // ---- Basic ----
    { name: 'Oak Plank Block', pattern: [[BlockType.WOOD]], result: { id: BlockType.PLANKS, count: 4 } },
    { name: 'Birch Plank Block', pattern: [[BlockType.BIRCH_WOOD]], result: { id: BlockType.BIRCH_PLANKS, count: 4 } },
    { name: 'Spruce Plank Block', pattern: [[BlockType.SPRUCE_WOOD]], result: { id: BlockType.SPRUCE_PLANKS, count: 4 } },
    { name: 'Sticks', pattern: [[BlockType.PLANKS],[BlockType.PLANKS]], result: { id: ItemType.STICK, count: 4 } },
    { name: 'Sticks (Birch)', pattern: [[BlockType.BIRCH_PLANKS],[BlockType.BIRCH_PLANKS]], result: { id: ItemType.STICK, count: 4 } },
    { name: 'Sticks (Spruce)', pattern: [[BlockType.SPRUCE_PLANKS],[BlockType.SPRUCE_PLANKS]], result: { id: ItemType.STICK, count: 4 } },
    { name: 'Torch', pattern: [[ItemType.COAL],[ItemType.STICK]], result: { id: BlockType.TORCH, count: 4 } },
    { name: 'Crafting Table', pattern: [[BlockType.PLANKS,BlockType.PLANKS],[BlockType.PLANKS,BlockType.PLANKS]], result: { id: BlockType.CRAFTING_TABLE, count: 1 } },

    // ---- Wooden Tools ----
    { name: 'Wooden Pickaxe', pattern: [[BlockType.PLANKS,BlockType.PLANKS,BlockType.PLANKS],[0,ItemType.STICK,0],[0,ItemType.STICK,0]], result: { id: ItemType.WOODEN_PICKAXE, count: 1 } },
    { name: 'Wooden Axe', pattern: [[BlockType.PLANKS,BlockType.PLANKS],[BlockType.PLANKS,ItemType.STICK],[0,ItemType.STICK]], result: { id: ItemType.WOODEN_AXE, count: 1 } },
    { name: 'Wooden Sword', pattern: [[BlockType.PLANKS],[BlockType.PLANKS],[ItemType.STICK]], result: { id: ItemType.WOODEN_SWORD, count: 1 } },
    { name: 'Wooden Shovel', pattern: [[BlockType.PLANKS],[ItemType.STICK],[ItemType.STICK]], result: { id: ItemType.WOODEN_SHOVEL, count: 1 } },

    // ---- Stone Tools ----
    { name: 'Stone Pickaxe', pattern: [[BlockType.COBBLESTONE,BlockType.COBBLESTONE,BlockType.COBBLESTONE],[0,ItemType.STICK,0],[0,ItemType.STICK,0]], result: { id: ItemType.STONE_PICKAXE, count: 1 } },
    { name: 'Stone Axe', pattern: [[BlockType.COBBLESTONE,BlockType.COBBLESTONE],[BlockType.COBBLESTONE,ItemType.STICK],[0,ItemType.STICK]], result: { id: ItemType.STONE_AXE, count: 1 } },
    { name: 'Stone Sword', pattern: [[BlockType.COBBLESTONE],[BlockType.COBBLESTONE],[ItemType.STICK]], result: { id: ItemType.STONE_SWORD, count: 1 } },
    { name: 'Stone Shovel', pattern: [[BlockType.COBBLESTONE],[ItemType.STICK],[ItemType.STICK]], result: { id: ItemType.STONE_SHOVEL, count: 1 } },

    // ---- Iron Tools ----
    { name: 'Iron Pickaxe', pattern: [[ItemType.IRON_INGOT,ItemType.IRON_INGOT,ItemType.IRON_INGOT],[0,ItemType.STICK,0],[0,ItemType.STICK,0]], result: { id: ItemType.IRON_PICKAXE, count: 1 } },
    { name: 'Iron Axe', pattern: [[ItemType.IRON_INGOT,ItemType.IRON_INGOT],[ItemType.IRON_INGOT,ItemType.STICK],[0,ItemType.STICK]], result: { id: ItemType.IRON_AXE, count: 1 } },
    { name: 'Iron Sword', pattern: [[ItemType.IRON_INGOT],[ItemType.IRON_INGOT],[ItemType.STICK]], result: { id: ItemType.IRON_SWORD, count: 1 } },
    { name: 'Iron Shovel', pattern: [[ItemType.IRON_INGOT],[ItemType.STICK],[ItemType.STICK]], result: { id: ItemType.IRON_SHOVEL, count: 1 } },

    // ---- Diamond Tools ----
    { name: 'Diamond Pickaxe', pattern: [[ItemType.DIAMOND,ItemType.DIAMOND,ItemType.DIAMOND],[0,ItemType.STICK,0],[0,ItemType.STICK,0]], result: { id: ItemType.DIAMOND_PICKAXE, count: 1 } },
    { name: 'Diamond Axe', pattern: [[ItemType.DIAMOND,ItemType.DIAMOND],[ItemType.DIAMOND,ItemType.STICK],[0,ItemType.STICK]], result: { id: ItemType.DIAMOND_AXE, count: 1 } },
    { name: 'Diamond Sword', pattern: [[ItemType.DIAMOND],[ItemType.DIAMOND],[ItemType.STICK]], result: { id: ItemType.DIAMOND_SWORD, count: 1 } },
    { name: 'Diamond Shovel', pattern: [[ItemType.DIAMOND],[ItemType.STICK],[ItemType.STICK]], result: { id: ItemType.DIAMOND_SHOVEL, count: 1 } },

    // ---- Gold Tools ----
    { name: 'Gold Pickaxe', pattern: [[ItemType.GOLD_INGOT,ItemType.GOLD_INGOT,ItemType.GOLD_INGOT],[0,ItemType.STICK,0],[0,ItemType.STICK,0]], result: { id: ItemType.GOLD_PICKAXE, count: 1 } },
    { name: 'Gold Axe', pattern: [[ItemType.GOLD_INGOT,ItemType.GOLD_INGOT],[ItemType.GOLD_INGOT,ItemType.STICK],[0,ItemType.STICK]], result: { id: ItemType.GOLD_AXE, count: 1 } },
    { name: 'Gold Sword', pattern: [[ItemType.GOLD_INGOT],[ItemType.GOLD_INGOT],[ItemType.STICK]], result: { id: ItemType.GOLD_SWORD, count: 1 } },
    { name: 'Gold Shovel', pattern: [[ItemType.GOLD_INGOT],[ItemType.STICK],[ItemType.STICK]], result: { id: ItemType.GOLD_SHOVEL, count: 1 } },

    // ---- Iron Armor ----
    { name: 'Iron Helmet', pattern: [[ItemType.IRON_INGOT,ItemType.IRON_INGOT,ItemType.IRON_INGOT],[ItemType.IRON_INGOT,0,ItemType.IRON_INGOT]], result: { id: ItemType.IRON_HELMET, count: 1 } },
    { name: 'Iron Chestplate', pattern: [[ItemType.IRON_INGOT,0,ItemType.IRON_INGOT],[ItemType.IRON_INGOT,ItemType.IRON_INGOT,ItemType.IRON_INGOT],[ItemType.IRON_INGOT,ItemType.IRON_INGOT,ItemType.IRON_INGOT]], result: { id: ItemType.IRON_CHESTPLATE, count: 1 } },
    { name: 'Iron Leggings', pattern: [[ItemType.IRON_INGOT,ItemType.IRON_INGOT,ItemType.IRON_INGOT],[ItemType.IRON_INGOT,0,ItemType.IRON_INGOT],[ItemType.IRON_INGOT,0,ItemType.IRON_INGOT]], result: { id: ItemType.IRON_LEGGINGS, count: 1 } },
    { name: 'Iron Boots', pattern: [[ItemType.IRON_INGOT,0,ItemType.IRON_INGOT],[ItemType.IRON_INGOT,0,ItemType.IRON_INGOT]], result: { id: ItemType.IRON_BOOTS, count: 1 } },

    // ---- Diamond Armor ----
    { name: 'Diamond Helmet', pattern: [[ItemType.DIAMOND,ItemType.DIAMOND,ItemType.DIAMOND],[ItemType.DIAMOND,0,ItemType.DIAMOND]], result: { id: ItemType.DIAMOND_HELMET, count: 1 } },
    { name: 'Diamond Chestplate', pattern: [[ItemType.DIAMOND,0,ItemType.DIAMOND],[ItemType.DIAMOND,ItemType.DIAMOND,ItemType.DIAMOND],[ItemType.DIAMOND,ItemType.DIAMOND,ItemType.DIAMOND]], result: { id: ItemType.DIAMOND_CHESTPLATE, count: 1 } },
    { name: 'Diamond Leggings', pattern: [[ItemType.DIAMOND,ItemType.DIAMOND,ItemType.DIAMOND],[ItemType.DIAMOND,0,ItemType.DIAMOND],[ItemType.DIAMOND,0,ItemType.DIAMOND]], result: { id: ItemType.DIAMOND_LEGGINGS, count: 1 } },
    { name: 'Diamond Boots', pattern: [[ItemType.DIAMOND,0,ItemType.DIAMOND],[ItemType.DIAMOND,0,ItemType.DIAMOND]], result: { id: ItemType.DIAMOND_BOOTS, count: 1 } },

    // ---- Gold Armor ----
    { name: 'Gold Helmet', pattern: [[ItemType.GOLD_INGOT,ItemType.GOLD_INGOT,ItemType.GOLD_INGOT],[ItemType.GOLD_INGOT,0,ItemType.GOLD_INGOT]], result: { id: ItemType.GOLD_HELMET, count: 1 } },
    { name: 'Gold Chestplate', pattern: [[ItemType.GOLD_INGOT,0,ItemType.GOLD_INGOT],[ItemType.GOLD_INGOT,ItemType.GOLD_INGOT,ItemType.GOLD_INGOT],[ItemType.GOLD_INGOT,ItemType.GOLD_INGOT,ItemType.GOLD_INGOT]], result: { id: ItemType.GOLD_CHESTPLATE, count: 1 } },
    { name: 'Gold Leggings', pattern: [[ItemType.GOLD_INGOT,ItemType.GOLD_INGOT,ItemType.GOLD_INGOT],[ItemType.GOLD_INGOT,0,ItemType.GOLD_INGOT],[ItemType.GOLD_INGOT,0,ItemType.GOLD_INGOT]], result: { id: ItemType.GOLD_LEGGINGS, count: 1 } },
    { name: 'Gold Boots', pattern: [[ItemType.GOLD_INGOT,0,ItemType.GOLD_INGOT],[ItemType.GOLD_INGOT,0,ItemType.GOLD_INGOT]], result: { id: ItemType.GOLD_BOOTS, count: 1 } },

    // ---- Leather Armor ----
    { name: 'Leather Helmet', pattern: [[ItemType.LEATHER,ItemType.LEATHER,ItemType.LEATHER],[ItemType.LEATHER,0,ItemType.LEATHER]], result: { id: ItemType.LEATHER_HELMET, count: 1 } },
    { name: 'Leather Chestplate', pattern: [[ItemType.LEATHER,0,ItemType.LEATHER],[ItemType.LEATHER,ItemType.LEATHER,ItemType.LEATHER],[ItemType.LEATHER,ItemType.LEATHER,ItemType.LEATHER]], result: { id: ItemType.LEATHER_CHESTPLATE, count: 1 } },
    { name: 'Leather Leggings', pattern: [[ItemType.LEATHER,ItemType.LEATHER,ItemType.LEATHER],[ItemType.LEATHER,0,ItemType.LEATHER],[ItemType.LEATHER,0,ItemType.LEATHER]], result: { id: ItemType.LEATHER_LEGGINGS, count: 1 } },
    { name: 'Leather Boots', pattern: [[ItemType.LEATHER,0,ItemType.LEATHER],[ItemType.LEATHER,0,ItemType.LEATHER]], result: { id: ItemType.LEATHER_BOOTS, count: 1 } },

    // ---- Combat & Misc Items ----
    { name: 'Bucket', pattern: [[ItemType.IRON_INGOT,0,ItemType.IRON_INGOT],[0,ItemType.IRON_INGOT,0]], result: { id: ItemType.BUCKET, count: 1 } },
    { name: 'Flint and Steel', shapeless: true, ingredients: [{ id: ItemType.IRON_INGOT, count: 1 },{ id: ItemType.FLINT, count: 1 }], result: { id: ItemType.FLINT_AND_STEEL, count: 1 } },
    { name: 'Arrow', pattern: [[ItemType.FLINT],[ItemType.STICK],[ItemType.FEATHER]], result: { id: ItemType.ARROW, count: 4 } },
    { name: 'Bow', pattern: [[0,ItemType.STICK,ItemType.STRING],[ItemType.STICK,0,ItemType.STRING],[0,ItemType.STICK,ItemType.STRING]], result: { id: ItemType.BOW, count: 1 } },
    { name: 'Bone Meal', pattern: [[ItemType.BONE]], result: { id: ItemType.BONE_MEAL, count: 3 } },
    { name: 'Bread', pattern: [[ItemType.WHEAT,ItemType.WHEAT,ItemType.WHEAT]], result: { id: ItemType.BREAD, count: 1 } },

    // ---- Building Blocks ----
    { name: 'Sandstone', pattern: [[BlockType.SAND,BlockType.SAND],[BlockType.SAND,BlockType.SAND]], result: { id: BlockType.SANDSTONE, count: 1 } },
    { name: 'Furnace', pattern: [[BlockType.COBBLESTONE,BlockType.COBBLESTONE,BlockType.COBBLESTONE],[BlockType.COBBLESTONE,0,BlockType.COBBLESTONE],[BlockType.COBBLESTONE,BlockType.COBBLESTONE,BlockType.COBBLESTONE]], result: { id: BlockType.FURNACE, count: 1 } },
    { name: 'Chest', pattern: [[BlockType.PLANKS,BlockType.PLANKS,BlockType.PLANKS],[BlockType.PLANKS,0,BlockType.PLANKS],[BlockType.PLANKS,BlockType.PLANKS,BlockType.PLANKS]], result: { id: BlockType.CHEST, count: 1 } },
    { name: 'Glass', shapeless: true, ingredients: [{ id: BlockType.SAND, count: 1 },{ id: ItemType.COAL, count: 1 }], result: { id: BlockType.GLASS, count: 1 } },
    { name: 'Brick', pattern: [[BlockType.COBBLESTONE,BlockType.SAND],[BlockType.SAND,BlockType.COBBLESTONE]], result: { id: BlockType.BRICK, count: 4 } },
    { name: 'Bookshelf', pattern: [[BlockType.PLANKS,BlockType.PLANKS,BlockType.PLANKS],[BlockType.PLANKS,BlockType.PLANKS,BlockType.PLANKS],[BlockType.PLANKS,BlockType.PLANKS,BlockType.PLANKS]], result: { id: BlockType.BOOKSHELF, count: 1 } },
    { name: 'Stone Bricks', pattern: [[BlockType.STONE,BlockType.STONE],[BlockType.STONE,BlockType.STONE]], result: { id: BlockType.STONE_BRICKS, count: 4 } },
    { name: 'Nether Brick', pattern: [[BlockType.NETHERRACK,BlockType.NETHERRACK],[BlockType.NETHERRACK,BlockType.NETHERRACK]], result: { id: BlockType.NETHER_BRICK, count: 4 } },
    { name: 'Ladder', pattern: [[ItemType.STICK,0,ItemType.STICK],[ItemType.STICK,ItemType.STICK,ItemType.STICK],[ItemType.STICK,0,ItemType.STICK]], result: { id: BlockType.LADDER, count: 3 } },
    { name: 'TNT', pattern: [[BlockType.SAND,ItemType.GUNPOWDER,BlockType.SAND],[ItemType.GUNPOWDER,BlockType.SAND,ItemType.GUNPOWDER],[BlockType.SAND,ItemType.GUNPOWDER,BlockType.SAND]], result: { id: BlockType.TNT, count: 1 } },
    { name: 'Oak Slab', pattern: [[BlockType.PLANKS,BlockType.PLANKS,BlockType.PLANKS]], result: { id: BlockType.OAK_SLAB, count: 6 } },
    { name: 'Cobble Slab', pattern: [[BlockType.COBBLESTONE,BlockType.COBBLESTONE,BlockType.COBBLESTONE]], result: { id: BlockType.COBBLE_SLAB, count: 6 } },

    // ---- Planks (beams) — long and skinny ----
    { name: 'Oak Planks', pattern: [[BlockType.PLANKS,0,BlockType.PLANKS],[0,ItemType.STICK,0]], result: { id: BlockType.PLANK_BEAM_NS, count: 4 } },
    { name: 'Birch Planks', pattern: [[BlockType.BIRCH_PLANKS,0,BlockType.BIRCH_PLANKS],[0,ItemType.STICK,0]], result: { id: BlockType.BIRCH_PLANK_BEAM_NS, count: 4 } },
    { name: 'Spruce Planks', pattern: [[BlockType.SPRUCE_PLANKS,0,BlockType.SPRUCE_PLANKS],[0,ItemType.STICK,0]], result: { id: BlockType.SPRUCE_PLANK_BEAM_NS, count: 4 } },

    // ---- Vertical Planks (wall panels) ----
    { name: 'Oak Wall Plank', pattern: [[BlockType.PLANKS],[ItemType.STICK],[BlockType.PLANKS]], result: { id: BlockType.VERT_PLANK_NS, count: 4 } },
    { name: 'Birch Wall Plank', pattern: [[BlockType.BIRCH_PLANKS],[ItemType.STICK],[BlockType.BIRCH_PLANKS]], result: { id: BlockType.BIRCH_VERT_PLANK_NS, count: 4 } },
    { name: 'Spruce Wall Plank', pattern: [[BlockType.SPRUCE_PLANKS],[ItemType.STICK],[BlockType.SPRUCE_PLANKS]], result: { id: BlockType.SPRUCE_VERT_PLANK_NS, count: 4 } },

    // ---- Compacting / Block Conversion ----
    { name: 'Grass Block', shapeless: true, ingredients: [{ id: BlockType.DIRT, count: 1 },{ id: BlockType.TALL_GRASS, count: 1 }], result: { id: BlockType.GRASS, count: 1 } },
    { name: 'Cobblestone', pattern: [[BlockType.GRAVEL,BlockType.GRAVEL],[BlockType.GRAVEL,BlockType.GRAVEL]], result: { id: BlockType.COBBLESTONE, count: 1 } },
    { name: 'Snow Block', pattern: [[BlockType.SNOW,BlockType.SNOW],[BlockType.SNOW,BlockType.SNOW]], result: { id: BlockType.SNOW, count: 4 } },
    { name: 'Moss Stone', pattern: [[BlockType.COBBLESTONE],[BlockType.LEAVES]], result: { id: BlockType.MOSS_STONE, count: 1 } },
    { name: 'Wool Red', shapeless: true, ingredients: [{ id: BlockType.WOOL_WHITE, count: 1 },{ id: ItemType.REDSTONE, count: 1 }], result: { id: BlockType.WOOL_RED, count: 1 } },
    { name: 'Wool Blue', shapeless: true, ingredients: [{ id: BlockType.WOOL_WHITE, count: 1 },{ id: ItemType.LAPIS, count: 1 }], result: { id: BlockType.WOOL_BLUE, count: 1 } },
    { name: 'Wool Green', shapeless: true, ingredients: [{ id: BlockType.WOOL_WHITE, count: 1 },{ id: BlockType.CACTUS, count: 1 }], result: { id: BlockType.WOOL_GREEN, count: 1 } },
    { name: 'Wool Yellow', shapeless: true, ingredients: [{ id: BlockType.WOOL_WHITE, count: 1 },{ id: BlockType.FLOWER_DANDELION, count: 1 }], result: { id: BlockType.WOOL_YELLOW, count: 1 } },
    { name: 'Glowstone', pattern: [[BlockType.TORCH,BlockType.TORCH],[BlockType.TORCH,BlockType.TORCH]], result: { id: BlockType.GLOWSTONE, count: 1 } },
    { name: 'Jack o Lantern', pattern: [[BlockType.PUMPKIN],[BlockType.TORCH]], result: { id: BlockType.JACK_O_LANTERN, count: 1 } },
    { name: 'Wool White', pattern: [[ItemType.STRING,ItemType.STRING],[ItemType.STRING,ItemType.STRING]], result: { id: BlockType.WOOL_WHITE, count: 1 } },

    // ---- Enchanting Table ----
    { name: 'Enchanting Table', pattern: [[0,ItemType.DIAMOND,0],[BlockType.OBSIDIAN,ItemType.DIAMOND,BlockType.OBSIDIAN],[BlockType.OBSIDIAN,BlockType.OBSIDIAN,BlockType.OBSIDIAN]], result: { id: BlockType.ENCHANTING_TABLE, count: 1 } },

    // ---- Bed ----
    { name: 'Bed', pattern: [[BlockType.PLANKS,BlockType.PLANKS,BlockType.PLANKS],[BlockType.WOOD,BlockType.WOOD,BlockType.WOOD]], result: { id: BlockType.BED, count: 1 } },
];

/**
 * CraftingGrid - manages a crafting grid (2x2 or 3x3).
 */
export class CraftingGrid {
    constructor(size = 3) {
        this.size = size;
        this.slots = new Array(size * size).fill(null);
    }

    clear() { this.slots.fill(null); }

    getSlot(row, col) { return this.slots[row * this.size + col]; }
    setSlot(row, col, item) { this.slots[row * this.size + col] = item; }
    setSlotByIndex(idx, item) { this.slots[idx] = item; }
    getSlotByIndex(idx) { return this.slots[idx]; }

    getBounds() {
        let minR = this.size, maxR = -1, minC = this.size, maxC = -1;
        for (let r = 0; r < this.size; r++) {
            for (let c = 0; c < this.size; c++) {
                if (this.getSlot(r, c)) {
                    minR = Math.min(minR, r); maxR = Math.max(maxR, r);
                    minC = Math.min(minC, c); maxC = Math.max(maxC, c);
                }
            }
        }
        if (maxR === -1) return null;
        return { minRow: minR, maxRow: maxR, minCol: minC, maxCol: maxC };
    }

    findMatch() {
        for (const recipe of RECIPES) {
            if (recipe.shapeless) { if (this.matchShapeless(recipe)) return recipe; }
            else { if (this.matchShaped(recipe)) return recipe; }
        }
        return null;
    }

    matchShaped(recipe) {
        const pattern = recipe.pattern;
        const pH = pattern.length;
        const pW = Math.max(...pattern.map(r => r.length));
        if (pH > this.size || pW > this.size) return false;
        const bounds = this.getBounds();
        if (!bounds) return false;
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
        const gridItems = {};
        for (const slot of this.slots) {
            if (slot) gridItems[slot.id] = (gridItems[slot.id] || 0) + slot.count;
        }
        const needed = {};
        for (const ing of recipe.ingredients) needed[ing.id] = (needed[ing.id] || 0) + ing.count;
        const gridKeys = Object.keys(gridItems).map(Number);
        const neededKeys = Object.keys(needed).map(Number);
        if (gridKeys.length !== neededKeys.length) return false;
        for (const key of neededKeys) { if ((gridItems[key] || 0) < needed[key]) return false; }
        for (const key of gridKeys) { if (!needed[key]) return false; }
        return true;
    }

    consumeCraft() {
        for (let i = 0; i < this.slots.length; i++) {
            const slot = this.slots[i];
            if (slot) { slot.count--; if (slot.count <= 0) this.slots[i] = null; }
        }
    }
}

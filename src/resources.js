/**
 * resources.js — Fortnite-style numeric resource system
 *
 * Resources are gathered from the world (trees → wood, rocks → stone, ores → metals)
 * and stored as simple numeric quantities. Crafting consumes resources to produce
 * items (tools, armor, building blocks) that live in inventory slots.
 */

/* ───── Resource Types ───── */
export const ResourceType = {
    WOOD:       'wood',
    STONE:      'stone',
    DIRT:       'dirt',
    SAND:       'sand',
    COAL:       'coal',
    IRON:       'iron',
    COPPER:     'copper',
    SILVER:     'silver',
    GOLD:       'gold',
    EMERALD:    'emerald',
    RUBY:       'ruby',
    SAPPHIRE:   'sapphire',
    DIAMOND:    'diamond',
    REDSTONE:   'redstone',
    LAPIS:      'lapis',
    LEATHER:    'leather',
    STRING:     'string',
    BONE:       'bone',
    FEATHER:    'feather',
    GUNPOWDER:  'gunpowder',
    FLINT:      'flint',
    CLAY:       'clay',
    OBSIDIAN:   'obsidian',
    BRICK:      'brick',
    GLASS:      'glass',
    WHEAT:      'wheat',
};

/* ───── Resource Display Data ───── */
export const ResourceData = {
    [ResourceType.WOOD]:      { name: 'Wood',       color: 0xbc9862, icon: '🪵', category: 'basic' },
    [ResourceType.STONE]:     { name: 'Stone',      color: 0x888888, icon: '🪨', category: 'basic' },
    [ResourceType.DIRT]:      { name: 'Dirt',       color: 0x8b6d3f, icon: '🟫', category: 'basic' },
    [ResourceType.SAND]:      { name: 'Sand',       color: 0xdbc67b, icon: '🏖️', category: 'basic' },
    [ResourceType.COAL]:      { name: 'Coal',       color: 0x1a1a1a, icon: '⚫', category: 'fuel' },
    [ResourceType.IRON]:      { name: 'Iron',       color: 0xd8d8d8, icon: '🔩', category: 'metal' },
    [ResourceType.COPPER]:    { name: 'Copper',     color: 0xc87533, icon: '🟫', category: 'metal' },    [ResourceType.SILVER]:    { name: 'Silver',     color: 0xc0c0c0, icon: '⚪', category: 'metal' },    [ResourceType.GOLD]:      { name: 'Gold',       color: 0xffd700, icon: '🥇', category: 'metal' },
    [ResourceType.EMERALD]:   { name: 'Emerald',    color: 0x22cc55, icon: '💚', category: 'gem' },
    [ResourceType.RUBY]:      { name: 'Ruby',       color: 0xcc2244, icon: '❤️', category: 'gem' },
    [ResourceType.SAPPHIRE]:  { name: 'Sapphire',   color: 0x2255cc, icon: '💎', category: 'gem' },
    [ResourceType.DIAMOND]:   { name: 'Diamond',    color: 0x5de0e6, icon: '💠', category: 'gem' },
    [ResourceType.REDSTONE]:  { name: 'Redstone',   color: 0xcc0000, icon: '🔴', category: 'magic' },
    [ResourceType.LAPIS]:     { name: 'Lapis',      color: 0x2244cc, icon: '🔵', category: 'magic' },
    [ResourceType.LEATHER]:   { name: 'Leather',    color: 0x8a5a2a, icon: '🟤', category: 'organic' },
    [ResourceType.STRING]:    { name: 'String',     color: 0xe0e0e0, icon: '🧵', category: 'organic' },
    [ResourceType.BONE]:      { name: 'Bone',       color: 0xe8e0d0, icon: '🦴', category: 'organic' },
    [ResourceType.FEATHER]:   { name: 'Feather',    color: 0xf0f0f0, icon: '🪶', category: 'organic' },
    [ResourceType.GUNPOWDER]: { name: 'Gunpowder',  color: 0x555555, icon: '💣', category: 'organic' },
    [ResourceType.FLINT]:     { name: 'Flint',      color: 0x444444, icon: '🔥', category: 'basic' },
    [ResourceType.CLAY]:      { name: 'Clay',       color: 0x9a8a7a, icon: '🏺', category: 'basic' },
    [ResourceType.OBSIDIAN]:  { name: 'Obsidian',   color: 0x1a0a2a, icon: '🟣', category: 'rare' },
    [ResourceType.BRICK]:     { name: 'Brick',      color: 0xb05533, icon: '🧱', category: 'basic' },
    [ResourceType.GLASS]:     { name: 'Glass',      color: 0xc8e8f8, icon: '🪟', category: 'basic' },
    [ResourceType.WHEAT]:     { name: 'Wheat',      color: 0xd4a830, icon: '🌾', category: 'organic' },
};

/* ───── The 3 HUD resources (always shown, Fortnite-style) ───── */
export const HUD_RESOURCES = [ResourceType.WOOD, ResourceType.STONE, ResourceType.IRON];

/* ───── Tree → Wood yields based on tree size ───── */
export const TreeWoodYield = {
    small:  { wood: 20, chops: 4 },   // small tree
    medium: { wood: 50, chops: 7 },   // medium tree
    large:  { wood: 90, chops: 10 },  // large tree
};

/**
 * Determine tree size from trunk radius.
 * Maps the continuous radius value from tree generation into a discrete size.
 */
export function getTreeSize(trunkRadius) {
    if (trunkRadius < 0.15) return 'small';
    if (trunkRadius < 0.30) return 'medium';
    return 'large';
}

/* ───── Block → Resource yields ─────
 * When a block is broken, instead of dropping an item, it yields resources.
 * Blocks not listed here still use the old BlockDrops system for item drops.
 */
export const BlockResourceYield = {
    // BlockType values — imported by main.js which has access to BlockType
    // Format:  blockTypeId → [{ resource, min, max }]
    // These will be populated by initBlockResourceYields() after BlockType is available
};

/**
 * Call this once at startup, passing in BlockType from blocks.js.
 * This avoids circular imports.
 */
export function initBlockResourceYields(BT) {
    // Basic terrain
    BlockResourceYield[BT.DIRT]         = [{ resource: ResourceType.DIRT,  min: 3, max: 5 }];
    BlockResourceYield[BT.GRASS]        = [{ resource: ResourceType.DIRT,  min: 2, max: 4 }];
    BlockResourceYield[BT.STONE]        = [{ resource: ResourceType.STONE, min: 3, max: 5 }];
    BlockResourceYield[BT.COBBLESTONE]  = [{ resource: ResourceType.STONE, min: 2, max: 4 }];
    BlockResourceYield[BT.SAND]         = [{ resource: ResourceType.SAND,  min: 3, max: 5 }];
    BlockResourceYield[BT.SANDSTONE]    = [{ resource: ResourceType.SAND,  min: 4, max: 6 }];
    BlockResourceYield[BT.GRAVEL]       = [{ resource: ResourceType.STONE, min: 1, max: 2 }, { resource: ResourceType.FLINT, min: 0, max: 1 }];
    BlockResourceYield[BT.CLAY]         = [{ resource: ResourceType.CLAY,  min: 3, max: 5 }];

    // Ores
    BlockResourceYield[BT.COAL_ORE]     = [{ resource: ResourceType.COAL,     min: 2, max: 4 }];
    BlockResourceYield[BT.IRON_ORE]     = [{ resource: ResourceType.IRON,     min: 2, max: 3 }];
    BlockResourceYield[BT.GOLD_ORE]     = [{ resource: ResourceType.GOLD,     min: 1, max: 2 }];
    BlockResourceYield[BT.DIAMOND_ORE]  = [{ resource: ResourceType.DIAMOND,  min: 1, max: 2 }];
    BlockResourceYield[BT.EMERALD_ORE]  = [{ resource: ResourceType.EMERALD,  min: 1, max: 2 }];
    BlockResourceYield[BT.REDSTONE_ORE] = [{ resource: ResourceType.REDSTONE, min: 3, max: 6 }];
    BlockResourceYield[BT.LAPIS_ORE]    = [{ resource: ResourceType.LAPIS,    min: 3, max: 6 }];

    // Processed blocks
    BlockResourceYield[BT.STONE_BRICKS] = [{ resource: ResourceType.STONE, min: 3, max: 4 }];
    BlockResourceYield[BT.MOSS_STONE]   = [{ resource: ResourceType.STONE, min: 2, max: 4 }];
    BlockResourceYield[BT.BRICK]        = [{ resource: ResourceType.BRICK, min: 2, max: 3 }];
    BlockResourceYield[BT.OBSIDIAN]     = [{ resource: ResourceType.OBSIDIAN, min: 1, max: 1 }];

    // Wood blocks
    BlockResourceYield[BT.WOOD]         = [{ resource: ResourceType.WOOD, min: 4, max: 6 }];
    BlockResourceYield[BT.BIRCH_WOOD]   = [{ resource: ResourceType.WOOD, min: 4, max: 6 }];
    BlockResourceYield[BT.SPRUCE_WOOD]  = [{ resource: ResourceType.WOOD, min: 4, max: 6 }];
    BlockResourceYield[BT.PLANKS]       = [{ resource: ResourceType.WOOD, min: 2, max: 3 }];
    BlockResourceYield[BT.BOOKSHELF]    = [{ resource: ResourceType.WOOD, min: 4, max: 6 }];

    // Glass (sand → glass via smelting, breaking glass loses it — intentional)
    // BlockResourceYield[BT.GLASS] — not listed: glass shatters
}

/**
 * Roll the resource yield for a block.
 * Returns an array of { resource, amount } or null if no resource yield.
 */
export function rollBlockResources(blockTypeId) {
    const yields = BlockResourceYield[blockTypeId];
    if (!yields) return null;
    const result = [];
    for (const y of yields) {
        const amount = y.min + Math.floor(Math.random() * (y.max - y.min + 1));
        if (amount > 0) result.push({ resource: y.resource, amount });
    }
    return result.length > 0 ? result : null;
}

/* ───── Item → Resource conversion (for dropped items on pickup) ─────
 * Maps ItemType/BlockType IDs to {resource, multiplier}.
 * When a dropped item is collected, if it maps here, grant resources instead of inventory slots.
 */
export const ItemToResource = {};

export function initItemToResource(IT, BT) {
    // Mob drops
    ItemToResource[IT.LEATHER]   = { resource: ResourceType.LEATHER,   multiplier: 3 };
    ItemToResource[IT.STRING]    = { resource: ResourceType.STRING,    multiplier: 3 };
    ItemToResource[IT.BONE]      = { resource: ResourceType.BONE,      multiplier: 2 };
    ItemToResource[IT.FEATHER]   = { resource: ResourceType.FEATHER,   multiplier: 2 };
    ItemToResource[IT.GUNPOWDER] = { resource: ResourceType.GUNPOWDER, multiplier: 3 };
    ItemToResource[IT.FLINT]     = { resource: ResourceType.FLINT,     multiplier: 2 };
    ItemToResource[IT.WHEAT]     = { resource: ResourceType.WHEAT,     multiplier: 2 };

    // Ore/material drops (in case they come through item drops)
    ItemToResource[IT.COAL]      = { resource: ResourceType.COAL,     multiplier: 3 };
    ItemToResource[IT.IRON_INGOT]= { resource: ResourceType.IRON,     multiplier: 3 };
    ItemToResource[IT.GOLD_INGOT]= { resource: ResourceType.GOLD,     multiplier: 3 };
    ItemToResource[IT.DIAMOND]   = { resource: ResourceType.DIAMOND,  multiplier: 1 };
    ItemToResource[IT.EMERALD]   = { resource: ResourceType.EMERALD,  multiplier: 1 };
    ItemToResource[IT.REDSTONE]  = { resource: ResourceType.REDSTONE, multiplier: 2 };
    ItemToResource[IT.LAPIS]     = { resource: ResourceType.LAPIS,    multiplier: 2 };

    // Block items that should convert
    ItemToResource[BT.SAND]      = { resource: ResourceType.SAND,     multiplier: 3 };
    ItemToResource[BT.COBBLESTONE] = { resource: ResourceType.STONE,  multiplier: 3 };
    ItemToResource[BT.DIRT]      = null; // Keep as item (placeable)
}

/**
 * Get the resource conversion for an item ID, or null if stays as inventory item.
 */
export function getItemResourceConversion(itemId) {
    return ItemToResource[itemId] || null;
}

/* ───── Resource-Based Crafting Recipes ─────
 * Each recipe has:
 *   - result: { id: ItemType/BlockType, count: number }
 *   - cost: { [ResourceType]: amount }
 *   - category: string for UI grouping
 *   - tier: minimum crafting tier (0 = hand, 1 = crafting table)
 *   - toolRequired: optional tool tier name
 */
export const RESOURCE_RECIPES = [];

/**
 * Call this once at startup with ItemType and BlockType from blocks.js.
 */
export function initResourceRecipes(IT, BT) {
    RESOURCE_RECIPES.length = 0;

    // ════════════ TOOLS ════════════
    // Wooden tools
    RESOURCE_RECIPES.push(
        { result: { id: IT.WOODEN_PICKAXE, count: 1 }, cost: { [ResourceType.WOOD]: 15 }, category: 'Tools', tier: 0 },
        { result: { id: IT.WOODEN_AXE, count: 1 },     cost: { [ResourceType.WOOD]: 15 }, category: 'Tools', tier: 0 },
        { result: { id: IT.WOODEN_SWORD, count: 1 },    cost: { [ResourceType.WOOD]: 12 }, category: 'Tools', tier: 0 },
        { result: { id: IT.WOODEN_SHOVEL, count: 1 },   cost: { [ResourceType.WOOD]: 10 }, category: 'Tools', tier: 0 },
    );
    // Stone tools
    RESOURCE_RECIPES.push(
        { result: { id: IT.STONE_PICKAXE, count: 1 }, cost: { [ResourceType.WOOD]: 10, [ResourceType.STONE]: 15 }, category: 'Tools', tier: 1 },
        { result: { id: IT.STONE_AXE, count: 1 },     cost: { [ResourceType.WOOD]: 10, [ResourceType.STONE]: 15 }, category: 'Tools', tier: 1 },
        { result: { id: IT.STONE_SWORD, count: 1 },    cost: { [ResourceType.WOOD]: 8,  [ResourceType.STONE]: 12 }, category: 'Tools', tier: 1 },
        { result: { id: IT.STONE_SHOVEL, count: 1 },   cost: { [ResourceType.WOOD]: 8,  [ResourceType.STONE]: 10 }, category: 'Tools', tier: 1 },
    );
    // Iron tools
    RESOURCE_RECIPES.push(
        { result: { id: IT.IRON_PICKAXE, count: 1 }, cost: { [ResourceType.WOOD]: 10, [ResourceType.IRON]: 15 }, category: 'Tools', tier: 1 },
        { result: { id: IT.IRON_AXE, count: 1 },     cost: { [ResourceType.WOOD]: 10, [ResourceType.IRON]: 15 }, category: 'Tools', tier: 1 },
        { result: { id: IT.IRON_SWORD, count: 1 },    cost: { [ResourceType.WOOD]: 8,  [ResourceType.IRON]: 12 }, category: 'Tools', tier: 1 },
        { result: { id: IT.IRON_SHOVEL, count: 1 },   cost: { [ResourceType.WOOD]: 8,  [ResourceType.IRON]: 10 }, category: 'Tools', tier: 1 },
    );
    // Diamond tools
    RESOURCE_RECIPES.push(
        { result: { id: IT.DIAMOND_PICKAXE, count: 1 }, cost: { [ResourceType.WOOD]: 10, [ResourceType.DIAMOND]: 8 }, category: 'Tools', tier: 1 },
        { result: { id: IT.DIAMOND_AXE, count: 1 },     cost: { [ResourceType.WOOD]: 10, [ResourceType.DIAMOND]: 8 }, category: 'Tools', tier: 1 },
        { result: { id: IT.DIAMOND_SWORD, count: 1 },    cost: { [ResourceType.WOOD]: 8,  [ResourceType.DIAMOND]: 6 }, category: 'Tools', tier: 1 },
        { result: { id: IT.DIAMOND_SHOVEL, count: 1 },   cost: { [ResourceType.WOOD]: 8,  [ResourceType.DIAMOND]: 5 }, category: 'Tools', tier: 1 },
    );
    // Gold tools
    RESOURCE_RECIPES.push(
        { result: { id: IT.GOLD_PICKAXE, count: 1 }, cost: { [ResourceType.WOOD]: 10, [ResourceType.GOLD]: 10 }, category: 'Tools', tier: 1 },
        { result: { id: IT.GOLD_AXE, count: 1 },     cost: { [ResourceType.WOOD]: 10, [ResourceType.GOLD]: 10 }, category: 'Tools', tier: 1 },
        { result: { id: IT.GOLD_SWORD, count: 1 },    cost: { [ResourceType.WOOD]: 8,  [ResourceType.GOLD]: 8 },  category: 'Tools', tier: 1 },
        { result: { id: IT.GOLD_SHOVEL, count: 1 },   cost: { [ResourceType.WOOD]: 8,  [ResourceType.GOLD]: 6 },  category: 'Tools', tier: 1 },
    );

    // ════════════ ARMOR ════════════
    // Leather armor
    RESOURCE_RECIPES.push(
        { result: { id: IT.LEATHER_HELMET, count: 1 },     cost: { [ResourceType.LEATHER]: 10 }, category: 'Armor', tier: 1 },
        { result: { id: IT.LEATHER_CHESTPLATE, count: 1 },  cost: { [ResourceType.LEATHER]: 16 }, category: 'Armor', tier: 1 },
        { result: { id: IT.LEATHER_LEGGINGS, count: 1 },    cost: { [ResourceType.LEATHER]: 14 }, category: 'Armor', tier: 1 },
        { result: { id: IT.LEATHER_BOOTS, count: 1 },       cost: { [ResourceType.LEATHER]: 8 },  category: 'Armor', tier: 1 },
    );
    // Iron armor
    RESOURCE_RECIPES.push(
        { result: { id: IT.IRON_HELMET, count: 1 },     cost: { [ResourceType.IRON]: 15 }, category: 'Armor', tier: 1 },
        { result: { id: IT.IRON_CHESTPLATE, count: 1 },  cost: { [ResourceType.IRON]: 24 }, category: 'Armor', tier: 1 },
        { result: { id: IT.IRON_LEGGINGS, count: 1 },    cost: { [ResourceType.IRON]: 21 }, category: 'Armor', tier: 1 },
        { result: { id: IT.IRON_BOOTS, count: 1 },       cost: { [ResourceType.IRON]: 12 }, category: 'Armor', tier: 1 },
    );
    // Gold armor
    RESOURCE_RECIPES.push(
        { result: { id: IT.GOLD_HELMET, count: 1 },     cost: { [ResourceType.GOLD]: 15 }, category: 'Armor', tier: 1 },
        { result: { id: IT.GOLD_CHESTPLATE, count: 1 },  cost: { [ResourceType.GOLD]: 24 }, category: 'Armor', tier: 1 },
        { result: { id: IT.GOLD_LEGGINGS, count: 1 },    cost: { [ResourceType.GOLD]: 21 }, category: 'Armor', tier: 1 },
        { result: { id: IT.GOLD_BOOTS, count: 1 },       cost: { [ResourceType.GOLD]: 12 }, category: 'Armor', tier: 1 },
    );
    // Diamond armor
    RESOURCE_RECIPES.push(
        { result: { id: IT.DIAMOND_HELMET, count: 1 },     cost: { [ResourceType.DIAMOND]: 10 }, category: 'Armor', tier: 1 },
        { result: { id: IT.DIAMOND_CHESTPLATE, count: 1 },  cost: { [ResourceType.DIAMOND]: 16 }, category: 'Armor', tier: 1 },
        { result: { id: IT.DIAMOND_LEGGINGS, count: 1 },    cost: { [ResourceType.DIAMOND]: 14 }, category: 'Armor', tier: 1 },
        { result: { id: IT.DIAMOND_BOOTS, count: 1 },       cost: { [ResourceType.DIAMOND]: 8 },  category: 'Armor', tier: 1 },
    );

    // ════════════ BUILDING MATERIALS ════════════
    RESOURCE_RECIPES.push(
        { result: { id: BT.PLANKS, count: 4 },          cost: { [ResourceType.WOOD]: 10 },  category: 'Building', tier: 0 },
        { result: { id: BT.CRAFTING_TABLE, count: 1 },  cost: { [ResourceType.WOOD]: 20 },  category: 'Building', tier: 0 },
        { result: { id: BT.CHEST, count: 1 },           cost: { [ResourceType.WOOD]: 30 },  category: 'Building', tier: 0 },
        { result: { id: BT.TORCH, count: 4 },           cost: { [ResourceType.WOOD]: 5, [ResourceType.COAL]: 2 }, category: 'Building', tier: 0 },
        { result: { id: BT.FURNACE, count: 1 },         cost: { [ResourceType.STONE]: 30 }, category: 'Building', tier: 1 },
        { result: { id: BT.LADDER, count: 3 },          cost: { [ResourceType.WOOD]: 12 },  category: 'Building', tier: 0 },
        { result: { id: BT.STONE_BRICKS, count: 4 },    cost: { [ResourceType.STONE]: 12 }, category: 'Building', tier: 1 },
        { result: { id: BT.BRICK, count: 4 },           cost: { [ResourceType.BRICK]: 8 },  category: 'Building', tier: 1 },
        { result: { id: BT.SANDSTONE, count: 4 },       cost: { [ResourceType.SAND]: 12 },  category: 'Building', tier: 0 },
        { result: { id: BT.GLASS, count: 4 },           cost: { [ResourceType.SAND]: 8, [ResourceType.COAL]: 2 }, category: 'Building', tier: 1 },
        { result: { id: BT.OAK_SLAB, count: 6 },        cost: { [ResourceType.WOOD]: 8 }, category: 'Building', tier: 1 },
        { result: { id: BT.COBBLE_SLAB, count: 6 },     cost: { [ResourceType.STONE]: 8 }, category: 'Building', tier: 1 },
        { result: { id: BT.BED, count: 1 },             cost: { [ResourceType.WOOD]: 15, [ResourceType.STRING]: 8 }, category: 'Building', tier: 1 },
        { result: { id: BT.DOOR, count: 1 },            cost: { [ResourceType.WOOD]: 12 }, category: 'Building', tier: 1 },
    );

    // Wool blocks (from string)
    RESOURCE_RECIPES.push(
        { result: { id: BT.WOOL_WHITE, count: 1 },  cost: { [ResourceType.STRING]: 6 }, category: 'Building', tier: 0 },
    );

    // ════════════ COMBAT & UTILITY ════════════
    RESOURCE_RECIPES.push(
        { result: { id: IT.STICK, count: 4 },           cost: { [ResourceType.WOOD]: 4 },   category: 'Utility', tier: 0 },
        { result: { id: IT.BUCKET, count: 1 },          cost: { [ResourceType.IRON]: 10 },  category: 'Utility', tier: 1 },
        { result: { id: IT.BOW, count: 1 },             cost: { [ResourceType.WOOD]: 12, [ResourceType.STRING]: 6 }, category: 'Combat', tier: 1 },
        { result: { id: IT.ARROW, count: 8 },           cost: { [ResourceType.WOOD]: 4, [ResourceType.FLINT]: 2, [ResourceType.FEATHER]: 2 }, category: 'Combat', tier: 0 },
        { result: { id: IT.FLINT_AND_STEEL, count: 1 }, cost: { [ResourceType.IRON]: 4, [ResourceType.FLINT]: 2 }, category: 'Utility', tier: 0 },
        { result: { id: BT.TNT, count: 1 },             cost: { [ResourceType.GUNPOWDER]: 10, [ResourceType.SAND]: 8 }, category: 'Combat', tier: 1 },
    );

    // ════════════ FOOD / COOKING ════════════
    RESOURCE_RECIPES.push(
        { result: { id: IT.BREAD, count: 1 },   cost: { [ResourceType.WHEAT]: 6 }, category: 'Food', tier: 0 },
        { result: { id: IT.BONE_MEAL, count: 3 }, cost: { [ResourceType.BONE]: 2 }, category: 'Utility', tier: 0 },
    );

    // ════════════ ADVANCED ════════════
    RESOURCE_RECIPES.push(
        { result: { id: BT.ENCHANTING_TABLE, count: 1 }, cost: { [ResourceType.DIAMOND]: 4, [ResourceType.OBSIDIAN]: 6, [ResourceType.LAPIS]: 4 }, category: 'Advanced', tier: 1 },
        { result: { id: IT.GOLDEN_APPLE, count: 1 },     cost: { [ResourceType.GOLD]: 20 }, category: 'Advanced', tier: 1 },
    );
}

/* ───── Recipe helpers ───── */

/** Get all recipe categories */
export function getRecipeCategories() {
    const cats = new Set();
    for (const r of RESOURCE_RECIPES) cats.add(r.category);
    return Array.from(cats);
}

/** Filter recipes by category and optional search term (matches result item name) */
export function filterRecipes(category, searchTerm, getNameFn) {
    return RESOURCE_RECIPES.filter(r => {
        if (category && r.category !== category) return false;
        if (searchTerm) {
            const name = getNameFn ? getNameFn(r.result.id) : '';
            if (!name.toLowerCase().includes(searchTerm.toLowerCase())) return false;
        }
        return true;
    });
}

/** Check if a recipe can be crafted given a resources map */
export function canCraft(recipe, resources) {
    for (const [res, amount] of Object.entries(recipe.cost)) {
        if ((resources[res] || 0) < amount) return false;
    }
    return true;
}

/** Consume resources for a recipe */
export function consumeCraft(recipe, resources) {
    for (const [res, amount] of Object.entries(recipe.cost)) {
        resources[res] = (resources[res] || 0) - amount;
        if (resources[res] < 0) resources[res] = 0;
    }
}

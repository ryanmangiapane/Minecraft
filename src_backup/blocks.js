/**
 * Block & item type definitions, drop tables, and utilities.
 */

export const BlockType = {
    AIR: 0,
    GRASS: 1,
    DIRT: 2,
    STONE: 3,
    SAND: 4,
    WATER: 5,
    LAVA: 24,
    WOOD: 6,
    LEAVES: 7,
    SNOW: 8,
    BEDROCK: 9,
    PLANKS: 10,
    COBBLESTONE: 11,
    CRAFTING_TABLE: 12,
    GLASS: 13,
    IRON_ORE: 14,
    COAL_ORE: 15,
    BRICK: 16,
    BOOKSHELF: 17,
    SANDSTONE: 18,
    GRAVEL: 19,
    FURNACE: 20,
    CHEST: 21,
    BED: 22,
    TORCH: 23,
};

// Item-only IDs (not placeable blocks, used in inventory/crafting)
export const ItemType = {
    STICK: 100,
    COAL: 101,
    IRON_INGOT: 102,
    DIAMOND: 103,
    WOODEN_PICKAXE: 104,
    STONE_PICKAXE: 105,
    WOODEN_SWORD: 106,
    STONE_SWORD: 107,
    WOODEN_AXE: 108,
    WOODEN_SHOVEL: 109,
    STONE_AXE: 116,
    STONE_SHOVEL: 117,
    IRON_PICKAXE: 118,
    IRON_AXE: 119,
    IRON_SWORD: 120,
    WATER_BUCKET: 121,
    BUCKET: 122,
    // Food
    APPLE: 110,
    BREAD: 111,
    COOKED_PORK: 112,
    RAW_PORK: 113,
    GOLDEN_APPLE: 114,
    MUSHROOM_STEW: 115,
};

// Block colors — top, side, bottom (RGB hex)
export const BlockData = {
    [BlockType.GRASS]:          { name: 'Grass',          top: 0x5da832, side: 0x8B6B3D, bottom: 0x8B6B3D, solid: true },
    [BlockType.DIRT]:           { name: 'Dirt',           top: 0x8B6B3D, side: 0x8B6B3D, bottom: 0x8B6B3D, solid: true },
    [BlockType.STONE]:          { name: 'Stone',          top: 0x888888, side: 0x888888, bottom: 0x888888, solid: true },
    [BlockType.SAND]:           { name: 'Sand',           top: 0xd4c484, side: 0xd4c484, bottom: 0xd4c484, solid: true },
    [BlockType.WATER]:          { name: 'Water',          top: 0x3366cc, side: 0x3366cc, bottom: 0x3366cc, solid: false },
    [BlockType.LAVA]:           { name: 'Lava',           top: 0xff6a00, side: 0xff4a00, bottom: 0xcc3300, solid: false },
    [BlockType.WOOD]:           { name: 'Wood',           top: 0x9c7c4e, side: 0x6b4c2a, bottom: 0x9c7c4e, solid: true },
    [BlockType.LEAVES]:         { name: 'Leaves',         top: 0x2d7a2d, side: 0x2d7a2d, bottom: 0x2d7a2d, solid: true },
    [BlockType.SNOW]:           { name: 'Snow',           top: 0xf0f0f0, side: 0xdcdcdc, bottom: 0xdcdcdc, solid: true },
    [BlockType.BEDROCK]:        { name: 'Bedrock',        top: 0x333333, side: 0x333333, bottom: 0x333333, solid: true },
    [BlockType.PLANKS]:         { name: 'Planks',         top: 0xbc9458, side: 0xbc9458, bottom: 0xbc9458, solid: true },
    [BlockType.COBBLESTONE]:    { name: 'Cobblestone',    top: 0x7a7a7a, side: 0x7a7a7a, bottom: 0x7a7a7a, solid: true },
    [BlockType.CRAFTING_TABLE]: { name: 'Crafting Table', top: 0xb08850, side: 0x8b5e3c, bottom: 0xbc9458, solid: true },
    [BlockType.GLASS]:          { name: 'Glass',          top: 0xc8e8f8, side: 0xc8e8f8, bottom: 0xc8e8f8, solid: true },
    [BlockType.IRON_ORE]:       { name: 'Iron Ore',       top: 0x8a8072, side: 0x8a8072, bottom: 0x8a8072, solid: true },
    [BlockType.COAL_ORE]:       { name: 'Coal Ore',       top: 0x606060, side: 0x606060, bottom: 0x606060, solid: true },
    [BlockType.BRICK]:          { name: 'Brick',          top: 0x8b4c3b, side: 0x8b4c3b, bottom: 0x8b4c3b, solid: true },
    [BlockType.BOOKSHELF]:      { name: 'Bookshelf',      top: 0xbc9458, side: 0x7a5c3a, bottom: 0xbc9458, solid: true },
    [BlockType.SANDSTONE]:      { name: 'Sandstone',      top: 0xe0d4a0, side: 0xd4c88c, bottom: 0xc8b878, solid: true },
    [BlockType.GRAVEL]:         { name: 'Gravel',         top: 0x7a7570, side: 0x7a7570, bottom: 0x7a7570, solid: true },
    [BlockType.FURNACE]:        { name: 'Furnace',        top: 0x6e6e6e, side: 0x5e5e5e, bottom: 0x6e6e6e, solid: true },
    [BlockType.CHEST]:          { name: 'Chest',          top: 0x9c7c4e, side: 0x8b6b3d, bottom: 0x9c7c4e, solid: true },
    [BlockType.BED]:            { name: 'Bed',            top: 0xaa2222, side: 0xbc9458, bottom: 0xbc9458, solid: true },
    [BlockType.TORCH]:          { name: 'Torch',          top: 0xffcc66, side: 0xa07a48, bottom: 0x805b2a, solid: false },
};

// Item-only data (not blocks — cannot be placed directly, used in crafting)
export const ItemData = {
    [ItemType.STICK]:           { name: 'Stick',            color: 0x9c7c4e },
    [ItemType.COAL]:            { name: 'Coal',             color: 0x222222 },
    [ItemType.IRON_INGOT]:      { name: 'Iron Ingot',       color: 0xd8d8d8 },
    [ItemType.DIAMOND]:         { name: 'Diamond',          color: 0x5de0e6 },
    [ItemType.WOODEN_PICKAXE]:  { name: 'Wooden Pickaxe',   color: 0xbc9458 },
    [ItemType.STONE_PICKAXE]:   { name: 'Stone Pickaxe',    color: 0x888888 },
    [ItemType.WOODEN_SWORD]:    { name: 'Wooden Sword',     color: 0xbc9458 },
    [ItemType.STONE_SWORD]:     { name: 'Stone Sword',      color: 0x888888 },
    [ItemType.WOODEN_AXE]:      { name: 'Wooden Axe',       color: 0xbc9458 },
    [ItemType.WOODEN_SHOVEL]:   { name: 'Wooden Shovel',    color: 0xbc9458 },
    [ItemType.STONE_AXE]:       { name: 'Stone Axe',        color: 0x888888 },
    [ItemType.STONE_SHOVEL]:    { name: 'Stone Shovel',     color: 0x888888 },
    [ItemType.IRON_PICKAXE]:    { name: 'Iron Pickaxe',     color: 0xd8d8d8 },
    [ItemType.IRON_AXE]:        { name: 'Iron Axe',         color: 0xd8d8d8 },
    [ItemType.IRON_SWORD]:      { name: 'Iron Sword',       color: 0xd8d8d8 },
    [ItemType.WATER_BUCKET]:    { name: 'Water Bucket',     color: 0x4a74d1 },
    [ItemType.BUCKET]:          { name: 'Bucket',           color: 0xb8c2cc },
    // Food
    [ItemType.APPLE]:           { name: 'Apple',            color: 0xcc2222 },
    [ItemType.BREAD]:           { name: 'Bread',            color: 0xc8a050 },
    [ItemType.COOKED_PORK]:     { name: 'Cooked Porkchop',  color: 0xc87850 },
    [ItemType.RAW_PORK]:        { name: 'Raw Porkchop',     color: 0xd8a0a0 },
    [ItemType.GOLDEN_APPLE]:    { name: 'Golden Apple',     color: 0xffd700 },
    [ItemType.MUSHROOM_STEW]:   { name: 'Mushroom Stew',    color: 0xa06040 },
};

/**
 * Food items — hunger restored (half-shanks) and saturation bonus.
 */
export const FoodData = {
    [ItemType.APPLE]:        { hunger: 4, saturation: 2.4 },
    [ItemType.BREAD]:        { hunger: 5, saturation: 6.0 },
    [ItemType.COOKED_PORK]:  { hunger: 8, saturation: 12.8 },
    [ItemType.RAW_PORK]:     { hunger: 3, saturation: 1.8 },
    [ItemType.GOLDEN_APPLE]: { hunger: 4, saturation: 9.6 },
    [ItemType.MUSHROOM_STEW]:{ hunger: 6, saturation: 7.2 },
};

export function isFood(id) {
    return FoodData[id] !== undefined;
}

/**
 * What item(s) does mining a block drop?
 * { id, count } — id can be a BlockType or ItemType
 */
export const BlockDrops = {
    [BlockType.GRASS]:          [{ id: BlockType.DIRT, count: 1 }],
    [BlockType.DIRT]:           [{ id: BlockType.DIRT, count: 1 }],
    [BlockType.STONE]:          [{ id: BlockType.COBBLESTONE, count: 1 }],
    [BlockType.SAND]:           [{ id: BlockType.SAND, count: 1 }],
    [BlockType.WOOD]:           [{ id: BlockType.WOOD, count: 1 }],
    [BlockType.LEAVES]:         [],  // sometimes drop sticks/apples
    [BlockType.SNOW]:           [{ id: BlockType.SNOW, count: 1 }],
    [BlockType.PLANKS]:         [{ id: BlockType.PLANKS, count: 1 }],
    [BlockType.COBBLESTONE]:    [{ id: BlockType.COBBLESTONE, count: 1 }],
    [BlockType.CRAFTING_TABLE]: [{ id: BlockType.CRAFTING_TABLE, count: 1 }],
    [BlockType.GLASS]:          [],  // glass breaks with no drop
    [BlockType.IRON_ORE]:       [{ id: BlockType.IRON_ORE, count: 1 }],
    [BlockType.COAL_ORE]:       [{ id: ItemType.COAL, count: 1 }],
    [BlockType.BRICK]:          [{ id: BlockType.BRICK, count: 1 }],
    [BlockType.BOOKSHELF]:      [{ id: BlockType.PLANKS, count: 3 }],
    [BlockType.SANDSTONE]:      [{ id: BlockType.SANDSTONE, count: 1 }],
    [BlockType.GRAVEL]:         [{ id: BlockType.GRAVEL, count: 1 }],
    [BlockType.FURNACE]:        [{ id: BlockType.FURNACE, count: 1 }],
    [BlockType.CHEST]:          [{ id: BlockType.CHEST, count: 1 }],
    [BlockType.BED]:            [{ id: BlockType.BED, count: 1 }],
    [BlockType.TORCH]:          [{ id: BlockType.TORCH, count: 1 }],
    [BlockType.LAVA]:           [],
};

/**
 * Get the display name for any item or block id.
 */
export function getItemName(id) {
    if (BlockData[id]) return BlockData[id].name;
    if (ItemData[id]) return ItemData[id].name;
    return '???';
}

/**
 * Get the display color for any item or block id.
 */
export function getItemColor(id) {
    if (BlockData[id]) return BlockData[id].top;
    if (ItemData[id]) return ItemData[id].color;
    return 0xff00ff;
}

/**
 * Is this id a placeable block?
 */
export function isPlaceable(id) {
    return id > 0 && id < 100 && BlockData[id] !== undefined && id !== BlockType.BEDROCK;
}

export function isBlockSolid(type) {
    if (type === BlockType.AIR) return false;
    return BlockData[type]?.solid ?? false;
}

// ——— Block Hardness (time in seconds to mine by hand) ———
// Higher = takes longer. 0 = instant. -1 = unbreakable.
export const BlockHardness = {
    [BlockType.GRASS]:          0.9,
    [BlockType.DIRT]:           0.75,
    [BlockType.STONE]:          4.5,
    [BlockType.SAND]:           0.75,
    [BlockType.WOOD]:           3.0,
    [BlockType.LEAVES]:         0.3,
    [BlockType.SNOW]:           0.3,
    [BlockType.BEDROCK]:        -1,
    [BlockType.PLANKS]:         3.0,
    [BlockType.COBBLESTONE]:    6.0,
    [BlockType.CRAFTING_TABLE]: 3.75,
    [BlockType.GLASS]:          0.45,
    [BlockType.IRON_ORE]:       9.0,
    [BlockType.COAL_ORE]:       4.5,
    [BlockType.BRICK]:          6.0,
    [BlockType.BOOKSHELF]:      2.25,
    [BlockType.SANDSTONE]:      3.0,
    [BlockType.GRAVEL]:         0.9,
    [BlockType.FURNACE]:        5.25,
    [BlockType.CHEST]:          3.75,
    [BlockType.BED]:            0.3,
    [BlockType.TORCH]:          0.05,
    [BlockType.LAVA]:           -1,
};

// ——— Block Categories (for tool effectiveness) ———
const PICKAXE_BLOCKS = new Set([
    BlockType.STONE, BlockType.COBBLESTONE, BlockType.IRON_ORE,
    BlockType.COAL_ORE, BlockType.BRICK, BlockType.SANDSTONE,
    BlockType.FURNACE,
]);
const AXE_BLOCKS = new Set([
    BlockType.WOOD, BlockType.PLANKS, BlockType.CRAFTING_TABLE,
    BlockType.BOOKSHELF, BlockType.CHEST,
]);
const SHOVEL_BLOCKS = new Set([
    BlockType.GRASS, BlockType.DIRT, BlockType.SAND,
    BlockType.GRAVEL, BlockType.SNOW,
]);

/**
 * Tool data: speed multiplier vs effective blocks, attack damage.
 * speedMultiplier: how many times faster vs matched blocks
 * damage: attack damage in half-hearts
 * effective: Set of BlockTypes this tool is good against
 */
export const ToolData = {
    [ItemType.WOODEN_PICKAXE]:  { speed: 2,   damage: 2, effective: PICKAXE_BLOCKS },
    [ItemType.STONE_PICKAXE]:   { speed: 4,   damage: 3, effective: PICKAXE_BLOCKS },
    [ItemType.IRON_PICKAXE]:    { speed: 6,   damage: 4, effective: PICKAXE_BLOCKS },
    [ItemType.WOODEN_AXE]:      { speed: 2,   damage: 4, effective: AXE_BLOCKS },
    [ItemType.STONE_AXE]:       { speed: 4,   damage: 5, effective: AXE_BLOCKS },
    [ItemType.IRON_AXE]:        { speed: 6,   damage: 6, effective: AXE_BLOCKS },
    [ItemType.WOODEN_SHOVEL]:   { speed: 2,   damage: 1, effective: SHOVEL_BLOCKS },
    [ItemType.STONE_SHOVEL]:    { speed: 4,   damage: 2, effective: SHOVEL_BLOCKS },
    [ItemType.WOODEN_SWORD]:    { speed: 1.5, damage: 5, effective: new Set() },
    [ItemType.STONE_SWORD]:     { speed: 1.5, damage: 6, effective: new Set() },
    [ItemType.IRON_SWORD]:      { speed: 1.5, damage: 7, effective: new Set() },
};

/**
 * Which tool category is required for a block to drop items?
 * 'pickaxe', 'axe', 'shovel', or null (no tool required).
 */
export function getRequiredToolType(blockType) {
    if (PICKAXE_BLOCKS.has(blockType)) return 'pickaxe';
    // Axe and shovel blocks don't *require* those tools to get drops
    return null;
}

/**
 * Minimum tool tier required to get drops from a block.
 * 0 = any tier, 1 = stone+, 2 = iron+.  null = no requirement.
 */
export const MinToolTier = {
    [BlockType.IRON_ORE]: 1,   // needs at least stone pickaxe
};

/**
 * Tool tier for each pickaxe/axe/shovel.
 */
export const ToolTier = {
    [ItemType.WOODEN_PICKAXE]: 0,
    [ItemType.STONE_PICKAXE]: 1,
    [ItemType.IRON_PICKAXE]: 2,
    [ItemType.WOODEN_AXE]: 0,
    [ItemType.STONE_AXE]: 1,
    [ItemType.IRON_AXE]: 2,
    [ItemType.WOODEN_SHOVEL]: 0,
    [ItemType.STONE_SHOVEL]: 1,
};

/**
 * Which tool category does a given tool item belong to?
 * Returns 'pickaxe', 'axe', 'shovel', 'sword', or null.
 */
export function getToolCategory(itemId) {
    if (!itemId) return null;
    const td = ToolData[itemId];
    if (!td) return null;
    if (td.effective === PICKAXE_BLOCKS) return 'pickaxe';
    if (td.effective === AXE_BLOCKS) return 'axe';
    if (td.effective === SHOVEL_BLOCKS) return 'shovel';
    return 'sword';
}

/**
 * Check whether the held tool satisfies the requirement to get drops from a block.
 * Returns true if the block will drop items.
 */
export function canGetDrop(blockType, heldItemId) {
    const req = getRequiredToolType(blockType);
    if (!req) return true; // no tool required

    const cat = getToolCategory(heldItemId);
    if (cat !== req) return false; // wrong tool type

    // Check minimum tier
    const minTier = MinToolTier[blockType];
    if (minTier !== undefined) {
        const tier = ToolTier[heldItemId];
        if (tier === undefined || tier < minTier) return false;
    }

    return true;
}

/**
 * Get the time (seconds) to mine a block given the held item.
 */
export function getMineTime(blockType, heldItemId) {
    const base = BlockHardness[blockType];
    if (base === undefined || base < 0) return -1; // unbreakable
    if (base === 0) return 0;

    const tool = heldItemId ? ToolData[heldItemId] : null;
    if (tool && tool.effective.has(blockType)) {
        return base / tool.speed;
    }
    return base;
}

export function isTool(id) {
    return ToolData[id] !== undefined;
}

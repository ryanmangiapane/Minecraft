/**
 * Block & item type definitions, drop tables, armor, XP data, and utilities.
 * MASSIVELY EXPANDED for Minecraft-like gameplay.
 */

export const BlockType = {
    AIR: 0,
    GRASS: 1,
    DIRT: 2,
    STONE: 3,
    SAND: 4,
    WATER: 5,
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
    LAVA: 24,
    // --- NEW BLOCKS ---
    DIAMOND_ORE: 25,
    GOLD_ORE: 26,
    OBSIDIAN: 27,
    NETHERRACK: 28,
    SOUL_SAND: 29,
    GLOWSTONE: 30,
    NETHER_BRICK: 31,
    CACTUS: 32,
    SUGAR_CANE: 33,
    FLOWER_DANDELION: 34,
    FLOWER_ROSE: 35,
    TALL_GRASS: 36,
    STONE_BRICKS: 37,
    MOSS_STONE: 38,
    CLAY: 39,
    FIRE: 40,
    PORTAL: 41,
    LADDER: 42,
    TNT: 43,
    EMERALD_ORE: 44,
    REDSTONE_ORE: 45,
    LAPIS_ORE: 46,
    MELON: 47,
    PUMPKIN: 48,
    JACK_O_LANTERN: 49,
    WOOL_WHITE: 50,
    WOOL_RED: 51,
    WOOL_BLUE: 52,
    WOOL_GREEN: 53,
    WOOL_YELLOW: 54,
    BIRCH_WOOD: 55,
    BIRCH_LEAVES: 56,
    SPRUCE_WOOD: 57,
    SPRUCE_LEAVES: 58,
    OAK_SLAB: 59,
    COBBLE_SLAB: 60,
    ENCHANTING_TABLE: 61,
    DOOR: 62,
    PLANK_BEAM_NS: 63,    // Oak plank — North-South (half-width on X axis)
    PLANK_BEAM_EW: 64,    // Oak plank — East-West (half-width on Z axis)
    BIRCH_PLANKS: 65,
    SPRUCE_PLANKS: 66,
    BIRCH_PLANK_BEAM_NS: 67,
    BIRCH_PLANK_BEAM_EW: 68,
    SPRUCE_PLANK_BEAM_NS: 69,
    SPRUCE_PLANK_BEAM_EW: 70,
    // Double planks (two side-by-side in one cell)
    PLANK_BEAM_NS_DOUBLE: 71,
    PLANK_BEAM_EW_DOUBLE: 72,
    BIRCH_PLANK_BEAM_NS_DOUBLE: 73,
    BIRCH_PLANK_BEAM_EW_DOUBLE: 74,
    SPRUCE_PLANK_BEAM_NS_DOUBLE: 75,
    SPRUCE_PLANK_BEAM_EW_DOUBLE: 76,
    // Vertical planks (wall panels) — NS: thin on Z, EW: thin on X
    VERT_PLANK_NS: 77,
    VERT_PLANK_EW: 78,
    BIRCH_VERT_PLANK_NS: 79,
    BIRCH_VERT_PLANK_EW: 80,
    SPRUCE_VERT_PLANK_NS: 81,
    SPRUCE_VERT_PLANK_EW: 82,
    // Double vertical planks
    VERT_PLANK_NS_DOUBLE: 83,
    VERT_PLANK_EW_DOUBLE: 84,
    BIRCH_VERT_PLANK_NS_DOUBLE: 85,
    BIRCH_VERT_PLANK_EW_DOUBLE: 86,
    SPRUCE_VERT_PLANK_NS_DOUBLE: 87,
    SPRUCE_VERT_PLANK_EW_DOUBLE: 88,
};

export const ItemType = {
    WOODEN_PICKAXE: 100,
    WOODEN_AXE: 101,
    WOODEN_SWORD: 102,
    STONE_PICKAXE: 103,
    STONE_AXE: 104,
    STONE_SWORD: 105,
    IRON_PICKAXE: 106,
    IRON_AXE: 107,
    IRON_SWORD: 108,
    WOODEN_SHOVEL: 109,
    APPLE: 110,
    COAL: 111,
    IRON_INGOT: 112,
    DIAMOND: 113,
    STICK: 114,
    BREAD: 115,
    STONE_SHOVEL: 116,
    IRON_SHOVEL: 117,
    BUCKET: 118,
    WATER_BUCKET: 119,
    WHEAT: 120,
    WHEAT_SEEDS: 121,
    RAW_PORK: 122,
    COOKED_PORK: 123,
    // --- NEW ITEMS ---
    DIAMOND_PICKAXE: 124,
    DIAMOND_AXE: 125,
    DIAMOND_SWORD: 126,
    DIAMOND_SHOVEL: 127,
    GOLD_INGOT: 128,
    GOLD_PICKAXE: 129,
    GOLD_AXE: 130,
    GOLD_SWORD: 131,
    GOLD_SHOVEL: 132,
    FLINT: 133,
    FLINT_AND_STEEL: 134,
    LAVA_BUCKET: 135,
    // Armor
    IRON_HELMET: 136,
    IRON_CHESTPLATE: 137,
    IRON_LEGGINGS: 138,
    IRON_BOOTS: 139,
    DIAMOND_HELMET: 140,
    DIAMOND_CHESTPLATE: 141,
    DIAMOND_LEGGINGS: 142,
    DIAMOND_BOOTS: 143,
    LEATHER: 144,
    LEATHER_HELMET: 145,
    LEATHER_CHESTPLATE: 146,
    LEATHER_LEGGINGS: 147,
    LEATHER_BOOTS: 148,
    GOLD_HELMET: 149,
    GOLD_CHESTPLATE: 150,
    GOLD_LEGGINGS: 151,
    GOLD_BOOTS: 152,
    // More items
    RAW_BEEF: 153,
    COOKED_BEEF: 154,
    RAW_CHICKEN: 155,
    COOKED_CHICKEN: 156,
    FEATHER: 157,
    ARROW: 158,
    BOW: 159,
    STRING: 160,
    BONE: 161,
    BONE_MEAL: 162,
    GUNPOWDER: 163,
    EMERALD: 164,
    REDSTONE: 165,
    LAPIS: 166,
    // Nature log items (dropped from trees)
    LOG: 200,
    LOG_PIECE_LARGE: 201,
    LOG_PIECE_MEDIUM: 202,
    LOG_PIECE_SMALL: 203,
    FALLEN_TREE: 204,
};

/* ---------- Block visual data (side/top/bottom colours) ---------- */
export const BlockData = {
    [BlockType.GRASS]:    { name: 'Grass', side: 0x8B7355, top: 0x5da832, bottom: 0x8B7355 },
    [BlockType.DIRT]:     { name: 'Dirt', side: 0x8B7355, top: 0x8B7355, bottom: 0x8B7355 },
    [BlockType.STONE]:    { name: 'Stone', side: 0x808080, top: 0x808080, bottom: 0x808080 },
    [BlockType.SAND]:     { name: 'Sand', side: 0xc2b280, top: 0xc2b280, bottom: 0xc2b280 },
    [BlockType.WATER]:    { name: 'Water', side: 0x3060ff, top: 0x3060ff, bottom: 0x3060ff },
    [BlockType.WOOD]:     { name: 'Oak Log', side: 0x4a2a10, top: 0xb8935a, bottom: 0xb8935a },
    [BlockType.LEAVES]:   { name: 'Oak Leaves', side: 0x2e6b1e, top: 0x3a8a24, bottom: 0x2e6b1e },
    [BlockType.SNOW]:     { name: 'Snow', side: 0xf0f0f0, top: 0xffffff, bottom: 0xe0e0e0 },
    [BlockType.BEDROCK]:  { name: 'Bedrock', side: 0x333333, top: 0x333333, bottom: 0x333333 },
    [BlockType.PLANKS]:   { name: 'Oak Plank Block', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.COBBLESTONE]: { name: 'Cobblestone', side: 0x7a7a7a, top: 0x7a7a7a, bottom: 0x7a7a7a },
    [BlockType.CRAFTING_TABLE]: { name: 'Crafting Table', side: 0x9e7e4e, top: 0xb8945f, bottom: 0xbc9862 },
    [BlockType.GLASS]:    { name: 'Glass', side: 0xc8e8ff, top: 0xc8e8ff, bottom: 0xc8e8ff },
    [BlockType.IRON_ORE]: { name: 'Iron Ore', side: 0x808080, top: 0x808080, bottom: 0x808080 },
    [BlockType.COAL_ORE]: { name: 'Coal Ore', side: 0x808080, top: 0x808080, bottom: 0x808080 },
    [BlockType.BRICK]:    { name: 'Bricks', side: 0xa04030, top: 0xa04030, bottom: 0xa04030 },
    [BlockType.BOOKSHELF]:{ name: 'Bookshelf', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.SANDSTONE]:{ name: 'Sandstone', side: 0xd4c590, top: 0xe0d5a0, bottom: 0xc2b280 },
    [BlockType.GRAVEL]:   { name: 'Gravel', side: 0x827e7a, top: 0x827e7a, bottom: 0x827e7a },
    [BlockType.FURNACE]:  { name: 'Furnace', side: 0x808080, top: 0x808080, bottom: 0x808080 },
    [BlockType.CHEST]:    { name: 'Chest', side: 0x8b6b2f, top: 0x8b6b2f, bottom: 0x8b6b2f },
    [BlockType.BED]:      { name: 'Bed', side: 0xa03030, top: 0xa03030, bottom: 0x8b6b2f },
    [BlockType.TORCH]:    { name: 'Torch', side: 0xffc880, top: 0xffe0a0, bottom: 0x6b4226 },
    [BlockType.LAVA]:     { name: 'Lava', side: 0xff4500, top: 0xff6020, bottom: 0xcc3600 },
    // New blocks
    [BlockType.DIAMOND_ORE]:  { name: 'Diamond Ore', side: 0x808080, top: 0x808080, bottom: 0x808080 },
    [BlockType.GOLD_ORE]:     { name: 'Gold Ore', side: 0x808080, top: 0x808080, bottom: 0x808080 },
    [BlockType.OBSIDIAN]:     { name: 'Obsidian', side: 0x1a0a2e, top: 0x1a0a2e, bottom: 0x1a0a2e },
    [BlockType.NETHERRACK]:   { name: 'Netherrack', side: 0x6b2020, top: 0x6b2020, bottom: 0x6b2020 },
    [BlockType.SOUL_SAND]:    { name: 'Soul Sand', side: 0x4a3828, top: 0x4a3828, bottom: 0x4a3828 },
    [BlockType.GLOWSTONE]:    { name: 'Glowstone', side: 0xccaa44, top: 0xddbb55, bottom: 0xccaa44 },
    [BlockType.NETHER_BRICK]: { name: 'Nether Brick', side: 0x301818, top: 0x301818, bottom: 0x301818 },
    [BlockType.CACTUS]:       { name: 'Cactus', side: 0x2e7d32, top: 0x4caf50, bottom: 0x2e7d32 },
    [BlockType.SUGAR_CANE]:   { name: 'Sugar Cane', side: 0x7cb342, top: 0x8bc34a, bottom: 0x7cb342 },
    [BlockType.FLOWER_DANDELION]: { name: 'Dandelion', side: 0xffeb3b, top: 0xffeb3b, bottom: 0x4caf50 },
    [BlockType.FLOWER_ROSE]:  { name: 'Rose', side: 0xf44336, top: 0xf44336, bottom: 0x4caf50 },
    [BlockType.TALL_GRASS]:   { name: 'Tall Grass', side: 0x5da832, top: 0x5da832, bottom: 0x5da832 },
    [BlockType.STONE_BRICKS]: { name: 'Stone Bricks', side: 0x7a7a7a, top: 0x7a7a7a, bottom: 0x7a7a7a },
    [BlockType.MOSS_STONE]:   { name: 'Mossy Cobblestone', side: 0x6a7a6a, top: 0x6a7a6a, bottom: 0x6a7a6a },
    [BlockType.CLAY]:         { name: 'Clay', side: 0x9ea3a8, top: 0x9ea3a8, bottom: 0x9ea3a8 },
    [BlockType.FIRE]:         { name: 'Fire', side: 0xff4400, top: 0xffaa00, bottom: 0xff2200 },
    [BlockType.PORTAL]:       { name: 'Nether Portal', side: 0x7700cc, top: 0x9900ff, bottom: 0x5500aa },
    [BlockType.LADDER]:       { name: 'Ladder', side: 0x8b6b2f, top: 0x8b6b2f, bottom: 0x8b6b2f },
    [BlockType.TNT]:          { name: 'TNT', side: 0xcc2020, top: 0x808080, bottom: 0xcc2020 },
    [BlockType.EMERALD_ORE]:  { name: 'Emerald Ore', side: 0x808080, top: 0x808080, bottom: 0x808080 },
    [BlockType.REDSTONE_ORE]: { name: 'Redstone Ore', side: 0x808080, top: 0x808080, bottom: 0x808080 },
    [BlockType.LAPIS_ORE]:    { name: 'Lapis Lazuli Ore', side: 0x808080, top: 0x808080, bottom: 0x808080 },
    [BlockType.MELON]:        { name: 'Melon', side: 0x6b8b23, top: 0x8baf23, bottom: 0x6b8b23 },
    [BlockType.PUMPKIN]:      { name: 'Pumpkin', side: 0xcc7722, top: 0x6b8b23, bottom: 0xcc7722 },
    [BlockType.JACK_O_LANTERN]: { name: 'Jack o\'Lantern', side: 0xcc7722, top: 0x6b8b23, bottom: 0xcc7722 },
    [BlockType.WOOL_WHITE]:   { name: 'White Wool', side: 0xe8e8e8, top: 0xe8e8e8, bottom: 0xe8e8e8 },
    [BlockType.WOOL_RED]:     { name: 'Red Wool', side: 0xa02020, top: 0xa02020, bottom: 0xa02020 },
    [BlockType.WOOL_BLUE]:    { name: 'Blue Wool', side: 0x2040a0, top: 0x2040a0, bottom: 0x2040a0 },
    [BlockType.WOOL_GREEN]:   { name: 'Green Wool', side: 0x30802a, top: 0x30802a, bottom: 0x30802a },
    [BlockType.WOOL_YELLOW]:  { name: 'Yellow Wool', side: 0xc8b820, top: 0xc8b820, bottom: 0xc8b820 },
    [BlockType.BIRCH_WOOD]:   { name: 'Birch Log', side: 0xd8d0b8, top: 0xc4ab78, bottom: 0xc4ab78 },
    [BlockType.BIRCH_LEAVES]: { name: 'Birch Leaves', side: 0x4a9930, top: 0x58ab3a, bottom: 0x4a9930 },
    [BlockType.SPRUCE_WOOD]:  { name: 'Spruce Log', side: 0x2a1a0a, top: 0x5a3a20, bottom: 0x5a3a20 },
    [BlockType.SPRUCE_LEAVES]:{ name: 'Spruce Leaves', side: 0x1a4a20, top: 0x2a5a2a, bottom: 0x1a4a20 },
    [BlockType.OAK_SLAB]:     { name: 'Oak Slab', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.COBBLE_SLAB]:  { name: 'Cobblestone Slab', side: 0x7a7a7a, top: 0x7a7a7a, bottom: 0x7a7a7a },
    [BlockType.ENCHANTING_TABLE]: { name: 'Enchanting Table', side: 0x2a1a3a, top: 0x801010, bottom: 0x2a1a3a },
    [BlockType.PLANK_BEAM_NS]: { name: 'Oak Plank', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.PLANK_BEAM_EW]: { name: 'Oak Plank', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.BIRCH_PLANKS]:  { name: 'Birch Plank Block', side: 0xd4c49a, top: 0xd4c49a, bottom: 0xd4c49a },
    [BlockType.SPRUCE_PLANKS]: { name: 'Spruce Plank Block', side: 0x7a5a30, top: 0x7a5a30, bottom: 0x7a5a30 },
    [BlockType.BIRCH_PLANK_BEAM_NS]: { name: 'Birch Plank', side: 0xd4c49a, top: 0xd4c49a, bottom: 0xd4c49a },
    [BlockType.BIRCH_PLANK_BEAM_EW]: { name: 'Birch Plank', side: 0xd4c49a, top: 0xd4c49a, bottom: 0xd4c49a },
    [BlockType.SPRUCE_PLANK_BEAM_NS]: { name: 'Spruce Plank', side: 0x7a5a30, top: 0x7a5a30, bottom: 0x7a5a30 },
    [BlockType.SPRUCE_PLANK_BEAM_EW]: { name: 'Spruce Plank', side: 0x7a5a30, top: 0x7a5a30, bottom: 0x7a5a30 },
    [BlockType.PLANK_BEAM_NS_DOUBLE]: { name: 'Oak Plank x2', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.PLANK_BEAM_EW_DOUBLE]: { name: 'Oak Plank x2', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE]: { name: 'Birch Plank x2', side: 0xd4c49a, top: 0xd4c49a, bottom: 0xd4c49a },
    [BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE]: { name: 'Birch Plank x2', side: 0xd4c49a, top: 0xd4c49a, bottom: 0xd4c49a },
    [BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE]: { name: 'Spruce Plank x2', side: 0x7a5a30, top: 0x7a5a30, bottom: 0x7a5a30 },
    [BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE]: { name: 'Spruce Plank x2', side: 0x7a5a30, top: 0x7a5a30, bottom: 0x7a5a30 },
    // Vertical planks
    [BlockType.VERT_PLANK_NS]: { name: 'Oak Wall Plank', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.VERT_PLANK_EW]: { name: 'Oak Wall Plank', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.BIRCH_VERT_PLANK_NS]: { name: 'Birch Wall Plank', side: 0xd4c49a, top: 0xd4c49a, bottom: 0xd4c49a },
    [BlockType.BIRCH_VERT_PLANK_EW]: { name: 'Birch Wall Plank', side: 0xd4c49a, top: 0xd4c49a, bottom: 0xd4c49a },
    [BlockType.SPRUCE_VERT_PLANK_NS]: { name: 'Spruce Wall Plank', side: 0x7a5a30, top: 0x7a5a30, bottom: 0x7a5a30 },
    [BlockType.SPRUCE_VERT_PLANK_EW]: { name: 'Spruce Wall Plank', side: 0x7a5a30, top: 0x7a5a30, bottom: 0x7a5a30 },
    [BlockType.VERT_PLANK_NS_DOUBLE]: { name: 'Oak Wall Plank x2', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.VERT_PLANK_EW_DOUBLE]: { name: 'Oak Wall Plank x2', side: 0xbc9862, top: 0xbc9862, bottom: 0xbc9862 },
    [BlockType.BIRCH_VERT_PLANK_NS_DOUBLE]: { name: 'Birch Wall Plank x2', side: 0xd4c49a, top: 0xd4c49a, bottom: 0xd4c49a },
    [BlockType.BIRCH_VERT_PLANK_EW_DOUBLE]: { name: 'Birch Wall Plank x2', side: 0xd4c49a, top: 0xd4c49a, bottom: 0xd4c49a },
    [BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE]: { name: 'Spruce Wall Plank x2', side: 0x7a5a30, top: 0x7a5a30, bottom: 0x7a5a30 },
    [BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE]: { name: 'Spruce Wall Plank x2', side: 0x7a5a30, top: 0x7a5a30, bottom: 0x7a5a30 },
};

/* ---------- Block drops ---------- */
export const BlockDrops = {
    [BlockType.GRASS]:    [{ type: BlockType.DIRT, count: 1 }],
    [BlockType.DIRT]:     [{ type: BlockType.DIRT, count: 1 }],
    [BlockType.STONE]:    [{ type: BlockType.COBBLESTONE, count: 1 }],
    [BlockType.SAND]:     [{ type: BlockType.SAND, count: 1 }],
    [BlockType.WOOD]:     [{ type: BlockType.WOOD, count: 1 }],
    [BlockType.LEAVES]:   [], // random apple/stick
    [BlockType.SNOW]:     [{ type: BlockType.SNOW, count: 1 }],
    [BlockType.PLANKS]:   [{ type: BlockType.PLANKS, count: 1 }],
    [BlockType.COBBLESTONE]: [{ type: BlockType.COBBLESTONE, count: 1 }],
    [BlockType.CRAFTING_TABLE]: [{ type: BlockType.CRAFTING_TABLE, count: 1 }],
    [BlockType.GLASS]:    [],
    [BlockType.IRON_ORE]: [{ type: BlockType.IRON_ORE, count: 1 }],
    [BlockType.COAL_ORE]: [{ type: ItemType.COAL, count: 1 }],
    [BlockType.BRICK]:    [{ type: BlockType.BRICK, count: 1 }],
    [BlockType.BOOKSHELF]:[{ type: BlockType.PLANKS, count: 3 }],
    [BlockType.SANDSTONE]:[{ type: BlockType.SANDSTONE, count: 1 }],
    [BlockType.GRAVEL]:   [{ type: BlockType.GRAVEL, count: 1 }], // 10% flint
    [BlockType.FURNACE]:  [{ type: BlockType.FURNACE, count: 1 }],
    [BlockType.CHEST]:    [{ type: BlockType.CHEST, count: 1 }],
    [BlockType.BED]:      [{ type: BlockType.BED, count: 1 }],
    [BlockType.TORCH]:    [{ type: BlockType.TORCH, count: 1 }],
    // New block drops
    [BlockType.DIAMOND_ORE]:  [{ type: ItemType.DIAMOND, count: 1 }],
    [BlockType.GOLD_ORE]:     [{ type: BlockType.GOLD_ORE, count: 1 }],
    [BlockType.OBSIDIAN]:     [{ type: BlockType.OBSIDIAN, count: 1 }],
    [BlockType.NETHERRACK]:   [{ type: BlockType.NETHERRACK, count: 1 }],
    [BlockType.SOUL_SAND]:    [{ type: BlockType.SOUL_SAND, count: 1 }],
    [BlockType.GLOWSTONE]:    [{ type: BlockType.GLOWSTONE, count: 1 }],
    [BlockType.NETHER_BRICK]: [{ type: BlockType.NETHER_BRICK, count: 1 }],
    [BlockType.CACTUS]:       [{ type: BlockType.CACTUS, count: 1 }],
    [BlockType.SUGAR_CANE]:   [{ type: BlockType.SUGAR_CANE, count: 1 }],
    [BlockType.FLOWER_DANDELION]: [{ type: BlockType.FLOWER_DANDELION, count: 1 }],
    [BlockType.FLOWER_ROSE]:  [{ type: BlockType.FLOWER_ROSE, count: 1 }],
    [BlockType.TALL_GRASS]:   [], // chance of wheat seeds
    [BlockType.STONE_BRICKS]: [{ type: BlockType.STONE_BRICKS, count: 1 }],
    [BlockType.MOSS_STONE]:   [{ type: BlockType.MOSS_STONE, count: 1 }],
    [BlockType.CLAY]:         [{ type: BlockType.CLAY, count: 1 }],
    [BlockType.FIRE]:         [],
    [BlockType.PORTAL]:       [],
    [BlockType.LADDER]:       [{ type: BlockType.LADDER, count: 1 }],
    [BlockType.TNT]:          [{ type: BlockType.TNT, count: 1 }],
    [BlockType.EMERALD_ORE]:  [{ type: ItemType.EMERALD, count: 1 }],
    [BlockType.REDSTONE_ORE]: [{ type: ItemType.REDSTONE, count: 1, countMax: 5 }],
    [BlockType.LAPIS_ORE]:    [{ type: ItemType.LAPIS, count: 4, countMax: 8 }],
    [BlockType.MELON]:        [{ type: BlockType.MELON, count: 1 }],
    [BlockType.PUMPKIN]:      [{ type: BlockType.PUMPKIN, count: 1 }],
    [BlockType.JACK_O_LANTERN]: [{ type: BlockType.JACK_O_LANTERN, count: 1 }],
    [BlockType.WOOL_WHITE]:   [{ type: BlockType.WOOL_WHITE, count: 1 }],
    [BlockType.WOOL_RED]:     [{ type: BlockType.WOOL_RED, count: 1 }],
    [BlockType.WOOL_BLUE]:    [{ type: BlockType.WOOL_BLUE, count: 1 }],
    [BlockType.WOOL_GREEN]:   [{ type: BlockType.WOOL_GREEN, count: 1 }],
    [BlockType.WOOL_YELLOW]:  [{ type: BlockType.WOOL_YELLOW, count: 1 }],
    [BlockType.BIRCH_WOOD]:   [{ type: BlockType.BIRCH_WOOD, count: 1 }],
    [BlockType.BIRCH_LEAVES]: [],
    [BlockType.SPRUCE_WOOD]:  [{ type: BlockType.SPRUCE_WOOD, count: 1 }],
    [BlockType.SPRUCE_LEAVES]:[],
    [BlockType.OAK_SLAB]:     [{ type: BlockType.OAK_SLAB, count: 1 }],
    [BlockType.COBBLE_SLAB]:  [{ type: BlockType.COBBLE_SLAB, count: 1 }],
    [BlockType.ENCHANTING_TABLE]: [{ type: BlockType.ENCHANTING_TABLE, count: 1 }],
    [BlockType.PLANK_BEAM_NS]: [{ type: BlockType.PLANK_BEAM_NS, count: 1 }],
    [BlockType.PLANK_BEAM_EW]: [{ type: BlockType.PLANK_BEAM_NS, count: 1 }],
    [BlockType.BIRCH_PLANKS]:  [{ type: BlockType.BIRCH_PLANKS, count: 1 }],
    [BlockType.SPRUCE_PLANKS]: [{ type: BlockType.SPRUCE_PLANKS, count: 1 }],
    [BlockType.BIRCH_PLANK_BEAM_NS]: [{ type: BlockType.BIRCH_PLANK_BEAM_NS, count: 1 }],
    [BlockType.BIRCH_PLANK_BEAM_EW]: [{ type: BlockType.BIRCH_PLANK_BEAM_NS, count: 1 }],
    [BlockType.SPRUCE_PLANK_BEAM_NS]: [{ type: BlockType.SPRUCE_PLANK_BEAM_NS, count: 1 }],
    [BlockType.SPRUCE_PLANK_BEAM_EW]: [{ type: BlockType.SPRUCE_PLANK_BEAM_NS, count: 1 }],
    [BlockType.PLANK_BEAM_NS_DOUBLE]: [{ type: BlockType.PLANK_BEAM_NS, count: 2 }],
    [BlockType.PLANK_BEAM_EW_DOUBLE]: [{ type: BlockType.PLANK_BEAM_NS, count: 2 }],
    [BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE]: [{ type: BlockType.BIRCH_PLANK_BEAM_NS, count: 2 }],
    [BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE]: [{ type: BlockType.BIRCH_PLANK_BEAM_NS, count: 2 }],
    [BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE]: [{ type: BlockType.SPRUCE_PLANK_BEAM_NS, count: 2 }],
    [BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE]: [{ type: BlockType.SPRUCE_PLANK_BEAM_NS, count: 2 }],
    // Vertical planks
    [BlockType.VERT_PLANK_NS]: [{ type: BlockType.VERT_PLANK_NS, count: 1 }],
    [BlockType.VERT_PLANK_EW]: [{ type: BlockType.VERT_PLANK_NS, count: 1 }],
    [BlockType.BIRCH_VERT_PLANK_NS]: [{ type: BlockType.BIRCH_VERT_PLANK_NS, count: 1 }],
    [BlockType.BIRCH_VERT_PLANK_EW]: [{ type: BlockType.BIRCH_VERT_PLANK_NS, count: 1 }],
    [BlockType.SPRUCE_VERT_PLANK_NS]: [{ type: BlockType.SPRUCE_VERT_PLANK_NS, count: 1 }],
    [BlockType.SPRUCE_VERT_PLANK_EW]: [{ type: BlockType.SPRUCE_VERT_PLANK_NS, count: 1 }],
    [BlockType.VERT_PLANK_NS_DOUBLE]: [{ type: BlockType.VERT_PLANK_NS, count: 2 }],
    [BlockType.VERT_PLANK_EW_DOUBLE]: [{ type: BlockType.VERT_PLANK_NS, count: 2 }],
    [BlockType.BIRCH_VERT_PLANK_NS_DOUBLE]: [{ type: BlockType.BIRCH_VERT_PLANK_NS, count: 2 }],
    [BlockType.BIRCH_VERT_PLANK_EW_DOUBLE]: [{ type: BlockType.BIRCH_VERT_PLANK_NS, count: 2 }],
    [BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE]: [{ type: BlockType.SPRUCE_VERT_PLANK_NS, count: 2 }],
    [BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE]: [{ type: BlockType.SPRUCE_VERT_PLANK_NS, count: 2 }],
};

/* ---------- Block hardness (break time seconds) ---------- */
export const BlockHardness = {
    [BlockType.DIRT]: 0.5, [BlockType.GRASS]: 0.6, [BlockType.SAND]: 0.5,
    [BlockType.STONE]: 1.5, [BlockType.COBBLESTONE]: 2.0, [BlockType.WOOD]: 2.0,
    [BlockType.LEAVES]: 0.2, [BlockType.SNOW]: 0.3, [BlockType.PLANKS]: 2.0,
    [BlockType.CRAFTING_TABLE]: 2.5, [BlockType.GLASS]: 0.3,
    [BlockType.IRON_ORE]: 3.0, [BlockType.COAL_ORE]: 3.0,
    [BlockType.BRICK]: 2.0, [BlockType.BOOKSHELF]: 1.5,
    [BlockType.SANDSTONE]: 0.8, [BlockType.GRAVEL]: 0.6,
    [BlockType.FURNACE]: 3.5, [BlockType.CHEST]: 2.5,
    [BlockType.BED]: 0.2, [BlockType.TORCH]: 0.0,
    [BlockType.LAVA]: 100,
    // New blocks
    [BlockType.DIAMOND_ORE]: 3.0, [BlockType.GOLD_ORE]: 3.0,
    [BlockType.OBSIDIAN]: 50.0,
    [BlockType.NETHERRACK]: 0.4, [BlockType.SOUL_SAND]: 0.5,
    [BlockType.GLOWSTONE]: 0.3, [BlockType.NETHER_BRICK]: 2.0,
    [BlockType.CACTUS]: 0.4, [BlockType.SUGAR_CANE]: 0.0,
    [BlockType.FLOWER_DANDELION]: 0.0, [BlockType.FLOWER_ROSE]: 0.0,
    [BlockType.TALL_GRASS]: 0.0,
    [BlockType.STONE_BRICKS]: 1.5, [BlockType.MOSS_STONE]: 2.0,
    [BlockType.CLAY]: 0.6, [BlockType.FIRE]: 0.0, [BlockType.PORTAL]: 100,
    [BlockType.LADDER]: 0.4, [BlockType.TNT]: 0.0,
    [BlockType.EMERALD_ORE]: 3.0, [BlockType.REDSTONE_ORE]: 3.0,
    [BlockType.LAPIS_ORE]: 3.0,
    [BlockType.MELON]: 1.0, [BlockType.PUMPKIN]: 1.0,
    [BlockType.JACK_O_LANTERN]: 1.0,
    [BlockType.WOOL_WHITE]: 0.8, [BlockType.WOOL_RED]: 0.8,
    [BlockType.WOOL_BLUE]: 0.8, [BlockType.WOOL_GREEN]: 0.8,
    [BlockType.WOOL_YELLOW]: 0.8,
    [BlockType.BIRCH_WOOD]: 2.0, [BlockType.BIRCH_LEAVES]: 0.2,
    [BlockType.SPRUCE_WOOD]: 2.0, [BlockType.SPRUCE_LEAVES]: 0.2,
    [BlockType.OAK_SLAB]: 2.0, [BlockType.COBBLE_SLAB]: 2.0,
    [BlockType.ENCHANTING_TABLE]: 5.0,
    [BlockType.PLANK_BEAM_NS]: 2.0, [BlockType.PLANK_BEAM_EW]: 2.0,
    [BlockType.BIRCH_PLANKS]: 2.0, [BlockType.SPRUCE_PLANKS]: 2.0,
    [BlockType.BIRCH_PLANK_BEAM_NS]: 2.0, [BlockType.BIRCH_PLANK_BEAM_EW]: 2.0,
    [BlockType.SPRUCE_PLANK_BEAM_NS]: 2.0, [BlockType.SPRUCE_PLANK_BEAM_EW]: 2.0,
    [BlockType.PLANK_BEAM_NS_DOUBLE]: 2.0, [BlockType.PLANK_BEAM_EW_DOUBLE]: 2.0,
    [BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE]: 2.0, [BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE]: 2.0,
    [BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE]: 2.0, [BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE]: 2.0,
    // Vertical planks
    [BlockType.VERT_PLANK_NS]: 2.0, [BlockType.VERT_PLANK_EW]: 2.0,
    [BlockType.BIRCH_VERT_PLANK_NS]: 2.0, [BlockType.BIRCH_VERT_PLANK_EW]: 2.0,
    [BlockType.SPRUCE_VERT_PLANK_NS]: 2.0, [BlockType.SPRUCE_VERT_PLANK_EW]: 2.0,
    [BlockType.VERT_PLANK_NS_DOUBLE]: 2.0, [BlockType.VERT_PLANK_EW_DOUBLE]: 2.0,
    [BlockType.BIRCH_VERT_PLANK_NS_DOUBLE]: 2.0, [BlockType.BIRCH_VERT_PLANK_EW_DOUBLE]: 2.0,
    [BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE]: 2.0, [BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE]: 2.0,
};

/* ---------- Tool tiers and data ---------- */
export const ToolTier = { WOOD: 0, STONE: 1, IRON: 2, DIAMOND: 3, GOLD: 4 };

export const ToolData = {
    [ItemType.WOODEN_PICKAXE]: { type: 'pickaxe', tier: ToolTier.WOOD, speed: 1.2, damage: 2 },
    [ItemType.STONE_PICKAXE]:  { type: 'pickaxe', tier: ToolTier.STONE, speed: 1.5, damage: 3 },
    [ItemType.IRON_PICKAXE]:   { type: 'pickaxe', tier: ToolTier.IRON, speed: 2.0, damage: 4 },
    [ItemType.DIAMOND_PICKAXE]:{ type: 'pickaxe', tier: ToolTier.DIAMOND, speed: 2.5, damage: 5 },
    [ItemType.GOLD_PICKAXE]:   { type: 'pickaxe', tier: ToolTier.GOLD, speed: 3.0, damage: 2 },
    [ItemType.WOODEN_AXE]:     { type: 'axe', tier: ToolTier.WOOD, speed: 1.2, damage: 3 },
    [ItemType.STONE_AXE]:      { type: 'axe', tier: ToolTier.STONE, speed: 1.5, damage: 4 },
    [ItemType.IRON_AXE]:       { type: 'axe', tier: ToolTier.IRON, speed: 2.0, damage: 5 },
    [ItemType.DIAMOND_AXE]:    { type: 'axe', tier: ToolTier.DIAMOND, speed: 2.5, damage: 6 },
    [ItemType.GOLD_AXE]:       { type: 'axe', tier: ToolTier.GOLD, speed: 3.0, damage: 3 },
    [ItemType.WOODEN_SWORD]:   { type: 'sword', tier: ToolTier.WOOD, speed: 1.0, damage: 4 },
    [ItemType.STONE_SWORD]:    { type: 'sword', tier: ToolTier.STONE, speed: 1.0, damage: 5 },
    [ItemType.IRON_SWORD]:     { type: 'sword', tier: ToolTier.IRON, speed: 1.0, damage: 6 },
    [ItemType.DIAMOND_SWORD]:  { type: 'sword', tier: ToolTier.DIAMOND, speed: 1.0, damage: 7 },
    [ItemType.GOLD_SWORD]:     { type: 'sword', tier: ToolTier.GOLD, speed: 1.0, damage: 4 },
    [ItemType.WOODEN_SHOVEL]:  { type: 'shovel', tier: ToolTier.WOOD, speed: 1.2, damage: 1 },
    [ItemType.STONE_SHOVEL]:   { type: 'shovel', tier: ToolTier.STONE, speed: 1.5, damage: 2 },
    [ItemType.IRON_SHOVEL]:    { type: 'shovel', tier: ToolTier.IRON, speed: 2.0, damage: 3 },
    [ItemType.DIAMOND_SHOVEL]: { type: 'shovel', tier: ToolTier.DIAMOND, speed: 2.5, damage: 4 },
    [ItemType.GOLD_SHOVEL]:    { type: 'shovel', tier: ToolTier.GOLD, speed: 3.0, damage: 1 },
};

/* ---------- Min tool tier for certain blocks ---------- */
export const MinToolTier = {
    [BlockType.IRON_ORE]:    ToolTier.STONE,
    [BlockType.GOLD_ORE]:    ToolTier.IRON,
    [BlockType.DIAMOND_ORE]: ToolTier.IRON,
    [BlockType.EMERALD_ORE]: ToolTier.IRON,
    [BlockType.REDSTONE_ORE]:ToolTier.IRON,
    [BlockType.LAPIS_ORE]:   ToolTier.STONE,
    [BlockType.OBSIDIAN]:    ToolTier.DIAMOND,
};

/* ---------- Food data ---------- */
export const FoodData = {
    [ItemType.APPLE]:        { hunger: 4, saturation: 2.4 },
    [ItemType.BREAD]:        { hunger: 5, saturation: 6.0 },
    [ItemType.RAW_PORK]:     { hunger: 3, saturation: 1.8 },
    [ItemType.COOKED_PORK]:  { hunger: 8, saturation: 12.8 },
    [ItemType.RAW_BEEF]:     { hunger: 3, saturation: 1.8 },
    [ItemType.COOKED_BEEF]:  { hunger: 8, saturation: 12.8 },
    [ItemType.RAW_CHICKEN]:  { hunger: 2, saturation: 1.2 },
    [ItemType.COOKED_CHICKEN]:{ hunger: 6, saturation: 7.2 },
};

/* ---------- Smelting recipes ---------- */
export const SmeltingRecipes = {
    [BlockType.IRON_ORE]:   ItemType.IRON_INGOT,
    [BlockType.GOLD_ORE]:   ItemType.GOLD_INGOT,
    [ItemType.RAW_PORK]:    ItemType.COOKED_PORK,
    [ItemType.RAW_BEEF]:    ItemType.COOKED_BEEF,
    [ItemType.RAW_CHICKEN]: ItemType.COOKED_CHICKEN,
    [BlockType.SAND]:       BlockType.GLASS,
    [BlockType.COBBLESTONE]:BlockType.STONE,
    [BlockType.CLAY]:       BlockType.BRICK,
};

/* ---------- Fuel values (ticks) ---------- */
export const FuelValues = {
    [BlockType.WOOD]:   300, [BlockType.BIRCH_WOOD]: 300, [BlockType.SPRUCE_WOOD]: 300,
    [BlockType.PLANKS]: 300, [ItemType.COAL]: 1600, [ItemType.STICK]: 100,
    [BlockType.BOOKSHELF]: 300, [BlockType.CRAFTING_TABLE]: 300,
    [BlockType.CHEST]: 300, [BlockType.LADDER]: 300,
    [BlockType.WOOL_WHITE]: 100, [BlockType.WOOL_RED]: 100,
    [BlockType.WOOL_BLUE]: 100, [BlockType.WOOL_GREEN]: 100,
    [BlockType.WOOL_YELLOW]: 100,
    [BlockType.PLANK_BEAM_NS]: 300, [BlockType.PLANK_BEAM_EW]: 300,
    [BlockType.BIRCH_PLANKS]: 300, [BlockType.SPRUCE_PLANKS]: 300,
    [BlockType.BIRCH_PLANK_BEAM_NS]: 300, [BlockType.BIRCH_PLANK_BEAM_EW]: 300,
    [BlockType.SPRUCE_PLANK_BEAM_NS]: 300, [BlockType.SPRUCE_PLANK_BEAM_EW]: 300,
    [BlockType.PLANK_BEAM_NS_DOUBLE]: 300, [BlockType.PLANK_BEAM_EW_DOUBLE]: 300,
    [BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE]: 300, [BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE]: 300,
    [BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE]: 300, [BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE]: 300,
    // Vertical planks
    [BlockType.VERT_PLANK_NS]: 300, [BlockType.VERT_PLANK_EW]: 300,
    [BlockType.BIRCH_VERT_PLANK_NS]: 300, [BlockType.BIRCH_VERT_PLANK_EW]: 300,
    [BlockType.SPRUCE_VERT_PLANK_NS]: 300, [BlockType.SPRUCE_VERT_PLANK_EW]: 300,
    [BlockType.VERT_PLANK_NS_DOUBLE]: 300, [BlockType.VERT_PLANK_EW_DOUBLE]: 300,
    [BlockType.BIRCH_VERT_PLANK_NS_DOUBLE]: 300, [BlockType.BIRCH_VERT_PLANK_EW_DOUBLE]: 300,
    [BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE]: 300, [BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE]: 300,
};

/* ---------- Armor system ---------- */
export const ArmorSlot = { HELMET: 0, CHESTPLATE: 1, LEGGINGS: 2, BOOTS: 3 };

export const ArmorData = {
    // Leather
    [ItemType.LEATHER_HELMET]:     { slot: ArmorSlot.HELMET,     defense: 1, material: 'leather' },
    [ItemType.LEATHER_CHESTPLATE]: { slot: ArmorSlot.CHESTPLATE, defense: 3, material: 'leather' },
    [ItemType.LEATHER_LEGGINGS]:   { slot: ArmorSlot.LEGGINGS,   defense: 2, material: 'leather' },
    [ItemType.LEATHER_BOOTS]:      { slot: ArmorSlot.BOOTS,      defense: 1, material: 'leather' },
    // Iron
    [ItemType.IRON_HELMET]:     { slot: ArmorSlot.HELMET,     defense: 2, material: 'iron' },
    [ItemType.IRON_CHESTPLATE]: { slot: ArmorSlot.CHESTPLATE, defense: 6, material: 'iron' },
    [ItemType.IRON_LEGGINGS]:   { slot: ArmorSlot.LEGGINGS,   defense: 5, material: 'iron' },
    [ItemType.IRON_BOOTS]:      { slot: ArmorSlot.BOOTS,      defense: 2, material: 'iron' },
    // Gold
    [ItemType.GOLD_HELMET]:     { slot: ArmorSlot.HELMET,     defense: 2, material: 'gold' },
    [ItemType.GOLD_CHESTPLATE]: { slot: ArmorSlot.CHESTPLATE, defense: 5, material: 'gold' },
    [ItemType.GOLD_LEGGINGS]:   { slot: ArmorSlot.LEGGINGS,   defense: 3, material: 'gold' },
    [ItemType.GOLD_BOOTS]:      { slot: ArmorSlot.BOOTS,      defense: 1, material: 'gold' },
    // Diamond
    [ItemType.DIAMOND_HELMET]:     { slot: ArmorSlot.HELMET,     defense: 3, material: 'diamond' },
    [ItemType.DIAMOND_CHESTPLATE]: { slot: ArmorSlot.CHESTPLATE, defense: 8, material: 'diamond' },
    [ItemType.DIAMOND_LEGGINGS]:   { slot: ArmorSlot.LEGGINGS,   defense: 6, material: 'diamond' },
    [ItemType.DIAMOND_BOOTS]:      { slot: ArmorSlot.BOOTS,      defense: 3, material: 'diamond' },
};

/* ---------- XP from ores ---------- */
export const OreXP = {
    [BlockType.COAL_ORE]: 1,
    [BlockType.DIAMOND_ORE]: 7,
    [BlockType.EMERALD_ORE]: 7,
    [BlockType.LAPIS_ORE]: 4,
    [BlockType.REDSTONE_ORE]: 3,
};

/* ---------- XP from mobs ---------- */
export const MobXP = {
    zombie: 5, skeleton: 5, pig: 1, creeper: 5, cow: 2, chicken: 1, spider: 5,
};

/* ---------- XP levels ---------- */
export function xpForLevel(level) {
    if (level <= 16) return 2 * level + 7;
    if (level <= 31) return 5 * level - 38;
    return 9 * level - 158;
}

/* ---------- Utility helpers ---------- */
export function isArmor(type) { return !!ArmorData[type]; }
export function getArmorSlot(type) { return ArmorData[type]?.slot; }

export function isTransparent(type) {
    return type === BlockType.AIR || type === BlockType.WATER || type === BlockType.GLASS ||
        type === BlockType.LEAVES || type === BlockType.BIRCH_LEAVES || type === BlockType.SPRUCE_LEAVES ||
        type === BlockType.TORCH || type === BlockType.FLOWER_DANDELION || type === BlockType.FLOWER_ROSE ||
        type === BlockType.TALL_GRASS || type === BlockType.FIRE || type === BlockType.PORTAL ||
        type === BlockType.LADDER || type === BlockType.SUGAR_CANE || type === BlockType.CACTUS;
}

export function isLog(type) {
    return type === BlockType.WOOD || type === BlockType.BIRCH_WOOD || type === BlockType.SPRUCE_WOOD;
}
export function isLeaves(type) {
    return type === BlockType.LEAVES || type === BlockType.BIRCH_LEAVES || type === BlockType.SPRUCE_LEAVES;
}

export const FLAMMABLE = new Set([
    BlockType.WOOD, BlockType.BIRCH_WOOD, BlockType.SPRUCE_WOOD,
    BlockType.PLANKS, BlockType.BIRCH_PLANKS, BlockType.SPRUCE_PLANKS,
    BlockType.LEAVES, BlockType.BIRCH_LEAVES, BlockType.SPRUCE_LEAVES,
    BlockType.BOOKSHELF, BlockType.WOOL_WHITE, BlockType.WOOL_RED,
    BlockType.WOOL_BLUE, BlockType.WOOL_GREEN, BlockType.WOOL_YELLOW,
    BlockType.TALL_GRASS, BlockType.FLOWER_DANDELION, BlockType.FLOWER_ROSE,
    BlockType.PLANK_BEAM_NS, BlockType.PLANK_BEAM_EW,
    BlockType.BIRCH_PLANK_BEAM_NS, BlockType.BIRCH_PLANK_BEAM_EW,
    BlockType.SPRUCE_PLANK_BEAM_NS, BlockType.SPRUCE_PLANK_BEAM_EW,
    BlockType.PLANK_BEAM_NS_DOUBLE, BlockType.PLANK_BEAM_EW_DOUBLE,
    BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE, BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE,
    BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE, BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE,
    // Vertical planks
    BlockType.VERT_PLANK_NS, BlockType.VERT_PLANK_EW,
    BlockType.BIRCH_VERT_PLANK_NS, BlockType.BIRCH_VERT_PLANK_EW,
    BlockType.SPRUCE_VERT_PLANK_NS, BlockType.SPRUCE_VERT_PLANK_EW,
    BlockType.VERT_PLANK_NS_DOUBLE, BlockType.VERT_PLANK_EW_DOUBLE,
    BlockType.BIRCH_VERT_PLANK_NS_DOUBLE, BlockType.BIRCH_VERT_PLANK_EW_DOUBLE,
    BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE, BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE,
]);

export function isSolid(type) {
    return type !== BlockType.AIR && type !== BlockType.WATER && type !== BlockType.LAVA &&
        type !== BlockType.TORCH && type !== BlockType.FIRE && type !== BlockType.PORTAL &&
        type !== BlockType.FLOWER_DANDELION && type !== BlockType.FLOWER_ROSE &&
        type !== BlockType.TALL_GRASS && type !== BlockType.LADDER &&
        type !== BlockType.SUGAR_CANE && type !== BlockType.DOOR;
}

/* ---------- Item visual/name data ---------- */
export const ItemData = {
    [ItemType.WOODEN_PICKAXE]:   { name: 'Wooden Pickaxe',     color: 0xbc9458 },
    [ItemType.WOODEN_AXE]:       { name: 'Wooden Axe',         color: 0xbc9458 },
    [ItemType.WOODEN_SWORD]:     { name: 'Wooden Sword',       color: 0xbc9458 },
    [ItemType.STONE_PICKAXE]:    { name: 'Stone Pickaxe',      color: 0x888888 },
    [ItemType.STONE_AXE]:        { name: 'Stone Axe',          color: 0x888888 },
    [ItemType.STONE_SWORD]:      { name: 'Stone Sword',        color: 0x888888 },
    [ItemType.IRON_PICKAXE]:     { name: 'Iron Pickaxe',       color: 0xd8d8d8 },
    [ItemType.IRON_AXE]:         { name: 'Iron Axe',           color: 0xd8d8d8 },
    [ItemType.IRON_SWORD]:       { name: 'Iron Sword',         color: 0xd8d8d8 },
    [ItemType.WOODEN_SHOVEL]:    { name: 'Wooden Shovel',      color: 0xbc9458 },
    [ItemType.STONE_SHOVEL]:     { name: 'Stone Shovel',       color: 0x888888 },
    [ItemType.IRON_SHOVEL]:      { name: 'Iron Shovel',        color: 0xd8d8d8 },
    [ItemType.DIAMOND_PICKAXE]:  { name: 'Diamond Pickaxe',    color: 0x5de0e6 },
    [ItemType.DIAMOND_AXE]:      { name: 'Diamond Axe',        color: 0x5de0e6 },
    [ItemType.DIAMOND_SWORD]:    { name: 'Diamond Sword',      color: 0x5de0e6 },
    [ItemType.DIAMOND_SHOVEL]:   { name: 'Diamond Shovel',     color: 0x5de0e6 },
    [ItemType.GOLD_PICKAXE]:     { name: 'Gold Pickaxe',       color: 0xffd700 },
    [ItemType.GOLD_AXE]:         { name: 'Gold Axe',           color: 0xffd700 },
    [ItemType.GOLD_SWORD]:       { name: 'Gold Sword',         color: 0xffd700 },
    [ItemType.GOLD_SHOVEL]:      { name: 'Gold Shovel',        color: 0xffd700 },
    [ItemType.APPLE]:            { name: 'Apple',              color: 0xcc2222 },
    [ItemType.COAL]:             { name: 'Coal',               color: 0x1a1a1a },
    [ItemType.IRON_INGOT]:       { name: 'Iron Ingot',         color: 0xd8d8d8 },
    [ItemType.GOLD_INGOT]:       { name: 'Gold Ingot',         color: 0xffd700 },
    [ItemType.DIAMOND]:          { name: 'Diamond',            color: 0x5de0e6 },
    [ItemType.STICK]:            { name: 'Stick',              color: 0x9c7c4e },
    [ItemType.BREAD]:            { name: 'Bread',              color: 0xc8a050 },
    [ItemType.COOKED_PORK]:      { name: 'Cooked Porkchop',   color: 0xc87850 },
    [ItemType.RAW_PORK]:         { name: 'Raw Porkchop',       color: 0xd8a0a0 },
    [ItemType.RAW_BEEF]:         { name: 'Raw Beef',           color: 0xbb3333 },
    [ItemType.COOKED_BEEF]:      { name: 'Cooked Beef',        color: 0x994422 },
    [ItemType.RAW_CHICKEN]:      { name: 'Raw Chicken',        color: 0xf0c8a8 },
    [ItemType.COOKED_CHICKEN]:   { name: 'Cooked Chicken',     color: 0xcc8844 },
    [ItemType.GOLDEN_APPLE]:     { name: 'Golden Apple',       color: 0xffd700 },
    [ItemType.MUSHROOM_STEW]:    { name: 'Mushroom Stew',      color: 0xa06040 },
    [ItemType.BUCKET]:           { name: 'Bucket',             color: 0xb8c2cc },
    [ItemType.WATER_BUCKET]:     { name: 'Water Bucket',       color: 0x4a74d1 },
    [ItemType.LAVA_BUCKET]:      { name: 'Lava Bucket',        color: 0xff6600 },
    [ItemType.WHEAT]:            { name: 'Wheat',              color: 0xd4a830 },
    [ItemType.WHEAT_SEEDS]:      { name: 'Wheat Seeds',        color: 0x6a8a20 },
    [ItemType.FLINT]:            { name: 'Flint',              color: 0x444444 },
    [ItemType.FLINT_AND_STEEL]:  { name: 'Flint and Steel',    color: 0x888888 },
    [ItemType.FEATHER]:          { name: 'Feather',            color: 0xf0f0f0 },
    [ItemType.ARROW]:            { name: 'Arrow',              color: 0x8a6a3a },
    [ItemType.BOW]:              { name: 'Bow',                color: 0x7a5a2a },
    [ItemType.STRING]:           { name: 'String',             color: 0xe0e0e0 },
    [ItemType.BONE]:             { name: 'Bone',               color: 0xe8e0d0 },
    [ItemType.BONE_MEAL]:        { name: 'Bone Meal',          color: 0xf0f0e0 },
    [ItemType.GUNPOWDER]:        { name: 'Gunpowder',          color: 0x555555 },
    [ItemType.EMERALD]:          { name: 'Emerald',            color: 0x22cc55 },
    [ItemType.REDSTONE]:         { name: 'Redstone',           color: 0xcc0000 },
    [ItemType.LAPIS]:            { name: 'Lapis Lazuli',       color: 0x2244cc },
    [ItemType.LEATHER]:          { name: 'Leather',            color: 0x8a5a2a },
    [ItemType.LOG]:              { name: 'Log',                color: 0x6b4226, placeable: true },
    [ItemType.LOG_PIECE_LARGE]:  { name: 'Large Log Piece',    color: 0x6b4226, placeable: true },
    [ItemType.LOG_PIECE_MEDIUM]: { name: 'Log Piece',          color: 0x6b4226, placeable: true },
    [ItemType.LOG_PIECE_SMALL]:  { name: 'Small Log Piece',    color: 0x6b4226, placeable: true },
    [ItemType.FALLEN_TREE]:      { name: 'Tree',               color: 0x4a8c3f, placeable: true },
    // Armor
    [ItemType.IRON_HELMET]:      { name: 'Iron Helmet',        color: 0xd8d8d8 },
    [ItemType.IRON_CHESTPLATE]:  { name: 'Iron Chestplate',    color: 0xd8d8d8 },
    [ItemType.IRON_LEGGINGS]:    { name: 'Iron Leggings',      color: 0xd8d8d8 },
    [ItemType.IRON_BOOTS]:       { name: 'Iron Boots',         color: 0xd8d8d8 },
    [ItemType.DIAMOND_HELMET]:   { name: 'Diamond Helmet',     color: 0x5de0e6 },
    [ItemType.DIAMOND_CHESTPLATE]: { name: 'Diamond Chestplate', color: 0x5de0e6 },
    [ItemType.DIAMOND_LEGGINGS]: { name: 'Diamond Leggings',   color: 0x5de0e6 },
    [ItemType.DIAMOND_BOOTS]:    { name: 'Diamond Boots',      color: 0x5de0e6 },
    [ItemType.LEATHER_HELMET]:   { name: 'Leather Cap',        color: 0x8a5a2a },
    [ItemType.LEATHER_CHESTPLATE]: { name: 'Leather Tunic',    color: 0x8a5a2a },
    [ItemType.LEATHER_LEGGINGS]: { name: 'Leather Pants',      color: 0x8a5a2a },
    [ItemType.LEATHER_BOOTS]:    { name: 'Leather Boots',      color: 0x8a5a2a },
    [ItemType.GOLD_HELMET]:      { name: 'Gold Helmet',        color: 0xffd700 },
    [ItemType.GOLD_CHESTPLATE]:  { name: 'Gold Chestplate',    color: 0xffd700 },
    [ItemType.GOLD_LEGGINGS]:    { name: 'Gold Leggings',      color: 0xffd700 },
    [ItemType.GOLD_BOOTS]:       { name: 'Gold Boots',         color: 0xffd700 },
};

/* ---------- Utility functions ---------- */
export function getItemName(id) {
    if (BlockData[id]) return BlockData[id].name;
    if (ItemData[id]) return ItemData[id].name;
    return '???';
}

export function getItemColor(id) {
    if (BlockData[id]) return BlockData[id].top;
    if (ItemData[id]) return ItemData[id].color;
    return 0xff00ff;
}

export function isPlaceable(id) {
    if (
        id === ItemType.LOG ||
        id === ItemType.LOG_PIECE_LARGE ||
        id === ItemType.LOG_PIECE_MEDIUM ||
        id === ItemType.LOG_PIECE_SMALL ||
        id === ItemType.FALLEN_TREE
    ) return true;
    return id > 0 && id < 100 && BlockData[id] !== undefined && id !== BlockType.BEDROCK;
}

export function isFood(id) {
    return FoodData[id] !== undefined;
}

export function isTool(id) {
    return ToolData[id] !== undefined;
}

/* ---------- Mining / Tool system ---------- */
const PICKAXE_BLOCKS = new Set([
    BlockType.STONE, BlockType.COBBLESTONE, BlockType.IRON_ORE, BlockType.COAL_ORE,
    BlockType.BRICK, BlockType.SANDSTONE, BlockType.FURNACE,
    BlockType.DIAMOND_ORE, BlockType.GOLD_ORE, BlockType.REDSTONE_ORE,
    BlockType.LAPIS_ORE, BlockType.EMERALD_ORE, BlockType.OBSIDIAN,
    BlockType.NETHERRACK, BlockType.NETHER_BRICK, BlockType.STONE_BRICK,
    BlockType.MOSS_STONE,
]);
const AXE_BLOCKS = new Set([
    BlockType.WOOD, BlockType.BIRCH_WOOD, BlockType.SPRUCE_WOOD,
    BlockType.PLANKS, BlockType.BIRCH_PLANKS, BlockType.SPRUCE_PLANKS,
    BlockType.CRAFTING_TABLE, BlockType.BOOKSHELF, BlockType.CHEST,
    BlockType.PLANK_BEAM_NS, BlockType.PLANK_BEAM_EW,
    BlockType.BIRCH_PLANK_BEAM_NS, BlockType.BIRCH_PLANK_BEAM_EW,
    BlockType.SPRUCE_PLANK_BEAM_NS, BlockType.SPRUCE_PLANK_BEAM_EW,
    BlockType.PLANK_BEAM_NS_DOUBLE, BlockType.PLANK_BEAM_EW_DOUBLE,
    BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE, BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE,
    BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE, BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE,
    // Vertical planks
    BlockType.VERT_PLANK_NS, BlockType.VERT_PLANK_EW,
    BlockType.BIRCH_VERT_PLANK_NS, BlockType.BIRCH_VERT_PLANK_EW,
    BlockType.SPRUCE_VERT_PLANK_NS, BlockType.SPRUCE_VERT_PLANK_EW,
    BlockType.VERT_PLANK_NS_DOUBLE, BlockType.VERT_PLANK_EW_DOUBLE,
    BlockType.BIRCH_VERT_PLANK_NS_DOUBLE, BlockType.BIRCH_VERT_PLANK_EW_DOUBLE,
    BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE, BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE,
]);
const SHOVEL_BLOCKS = new Set([
    BlockType.GRASS, BlockType.DIRT, BlockType.SAND, BlockType.GRAVEL,
    BlockType.SNOW, BlockType.SOUL_SAND, BlockType.CLAY,
]);

function getRequiredToolType(blockType) {
    if (PICKAXE_BLOCKS.has(blockType)) return 'pickaxe';
    return null;
}

function getToolCategory(itemId) {
    if (!itemId) return null;
    const td = ToolData[itemId];
    if (!td) return null;
    return td.type || null;
}

function isToolEffective(itemId, blockType) {
    const cat = getToolCategory(itemId);
    if (!cat) return false;
    if (cat === 'pickaxe' && PICKAXE_BLOCKS.has(blockType)) return true;
    if (cat === 'axe' && AXE_BLOCKS.has(blockType)) return true;
    if (cat === 'shovel' && SHOVEL_BLOCKS.has(blockType)) return true;
    return false;
}

export function canGetDrop(blockType, heldItemId) {
    const req = getRequiredToolType(blockType);
    if (!req) return true;
    const cat = getToolCategory(heldItemId);
    if (cat !== req) return false;
    const minTier = MinToolTier[blockType];
    if (minTier !== undefined) {
        const td = ToolData[heldItemId];
        const tier = td ? td.tier : -1;
        if (tier === undefined || tier < minTier) return false;
    }
    return true;
}

export function getMineTime(blockType, heldItemId) {
    const base = BlockHardness[blockType];
    if (base === undefined || base < 0) return -1;
    if (base === 0) return 0;
    const tool = heldItemId ? ToolData[heldItemId] : null;
    if (tool && isToolEffective(heldItemId, blockType)) {
        return base / tool.speed;
    }
    return base;
}

/**
 * Biome system — realistic Earth biomes selected via temperature & moisture noise.
 *
 * Uses a Whittaker-diagram approach:
 *   temperature noise (varies like latitude + local variation)
 *   moisture noise    (independent frequency pattern)
 *   elevation         (from terrain height — drives alpine/mountain biomes)
 *
 * Each biome defines:
 *   - ground colours (multiple, blended)
 *   - terrain roughness & amplitude
 *   - vegetation density & species set
 *   - rock/boulder frequency
 *   - grass density & height
 */
import { SimplexNoise, fbm } from '../noise.js';

// ─── Biome Definitions ──────────────────────────────────────────────────────
export const BiomeType = {
    TROPICAL_RAINFOREST: 'tropical_rainforest',
    TROPICAL_DRY:        'tropical_dry',
    SAVANNA:             'savanna',
    HOT_DESERT:          'hot_desert',
    TEMPERATE_FOREST:    'temperate_forest',
    TEMPERATE_RAINFOREST:'temperate_rainforest',
    GRASSLAND:           'grassland',
    SHRUBLAND:           'shrubland',
    BOREAL_FOREST:       'boreal_forest',
    TAIGA:               'taiga',
    TUNDRA:              'tundra',
    ALPINE:              'alpine',
    SNOWY_PEAKS:         'snowy_peaks',
    DESERT:              'desert',
    MOUNTAIN:            'mountain',
    BEACH:               'beach',
    WETLAND:             'wetland',
    REDWOOD_FOREST:      'redwood_forest',
};

/**
 * Biome data table. Colours are arrays for variety — the renderer blends/picks.
 * groundColors: [base, accent, detail] as hex
 * treeSpecies:  species ids this biome can spawn
 */
export const BiomeData = {
    [BiomeType.TROPICAL_RAINFOREST]: {
        name: 'Tropical Rainforest',
        groundColors: [0x2d5a1e, 0x3b6b2a, 0x1e4a14],
        soilColor: 0x5c3a1a,
        roughness: 0.6,
        terrainAmplitude: 12,
        baseHeight: 42,
        treeSpecies: ['kapok', 'palm', 'banyan', 'jungle_fern_tree'],
        treeDensity: 0.85,
        bushDensity: 0.7,
        grassDensity: 0.9,
        grassHeight: [0.3, 0.8],
        flowerDensity: 0.3,
        rockDensity: 0.05,
        flowers: ['orchid', 'heliconia', 'bromeliad'],
    },
    [BiomeType.TROPICAL_DRY]: {
        name: 'Tropical Dry Forest',
        groundColors: [0x6b8c42, 0x8a9e5a, 0x5a7a32],
        soilColor: 0x7a5c30,
        roughness: 0.4,
        terrainAmplitude: 8,
        baseHeight: 41,
        treeSpecies: ['acacia', 'baobab', 'palm'],
        treeDensity: 0.3,
        bushDensity: 0.4,
        grassDensity: 0.7,
        grassHeight: [0.2, 0.5],
        flowerDensity: 0.15,
        rockDensity: 0.08,
        flowers: ['wildflower_yellow', 'wildflower_orange'],
    },
    [BiomeType.SAVANNA]: {
        name: 'Savanna',
        groundColors: [0xa0922e, 0xb8a840, 0x8a7c20],
        soilColor: 0x8c6830,
        roughness: 0.2,
        terrainAmplitude: 5,
        baseHeight: 40,
        treeSpecies: ['acacia', 'baobab'],
        treeDensity: 0.06,
        bushDensity: 0.15,
        grassDensity: 0.95,
        grassHeight: [0.4, 1.2],
        flowerDensity: 0.08,
        rockDensity: 0.04,
        flowers: ['wildflower_yellow', 'wildflower_red'],
    },
    [BiomeType.HOT_DESERT]: {
        name: 'Hot Desert',
        groundColors: [0xd4b878, 0xc8a860, 0xe0c890],
        soilColor: 0xbfa060,
        roughness: 0.15,
        terrainAmplitude: 8,
        baseHeight: 40,
        treeSpecies: ['cactus', 'joshua_tree'],
        treeDensity: 0.01,
        bushDensity: 0.02,
        grassDensity: 0.02,
        grassHeight: [0.05, 0.15],
        flowerDensity: 0.005,
        rockDensity: 0.12,
        flowers: ['desert_lily'],
    },
    [BiomeType.DESERT]: {
        name: 'Desert',
        groundColors: [0xdcc07a, 0xc8aa60, 0xe8d090],
        soilColor: 0xc0a058,
        roughness: 0.2,
        terrainAmplitude: 12,
        baseHeight: 42,
        treeSpecies: ['cactus', 'joshua_tree'],
        treeDensity: 0.015,
        bushDensity: 0.01,
        grassDensity: 0.01,
        grassHeight: [0.03, 0.1],
        flowerDensity: 0.003,
        rockDensity: 0.06,
        flowers: ['desert_lily'],
    },
    [BiomeType.MOUNTAIN]: {
        name: 'Mountain',
        groundColors: [0x7a7a6a, 0x8a8a78, 0x6a6a5a],
        soilColor: 0x6a6058,
        roughness: 0.9,
        terrainAmplitude: 35,
        baseHeight: 55,
        treeSpecies: ['pine', 'spruce'],
        treeDensity: 0.08,
        bushDensity: 0.05,
        grassDensity: 0.25,
        grassHeight: [0.04, 0.12],
        flowerDensity: 0.02,
        rockDensity: 0.45,
        flowers: ['alpine_flower', 'edelweiss'],
    },
    [BiomeType.TEMPERATE_FOREST]: {
        name: 'Temperate Forest',
        groundColors: [0x3a6b24, 0x4a7b34, 0x2a5b14],
        soilColor: 0x5c4020,
        roughness: 0.5,
        terrainAmplitude: 15,
        baseHeight: 42,
        treeSpecies: ['oak', 'maple', 'birch', 'elm'],
        treeDensity: 0.55,
        bushDensity: 0.35,
        grassDensity: 0.8,
        grassHeight: [0.15, 0.45],
        flowerDensity: 0.2,
        rockDensity: 0.08,
        flowers: ['daisy', 'bluebell', 'wildflower_purple', 'fern'],
    },
    [BiomeType.TEMPERATE_RAINFOREST]: {
        name: 'Temperate Rainforest',
        groundColors: [0x2a5a1a, 0x1e4e12, 0x356828],
        soilColor: 0x3a2a10,
        roughness: 0.65,
        terrainAmplitude: 18,
        baseHeight: 43,
        treeSpecies: ['redwood', 'spruce', 'cedar', 'fir'],
        treeDensity: 0.75,
        bushDensity: 0.5,
        grassDensity: 0.7,
        grassHeight: [0.2, 0.6],
        flowerDensity: 0.15,
        rockDensity: 0.1,
        flowers: ['fern', 'moss_clump', 'mushroom'],
    },
    [BiomeType.GRASSLAND]: {
        name: 'Grassland',
        groundColors: [0x5a8a30, 0x6a9a40, 0x4a7a20],
        soilColor: 0x6a5028,
        roughness: 0.2,
        terrainAmplitude: 6,
        baseHeight: 41,
        treeSpecies: ['oak', 'elm'],
        treeDensity: 0.02,
        bushDensity: 0.08,
        grassDensity: 0.95,
        grassHeight: [0.3, 0.9],
        flowerDensity: 0.25,
        rockDensity: 0.03,
        flowers: ['daisy', 'poppy', 'wildflower_yellow', 'wildflower_purple', 'lavender'],
    },
    [BiomeType.SHRUBLAND]: {
        name: 'Shrubland',
        groundColors: [0x7a8a42, 0x6a7a38, 0x8a9a50],
        soilColor: 0x7a6030,
        roughness: 0.3,
        terrainAmplitude: 8,
        baseHeight: 41,
        treeSpecies: ['scrub_oak', 'juniper'],
        treeDensity: 0.08,
        bushDensity: 0.55,
        grassDensity: 0.6,
        grassHeight: [0.15, 0.4],
        flowerDensity: 0.12,
        rockDensity: 0.15,
        flowers: ['wildflower_yellow', 'sage'],
    },
    [BiomeType.BOREAL_FOREST]: {
        name: 'Boreal Forest',
        groundColors: [0x2a4a1a, 0x1e3e12, 0x365628],
        soilColor: 0x3a2810,
        roughness: 0.4,
        terrainAmplitude: 12,
        baseHeight: 42,
        treeSpecies: ['spruce', 'pine', 'birch'],
        treeDensity: 0.65,
        bushDensity: 0.2,
        grassDensity: 0.4,
        grassHeight: [0.08, 0.25],
        flowerDensity: 0.05,
        rockDensity: 0.12,
        flowers: ['mushroom', 'moss_clump'],
    },
    [BiomeType.TAIGA]: {
        name: 'Taiga',
        groundColors: [0x3a5a2a, 0x4a6838, 0x2e4e20],
        soilColor: 0x4a3818,
        roughness: 0.35,
        terrainAmplitude: 10,
        baseHeight: 42,
        treeSpecies: ['spruce', 'pine', 'larch'],
        treeDensity: 0.5,
        bushDensity: 0.15,
        grassDensity: 0.35,
        grassHeight: [0.06, 0.2],
        flowerDensity: 0.03,
        rockDensity: 0.1,
        flowers: ['moss_clump', 'lichen'],
    },
    [BiomeType.TUNDRA]: {
        name: 'Tundra',
        groundColors: [0x7a8872, 0x8a9880, 0x6a7862],
        soilColor: 0x5a5a48,
        roughness: 0.2,
        terrainAmplitude: 4,
        baseHeight: 40,
        treeSpecies: [],
        treeDensity: 0,
        bushDensity: 0.05,
        grassDensity: 0.3,
        grassHeight: [0.03, 0.08],
        flowerDensity: 0.02,
        rockDensity: 0.2,
        flowers: ['lichen', 'arctic_flower'],
    },
    [BiomeType.ALPINE]: {
        name: 'Alpine',
        groundColors: [0x6a7a5a, 0x8a9070, 0x5a6a4a],
        soilColor: 0x6a6050,
        roughness: 0.8,
        terrainAmplitude: 25,
        baseHeight: 48,
        treeSpecies: ['pine', 'spruce'],
        treeDensity: 0.15,
        bushDensity: 0.1,
        grassDensity: 0.4,
        grassHeight: [0.04, 0.12],
        flowerDensity: 0.06,
        rockDensity: 0.35,
        flowers: ['alpine_flower', 'edelweiss'],
    },
    [BiomeType.SNOWY_PEAKS]: {
        name: 'Snowy Peaks',
        groundColors: [0xe8e8f0, 0xd0d0e0, 0xf0f0ff],
        soilColor: 0xa0a0b0,
        roughness: 0.9,
        terrainAmplitude: 30,
        baseHeight: 55,
        treeSpecies: [],
        treeDensity: 0,
        bushDensity: 0,
        grassDensity: 0.02,
        grassHeight: [0.02, 0.05],
        flowerDensity: 0,
        rockDensity: 0.5,
        flowers: [],
    },
    [BiomeType.BEACH]: {
        name: 'Beach',
        groundColors: [0xe0d0a0, 0xd4c490, 0xecdcb0],
        soilColor: 0xc0b080,
        roughness: 0.05,
        terrainAmplitude: 2,
        baseHeight: 39,
        treeSpecies: ['palm'],
        treeDensity: 0.04,
        bushDensity: 0.02,
        grassDensity: 0.15,
        grassHeight: [0.1, 0.3],
        flowerDensity: 0.01,
        rockDensity: 0.06,
        flowers: ['beach_grass'],
    },
    [BiomeType.WETLAND]: {
        name: 'Wetland',
        groundColors: [0x3a5a28, 0x2a4a1c, 0x4a6430],
        soilColor: 0x2a2a18,
        roughness: 0.15,
        terrainAmplitude: 3,
        baseHeight: 39,
        treeSpecies: ['willow', 'cypress', 'mangrove'],
        treeDensity: 0.2,
        bushDensity: 0.3,
        grassDensity: 0.8,
        grassHeight: [0.5, 1.5],
        flowerDensity: 0.15,
        rockDensity: 0.02,
        flowers: ['lily_pad', 'cattail', 'iris'],
    },
    [BiomeType.REDWOOD_FOREST]: {
        name: 'Redwood Forest',
        groundColors: [0x2a4018, 0x1e3410, 0x3a5028],
        soilColor: 0x3a2210,
        roughness: 0.5,
        terrainAmplitude: 15,
        baseHeight: 43,
        treeSpecies: ['redwood', 'fir'],
        treeDensity: 0.4,
        bushDensity: 0.3,
        grassDensity: 0.5,
        grassHeight: [0.1, 0.35],
        flowerDensity: 0.1,
        rockDensity: 0.08,
        flowers: ['fern', 'mushroom', 'moss_clump'],
    },
};

// ─── Biome selection engine ──────────────────────────────────────────────────
export class BiomeMap {
    constructor(seed) {
        this.tempNoise    = new SimplexNoise(seed + 50);
        this.moistNoise   = new SimplexNoise(seed + 51);
        this.variNoise    = new SimplexNoise(seed + 52);
        this.beachNoise   = new SimplexNoise(seed + 53);
        this.mountainNoise = new SimplexNoise(seed + 54);
        this.duneNoise    = new SimplexNoise(seed + 55);
    }

    /**
     * Mountain influence at a world position. Returns 0 (flat) → 1 (mountain peak).
     * Creates long ridge-like mountain ranges.
     */
    getMountainness(wx, wz) {
        // Large-scale mountain range placement
        const range = fbm(this.mountainNoise, wx * 0.0003, wz * 0.0003, 4, 2.2, 0.45);
        // Ridge pattern — absolute value creates sharp ridges
        const ridge = 1.0 - Math.abs(this.mountainNoise.noise2D(wx * 0.0008 + 300, wz * 0.0008 + 300));
        const combined = (range + 1) * 0.5 * 0.4 + ridge * 0.6;
        // Sharpen: only values above a threshold become mountainous
        const t = Math.max(0, (combined - 0.55) / 0.45);
        return Math.min(1, t * t); // ease-in for natural slopes
    }

    /**
     * Dune strength for desert terrain. Higher in hot+dry areas.
     */
    getDuneStrength(wx, wz) {
        const temp = this.getTemperature(wx, wz);
        const moist = this.getMoisture(wx, wz);
        if (temp < 0.6 || moist > 0.25) return 0;
        // Stronger in hotter, drier areas
        const heat = Math.max(0, (temp - 0.6) / 0.4);
        const dry  = Math.max(0, (0.25 - moist) / 0.25);
        return heat * dry;
    }

    /**
     * Sample temperature at world position. Returns 0 (cold) → 1 (hot).
     */
    getTemperature(wx, wz) {
        // Large-scale latitude-like gradient + local variation
        const lat = fbm(this.tempNoise, wx * 0.0004, wz * 0.0004, 4, 2, 0.5);
        const local = this.variNoise.noise2D(wx * 0.005, wz * 0.005) * 0.15;
        return Math.max(0, Math.min(1, (lat + 1) * 0.5 + local));
    }

    /**
     * Sample moisture at world position. Returns 0 (dry) → 1 (wet).
     */
    getMoisture(wx, wz) {
        const base = fbm(this.moistNoise, wx * 0.0005 + 500, wz * 0.0005 + 500, 4, 2, 0.5);
        const local = this.variNoise.noise2D(wx * 0.008 + 200, wz * 0.008 + 200) * 0.12;
        return Math.max(0, Math.min(1, (base + 1) * 0.5 + local));
    }

    /**
     * Get biome at world coordinates, given the terrain height.
     * @returns {string} BiomeType value
     */
    getBiome(wx, wz, elevation) {
        const temp = this.getTemperature(wx, wz);
        const moist = this.getMoisture(wx, wz);

        // Mountain influence
        const mtn = this.getMountainness(wx, wz);

        // Elevation overrides — thresholds shift up in mountain regions
        if (elevation > 72) return BiomeType.SNOWY_PEAKS;
        if (elevation > 64) return BiomeType.ALPINE;
        if (elevation > 52 && mtn > 0.2) return BiomeType.MOUNTAIN;
        // Legacy high-elevation fallbacks for non-mountain terrain
        if (elevation > 60) return BiomeType.SNOWY_PEAKS;
        if (elevation > 54) return BiomeType.ALPINE;

        // Beach detection near sea level
        if (elevation < 40.5 && elevation > 37) {
            const beachN = this.beachNoise.noise2D(wx * 0.02, wz * 0.02);
            if (beachN > -0.3) return BiomeType.BEACH;
        }

        // Wetland at low elevations with high moisture
        if (elevation < 40 && moist > 0.65) return BiomeType.WETLAND;

        // Whittaker-style classification
        // Desert detection — large sand desert in hot + very dry zones
        const duneStr = this.getDuneStrength(wx, wz);
        if (duneStr > 0.4) return BiomeType.DESERT;

        if (temp > 0.75) {
            // Hot
            if (moist > 0.7) return BiomeType.TROPICAL_RAINFOREST;
            if (moist > 0.4) return BiomeType.TROPICAL_DRY;
            if (moist > 0.2) return BiomeType.SAVANNA;
            return BiomeType.HOT_DESERT;
        }
        if (temp > 0.5) {
            // Warm
            if (moist > 0.75) return BiomeType.TEMPERATE_RAINFOREST;
            if (moist > 0.5) return BiomeType.TEMPERATE_FOREST;
            if (moist > 0.3) return BiomeType.GRASSLAND;
            if (moist > 0.15) return BiomeType.SHRUBLAND;
            return BiomeType.HOT_DESERT;
        }
        if (temp > 0.3) {
            // Cool
            if (moist > 0.6) {
                // chance of redwood forest
                const rw = this.variNoise.noise2D(wx * 0.003 + 700, wz * 0.003 + 700);
                if (rw > 0.2) return BiomeType.REDWOOD_FOREST;
                return BiomeType.BOREAL_FOREST;
            }
            if (moist > 0.35) return BiomeType.BOREAL_FOREST;
            if (moist > 0.15) return BiomeType.TAIGA;
            return BiomeType.SHRUBLAND;
        }
        // Cold
        if (moist > 0.5) return BiomeType.TAIGA;
        return BiomeType.TUNDRA;
    }

    /**
     * Get biome data for a world position.
     * @returns {{ biome: string, data: object, temperature: number, moisture: number }}
     */
    sample(wx, wz, elevation) {
        const biome = this.getBiome(wx, wz, elevation);
        return {
            biome,
            data: BiomeData[biome],
            temperature: this.getTemperature(wx, wz),
            moisture: this.getMoisture(wx, wz),
        };
    }
}


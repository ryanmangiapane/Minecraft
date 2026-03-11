/**
 * Texture atlas generator - creates procedural block textures for ALL block types.
 */
import * as THREE from 'three';
import { BlockType, BlockData } from './blocks.js';

const TEX_SIZE = 16;

function generateFaceTexture(baseColor, type, face) {
    const canvas = document.createElement('canvas');
    canvas.width = TEX_SIZE;
    canvas.height = TEX_SIZE;
    const ctx = canvas.getContext('2d');

    const r = (baseColor >> 16) & 0xff;
    const g = (baseColor >> 8) & 0xff;
    const b = baseColor & 0xff;

    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Add pixel noise
    for (let y = 0; y < TEX_SIZE; y++) {
        for (let x = 0; x < TEX_SIZE; x++) {
            const noise = (Math.random() - 0.5) * 20;
            const nr = Math.max(0, Math.min(255, r + noise));
            const ng = Math.max(0, Math.min(255, g + noise));
            const nb = Math.max(0, Math.min(255, b + noise));
            ctx.fillStyle = `rgb(${nr|0},${ng|0},${nb|0})`;
            ctx.fillRect(x, y, 1, 1);
        }
    }

    // Grass
    if (type === BlockType.GRASS && face === 'top') {
        for (let i = 0; i < 30; i++) {
            const x = Math.random() * TEX_SIZE | 0;
            const y = Math.random() * TEX_SIZE | 0;
            const shade = 80 + Math.random() * 80 | 0;
            ctx.fillStyle = `rgb(${shade * 0.4 | 0},${shade},${shade * 0.3 | 0})`;
            ctx.fillRect(x, y, 1, 1);
        }
    }
    if (type === BlockType.GRASS && face === 'side') {
        const gr = 0x5d, gg = 0xa8, gb = 0x32;
        for (let x = 0; x < TEX_SIZE; x++) {
            for (let y = 0; y < 3; y++) {
                const noise2 = (Math.random() - 0.5) * 20;
                ctx.fillStyle = `rgb(${gr + noise2 | 0},${gg + noise2 | 0},${gb + noise2 | 0})`;
                ctx.fillRect(x, y, 1, 1);
            }
        }
    }

    // Wood logs (all types)
    if ((type === BlockType.WOOD || type === BlockType.BIRCH_WOOD || type === BlockType.SPRUCE_WOOD) && face === 'side') {
        for (let x = 0; x < TEX_SIZE; x += 3) {
            ctx.fillStyle = 'rgba(0,0,0,0.1)';
            ctx.fillRect(x, 0, 1, TEX_SIZE);
        }
    }
    if ((type === BlockType.WOOD || type === BlockType.BIRCH_WOOD || type === BlockType.SPRUCE_WOOD) && (face === 'top' || face === 'bottom')) {
        ctx.strokeStyle = 'rgba(80,50,20,0.3)';
        ctx.lineWidth = 1;
        for (let rad = 2; rad < 8; rad += 2) {
            ctx.beginPath();
            ctx.arc(8, 8, rad, 0, Math.PI * 2);
            ctx.stroke();
        }
    }

    // Birch specific: white bark with black patches
    if (type === BlockType.BIRCH_WOOD && face === 'side') {
        for (let i = 0; i < 6; i++) {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect((Math.random()*14+1)|0, (Math.random()*14+1)|0, 2+(Math.random()*3|0), 1);
        }
    }

    // Lava
    if (type === BlockType.LAVA) {
        for (let i = 0; i < 28; i++) {
            const x = Math.random() * TEX_SIZE | 0;
            const y = Math.random() * TEX_SIZE | 0;
            const hot = Math.random() > 0.5;
            ctx.fillStyle = hot ? 'rgba(255,220,80,0.75)' : 'rgba(255,120,20,0.6)';
            ctx.fillRect(x, y, 1 + (Math.random() * 2 | 0), 1 + (Math.random() * 2 | 0));
        }
    }

    // Torch
    if (type === BlockType.TORCH) {
        if (face === 'top') {
            ctx.fillStyle = 'rgba(255,220,140,0.9)';
            ctx.fillRect(4, 4, 8, 8);
        } else {
            ctx.fillStyle = 'rgba(90,60,30,0.85)';
            ctx.fillRect(6, 2, 4, 12);
            ctx.fillStyle = 'rgba(255,180,60,0.9)';
            ctx.fillRect(5, 0, 6, 4);
        }
    }

    // Stone / Cobblestone / Stone Bricks / Moss Stone cracks
    if (type === BlockType.STONE || type === BlockType.COBBLESTONE || type === BlockType.STONE_BRICKS || type === BlockType.MOSS_STONE) {
        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
        ctx.lineWidth = 1;
        const count = type === BlockType.COBBLESTONE ? 6 : 3;
        for (let i = 0; i < count; i++) {
            ctx.beginPath();
            ctx.moveTo(Math.random() * TEX_SIZE, Math.random() * TEX_SIZE);
            ctx.lineTo(Math.random() * TEX_SIZE, Math.random() * TEX_SIZE);
            ctx.stroke();
        }
    }
    if (type === BlockType.COBBLESTONE) {
        for (let i = 0; i < 8; i++) {
            const cx = Math.random() * 12 + 2;
            const cy = Math.random() * 12 + 2;
            ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)';
            ctx.fillRect(cx, cy, 3, 3);
        }
    }

    // Stone bricks: grid lines
    if (type === BlockType.STONE_BRICKS) {
        ctx.strokeStyle = 'rgba(0,0,0,0.2)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(16, 8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(8, 8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, 16); ctx.stroke();
    }

    // Moss stone: green patches
    if (type === BlockType.MOSS_STONE) {
        for (let i = 0; i < 12; i++) {
            ctx.fillStyle = `rgba(40,${80+Math.random()*60|0},30,0.4)`;
            ctx.fillRect((Math.random()*14+1)|0, (Math.random()*14+1)|0, 2, 2);
        }
    }

    // Leaves (all types)
    if (type === BlockType.LEAVES || type === BlockType.BIRCH_LEAVES || type === BlockType.SPRUCE_LEAVES) {
        for (let i = 0; i < 20; i++) {
            const x = Math.random() * TEX_SIZE | 0;
            const y = Math.random() * TEX_SIZE | 0;
            const d = 10 + Math.random() * 40 | 0;
            ctx.fillStyle = `rgb(${d},${50 + d},${d})`;
            ctx.fillRect(x, y, 1, 1);
        }
    }

    // Planks / OAK_SLAB
    if (type === BlockType.PLANKS || type === BlockType.OAK_SLAB) {
        ctx.fillStyle = 'rgba(255,220,160,0.08)';
        ctx.fillRect(0, 0, TEX_SIZE, 4);
        ctx.fillRect(0, 8, TEX_SIZE, 4);
        for (let y = 0; y < TEX_SIZE; y += 4) {
            ctx.fillStyle = 'rgba(0,0,0,0.16)';
            ctx.fillRect(0, y, TEX_SIZE, 1);
        }
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(7, 0, 1, TEX_SIZE);
    }

    // Crafting table
    if (type === BlockType.CRAFTING_TABLE && face === 'top') {
        ctx.strokeStyle = 'rgba(35,22,10,0.8)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0.5, 0.5, TEX_SIZE - 1, TEX_SIZE - 1);
        ctx.strokeStyle = 'rgba(0,0,0,0.32)';
        for (let i = 0; i <= TEX_SIZE; i += 4) {
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, TEX_SIZE); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(TEX_SIZE, i); ctx.stroke();
        }
    }
    if (type === BlockType.CRAFTING_TABLE && face === 'side') {
        ctx.strokeStyle = 'rgba(40,25,12,0.75)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0.5, 0.5, TEX_SIZE - 1, TEX_SIZE - 1);
        ctx.fillStyle = 'rgba(45,28,14,0.2)';
        ctx.fillRect(3, 4, 10, 8);
    }

    // Ore textures (spots on stone)
    if (type === BlockType.IRON_ORE) {
        for (let i = 0; i < 6; i++) {
            ctx.fillStyle = `rgb(${200+Math.random()*30|0},${180+Math.random()*30|0},${150+Math.random()*20|0})`;
            ctx.fillRect((Math.random()*12+2)|0, (Math.random()*12+2)|0, 2, 2);
        }
    }
    if (type === BlockType.COAL_ORE) {
        for (let i = 0; i < 8; i++) {
            ctx.fillStyle = `rgb(${10+Math.random()*20|0},${10+Math.random()*20|0},${10+Math.random()*20|0})`;
            ctx.fillRect((Math.random()*12+2)|0, (Math.random()*12+2)|0, 2, 2);
        }
    }
    if (type === BlockType.DIAMOND_ORE) {
        for (let i = 0; i < 5; i++) {
            ctx.fillStyle = `rgb(${80+Math.random()*40|0},${200+Math.random()*55|0},${220+Math.random()*35|0})`;
            ctx.fillRect((Math.random()*12+2)|0, (Math.random()*12+2)|0, 2, 2);
        }
    }
    if (type === BlockType.GOLD_ORE) {
        for (let i = 0; i < 5; i++) {
            ctx.fillStyle = `rgb(${220+Math.random()*35|0},${190+Math.random()*40|0},${20+Math.random()*30|0})`;
            ctx.fillRect((Math.random()*12+2)|0, (Math.random()*12+2)|0, 2, 2);
        }
    }
    if (type === BlockType.EMERALD_ORE) {
        for (let i = 0; i < 4; i++) {
            ctx.fillStyle = `rgb(${20+Math.random()*30|0},${160+Math.random()*60|0},${20+Math.random()*30|0})`;
            ctx.fillRect((Math.random()*12+2)|0, (Math.random()*12+2)|0, 2, 2);
        }
    }
    if (type === BlockType.REDSTONE_ORE) {
        for (let i = 0; i < 6; i++) {
            ctx.fillStyle = `rgb(${180+Math.random()*75|0},${10+Math.random()*30|0},${10+Math.random()*30|0})`;
            ctx.fillRect((Math.random()*12+2)|0, (Math.random()*12+2)|0, 2, 2);
        }
    }
    if (type === BlockType.LAPIS_ORE) {
        for (let i = 0; i < 5; i++) {
            ctx.fillStyle = `rgb(${20+Math.random()*30|0},${40+Math.random()*40|0},${150+Math.random()*80|0})`;
            ctx.fillRect((Math.random()*12+2)|0, (Math.random()*12+2)|0, 2, 2);
        }
    }

    // Brick / Nether Brick pattern
    if (type === BlockType.BRICK || type === BlockType.NETHER_BRICK) {
        ctx.strokeStyle = type === BlockType.NETHER_BRICK ? 'rgba(80,40,40,0.6)' : 'rgba(180,160,130,0.6)';
        ctx.lineWidth = 1;
        for (let y = 0; y < TEX_SIZE; y += 4) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(TEX_SIZE, y); ctx.stroke();
            const offset = (y % 8 === 0) ? 0 : 8;
            ctx.beginPath(); ctx.moveTo(offset, y); ctx.lineTo(offset, y + 4); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(offset + 8, y); ctx.lineTo(offset + 8, y + 4); ctx.stroke();
        }
    }

    // Bookshelf
    if (type === BlockType.BOOKSHELF && face === 'side') {
        const bookColors = ['#8b2020','#204080','#206020','#806020','#602060'];
        for (let row = 0; row < 2; row++) {
            const by = 2 + row * 7;
            for (let bx = 1; bx < 15; bx += 3) {
                ctx.fillStyle = bookColors[(bx + row) % bookColors.length];
                ctx.fillRect(bx, by, 2, 5);
            }
        }
    }

    // Glass
    if (type === BlockType.GLASS) {
        ctx.strokeStyle = 'rgba(150,200,255,0.2)';
        ctx.lineWidth = 1;
        ctx.strokeRect(1, 1, 14, 14);
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.fillRect(2, 2, 4, 4);
    }

    // Furnace
    if (type === BlockType.FURNACE && face === 'side') {
        ctx.fillStyle = 'rgba(30,30,30,0.5)';
        ctx.fillRect(4, 4, 8, 8);
        ctx.fillStyle = 'rgba(60,20,0,0.4)';
        ctx.fillRect(5, 8, 6, 3);
    }

    // Chest
    if (type === BlockType.CHEST && face === 'side') {
        ctx.fillStyle = 'rgba(60,50,30,0.4)';
        ctx.fillRect(3, 3, 10, 10);
        ctx.fillStyle = 'rgba(200,180,60,0.5)';
        ctx.fillRect(7, 6, 2, 3);
    }

    // Sandstone
    if (type === BlockType.SANDSTONE) {
        ctx.fillStyle = 'rgba(0,0,0,0.04)';
        for (let y = 0; y < TEX_SIZE; y += 3) ctx.fillRect(0, y, TEX_SIZE, 1);
    }

    // Gravel
    if (type === BlockType.GRAVEL) {
        for (let i = 0; i < 12; i++) {
            const shade = 60 + Math.random() * 60 | 0;
            ctx.fillStyle = `rgb(${shade},${shade-5},${shade-10})`;
            ctx.fillRect((Math.random()*14+1)|0, (Math.random()*14+1)|0, 2, 2);
        }
    }

    // Bed
    if (type === BlockType.BED && face === 'top') {
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillRect(2, 1, 12, 5);
        ctx.fillStyle = 'rgba(0,0,0,0.1)';
        ctx.fillRect(0, 8, TEX_SIZE, 1);
        ctx.fillRect(0, 12, TEX_SIZE, 1);
    }
    if (type === BlockType.BED && face === 'side') {
        ctx.fillStyle = 'rgba(140,100,60,0.6)';
        ctx.fillRect(0, 10, TEX_SIZE, 6);
    }

    // Obsidian: dark with purple sheen
    if (type === BlockType.OBSIDIAN) {
        for (let i = 0; i < 8; i++) {
            ctx.fillStyle = `rgba(${40+Math.random()*30|0},10,${60+Math.random()*40|0},0.5)`;
            ctx.fillRect((Math.random()*14+1)|0, (Math.random()*14+1)|0, 2, 2);
        }
    }

    // Netherrack: craggy red
    if (type === BlockType.NETHERRACK) {
        for (let i = 0; i < 15; i++) {
            ctx.fillStyle = `rgba(${80+Math.random()*60|0},${Math.random()*30|0},${Math.random()*30|0},0.4)`;
            ctx.fillRect((Math.random()*14)|0, (Math.random()*14)|0, 2, 2);
        }
        ctx.strokeStyle = 'rgba(50,10,10,0.3)';
        for (let i = 0; i < 4; i++) {
            ctx.beginPath();
            ctx.moveTo(Math.random()*16, Math.random()*16);
            ctx.lineTo(Math.random()*16, Math.random()*16);
            ctx.stroke();
        }
    }

    // Soul sand: dark brown with faces
    if (type === BlockType.SOUL_SAND) {
        for (let i = 0; i < 3; i++) {
            const sx = (Math.random()*10+2)|0;
            const sy = (Math.random()*10+2)|0;
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(sx, sy, 3, 2);
            ctx.fillRect(sx+1, sy+2, 1, 1);
        }
    }

    // Glowstone: bright yellow crystalline
    if (type === BlockType.GLOWSTONE) {
        for (let i = 0; i < 20; i++) {
            const bright = Math.random() > 0.5;
            ctx.fillStyle = bright ? 'rgba(255,230,120,0.6)' : 'rgba(200,170,60,0.4)';
            ctx.fillRect((Math.random()*14+1)|0, (Math.random()*14+1)|0, 2, 2);
        }
    }

    // Cactus
    if (type === BlockType.CACTUS && face === 'side') {
        for (let y = 0; y < TEX_SIZE; y += 4) {
            for (let x = 0; x < TEX_SIZE; x += 4) {
                ctx.fillStyle = 'rgba(200,200,100,0.35)';
                ctx.fillRect(x + 1, y + 1, 1, 1);
            }
        }
        ctx.strokeStyle = 'rgba(0,60,0,0.25)';
        ctx.lineWidth = 1;
        for (let y = 2; y < TEX_SIZE; y += 5) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(TEX_SIZE, y); ctx.stroke();
        }
    }

    // TNT
    if (type === BlockType.TNT && face === 'side') {
        ctx.fillStyle = 'rgba(200,160,100,0.8)';
        ctx.fillRect(1, 5, 14, 6);
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.font = '8px sans-serif';
        ctx.fillText('TNT', 3, 11);
    }
    if (type === BlockType.TNT && face === 'top') {
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(8, 8, 3, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(50,50,50,0.6)';
        ctx.fillRect(7, 0, 2, 5);
    }

    // Wool patterns
    if (type >= BlockType.WOOL_WHITE && type <= BlockType.WOOL_YELLOW) {
        for (let i = 0; i < 10; i++) {
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            ctx.fillRect((Math.random()*14+1)|0, (Math.random()*14+1)|0, 2, 2);
        }
    }

    // Clay
    if (type === BlockType.CLAY) {
        for (let i = 0; i < 8; i++) {
            ctx.fillStyle = 'rgba(150,155,170,0.3)';
            ctx.beginPath();
            ctx.arc((Math.random()*12+2)|0, (Math.random()*12+2)|0, 2, 0, Math.PI*2);
            ctx.fill();
        }
    }

    // Pumpkin / Melon
    if ((type === BlockType.PUMPKIN || type === BlockType.JACK_O_LANTERN) && face === 'side') {
        ctx.strokeStyle = 'rgba(100,60,10,0.4)';
        ctx.lineWidth = 1;
        for (let x = 0; x < TEX_SIZE; x += 4) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, TEX_SIZE); ctx.stroke();
        }
    }
    if (type === BlockType.JACK_O_LANTERN && face === 'side') {
        ctx.fillStyle = 'rgba(255,200,50,0.9)';
        ctx.fillRect(3, 4, 3, 3);
        ctx.fillRect(10, 4, 3, 3);
        ctx.fillRect(4, 9, 8, 3);
        ctx.fillRect(6, 10, 1, 1);
        ctx.fillRect(9, 10, 1, 1);
    }
    if (type === BlockType.MELON && face === 'side') {
        ctx.strokeStyle = 'rgba(40,60,10,0.3)';
        ctx.lineWidth = 1;
        for (let x = 0; x < TEX_SIZE; x += 3) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, TEX_SIZE); ctx.stroke();
        }
    }

    // Enchanting table
    if (type === BlockType.ENCHANTING_TABLE && face === 'top') {
        ctx.fillStyle = 'rgba(180,0,0,0.5)';
        ctx.fillRect(2, 2, 12, 12);
        ctx.fillStyle = 'rgba(80,220,230,0.6)';
        ctx.fillRect(7, 4, 2, 2);
        ctx.fillRect(5, 6, 6, 2);
        ctx.fillRect(7, 8, 2, 2);
    }
    if (type === BlockType.ENCHANTING_TABLE && face === 'side') {
        ctx.fillStyle = 'rgba(120,0,0,0.4)';
        ctx.fillRect(2, 0, 12, 10);
        ctx.fillStyle = 'rgba(40,20,50,0.5)';
        ctx.fillRect(0, 10, 16, 6);
    }

    // Fire
    if (type === BlockType.FIRE) {
        ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
        for (let i = 0; i < 20; i++) {
            const x = (Math.random()*12+2)|0;
            const y = (Math.random()*12+2)|0;
            const hot = Math.random() > 0.4;
            ctx.fillStyle = hot ? `rgba(255,${150+Math.random()*105|0},20,0.8)` : 'rgba(255,80,0,0.6)';
            ctx.fillRect(x, y, 1+(Math.random()*2|0), 1+(Math.random()*3|0));
        }
    }

    // Portal
    if (type === BlockType.PORTAL) {
        ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
        for (let py = 0; py < TEX_SIZE; py++) {
            for (let px = 0; px < TEX_SIZE; px++) {
                const v = Math.random();
                ctx.fillStyle = `rgba(${80+v*80|0},0,${160+v*95|0},${0.4+v*0.4})`;
                ctx.fillRect(px, py, 1, 1);
            }
        }
    }

    return canvas;
}

export function createBlockMaterials(blockType) {
    const data = BlockData[blockType];
    if (!data) return null;

    const faces = ['side', 'side', 'top', 'bottom', 'side', 'side'];
    const colors = [data.side, data.side, data.top, data.bottom, data.side, data.side];

    return faces.map((face, i) => {
        const canvas = generateFaceTexture(colors[i], blockType, face);
        const texture = new THREE.CanvasTexture(canvas);
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;

        const opts = { map: texture };

        // Transparent blocks
        if (blockType === BlockType.GLASS || blockType === BlockType.LEAVES ||
            blockType === BlockType.BIRCH_LEAVES || blockType === BlockType.SPRUCE_LEAVES) {
            opts.transparent = true;
            opts.opacity = blockType === BlockType.GLASS ? 0.5 : 0.9;
            opts.alphaTest = 0.1;
        }

        // Emissive blocks
        if (blockType === BlockType.GLOWSTONE) {
            opts.emissive = 0xaa8830;
            opts.emissiveIntensity = 0.5;
            return new THREE.MeshLambertMaterial(opts);
        }
        if (blockType === BlockType.JACK_O_LANTERN && face === 'side') {
            opts.emissive = 0xcc8820;
            opts.emissiveIntensity = 0.4;
            return new THREE.MeshLambertMaterial(opts);
        }

        return new THREE.MeshLambertMaterial(opts);
    });
}

const materialCache = {};

export function getBlockMaterials(blockType) {
    if (!materialCache[blockType]) {
        materialCache[blockType] = createBlockMaterials(blockType);
    }
    return materialCache[blockType];
}

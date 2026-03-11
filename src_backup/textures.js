/**
 * Texture atlas generator — creates procedural block textures.
 */
import * as THREE from 'three';
import { BlockType, BlockData } from './blocks.js';

const TEX_SIZE = 16; // pixels per texture

/**
 * Create a small procedural texture for a block face.
 */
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

    // Add pixel noise for texture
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

    // Grass top gets green specks
    if (type === BlockType.GRASS && face === 'top') {
        for (let i = 0; i < 30; i++) {
            const x = Math.random() * TEX_SIZE | 0;
            const y = Math.random() * TEX_SIZE | 0;
            const shade = 80 + Math.random() * 80 | 0;
            ctx.fillStyle = `rgb(${shade * 0.4 | 0},${shade},${shade * 0.3 | 0})`;
            ctx.fillRect(x, y, 1, 1);
        }
    }

    // Grass side gets a green top strip
    if (type === BlockType.GRASS && face === 'side') {
        const gr = 0x5d, gg = 0xa8, gb = 0x32;
        for (let x = 0; x < TEX_SIZE; x++) {
            for (let y = 0; y < 3; y++) {
                const noise = (Math.random() - 0.5) * 20;
                ctx.fillStyle = `rgb(${gr + noise | 0},${gg + noise | 0},${gb + noise | 0})`;
                ctx.fillRect(x, y, 1, 1);
            }
        }
    }

    // Wood gets vertical lines
    if (type === BlockType.WOOD && face === 'side') {
        for (let x = 0; x < TEX_SIZE; x += 3) {
            ctx.fillStyle = `rgba(0,0,0,0.1)`;
            ctx.fillRect(x, 0, 1, TEX_SIZE);
        }
    }

    // Wood top/bottom gets rings
    if (type === BlockType.WOOD && (face === 'top' || face === 'bottom')) {
        ctx.strokeStyle = 'rgba(80,50,20,0.3)';
        ctx.lineWidth = 1;
        for (let rad = 2; rad < 8; rad += 2) {
            ctx.beginPath();
            ctx.arc(8, 8, rad, 0, Math.PI * 2);
            ctx.stroke();
        }
    }

    // Lava gets bright flowing pattern
    if (type === BlockType.LAVA) {
        for (let i = 0; i < 28; i++) {
            const x = Math.random() * TEX_SIZE | 0;
            const y = Math.random() * TEX_SIZE | 0;
            const hot = Math.random() > 0.5;
            ctx.fillStyle = hot ? 'rgba(255,220,80,0.75)' : 'rgba(255,120,20,0.6)';
            ctx.fillRect(x, y, 1 + (Math.random() * 2 | 0), 1 + (Math.random() * 2 | 0));
        }
        ctx.strokeStyle = 'rgba(120,20,0,0.45)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
            ctx.beginPath();
            ctx.moveTo(0, (Math.random() * TEX_SIZE) | 0);
            ctx.lineTo(TEX_SIZE, (Math.random() * TEX_SIZE) | 0);
            ctx.stroke();
        }
    }

    // Torch texture
    if (type === BlockType.TORCH) {
        if (face === 'top') {
            ctx.fillStyle = 'rgba(255,220,140,0.9)';
            ctx.fillRect(4, 4, 8, 8);
            ctx.fillStyle = 'rgba(255,120,20,0.9)';
            ctx.fillRect(6, 2, 4, 4);
        } else {
            // Stick body
            ctx.fillStyle = 'rgba(90,60,30,0.85)';
            ctx.fillRect(6, 2, 4, 12);
            // Binding
            ctx.fillStyle = 'rgba(180,150,90,0.7)';
            ctx.fillRect(5, 3, 6, 2);
            // Flame
            ctx.fillStyle = 'rgba(255,180,60,0.9)';
            ctx.fillRect(5, 0, 6, 4);
        }
    }

    // Stone cracks
    if (type === BlockType.STONE || type === BlockType.COBBLESTONE) {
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

    // Cobblestone extra detail
    if (type === BlockType.COBBLESTONE) {
        for (let i = 0; i < 8; i++) {
            const cx = Math.random() * 12 + 2;
            const cy = Math.random() * 12 + 2;
            const shade = Math.random() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)';
            ctx.fillStyle = shade;
            ctx.fillRect(cx, cy, 3, 3);
        }
    }

    // Leaves get holes
    if (type === BlockType.LEAVES) {
        for (let i = 0; i < 20; i++) {
            const x = Math.random() * TEX_SIZE | 0;
            const y = Math.random() * TEX_SIZE | 0;
            const d = 10 + Math.random() * 40 | 0;
            ctx.fillStyle = `rgb(${d},${50 + d},${d})`;
            ctx.fillRect(x, y, 1, 1);
        }
    }

    // Planks get horizontal lines
    if (type === BlockType.PLANKS) {
        // Alternating plank rows
        ctx.fillStyle = 'rgba(255,220,160,0.08)';
        ctx.fillRect(0, 0, TEX_SIZE, 4);
        ctx.fillRect(0, 8, TEX_SIZE, 4);

        // Board seams
        for (let y = 0; y < TEX_SIZE; y += 4) {
            ctx.fillStyle = 'rgba(0,0,0,0.16)';
            ctx.fillRect(0, y, TEX_SIZE, 1);
        }

        // Vertical split between boards
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(7, 0, 1, TEX_SIZE);
        ctx.fillRect(8, 0, 1, TEX_SIZE);

        // Wood knots
        ctx.strokeStyle = 'rgba(70,40,15,0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(4, 6, 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(12, 11, 2, 0, Math.PI * 2);
        ctx.stroke();

        // Grain streaks
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        for (let y = 1; y < TEX_SIZE; y += 5) {
            ctx.fillRect(1, y, 5, 1);
            ctx.fillRect(9, y + 1 < TEX_SIZE ? y + 1 : y, 5, 1);
        }
    }

    // Crafting table top gets a grid pattern
    if (type === BlockType.CRAFTING_TABLE && face === 'top') {
        // Bold border frame
        ctx.strokeStyle = 'rgba(35,22,10,0.8)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0.5, 0.5, TEX_SIZE - 1, TEX_SIZE - 1);

        // Grid carving
        ctx.strokeStyle = 'rgba(0,0,0,0.32)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= TEX_SIZE; i += 4) {
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, TEX_SIZE); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(TEX_SIZE, i); ctx.stroke();
        }

        // Tool hints (hammer + saw-ish marks)
        ctx.fillStyle = 'rgba(55,35,18,0.45)';
        ctx.fillRect(2, 2, 5, 2);
        ctx.fillRect(4, 2, 2, 6);
        ctx.fillRect(9, 10, 5, 2);
        ctx.fillRect(12, 8, 2, 5);

        // Corner bolts
        ctx.fillStyle = 'rgba(30,20,10,0.55)';
        ctx.fillRect(1, 1, 2, 2);
        ctx.fillRect(13, 1, 2, 2);
        ctx.fillRect(1, 13, 2, 2);
        ctx.fillRect(13, 13, 2, 2);
    }
    // Crafting table side gets a saw-like pattern
    if (type === BlockType.CRAFTING_TABLE && face === 'side') {
        // Outer wood frame
        ctx.strokeStyle = 'rgba(40,25,12,0.75)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0.5, 0.5, TEX_SIZE - 1, TEX_SIZE - 1);

        // Drawer panel
        ctx.fillStyle = 'rgba(45,28,14,0.2)';
        ctx.fillRect(3, 4, 10, 8);
        ctx.strokeStyle = 'rgba(30,18,8,0.5)';
        ctx.strokeRect(3.5, 4.5, 9, 7);

        // Center latch
        ctx.fillStyle = 'rgba(180,150,70,0.55)';
        ctx.fillRect(7, 7, 2, 2);

        // Vertical saw-like strips
        ctx.fillStyle = 'rgba(0,0,0,0.13)';
        for (let x = 0; x < TEX_SIZE; x += 5) {
            ctx.fillRect(x, 0, 1, TEX_SIZE);
        }
    }

    // Iron ore gets beige/tan spots
    if (type === BlockType.IRON_ORE) {
        for (let i = 0; i < 6; i++) {
            const ox = Math.random() * 12 + 2 | 0;
            const oy = Math.random() * 12 + 2 | 0;
            ctx.fillStyle = `rgb(${200 + Math.random()*30|0},${180 + Math.random()*30|0},${150 + Math.random()*20|0})`;
            ctx.fillRect(ox, oy, 2, 2);
        }
    }

    // Coal ore gets black spots
    if (type === BlockType.COAL_ORE) {
        for (let i = 0; i < 8; i++) {
            const ox = Math.random() * 12 + 2 | 0;
            const oy = Math.random() * 12 + 2 | 0;
            ctx.fillStyle = `rgb(${10 + Math.random()*20|0},${10 + Math.random()*20|0},${10 + Math.random()*20|0})`;
            ctx.fillRect(ox, oy, 2, 2);
        }
    }

    // Brick pattern
    if (type === BlockType.BRICK) {
        ctx.strokeStyle = 'rgba(180,160,130,0.6)';
        ctx.lineWidth = 1;
        for (let y = 0; y < TEX_SIZE; y += 4) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(TEX_SIZE, y); ctx.stroke();
            const offset = (y % 8 === 0) ? 0 : 8;
            ctx.beginPath(); ctx.moveTo(offset, y); ctx.lineTo(offset, y + 4); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(offset + 8, y); ctx.lineTo(offset + 8, y + 4); ctx.stroke();
        }
    }

    // Bookshelf side gets book rows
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

    // Glass gets a slight cross pattern
    if (type === BlockType.GLASS) {
        ctx.strokeStyle = 'rgba(150,200,255,0.2)';
        ctx.lineWidth = 1;
        ctx.strokeRect(1, 1, 14, 14);
        // Highlight in corner
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.fillRect(2, 2, 4, 4);
    }

    // Furnace side gets a face
    if (type === BlockType.FURNACE && face === 'side') {
        ctx.fillStyle = 'rgba(30,30,30,0.5)';
        ctx.fillRect(4, 4, 8, 8);
        ctx.fillStyle = 'rgba(60,20,0,0.4)';
        ctx.fillRect(5, 8, 6, 3);
    }

    // Chest side gets a latch
    if (type === BlockType.CHEST && face === 'side') {
        ctx.fillStyle = 'rgba(60,50,30,0.4)';
        ctx.fillRect(3, 3, 10, 10);
        ctx.fillStyle = 'rgba(200,180,60,0.5)';
        ctx.fillRect(7, 6, 2, 3);
    }

    // Sandstone gets layered look
    if (type === BlockType.SANDSTONE) {
        ctx.fillStyle = 'rgba(0,0,0,0.04)';
        for (let y = 0; y < TEX_SIZE; y += 3) {
            ctx.fillRect(0, y, TEX_SIZE, 1);
        }
    }

    // Gravel gets varied spots
    if (type === BlockType.GRAVEL) {
        for (let i = 0; i < 12; i++) {
            const ox = Math.random() * 14 + 1 | 0;
            const oy = Math.random() * 14 + 1 | 0;
            const shade = 60 + Math.random() * 60 | 0;
            ctx.fillStyle = `rgb(${shade},${shade-5},${shade-10})`;
            ctx.fillRect(ox, oy, 2, 2);
        }
    }

    // Bed top gets a pillow and blanket pattern
    if (type === BlockType.BED && face === 'top') {
        // White pillow area
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillRect(2, 1, 12, 5);
        // Blanket lines
        ctx.fillStyle = 'rgba(0,0,0,0.1)';
        ctx.fillRect(0, 8, TEX_SIZE, 1);
        ctx.fillRect(0, 12, TEX_SIZE, 1);
    }
    if (type === BlockType.BED && face === 'side') {
        // Wooden frame at bottom
        ctx.fillStyle = 'rgba(140,100,60,0.6)';
        ctx.fillRect(0, 10, TEX_SIZE, 6);
    }

    return canvas;
}

/**
 * Build a set of materials for a block type (top, side, bottom)
 */
export function createBlockMaterials(blockType) {
    const data = BlockData[blockType];
    if (!data) return null;

    const faces = ['side', 'side', 'top', 'bottom', 'side', 'side']; // +x,-x, +y,-y, +z,-z
    const colors = [data.side, data.side, data.top, data.bottom, data.side, data.side];

    return faces.map((face, i) => {
        const canvas = generateFaceTexture(colors[i], blockType, face);
        const texture = new THREE.CanvasTexture(canvas);
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        return new THREE.MeshLambertMaterial({ map: texture });
    });
}

// Cache materials per block type
const materialCache = {};

export function getBlockMaterials(blockType) {
    if (!materialCache[blockType]) {
        materialCache[blockType] = createBlockMaterials(blockType);
    }
    return materialCache[blockType];
}

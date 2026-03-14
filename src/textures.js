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

    // Structured pixel variation (not pure random — uses position-based dithering)
    for (let y = 0; y < TEX_SIZE; y++) {
        for (let x = 0; x < TEX_SIZE; x++) {
            // Bayer-like dither pattern mixed with slight random
            const dither = ((x + y * 2) % 5 - 2) * 4;
            const noise = (Math.random() - 0.5) * 14 + dither;
            const nr = Math.max(0, Math.min(255, r + noise));
            const ng = Math.max(0, Math.min(255, g + noise));
            const nb = Math.max(0, Math.min(255, b + noise));
            ctx.fillStyle = `rgb(${nr|0},${ng|0},${nb|0})`;
            ctx.fillRect(x, y, 1, 1);
        }
    }

    // Dirt detail — darker organic spots and tiny stones
    if (type === BlockType.DIRT || (type === BlockType.GRASS && face !== 'top')) {
        for (let i = 0; i < 8; i++) {
            const sx = (Math.random() * 14 + 1) | 0;
            const sy = (Math.random() * 14 + 1) | 0;
            ctx.fillStyle = `rgba(60,40,20,${0.25 + Math.random() * 0.15})`;
            ctx.fillRect(sx, sy, 1 + (Math.random() * 2 | 0), 1);
        }
        for (let i = 0; i < 4; i++) {
            ctx.fillStyle = `rgba(160,140,120,${0.15 + Math.random() * 0.1})`;
            ctx.fillRect((Math.random() * 14 + 1) | 0, (Math.random() * 14 + 1) | 0, 1, 1);
        }
    }

    // Grass top — rich varied green with darker blade clusters
    if (type === BlockType.GRASS && face === 'top') {
        // Dark green blade clusters
        for (let i = 0; i < 20; i++) {
            const x = Math.random() * TEX_SIZE | 0;
            const y = Math.random() * TEX_SIZE | 0;
            const dark = 50 + Math.random() * 40 | 0;
            ctx.fillStyle = `rgb(${dark * 0.3 | 0},${dark + 40},${dark * 0.2 | 0})`;
            ctx.fillRect(x, y, 1, 1);
        }
        // Light green highlights
        for (let i = 0; i < 12; i++) {
            const x = Math.random() * TEX_SIZE | 0;
            const y = Math.random() * TEX_SIZE | 0;
            ctx.fillStyle = `rgba(120,200,60,${0.3 + Math.random() * 0.2})`;
            ctx.fillRect(x, y, 1, 1);
        }
        // Occasional very dark pixel for depth
        for (let i = 0; i < 6; i++) {
            ctx.fillStyle = 'rgba(20,50,10,0.4)';
            ctx.fillRect(Math.random() * 16 | 0, Math.random() * 16 | 0, 1, 1);
        }
    }
    // Grass side — jagged grass-to-dirt transition
    if (type === BlockType.GRASS && face === 'side') {
        const gr = 0x5d, gg = 0xa8, gb = 0x32;
        // Top 2-3 pixel grass fringe with jagged edge
        for (let x = 0; x < TEX_SIZE; x++) {
            const depth = 2 + ((x * 7 + 3) % 3); // jagged edge: 2-4 pixels deep
            for (let y = 0; y < depth; y++) {
                const noise2 = (Math.random() - 0.5) * 18;
                ctx.fillStyle = `rgb(${gr + noise2 | 0},${gg + noise2 | 0},${gb + noise2 | 0})`;
                ctx.fillRect(x, y, 1, 1);
            }
        }
        // Grass-to-dirt transition pixels
        for (let x = 0; x < TEX_SIZE; x++) {
            const edge = 2 + ((x * 7 + 3) % 3);
            if (Math.random() > 0.5) {
                ctx.fillStyle = `rgba(${gr},${gg},${gb},0.4)`;
                ctx.fillRect(x, edge, 1, 1);
            }
        }
    }

    // Wood logs — bark (sides)
    if ((type === BlockType.WOOD || type === BlockType.BIRCH_WOOD || type === BlockType.SPRUCE_WOOD) && face === 'side') {
        // Dark vertical bark grooves
        for (let x = 0; x < TEX_SIZE; x++) {
            // Irregular groove pattern
            const isGroove = (x % 3 === 0) || (x % 5 === 0 && x % 2 === 1);
            if (isGroove) {
                for (let y = 0; y < TEX_SIZE; y++) {
                    const depth = 0.15 + Math.random() * 0.15;
                    ctx.fillStyle = `rgba(0,0,0,${depth})`;
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
        // Horizontal bark bands (staggered dark lines)
        for (let y = 0; y < TEX_SIZE; y += 3 + (y % 2)) {
            const bandAlpha = 0.06 + Math.random() * 0.08;
            ctx.fillStyle = `rgba(0,0,0,${bandAlpha})`;
            ctx.fillRect(0, y, TEX_SIZE, 1);
        }
        // Some lighter bark highlights between grooves
        for (let i = 0; i < 12; i++) {
            const px = (Math.random() * TEX_SIZE) | 0;
            const py = (Math.random() * TEX_SIZE) | 0;
            ctx.fillStyle = `rgba(255,220,180,${0.06 + Math.random() * 0.06})`;
            ctx.fillRect(px, py, 1, 1 + (Math.random() * 2 | 0));
        }
    }

    // Wood logs — cross-section rings (top/bottom)
    if ((type === BlockType.WOOD || type === BlockType.BIRCH_WOOD || type === BlockType.SPRUCE_WOOD) && (face === 'top' || face === 'bottom')) {
        const cx8 = TEX_SIZE / 2 - 0.5;
        const cy8 = TEX_SIZE / 2 - 0.5;

        // Determine ring colors per wood type
        const darkRing = type === BlockType.BIRCH_WOOD ? [90, 70, 40]
            : type === BlockType.SPRUCE_WOOD ? [35, 20, 8]
            : [75, 40, 12];
        const lightRing = type === BlockType.BIRCH_WOOD ? [170, 150, 100]
            : type === BlockType.SPRUCE_WOOD ? [70, 45, 22]
            : [155, 115, 60];
        const barkEdge = type === BlockType.BIRCH_WOOD ? [160, 140, 100]
            : type === BlockType.SPRUCE_WOOD ? [30, 18, 6]
            : [55, 30, 10];

        // Draw pixel-by-pixel concentric rings
        for (let py = 0; py < TEX_SIZE; py++) {
            for (let px = 0; px < TEX_SIZE; px++) {
                const dx = px - cx8;
                const dy = py - cy8;
                const dist = Math.sqrt(dx * dx + dy * dy);

                // Outer bark edge (2-pixel border)
                if (dist > 6.5) {
                    const nr = barkEdge[0] + (Math.random() - 0.5) * 16;
                    const ng = barkEdge[1] + (Math.random() - 0.5) * 12;
                    const nb = barkEdge[2] + (Math.random() - 0.5) * 10;
                    ctx.fillStyle = `rgb(${nr|0},${ng|0},${nb|0})`;
                    ctx.fillRect(px, py, 1, 1);
                    continue;
                }

                // Concentric ring pattern — alternate dark/light every ~1.5 pixels
                const ringIndex = Math.floor(dist / 1.4);
                const isDark = ringIndex % 2 === 0;
                const rc = isDark ? darkRing : lightRing;
                const noise = (Math.random() - 0.5) * 18;
                const nr = Math.max(0, Math.min(255, rc[0] + noise));
                const ng = Math.max(0, Math.min(255, rc[1] + noise));
                const nb = Math.max(0, Math.min(255, rc[2] + noise));
                ctx.fillStyle = `rgb(${nr|0},${ng|0},${nb|0})`;
                ctx.fillRect(px, py, 1, 1);
            }
        }

        // Center pith dot
        ctx.fillStyle = `rgb(${darkRing[0]-10},${darkRing[1]-5},${darkRing[2]})`;
        ctx.fillRect(7, 7, 2, 2);
    }

    // Birch specific: white bark with black horizontal patches
    if (type === BlockType.BIRCH_WOOD && face === 'side') {
        for (let i = 0; i < 8; i++) {
            const px = (Math.random() * 12 + 1) | 0;
            const py = (Math.random() * 14 + 1) | 0;
            const w = 2 + (Math.random() * 4 | 0);
            ctx.fillStyle = `rgba(0,0,0,${0.25 + Math.random() * 0.2})`;
            ctx.fillRect(px, py, w, 1);
        }
    }

    // Spruce specific: extra-dark bark with subtle reddish-brown highlights
    if (type === BlockType.SPRUCE_WOOD && face === 'side') {
        for (let i = 0; i < 10; i++) {
            const px = (Math.random() * TEX_SIZE) | 0;
            const py = (Math.random() * TEX_SIZE) | 0;
            ctx.fillStyle = `rgba(60,30,10,${0.15 + Math.random() * 0.1})`;
            ctx.fillRect(px, py, 1, 1 + (Math.random() * 3 | 0));
        }
    }

    // Bedrock — chaotic dark pattern (Minecraft-style unbreakable look)
    if (type === BlockType.BEDROCK) {
        // Dark chaotic patches in varying grays
        for (let py = 0; py < TEX_SIZE; py++) {
            for (let px = 0; px < TEX_SIZE; px++) {
                const v = Math.random();
                const shade = v < 0.3 ? (15 + Math.random() * 15) :
                              v < 0.6 ? (35 + Math.random() * 20) :
                              v < 0.85 ? (55 + Math.random() * 20) :
                              (20 + Math.random() * 10);
                ctx.fillStyle = `rgb(${shade|0},${shade|0},${shade|0})`;
                ctx.fillRect(px, py, 1, 1);
            }
        }
        // Larger dark blobs
        for (let i = 0; i < 5; i++) {
            const bx = Math.random() * 13 + 1 | 0;
            const by = Math.random() * 13 + 1 | 0;
            ctx.fillStyle = `rgba(0,0,0,${0.3 + Math.random() * 0.3})`;
            ctx.fillRect(bx, by, 2 + (Math.random()*2|0), 2 + (Math.random()*2|0));
        }
    }

    // Sand — warm grain with subtle variation
    if (type === BlockType.SAND) {
        // Individual sand grains (slightly varying warm tones)
        for (let py = 0; py < TEX_SIZE; py++) {
            for (let px = 0; px < TEX_SIZE; px++) {
                const warm = (Math.random() - 0.5) * 12;
                const nr = Math.max(0, Math.min(255, r + warm + 2));
                const ng = Math.max(0, Math.min(255, g + warm));
                const nb = Math.max(0, Math.min(255, b + warm - 3));
                ctx.fillStyle = `rgb(${nr|0},${ng|0},${nb|0})`;
                ctx.fillRect(px, py, 1, 1);
            }
        }
        // Occasional darker grain
        for (let i = 0; i < 5; i++) {
            ctx.fillStyle = 'rgba(140,120,80,0.2)';
            ctx.fillRect(Math.random()*16|0, Math.random()*16|0, 1, 1);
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

    // Stone — subtle cracks and tonal patches (Minecraft-style)
    if (type === BlockType.STONE) {
        // Darker patches for depth
        for (let i = 0; i < 6; i++) {
            const px = Math.random() * 12 + 2 | 0;
            const py = Math.random() * 12 + 2 | 0;
            ctx.fillStyle = `rgba(0,0,0,${0.06 + Math.random() * 0.06})`;
            ctx.fillRect(px, py, 2 + (Math.random() * 2 | 0), 2);
        }
        // Subtle connected cracks (short pixel segments)
        for (let i = 0; i < 3; i++) {
            let cx = Math.random() * 14 + 1 | 0;
            let cy = Math.random() * 14 + 1 | 0;
            for (let s = 0; s < 3 + (Math.random() * 3 | 0); s++) {
                ctx.fillStyle = 'rgba(0,0,0,0.12)';
                ctx.fillRect(cx, cy, 1, 1);
                cx += Math.random() > 0.5 ? 1 : 0;
                cy += Math.random() > 0.5 ? 1 : 0;
            }
        }
        // Slight blue-gray tint pixels
        for (let i = 0; i < 5; i++) {
            ctx.fillStyle = 'rgba(100,105,120,0.08)';
            ctx.fillRect(Math.random() * 14 + 1 | 0, Math.random() * 14 + 1 | 0, 2, 1);
        }
    }

    // Cobblestone — distinct rounded cobble shapes with mortar lines
    if (type === BlockType.COBBLESTONE) {
        // Draw cobble shapes (3-5px patches in varying gray)
        const cobbles = [
            [1,1,4,3], [6,0,4,4], [11,1,4,3], [0,5,3,4], [4,4,5,4],
            [10,5,5,3], [1,9,4,3], [6,8,4,4], [11,9,4,3], [0,13,5,3],
            [5,12,4,3], [10,13,5,3]
        ];
        for (const [cx, cy, cw, ch] of cobbles) {
            const shade = 100 + Math.random() * 50 | 0;
            ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
            ctx.fillRect(cx, cy, cw, ch);
            // Inner highlight
            ctx.fillStyle = `rgba(255,255,255,${0.06 + Math.random() * 0.06})`;
            ctx.fillRect(cx + 1, cy, cw - 2, 1);
            // Inner shadow
            ctx.fillStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.06})`;
            ctx.fillRect(cx, cy + ch - 1, cw, 1);
        }
        // Mortar lines (dark)
        ctx.fillStyle = 'rgba(50,50,50,0.3)';
        for (let px = 0; px < 16; px++) {
            for (let py = 0; py < 16; py++) {
                let isMortar = false;
                for (const [cx, cy, cw, ch] of cobbles) {
                    if (px >= cx && px < cx + cw && py >= cy && py < cy + ch) { isMortar = false; break; }
                    isMortar = true;
                }
                // Mortar where no cobble covers
            }
        }
    }
    // Stone Bricks / Moss Stone shared cracks
    if (type === BlockType.STONE_BRICKS || type === BlockType.MOSS_STONE) {
        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.moveTo(Math.random() * TEX_SIZE, Math.random() * TEX_SIZE);
            ctx.lineTo(Math.random() * TEX_SIZE, Math.random() * TEX_SIZE);
            ctx.stroke();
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

    // Leaves (all types) — clustered leaf pixels with depth and gaps
    if (type === BlockType.LEAVES || type === BlockType.BIRCH_LEAVES || type === BlockType.SPRUCE_LEAVES) {
        // Leaf pixel clusters (2-3 pixels each)
        for (let i = 0; i < 15; i++) {
            const cx = Math.random() * 14 + 1 | 0;
            const cy = Math.random() * 14 + 1 | 0;
            const shade = 30 + Math.random() * 60 | 0;
            const isBirch = type === BlockType.BIRCH_LEAVES;
            const isSpruce = type === BlockType.SPRUCE_LEAVES;
            const lr = isSpruce ? shade * 0.2 : (isBirch ? shade * 0.5 : shade * 0.35);
            const lg = isSpruce ? shade + 20 : (isBirch ? shade + 50 : shade + 40);
            const lb = isSpruce ? shade * 0.15 : (isBirch ? shade * 0.3 : shade * 0.25);
            ctx.fillStyle = `rgb(${lr|0},${lg|0},${lb|0})`;
            // Small cluster shape
            ctx.fillRect(cx, cy, 2, 1);
            ctx.fillRect(cx + (Math.random()>0.5?1:0), cy+1, 1, 1);
        }
        // Dark depth pixels
        for (let i = 0; i < 10; i++) {
            ctx.fillStyle = 'rgba(10,30,5,0.35)';
            ctx.fillRect(Math.random()*16|0, Math.random()*16|0, 1, 1);
        }
        // Light highlight pixels
        for (let i = 0; i < 6; i++) {
            ctx.fillStyle = 'rgba(150,220,80,0.2)';
            ctx.fillRect(Math.random()*16|0, Math.random()*16|0, 1, 1);
        }
        // Gap pixels (near-black for transparency feel)
        for (let i = 0; i < 4; i++) {
            ctx.fillStyle = 'rgba(5,15,5,0.5)';
            ctx.fillRect(Math.random()*16|0, Math.random()*16|0, 1, 1);
        }
    }

    // Planks / slabs / beams — 4 horizontal boards with grain detail (Minecraft-style)
    // Covers oak, birch, and spruce variants (single, double, horizontal, and vertical)
    const isPlankType = (
        type === BlockType.PLANKS || type === BlockType.OAK_SLAB ||
        type === BlockType.PLANK_BEAM_NS || type === BlockType.PLANK_BEAM_EW ||
        type === BlockType.PLANK_BEAM_NS_DOUBLE || type === BlockType.PLANK_BEAM_EW_DOUBLE ||
        type === BlockType.BIRCH_PLANKS ||
        type === BlockType.BIRCH_PLANK_BEAM_NS || type === BlockType.BIRCH_PLANK_BEAM_EW ||
        type === BlockType.BIRCH_PLANK_BEAM_NS_DOUBLE || type === BlockType.BIRCH_PLANK_BEAM_EW_DOUBLE ||
        type === BlockType.SPRUCE_PLANKS ||
        type === BlockType.SPRUCE_PLANK_BEAM_NS || type === BlockType.SPRUCE_PLANK_BEAM_EW ||
        type === BlockType.SPRUCE_PLANK_BEAM_NS_DOUBLE || type === BlockType.SPRUCE_PLANK_BEAM_EW_DOUBLE ||
        // Vertical planks
        type === BlockType.VERT_PLANK_NS || type === BlockType.VERT_PLANK_EW ||
        type === BlockType.VERT_PLANK_NS_DOUBLE || type === BlockType.VERT_PLANK_EW_DOUBLE ||
        type === BlockType.BIRCH_VERT_PLANK_NS || type === BlockType.BIRCH_VERT_PLANK_EW ||
        type === BlockType.BIRCH_VERT_PLANK_NS_DOUBLE || type === BlockType.BIRCH_VERT_PLANK_EW_DOUBLE ||
        type === BlockType.SPRUCE_VERT_PLANK_NS || type === BlockType.SPRUCE_VERT_PLANK_EW ||
        type === BlockType.SPRUCE_VERT_PLANK_NS_DOUBLE || type === BlockType.SPRUCE_VERT_PLANK_EW_DOUBLE
    );
    if (isPlankType) {
        // 4 boards, each 4px tall, alternating slight shade
        const boardShades = [0, -8, 4, -4];
        for (let board = 0; board < 4; board++) {
            const by = board * 4;
            const shade = boardShades[board];
            // Board base
            for (let py = by; py < by + 4; py++) {
                for (let px = 0; px < TEX_SIZE; px++) {
                    const grain = ((px + py * 3) % 7 < 2) ? -5 : 3;
                    const nr = Math.max(0, Math.min(255, r + shade + grain + (Math.random()-0.5)*8));
                    const ng = Math.max(0, Math.min(255, g + shade + grain + (Math.random()-0.5)*8));
                    const nb = Math.max(0, Math.min(255, b + shade + grain + (Math.random()-0.5)*8));
                    ctx.fillStyle = `rgb(${nr|0},${ng|0},${nb|0})`;
                    ctx.fillRect(px, py, 1, 1);
                }
            }
            // Board separator line (dark)
            ctx.fillStyle = 'rgba(0,0,0,0.22)';
            ctx.fillRect(0, by, TEX_SIZE, 1);
        }
        // Vertical divider (offset between boards like real Minecraft planks)
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        ctx.fillRect(7, 0, 1, 8);
        ctx.fillRect(11, 8, 1, 8);
        // Knot detail
        if (Math.random() > 0.5) {
            ctx.fillStyle = 'rgba(80,50,20,0.3)';
            ctx.fillRect(4 + (Math.random()*8|0), 2 + (Math.random()*12|0), 2, 2);
        }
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

    // Ore textures — Minecraft-style L-shaped and clustered deposits on stone base
    // Helper: draw ore deposit cluster with characteristic shapes
    function drawOreDeposits(ctx, color1, color2, count, size) {
        // Predefined cluster positions for consistent Minecraft-like placement
        const positions = [
            [3, 3], [9, 2], [12, 6], [2, 10], [7, 8], [11, 12], [5, 13], [13, 3]
        ];
        for (let i = 0; i < Math.min(count, positions.length); i++) {
            const [bx, by] = positions[i];
            const c = Math.random() > 0.5 ? color1 : color2;
            // L-shape or 2x2 cluster
            const shape = Math.random();
            if (shape < 0.3) {
                // L-shape
                ctx.fillStyle = c;
                ctx.fillRect(bx, by, 2, 1);
                ctx.fillRect(bx, by + 1, 1, 1);
            } else if (shape < 0.6) {
                // 2x2 block
                ctx.fillStyle = c;
                ctx.fillRect(bx, by, 2, 2);
            } else {
                // 1x3 or 3x1 line
                ctx.fillStyle = c;
                if (Math.random() > 0.5) ctx.fillRect(bx, by, 3, 1);
                else ctx.fillRect(bx, by, 1, 3);
            }
            // Highlight pixel
            ctx.fillStyle = `rgba(255,255,255,0.15)`;
            ctx.fillRect(bx, by, 1, 1);
        }
    }

    if (type === BlockType.IRON_ORE) {
        drawOreDeposits(ctx,
            `rgb(${210 + Math.random()*20|0},${190 + Math.random()*20|0},${160 + Math.random()*15|0})`,
            `rgb(${185 + Math.random()*20|0},${165 + Math.random()*20|0},${140 + Math.random()*15|0})`,
            5, 2);
    }
    if (type === BlockType.COAL_ORE) {
        drawOreDeposits(ctx,
            `rgb(${15 + Math.random()*15|0},${15 + Math.random()*15|0},${15 + Math.random()*15|0})`,
            `rgb(${30 + Math.random()*15|0},${25 + Math.random()*15|0},${25 + Math.random()*15|0})`,
            6, 2);
    }
    if (type === BlockType.DIAMOND_ORE) {
        drawOreDeposits(ctx,
            `rgb(${90 + Math.random()*30|0},${210 + Math.random()*40|0},${230 + Math.random()*25|0})`,
            `rgb(${70 + Math.random()*30|0},${190 + Math.random()*40|0},${210 + Math.random()*25|0})`,
            5, 2);
    }
    if (type === BlockType.GOLD_ORE) {
        drawOreDeposits(ctx,
            `rgb(${230 + Math.random()*25|0},${200 + Math.random()*30|0},${30 + Math.random()*20|0})`,
            `rgb(${210 + Math.random()*25|0},${180 + Math.random()*30|0},${20 + Math.random()*20|0})`,
            5, 2);
    }
    if (type === BlockType.EMERALD_ORE) {
        drawOreDeposits(ctx,
            `rgb(${30 + Math.random()*20|0},${180 + Math.random()*50|0},${30 + Math.random()*20|0})`,
            `rgb(${20 + Math.random()*20|0},${150 + Math.random()*50|0},${20 + Math.random()*20|0})`,
            4, 2);
    }
    if (type === BlockType.REDSTONE_ORE) {
        drawOreDeposits(ctx,
            `rgb(${200 + Math.random()*55|0},${15 + Math.random()*20|0},${15 + Math.random()*20|0})`,
            `rgb(${170 + Math.random()*55|0},${10 + Math.random()*20|0},${10 + Math.random()*20|0})`,
            6, 2);
    }
    if (type === BlockType.LAPIS_ORE) {
        drawOreDeposits(ctx,
            `rgb(${25 + Math.random()*20|0},${50 + Math.random()*30|0},${160 + Math.random()*60|0})`,
            `rgb(${20 + Math.random()*20|0},${40 + Math.random()*30|0},${140 + Math.random()*60|0})`,
            5, 2);
    }

    // Brick / Nether Brick pattern — proper running bond with mortar
    if (type === BlockType.BRICK || type === BlockType.NETHER_BRICK) {
        const mortarColor = type === BlockType.NETHER_BRICK ? 'rgba(80,40,40,0.6)' : 'rgba(180,160,130,0.7)';
        // Draw mortar grid first
        ctx.fillStyle = mortarColor;
        ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
        // Draw individual bricks
        const brickColor = type === BlockType.NETHER_BRICK ? [45, 22, 22] : [160, 65, 50];
        for (let row = 0; row < 4; row++) {
            const by = row * 4;
            const offset = (row % 2 === 0) ? 0 : 4; // Running bond offset
            for (let col = -1; col < 3; col++) {
                const bx = col * 8 + offset;
                // Brick with slight color variation
                const vr = brickColor[0] + (Math.random()-0.5)*20 | 0;
                const vg = brickColor[1] + (Math.random()-0.5)*15 | 0;
                const vb = brickColor[2] + (Math.random()-0.5)*15 | 0;
                ctx.fillStyle = `rgb(${vr},${vg},${vb})`;
                ctx.fillRect(Math.max(0, bx + 1), by + 1, 6, 2);
                // Subtle highlight on top edge
                ctx.fillStyle = 'rgba(255,200,150,0.08)';
                ctx.fillRect(Math.max(0, bx + 1), by + 1, 6, 1);
            }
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

    // Glass — thin frame with corner highlight (Minecraft-style)
    if (type === BlockType.GLASS) {
        // Border frame (light blue-gray)
        ctx.strokeStyle = 'rgba(160,210,255,0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0.5, 0.5, TEX_SIZE - 1, TEX_SIZE - 1);
        // Inner frame line
        ctx.strokeStyle = 'rgba(120,180,230,0.15)';
        ctx.strokeRect(1.5, 1.5, TEX_SIZE - 3, TEX_SIZE - 3);
        // Corner reflection highlight
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(2, 2, 3, 1);
        ctx.fillRect(2, 3, 1, 2);
        // Opposite corner subtle glint
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.fillRect(12, 13, 2, 1);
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

    // Sandstone — horizontal strata layers
    if (type === BlockType.SANDSTONE) {
        if (face === 'side') {
            // Clear horizontal bands with alternating tones
            for (let y = 0; y < TEX_SIZE; y++) {
                const band = Math.floor(y / 3);
                const shade = (band % 2 === 0) ? 0.06 : -0.04;
                ctx.fillStyle = shade > 0 ? `rgba(0,0,0,${shade})` : `rgba(255,255,200,${-shade})`;
                ctx.fillRect(0, y, TEX_SIZE, 1);
            }
            // Erosion detail
            for (let i = 0; i < 4; i++) {
                ctx.fillStyle = 'rgba(0,0,0,0.05)';
                ctx.fillRect(Math.random()*14+1|0, Math.random()*14+1|0, 2, 1);
            }
        }
        if (face === 'top' || face === 'bottom') {
            // Smooth top with subtle grain
            for (let i = 0; i < 6; i++) {
                ctx.fillStyle = 'rgba(180,160,100,0.1)';
                ctx.fillRect(Math.random()*14+1|0, Math.random()*14+1|0, 2, 2);
            }
        }
    }

    // Gravel — distinct small stones in varying shades
    if (type === BlockType.GRAVEL) {
        // Individual gravel stones
        const stones = [
            [1,1,3,2], [5,0,2,2], [9,1,3,2], [13,0,2,2],
            [0,4,2,3], [3,3,3,2], [7,4,2,2], [10,3,3,3], [14,4,2,2],
            [1,7,2,2], [4,6,3,2], [8,7,2,3], [12,6,3,2],
            [0,10,3,2], [4,9,2,3], [7,10,3,2], [11,9,2,2], [14,10,2,2],
            [2,12,2,3], [5,13,3,2], [9,12,2,2], [12,13,3,2]
        ];
        for (const [sx, sy, sw, sh] of stones) {
            const shade = 70 + Math.random() * 70 | 0;
            ctx.fillStyle = `rgb(${shade+5},${shade},${shade-5})`;
            ctx.fillRect(sx, sy, sw, sh);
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

    // Obsidian: very dark with purple-blue sheen streaks
    if (type === BlockType.OBSIDIAN) {
        // Purple sheen streaks
        for (let i = 0; i < 5; i++) {
            const sx = Math.random() * 14 + 1 | 0;
            const sy = Math.random() * 14 + 1 | 0;
            const len = 2 + Math.random() * 4 | 0;
            ctx.fillStyle = `rgba(${50+Math.random()*30|0},15,${80+Math.random()*50|0},0.4)`;
            ctx.fillRect(sx, sy, len, 1);
        }
        // Bright reflection spots
        for (let i = 0; i < 3; i++) {
            ctx.fillStyle = `rgba(${60+Math.random()*20|0},30,${120+Math.random()*40|0},0.5)`;
            ctx.fillRect(Math.random()*14+1|0, Math.random()*14+1|0, 1, 1);
        }
        // Deep shadow patches
        for (let i = 0; i < 4; i++) {
            ctx.fillStyle = 'rgba(0,0,10,0.3)';
            ctx.fillRect(Math.random()*12+2|0, Math.random()*12+2|0, 2, 2);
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

    // Wool patterns — soft fibrous texture with cross-hatch
    if (type >= BlockType.WOOL_WHITE && type <= BlockType.WOOL_YELLOW) {
        // Horizontal fiber lines
        for (let y = 0; y < TEX_SIZE; y += 2) {
            ctx.fillStyle = 'rgba(255,255,255,0.06)';
            ctx.fillRect(0, y, TEX_SIZE, 1);
        }
        // Vertical fiber lines (cross-hatch)
        for (let x = 0; x < TEX_SIZE; x += 2) {
            ctx.fillStyle = 'rgba(0,0,0,0.04)';
            ctx.fillRect(x, 0, 1, TEX_SIZE);
        }
        // Random lighter tufts
        for (let i = 0; i < 8; i++) {
            ctx.fillStyle = 'rgba(255,255,255,0.1)';
            ctx.fillRect(Math.random()*14+1|0, Math.random()*14+1|0, 2, 2);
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

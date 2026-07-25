'use strict';

// ====== BLOCK TYPES ======
const AIR=0, STONE=1, DIRT=2, GRASS=3, SAND=4, WATER=5, WOOD=6, LEAVES=7, SNOW=8;
const IRON_ORE=9, GOLD_ORE=10, LAPIS_ORE=11, REDSTONE_ORE=12, DIAMOND_ORE=13, NETHERITE_ORE=14;
const FROSTING_WHITE=15, FROSTING_BROWN=16, FROSTING_PINK=17, SPRINKLE=18;
const CANDY_CANE=19, CANDY_CANE_PILLAR=20, PLANKS=21, GLASS=22;
const CRAFTING_TABLE=23, FURNACE=24, BEDROCK=25, MUSHROOM_STALK=26, MUSHROOM_CAP=27;
const DARK_STONE=28, DARK_GRASS=29, SUGAR_BLOCK=30, LOLLIPOP_STICK=31, LOLLIPOP_TOP=32;
const CUPCAKE_CHEST=33, WAFER_DOOR=34, CANDY_FENCE=35, WAFER_LADDER=36, CANDY_SIGN=37;
const WAFER_SLAB=38, WAFER_STAIRS=39, MARSHMALLOW_BED=40, LOLLIPOP_LAMP=41;
const FROSTING_SOIL=42, COOKIE_CROP=43, SUGAR_CANE_CROP=44, GUMMY_BUSH=45;
const JELLY_WIRE=46, SUGAR_SWITCH=47, FROSTING_PLATE=48, DELAY_CANDY=49, NOTE_CANDY=50;
const LAST_BLOCK=NOTE_CANDY;

// ====== BLOCK REGISTRY ======
// Single source of truth for all block definitions.
// Each block ID maps to {name, hardness, tiles, color, toolType, transparent, solid}.
// Adding a new block type only requires an entry here + generation rules + atlas tile.
const BLOCK_REGISTRY = {};
BLOCK_REGISTRY[AIR]              = {name:'Air',             hardness:0,        tiles:null,       color:null,      toolType:null,      transparent:true,  solid:false};
BLOCK_REGISTRY[STONE]            = {name:'Marshmallow Stone', hardness:3.0,     tiles:[0,0,0],    color:'#B9B3BC', toolType:'pickaxe', transparent:false, solid:true};
BLOCK_REGISTRY[DIRT]             = {name:'Graham Crumb',     hardness:0.5,      tiles:[1,1,1],    color:'#9A623A', toolType:'shovel',  transparent:false, solid:true};
BLOCK_REGISTRY[GRASS]            = {name:'Strawberry Wafer', hardness:0.5,      tiles:[2,3,1],    color:'#B64D67', toolType:'shovel',  transparent:false, solid:true};
BLOCK_REGISTRY[SAND]             = {name:'Sand',            hardness:0.5,      tiles:[4,4,4],    color:'#DDBF83', toolType:'shovel',  transparent:false, solid:true};
BLOCK_REGISTRY[WATER]            = {name:'Water',           hardness:Infinity, tiles:[5,5,5],    color:'#4899B2', toolType:null,      transparent:true,  solid:false};
BLOCK_REGISTRY[WOOD]             = {name:'Chocolate Log',   hardness:1.0,      tiles:[7,6,7],    color:'#5A321F', toolType:'axe',     transparent:false, solid:true};
BLOCK_REGISTRY[LEAVES]           = {name:'Mintberry Leaves', hardness:0.3,      tiles:[8,8,8],    color:'#5C9A77', toolType:null,      transparent:true,  solid:true};
BLOCK_REGISTRY[SNOW]             = {name:'Snow',            hardness:0.3,      tiles:[9,9,9],    color:'#E9EEF4', toolType:'shovel',  transparent:false, solid:true};
BLOCK_REGISTRY[IRON_ORE]         = {name:'Iron Ore',        hardness:5.0,      tiles:[10,10,10], color:'#D7A07A', toolType:'pickaxe', transparent:false, solid:true};
BLOCK_REGISTRY[GOLD_ORE]         = {name:'Gold Ore',        hardness:5.0,      tiles:[11,11,11], color:'#F1C84A', toolType:'pickaxe', transparent:false, solid:true};
BLOCK_REGISTRY[LAPIS_ORE]        = {name:'Lapis Ore',       hardness:5.0,      tiles:[12,12,12], color:'#388DD1', toolType:'pickaxe', transparent:false, solid:true};
BLOCK_REGISTRY[REDSTONE_ORE]     = {name:'Sugar Crystal Ore', hardness:5.0,     tiles:[13,13,13], color:'#E03563', toolType:'pickaxe', transparent:false, solid:true};
BLOCK_REGISTRY[DIAMOND_ORE]      = {name:'Diamond Ore',     hardness:5.0,      tiles:[14,14,14], color:'#5EE1E6', toolType:'pickaxe', transparent:false, solid:true};
BLOCK_REGISTRY[NETHERITE_ORE]    = {name:'Netherite Ore',   hardness:5.0,      tiles:[15,15,15], color:'#4B3E50', toolType:'pickaxe', transparent:false, solid:true};
BLOCK_REGISTRY[FROSTING_WHITE]   = {name:'Frosting White',  hardness:0.5,      tiles:[16,16,16], color:'#F4F1EC', toolType:null,      transparent:false, solid:true};
BLOCK_REGISTRY[FROSTING_BROWN]   = {name:'Frosting Brown',  hardness:0.5,      tiles:[17,17,17], color:'#5C321F', toolType:null,      transparent:false, solid:true};
BLOCK_REGISTRY[FROSTING_PINK]    = {name:'Frosting Pink',   hardness:0.5,      tiles:[18,18,18], color:'#D85C86', toolType:null,      transparent:false, solid:true};
BLOCK_REGISTRY[SPRINKLE]         = {name:'Sprinkle',        hardness:0.5,      tiles:[19,19,19], color:'#E9DCC8', toolType:null,      transparent:false, solid:true};
BLOCK_REGISTRY[CANDY_CANE]       = {name:'Candy Cane',      hardness:1.0,      tiles:[20,20,20], color:'#FF4444', toolType:'axe',     transparent:false, solid:true};
BLOCK_REGISTRY[CANDY_CANE_PILLAR] = {name:'Candy Cane Pillar', hardness:1.0,     tiles:[21,21,21], color:'#FF4444', toolType:'axe',     transparent:false, solid:true};
BLOCK_REGISTRY[PLANKS]           = {name:'Planks',          hardness:1.0,      tiles:[22,22,22], color:'#C58B5F', toolType:'axe',     transparent:false, solid:true};
BLOCK_REGISTRY[GLASS]            = {name:'Hard Candy Glass', hardness:0.3,     tiles:[23,23,23], color:'#97DCE8', toolType:null,      transparent:true,  solid:true};
BLOCK_REGISTRY[CRAFTING_TABLE]   = {name:'Crafting Table',  hardness:1.0,      tiles:[24,25,22], color:'#E8B4C8', toolType:'axe',     transparent:false, solid:true};
BLOCK_REGISTRY[FURNACE]          = {name:'Candy Oven',      hardness:3.0,      tiles:[0,26,0],   color:'#AAA2B0', toolType:'pickaxe', transparent:false, solid:true, emission:0.72};
BLOCK_REGISTRY[BEDROCK]          = {name:'Bedrock',         hardness:Infinity, tiles:[27,27,27], color:'#302733', toolType:'pickaxe', transparent:false, solid:true};
BLOCK_REGISTRY[MUSHROOM_STALK]   = {name:'Mushroom Stalk',  hardness:0.5,      tiles:[28,28,28], color:'#FFF8DC', toolType:null,      transparent:false, solid:true};
BLOCK_REGISTRY[MUSHROOM_CAP]     = {name:'Mushroom Cap',    hardness:0.5,      tiles:[29,29,29], color:'#FF69B4', toolType:null,      transparent:false, solid:true};
BLOCK_REGISTRY[DARK_STONE]       = {name:'Dark Stone',      hardness:3.0,      tiles:[30,30,30], color:'#302637', toolType:'pickaxe', transparent:false, solid:true};
BLOCK_REGISTRY[DARK_GRASS]       = {name:'Dark Grass',      hardness:0.5,      tiles:[31,32,30], color:'#49304F', toolType:'shovel',  transparent:false, solid:true};
BLOCK_REGISTRY[SUGAR_BLOCK]      = {name:'Sugar Block',     hardness:0.5,      tiles:[33,33,33], color:'#F1E8E6', toolType:null,      transparent:false, solid:true};
BLOCK_REGISTRY[LOLLIPOP_STICK]   = {name:'Lollipop Stick',  hardness:1.0,      tiles:[34,34,34], color:'#B98758', toolType:'axe',     transparent:false, solid:true};
BLOCK_REGISTRY[LOLLIPOP_TOP]     = {name:'Gumdrop Foliage', hardness:0.5,      tiles:[35,35,35], color:'#B34D70', toolType:null,      transparent:false, solid:true};
BLOCK_REGISTRY[CUPCAKE_CHEST]    = {name:'Cupcake Chest',   hardness:1.5,      tiles:[60,61,60], color:'#A94B69', toolType:'axe', transparent:false, solid:true};
BLOCK_REGISTRY[WAFER_DOOR]       = {name:'Wafer Door',      hardness:1.0,      tiles:[62,62,62], color:'#B87845', toolType:'axe', transparent:true, solid:true};
BLOCK_REGISTRY[CANDY_FENCE]      = {name:'Candy-Cane Fence', hardness:1.0,     tiles:[63,63,63], color:'#F13B55', toolType:'axe', transparent:true, solid:true};
BLOCK_REGISTRY[WAFER_LADDER]     = {name:'Wafer Ladder',    hardness:0.5,      tiles:[64,64,64], color:'#C48751', toolType:'axe', transparent:true, solid:false};
BLOCK_REGISTRY[CANDY_SIGN]       = {name:'Candy Sign',      hardness:0.5,      tiles:[65,65,65], color:'#8A5337', toolType:'axe', transparent:true, solid:false};
BLOCK_REGISTRY[WAFER_SLAB]       = {name:'Wafer Slab',      hardness:1.0,      tiles:[66,66,66], color:'#C48751', toolType:'axe', transparent:true, solid:true};
BLOCK_REGISTRY[WAFER_STAIRS]     = {name:'Wafer Stairs',    hardness:1.0,      tiles:[66,66,66], color:'#C48751', toolType:'axe', transparent:true, solid:true};
BLOCK_REGISTRY[MARSHMALLOW_BED]  = {name:'Marshmallow Bed', hardness:0.6,      tiles:[67,67,67], color:'#FFF5FA', toolType:null, transparent:true, solid:true};
BLOCK_REGISTRY[LOLLIPOP_LAMP]    = {name:'Lollipop Lamp',   hardness:0.8,      tiles:[68,68,68], color:'#FFD85C', toolType:null, transparent:false, solid:true, emission:0.95};
BLOCK_REGISTRY[FROSTING_SOIL]    = {name:'Frosting Soil',   hardness:0.5,      tiles:[69,70,1], color:'#8C5A45', toolType:'shovel', transparent:false, solid:true};
BLOCK_REGISTRY[COOKIE_CROP]      = {name:'Cookie Wheat',    hardness:0.1,      tiles:[71,71,71], color:'#E3B45F', toolType:null, transparent:true, solid:false};
BLOCK_REGISTRY[SUGAR_CANE_CROP]  = {name:'Sugar Cane',      hardness:0.1,      tiles:[72,72,72], color:'#F7F0C0', toolType:null, transparent:true, solid:false};
BLOCK_REGISTRY[GUMMY_BUSH]       = {name:'Gummy Berry Bush', hardness:0.2,     tiles:[73,73,73], color:'#9FD45D', toolType:null, transparent:true, solid:false};
BLOCK_REGISTRY[JELLY_WIRE]       = {name:'Jelly Wire',      hardness:0.2,      tiles:[86,86,86], color:'#E13B70', toolType:null, transparent:true, solid:false};
BLOCK_REGISTRY[SUGAR_SWITCH]     = {name:'Sugar Switch',    hardness:0.4,      tiles:[87,87,87], color:'#F7F0C0', toolType:null, transparent:true, solid:false};
BLOCK_REGISTRY[FROSTING_PLATE]   = {name:'Frosting Pressure Plate', hardness:0.3, tiles:[88,88,88], color:'#FFF0F5', toolType:null, transparent:true, solid:true};
BLOCK_REGISTRY[DELAY_CANDY]      = {name:'Delay Candy',     hardness:0.4,      tiles:[89,89,89], color:'#9C7AF4', toolType:null, transparent:true, solid:false};
BLOCK_REGISTRY[NOTE_CANDY]       = {name:'Note Candy',      hardness:0.6,      tiles:[90,90,90], color:'#57B8D9', toolType:null, transparent:false, solid:true};

// ====== DERIVED LOOKUPS (computed from BLOCK_REGISTRY) ======
// These arrays are still extended by items.js for non-block items (tools, treats, etc.)
const BLOCK_NAMES = [];
const BLOCK_HARDNESS = [];
const BLOCK_TILES = [];
const BLOCK_COLORS = [];

for (let i = 0; i <= LAST_BLOCK; i++) {
    const entry = BLOCK_REGISTRY[i];
    if (!entry) continue;
    BLOCK_NAMES[i] = entry.name;
    BLOCK_HARDNESS[i] = entry.hardness;
    BLOCK_TILES[i] = entry.tiles;
    BLOCK_COLORS[i] = entry.color;
}

function isTransparent(b) { return BLOCK_REGISTRY[b] ? BLOCK_REGISTRY[b].transparent : false; }
function isSolid(b) { return BLOCK_REGISTRY[b] ? BLOCK_REGISTRY[b].solid : false; }

// Tile indices: each block -> [top, side, bottom]
// Tiles are 16x16 in a 16x16 grid atlas (256x256)
const TILE_TOP = 0, TILE_SIDE = 1, TILE_BOTTOM = 2;

'use strict';

const STRUCTURE_FAMILIES=['gingerbread-village','cupcake-shrine','candy-castle','sprinkle-geode'];

function structurePlan(seed,sectorX,sectorZ,familyIndex){
    const rng=CandyCore.createRng(seed,'structure',game.generatorVersion,sectorX,sectorZ,familyIndex);
    return {family:STRUCTURE_FAMILIES[familyIndex%STRUCTURE_FAMILIES.length],rotation:Math.floor(rng()*4),offsetX:10+Math.floor(rng()*28),offsetZ:10+Math.floor(rng()*28),lootRolls:[rng(),rng(),rng()]};
}

function rotateStructure(dx,dz,rotation){for(let i=0;i<rotation;i++){const next=dx;dx=-dz;dz=next;}return[dx,dz];}

function structureLoot(plan){const common=[ITEM_COOKIE_SEEDS,ITEM_FLOUR,ITEM_GUMMY_BERRIES,ITEM_IRON_INGOT],rare=[ITEM_GOLD_INGOT,ITEM_LAPIS_GEM,ITEM_DIAMOND_GEM];return plan.lootRolls.map((roll,index)=>({id:index===2&&roll>.82?rare[Math.floor(roll*rare.length)%rare.length]:common[Math.floor(roll*common.length)%common.length],count:1+Math.floor(roll*3)}));}

function placeStructureChest(x,y,z,plan){setBlock(x,y,z,CUPCAKE_CHEST);game.blockStates.set(blockEntityKey(x,y,z),{facing:plan.rotation,open:false,text:'',connections:0});const slots=new Array(27).fill(null);structureLoot(plan).forEach((item,index)=>slots[index]=item);game.blockEntities.set(blockEntityKey(x,y,z),{type:'chest',structure:plan.family,opened:false,slots});}

function siteForStructure(plan,sectorX,sectorZ,spawnX,spawnZ){const x=sectorX*64+plan.offsetX,z=sectorZ*64+plan.offsetZ;if(x<9||z<9||x>=WORLD_W-9||z>=WORLD_D-9||(x-spawnX)**2+(z-spawnZ)**2<34**2)return null;let min=CHUNK_H,max=0;for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){const y=getHighestSolidY(x+dx,z+dz);min=Math.min(min,y);max=Math.max(max,y);}return max-min<=3&&max>WATER_LEVEL&&max<CHUNK_H-14?{x,y:max+1,z}:null;}

function placeExplorationStructure(site,plan){const {x,y,z}=site,wall=plan.family==='candy-castle'?STONE:plan.family==='sprinkle-geode'?GLASS:plan.family==='cupcake-shrine'?FROSTING_PINK:PLANKS,accent=plan.family==='candy-castle'?CANDY_CANE_PILLAR:plan.family==='sprinkle-geode'?SPRINKLE:FROSTING_WHITE;
    for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){setBlock(x+dx,y-1,z+dz,wall);if(Math.abs(dx)===4||Math.abs(dz)===4)for(let dy=0;dy<4;dy++)setBlock(x+dx,y+dy,z+dz,wall);}
    const [doorX,doorZ]=rotateStructure(0,-4,plan.rotation);for(let dy=0;dy<3;dy++)setBlock(x+doorX,y+dy,z+doorZ,AIR);
    for(const [dx,dz] of [[-3,-3],[3,-3],[-3,3],[3,3]])for(let dy=4;dy<7;dy++)setBlock(x+dx,y+dy,z+dz,accent);
    placeStructureChest(x,y,z,plan);game.generatedStructures.push({family:plan.family,x,y,z,rotation:plan.rotation});
}

function generateExplorationStructures(spawnX,spawnZ){game.generatedStructures=[];const occupied=[];for(let sz=0;sz<4;sz++)for(let sx=0;sx<4;sx++){const family=(sx+sz*4)%STRUCTURE_FAMILIES.length,plan=structurePlan(game.worldSeed||'legacy-candy-world',sx,sz,family),site=siteForStructure(plan,sx,sz,spawnX,spawnZ);if(!site||occupied.some(other=>(other.x-site.x)**2+(other.z-site.z)**2<28**2))continue;placeExplorationStructure(site,plan);occupied.push(site);}}

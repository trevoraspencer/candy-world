'use strict';

const STRUCTURE_FAMILIES=['gingerbread-village','cupcake-shrine','candy-castle','sprinkle-geode'];

function structurePlan(seed,sectorX,sectorZ,familyIndex){
    const rng=CandyCore.createRng(seed,'structure',game.generatorVersion,sectorX,sectorZ,familyIndex);
    return {family:STRUCTURE_FAMILIES[familyIndex%STRUCTURE_FAMILIES.length],rotation:Math.floor(rng()*4),offsetX:10+Math.floor(rng()*28),offsetZ:10+Math.floor(rng()*28),lootRolls:[rng(),rng(),rng()]};
}

function rotateStructure(dx,dz,rotation){for(let i=0;i<rotation;i++){const next=dx;dx=-dz;dz=next;}return[dx,dz];}

function structureLoot(plan){const common=[ITEM_COOKIE_SEEDS,ITEM_FLOUR,ITEM_GUMMY_BERRIES,ITEM_IRON_INGOT],rare=[ITEM_GOLD_INGOT,ITEM_LAPIS_GEM,ITEM_DIAMOND_GEM];return plan.lootRolls.map((roll,index)=>({id:index===2&&roll>.82?rare[Math.floor(roll*rare.length)%rare.length]:common[Math.floor(roll*common.length)%common.length],count:1+Math.floor(roll*3)}));}

function setStructureBlock(x,y,z,blockId){setBlock(x,y,z,blockId);if(getBlock(x,y,z)===blockId){game.modifiedBlocks.set(blockEditKey(x,y,z),blockId);indexBlockEdit(x,y,z,blockId);}}
function placeStructureChest(x,y,z,plan){setStructureBlock(x,y,z,CUPCAKE_CHEST);game.blockStates.set(blockEntityKey(x,y,z),{facing:plan.rotation,open:false,text:'',connections:0});const slots=new Array(27).fill(null);structureLoot(plan).forEach((item,index)=>slots[index]=item);game.blockEntities.set(blockEntityKey(x,y,z),{type:'chest',structure:plan.family,opened:false,slots});}

function structureWorldPosition(site,plan,dx,dy,dz){const [rx,rz]=rotateStructure(dx,dz,plan.rotation);return{x:site.x+rx,y:site.y+dy,z:site.z+rz};}
function placeStructureLocal(site,plan,dx,dy,dz,blockId){const pos=structureWorldPosition(site,plan,dx,dy,dz);setStructureBlock(pos.x,pos.y,pos.z,blockId);}
function clearStructureEnvelope(site,plan,radiusX,radiusZ,height){
    for(let dz=-radiusZ;dz<=radiusZ;dz++)for(let dx=-radiusX;dx<=radiusX;dx++)for(let dy=0;dy<=height;dy++){
        const pos=structureWorldPosition(site,plan,dx,dy,dz);
        if(getBlock(pos.x,pos.y,pos.z)!==AIR)setStructureBlock(pos.x,pos.y,pos.z,AIR);
    }
}
function placeStructureFoundation(site,plan,radiusX,radiusZ,floorBlock,foundationBlock,include=()=>true){
    for(let dz=-radiusZ;dz<=radiusZ;dz++)for(let dx=-radiusX;dx<=radiusX;dx++){
        if(!include(dx,dz))continue;
        const pos=structureWorldPosition(site,plan,dx,-1,dz);
        const ground=getHighestSolidY(pos.x,pos.z);
        for(let yy=Math.max(1,ground+1);yy<site.y-1;yy++)setStructureBlock(pos.x,yy,pos.z,foundationBlock);
        setStructureBlock(pos.x,site.y-1,pos.z,floorBlock);
    }
}
function placeStructureLamp(site,plan,dx,dy,dz){placeStructureLocal(site,plan,dx,dy,dz,LOLLIPOP_LAMP);}

function buildGingerbreadVillage(site,plan){
    clearStructureEnvelope(site,plan,5,4,11);
    placeStructureFoundation(site,plan,4,3,PLANKS,DIRT);
    for(let dy=0;dy<=3;dy++)for(let dz=-3;dz<=3;dz++)for(let dx=-4;dx<=4;dx++){
        if(Math.abs(dx)!==4&&Math.abs(dz)!==3)continue;
        const doorway=dz===-3&&dx===0&&dy<=2;
        if(doorway)continue;
        const corner=Math.abs(dx)===4&&Math.abs(dz)===3;
        const window=dy===2&&((Math.abs(dx)===4&&dz===0)||(Math.abs(dz)===3&&Math.abs(dx)===2));
        const trim=dy===3&&(dx+dz)%2===0;
        placeStructureLocal(site,plan,dx,dy,dz,corner?WOOD:window?GLASS:trim?FROSTING_WHITE:PLANKS);
    }
    // A stepped cocoa roof has a readable gable silhouette from every distance.
    for(let layer=0;layer<=4;layer++){
        const edge=4-layer,roofY=4+layer;
        for(let dx=-4;dx<=4;dx++){
            const block=layer===0&&Math.abs(dx)%2===0?FROSTING_WHITE:FROSTING_BROWN;
            placeStructureLocal(site,plan,dx,roofY,-edge,block);
            if(edge!==0)placeStructureLocal(site,plan,dx,roofY,edge,block);
        }
    }
    for(let dy=5;dy<=8;dy++)placeStructureLocal(site,plan,2,dy,1,CANDY_CANE_PILLAR);
    placeStructureLocal(site,plan,2,9,1,FROSTING_WHITE);
    placeStructureLamp(site,plan,0,3,0);
    placeStructureChest(site.x,site.y,site.z,plan);
}

function buildCupcakeShrine(site,plan){
    const round=(dx,dz)=>dx*dx+dz*dz<=18;
    clearStructureEnvelope(site,plan,5,5,11);
    placeStructureFoundation(site,plan,4,4,FROSTING_WHITE,DIRT,round);
    for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){
        if(!round(dx,dz))continue;
        const edge=dx*dx+dz*dz>=12;
        if(edge)placeStructureLocal(site,plan,dx,0,dz,(dx+dz)%2===0?SPRINKLE:FROSTING_PINK);
    }
    for(const [cx,cz] of [[-3,-2],[3,-2],[-3,2],[3,2]]){
        for(let dy=0;dy<=4;dy++)placeStructureLocal(site,plan,cx,dy,cz,dy%2===0?LOLLIPOP_STICK:FROSTING_WHITE);
        placeStructureLamp(site,plan,cx,4,cz);
    }
    const domeLayers=[[5,4],[6,3],[7,2],[8,1]];
    for(const [dy,radius] of domeLayers)for(let dz=-radius;dz<=radius;dz++)for(let dx=-radius;dx<=radius;dx++){
        if(dx*dx+dz*dz>radius*radius+2)continue;
        const edge=dx*dx+dz*dz>=Math.max(0,(radius-1)*(radius-1));
        placeStructureLocal(site,plan,dx,dy,dz,edge&&dy<8?SPRINKLE:FROSTING_PINK);
    }
    placeStructureLocal(site,plan,0,9,0,FROSTING_WHITE);
    placeStructureLamp(site,plan,0,10,0);
    placeStructureChest(site.x,site.y,site.z,plan);
}

function buildCandyCastle(site,plan){
    clearStructureEnvelope(site,plan,5,5,11);
    placeStructureFoundation(site,plan,4,4,PLANKS,STONE);
    for(let dy=0;dy<=4;dy++)for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){
        if(Math.abs(dx)!==4&&Math.abs(dz)!==4)continue;
        const doorway=dz===-4&&dx===0&&dy<=2;
        if(doorway)continue;
        const window=dy===2&&((Math.abs(dx)===4&&dz===0)||(Math.abs(dz)===4&&Math.abs(dx)===2));
        placeStructureLocal(site,plan,dx,dy,dz,window?GLASS:dy===4&&Math.abs(dx)%2===0?CANDY_CANE_PILLAR:STONE);
    }
    // Four tall corner towers and crenellations break the single-box profile.
    for(const [tx,tz] of [[-3,-3],[3,-3],[-3,3],[3,3]]){
        for(let dy=0;dy<=6;dy++)for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
            if(Math.abs(dx)===1||Math.abs(dz)===1)placeStructureLocal(site,plan,tx+dx,dy,tz+dz,dy===5?CANDY_CANE_PILLAR:STONE);
        }
        for(const [dx,dz] of [[-1,-1],[1,-1],[-1,1],[1,1],[0,0]])placeStructureLocal(site,plan,tx+dx,7,tz+dz,STONE);
        placeStructureLocal(site,plan,tx,8,tz,CANDY_CANE_PILLAR);
        placeStructureLocal(site,plan,tx,9,tz,FROSTING_WHITE);
    }
    placeStructureLocal(site,plan,0,3,-4,CANDY_CANE_PILLAR);
    placeStructureLamp(site,plan,-2,3,-3);
    placeStructureLamp(site,plan,2,3,-3);
    placeStructureChest(site.x,site.y,site.z,plan);
}

function buildSprinkleGeode(site,plan){
    const round=(dx,dz)=>dx*dx+dz*dz<=18;
    clearStructureEnvelope(site,plan,5,5,8);
    placeStructureFoundation(site,plan,4,4,DARK_GRASS,DARK_STONE,round);
    const profile=[4,4,3,3,2,1];
    for(let dy=0;dy<profile.length;dy++){
        const radius=profile[dy];
        for(let dz=-radius;dz<=radius;dz++)for(let dx=-radius;dx<=radius;dx++){
            const dist=dx*dx+dz*dz;
            if(dist>radius*radius+2||dist<Math.max(0,(radius-1)*(radius-1)))continue;
            if(dz===-radius&&dx===0&&dy<=2)continue;
            const base=dy===0?DARK_STONE:GLASS;
            const sparkle=(dx*17+dz*23+dy*11)%7===0;
            placeStructureLocal(site,plan,dx,dy,dz,sparkle?SPRINKLE:base);
        }
    }
    const crystals=[
        [-2,1,2,LAPIS_ORE], [2,1,3,DIAMOND_ORE],
        [-1,2,4,REDSTONE_ORE], [2,-2,2,GOLD_ORE]
    ];
    for(const [cx,cz,height,block] of crystals)for(let dy=0;dy<height;dy++){
        placeStructureLocal(site,plan,cx,dy,cz,dy===height-1?block:GLASS);
    }
    placeStructureLocal(site,plan,0,6,0,SUGAR_BLOCK);
    placeStructureLamp(site,plan,0,5,0);
    placeStructureChest(site.x,site.y,site.z,plan);
}

function structureBiomeAllowed(family,biome){if(family==='gingerbread-village')return biome===BIOME_PLAINS||biome===BIOME_FOREST;if(family==='cupcake-shrine')return biome===BIOME_FOREST||biome===BIOME_BEACH;if(family==='candy-castle')return biome===BIOME_MOUNTAINS||biome===BIOME_PLAINS;return biome!==BIOME_BEACH;}
function siteForPosition(x,z,spawnX,spawnZ,family,relaxed){x=Math.floor(x);z=Math.floor(z);if(x<9||z<9||x>=WORLD_W-9||z>=WORLD_D-9||(x-spawnX)**2+(z-spawnZ)**2<30**2)return null;if(!relaxed&&!structureBiomeAllowed(family,getBiome(x,z)))return null;let min=CHUNK_H,max=0;for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){const wx=x+dx,wz=z+dz,y=getTerrainHeight(wx,wz,getBiome(wx,wz));min=Math.min(min,y);max=Math.max(max,y);}return max-min<=(relaxed?5:3)&&max>WATER_LEVEL&&max<CHUNK_H-14?{x,y:max+1,z}:null;}
function siteForStructure(plan,sectorX,sectorZ,spawnX,spawnZ){return siteForPosition(sectorX*64+plan.offsetX,sectorZ*64+plan.offsetZ,spawnX,spawnZ,plan.family,false);}

function placeExplorationStructure(site,plan){
    if(plan.family==='gingerbread-village')buildGingerbreadVillage(site,plan);
    else if(plan.family==='cupcake-shrine')buildCupcakeShrine(site,plan);
    else if(plan.family==='candy-castle')buildCandyCastle(site,plan);
    else buildSprinkleGeode(site,plan);
    game.generatedStructures.push({family:plan.family,x:site.x,y:site.y,z:site.z,rotation:plan.rotation});
}

function generateExplorationStructures(spawnX,spawnZ){game.generatedStructures=[];const occupied=[],seed=game.worldSeed||'legacy-candy-world';for(let familyIndex=0;familyIndex<STRUCTURE_FAMILIES.length;familyIndex++){const plan=structurePlan(seed,Math.floor(spawnX/64),Math.floor(spawnZ/64),familyIndex),rng=CandyCore.createRng(seed,'nearby-structure-site',game.generatorVersion,familyIndex);let site=null;for(let relaxed=0;relaxed<2&&!site;relaxed++)for(let attempt=0;attempt<96&&!site;attempt++){const base=familyIndex*Math.PI/2,angle=base+(rng()-.5)*1.05,radius=32+rng()*13,x=spawnX+Math.cos(angle)*radius,z=spawnZ+Math.sin(angle)*radius,candidate=siteForPosition(x,z,spawnX,spawnZ,plan.family,!!relaxed);if(candidate&&!occupied.some(other=>(other.x-candidate.x)**2+(other.z-candidate.z)**2<24**2))site=candidate;}if(site){placeExplorationStructure(site,plan);occupied.push(site);}}document.documentElement.dataset.structureStats=game.generatedStructures.map(s=>s.family).join(',');}

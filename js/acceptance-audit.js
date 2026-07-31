'use strict';

function runGameplayAcceptanceAudit(status){
    if(!EVIDENCE_SLOT||!game.worldLoaded)return null;
    document.documentElement.dataset.auditScenario='gameplay-systems';
    document.documentElement.removeAttribute('data-frame-stats');
    const results={},px=Math.floor(game.player.x),pz=Math.floor(game.player.z),surface=Math.floor(findGround(px,pz));

    const lightX=(px>>4)*16+15,lightY=Math.min(CHUNK_H-3,surface+2),lightZ=pz;
    const lightKey=worldPositionKey(lightX,lightY,lightZ),probeX=lightX+2,beforeLight=getBlockLightAt(probeX,lightY,lightZ);
    setBlock(lightX,lightY,lightZ,LOLLIPOP_LAMP);
    const withLight=getBlockLightAt(probeX,lightY,lightZ);
    results.crossChunkLight=game.lightSources.has(lightKey)&&withLight+1e-6>=CandyCore.attenuateVoxelLight(BLOCK_REGISTRY[LOLLIPOP_LAMP].emission,2,BLOCK_LIGHT_RADIUS);
    setBlock(lightX,lightY,lightZ,AIR);
    const afterLight=getBlockLightAt(probeX,lightY,lightZ);
    results.lightRemoval=!game.lightSources.has(lightKey)&&afterLight<=beforeLight+1e-6&&afterLight<=withLight+1e-6;

    const ovenPos={x:px+2,y:Math.floor(findGround(px+2,pz)),z:pz};
    setBlock(ovenPos.x,ovenPos.y,ovenPos.z,FURNACE);
    const oven=getOvenState(ovenPos,true),recipe=getOvenRecipe(IRON_ORE);
    oven.input={id:IRON_ORE,count:1};oven.fuel={id:WOOD,count:1};oven.output=null;oven.burnTime=0;oven.progress=0;
    simulateOven(ovenPos,oven,recipe.smeltTime+.2);
    results.oven=oven.output?.id===recipe.outputId&&oven.output.count===recipe.outputCount&&oven.input===null;

    const previousDrops=game.itemDrops.map(drop=>({...drop}));game.itemDrops.length=0;
    const farmX=px-2,farmZ=pz,farmY=Math.floor(findGround(farmX,farmZ));
    setBlock(farmX,farmY,farmZ,FROSTING_SOIL);setBlock(farmX+1,farmY,farmZ,WATER);plantCrop(farmX,farmY+1,farmZ,COOKIE_CROP);
    const crop=getBlockState(farmX,farmY+1,farmZ,true);crop.growth=CROP_MAX_STAGE;
    const harvestedCountBefore=game.itemDrops.reduce((count,drop)=>count+((drop.id===ITEM_FLOUR||drop.id===ITEM_COOKIE_SEEDS)?drop.count:0),0);
    harvestCrop(farmX,farmY+1,farmZ,COOKIE_CROP,false);
    const harvestedCountAfter=game.itemDrops.reduce((count,drop)=>count+((drop.id===ITEM_FLOUR||drop.id===ITEM_COOKIE_SEEDS)?drop.count:0),0);
    results.farming=crop.growth===0&&harvestedCountAfter>=harvestedCountBefore+4;

    const mechY=Math.floor(findGround(px,pz-3)),switchPos={x:px-1,y:mechY,z:pz-3},wirePos={x:px,y:mechY,z:pz-3},lampPos={x:px+1,y:mechY,z:pz-3};
    for(const [pos,id] of [[switchPos,SUGAR_SWITCH],[wirePos,JELLY_WIRE],[lampPos,LOLLIPOP_LAMP]]){setBlock(pos.x,pos.y,pos.z,id);initializePlacedBlockState(pos.x,pos.y,pos.z,id);}
    getBlockState(lampPos.x,lampPos.y,lampPos.z,true).manualOn=false;interactMechanism({...switchPos,block:SUGAR_SWITCH});updateMechanisms(.11);
    results.mechanism=!!getBlockState(wirePos.x,wirePos.y,wirePos.z,false)?.powered&&!!getBlockState(lampPos.x,lampPos.y,lampPos.z,false)?.powered;

    const mob=spawnMob(MOB_PIG,px+.5,surface,pz-3.5,false),mobCount=game.mobs.length;mob.health=1;mob.hurtTime=0;damageMob(mob,2,game.player);
    results.combat=mob.dead&&game.mobs.length===mobCount-1;

    game.inventory.length=36;for(let i=0;i<36;i++)game.inventory[i]=null;
    const pickupSpawned=spawnItemDrop(ITEM_COOKIE,1,game.player.x,game.player.y+1,game.player.z,{x:0,y:0,z:0}),pickup=pickupSpawned?game.itemDrops.at(-1):null;if(pickup){pickup.age=1;updateItemDrops(.05);}
    results.pickup=pickupSpawned&&game.inventory.some(slot=>slot?.id===ITEM_COOKIE)&&!game.itemDrops.includes(pickup);

    const bedY=Math.floor(findGround(px+3,pz));setBlock(px+3,bedY,pz,MARSHMALLOW_BED);game.dayTime=DAY_CYCLE_LENGTH*.7;
    interactUtilityBlock({x:px+3,y:bedY,z:pz,block:MARSHMALLOW_BED});
    results.sleep=game.dayTime<DAY_CYCLE_LENGTH*.2&&Math.abs(game.spawnPoint.x-(px+3.5))<.01;

    game.itemDrops.length=0;game.itemDrops.push(...previousDrops);
    const passed=Object.values(results).every(Boolean),failed=Object.keys(results).filter(key=>!results[key]);document.documentElement.dataset.systemAudit=Object.entries(results).map(([key,value])=>key+':'+(value?'pass':'fail')).join(',');
    status.textContent=passed?'Gameplay systems passed: '+Object.keys(results).join(', '):'Gameplay systems failed: '+failed.join(', ');scheduleSaveGame();return results;
}

function runStructureVisualAudit(status){
    if(!EVIDENCE_SLOT||!game.worldLoaded||!game.generatedStructures.length)return null;
    const index=Number(document.documentElement.dataset.structureAuditIndex||0)%game.generatedStructures.length;
    const structure=game.generatedStructures[index];
    const [frontX,frontZ]=rotateStructure(0,-1,structure.rotation||0);
    const cameraDistance=10;
    const targetX=Math.floor(structure.x+frontX*cameraDistance),targetZ=Math.floor(structure.z+frontZ*cameraDistance);
    const cameraGround=findGround(targetX,targetZ);
    game.player.x=targetX+.5;
    game.player.z=targetZ+.5;
    game.player.y=Math.min(CHUNK_H-3,Math.max(structure.y+10,cameraGround+6));
    game.player.vx=game.player.vy=game.player.vz=0;
    game.player.yaw=Math.atan2(frontX,frontZ);
    game.player.pitch=Math.atan2(structure.y+4-(game.player.y+1.62),cameraDistance);
    game.flyMode=true;
    game.weather.auditForced=true;
    game.weather.type=WEATHER_TYPES.CLEAR;
    game.weather.intensity=0;
    game.dayTime=DAY_CYCLE_LENGTH*.3;
    updateDayNight(0);
    document.documentElement.dataset.structureAuditIndex=String(index+1);
    document.documentElement.dataset.auditScenario='structure-'+structure.family;
    document.documentElement.removeAttribute('data-frame-stats');
    status.textContent='Structure '+(index+1)+'/'+game.generatedStructures.length+': '+structure.family.replaceAll('-',' ')+'.';
    return structure;
}

function runUtilityVisualAudit(status){
    if(!EVIDENCE_SLOT||!game.worldLoaded)return null;
    const baseX=Math.max(12,Math.min(WORLD_W-13,Math.floor(game.player.x)));
    const baseZ=Math.max(14,Math.min(WORLD_D-12,Math.floor(game.player.z)-12));
    const platformY=Math.min(CHUNK_H-9,Math.max(WATER_LEVEL+3,getTerrainHeight(baseX,baseZ,getBiome(baseX,baseZ))+2));
    for(let dz=-5;dz<=4;dz++)for(let dx=-8;dx<=8;dx++){
        for(let dy=0;dy<=6;dy++)setBlock(baseX+dx,platformY+dy,baseZ+dz,AIR);
        setBlock(baseX+dx,platformY-1,baseZ+dz,(dx+dz)%2===0?PLANKS:FROSTING_WHITE);
    }
    const displays=[
        {id:WAFER_SLAB,x:-6,z:1},{id:WAFER_STAIRS,x:-4,z:1},{id:CANDY_FENCE,x:-2,z:1},
        {id:WAFER_DOOR,x:0,z:1},{id:WAFER_LADDER,x:2,z:1},{id:CANDY_SIGN,x:4,z:1},{id:MARSHMALLOW_BED,x:6,z:1},
        {id:CUPCAKE_CHEST,x:-6,z:-2},{id:LOLLIPOP_LAMP,x:-4,z:-2},{id:JELLY_WIRE,x:-2,z:-2},
        {id:SUGAR_SWITCH,x:0,z:-2},{id:FROSTING_PLATE,x:2,z:-2},{id:DELAY_CANDY,x:4,z:-2},{id:NOTE_CANDY,x:6,z:-2},
        {id:COOKIE_CROP,x:-3,z:-4,crop:true},{id:GUMMY_BUSH,x:0,z:-4,crop:true},{id:SUGAR_CANE_CROP,x:3,z:-4,crop:true}
    ];
    for(const display of displays){
        const x=baseX+display.x,z=baseZ+display.z,y=platformY;
        setBlock(x,y,z,display.id);
        initializePlacedBlockState(x,y,z,display.id);
        const state=getBlockState(x,y,z,true);
        state.facing=0;
        if(display.id===CANDY_SIGN)state.text='Candy Works';
        if(display.crop)state.growth=CROP_MAX_STAGE;
    }
    updateFenceConnectionsAround(baseX-2,platformY,baseZ+1);
    game.player.x=baseX+.5;
    game.player.y=platformY+3.1;
    game.player.z=baseZ+9.5;
    game.player.vx=game.player.vy=game.player.vz=0;
    game.player.yaw=0;
    game.player.pitch=-.12;
    game.flyMode=true;
    game.weather.auditForced=true;
    game.weather.type=WEATHER_TYPES.CLEAR;
    game.weather.intensity=0;
    game.dayTime=DAY_CYCLE_LENGTH*.3;
    updateDayNight(0);
    document.documentElement.dataset.auditScenario='utility-showcase';
    document.documentElement.removeAttribute('data-frame-stats');
    status.textContent='Utility showcase: building shapes, mechanisms, and mature crops.';
    return displays;
}

function runSkyVisualAudit(status){
    if(!EVIDENCE_SLOT||!game.worldLoaded)return null;
    const stages=[
        {label:'sunset',time:.72,faceMoon:false,pitch:.22},
        {label:'starlit night',time:.02,faceMoon:true,pitch:1.1},
        {label:'morning',time:.31,faceMoon:false,pitch:.18}
    ];
    const index=Number(document.documentElement.dataset.skyAuditIndex||0)%stages.length;
    const stage=stages[index];
    game.dayTime=DAY_CYCLE_LENGTH*stage.time;
    updateDayNight(0);
    const sunAzimuth=Math.atan2(game.sunDirection[0],game.sunDirection[2]);
    game.player.y=Math.min(CHUNK_H-3,findGround(Math.floor(game.player.x),Math.floor(game.player.z))+9);
    game.player.yaw=sunAzimuth+(stage.faceMoon?0:Math.PI);
    game.player.pitch=stage.pitch;
    game.player.vx=game.player.vy=game.player.vz=0;
    game.flyMode=true;
    game.weather.auditForced=true;
    game.weather.type=WEATHER_TYPES.CLEAR;
    game.weather.intensity=0;
    document.documentElement.dataset.skyAuditIndex=String(index+1);
    document.documentElement.dataset.auditScenario='sky-'+stage.label.replaceAll(' ','-');
    document.documentElement.removeAttribute('data-frame-stats');
    status.textContent='Sky '+(index+1)+'/'+stages.length+': '+stage.label+'.';
    return stage;
}

function runEntityVisualAudit(status){
    if(!EVIDENCE_SLOT||!game.worldLoaded)return null;
    const baseX=Math.max(18,Math.min(WORLD_W-19,Math.floor(game.player.x)));
    const baseZ=Math.max(23,Math.min(WORLD_D-23,Math.floor(game.player.z)));
    const platformY=Math.min(CHUNK_H-11,Math.max(WATER_LEVEL+3,getTerrainHeight(baseX,baseZ,getBiome(baseX,baseZ))+3));
    for(let dz=-14;dz<=14;dz++)for(let dx=-14;dx<=14;dx++){
        if(dx*dx+dz*dz>196)continue;
        for(let dy=0;dy<=12;dy++)setBlock(baseX+dx,platformY+dy,baseZ+dz,AIR);
        setBlock(baseX+dx,platformY-1,baseZ+dz,(dx+dz)%7===0?FROSTING_WHITE:GRASS);
    }
    for(let dz=14;dz<=21;dz++)for(let dx=-10;dx<=10;dx++){
        for(let dy=0;dy<=12;dy++)setBlock(baseX+dx,platformY+dy,baseZ+dz,AIR);
        setBlock(baseX+dx,platformY-1,baseZ+dz,(dx+dz)%2===0?PLANKS:FROSTING_WHITE);
    }
    game.mobs.length=0;
    game.itemDrops.length=0;
    for(let i=0;i<game.MAX_MOBS;i++){
        let x,z;
        if(i<MOB_NAMES.length){
            x=baseX+(i-4)*2.15;
            z=baseZ+5;
        }else{
            const angle=(i-MOB_NAMES.length)/(game.MAX_MOBS-MOB_NAMES.length)*Math.PI*2;
            const radius=5.5+(i%4)*1.5;
            x=baseX+.5+Math.cos(angle)*radius;
            z=baseZ-4+Math.sin(angle)*radius;
        }
        const mob=spawnMob(i%MOB_NAMES.length,x,platformY,z,false);
        if(mob){mob.auditFrozen=true;mob.state='idle';mob.stateTimer=600;mob.yaw=Math.PI;mob.targetYaw=Math.PI;}
    }
    for(let i=0;i<MAX_ITEM_DROPS;i++){
        const angle=i/MAX_ITEM_DROPS*Math.PI*2,radius=3+(i%10)*.42;
        spawnItemDrop(1+i%32,1,baseX+.5+Math.cos(angle)*radius,platformY+.35+(i%5)*.12,baseZ+.5+Math.sin(angle)*radius,{x:0,y:0,z:0});
    }
    game.player.x=baseX+.5;
    game.player.y=platformY+5;
    game.player.z=baseZ+18.5;
    game.player.vx=game.player.vy=game.player.vz=0;
    game.player.yaw=0;
    game.player.pitch=-.1;
    game.flyMode=true;
    game.playerHealth=20;
    game.combat.dead=false;
    game.combat.invulnerableTime=600;
    updateHearts();
    setMetaVisible('respawn-overlay',false);
    game.paused=false;
    game.weather.auditForced=true;
    game.weather.type=WEATHER_TYPES.CLEAR;
    game.weather.intensity=0;
    game.dayTime=DAY_CYCLE_LENGTH*.31;
    updateDayNight(0);
    document.documentElement.dataset.auditPopulation=[game.mobs.length,game.itemDrops.length].join(',');
    document.documentElement.dataset.auditScenario='entity-showcase-stress';
    document.documentElement.removeAttribute('data-frame-stats');
    status.textContent='Entity showcase: all animal and villager families, 80 mobs, 192 drops.';
    return {mobs:game.mobs.length,drops:game.itemDrops.length};
}

document.getElementById('audit-structures')?.addEventListener('click',()=>{
    runStructureVisualAudit(document.getElementById('audit-status'));
});
document.getElementById('audit-utilities')?.addEventListener('click',()=>{
    setTimeout(()=>runUtilityVisualAudit(document.getElementById('audit-status')),0);
});
document.getElementById('audit-sky')?.addEventListener('click',()=>{
    runSkyVisualAudit(document.getElementById('audit-status'));
});
document.getElementById('audit-density')?.addEventListener('click',()=>{
    setTimeout(()=>runEntityVisualAudit(document.getElementById('audit-status')),0);
});
document.getElementById('audit-systems')?.addEventListener('click',()=>{
    setTimeout(()=>runGameplayAcceptanceAudit(document.getElementById('audit-status')),0);
});

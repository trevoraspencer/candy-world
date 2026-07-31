'use strict';

let worldSlotSummaryRequest=0;
async function refreshWorldSlotSummary(){
    const request=++worldSlotSummaryRequest,key=SAVE_KEY;
    let valid=hasValidLocalSave(key);
    if(!valid){
        try{
            const raw=await CandyDB.read(key);
            valid=!!(CandyCore.isSafeSavePayload(raw)&&normalizeSave(JSON.parse(raw),createSaveDiagnostics()));
        }catch(error){console.warn('Checkpoint save validation failed:',error);}
    }
    if(request!==worldSlotSummaryRequest||key!==SAVE_KEY)return false;
    document.getElementById('continue-world').hidden=!valid;
    document.getElementById('save-summary').textContent=valid&&document.documentElement.dataset.saveRecovery==='previous-checkpoint'?'Recovered the previous complete checkpoint; your world is ready.':valid?'A valid Candy World save is ready in this slot.':'This world slot is empty.';
    return valid;
}

async function readWorldRaw(key){
    let local=null,backup=null,legacy=null,indexed=null;
    try{local=localStorage.getItem(key);backup=localStorage.getItem(key+'-backup');if(isLegacyWorldKey(key))legacy=localStorage.getItem(LEGACY_SAVE_KEY);}catch(error){console.warn('Local save read failed; trying checkpoint storage:',error);}
    try{indexed=await CandyDB.read(key);}catch(error){console.warn('Checkpoint save read failed:',error);}
    const candidates=[];
    for(const [source,raw] of [['primary',local],['backup',backup],['legacy',legacy],['indexeddb',indexed]]){
        if(!CandyCore.isSafeSavePayload(raw))continue;
        try{
            const save=normalizeSave(JSON.parse(raw),createSaveDiagnostics());
            if(!save)continue;
            const serialized=JSON.stringify(save);
            if(CandyCore.isSafeSavePayload(serialized))candidates.push({source,raw:serialized,save});
        }catch{}
    }
    return CandyCore.selectNewestSave(candidates)?.raw||null;
}

function prepareWorldTransfer(raw,slot,minimumSavedAt=0){
    if(!CandyCore.isSafeSavePayload(raw))throw new Error('Save file is empty or exceeds the storage limit');
    const clean=normalizeSave(JSON.parse(raw),createSaveDiagnostics());
    if(!clean)throw new Error('Unsupported or unsafe save');
    clean.savedAt=createSaveTimestamp(Math.max(Number(clean.savedAt)||0,Number(minimumSavedAt)||0));
    clean.worldSlot=CandyCore.normalizeWorldSlot(slot);
    const serialized=JSON.stringify(clean);
    if(!CandyCore.isSafeSavePayload(serialized))throw new Error('Sanitized save exceeds the storage limit');
    return serialized;
}

function initializeWorldSlotPicker(){
    const picker=document.getElementById('world-slot');picker.value=ACTIVE_WORLD_SLOT;
    if(EVIDENCE_SLOT){
        picker.disabled=true;
        refreshWorldSlotSummary();
        const controls=document.getElementById('audit-controls');
        controls.hidden=false;
        const status=document.getElementById('audit-status');
        const markScenario=name=>{
            document.documentElement.dataset.auditScenario=name;
            document.documentElement.removeAttribute('data-frame-stats');
            status.textContent='Audit scenario: '+name+'. Collecting settled frame samples.';
        };
        document.getElementById('audit-travel').addEventListener('click',()=>{
            if(!game.worldLoaded)return;
            game.combat.dead=false;game.combat.invulnerableTime=8;game.playerHealth=20;game.survival.drownTimer=0;setMetaVisible('respawn-overlay',false);updateHearts();
            const x=Math.floor(game.player.x),y=Math.max(1,Math.floor(game.player.y)-1),z=Math.floor(game.player.z);
            game.auditTravel={origin:{x:game.player.x,y:game.player.y,z:game.player.z},marker:{x,y,z},original:getBlock(x,y,z)};
            setBlock(x,y,z,FROSTING_PINK);
            game.player.x=Math.min(WORLD_W-16,game.player.x+1024);
            game.player.z=Math.min(WORLD_D-16,game.player.z+16);
            game.player.y=CHUNK_H-2;
            game.flyMode=false;
            game.player.vx=game.player.vy=game.player.vz=0;
            status.textContent='Travelled 1,024 blocks; streaming destination.';
            document.documentElement.dataset.travelAudit='outbound';
        });
        document.getElementById('audit-return').addEventListener('click',()=>{
            if(!game.auditTravel)return;
            Object.assign(game.player,game.auditTravel.origin,{vx:0,vy:0,vz:0});
            status.textContent='Returned; waiting for marker chunk.';
            document.documentElement.dataset.travelAudit='returned';
        });
        document.getElementById('audit-weather').addEventListener('click',()=>{
            if(!game.worldLoaded)return;
            game.weather.type=WEATHER_TYPES.CANDY_STORM;
            game.weather.intensity=1;
            game.weather.auditForced=true;
            markScenario('heavy-weather');
        });
        document.getElementById('audit-jump').addEventListener('click',()=>{
            if(!game.worldLoaded||game.paused||game.flyMode||game.player.inWater)return;
            game.keys.Space=true;
            setTimeout(()=>{game.keys.Space=false;},140);
            markScenario('jump-arc');
        });
        document.getElementById('audit-cave').addEventListener('click',()=>{
            if(!game.worldLoaded)return;
            const x=Math.floor(game.player.x),z=Math.floor(game.player.z),y=12;
            for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++)for(let dy=-2;dy<=4;dy++)setBlock(x+dx,y+dy,z+dz,Math.abs(dx)===4||Math.abs(dz)===4||dy===-2||dy===4?DARK_STONE:AIR);
            setBlock(x,y,z-3,LOLLIPOP_LAMP);
            game.player.x=x+.5;
            game.player.y=y;
            game.player.z=z+.5;
            game.player.yaw=0;
            game.player.pitch=0;
            game.player.vx=game.player.vy=game.player.vz=0;
            markScenario('cave-lighting');
        });
        document.getElementById('audit-water').addEventListener('click',()=>{
            if(!game.worldLoaded)return;
            game.combat.dead=false;game.paused=false;game.playerHealth=20;game.survival.drownTimer=0;setMetaVisible('respawn-overlay',false);updateHearts();
            const cx=Math.floor(game.player.x),cz=Math.floor(game.player.z)-8,baseY=Math.max(4,Math.min(CHUNK_H-8,Math.floor(game.player.y)-1));
            for(let dz=-5;dz<=5;dz++)for(let dx=-5;dx<=5;dx++)for(let dy=0;dy<=5;dy++){
                const boundary=Math.abs(dx)===5||Math.abs(dz)===5;
                let block=AIR;
                if(dy===0||(boundary&&dy<=3))block=GLASS;
                else if(!boundary&&dy<=3)block=WATER;
                setBlock(cx+dx,baseY+dy,cz+dz,block);
            }
            for(let dz=6;dz<=8;dz++)for(let dx=-3;dx<=3;dx++)for(let dy=3;dy<=7;dy++)setBlock(cx+dx,baseY+dy,cz+dz,dy===3?PLANKS:AIR);
            game.auditWater={x:cx+.5,y:baseY+1.15,z:cz+.5};
            Object.assign(game.player,{x:cx+.5,y:baseY+4,z:cz+7.5,yaw:0,pitch:-.18,vx:0,vy:0,vz:0,onGround:false,inWater:false});
            game.flyMode=false;
            markScenario('water-surface');
        });
        document.getElementById('audit-underwater').addEventListener('click',()=>{
            if(!game.worldLoaded||!game.auditWater){status.textContent='Run Audit water first.';return;}
            game.survival.drownTimer=0;
            Object.assign(game.player,game.auditWater,{yaw:0,pitch:.05,vx:0,vy:0,vz:0,onGround:false,inWater:true});
            game.flyMode=false;
            markScenario('underwater');
        });
        document.getElementById('audit-corrupt-save').addEventListener('click',async()=>{
            game.paused=true;
            clearTimeout(saveTimer);
            saveDirty=false;
            const ok=await CandyDB.corruptActiveForAudit(SAVE_KEY);
            status.textContent=ok?'Active checkpoint interrupted; reload to verify recovery.':'No checkpoint available.';
            document.documentElement.dataset.saveAudit=ok?'corrupted':'unavailable';
        });
        return;
    }
    picker.addEventListener('change',()=>{if(game.worldStarted||game.worldSlotOperationPending){picker.value=ACTIVE_WORLD_SLOT;return;}selectWorldSlot(picker.value);refreshWorldSlotSummary();});
    document.getElementById('delete-world').addEventListener('click',async()=>{
        if(game.worldStarted||game.worldSlotOperationPending)return;
        game.worldSlotOperationPending=true;
        const slot=ACTIVE_WORLD_SLOT,key=SAVE_KEY;
        try{
            if(!await hasDurableWorldSave(key))return;
            if(!window.confirm('Delete World '+slot.slice(-1)+'? This cannot be undone unless you exported it.'))return;
            await clearDurableWorld(key);
            if(key===SAVE_KEY)await refreshWorldSlotSummary();
        }catch(error){
            if(key===SAVE_KEY)document.getElementById('save-summary').textContent='Delete failed: '+error.message;
        }finally{game.worldSlotOperationPending=false;}
    });
    document.getElementById('duplicate-world').addEventListener('click',async()=>{
        const status=document.getElementById('save-summary');
        if(game.worldStarted||game.worldSlotOperationPending)return;
        game.worldSlotOperationPending=true;
        const sourceSlot=ACTIVE_WORLD_SLOT,sourceKey=SAVE_KEY;
        try{
            const raw=await readWorldRaw(sourceKey);if(!raw)return;
            const current=Number(sourceSlot.slice(-1)),target='slot-'+(current%3+1),targetKey=saveKeyForSlot(target);
            const targetRaw=await readWorldRaw(targetKey);
            if(targetRaw&&!window.confirm('Replace World '+target.slice(-1)+' with this duplicate?'))return;
            const targetSavedAt=targetRaw?Number(JSON.parse(targetRaw).savedAt)||0:0;
            const result=await writeSaveToDurableBackends(targetKey,prepareWorldTransfer(raw,target,targetSavedAt));
            if(sourceKey===SAVE_KEY)status.textContent=result.ok?'Duplicated into World '+target.slice(-1)+'.':'Duplicate failed: no durable storage backend accepted the save.';
        }catch(error){if(sourceKey===SAVE_KEY)status.textContent='Duplicate failed: '+error.message;}
        finally{game.worldSlotOperationPending=false;}
    });
    document.getElementById('export-world').addEventListener('click',async()=>{
        const slot=ACTIVE_WORLD_SLOT,key=SAVE_KEY,raw=await readWorldRaw(key);if(!raw)return;const save=JSON.parse(raw),blob=new Blob([raw],{type:'application/json'}),link=document.createElement('a');
        link.href=URL.createObjectURL(blob);link.download=(save.worldName||slot).replace(/[^a-z0-9_-]+/gi,'-')+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    });
    const input=document.getElementById('import-world-file');document.getElementById('import-world').addEventListener('click',()=>input.click());
    input.addEventListener('change',async()=>{const file=input.files?.[0];if(!file)return;const slot=ACTIVE_WORLD_SLOT,key=SAVE_KEY;if(game.worldStarted||game.worldSlotOperationPending){input.value='';return;}game.worldSlotOperationPending=true;try{if(file.size>CandyCore.MAX_SAVE_TEXT_LENGTH)throw new Error('Save file exceeds the 16 MiB import limit');const existingRaw=await readWorldRaw(key),hasExisting=!!existingRaw||await hasDurableWorldSave(key);if(hasExisting&&!window.confirm('Replace World '+slot.slice(-1)+' with the imported save?'))return;const existingSavedAt=existingRaw?Number(JSON.parse(existingRaw).savedAt)||0:0;const serialized=prepareWorldTransfer(await file.text(),slot,existingSavedAt);const result=await writeSaveToDurableBackends(key,serialized);if(!result.ok)throw new Error('No durable storage backend accepted the save');if(key===SAVE_KEY){loadedSave=null;loadedSaveSource=null;saveLoadAttempted=false;await refreshWorldSlotSummary();document.getElementById('save-summary').textContent='Imported world safely.';}}catch(error){if(key===SAVE_KEY)document.getElementById('save-summary').textContent='Import rejected: '+error.message;}finally{game.worldSlotOperationPending=false;input.value='';}});
}

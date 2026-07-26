'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const readSource=file=>fs.readFileSync(path.join(__dirname,'..','js',file),'utf8');

function extractFunction(source,name){
    const plain=source.indexOf(`function ${name}(`);
    assert.notEqual(plain,-1,`${name} must exist`);
    const asyncStart=source.lastIndexOf('async ',plain);
    const start=asyncStart>=0&&asyncStart+6===plain?asyncStart:plain;
    const body=source.indexOf('{',plain);
    let depth=0;
    for(let index=body;index<source.length;index++){
        if(source[index]==='{')depth++;
        else if(source[index]==='}'&&--depth===0)return source.slice(start,index+1);
    }
    throw new Error(`Could not extract ${name}`);
}

test('IndexedDB open failures clear the cached promise so storage can recover',async()=>{
    const context={
        window:{indexedDB:{open:()=>{throw new Error('temporarily blocked');}}},
        CandyCore:{isSafeSavePayload:()=>true},
        document:{documentElement:{removeAttribute(){},dataset:{}}},
        console:{warn(){}},
        queueMicrotask
    };
    vm.createContext(context);
    vm.runInContext(readSource('persistence-db.js')+';globalThis.__CandyDB=CandyDB;',context);
    await assert.rejects(context.__CandyDB.open(),/temporarily blocked/);
    const db={objectStoreNames:{contains:()=>true},close(){}};
    context.window.indexedDB={
        open:()=>{
            const request={result:db,error:null};
            queueMicrotask(()=>request.onsuccess());
            return request;
        }
    };
    assert.equal(await context.__CandyDB.open(),db);
});

test('unserializable split checkpoint records are rejected so recovery can continue',async()=>{
    const cyclic={version:4};
    cyclic.self=cyclic;
    const context={
        PARTS:['blocks'],
        getRecord:async(_db,key)=>key.endsWith(':meta')?{value:cyclic}:{value:[]},
        CandyCore:{assembleSplitCheckpoint:meta=>meta.value},
        parsePayload:payload=>typeof payload==='string'
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('persistence-db.js'),'readGeneration'),context);
    assert.equal(await context.readGeneration({},'world','generation'),null);
});

test('clearing a world removes every local fallback and the IndexedDB checkpoint before reuse',async()=>{
    const removed=[];
    const values=new Map([
        ['candy-world-save-v2','primary'],
        ['candy-world-save-v2-backup','backup'],
        ['legacy-key','legacy']
    ]);
    const context={
        SAVE_KEY:'candy-world-save-v2',
        LEGACY_SAVE_KEY:'legacy-key',
        localSaveKeysForWorld:key=>[[key,'primary'],[key+'-backup','backup'],['legacy-key','legacy']],
        localStorage:{
            removeItem:key=>{removed.push(key);values.delete(key);},
            getItem:key=>values.get(key)??null
        },
        CandyDB:{remove:async key=>{removed.push('db:'+key);return true;}},
        console:{warn(){}},
        clearTimeout:()=>{},
        saveTimer:123,
        loadedSave:{old:true},
        loadedSaveSource:'primary',
        saveLoadAttempted:true,
        saveDirty:true,
        saveDirtyVersion:5,
        game:{saveDiagnostics:{old:true},saveErrored:true}
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('persistence.js'),'clearDurableWorld'),context);
    assert.equal(await context.clearDurableWorld(),true);
    assert.deepEqual(removed,['db:candy-world-save-v2','candy-world-save-v2','candy-world-save-v2-backup','legacy-key']);
    assert.equal(context.loadedSave,null);
    assert.equal(context.loadedSaveSource,null);
    assert.equal(context.saveLoadAttempted,false);
    assert.equal(context.saveDirty,false);
    assert.equal(context.saveDirtyVersion,6);
    assert.equal(context.game.saveErrored,false);
    assert.equal(context.game.saveDiagnostics,null);
});

test('non-primary world deletion never claims or removes the legacy World 1 key',async()=>{
    const removed=[];
    const values=new Map([
        ['candy-world-save-v2-slot-2','primary'],
        ['candy-world-save-v2-slot-2-backup','backup'],
        ['legacy-key','legacy']
    ]);
    const context={
        SAVE_KEY:'candy-world-save-v2-slot-2',
        LEGACY_SAVE_KEY:'legacy-key',
        PRIMARY_WORLD_SAVE_KEY:'candy-world-save-v2',
        isLegacyWorldKey:key=>key==='candy-world-save-v2',
        localStorage:{
            removeItem:key=>{removed.push(key);values.delete(key);},
            getItem:key=>values.get(key)??null
        },
        CandyDB:{remove:async key=>{removed.push('db:'+key);return true;}},
        console:{warn(){}},
        clearTimeout:()=>{},
        saveTimer:null,
        loadedSave:null,
        loadedSaveSource:null,
        saveLoadAttempted:false,
        saveDirty:false,
        saveDirtyVersion:0,
        game:{saveDiagnostics:null,saveErrored:false}
    };
    context.localSaveKeysForWorld=key=>{
        const keys=[[key,'primary'],[key+'-backup','backup']];
        if(context.isLegacyWorldKey(key))keys.push(['legacy-key','legacy']);
        return keys;
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('persistence.js'),'clearDurableWorld'),context);
    assert.equal(await context.clearDurableWorld(),true);
    assert.deepEqual(removed,[
        'db:candy-world-save-v2-slot-2',
        'candy-world-save-v2-slot-2',
        'candy-world-save-v2-slot-2-backup'
    ]);
    assert.equal(values.get('legacy-key'),'legacy');
});

test('clearing a world fails closed before local deletion when its checkpoint cannot be removed',async()=>{
    const removed=[];
    const context={
        SAVE_KEY:'world-key',
        LEGACY_SAVE_KEY:'legacy-key',
        localStorage:{removeItem:key=>removed.push(key),getItem:()=>null},
        CandyDB:{remove:async()=>false},
        console:{warn(){}},
        loadedSave:{old:true},
        loadedSaveSource:'primary',
        saveLoadAttempted:true,
        saveDirty:true,
        game:{saveDiagnostics:{old:true}}
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('persistence.js'),'clearDurableWorld'),context);
    await assert.rejects(context.clearDurableWorld(),/Checkpoint storage could not be cleared/);
    assert.deepEqual(removed,[]);
    assert.deepEqual(context.loadedSave,{old:true});
});

test('new-world startup clears durable state before attempting to load',async()=>{
    const order=[];
    const elements={
        'new-world-mode':{value:'creative'},
        'new-world-seed':{value:'new-seed'},
        'new-world-name':{value:'New World'},
        loading:{style:{}}
    };
    const context={
        game:{
            worldStarted:false,
            paused:true,
            tutorial:{},
            worldSlot:'slot-1'
        },
        ACTIVE_WORLD_SLOT:'slot-2',
        SAVE_KEY:'world-key-slot-2',
        hasDurableWorldSave:async key=>{order.push('check:'+key);return true;},
        clearDurableWorld:async key=>{order.push('clear:'+key);},
        window:{confirm:()=>true},
        document:{getElementById:id=>elements[id]},
        persistGlobalSettings:()=>order.push('settings'),
        setMetaVisible:()=>{},
        loadWorld:async()=>order.push('load')
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('ui.js'),'startCandyWorld'),context);
    await context.startCandyWorld(true);
    assert.deepEqual(order,['check:world-key-slot-2','clear:world-key-slot-2','settings','load']);
    assert.equal(context.game.worldSlot,'slot-2');
    assert.equal(context.game.worldSeed,'new-seed');
    assert.equal(context.game.worldStarted,true);
});

test('imports and duplicates receive the destination slot and a fresh timestamp',()=>{
    const timestampFloors=[];
    const context={
        CandyCore:{
            isSafeSavePayload:value=>typeof value==='string'&&value.length>0&&value.length<10000,
            normalizeWorldSlot:value=>/^slot-[1-3]$/.test(value)?value:'slot-1'
        },
        normalizeSave:value=>value&&value.player?{...value}:null,
        createSaveDiagnostics:()=>({}),
        createSaveTimestamp:minimum=>{timestampFloors.push(minimum);return 456;}
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('world-slots.js'),'prepareWorldTransfer'),context);
    const transferred=JSON.parse(context.prepareWorldTransfer('{"savedAt":123,"worldSlot":"slot-1","player":{"x":1}}','slot-3'));
    assert.equal(transferred.savedAt,456);
    assert.equal(transferred.worldSlot,'slot-3');
    assert.deepEqual(transferred.player,{x:1});
    assert.deepEqual(timestampFloors,[123]);
    assert.throws(()=>context.prepareWorldTransfer('{"not":"a world"}','slot-2'),/Unsupported or unsafe save/);
});

test('save timestamps remain monotonic when the system clock moves backward',()=>{
    const context={
        lastSaveTimestamp:1000,
        Date:{now:()=>500},
        Number
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('persistence.js'),'createSaveTimestamp'),context);
    assert.equal(context.createSaveTimestamp(),1001);
    assert.equal(context.createSaveTimestamp(2000),2001);
    assert.equal(context.lastSaveTimestamp,2001);
});

test('local primary, backup, and legacy candidates use the newest valid timestamp',()=>{
    const candidates={
        primary:{source:'primary',save:{savedAt:100},diagnostics:{marker:'primary'}},
        backup:{source:'backup',save:{savedAt:300},diagnostics:{marker:'backup'}},
        legacy:{source:'legacy',save:{savedAt:200},diagnostics:{marker:'legacy'}}
    };
    const promoted=[],merged=[];
    const context={
        SAVE_KEY:'world-key',
        saveLoadAttempted:false,
        loadedSave:null,
        loadedSaveSource:null,
        lastSaveTimestamp:0,
        createSaveDiagnostics:()=>({}),
        localSaveKeysForWorld:()=>[['world-key','primary'],['world-key-backup','backup'],['legacy-key','legacy']],
        readSaveCandidate:(_key,source)=>candidates[source],
        mergeSanitizeStats:(_target,source)=>merged.push(source.marker),
        CandyCore:{
            selectNewestSave:values=>values.filter(Boolean).reduce((latest,value)=>
                !latest||value.save.savedAt>latest.save.savedAt?value:latest,null)
        },
        promoteRecoveredSave:candidate=>promoted.push(candidate.source),
        publishSaveDiagnostics:()=>{}
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('persistence.js'),'loadSavedGame'),context);
    assert.deepEqual(context.loadSavedGame(),candidates.backup.save);
    assert.equal(context.loadedSaveSource,'backup');
    assert.deepEqual(promoted,['backup']);
    assert.deepEqual(merged,['backup']);
});

test('a slow summary read cannot overwrite the newly selected slot summary',async()=>{
    let resolveFirst;
    const elements={
        'continue-world':{hidden:true},
        'save-summary':{textContent:''}
    };
    const context={
        worldSlotSummaryRequest:0,
        SAVE_KEY:'slot-1-key',
        hasValidLocalSave:key=>key==='slot-2-key',
        CandyDB:{read:()=>new Promise(resolve=>{resolveFirst=resolve;})},
        CandyCore:{isSafeSavePayload:()=>false},
        normalizeSave:()=>null,
        createSaveDiagnostics:()=>({}),
        console:{warn(){}},
        document:{
            documentElement:{dataset:{}},
            getElementById:id=>elements[id]
        }
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('world-slots.js'),'refreshWorldSlotSummary'),context);
    const stale=context.refreshWorldSlotSummary();
    context.SAVE_KEY='slot-2-key';
    assert.equal(await context.refreshWorldSlotSummary(),true);
    assert.equal(elements['continue-world'].hidden,false);
    resolveFirst(null);
    assert.equal(await stale,false);
    assert.equal(elements['continue-world'].hidden,false);
    assert.match(elements['save-summary'].textContent,/valid Candy World save/);
});

function runTutorialMovement(overrides){
    const events=[];
    const context={
        game:{
            worldLoaded:true,
            paused:false,
            pointerLocked:false,
            keys:{},
            keyBindings:{forward:'KeyI',back:'KeyK',left:'KeyJ',right:'KeyL'},
            tutorial:{movementTime:0},
            touch:{forward:0,strafe:0},
            ...overrides
        },
        isLookEngaged:()=>false,
        advanceTutorialEvent:event=>events.push(event),
        renderTutorial:()=>{}
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('ui.js'),'updateTutorial'),context);
    context.updateTutorial(.8);
    return events;
}

test('tutorial movement follows sanitized remapped controls',()=>{
    assert.deepEqual(runTutorialMovement({keys:{KeyI:true}}),['move']);
});

test('tutorial movement also advances from the touch stick',()=>{
    assert.deepEqual(runTutorialMovement({touch:{forward:.6,strafe:0}}),['move']);
    assert.deepEqual(runTutorialMovement({touch:{forward:0,strafe:-.4}}),['move']);
});

test('a resting touch stick does not advance the tutorial',()=>{
    assert.deepEqual(runTutorialMovement({touch:{forward:0,strafe:0}}),[]);
});

test('an unchanged powered flag still reconciles a manually disabled lamp after load',()=>{
    const lightUpdates=[];
    const state={powered:false,manualOn:false};
    const context={
        LOLLIPOP_LAMP:41,
        WAFER_DOOR:35,
        NOTE_CANDY:47,
        AIR:0,
        getBlock:()=>41,
        getBlockState:()=>state,
        updateLightSource:(x,y,z,block)=>lightUpdates.push({x,y,z,block}),
        markMechanismVisual:()=>{},
        CandyEvents:{emit:()=>{}}
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('mechanisms.js'),'setMechanismPower'),context);
    context.setMechanismPower(4,5,6,false);
    assert.deepEqual(lightUpdates,[{x:4,y:5,z:6,block:0}]);
});

test('absolute mechanism ticks are not persisted across a reset tick clock',()=>{
    const context={
        game:{blockStates:new Map([['1,2,3',{
            delay:4,pulseTick:900,pulseUntil:902,powered:true
        }]])}
    };
    vm.createContext(context);
    vm.runInContext(extractFunction(readSource('persistence.js'),'serializeBlockStates'),context);
    const [,state]=context.serializeBlockStates()[0];
    assert.equal(state.pulseTick,0);
    assert.equal(state.pulseUntil,0);
    assert.equal(state.powered,true);
});

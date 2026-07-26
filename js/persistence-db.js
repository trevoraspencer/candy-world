'use strict';

const CandyDB=(()=>{
    const PARTS=['blocks','blockEntities','blockStates','itemDrops','tamedPets','persistentEntities'];
    let openPromise=null;

    function open(){
        if(!window.indexedDB)return Promise.resolve(null);
        if(openPromise)return openPromise;
        let cachedPromise;
        const requestPromise=new Promise((resolve,reject)=>{
            const request=window.indexedDB.open('candy-world-saves',1);
            request.onupgradeneeded=()=>{
                if(!request.result.objectStoreNames.contains('checkpoints'))request.result.createObjectStore('checkpoints');
            };
            request.onsuccess=()=>{
                const db=request.result;
                db.onversionchange=()=>{
                    db.close();
                    if(openPromise===cachedPromise)openPromise=null;
                };
                db.onclose=()=>{if(openPromise===cachedPromise)openPromise=null;};
                resolve(db);
            };
            request.onerror=()=>reject(request.error||new Error('Failed to open checkpoint storage'));
        });
        cachedPromise=requestPromise.catch(error=>{
            if(openPromise===cachedPromise)openPromise=null;
            throw error;
        });
        openPromise=cachedPromise;
        return openPromise;
    }

    async function getRecord(db,key){
        return new Promise(resolve=>{
            const request=db.transaction('checkpoints','readonly').objectStore('checkpoints').get(key);
            request.onsuccess=()=>resolve(request.result||null);
            request.onerror=()=>resolve(null);
        });
    }

    function parsePayload(payload){
        if(!CandyCore.isSafeSavePayload(payload))return null;
        try{
            const value=JSON.parse(payload);
            return value&&typeof value==='object'&&!Array.isArray(value)?value:null;
        }catch{
            return null;
        }
    }

    async function readGeneration(db,key,generation){
        if(typeof generation!=='string'||!generation||generation.length>80)return null;
        const legacy=await getRecord(db,key+':'+generation);
        if(parsePayload(legacy?.payload))return legacy.payload;
        const metaRecord=await getRecord(db,key+':'+generation+':meta');
        const records=new Map();
        await Promise.all(PARTS.map(async part=>{
            records.set(part,await getRecord(db,key+':'+generation+':'+part));
        }));
        const document=CandyCore.assembleSplitCheckpoint(metaRecord,records,PARTS);
        if(!document)return null;
        try{
            const payload=JSON.stringify(document);
            return parsePayload(payload)?payload:null;
        }catch{
            return null;
        }
    }

    async function read(key){
        document.documentElement.removeAttribute('data-save-recovery');
        const db=await open();
        if(!db)return null;
        // A writer can rotate both retained generations between separate
        // readonly requests. Retry once against the latest manifest rather
        // than reporting an empty slot during that narrow race.
        for(let attempt=0;attempt<2;attempt++){
            const manifest=await getRecord(db,key+':manifest');
            if(!manifest)return null;
            for(const generation of [manifest.active,manifest.previous]){
                const payload=await readGeneration(db,key,generation);
                if(!payload)continue;
                if(generation!==manifest.active){
                    document.documentElement.dataset.saveRecovery='previous-checkpoint';
                    console.warn('Recovered Candy World from the previous complete checkpoint.');
                }
                return payload;
            }
        }
        return null;
    }

    function deleteGeneration(store,key,generation){
        if(typeof generation!=='string'||!generation||generation.length>80)return;
        store.delete(key+':'+generation);
        store.delete(key+':'+generation+':meta');
        for(const part of PARTS)store.delete(key+':'+generation+':'+part);
    }

    function generationId(){
        const random=new Uint32Array(2);
        if(globalThis.crypto?.getRandomValues)globalThis.crypto.getRandomValues(random);
        else {
            random[0]=Math.floor(Math.random()*0x100000000);
            random[1]=Math.floor(Math.random()*0x100000000);
        }
        return Date.now()+'-'+random[0].toString(36)+random[1].toString(36);
    }

    async function write(key,payload){
        const saveDocument=parsePayload(payload);
        if(!saveDocument)throw new Error('Refusing malformed or oversized checkpoint');
        const db=await open();
        if(!db)return false;
        const generation=generationId();
        const meta={...saveDocument};
        for(const part of PARTS)delete meta[part];
        return new Promise((resolve,reject)=>{
            const tx=db.transaction('checkpoints','readwrite');
            const store=tx.objectStore('checkpoints');
            const manifestRequest=store.get(key+':manifest');
            manifestRequest.onsuccess=()=>{
                try{
                    const current=manifestRequest.result;
                    store.put({value:meta,writtenAt:Date.now()},key+':'+generation+':meta');
                    for(const part of PARTS){
                        store.put({
                            value:Array.isArray(saveDocument[part])?saveDocument[part]:[],
                            writtenAt:Date.now()
                        },key+':'+generation+':'+part);
                    }
                    store.put({
                        active:generation,
                        previous:current?.active||null,
                        format:2,
                        writtenAt:Date.now()
                    },key+':manifest');
                    deleteGeneration(store,key,current?.previous);
                }catch(error){
                    tx.abort();
                    reject(error);
                }
            };
            manifestRequest.onerror=()=>tx.abort();
            tx.oncomplete=()=>resolve(true);
            tx.onerror=()=>reject(tx.error||manifestRequest.error||new Error('Checkpoint transaction failed'));
            tx.onabort=()=>reject(tx.error||manifestRequest.error||new Error('Checkpoint transaction aborted'));
        });
    }

    async function remove(key){
        const db=await open();
        if(!db)return true;
        return new Promise(resolve=>{
            const tx=db.transaction('checkpoints','readwrite');
            const store=tx.objectStore('checkpoints');
            const prefix=key+':';
            const request=store.openCursor(IDBKeyRange.bound(prefix,prefix+'\uffff'));
            request.onsuccess=()=>{
                const cursor=request.result;
                if(!cursor)return;
                if(typeof cursor.key==='string'&&cursor.key.startsWith(prefix))cursor.delete();
                cursor.continue();
            };
            request.onerror=()=>tx.abort();
            tx.oncomplete=()=>resolve(true);
            tx.onerror=()=>resolve(false);
            tx.onabort=()=>resolve(false);
        });
    }

    async function corruptActiveForAudit(key){
        const db=await open();
        if(!db)return false;
        return new Promise(resolve=>{
            const tx=db.transaction('checkpoints','readwrite');
            const store=tx.objectStore('checkpoints');
            const request=store.get(key+':manifest');
            let corrupted=false;
            request.onsuccess=()=>{
                const manifest=request.result;
                if(!manifest?.active)return;
                deleteGeneration(store,key,manifest.active);
                corrupted=true;
            };
            request.onerror=()=>tx.abort();
            tx.oncomplete=()=>{
                if(corrupted){
                    try{
                        localStorage.removeItem(key);
                        localStorage.removeItem(key+'-backup');
                    }catch(error){console.warn('Audit checkpoint was corrupted, but local fallbacks could not be removed:',error);}
                }
                resolve(corrupted);
            };
            tx.onerror=()=>resolve(false);
            tx.onabort=()=>resolve(false);
        });
    }

    return{open,read,write,remove,corruptActiveForAudit};
})();

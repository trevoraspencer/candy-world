'use strict';

function applyEditsToChunk(cx,cz,chunk){
    for(const [key,blockId] of game.modifiedBlocks){const [x,y,z]=key.split(',').map(Number);if((x>>4)===cx&&(z>>4)===cz)chunk[blockIndex(x&15,y,z&15)]=blockId;}
}

let chunkWorker=null;
function installStreamedChunk(cx,cz,chunk){
    const key=chunkKey(cx,cz);game.chunkStreaming.pending.delete(key);if(game.chunks.has(key))return false;game.chunks.set(key,chunk);applyEditsToChunk(cx,cz,chunk);
    generateTrees(cx*16+3,cx*16+13,cz*16+3,cz*16+13);generateBiomeProps(game.spawnPoint.x,game.spawnPoint.z,cx*16+3,cx*16+13,cz*16+3,cz*16+13);
    for(let z=cz*16;z<cz*16+16;z++)for(let x=cx*16;x<cx*16+16;x++)updateSkyHeightColumn(x,z);const pcx=Math.floor(game.player.x/16),pcz=Math.floor(game.player.z/16);if(Math.max(Math.abs(cx-pcx),Math.abs(cz-pcz))<=game.chunkStreaming.activeRadius)game.dirtyChunks.add(key);return true;
}
function initializeChunkWorker(){if(chunkWorker||typeof Worker==='undefined')return;chunkWorker=new Worker('js/chunk-worker.js?v=42');chunkWorker.onmessage=event=>installStreamedChunk(event.data.cx,event.data.cz,new Uint8Array(event.data.data));chunkWorker.onerror=()=>{chunkWorker.terminate();chunkWorker=null;};}
function requestStreamedChunk(cx,cz){const key=chunkKey(cx,cz);if(game.chunks.has(key)||game.chunkStreaming.pending.has(key)||cx<0||cz<0||cx>=WORLD_CX||cz>=WORLD_CZ)return false;initializeChunkWorker();if(chunkWorker){game.chunkStreaming.pending.add(key);chunkWorker.postMessage({cx,cz,seed:game.worldSeed,version:game.generatorVersion});return true;}return installStreamedChunk(cx,cz,generateChunk(cx,cz));}

function disposeChunk(key){
    const mesh=game.chunkMeshes.get(key);if(mesh){for(const vao of [mesh.vao,mesh.waterVao])if(vao)game.gl.deleteVertexArray(vao);for(const buffer of [mesh.vbo,mesh.waterVbo])if(buffer)game.gl.deleteBuffer(buffer);game.chunkMeshes.delete(key);}game.chunks.delete(key);game.dirtyChunks.delete(key);
}

function updateChunkStreaming(){
    if(game.generatorVersion<2||!game.worldLoaded)return;
    const stream=game.chunkStreaming,cx=Math.floor(game.player.x/16),cz=Math.floor(game.player.z/16);stream.lastCenterX=cx;stream.lastCenterZ=cz;
    const missing=CandyCore.planChunkRing(cx,cz,stream.prefetchRadius,WORLD_CX,WORLD_CZ,game.player.vx,game.player.vz).filter(pos=>!game.chunks.has(chunkKey(pos.cx,pos.cz))&&!stream.pending.has(chunkKey(pos.cx,pos.cz)));
    const requestBudget=Math.max(0,4-stream.pending.size);for(let i=0;i<Math.min(requestBudget,missing.length);i++)requestStreamedChunk(missing[i].cx,missing[i].cz);
    for(const pos of CandyCore.planChunkRing(cx,cz,stream.activeRadius,WORLD_CX,WORLD_CZ,game.player.vx,game.player.vz)){const key=chunkKey(pos.cx,pos.cz);if(game.chunks.has(key)&&!game.chunkMeshes.has(key))game.dirtyChunks.add(key);}
    if(game.chunks.size>stream.maxLoaded){const candidates=[];for(const key of game.chunks.keys()){const kx=Math.floor(key/WORLD_CZ),kz=key%WORLD_CZ,dist=Math.max(Math.abs(kx-cx),Math.abs(kz-cz));if(dist>stream.prefetchRadius)candidates.push({key,dist});}candidates.sort((a,b)=>b.dist-a.dist);for(const entry of candidates.slice(0,game.chunks.size-stream.maxLoaded))disposeChunk(entry.key);}
    document.documentElement.dataset.chunkStats=[game.chunks.size,game.chunkMeshes.size,stream.pending.size,WORLD_W,cx,cz].join(',');
}
globalThis.CandyDiagnostics=()=>({loadedChunks:game.chunks.size,meshedChunks:game.chunkMeshes.size,pendingChunks:game.chunkStreaming.pending.size,player:{x:game.player.x,y:game.player.y,z:game.player.z},worldExtent:WORLD_W,generatorVersion:game.generatorVersion});

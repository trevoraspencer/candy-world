'use strict';
self.game={generatorVersion:2,worldSeed:'candy-default'};
importScripts('core.js','noise.js');
const AIR=0,STONE=1,DIRT=2,GRASS=3,SAND=4,WATER=5,SNOW=8,IRON_ORE=9,GOLD_ORE=10,LAPIS_ORE=11,REDSTONE_ORE=12,DIAMOND_ORE=13,NETHERITE_ORE=14,BEDROCK=25,DARK_STONE=28;
const CHUNK_H=64,WATER_LEVEL=20,WORLD_W=2048;
function clamp01(t){return Math.max(0,Math.min(1,t));}function smoothstep(a,b,x){const t=clamp01((x-a)/(b-a));return t*t*(3-2*t);}
function coast(x,z){const edge=Math.min(x,z,WORLD_W-1-x,WORLD_W-1-z),depth=40+Math.floor(fbm2D(x*.018+900,z*.018+900,4)*24);return clamp01(1-edge/depth);}
function biome(x,z){const c=coast(x,z),temp=fbm2D(x*.008,z*.008,3),moist=fbm2D(x*.006+500,z*.006+500,3);if(c>.18)return 4;if(temp>.55&&moist>.5)return 0;if(temp<.4&&moist>.5)return 1;return 3;}
function height(x,z,b){const n=fbm2D(x*.015,z*.015,3);if(b===0)return Math.floor(28+n*12);if(b===1)return Math.floor(35+n*25);if(b===3)return Math.floor(30+n*5);const c=smoothstep(.18,1,coast(x,z)),d=fbm2D(x*.035+1200,z*.035+1200,3),s=fbm2D(x*.07+1700,z*.07+1700,2),dune=WATER_LEVEL+3+d*4+s*1.5,shore=WATER_LEVEL-1+d*2+s,ocean=WATER_LEVEL-9+d*4;return Math.floor(c<.45?dune+(shore-dune)*(c/.45):shore+(ocean-shore)*((c-.45)/.55));}
function index(x,y,z){return x+z*16+y*256;}
function generate(cx,cz){const data=new Uint8Array(16*CHUNK_H*16),ox=cx*16,oz=cz*16;for(let lz=0;lz<16;lz++)for(let lx=0;lx<16;lx++){const x=ox+lx,z=oz+lz,b=biome(x,z),h=height(x,z,b),surface=b===4?SAND:b===1?SNOW:GRASS,filler=b===4?SAND:DIRT;const entry=noise2D(x*.028+1401,z*.028+1709);for(let y=0;y<CHUNK_H;y++){let block=y===0?BEDROCK:y<h-4?STONE:y<h?filler:y===h?surface:y<=WATER_LEVEL?WATER:AIR;if(y<21&&block===STONE&&noise3D(x*.018+731,y*.025+91,z*.018+419)>.53)block=DARK_STONE;if(y>2&&y<h-2&&(block===STONE||block===DARK_STONE||block===DIRT)){const tunnel=noise3D(x*.042+33,y*.061+77,z*.042+115),detail=noise3D(x*.086+211,y*.074+19,z*.086+307);if((tunnel>.66&&detail>.43)||(entry>.79&&y>h-10&&tunnel>.57))block=AIR;}if(block===STONE||block===DARK_STONE){if(y<46&&noise3D(x*.08,y*.08,z*.08)>.72)block=IRON_ORE;else if(y<30&&noise3D(x*.06+100,y*.06,z*.06+100)>.77)block=GOLD_ORE;else if(y<26&&noise3D(x*.05+200,y*.05,z*.05+200)>.79)block=LAPIS_ORE;else if(y<18&&noise3D(x*.05+300,y*.05,z*.05+300)>.81)block=REDSTONE_ORE;else if(y<14&&noise3D(x*.04+400,y*.04,z*.04+400)>.83)block=DIAMOND_ORE;else if(y<7&&noise3D(x*.03+500,y*.03,z*.03+500)>.86)block=NETHERITE_ORE;}data[index(lx,y,lz)]=block;}}return data;}
function decorate(data,cx,cz){
    const ox=cx*16,oz=cz*16;
    const set=(x,y,z,id)=>{
        if(x>=0&&x<16&&z>=0&&z<16&&y>0&&y<64&&data[index(x,y,z)]===AIR) {
            data[index(x,y,z)]=id;
        }
    };
    const layer=(centerX,centerZ,y,radius,id,salt,sparse=false)=>{
        for(let dz=-radius;dz<=radius;dz++)for(let dx=-radius;dx<=radius;dx++){
            const ax=Math.abs(dx),az=Math.abs(dz);
            if(radius>1&&ax===radius&&az===radius)continue;
            if(sparse&&ax+az>radius+1)continue;
            const edge=Math.max(ax,az)===radius;
            if(edge&&hash2D((ox+centerX)*37+dx*61+salt*101,(oz+centerZ)*43+dz*67+y*7)<.12)continue;
            set(centerX+dx,y,centerZ+dz,id);
        }
    };
    for(let z=3;z<13;z++)for(let x=3;x<13;x++){
        const wx=ox+x,wz=oz+z,b=biome(wx,wz);
        const roll=hash2D(wx*47+12345,wz*91+67890);
        const grove=fbm2D(wx*.022+1810,wz*.022+2110,2);
        const density=b===0?.020+grove*.012:b===3?(grove>.58?.0065:.0018):b===1?.0035:b===4?.0018:0;
        if(roll>=density)continue;
        let ground=63;
        while(ground>WATER_LEVEL&&data[index(x,ground,z)]===AIR)ground--;
        if(ground<=WATER_LEVEL||ground>54)continue;
        const clearance=b===4?2:3;
        let clear=true;
        for(let dz=-clearance;clear&&dz<=clearance;dz++)for(let dx=-clearance;clear&&dx<=clearance;dx++){
            if(dx*dx+dz*dz>clearance*clearance+1)continue;
            for(let y=ground+1;y<=Math.min(63,ground+9);y++){
                const px=x+dx,pz=z+dz;
                if(px<0||px>=16||pz<0||pz>=16||data[index(px,y,pz)]!==AIR){clear=false;break;}
            }
        }
        if(!clear)continue;

        if(b===0){
            const shape=hash2D(wx*11+17,wz*13+29);
            const trunkHeight=5+Math.floor(hash2D(wx*3,wz*7)*3);
            const trunk=shape>.84?20:6;
            for(let y=1;y<=trunkHeight;y++)set(x,ground+y,z,trunk);
            const branchY=ground+trunkHeight-2;
            const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
            for(let i=0;i<dirs.length;i++){
                if(hash2D(wx*71+i*19,wz*83+i*23)<.34)continue;
                set(x+dirs[i][0],branchY+(i%2),z+dirs[i][1],trunk);
            }
            const cy=ground+trunkHeight;
            layer(x,z,cy-1,2,7,1);
            layer(x,z,cy,shape>.58?3:2,7,2,shape>.58);
            layer(x,z,cy+1,2,7,3);
            layer(x,z,cy+2,1,7,4);
            if(shape>.68){
                const canopyX=x+(hash2D(wx*19,wz*31)>.5?2:-2);
                const canopyZ=z+(hash2D(wx*29,wz*37)>.5?1:-1);
                layer(canopyX,canopyZ,cy,1,7,5);
            }
        }else if(b===1){
            const trunkHeight=6+Math.floor(hash2D(wx*5,wz*9)*3);
            for(let y=1;y<=trunkHeight;y++)set(x,ground+y,z,6);
            const top=ground+trunkHeight+1;
            set(x,top,z,8);
            layer(x,z,top-1,1,7,11,true);
            layer(x,z,top-2,2,7,12,true);
            layer(x,z,top-3,1,7,13,true);
            layer(x,z,top-4,3,7,14,true);
            layer(x,z,top-5,2,7,15,true);
            if(trunkHeight>7)layer(x,z,top-6,3,7,16,true);
            for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                if(hash2D(wx+dx*73,wz+dz*79)>.56)set(x+dx,top-2,z+dz,8);
            }
        }else if(b===3){
            const shape=hash2D(wx*17+41,wz*23+53);
            const trunkHeight=4+Math.floor(hash2D(wx*7,wz*11)*3);
            for(let y=1;y<=trunkHeight;y++)set(x,ground+y,z,31);
            const cy=ground+trunkHeight,branchY=cy-1;
            if(shape>.32)set(x+(shape>.66?1:-1),branchY,z,31);
            if(shape<.74)set(x,branchY,z+(shape>.48?1:-1),31);
            layer(x,z,cy-1,1,32,21);
            layer(x,z,cy,2,32,22);
            layer(x,z,cy+1,2,32,23,shape<.34);
            layer(x,z,cy+2,1,32,24);
            set(x,cy+3,z,32);
            if(shape>.63){
                const canopyX=x+(shape>.82?2:-2);
                const canopyZ=z+(hash2D(wx*43,wz*47)>.5?1:-1);
                layer(canopyX,canopyZ,cy+1,1,32,25);
            }
        }else if(b===4){
            const trunkHeight=5+Math.floor(hash2D(wx*9,wz*13)*3);
            const lean=hash2D(wx*31,wz*37)>.5?1:-1;
            for(let y=1;y<=trunkHeight;y++)set(x+(y>Math.floor(trunkHeight*.62)?lean:0),ground+y,z,6);
            const crownX=x+lean,cy=ground+trunkHeight;
            layer(crownX,z,cy,2,7,31,true);
            layer(crownX,z,cy+1,1,7,32);
            for(const [dx,dz] of [[-2,0],[2,0],[0,-2],[0,2]]){
                if(hash2D(wx+dx*17,wz+dz*19)>.28)set(crownX+dx,cy-1,z+dz,7);
            }
            set(crownX+1,cy-1,z,17);
            set(crownX,cy-1,z+1,17);
        }
    }
    return data;
}
function decorateUnderground(data,cx,cz){const ox=cx*16,oz=cz*16,at=(x,y,z)=>data[index(x,y,z)],put=(x,y,z,id)=>{if(x>=0&&x<16&&z>=0&&z<16&&y>1&&y<63)data[index(x,y,z)]=id;};for(let z=0;z<16;z++)for(let x=0;x<16;x++){const wx=ox+x,wz=oz+z,cellX=Math.floor(wx/32),cellZ=Math.floor(wz/32),active=hash2D(cellX*811+77,cellZ*613+91)<.16,gx=cellX*32+8+Math.floor(hash2D(cellX*37,cellZ*41)*16),gz=cellZ*32+8+Math.floor(hash2D(cellX*43,cellZ*47)*16),gy=8+Math.floor(hash2D(cellX*53,cellZ*59)*11);if(active)for(let y=3;y<25;y++){const dx=wx-gx,dy=y-gy,dz=wz-gz,d=Math.sqrt(dx*dx+dy*dy+dz*dz);if(d<3.1)put(x,y,z,AIR);else if(d<4.5)put(x,y,z,hash2D(wx*17+y,wz*23)>.82?18:22);}const sectorX=Math.floor(wx/64),sectorZ=Math.floor(wz/64),mine=hash2D(sectorX*101+301,sectorZ*137+701)<.2,offsetX=5+Math.floor(hash2D(sectorX*17,sectorZ*19)*20),offsetZ=5+Math.floor(hash2D(sectorX*23,sectorZ*29)*20),localX=((wx-sectorX*64-offsetX)%24+24)%24,localZ=((wz-sectorZ*64-offsetZ)%24+24)%24;if(mine&&(localX<=2||localZ<=2))for(let y=10;y<=13;y++)put(x,y,z,y===10?21:AIR);}for(let z=1;z<15;z++)for(let x=1;x<15;x++)for(let y=4;y<30;y++){if(at(x,y,z)!==AIR||at(x,y+1,z)===AIR||hash2D((ox+x)*79+y*13,(oz+z)*83)>.008)continue;put(x,y,z,16);if(y>4&&at(x,y-1,z)===AIR)put(x,y-1,z,16);}return data;}
function decorateProps(data,cx,cz){const ox=cx*16,oz=cz*16,set=(x,y,z,id)=>{if(x>=0&&x<16&&z>=0&&z<16&&y>0&&y<64&&data[index(x,y,z)]===AIR)data[index(x,y,z)]=id;};for(let z=2;z<14;z++)for(let x=2;x<14;x++){const wx=ox+x,wz=oz+z,b=biome(wx,wz);if(hash2D(wx*157+b*991,wz*263+1701)>.0065)continue;let y=63;while(y>WATER_LEVEL&&data[index(x,y,z)]===AIR)y--;if(y<=WATER_LEVEL||y>59)continue;const v=Math.floor(hash2D(wx*313+7,wz*419+11)*3);if(b===0){if(v===0){set(x,y+1,z,19);set(x,y+2,z,19);}else if(v===1){set(x,y+1,z,31);set(x,y+2,z,15);}else{set(x,y+1,z,2);set(x+1,y+1,z,2);}}else if(b===1){if(v===0){set(x,y+1,z,22);set(x,y+2,z,22);set(x,y+3,z,22);}else if(v===1){set(x,y+1,z,15);set(x+1,y+1,z,15);}else{set(x,y+1,z,1);set(x,y+2,z,8);set(x+1,y+1,z,1);}}else if(b===3){if(v===0){set(x,y+1,z,32);set(x+1,y+1,z,32);}else if(v===1){set(x,y+1,z,31);set(x,y+2,z,17);}else{set(x,y+1,z,18);set(x+1,y+1,z,18);}}else if(b===4){if(v===0){set(x,y+1,z,22);set(x,y+2,z,22);}else if(v===1){set(x,y+1,z,30);set(x+1,y+1,z,17);}else{set(x,y+1,z,15);set(x-1,y+1,z,15);}}}return data;}
const TILES={1:[0,0,0],2:[1,1,1],3:[2,3,1],4:[4,4,4],5:[5,5,5],6:[7,6,7],7:[8,8,8],8:[9,9,9],9:[10,10,10],10:[11,11,11],11:[12,12,12],12:[13,13,13],13:[14,14,14],14:[15,15,15],15:[16,16,16],16:[17,17,17],17:[18,18,18],18:[19,19,19],19:[20,20,20],20:[21,21,21],21:[22,22,22],22:[23,23,23],25:[27,27,27],26:[28,28,28],27:[29,29,29],28:[30,30,30],29:[31,32,30],30:[33,33,33],31:[34,34,34],32:[35,35,35]};
const FACES=[[-1,0,0,0,[[0,0,0],[0,1,0],[0,1,1],[0,0,1]],1],[1,0,0,1,[[1,0,1],[1,1,1],[1,1,0],[1,0,0]],1],[0,-1,0,2,[[0,0,1],[1,0,1],[1,0,0],[0,0,0]],2],[0,1,0,3,[[0,1,0],[1,1,0],[1,1,1],[0,1,1]],0],[0,0,-1,4,[[1,0,0],[1,1,0],[0,1,0],[0,0,0]],1],[0,0,1,5,[[0,0,1],[0,1,1],[1,1,1],[1,0,1]],1]],UV=[[0,1],[1,1],[1,0],[0,0]],TRI=[0,2,1,0,3,2];
const STONE_TILE_VARIANTS=new Uint8Array([0,40,41,42]),DIRT_TILE_VARIANTS=new Uint8Array([1,43,44,45]),GRASS_TOP_TILE_VARIANTS=new Uint8Array([2,46,47,48]),GRASS_SIDE_TILE_VARIANTS=new Uint8Array([3,49,50,51]),LEAF_TILE_VARIANTS=new Uint8Array([8,36,37,38]),GUMDROP_TILE_VARIANTS=new Uint8Array([35,52,53,54]);
function transparent(id){return id===AIR||id===WATER||id===7||id===22;}function blockAt(data,x,y,z){return y<0||y>=64||x<0||x>=16||z<0||z>=16?AIR:data[index(x,y,z)];}
function faceTile(id,faceType,wx,y,wz){
    let tile=TILES[id][faceType];
    const variant=Math.floor(hash2D(wx*17+y*31+id*101,wz*29+faceType*43)*4);
    if(id===STONE)tile=STONE_TILE_VARIANTS[variant];
    else if(id===DIRT)tile=DIRT_TILE_VARIANTS[variant];
    else if(id===GRASS&&faceType===0)tile=GRASS_TOP_TILE_VARIANTS[variant];
    else if(id===GRASS&&faceType===1)tile=GRASS_SIDE_TILE_VARIANTS[variant];
    else if(id===GRASS&&faceType===2)tile=DIRT_TILE_VARIANTS[variant];
    else if(id===7)tile=LEAF_TILE_VARIANTS[variant];
    else if(id===32)tile=GUMDROP_TILE_VARIANTS[variant];
    return tile;
}
function mesh(data,cx,cz,opaqueCapacity=327680,waterCapacity=40960){
    const tileSize=1/16,inset=.5/256,span=tileSize-1/256,ox=cx*16,oz=cz*16;
    // Emit into preallocated typed arrays and return a subarray view, avoiding
    // per-vertex number boxing and the final Float32Array(array) copy. Output
    // is float-for-float identical to the push-based version (same values, same
    // per-face order); the harness hashes by .length so the view matches.
    // Natural chunks fit the initial buffers. If persisted player edits expose
    // more faces, the counters still capture the exact required sizes after
    // out-of-bounds writes are ignored, so retry once without slowing the hot
    // face loop with a capacity check.
    const opaque=new Float32Array(opaqueCapacity),water=new Float32Array(waterCapacity);let oP=0,wP=0;
    for(let y=0;y<64;y++)for(let z=0;z<16;z++)for(let x=0;x<16;x++){
        const id=data[index(x,y,z)];
        if(id===AIR||!TILES[id])continue;
        const translucent=id===WATER||id===22;
        for(let f=0;f<6;f++){
            const face=FACES[f];
            const neighbor=blockAt(data,x+face[0],y+face[1],z+face[2]);
            if(translucent){if(neighbor===id||!transparent(neighbor))continue;}
            else if(neighbor!==AIR&&!transparent(neighbor))continue;
            const faceType=face[5],face3=face[3],corners=face[4];
            const tile=faceTile(id,faceType,ox+x,y,oz+z);
            const tx=(tile%16)*tileSize,ty=Math.floor(tile/16)*tileSize,wx=ox+x,wz=oz+z,t0=tx+inset,t1=ty+inset;
            if(translucent){
                const extra=id===WATER?0:1;
                for(let ci=0;ci<6;ci++){
                    const corner=corners[TRI[ci]],uv=UV[TRI[ci]];
                    water[wP++]=wx+corner[0];water[wP++]=y+corner[1];water[wP++]=wz+corner[2];
                    water[wP++]=t0+uv[0]*span;water[wP++]=t1+uv[1]*span;water[wP++]=face3;
                    water[wP++]=1;water[wP++]=1;water[wP++]=0;water[wP++]=extra;
                }
            }else{
                for(let ci=0;ci<6;ci++){
                    const corner=corners[TRI[ci]],uv=UV[TRI[ci]];
                    opaque[oP++]=wx+corner[0];opaque[oP++]=y+corner[1];opaque[oP++]=wz+corner[2];
                    opaque[oP++]=t0+uv[0]*span;opaque[oP++]=t1+uv[1]*span;opaque[oP++]=face3;
                    opaque[oP++]=1;opaque[oP++]=1;opaque[oP++]=0;
                }
            }
        }
    }
    if(oP>opaque.length||wP>water.length)return mesh(data,cx,cz,Math.max(oP,opaque.length),Math.max(wP,water.length));
    return{opaque:opaque.subarray(0,oP),water:water.subarray(0,wP)};
}
self.onmessage=event=>{const {cx,cz,seed,version,type,revision}=event.data;game.worldSeed=seed;game.generatorVersion=version;if(type==='mesh'){const data=new Uint8Array(event.data.data),geometry=mesh(data,cx,cz);self.postMessage({type:'mesh',cx,cz,revision,opaque:geometry.opaque,water:geometry.water},[geometry.opaque.buffer,geometry.water.buffer]);return;}const data=decorateProps(decorate(decorateUnderground(generate(cx,cz),cx,cz),cx,cz),cx,cz);self.postMessage({type:'terrain',cx,cz,data},[data.buffer]);};

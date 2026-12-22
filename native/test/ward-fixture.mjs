// Six single triangles exercise five bone slots, discarded geometry,
// quaternion sampling and the socket. Never install this test mesh.
import {createRequire} from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const dev=process.env.LUX_DEV_DIR||'C:/Users/m3evo/Documents/ChatGPT/Elementalist Lux fan story/dev'
const {createCanvas}=createRequire(path.resolve(dev,'texture.mjs'))('@napi-rs/canvas')

const names=['Book','Page1','Page2','L_Bookcover','R_Bookcover','Stand','Buffbone_Cstm_Element']
export function glbFixture(file){
  const g={asset:{version:'2.0'},bufferViews:[],accessors:[],nodes:names.map(name=>({name})),
    meshes:[],materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}],textures:[{source:0}]}
  let bin=Buffer.alloc(0)
  function add(data){
    const n=g.bufferViews.push({buffer:0,byteOffset:bin.length,byteLength:data.length})-1
    bin=Buffer.concat([bin,data,Buffer.alloc((4-data.length%4)%4)])
    return n
  }
  function acc(type,data,short=false){
    const src=short?new Uint16Array(data.flat()):new Float32Array(data.flat())
    return g.accessors.push({type,bufferView:add(Buffer.from(src.buffer)),count:data.length,componentType:short?5123:5126})-1
  }
  g.nodes[0].children=[1,2,3,4,6]
  g.nodes[6].translation=[0,.28,.13]
  g.nodes.push({mesh:0,skin:0})
  g.scenes=[{nodes:[0,5,7]}]
  g.skins=[{joints:[0,1,2,3,4,5],inverseBindMatrices:acc('MAT4',Array(6).fill([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]))}]
  const points=[],joints=[]
  for(const [j,x] of [0,.14,-.14,.42,-.42,4].entries()){
    const dy=j===1||j===2?.03:0
    points.push([x-.08,dy,-.225],[x,dy,.245],[x+.08,dy,-.225])
    joints.push(...Array(3).fill([j,0,0,0]))
  }
  g.meshes.push({primitives:[{attributes:{POSITION:acc('VEC3',points),NORMAL:acc('VEC3',points.map(()=>[0,1,0])),
    TEXCOORD_0:acc('VEC2',points.map(()=>[.5,.5])),JOINTS_0:acc('VEC4',joints,true),
    WEIGHTS_0:acc('VEC4',points.map(()=>[1,0,0,0]))},indices:acc('SCALAR',points.map((_,i)=>i),true),material:0}]})
  const input=acc('SCALAR',[0,.5,1])
  function rotation(a){return [0,0,Math.sin(a/2),Math.cos(a/2)]}
  g.animations=[{name:'PageTurn',channels:[1,2].map((node,sampler)=>({sampler,target:{node,path:'rotation'}})),
    samplers:[1,-1].map(sign=>({input,output:acc('VEC4',[rotation(0),rotation(sign*1.25),rotation(0)])}))}]
  const canvas=createCanvas(4,4),ctx=canvas.getContext('2d')
  ctx.fillStyle='#4ef7bb';ctx.fillRect(0,0,4,4)
  g.images=[{mimeType:'image/png',bufferView:add(canvas.toBuffer('image/png'))}]
  g.buffers=[{byteLength:bin.length}]
  const j=Buffer.from(JSON.stringify(g)),json=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)])
  const data=Buffer.alloc(28+json.length+bin.length)
  data.write('glTF');data.writeUInt32LE(2,4);data.writeUInt32LE(data.length,8)
  data.writeUInt32LE(json.length,12);data.write('JSON',16);json.copy(data,20)
  data.writeUInt32LE(bin.length,20+json.length);data.write('BIN\0',24+json.length);bin.copy(data,28+json.length)
  fs.writeFileSync(file,data)
}


// Minimal standalone binary input built from independent diagnostic triangles.
// The last triangle is deliberately outside the grip area and must be dropped.
export function rawFixture(folder){
  const vec=(b,o,a)=>a.forEach((x,i)=>b.writeFloatLE(x,o+4*i))
  const write=(name,data)=>fs.writeFileSync(path.join(folder,name),data)
  const vertices=18,n=names.length,iv=152+vertices*2
  const skn=Buffer.alloc(iv+52*vertices),skl=Buffer.alloc(1024),tex=Buffer.alloc(20)
  skn.writeUInt32LE(0x00112233);skn.writeUInt16LE(4,4);skn.writeUInt32LE(1,8)
  skn.writeUInt32LE(vertices,96);skn.writeUInt32LE(vertices,100);skn.writeUInt32LE(52,104)
  for(let i=0;i<vertices;i++){
    const j=Math.floor(i/3),at=iv+52*i
    skn.writeUInt16LE(i,152+i*2)
    vec(skn,at,[[0,.1,-.1,.4,-.4,3][j]+[-.1,0,.1][i%3],0,[-.2,.2,-.2][i%3]])
    skn[at+12]=j;vec(skn,at+16,[1,0,0,0]);vec(skn,at+32,[0,1,0]);vec(skn,at+44,[.4,.4])
  }
  skl.writeUInt16LE(n,14);skl.writeUInt32LE(n,16);skl.writeUInt32LE(64,20);skl.writeUInt32LE(48,28)
  names.forEach((name,i)=>{
    const p=64+100*i,q=776+32*i
    skl.writeUInt16LE(i,48+i*2);skl.writeInt16LE(i?0:-1,p+4);skl.writeUInt32LE(37+i,p+8)
    vec(skl,p+68,[1,1,1]);vec(skl,p+80,[0,0,0,1])
    skl.writeInt32LE(q-p-96,p+96);skl.write(name,q)
  })
  tex.write('TEX\0');tex.writeUInt16LE(4,4);tex.writeUInt16LE(4,6);tex[9]=10;tex.writeUInt16LE(0x4fb7,12)
  // Encode a known Z rotation using three 15-bit components and implicit W.
  function rotation(b,p,angle){
    const sample=z=>Math.round((z/Math.SQRT2+.5)*32767)
    b.writeUIntLE(3*2**45+sample(0)*2**30+sample(0)*2**15+sample(Math.sin(angle/2)),p,6)
  }
  const idle=Buffer.alloc(500),spawn=Buffer.alloc(600)
  idle.write('r3d2canm');idle.writeUInt32LE(n*3,28);idle.writeFloatLE(1,36)
  idle.writeUInt32LE(200-12,116);idle.writeUInt32LE(140-12,124)
  vec(idle,80,[1,1,1]);vec(idle,92,[1,1,1]);vec(idle,104,[1,1,1])
  spawn.write('r3d2anmd');spawn.writeUInt32LE(5,8)
  spawn.writeUInt32LE(n,28);spawn.writeUInt32LE(5,32);spawn.writeFloatLE(1/30,36)
  spawn.writeUInt32LE(80-12,40);spawn.writeUInt32LE(120-12,52)
  spawn.writeUInt32LE(160-12,56);spawn.writeUInt32LE(200-12,60)
  vec(spawn,132,[1,1,1]);vec(spawn,144,[0,.28,.12])
  rotation(spawn,160,0);rotation(spawn,166,1.25);rotation(spawn,172,-1.25)
  for(let i=0;i<n;i++){
    const off=200+30*i
    idle.writeUInt32LE(37+i,140+4*i);spawn.writeUInt32LE(37+i,80+4*i)
    for(let c=0;c<3;c++)idle.writeUInt16LE(i+c*16384,off+c*10+2)
    rotation(idle,off+4,0)
    if(i===6){idle.writeUInt16LE(18350,off+16);idle.writeUInt16LE(7864,off+18)}
    for(let f=0;f<5;f++){
      const p=200+6*(n*f+i)
      spawn.writeUInt16LE(i===6?2:0,p);spawn.writeUInt16LE(1,p+2)
      spawn.writeUInt16LE(f===3&&i>=1&&i<=2?i:0,p+4)
    }
  }
  write('sample.skn',skn);write('sample.skl',skl);write('sample.tex',tex)
  write('Idle.anm',idle);write('Spawn.anm',spawn)
}

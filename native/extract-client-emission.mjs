// Compile per-emitter motion, child sockets and reflection controls in LXVF order.
// Reads the two local clients. --verify compares the installed pack without writing it.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const at = name => new URL(name,import.meta.url)
const read = name => fs.readFileSync(at(name))
const matrix = JSON.parse(read('evidence/relationship-matrix.json'))
const lib='file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
const clients=[]
for(const [region,[file,digest]] of Object.entries(matrix.clients)){
  process.env.LUX_WAD=file
  const client=await import(lib+'?emission-'+region)
  assert.equal(sha(client.wad),digest)
  clients.push({...client,byId:new Map(client.systems.map(s=>[s.id.padStart(8,'0'),s]))})
}
const [kr,cn]=clients
const vfx=read('assets/runtime/lux-vfx.bin')
const offset=k=>Number(vfx.readBigUInt64LE(48+k*8))
const name=p=>{const i=offset(9)+vfx.readUInt32LE(p);return vfx.toString('utf8',i,vfx.indexOf(0,i))}
const field=s=>kr.fnv(s).toString(16).padStart(8,'0')
const stats={palettes:0,systems:0,emitters:0,bindings:0,animatedBinding:0,immortal:0,reflections:0,skinFresnel:0,uvSpin:0,randomFrame:0,direction:0,parents:0,edges:0,rigged:0,cycles:0}
const rows=[],edges=[],sockets=new Map(),verifiedGradients=new Set(),links=[]
function jointOffset(mesh,bone){
  if(!bone)return [0,0,0]
  const file=mesh['90595a15']
  if(!sockets.has(file)){
    const b=kr.entry(file)
    assert(b?.equals(cn.entry(file)),file)
    // The parent's SKL inverse bind maps a model point into joint coordinates.
    // Recover the model-space origin from the full hierarchy of local bind TRS.
    assert(!mesh.fbd16fb5,'Animated child socket needs a sampled joint track')
    const joints=Array.from({length:b.readUInt16LE(14)},(_,j)=>{
      const p=b.readUInt32LE(20)+j*100, at=p+96+b.readInt32LE(p+96)
      return {name:b.toString('ascii',at,b.indexOf(0,at)),parent:b.readInt16LE(p+4),
        trs:Array.from({length:10},(_,k)=>b.readFloatLE(p+16+k*4))}
    })
    const points=new Map()
    for(const j of joints){
      let point=[0,0,0],anc=j,depth=0
      while(anc){
        assert(++depth<=joints.length)
        const [tx,ty,tz,sx,sy,sz,x,y,z,w]=anc.trs
        const a=point[0]*sx,b=point[1]*sy,c=point[2]*sz
        const u=2*(y*c-z*b),v=2*(z*a-x*c),k=2*(x*b-y*a)
        point=[tx+a+w*u+y*k-z*v,ty+b+w*v+z*u-x*k,tz+c+w*k+x*v-y*u]
        anc=joints[anc.parent]
      }
      points.set(j.name,point)
    }
    sockets.set(file,points)
  }
  const p=sockets.get(file).get(bone)
  assert(p,bone)
  return p
}
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
const f32=n=>{assert(Number.isFinite(n));const b=Buffer.alloc(4);b.writeFloatLE(n);return b}
for(const sys of matrix.systems){
  const {index,first,count,profile,id}=sys
  const raw=clients.map(c=>(c.byId.get(id)['868eb76a']||[]).filter(Boolean))
  const pos=offset(1)+12*index
  assert.equal(index,stats.systems++)
  assert.equal(name(pos),sys.name)
  assert.equal(first,rows.length)
  assert.equal(vfx.readUInt32LE(pos+4),first)
  assert.equal(vfx.readUInt32LE(pos+8),count)
  for(const arr of raw)assert.equal(arr.length,count)
  for(const [i,e] of raw[0].entries()){
    const row=first+i,ce=raw[1][i], p=offset(2)+row*200
    for(const k of ['emitterName','bindWeight','isDirectionOriented','isRandomStartFrame','birthUvRotateRate','isUniformScale','pass','particleLifetime'].map(field).concat('a03664c8'))
      assert.deepEqual(e[k],ce[k],profile+'/'+sys.name+'/'+row+'/'+k)
    if(e['3d25b8ce'])assert.equal(name(p),e['3d25b8ce'])
    const weight=e.ca406316,curve=weight?.bc037de7
    const times=curve?.['5d68eeb5']??[0,1],values=curve?.['34474c3b']??[weight?.b4b427aa??0,weight?.b4b427aa??0]
    assert.equal(times.length,2);assert.equal(values.length,2)
    const ref=e['3f7567cd'],fresnel=!!ref?.['85a34efd']
    for(const k of ['130d610b','561f4fea','11bc7060','173a5bb6'])assert.deepEqual(ref?.[k],ce['3f7567cd']?.[k])
    assert.equal(fresnel,!!ce['3f7567cd']?.['85a34efd'])
    if(fresnel)assert.match(ref['85a34efd'],/Generic_White_Cubemap/i)
    const uvSpin=e['32a3ce18']?.b4b427aa??0
    const flags=(e.ddfca826?1:0)|(e.e09d5ebb?2:0)|(e['3559e15b']?4:0)|(fresnel?8:0)
    const begin=edges.length,child=e.a03664c8
    if(child){
      ++stats.parents
      const bones=child['64fe08ec']||[]
      if(bones.length)assert.equal(bones.length,child['663f55e6'].length)
      for(const [n,edge] of child['663f55e6'].entries()){
        const key=edge['9b0300f3'],fx=matrix.forms[profile].bindings[key]?.fx
        assert(Number.isInteger(fx) && fx>=0 && fx<matrix.systems.length)
        const point=jointOffset(e['007b14f6']?.['0d89732d'],bones[n])
        const probability=child.f1d201d5?.bc037de7?.a7084719?.[0]
        const probabilityKeys=probability?[...probability['40c351da'],...probability.e44b7382]:[0,.5,1,1,1,1]
        assert.equal(probabilityKeys.length,6)
        edges.push(Buffer.concat([u32(fx),u32(parseInt(key,16)),...point.map(f32),...probabilityKeys.map(f32)]))
        links.push({row,profile,system:sys.name,emitter:name(p),fx,child:matrix.systems[fx].name,key,bone:bones[n],point,recursive:fx===index})
        if(bones[n])++stats.rigged
        if(fx===index)++stats.cycles
      }
    }
    const rim=ref?.['561f4fea']??[1,1,1,1]
    const gradient=e['8aa1ffc1'],other=ce['8aa1ffc1']
    let rowCoord=-1,selector=[1,0,0,0]
    if(gradient){
      for(const k of ['143f06d1','8bd46035','9e52382f'])assert.deepEqual(gradient[k],other[k])
      const file=gradient.ffa711fb
      const bank=['flame','darkform','storm','water'].indexOf(file.split('/').pop().split('_')[0].toLowerCase())
      assert(bank>=0)
      if(!verifiedGradients.has(file)){
        const pixels=kr.entry(file)
        assert(pixels && pixels.equals(cn.entry(file)),file)
        verifiedGradients.add(file)
      }
      const count=gradient['9e52382f']||1
      const row=gradient['8bd46035']?.b4b427aa?.[0]??0
      // Sample the middle of a palette band, independent of the physical height.
      const y=Math.max(.5,Math.min(31.5,(Math.min(count-1,row)+.5)*32/count))
      rowCoord=(bank*32+y)/128
      selector=gradient['143f06d1']?.b4b427aa??selector
      ++stats.palettes
    }
    const params=[...times,...values,uvSpin,ref?.['130d610b']??0,ref?.['11bc7060']??0,ref?.['173a5bb6']??0,...rim,rowCoord,...selector]
    rows.push(Buffer.concat([u32(flags),u32(begin),u32(edges.length-begin),u32((e['7b7a7318']??0)>>>0),...params.map(f32)]))
    ++stats.emitters
    if(weight)++stats.bindings
    if(curve)++stats.animatedBinding
    if(vfx.readFloatLE(p+28)<0)++stats.immortal
    if(fresnel){++stats.reflections;if(vfx.readInt32LE(p+12)===5)++stats.skinFresnel}
    if(uvSpin)++stats.uvSpin
    if(flags&1)++stats.direction
    if(flags&2)++stats.randomFrame
  }
}
stats.edges=edges.length
assert.equal(rows.length,vfx.readUInt32LE(16))
const graphs=clients.map(c=>c.props(c.entry('DATA/Characters/Lux/Animations/Skin7.bin')).entries.find(o=>o['45e122f8']))
assert.deepEqual(graphs[0]['309113ad'],graphs[1]['309113ad'])
const blends=graphs[0]['309113ad'].filter(([,v])=>v.ac251151!==undefined).map(([key,v])=>{
  const bits=BigInt('0x'+key)
  return Buffer.concat([u32(Number(bits>>32n)),u32(Number(bits&0xffffffffn)),f32(v.ac251151)])
})
stats.timedBlends=blends.length
// Pairs deliberately separate the animation's castFrame from the missile's motion.
const spells=clients.map(c=>new Map(c.props(c.entry('data/characters/lux/lux.bin')).entries
  .filter(x=>x.e095d841).map(x=>[x.e095d841,x['56d2be52']])))
const castSources=[['LuxLightBinding','LuxLightBindingMis'],['LuxPrismaticWave','LuxPrismaticWaveMissile'],
  ['LuxLightStrikeKugel','LuxLightStrikeKugel'],['LuxBasicAttack','LuxBasicAttack'],
  ['LuxPrismaticWave','LuxPrismaticWaveReturn']]
const cues=castSources.map(([cast,missile])=>{
  const [a,b]=spells.map(lib=>{
    const s=lib.get(missile),m=s[field('mMissileSpec')].fdfac367
    return {cast,missile,frame:lib.get(cast)[field('castFrame')],speed:m[field('mInitialSpeed')]??m[field('mSpeed')]??s[field('missileSpeed')],
      minimum:m[field('mMinSpeed')]??0,maximum:m[field('mMaxSpeed')]??0,
      range:s[field('castRange')][0],startBone:m.b886d871,acceleration:m['82ff2d4c']??0}
  })
  assert.deepEqual(a,b)
  return a
})
const motion=cues.flatMap(c=>[c.frame,c.speed,c.range,c.acceleration,c.minimum,c.maximum].map(f32))
// The two prongs on each side are geometry in Fire_Body, with skin weights.
// Index the SKN before looking up quantized LXML vertices. The GLB optimizer
// reorders both triangles and vertices. These landmarks are specific to Skin7.
function fireGuides(){
  const model=JSON.parse(read('evidence/raw-model-materials.json')).models.Fire
  const {skn,skl}=model,body=skn.records.find(x=>x.name==='Fire_Body')
  const rig=skl.joints.find(x=>x.name==='Collar')
  const source=file=>{
    const b=kr.entry(file)
    assert(b&&b.equals(cn.entry(file)),file)
    return b
  }
  const raw=source(skn.file),native=read('assets/runtime/lux-fire.bin')
  const VB=Number(native.readBigUInt64LE(80)),SB=Number(native.readBigUInt64LE(88))
  const vec=(b,o,n)=>Array.from({length:n},(_,i)=>b.readFloatLE(o+i*4))
  function match(i){
    const p=skn.vb+i*skn.stride
    assert.equal(skl.lut[raw[p+12]],rig.joint)
    const xyz=vec(raw,p,3).map((v,k)=>v*body.comparison.scaleAfterMirrorX*(k?1:-1))
    const uv=vec(raw,p+44,2)
    let min=Infinity,index=-1
    for(let j=body.native.base;j<body.native.base+body.count;++j){
      const v=VB+j*32
      const err=Math.hypot(...xyz.map((x,k)=>x-native.readFloatLE(v+4*k)),...uv.map((x,k)=>x-native.readFloatLE(v+24+4*k)))
      if(err<min){index=j;min=err}
    }
    assert(min<.00015,'Unmatched Fire shoulder '+i)
    const w=SB+24*index
    assert.equal(native.readUInt16LE(w),rig.joint)
    assert(native.readFloatLE(w+8)>.9)
    return {skn:i,native:index,error:min}
  }
  const guides=[[13,26,74,8,71,18],[1018,989,1023,961,1762,985]].map(side=>side.map(match))
  const sys=matrix.systems.find(s=>s.profile==='Fire'&&s.name==='i_wings')
  const emitters=kr.byId.get(sys.id)['868eb76a']
  assert.deepEqual(emitters,cn.byId.get(sys.id)['868eb76a'])
  assert.deepEqual(emitters.map(e=>e['3d25b8ce']),['Temp_Trail5','Temp_Trail7','AreaDisc','AreaDisc2'])
  const file=emitters[2]['007b14f6']['0d89732d'].d467e8c0
  assert.equal(file,emitters[3]['007b14f6']['0d89732d'].d467e8c0)
  const scb=source(file),nv=scb.readUInt32LE(140),nf=scb.readUInt32LE(144)
  const packed=read('assets/vfx-meshes/I_Wings.bin')
  assert.equal(scb.toString('ascii',0,8),'r3d2Mesh')
  assert.equal(packed.length,nf*3*24)
  for(let i=0;i<nf*3;i++){
    const f=192+16*nv+100*Math.floor(i/3),k=4*(i%3),vertex=scb.readUInt32LE(f+k)
    assert(vertex<nv)
    const row=[...vec(scb,180+12*vertex,3),scb.readFloatLE(f+76+k),scb.readFloatLE(f+88+k),scb[180+12*nv+4*vertex+3]/255]
    assert(row.every((x,c)=>Math.abs(x-packed.readFloatLE(24*i+4*c))<.00001))
  }
  return {guides,file,scbSha256:sha(scb),triangles:nf,system:sys.index,first:sys.first}
}
const fire=fireGuides()
const landmarks=fire.guides.flat().map(v=>u32(v.native))

const bytes=Buffer.concat([Buffer.from('LXEM'),u32(4),u32(rows.length),u32(edges.length),u32(blends.length),...rows,...edges,...blends,...motion,...landmarks])
assert.equal(bytes.length,20+84*rows.length+44*edges.length+12*blends.length+120+48)
const out='assets/runtime/lux-emission.bin'
const audit={file:out,bytes:bytes.length,sha256:sha(bytes),vfxSha256:sha(vfx),stats,cues,fire,links}
if(process.argv.includes('--verify')){
  assert(bytes.equals(read(out)),'Stale LXEM')
  assert.deepEqual(JSON.parse(read('evidence/client-emission.json')),JSON.parse(JSON.stringify(audit)))
}
else{
  fs.writeFileSync(at(out),bytes)
  fs.writeFileSync(at('evidence/client-emission.json'),JSON.stringify(audit,null,2)+'\n')
}
console.log(JSON.stringify({...stats,sha256:audit.sha256}))

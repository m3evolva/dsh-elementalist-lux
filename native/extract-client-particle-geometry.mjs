// Mesh SKN/SKL and submesh masks from the exact emitter slot, never the texture basename.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const root=path.dirname(fileURLToPath(import.meta.url))
const lib='file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
process.env.LUX_WAD='D:/Riot Games/League of Legends/Game/DATA/FINAL/Champions/Lux.wad.client'
const kr=await import(lib+'?kr')
process.env.LUX_WAD='D:/WeGameApps/英雄联盟/Game/DATA/FINAL/Champions/Lux.wad.client'
const cn=await import(lib+'?cn')
const sha=b=>createHash('sha256').update(b).digest('hex')
const sources={},meshes={},overrides=[]
const both=file=>{
  const b=kr.entry(file);assert(b&&b.equals(cn.entry(file)),file)
  sources[file]={bytes:b.length,sha256:sha(b)}
  return b
}
const list=(n,f)=>Array.from({length:n},(_,i)=>f(i)),vec=(b,o,n=3)=>list(n,i=>b.readFloatLE(o+4*i))
function point({t,s,r},p){
  const [x,y,z,w]=r,[a,b,c]=p.map((v,i)=>v*s[i]),u=2*(y*c-z*b),v=2*(z*a-x*c),k=2*(x*b-y*a)
  return [a+w*u+y*k-z*v+t[0],b+w*v+z*u-x*k+t[1],c+w*k+x*v-y*u+t[2]]
}
// ANMD v5 stores the three retained components high to low, 15 bits each.
// Check the decoder against the independently converted Spell1 glTF rotations.
function decode(b){
  assert.equal(b.toString('ascii',0,8),'r3d2anmd');assert.equal(b.readUInt32LE(8),5)
  const u=p=>b.readUInt32LE(p),off=p=>12+u(p),n=u(28),frames=u(32),dt=b.readFloatLE(36)
  assert.equal(off(60)+6*n*frames,b.length)
  const trackHashes=list(n,i=>u(off(40)+i*4))
  const poses=list(frames,f=>list(n,i=>{
    const at=off(60)+6*(f*n+i),idx=k=>b.readUInt16LE(at+k*2)
    const bits=b.readUIntLE(off(56)+6*idx(2),6),missing=Math.floor(bits/2**45)&3
    const r=[30,15,0].map(bit=>(Math.floor(bits/2**bit)%32768/32767-.5)*Math.SQRT2)
    const sum=r.reduce((s,x)=>s+x*x,0);assert(sum<1.0001)
    r.splice(missing,0,Math.sqrt(Math.max(0,1-sum)))
    return {t:vec(b,off(52)+12*idx(0)),s:vec(b,off(52)+12*idx(1)),r}
  }))
  return {trackHashes,frames,dt,poses}
}
const anim=kr.props(kr.entry('DATA/Characters/Lux/Animations/Skin7.bin')).entries[0]
const sample=decode(both(anim['45e122f8'].find(([h])=>h===kr.fnv('Spell1').toString(16))[1].b49f754e['0329f1d7']))
const glb=fs.readFileSync(path.join(root,'../models/Light.glb')),json=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)))
const clip=json.animations.find(c=>c.name==='Spell1')
let maxQuaternionError=0,compared=0
for(const c of clip.channels.filter(c=>c.target.path==='rotation')){
  const i=sample.trackHashes.indexOf(json.nodes[c.target.node].extras.hash)
  const a=json.accessors[clip.samplers[c.sampler].output],v=json.bufferViews[a.bufferView]
  assert(i>=0&&a.componentType===5126&&(a.count===sample.frames||a.count===1))
  for(let f=0;f<sample.frames;f++){
    const [x,y,z,w]=sample.poses[f][i].r,q=vec(glb,28+glb.readUInt32LE(12)+(v.byteOffset||0)+(a.byteOffset||0)+(a.count===1?0:f)*16,4)
    const d=Math.abs([x,-y,-z,w].reduce((s,val,k)=>s+val*q[k],0))/Math.hypot(...q)
    maxQuaternionError=Math.max(maxQuaternionError,1-d);compared++
  }
}
assert(compared>5000&&maxQuaternionError<1e-5,String(maxQuaternionError))
function geometry(m){
  const s=both(m['8c41a32e']),a=both(m['90595a15']),u=o=>s.readUInt32LE(o)
  assert.equal(u(0),0x112233);assert.equal(u(8),1);assert.equal(s.readUInt16LE(4),4)
  const n=u(100),ni=u(96),stride=u(104),vb=152+2*ni,lut=a.readUInt32LE(28)
  const indices=list(ni,i=>s.readUInt16LE(152+2*i))
  assert(indices.every(i=>i<n))
  const joints=list(a.readUInt16LE(14),i=>{
    const o=a.readUInt32LE(20)+i*100,at=o+96+a.readInt32LE(o+96)
    const trs=p=>({t:vec(a,p),s:vec(a,p+12),r:vec(a,p+24,4)})
    return {name:a.toString('ascii',at,a.indexOf(0,at)),hash:a.readUInt32LE(o+8),parent:a.readInt16LE(o+4),bind:trs(o+16),inverse:trs(o+56)}
  })
  const vertices=list(n,i=>{
    const p=vb+i*stride,w=vec(s,p+16,4),j=list(4,k=>a.readUInt16LE(lut+2*s[p+12+k]))
    assert(Math.abs(w.reduce((a,b)=>a+b)-1)<1e-4&&j.every(k=>k<joints.length))
    return {xyz:vec(s,p),uv:vec(s,p+44,2),w,j}
  })
  const clip=m.fbd16fb5?decode(both(m.fbd16fb5)):null
  const map=joints.map(j=>clip?clip.trackHashes.indexOf(j.hash):-1)
  if(clip)assert(map.every(i=>i>=0))
  let bindError=0
  function sampleFrame(pose){
    return vertices.map(({xyz,uv,w,j})=>{
      let result=[0,0,0]
      for(let k=0;k<4;k++)if(w[k]){
        let i=j[k],pt=point(joints[i].inverse,xyz)
        while(i>=0){pt=point(pose?pose[map[i]]:joints[i].bind,pt);i=joints[i].parent}
        result=result.map((v,c)=>v+w[k]*pt[c])
      }
      if(!pose)bindError=Math.max(bindError,...xyz.map((v,k)=>Math.abs(v-result[k])))
      return [...result,...uv,1]
    })
  }
  const bind=sampleFrame(null);assert(bindError<.001)
  const frames=clip?clip.poses.map(sampleFrame):[bind]
  return {raw:m,material:s.toString('ascii',12,s.indexOf(0,12)),n,ni,stride,joints,map,bindError,dt:clip?.dt||0,frames:frames.length,
    indices,vertices,expanded:frames.flatMap(frame=>indices.map(i=>frame[i]))}
}
const cnById=new Map(cn.systems.map(x=>[x.id,x]))
for(const x of kr.systems){
  const form=x.e7638138.match(/Gear\/Lux(\w+)\//)?.[1]||'Light',system=x.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase()
  let local=0
  for(const [slot,e] of (x['868eb76a']||[]).entries()){
    if(!e)continue
    const rec={form,system,slot,local:local++,entry:x.id,name:e['3d25b8ce']},p=e['007b14f6'],m=p?.['0d89732d']
    if(p?.$==='a4aea2a5'){
      assert.deepEqual(p,cnById.get(x.id)['868eb76a'][slot]['007b14f6'])
      overrides.push({...rec,draw:m?.db63db58||[]})
    }else if(m?.['8c41a32e']){
      assert.deepEqual(p,cnById.get(x.id)['868eb76a'][slot]['007b14f6'])
      const model=m['8c41a32e'].split('/').at(-1)
      meshes[model]??=geometry(m)
      overrides.push({...rec,model})
    }
  }
}
const result={archives:[kr,cn].map(x=>({file:x.archive,sha256:sha(x.wad)})),sources,decoderCheck:{compared,maxQuaternionError},meshes,overrides}
fs.writeFileSync(path.join(root,'assets/client-extra/particle-geometry.json'),JSON.stringify(result))
console.log(result.decoderCheck,Object.entries(meshes).map(([k,m])=>[k,m.n,m.ni,m.frames,m.bindError]),overrides.length)

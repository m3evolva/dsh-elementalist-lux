// Sample the production detached mesh, including the final-to-first return.
// Units are fractions of the open spread's width. Check every leaf vertex
// that lies over the spine or either cover against the lowest triangle at the same x and z.
import fs from 'node:fs'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import path from 'node:path'

const dev=process.env.LUX_DEV_DIR||'C:/Users/m3evo/Documents/ChatGPT/Elementalist Lux fan story/dev'
const {Quaternion,Vector3}=createRequire(path.resolve(dev,'texture.mjs'))('three')
const list=(n,fn)=>Array.from({length:n},(_,i)=>fn(i))
export function checkClearance(file){
  const data=fs.readFileSync(file)
  const u=i=>data.readUInt32LE(i)
  const vec=p=>new Vector3(...list(3,i=>data.readFloatLE(p+i*4)))
  assert.equal(data.toString('ascii',0,4),'LXWB')
  const verts=list(u(8),i=>({p:vec(32+36*i),slot:u(64+36*i)}))
  const idx=32+36*verts.length,keys=idx+4*u(12),frames=u(16)
  function read(k,slot){
    const p=keys+k*212+40*slot
    return {origin:vec(p),scale:vec(p+28),q:new Quaternion(...list(4,i=>data.readFloatLE(p+12+4*i)))}
  }
  const matrices=list(frames,i=>list(5,j=>read(i,j)))
  const covers=verts.map(({p,slot})=>{
    if(slot===1||slot===2)return null
    const m=matrices.at(-1)[slot]
    for(const frame of matrices)assert.deepEqual(frame[slot],m)
    return p.clone().multiply(m.scale).applyQuaternion(m.q).add(m.origin)
  })
  const planes=[]
  for(let i=0;i<u(12);i+=3){
    const [a,b,c]=list(3,k=>covers[u(idx+4*(i+k))])
    if(!a||!b||!c)continue
    const v=b.clone().sub(a),w=c.clone().sub(a),det=v.x*w.z-v.z*w.x
    if(Math.abs(det)>1e-8)planes.push({a,v,w,det})
  }
  const leaves=verts.filter(v=>v.slot===1||v.slot===2)
  const divisions=16
  let minGap=Infinity,checked=0,overhang=0
  for(let i=0;i<frames;i++)for(let j=0;j<divisions;j++){
    const t=j/divisions
    const samples=[null,1,2].map(slot=>{
      if(!slot)return null
      const a=matrices[i][slot],b=matrices[(i+1)%frames][slot]
      return {origin:a.origin.clone().lerp(b.origin,t),scale:a.scale.clone().lerp(b.scale,t),q:a.q.clone().slerp(b.q,t)}
    })
    for(const {slot,p} of leaves){
      const m=samples[slot],vtx=p.clone().multiply(m.scale).applyQuaternion(m.q).add(m.origin)
      let bottom=Infinity
      for(const {a,v,w,det} of planes){
        const x=vtx.x-a.x,z=vtx.z-a.z
        const r=(x*w.z-z*w.x)/det,s=(v.x*z-v.z*x)/det
        if(r>=0&&s>=0&&r+s<=1)bottom=Math.min(bottom,a.y+r*v.y+s*w.y)
      }
      if(!Number.isFinite(bottom)){overhang++;continue}
      minGap=Math.min(minGap,vtx.y-bottom)
      checked++
    }
  }
  assert(checked>0&&minGap>0,'minimum clearance above the book underside '+minGap)
  return {poses:frames*divisions,leafVertices:leaves.length,checked,overhang,minGap}
}

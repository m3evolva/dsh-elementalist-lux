// Import a detached, user-supplied book rig from the project's inputs.
// No installed client, WAD access or network connection is required.
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'

const root=path.dirname(fileURLToPath(import.meta.url))
const dev=process.env.LUX_DEV_DIR||'C:/Users/m3evo/Documents/ChatGPT/Elementalist Lux fan story/dev'
const require=createRequire(path.resolve(dev,'texture.mjs'))
const {Matrix3,Matrix4,Quaternion,Vector3,Box3}=require('three')
const input=path.join(root,'inputs/ward')
const names=fs.readdirSync(input,{recursive:true}).filter(f=>fs.statSync(path.join(input,f)).isFile())
const sha=data=>createHash('sha256').update(data).digest('hex')
const sources={}
function supplied(pattern){
  const files=names.filter(f=>pattern.test(path.basename(f)))
  assert.equal(files.length,1,'Expected one file matching '+pattern+' under '+input)
  const file=files[0],data=fs.readFileSync(path.join(input,file))
  sources[file]={bytes:data.length,sha256:sha(data)}
  return data
}
const list=(n,fn)=>Array.from({length:n},(_,i)=>fn(i))
const u=(b,p)=>b.readUInt32LE(p),h=(b,p)=>b.readUInt16LE(p)
const vec=(b,p,n=3)=>list(n,i=>b.readFloatLE(p+4*i))
const trs=(t,q,s)=>new Matrix4().compose(new Vector3(...t),new Quaternion(...q).normalize(),new Vector3(...s))
function globals(parents,local){
  const out=[],visiting=new Set()
  function solve(j){
    if(out[j])return out[j]
    assert(j>=0&&j<local.length&&!visiting.has(j),'invalid joint hierarchy')
    visiting.add(j)
    const p=parents[j]
    out[j]=p>=0?solve(p).clone().multiply(local[j]):local[j].clone()
    visiting.delete(j)
    return out[j]
  }
  return local.map((_,j)=>solve(j))
}
function texture(canvas){
  const {width,height}=canvas
  assert(width>0&&height>0&&width<=4096&&height<=4096)
  return {width,height,data:Buffer.from(canvas.getContext('2d').getImageData(0,0,width,height).data)}
}
function roles(joints){
  const keys=joints.map(n=>(n||'').toLowerCase().replace(/[^a-z0-9]/g,''))
  const find=pattern=>{
    const hits=keys.map((n,i)=>pattern.test(n)?i:-1).filter(i=>i>=0)
    assert.equal(hits.length,1,'Expected one '+pattern+' in '+joints.join(', '))
    return hits[0]
  }
  return {bones:[find(/^(?:c)?book$/),find(/^(?:c)?page0?1$/),find(/^(?:c)?page0?2$/),
    find(/^lbookcover$/),find(/^rbookcover$/)],socket:find(/^(?:buffbonecstmelement|lightsocket)$/)}
}
function buildGeometry(bones){
  const vertices=[],indices=[]
  let removed=0
  function append(count,triangles,read){
    assert(count>=3&&count<=1000000&&triangles.length%3===0)
    const cache=new Map(),remap=new Map()
    function get(i){
      assert(Number.isInteger(i)&&i>=0&&i<count)
      if(!cache.has(i)){
        const v=read(i)
        const valid=v.joints.map((j,k)=>v.weights[k]>.0001?bones.indexOf(j):-1)
        if(valid.some(slot=>slot>=0)){
          const k=valid.findIndex(slot=>slot>=0)
          assert(v.weights[k]>.999 && valid.filter(x=>x>=0).length===1,'book mesh requires rigidly weighted vertices')
          const inv=v.inverse[k]
          cache.set(i,{slot:valid[k],p:new Vector3(...v.position).applyMatrix4(inv),
            n:new Vector3(...v.normal).applyNormalMatrix(new Matrix3().getNormalMatrix(inv)),uv:v.uv})
        }else cache.set(i,null)
      }
      return cache.get(i)
    }
    for(let j=0;j<triangles.length;j+=3){
      const tri=triangles.slice(j,j+3),keep=tri.map(get)
      if(!keep.every(Boolean)){removed++;continue}
      for(const i of tri){
        if(!remap.has(i)){
          remap.set(i,vertices.length)
          vertices.push(get(i))
        }
        indices.push(remap.get(i))
      }
    }
  }
  return {vertices,indices,append,get removed(){return removed}}
}

// Embedded glTF 2.0, one skinned mesh material and one page-turn clip.
// Accessors may be interleaved. External URIs are intentionally unsupported.
async function glbSource(b){
  assert.equal(b.toString('ascii',0,4),'glTF')
  assert.equal(u(b,4),2)
  assert.equal(u(b,8),b.length)
  const n=u(b,12),g=JSON.parse(b.toString('utf8',20,20+n))
  const buffer=b.subarray(28+n)
  function view(i){
    const v=g.bufferViews[i],at=v.byteOffset||0
    assert(v.buffer===0&&at>=0&&at+v.byteLength<=buffer.length)
    return buffer.subarray(at,at+v.byteLength)
  }
  const readers=new Map()
  function accessor(i){
    if(readers.has(i))return readers.get(i)
    const a=g.accessors[i],v=g.bufferViews[a.bufferView],data=view(a.bufferView)
    const [read,size]=({5121:['readUInt8',1],5123:['readUInt16LE',2],5125:['readUInt32LE',4],5126:['readFloatLE',4]})[a.componentType]||[]
    const width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type],stride=v.byteStride||size*width
    assert(!a.sparse&&read&&width&&a.count<=3000000&&stride>=width*size)
    function get(j){
      assert(Number.isInteger(j)&&j>=0&&j<a.count)
      return list(width,k=>data[read]((a.byteOffset||0)+j*stride+k*size)/(a.normalized?2**(8*size)-1:1))
    }
    get.count=a.count
    readers.set(i,get)
    return get
  }
  const names=g.nodes.map(n=>n.name),{bones,socket}=roles(names),geometry=buildGeometry(bones)
  const parents=names.map(()=>-1)
  let imageIndex
  for(const [i,node] of g.nodes.entries()){
    for(const j of node.children||[])parents[j]=i
    if(node.mesh==null||node.skin==null)continue
    const skin=g.skins[node.skin],bind=accessor(skin.inverseBindMatrices)
    const ib=skin.joints.map((_,i)=>new Matrix4().fromArray(bind(i)))
    for(const p of g.meshes[node.mesh].primitives){
      assert((p.mode??4)===4)
      const a=p.attributes,idx=accessor(p.indices),pos=accessor(a.POSITION),old=geometry.indices.length
      geometry.append(pos.count,list(idx.count,k=>idx(k)[0]),k=>{
        const j=accessor(a.JOINTS_0)(k)
        return {position:pos(k),normal:accessor(a.NORMAL)(k),uv:accessor(a.TEXCOORD_0)(k),
          weights:accessor(a.WEIGHTS_0)(k),joints:j.map(v=>skin.joints[v]),inverse:j.map(v=>ib[v])}
      })
      if(old!==geometry.indices.length){
        const texture=g.materials[p.material].pbrMetallicRoughness.baseColorTexture.index
        const source=g.textures[texture].source
        assert(imageIndex==null||imageIndex===source,'book expects a shared texture')
        imageIndex=source
      }
    }
  }
  assert(imageIndex!=null,'no skinned book triangles')
  const image=g.images[imageIndex]
  assert(['image/png','image/jpeg'].includes(image.mimeType)&&image.bufferView!=null)
  const {createCanvas,loadImage}=require('@napi-rs/canvas')
  const decoded=await loadImage(view(image.bufferView))
  const canvas=createCanvas(decoded.width,decoded.height)
  canvas.getContext('2d').drawImage(decoded,0,0)
  const clip=g.animations.find(a=>/page|turn/i.test(a.name))??g.animations.find(a=>/spawn/i.test(a.name))
  assert(clip,'Expected a PageTurn or Spawn animation')
  let duration=0
  const channels=clip.channels.map(c=>{
    const s=clip.samplers[c.sampler],times=accessor(s.input),values=accessor(s.output)
    assert(['LINEAR','STEP'].includes(s.interpolation||'LINEAR')&&times.count===values.count)
    assert(['translation','scale','rotation'].includes(c.target.path))
    duration=Math.max(duration,times(times.count-1)[0])
    return {node:c.target.node,key:c.target.path,times,values,step:s.interpolation==='STEP'}
  })
  assert(duration>0&&duration<60)
  const base=g.nodes.map(node=>{
    if(node.matrix){
      const p=new Vector3(),q=new Quaternion(),s=new Vector3()
      new Matrix4().fromArray(node.matrix).decompose(p,q,s)
      return {translation:p.toArray(),rotation:q.toArray(),scale:s.toArray()}
    }
    return {translation:node.translation||[0,0,0],rotation:node.rotation||[0,0,0,1],scale:node.scale||[1,1,1]}
  })
  function pose(t){
    const nodes=base.map(v=>({...v}))
    for(const {node,key,times,values,step} of channels){
      let a=0,b=times.count-1
      while(b-a>1){const m=(a+b)>>1;if(times(m)[0]<=t)a=m;else b=m}
      const lo=times(a)[0],hi=times(b)[0]
      const f=t>=hi?1:step||t<=lo?0:(t-lo)/(hi-lo)
      const x=values(a),y=values(b)
      nodes[node][key]=key==='rotation'?new Quaternion(...x).slerp(new Quaternion(...y),f).toArray():x.map((v,i)=>v+(y[i]-v)*f)
    }
    return globals(parents,nodes.map(n=>trs(n.translation,n.rotation,n.scale)))
  }
  const start=/spawn/i.test(clip.name)?duration*.5:0,count=Math.max(1,Math.ceil(30*(duration-start)-1e-5))
  return {geometry,bones,socket,names,tex:texture(canvas),fps:count/(duration-start),
    rest:pose(duration),frames:list(count+1,i=>pose(start+i*(duration-start)/count))}
}

// Standalone, user-supplied SKN v4, SKL, TEX and ANM inputs.
function quat(b,p){
  const bits=b.readUIntLE(p,6),missing=Math.floor(bits/2**45)&3
  const q=[30,15,0].map(n=>(Math.floor(bits/2**n)%32768/32767-.5)*Math.SQRT2)
  q.splice(missing,0,Math.sqrt(Math.max(0,1-q.reduce((s,x)=>s+x*x,0))))
  return q
}
async function rawSource(){
  const skn=supplied(/\.skn$/i),skl=supplied(/\.skl$/i),tex=supplied(/\.tex$/i)
  const idle=supplied(/idle\.anm$/i),spawn=supplied(/spawn\.anm$/i)
  const {decode}=await import(pathToFileURL(path.resolve(dev,'texture.mjs')))
  assert.equal(h(skn,4),4)
  assert(h(skl,14)>0&&h(skl,14)<4096&&u(skl,16)<=4096)
  const joints=list(h(skl,14),i=>{
    const p=u(skl,20)+i*100,t=p+96+skl.readInt32LE(p+96)
    return {name:skl.toString('ascii',t,skl.indexOf(0,t)),parent:skl.readInt16LE(p+4),hash:u(skl,p+8),
      inverse:trs(vec(skl,p+56),vec(skl,p+80,4),vec(skl,p+68))}
  })
  const lut=list(u(skl,16),i=>h(skl,u(skl,28)+i*2))
  const names=joints.map(j=>j.name),parents=joints.map(j=>j.parent),{bones,socket}=roles(names)
  const geometry=buildGeometry(bones),p=12+80*u(skn,8)
  const count=u(skn,p+4),vertices=u(skn,p+8),stride=u(skn,p+12),ib=p+60,vb=ib+2*count
  assert(stride>=52&&count<=3000000&&vb+vertices*stride<=skn.length)
  geometry.append(vertices,list(count,i=>h(skn,ib+2*i)),i=>{
    const pos=vb+stride*i,ids=list(4,k=>lut[skn[pos+12+k]])
    return {position:vec(skn,pos),normal:vec(skn,pos+32),uv:vec(skn,pos+44,2),
      joints:ids,weights:vec(skn,pos+16,4),inverse:ids.map(j=>joints[j]?.inverse)}
  })
  // Only the open rest sample is needed from the compressed Idle track.
  assert.equal(idle.toString('ascii',0,8),'r3d2canm')
  const tracks=joints.map(()=>[null,null,null])
  for(let i=0;i<u(idle,28);i++){
    const k=12+u(idle,116)+10*i,index=h(idle,k+2)&16383,channel=h(idle,k+2)>>>14
    const j=joints.findIndex(v=>v.hash===u(idle,12+u(idle,124)+4*index))
    if(j<0||channel>2||tracks[j][channel])continue
    const off=channel===1?68:92
    tracks[j][channel]=channel===0?quat(idle,k+4):vec(idle,off).map((v,c)=>
      v+h(idle,k+4+2*c)/65535*(idle.readFloatLE(off+12+4*c)-v))
  }
  assert(tracks.every(a=>a.every(Boolean)),'incomplete Idle transforms')
  const rest=globals(parents,tracks.map(([q,t,s])=>trs(t,q,s)))
  const b=spawn
  assert.equal(b.toString('ascii',0,8),'r3d2anmd')
  assert.equal(u(b,8),5)
  const n=u(b,28),frames=u(b,32),fps=1/b.readFloatLE(36)
  assert(n<=4096&&frames>3&&frames<=1800&&fps>=1&&fps<=240)
  const hashes=list(n,i=>u(b,12+u(b,40)+4*i))
  const ids=joints.map(j=>hashes.indexOf(j.hash))
  assert(ids.every(i=>i>=0),'incomplete Spawn transforms')
  function pose(frame){
    return globals(parents,ids.map(i=>{
      const k=12+u(b,60)+6*(frame*n+i)
      const vector=c=>vec(b,12+u(b,52)+12*h(b,k+2*c))
      return trs(vector(0),quat(b,12+u(b,56)+6*h(b,k+4)),vector(1))
    }))
  }
  // Omit the deployment and pedestal animation, retain the page-turn interval.
  const first=Math.floor((frames-1)/2)
  return {geometry,bones,socket,names,tex:texture(decode(tex)),fps,rest,frames:list(frames-first,i=>pose(first+i))}
}

// SightWard Skin69 has a pedestal deployment. In a two-handed grip the
// covers must stay seated even during the first frames of the page flutter.
// Only this rig uses the following measurements, in units of spread width.
function fitSightWard(keys,vertices,names){
  const joints=new Set(names.map(n=>n?.toLowerCase()))
  if(!['c_holder','c_star','l_crunch','r_crunch','buffbone_cstm_element'].every(n=>joints.has(n)))return null
  const rest=keys.at(-1).transforms,axis=new Vector3(0,0,1)
  const leaves=[1,2].map(slot=>vertices.filter(v=>v.slot===slot))
  const points=(t,page)=>leaves[page-1].map(v=>v.p.clone()
    .multiply(new Vector3(...t.slice(7))).applyQuaternion(new Quaternion(...t.slice(3,7))))
  const angle=p=>Math.atan2(p.y,Math.abs(p.x))
  const seated=points(rest[1],1).filter(p=>Math.abs(p.x)>.35)
  assert(seated.length,'missing seated outer page edge')
  const stop=Math.min(...seated.map(angle))
  // The ward socket sits inside the torso when the stand is removed.
  // Reposition it above the far margin and retain all animated offsets.
  const socketOffset=[-.24,.11,.46],adjusted=[]
  const collapsed=[]
  const openScale=Math.abs(rest[1][7])
  for(const [frame,key] of keys.entries()){
    key.transforms[3]=rest[3]
    key.transforms[4]=rest[4]
    key.anchor=key.anchor.map((v,i)=>v+socketOffset[i])
    for(const page of [1,2]){
      const t=key.transforms[page]
      // At the end of Spawn a leaf scales to zero on just one axis.
      // Collapse the other two with it so interpolation cannot expose a
      // sliver of the hidden geometry through the underside of the spine.
      const small=Math.min(...t.slice(7).map(Math.abs))
      if(small<openScale*.02&&t.slice(7).some(x=>Math.abs(x)>small*2)){
        for(let k=7;k<10;k++)t[k]=Math.sign(t[k])*small
        collapsed.push({frame,page})
      }
      const edge=points(t,page).filter(p=>Math.abs(p.x)>.12)
      // Skip hidden (scaled down) and already raised leaves. Deployment
      // keys on the wrong side of the cover rotate around their own hinge.
      if(!edge.some(p=>p.y<0))continue
      const outer=edge.reduce((a,b)=>angle(a)<angle(b)?a:b)
      const correction=Math.sign(outer.x)*(stop-angle(outer))
      const q=new Quaternion(...t.slice(3,7)).premultiply(new Quaternion().setFromAxisAngle(axis,correction))
      t.splice(3,4,...q.normalize().toArray())
      adjusted.push({frame,page,degrees:correction*180/Math.PI})
    }
  }
  return {name:'SightWard_Skin69',covers:'settled',socketOffset,stopDegrees:stop*180/Math.PI,adjusted,collapsed}
}

// Express all movements relative to the spine. Fit the right/left axis
// through the covers. The fitted depth axis is the longest perpendicular
// spread of the cover vertices. The socket disambiguates which face is up.
function encode({geometry,bones,socket,names,tex,fps,rest,frames}){
  const {vertices,indices}=geometry
  const groups=bones.map((j,slot)=>vertices.filter(v=>v.slot===slot).map(v=>v.p.clone().applyMatrix4(rest[j])))
  assert(groups.every(group=>group.length>=3),'missing spine, covers or page triangles')
  assert(vertices.length<=65535&&indices.length<=600000&&frames.length>=2&&frames.length<=1800)
  const center=p=>new Box3().setFromPoints(p).getCenter(new Vector3())
  const left=center(groups[3]),right=center(groups[4]),x=left.clone().sub(right).normalize()
  const cover=groups[3].concat(groups[4]),origin=center(cover)
  const tangent=cover.map(p=>p.clone().sub(origin)).map(p=>p.addScaledVector(x,-p.dot(x)))
  let z=tangent.reduce((a,v)=>v.lengthSq()>a.lengthSq()?v:a).clone().normalize()
  for(let i=0;i<16;i++)z=tangent.reduce((s,v)=>s.addScaledVector(v,v.dot(z)),new Vector3()).normalize()
  const y=z.clone().cross(x).normalize()
  const light=new Vector3().setFromMatrixPosition(rest[socket]).sub(origin)
  if(y.dot(light)<0){y.negate();z.negate()}
  assert(y.length()>.99&&y.dot(light)>0,'cannot derive the page normal from the light socket')
  const axes=new Matrix4().makeBasis(x,y,z).transpose()
  const bounds=new Box3().setFromPoints(cover.map(p=>p.clone().applyMatrix4(axes)))
  const width=bounds.max.x-bounds.min.x
  assert(width>0)
  const centerOfSpread=bounds.getCenter(new Vector3())
  const base=new Matrix4().makeScale(1/width,1/width,1/width)
    .multiply(new Matrix4().makeTranslation(...centerOfSpread.negate().toArray())).multiply(axes).multiply(rest[bones[0]])
  const keys=frames.map(frame=>{
    const detached=base.clone().multiply(frame[bones[0]].clone().invert())
    const transforms=bones.map(j=>{
      const p=new Vector3(),q=new Quaternion(),s=new Vector3()
      detached.clone().multiply(frame[j]).decompose(p,q,s)
      return [...p,...q.normalize(),...s]
    })
    const anchor=new Vector3().setFromMatrixPosition(frame[socket]).applyMatrix4(detached)
    return {transforms,anchor:anchor.toArray()}
  })
  const turnAngles=()=>[1,2].map(slot=>{
    const rotations=keys.map(k=>new Quaternion(...k.transforms[slot].slice(3,7)))
    return Math.max(...rotations.map(q=>q.angleTo(rotations.at(-1))))*180/Math.PI
  })
  const originalAngles=turnAngles(),sourceSocket=keys.at(-1).anchor.slice()
  assert(originalAngles.every(v=>v>5),'the selected clip does not turn both pages')
  const fit=fitSightWard(keys,vertices,names)
  const fittedAngles=turnAngles()
  assert(fittedAngles.every(v=>v>5),'invalid fitted page range')
  const b=Buffer.alloc(32+36*vertices.length+indices.length*4+keys.length*212+tex.data.length)
  b.write('LXWB')
  let o=4
  function ui(x){b.writeUInt32LE(x,o);o+=4}
  function floats(a){for(const v of a){assert(Number.isFinite(Math.fround(v)));b.writeFloatLE(v,o);o+=4}}
  for(const v of [1,vertices.length,indices.length,keys.length,tex.width,tex.height])ui(v)
  floats([fps])
  for(const v of vertices){floats([...v.p,...v.n,...v.uv]);ui(v.slot)}
  for(const i of indices)ui(i)
  for(const k of keys){for(const t of k.transforms)floats(t);floats(k.anchor)}
  assert.equal(o+tex.data.length,b.length)
  tex.data.copy(b,o)
  return {data:b,audit:{sources,retained:bones.map(i=>names[i]),socket:names[socket],socketAtRest:sourceSocket,mountedSocket:keys.at(-1).anchor,fit,
    vertices:vertices.length,triangles:indices.length/3,excludedTriangles:geometry.removed,texture:[tex.width,tex.height],
    frames:keys.length,fps,turnAngles:fittedAngles,originalAngles,bytes:b.length,sha256:sha(b)}}
}
const glb=/\.glb$/i
const {data,audit}=encode(names.some(f=>glb.test(f))?await glbSource(supplied(glb)):await rawSource())
const output=path.join(root,'assets/runtime/lux-ward.bin'),record=path.join(root,'evidence/reading/book.json')
if(process.argv.includes('--verify')){
  assert.equal(sha(fs.readFileSync(output)),audit.sha256)
  assert.deepEqual(JSON.parse(fs.readFileSync(record,'utf8')),audit)
}else{
  fs.mkdirSync(path.dirname(record),{recursive:true})
  fs.writeFileSync(output+'.partial',data)
  fs.renameSync(output+'.partial',output)
  fs.writeFileSync(record,JSON.stringify(audit,null,2)+'\n')
}
console.log(JSON.stringify(audit,null,2))

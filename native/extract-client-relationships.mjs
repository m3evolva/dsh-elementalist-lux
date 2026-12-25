// Derive graph edges from *both* client archives, cross-check native offsets, then build LXAC.
// 'node native/extract-client-relationships.mjs --verify' never changes any runtime asset.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
const library='file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const {h64}=await createRequire(library)('xxhash-wasm')()
const clients={KR:['D:/Riot Games/League of Legends/Game/DATA/FINAL/Champions/Lux.wad.client','2607ea237ad1bc383510c794249e04c817830d6b8374dbc1177f2fcf993b73e2'],
  CN:['D:/WeGameApps/英雄联盟/Game/DATA/FINAL/Champions/Lux.wad.client','d470987a20d51a96e12af5387ddb1515265a8a039c773997398d71164a43a05a']}
const root=path.dirname(fileURLToPath(import.meta.url)),dir=path.join(root,'assets/runtime'),ev=path.join(root,'evidence')
const write=(file,value)=>fs.writeFileSync(path.join(ev,file),JSON.stringify(value,null,2)+'\n')
const sha=b=>createHash('sha256').update(b).digest('hex'),hash=o=>sha(JSON.stringify(o))
const hex=h=>h.toString(16).padStart(8,'0'), key=x=>hex(x.id), list=(n,f)=>Array.from({length:n},(_,i)=>f(i))
const count=a=>Object.fromEntries(Object.entries(Object.groupBy(a,x=>x)).map(([k,v])=>[k,v.length]))
const read=file=>fs.readFileSync(path.join(dir,file)),manifest=JSON.parse(read('manifest.json'))
const forms=Object.keys(manifest.forms),lib={}
for(const [region,[file,expected]] of Object.entries(clients)){
  process.env.LUX_WAD=file
  lib[region]=await import(library+'?'+region)
  assert.equal(sha(lib[region].wad),expected)
}
const id=s=>hex(lib.KR.fnv(s))
const dictionary=Object.fromEntries(('AnimationGraphData mClipDataMap mEventDataMap mName mStartFrame mEndFrame mEffectKey mBoneName mIsLoop mIsKillEvent mIsDetachable mAnimationResourceData mAnimationFilePath mAnimationName mMissileEffectKey mHitEffectKey mHideSubmeshList mClipName AtomicClipData SelectorClipData SequencerClipData ParticleEventData SoundEventData SubmeshVisibilityEventData primitive emitterName emitterPosition spawnShape texture birthColor VfxPrimitiveMesh VfxPrimitiveArbitraryQuad VfxPrimitiveRay VfxPrimitiveBeam VfxPrimitiveCameraTrail VfxPrimitiveArbitraryTrail VfxPrimitiveAttachedMesh mSubmeshesToDraw mMesh mBeam mTrail').split(' ').map(n=>[id(n),n]))
const fileMeta=(file,b)=>({file,sha256:sha(b),bytes:b.length})
const skinPath='DATA/Characters/Lux/Skins/Skin7.bin'
function open(region){
  const {entry,skin,props}=lib[region],base=skin.entries.find(x=>x.$==='9b67e9f6')
  const linked=skin.links.map(file=>({...fileMeta(file,entry(file)),...props(entry(file))}))
  const graphFile=linked.find(x=>x.file.toLowerCase().endsWith('/animations/skin7.bin'))
  const graph=graphFile.entries.find(x=>key(x)===base['426d89a3'].f5fb07c7)
  const lookup=skin.entries.find(x=>key(x)===base['62286e7e'])
  const all=new Map([...skin.entries,...linked.flatMap(x=>x.entries)].map(x=>[key(x),x]))
  const spells=linked.find(x=>x.file.toLowerCase().endsWith('/lux/lux.bin')).entries.filter(x=>x.$==='5e7e5a06')
  const gears=base['68f2b69c'].cb522723.map(h=>all.get(h))
  const clips=graph['45e122f8']
  assert.equal(graph.$,id('AnimationGraphData'))
  const raw={region,archive:clients[region][0],archiveSha256:clients[region][1],skin:fileMeta(skinPath,entry(skinPath)),
    linked:linked.map(({entries,links,...r})=>({...r,ids:entries.map(key),links})),skinRoot:base.id,
    rootGraph:base['426d89a3'],rootGear:base['68f2b69c'],rootResolver:base['62286e7e'],rootMounts:base['84186f3c'],
    lookup,gears,graph,spells:spells.map(x=>({id:key(x),name:x.e095d841,spell:Object.fromEntries(Object.entries(x['56d2be52']||{}).filter(([k])=>['fbd16fb5','8a3c40d8','7b9bef1b','0df767db','7675f624'].includes(k)))}))}
  write('raw-graph-'+region+'.json',raw)
  return {entry,skin,base,linked,graphFile,graph,lookup,all,spells,gears,clips,raw}
}
const kr=open('KR'),cn=open('CN')
function same(a,b,label){assert.equal(hash(a),hash(b),label);return a}
const both=(file)=>{const a=kr.entry(file),b=cn.entry(file);assert(a&&b&&a.equals(b),file);return a}
function pathRef(krFile,cnValue){
  assert(krFile===cnValue||h64(krFile.toLowerCase()).toString(16)===cnValue,'CN resource '+krFile+' '+cnValue)
  return krFile
}
same(kr.raw.rootGraph,cn.raw.rootGraph,'animation graph link')
same(kr.raw.rootResolver,cn.raw.rootResolver,'resolver link')
same(kr.raw.rootMounts,cn.raw.rootMounts,'root mounts')
assert.equal(kr.clips.length,cn.clips.length)
same(kr.lookup.d2f58721,cn.lookup.d2f58721,'main map')
same(kr.base['68f2b69c'],cn.base['68f2b69c'],'gear links')
const v=read('lux-vfx.bin'),u=(b,o)=>b.readUInt32LE(o),q=(b,o)=>Number(b.readBigUInt64LE(o)),floats=(b,o,n)=>list(n,i=>b.readFloatLE(o+4*i))
const str=(b,o)=>b.toString('utf8',o,b.indexOf(0,o))
const vo=i=>q(v,48+i*8),vs=p=>str(v,vo(9)+u(v,p))
const profiles={},fxById={},fxByIndex=[],nativeFx={}
for(let pi=0;pi<u(v,8);pi++){
  const off=vo(0)+pi*28,form=vs(off)
  const [start,n,ms,mn,bs,bn]=list(6,i=>u(v,off+4+4*i))
  const mounts=list(mn,i=>{let o=vo(3)+(ms+i)*8;return {index:ms+i,fx:vs(o),bone:vs(o+4)}})
  const aliases=list(bn,i=>{let o=vo(4)+(bs+i)*20;return {index:bs+i,key:vs(o),fxIndex:u(v,o+8)}})
  profiles[form]={pi,mounts,aliases}
  for(let i=start;i<start+n;i++){
    const p=vo(1)+i*12,fx={profile:form,name:vs(p),index:i,first:u(v,p+4),count:u(v,p+8)}
    nativeFx[form+'/'+fx.name]=fx
  }
}
const materials={dbaa7975:'Body',bf43dc01:'Collar_Leaves'},modelData={}
for(const gear of kr.gears){
  const g=gear['639b0013'],cg=cn.all.get(key(gear))['639b0013'],gfx=g['45ff5904']
  const skn=gfx.d6a00df6,skl=gfx.b14c976e,form=skn.split('/')[2].slice(3)||'Light'
  for(let k of ['d6a00df6','b14c976e','3c6468f4'])pathRef(gfx[k],cg['45ff5904'][k])
  for(let k of ['0e24cc07','5f8284a2','21b6167e'])same(g[k]??null,cg[k]??null,form+' '+k)
  const s=both(skn),a=both(skl),file=manifest.forms[form].file,b=read(file),o=i=>q(b,64+8*i),string=p=>str(b,o(12)+u(b,p))
  assert.equal(sha(b),manifest.forms[form].sha256)
  assert.equal(u(s,0),0x112233);assert.equal(s.readUInt16LE(4),4);assert.equal(u(a,4),0x22fd4fc3)
  const nodes=list(u(b,28),i=>({index:i,joint:b.readInt32LE(o(7)+i*52+4),parent:b.readInt32LE(o(7)+i*52),name:string(o(7)+i*52+48)}))
  const joints=list(a.readUInt16LE(14),i=>{
    const offset=u(a,20)+i*100,t=offset+96+a.readInt32LE(offset+96),name=str(a,t),node=nodes.find(n=>n.joint===i)
    const parent=a.readInt16LE(offset+4)
    assert.equal(node.name,name);assert.equal(a.readUInt16LE(offset+2),i)
    assert.equal(nodes[node.parent]?.joint??-1,parent)
    return {joint:i,name,parent,offset,nameOffset:t,sklHash:hex(u(a,offset+8)),fnv:id(name),node:node.index}
  })
  const lut=list(u(a,16),i=>a.readUInt16LE(u(a,28)+i*2))
  const n=u(s,8),h=12+80*n,indices=u(s,h+4),vertices=u(s,h+8),stride=u(s,h+12),ib=h+60,vb=ib+indices*2
  assert.equal(n,u(b,16));assert.equal(vertices,u(b,8));assert.equal(indices,u(b,12))
  const nativePrimitives=list(n,i=>{let p=o(0)+i*24;return {i,base:u(b,p),count:u(b,p+4),first:u(b,p+8),length:u(b,p+12),name:string(p+20),material:string(o(1)+4*u(b,p+16))}})
  const records=list(n,r=>{
    const offset=12+r*80,name=str(s,offset),materialHash=id(name)
    const [start,count,first,length]=list(4,i=>u(s,offset+64+4*i)),p=nativePrimitives.find(p=>p.material===name)
    assert(p&&p.count===count&&p.length===length,name)
    materials[materialHash]=name
    const weighted=new Set(),weights={minSum:Infinity,maxSum:0,nonZero:0,maxWeightError:0,verticesOverWeightTolerance:0}
    const rawIndices=list(length,i=>s.readUInt16LE(ib+2*(first+i))-start)
    const packed=list(length,i=>u(b,o(4)+4*(p.first+i)))
    assert(Math.min(...rawIndices)>=0&&Math.max(...rawIndices)<count&&Math.min(...packed)>=0&&Math.max(...packed)<count)
    const triangles=ii=>list(ii.length/3,i=>ii.slice(i*3,i*3+3).sort((x,y)=>x-y).join('/')).sort()
    // GLB optimization changes vertex/index order and quantizes attributes.
    // Fit the uniform scale from both point sets without using vertex order.
    const raw=[],gpu=[]
    const influences=(indices,w)=>{
      const out={}
      indices.forEach((j,i)=>{if(w[i]>0)out[j]=(out[j]||0)+w[i]})
      return out
    }
    let ss=0,gg=0
    for(let i=0;i<count;i++){
      const x=vb+(i+start)*stride,y=o(2)+(p.base+i)*32,z=o(3)+(p.base+i)*24
      const xyz=floats(s,x,3),dst=floats(b,y,3),w=floats(s,x+16,4)
      xyz[0]*=-1
      const js=list(4,k=>lut[s[x+12+k]])
      const sum=w.reduce((a,b)=>a+b,0)
      weights.minSum=Math.min(weights.minSum,sum);weights.maxSum=Math.max(weights.maxSum,sum)
      w.forEach((v,k)=>{assert(Number.isFinite(v)&&v>=0&&v<=1);if(v){assert(js[k]<joints.length);weighted.add(js[k]);weights.nonZero++}})
      raw.push({xyz,uv:floats(s,x+44,2),skin:influences(js,w)})
      gpu.push({xyz:dst,uv:floats(b,y+24,2),skin:influences(list(4,k=>b.readUInt16LE(z+k*2)),floats(b,z+8,4))})
      ss+=xyz.reduce((a,v)=>a+v*v,0);gg+=dst.reduce((a,v)=>a+v*v,0)
    }
    const scale=Math.sqrt(gg/ss),byY=gpu.map((g,i)=>i).sort((a,b)=>gpu[a].xyz[1]-gpu[b].xyz[1])
    let maxUvError=0,maxPositionError=0
    const maxDiff=(a,b)=>Math.max(...a.map((x,k)=>Math.abs(x-b[k])))
    const near=raw.map(({xyz,uv,skin})=>{
      const pt=xyz.map(x=>x*scale),candidates=[]
      for(const j of byY){
        const g=gpu[j],dy=g.xyz[1]-pt[1]
        if(dy<-.002)continue
        if(dy>.002)break
        const d=maxDiff(pt,g.xyz),du=maxDiff(uv,g.uv)
        if(d>.002||du>.002)continue
        const dw=Math.max(0,...Object.keys({...skin,...g.skin}).map(k=>Math.abs((skin[k]||0)-(g.skin[k]||0))))
        candidates.push({j,d,du,dw})
      }
      assert(candidates.length,form+' '+name+' unmatched vertex '+JSON.stringify({pt,uv}))
      candidates.sort((a,b)=>(a.d+a.du+a.dw)-(b.d+b.du+b.dw))
      const {d,du,dw}=candidates[0]
      weights.maxWeightError=Math.max(weights.maxWeightError,dw);if(dw>0.0001)weights.verticesOverWeightTolerance++
      maxUvError=Math.max(maxUvError,du);maxPositionError=Math.max(maxPositionError,d)
      return candidates.filter(c=>c.dw<0.0001&&c.d<0.0005&&c.du<0.0005).map(c=>c.j)
    })
    // A one-to-one triangle multiset comparison permits identical seam vertices.
    const available=new Map()
    for(const tri of triangles(packed))available.set(tri,(available.get(tri)||0)+1)
    let matchedTriangles=0
    for(let i=0;i<rawIndices.length;i+=3){
      search: for(const a of near[rawIndices[i]])for(const b of near[rawIndices[i+1]])for(const c of near[rawIndices[i+2]]){
        const tri=[a,b,c].sort((x,y)=>x-y).join('/')
        if(available.get(tri)>0){available.set(tri,available.get(tri)-1);matchedTriangles++;break search}
      }
    }
    const topologyMatches=matchedTriangles===length/3
    const rec={source:skn,offset,record:r,name,materialHash,start,count,first,length,native:p,exists:true,status:'confirmed',
      sha256:sha(s.subarray(offset,offset+80)),vertexSha256:sha(s.subarray(vb+start*stride,vb+(start+count)*stride)),
      indexSha256:sha(s.subarray(ib+first*2,ib+(first+length)*2)),weightedJoints:[...weighted].sort((a,b)=>a-b),weights,
      comparison:{rawIndexRange:[Math.min(...rawIndices)+start,Math.max(...rawIndices)+start],packedLocalRange:[Math.min(...packed),Math.max(...packed)],
        matchedTriangles,gpuRange:[p.base+Math.min(...packed),p.base+Math.max(...packed)],topologyMatches,scaleAfterMirrorX:scale,maxPositionError,maxUvError}}
    if(!topologyMatches||weights.verticesOverWeightTolerance||maxPositionError>5e-4||maxUvError>5e-4)throw Error("geometry deviation "+name)
    return rec
  })
  const clips=list(u(b,32),i=>{const p=o(8)+28*i;return {index:i,name:string(p),duration:b.readFloatLE(p+4),generatedMarkers:list(u(b,p+24),j=>string(o(11)+8*(u(b,p+20)+j)+4))}})
  modelData[form]={source:'KR+CN Skin7/68f2b69c/cb522723 -> 27dd6361/639b0013/45ff5904',gear:key(gear),slot:kr.gears.indexOf(gear),status:'confirmed',
    skn:{...fileMeta(skn,s),vertices,indices,stride,vb,ib,records},skl:{...fileMeta(skl,a),tableOffset:u(a,20),influenceOffset:u(a,28),lut,joints},
    native:fileMeta(file,b),clips}
}
write('raw-model-materials.json',{clients,format:'SKN v4, table 12+80*i, name[64], u32 start/count/first/length. Vertex influence bytes +12, weights +16. SKL joint table +20, LUT +28. Same file SHA256 asserted for KR and CN.',models:modelData})


const primitiveCounts={},primitiveDifferences=[],scb={},targets=[],emitterRows=[]
for(const x of lib.KR.systems){
  const h=key(x),y=cn.all.get(h),source=x.e7638138
  assert.equal(h,id(source));assert.equal(source,y.e7638138)
  const profile=source.match(/Gear\/Lux(\w+)\//)?.[1]||'Light',name=x.ecf1c6bc.replace(/^Lux_Skin07_/i,'').toLowerCase()
  const fx=nativeFx[profile+'/'+name]
  assert(fx&&!fxByIndex[fx.index]&&y.ecf1c6bc===x.ecf1c6bc,source)
  fxById[h]=fxByIndex[fx.index]={...fx,id:h,source,status:'confirmed'}
  const raw=x['868eb76a']||[],rawCN=y['868eb76a']||[]
  assert.equal(raw.length,rawCN.length);let j=0
  for(const [slot,e] of raw.entries()){
    const ce=rawCN[slot]
    if(!e){assert(!ce);continue}
    const i=fx.first+j++,o=vo(2)+200*i,p=e['007b14f6'],c=ce['007b14f6'],type=p?.$||'absent'
    const en=e['3d25b8ce']||''
    assert.equal(en,ce['3d25b8ce']||'');assert.equal(p?.$,c?.$)
    if(en)assert.equal(vs(o),en)
    const m=p?.['0d89732d'],cm=c?.['0d89732d']
    const t=same(m?.db63db58||[],cm?.db63db58||[],'skin targets')
    same(m?.b1a2e185||[],cm?.b1a2e185||[],'secondary mesh hashes')
    for(const [region,file] of [['KR',m?.d467e8c0],['CN',cm?.d467e8c0]])if(file){
      const b=lib[region].entry(file);assert(b,file)
      scb[region+'/'+file]??={...fileMeta(file,b),region,magic:b.toString('ascii',0,8),vertices:u(b,140),faces:u(b,144),emitters:[]}
      scb[region+'/'+file].emitters.push(i)
    }
    if(hash(p??null)!==hash(c??null))primitiveDifferences.push({i,type,kr:p,cn:c})
    const trail=p?.['5e661fd4'],klass=primitiveCounts[type]??={name:dictionary[type]||null,count:0,nativeKind:{},primitiveFields:{},emitterFields:{},positions:0,modeInferred:0}
    klass.count++;const kind=['sprite','ground','mesh','trail','beam','skin'][u(v,o+12)]
    klass.nativeKind[kind]=(klass.nativeKind[kind]||0)+1
    for(const [obj,dst] of [[p||{},klass.primitiveFields],[e,klass.emitterFields]])for(const k of Object.keys(obj))dst[k]=(dst[k]||0)+1
    if(trail&&trail.ac59cf4b===undefined)klass.modeInferred++
    const position=same(e['563d4a22']??null,ce['563d4a22']??null,'emitterPosition')
    if(position)klass.positions++
    const loc=floats(v,o+84,3)
    const value=obj=>Array.isArray(obj)?obj:obj?.b4b427aa??obj?.bc037de7?.['34474c3b']?.[0]
    const spawn=value(e['3bf0b4ed']?.e5f268dd)
    const expected=list(3,k=>(value(position)?.[k]||0)+(spawn?.[k]||0))
    const error=Math.max(...loc.map((x,k)=>Math.abs(x-expected[k])))
    const texture=e['3c6468f4'],alpha=value(e[id('birthColor')])?.[3]
    const inert=!texture?'missing texture':alpha===0?'zero alpha':null
    assert.equal(Boolean(inert),v.readInt32LE(o+4)<0||v.readFloatLE(o+68)<=0.0001,'inert '+i)
    assert.equal(!!texture,!!ce['3c6468f4']);assert.equal(alpha,value(ce[id('birthColor')])?.[3])
    assert(error<=1e-4,'emitter location mismatch '+i)
    const rec={i,system:h,slot,local:j-1,name:en,primitive:p??null,kind,inert,texture,alpha,position,spawn,loc,error,
      source:'KR+CN Skin7/'+h+'/868eb76a/'+slot,status:'confirmed',layoutStatus:'approximate'}
    emitterRows[i]=rec
    if(kind==='skin'){
      const names=list(u(v,o+192),k=>hex(u(v,vo(10)+4*(u(v,o+188)+k))))
      assert.deepEqual(names,t)
      const match=hash=>{let r=modelData[profile].skn.records.find(r=>r.materialHash===hash)
        return {hash,name:materials[hash]||null,record:r?.record??null,exists:!!r,status:r?'confirmed':'absent'}}
      targets.push({i,profile,name,source:rec.source+'/007b14f6/0d89732d',draw:t.map(match),secondary:(m?.b1a2e185||[]).map(match),runtimeDrawHashes:names,
        status:t.length?(t.some(h=>match(h).exists)?'confirmed':'absent'):'approximate'})
    }
  }
  assert.equal(j,fx.count)
}
assert.equal(emitterRows.filter(Boolean).length,2941)
const primitiveSummary={counts:primitiveCounts,rawDeltas:count(primitiveDifferences.map(x=>x.type)),
  targets:count(targets.map(x=>x.status)),maxLocationError:Math.max(...emitterRows.map(e=>e.error)),
  inert:count(emitterRows.filter(x=>x.inert).map(x=>x.inert)),positionsByKind:count(emitterRows.filter(e=>e.position).map(e=>e.kind))}
write('raw-vfx-primitives.json',{clients,dictionary,summary:primitiveSummary,primitiveDifferences,scb,targets,emitters:emitterRows})
console.log('primitive audit',JSON.stringify({...primitiveSummary,counts:undefined}))


// Clip IDs are FNV keys in the linked graph. Several actions share one .anm.
// Retain separate tracks, including graph phases with no direct GLB name.
const labels=[...modelData.Light.clips.map(x=>x.name),'Dance','Recall','Run','Run_Homeguard','Turn','Recall_Exit',
  ...forms.flatMap(f=>['Death_','Transform_Start_','Transform_End_','Recall_Exit_','Recall_Winddown_'].map(prefix=>prefix+f))]
const actions=[],tracks=[],eventRows=[],mountRows=[],matrix={},resources={}
for(const [h,c] of kr.clips){
  const cc=new Map(cn.clips).get(h)
  assert.equal(c.$,cc.$);same(c.f598463e||[],cc.f598463e||[],h+' events')
  const name=labels.find(n=>id(n)===h)||null
  const source='KR+CN Animations/Skin7.bin/954b1eb2/45e122f8/'+h
  const a={hash:h,name,source,status:'confirmed',type:dictionary[c.$]||c.$,events:c.f598463e||[]}
  actions.push(a)
  if(!c.b49f754e){
    const refs=z=>z['078cafd9']||z['512c9525']?.map(x=>x.ca2b847d)||z['2ec3ba66']?.map(x=>x.ca2b847d)||[]
    a.phases=same(refs(c),refs(cc),h+' phases')
    assert(a.phases.every(k=>new Map(kr.clips).has(k)))
    continue
  }
  const ref=cc.b49f754e['0329f1d7'],file=pathRef(c.b49f754e['0329f1d7'],ref),b=both(file)
  const magic=b.toString('ascii',0,8),compressed=magic==='r3d2canm'
  assert.equal(u(b,8),compressed?1:5)
  const tracks=u(b,compressed?24:28),dt=compressed?1/b.readFloatLE(40):b.readFloatLE(36)
  const duration=compressed?b.readFloatLE(36):(u(b,32)-1)*dt,offset=u(b,compressed?124:40)+12
  resources[file]??={...fileMeta(file,b),cnRef:ref,magic,tracks,dt,duration,offset,hashes:list(tracks,i=>hex(u(b,offset+i*4)))}
  a.file=file
  a.fps=Math.round(1/dt)
  assert.equal(a.fps,30)
}
const main=new Map(kr.lookup.d2f58721)
const spells=kr.raw.spells.map(s=>{
  const fields=['fbd16fb5','8a3c40d8','7b9bef1b'],data=cn.raw.spells.find(x=>x.id===s.id)?.spell||{}
  const sameId=cn.raw.spells.find(x=>x.id===s.id)
  if(sameId){
    for(let k of fields)assert.equal(data[k],s.spell[k])
    assert.equal(data['0df767db']?.fdfac367?.b886d871,s.spell['0df767db']?.fdfac367?.b886d871)
    assert.equal(data['7675f624'],s.spell['7675f624'])
  }
  const animation=s.spell.fbd16fb5
  return {source:(sameId?'KR+CN':'KR')+' Lux.bin/'+s.id+'/56d2be52',status:'confirmed',name:s.name,animation,action:animation?id(animation):null,
    animationStatus:animation&&actions.some(a=>a.hash===id(animation))?'confirmed':'absent',
    effects:fields.slice(1).filter(k=>s.spell[k]).map(k=>({field:k,role:dictionary[k],effectKey:s.spell[k],status:'confirmed'})),
    startBone:s.spell['0df767db']?.fdfac367?.b886d871,otherBone:s.spell['7675f624'],timing:'absent'}
})
const kindMap={'0542d41d':1,'9c566034':2,bcf56e70:3}
const jointFor=(model,h)=>model.skl.joints.find(j=>j.fnv===h)
for(const form of forms){
  const model=modelData[form],g=kr.all.get(model.gear)['639b0013'],p=profiles[form]
  const override=new Map(g['5f8284a2']?.d2f58721||[]),resolved=new Map([...main,...override])
  const bindings={}
  for(const [k,h] of resolved){
    const fx=fxById[h],base=fxById[main.get(k)],alias=base&&p.aliases.find(v=>v.key===base.name)
    const raw=kr.all.get(h),foreign=kr.linked.find(l=>l.entries.some(x=>key(x)===h))
    if(alias)assert.equal(alias.fxIndex,fx?.index,form+'/'+k)
    bindings[k]={source:'KR+CN Skin7/'+(override.has(k)?model.gear+'/639b0013/5f8284a2':'c5115775')+'/d2f58721/'+k,
      base:main.get(k),override:override.has(k),id:h,status:raw?'confirmed':'absent',alias:alias?.key,aliasIndex:alias?.index,
      fx:fx?.index??null,linkedFile:foreign?.file,linkedSystem:foreign?raw.e7638138:undefined,runtime:fx?'confirmed':'absent'}
  }
  assert.equal(Object.values(bindings).filter(x=>x.alias!==undefined).length,p.aliases.length)
  const mounts=g['0e24cc07'].map((row,i)=>{
    const k=row['9b0300f3'],bone=row['1ecb978c'],j=jointFor(model,id(bone)),fx=fxById[resolved.get(k)],m=p.mounts[i]
    assert(j&&fx&&m.fx===fx.name&&m.bone===bone,form+' mount '+i)
    mountRows.push([p.pi,m.index,fx.index,j.node])
    return {source:'KR+CN Skin7/'+model.gear+'/639b0013/0e24cc07/'+i,key:k,bone,joint:j.joint,node:j.node,
      index:m.index,fx:fx.index,status:'confirmed',caseFolded:bone!==j.name}
  })
  const atomic=actions.filter(a=>a.file)
  const phaseRows=actions.map(a=>{
    const common={hash:a.hash,type:a.type,name:a.name,nameStatus:a.name?'inferred':'absent',source:a.source,status:'confirmed'}
    if(!a.file)return {...common,phases:a.phases,
      selection:['5a81bdb0','90563b89','f815289c'].includes(a.hash)?'approximate':'absent',
      implementation:['5a81bdb0','90563b89','f815289c'].includes(a.hash)?'stdin action sequencer':'raw selector only'}
    const resource=resources[a.file]
    const exact=model.clips.find(x=>id(x.name)===a.hash&&Math.abs(x.duration-resource.duration)<.001)
    const fileClip=model.clips.find(x=>x.name.toLowerCase()===path.basename(a.file).toLowerCase())
    const sharedClip=model.clips.find(x=>atomic.some(other=>other.file===a.file&&id(x.name)===other.hash)&&Math.abs(x.duration-resource.duration)<.001)
    const clip=exact||fileClip||sharedClip
    assert(clip&&Math.abs(clip.duration-resource.duration)<0.001,form+' '+a.file)
    const siblings=atomic.filter(x=>x.file===a.file)
    const isDefault=!!exact||!!fileClip&&siblings.length===1
    const joints=new Set(model.skl.joints.map(x=>x.sklHash))
    const trackMatches=resource.hashes.filter(x=>joints.has(x)).length
    assert(trackMatches>=100)
    const first=eventRows.length
    const events=a.events.map(([event,r])=>{
      const k=r.f6386280,bone=r['60645d6a']?.[0]?.eb880965,j=jointFor(model,bone)
      const start=r['250cfbe1'],end=r.b725173e,binding=bindings[k],fx=binding?.fx
      const type=kindMap[r.$],hide=r.bb41a45b||[]
      assert(type&&(!k||binding)&&(!r['60645d6a']||r['60645d6a'].length===1))
      const mask=model.skn.records.reduce((n,x)=>hide.includes(x.materialHash)?n|(1<<x.native.i):n,0)
  // BaseEventData booleans omit their default true value from the BIN. Only
  // an explicit zero is false; writing absent as false made the LXAC flags
  // disagree with the client and prevented sound loop/kill semantics.
  const kill=(r['72a03ff8']??1)!==0,loop=(r.d91e32ee??1)!==0
  const flags=(r['41f9b163']?1:0)|(kill?2:0)|(loop?4:0)
      eventRows.push([parseInt(event,16),type,start??-1,end??-1,fx??-1,j?.node??-1,parseInt(k||'0',16),parseInt(bone||'0',16),mask,flags])
      return {event,source:a.source+'/f598463e/'+event,type:dictionary[r.$],status:'confirmed',startFrame:start??null,endFrame:end??null,
        startSeconds:(start??0)/a.fps,startStatus:start==null?'inferred':'confirmed',endSeconds:end==null?null:end/a.fps,endStatus:end==null?'absent':'confirmed',
        detachable:r['41f9b163'],kill:r['72a03ff8'],loop:r.d91e32ee,sound:r['9d477e74'],
        intervalStatus:((start??0)>=end||start==null||end==null)?'approximate':'inferred',
        key:k,fx:fx??null,fxStatus:k?binding.runtime:undefined,bone,boneStatus:k?(j?'confirmed':'absent'):undefined,node:j?.node,joint:j?.joint,jointName:j?.name,
        attachment:k?j?'joint':'model origin (approximate)':undefined,hide,mask,hideStatus:hide.length?(mask?'confirmed':'absent'):undefined,
        runtime:type===2?'metadata only':type===1?fx==null?'absent':'approximate':mask?'confirmed':'absent'}
    })
    tracks.push([p.pi,clip.index,parseInt(a.hash,16),Number(isDefault),first,eventRows.length-first,a.fps])
    return {...common,anm:a.file,clip:clip.index,clipName:clip.name,clipStatus:exact?'confirmed':'inferred',trackMatches,
      reason:exact?'graph key + ANM duration and skeleton':fileClip?'resource filename + ANM duration and skeleton':'shared graph resource + duration and skeleton',defaultForClip:isDefault,
      particleTrack:events.some(e=>e.key)?'confirmed':'absent',events}
  })
  const clips=model.clips.map(c=>{
    const candidates=phaseRows.filter(x=>x.clip===c.index).map(x=>x.hash)
    const direct=phaseRows.find(x=>x.clip===c.index&&x.defaultForClip)
    return {...c,source:model.native.file+'/clips/'+c.index,candidates,defaultAction:direct?.hash??null,status:direct?.clipStatus||(candidates.length?'inferred':'absent')}
  })
  matrix[form]={source:model.source,status:'confirmed',gear:model.gear,profile:p.pi,skn:model.skn.file,skl:model.skl.file,
    materials:model.skn.records.map(({source,record,name,materialHash,native,exists,status,count,length})=>({source,record,name,materialHash,native,exists,status,count,length})),
    joints:model.skl.joints.length,jointSource:'raw-model-materials.json#/models/'+form+'/skl/joints',
    gearMaterialList:(g['21b6167e']||[]).map(h=>({source:'KR+CN Skin7/'+model.gear+'/639b0013/21b6167e',hash:h,status:model.skn.records.some(r=>r.materialHash===h)?'confirmed':'absent'})),
    targets:targets.filter(x=>x.profile===form),mounts,bindings,clips,actions:phaseRows,
    spells:spells.map(s=>({...s,effects:s.effects.map(e=>({...e,source:s.source+'/'+e.field,fx:bindings[e.effectKey]?.fx??null,fxStatus:bindings[e.effectKey]?.runtime||'absent'})),
      startJoint:s.startBone?jointFor(model,id(s.startBone))?.joint??null:undefined,otherJoint:s.otherBone?jointFor(model,id(s.otherBone))?.joint??null:undefined}))}
}
// Resolve each explicit draw mask on every form that can select the system.
  // A shared system's owning profile and its consumer may have different materials.
for(const [form,f] of Object.entries(matrix)){
  const slots=new Set(Object.values(f.bindings).flatMap(x=>x.fx==null?[]:[fxByIndex[x.fx].id]))
  f.resolvedSkinTargets=targets.filter(t=>slots.has(emitterRows[t.i].system)).map(t=>{
    const system=fxById[emitterRows[t.i].system], draw=t.draw.map(({hash,name})=>{
      const hit=f.materials.find(r=>r.materialHash===hash)
      return {hash,name,record:hit?.record??null,exists:!!hit,status:hit?'confirmed':'absent'}
    })
    return {i:t.i,source:t.source+'/db63db58',fx:system.index,profile:system.profile,skn:f.skn,draw,
      status:!draw.length?'approximate':draw.some(x=>x.exists)?'confirmed':'absent'}
  })
}
const packed=rows=>{const buf=Buffer.alloc(rows.flat().length*4);let offset=0
  for(const row of rows)for(const value of row){assert(Number.isInteger(value));buf.writeUInt32LE(value>>>0,offset);offset+=4}
  return buf}
const blob=Buffer.concat([Buffer.from('LXAC'),packed([[1,tracks.length,eventRows.length,mountRows.length],...tracks,...eventRows,...mountRows])])
const file='lux-actions.bin',meta={...fileMeta(file,blob),atomicTracks:tracks.length,eventRows:eventRows.length,mounts:mountRows.length,source:'native/extract-client-relationships.mjs'}
if(process.argv.includes('--verify')){
  assert(read(file).equals(blob));assert.deepEqual(manifest.actions,meta)
}else{
  fs.writeFileSync(path.join(dir,file),blob);manifest.actions=meta;fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n')
}
const allPhases=Object.values(matrix).flatMap(x=>x.actions)
const particles=allPhases.flatMap(x=>x.events||[]).filter(e=>e.key)
const summary={forms:forms.length,materials:Object.values(modelData).flatMap(x=>x.skn.records).length,joints:Object.values(modelData).reduce((n,x)=>n+x.skl.joints.length,0),
  actions:actions.length,uniqueAnm:Object.keys(resources).length,eventTypes:count(actions.flatMap(x=>x.events.map(([,r])=>dictionary[r.$]))),
  ...meta,perFormBindings:count(Object.values(matrix.Light.bindings).map(x=>x.alias?'alias':x.linkedFile?'linked':x.fx!=null?'direct':'null')),
  aliasChecks:Object.values(profiles).reduce((n,p)=>n+p.aliases.length,0),particleResolutions:count(particles.map(x=>x.fxStatus)),
  resolvedBones:count(particles.filter(x=>x.fx!=null).map(x=>x.bone||'omitted')),clipMatches:count(allPhases.filter(x=>x.anm).map(x=>x.clipStatus)),
  activationDefaults:count(Object.values(matrix).flatMap(f=>f.clips.map(x=>x.defaultAction?'graph':'ambiguous'))),caseFoldedMounts:Object.values(matrix).flatMap(x=>x.mounts).filter(m=>m.caseFolded).length}
const output={schema:2,clients,dictionary,summary,cnOnlySpells:cn.raw.spells.filter(x=>!kr.raw.spells.some(r=>x.id===r.id)),resources,systems:fxByIndex,forms:matrix,
  evidence:{models:'raw-model-materials.json',raw:['raw-graph-KR.json','raw-graph-CN.json'],primitives:'raw-vfx-primitives.json',shared:['shared-particles-KR.json','shared-particles-CN.json']},
  scope:'fx is the global systems array index. Null means no resolved runtime system. Absent is scoped to the specified record. A profile test does not prove the effect was triggered in gameplay. Raw events belong to graph actions even when several actions share one resource. No clip timing is inferred from missile and hit keys.'}
// Keep runtime results only if the complete graph and source records still agree.
const dest=path.join(ev,'relationship-matrix.json')
if(process.argv.includes('--verify')){
  const {runtime,...previous}=JSON.parse(fs.readFileSync(dest))
  assert(hash(previous)===hash(output),'Evidence differs. Regenerate relationships and verify the runtime join.')
}else write('relationship-matrix.json',output)
console.log(summary)

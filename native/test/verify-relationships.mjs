// Join selftests by native profile + identifier, not the order the CLI ran forms.
// Require the same runtime image and packs from the beginning to the end of the run.
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../../',import.meta.url)))
const ev='native/evidence/',nv=ev+'runtime/',amd=ev+'runtime-amd/',assets='native/assets/runtime/'
const backup='native/baseline-45a78594/',base=backup+'evidence/runtime/'
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))
const write=(file,v)=>fs.writeFileSync(file,JSON.stringify(v,null,2)+'\n')
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const pair=(file,item)=>{
  assert.equal(sha(file),item.sha256,file)
  if(item.bytes!=null)assert.equal(fs.statSync(file).size,item.bytes,file)
}
const info=read(nv+'build-info.json'),old=read(base+'build-info.json'),manifest=read(assets+'manifest.json')
const runs=read(nv+'acceptance-runs.json'),m=read(ev+'relationship-matrix.json')
const raw=read(ev+'raw-vfx-primitives.json'),model=read(ev+'raw-model-materials.json')
const verifyFiles=(b,previous)=>{
  const local=f=>{
    const copy=backup+f.replace(/^native\//,'')
    return previous&&fs.existsSync(copy)?copy:f
  }
  const entries=new Map()
  for(const item of [...b.sources,...Object.values(b).filter(i=>i?.path&&i.sha256)])entries.set(item.path,item)
  for(const item of b.assets)entries.set(assets+item.name,item)
  for(const [file,item] of entries)pair(local(file),item)
  return entries.size
}
assert.equal(old.runtimeExe.sha256,'45a78594e07afdbd68cc17f0540877a638de4b60dc0936e13dad6d3a0c4621a9')
assert.equal(old.runtimeExe.bytes,758272)
const priorFiles=verifyFiles(old,true),currentFiles=verifyFiles(info,false)
for(const [region,[file,h]] of Object.entries(m.clients)){
  assert.equal(sha(file),h)
  assert.equal(read(ev+'shared-particles-'+region+'.json').luxSha256,h)
  assert.equal(read(ev+'raw-graph-'+region+'.json').archiveSha256,h)
}
const emission=read(ev+'client-emission.json')
pair('native/'+emission.file,emission)
assert.equal(emission.vfxSha256,sha(assets+'lux-vfx.bin'))
assert.equal(emission.links.length,emission.stats.edges)
assert.equal(info.emission.sha256,emission.sha256)
const packs=[...Object.values(manifest).filter(i=>i.file),...Object.values(manifest.forms)]
for(const p of packs)pair(assets+p.file,p)
assert.equal(info.assetSummary.manifest.sha256,sha(assets+'manifest.json'))
assert.deepEqual(info.assetSummary.actions,manifest.actions)
for(const [form,f] of Object.entries(manifest.forms)){
  assert.equal(sha('models/'+form+'.glb'),f.sourceGlbSha256)
  assert.equal(sha(assets+'lux-'+form.toLowerCase()+'-texture.rgba'),f.textureRgbaSha256)
  assert.equal(model.models[form].native.sha256,f.sha256)
}
const inputs={effectData:'src/effect-data.json',motionData:'src/motion-data.json',persistentProbability:'src/persistent-probability-data.json'}
for(const [name,h] of Object.entries(manifest.source)){
  const id=name.replace(/Sha256$/,'')
  const file=inputs[id]||'native/assets/client-extra/'+id.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+'.json'
  assert.equal(sha(file),h,file)
}
const identity=Object.fromEntries([[info.runtimeExe.path,info.runtimeExe.sha256],...info.assets.map(a=>[assets+a.name,a.sha256])])
assert.deepEqual(runs.identity,identity)
const reading=read(ev+'reading/reading-tests.json'),preview=read(ev+'reading/preview.json')
const removed=read(ev+'reading/retired-props.json')
assert(removed.passed&&removed.sourceModels===10&&removed.clipCount===650)
for(const f of removed.absent)assert(!fs.existsSync(f),f)
for(const [f,hash] of Object.entries(removed.rebuiltBundles))assert.equal(sha(f),hash)
assert.equal(reading.runtime,info.runtimeExe.sha256)
assert.equal(reading.installed,identity[assets+'lux-ward.bin']??null)
assert(reading.passed&&reading.forms.length===10&&reading.window.wardForms===10)
for(const row of reading.forms){
  assert.equal(row.ward,'ward_'+row.form.toLowerCase())
  assert(row.wardDraws>0&&row.delta.pixels>30&&row.gripError<.003)
}
assert(preview.passed&&preview.directComposite&&preview.snapshotReadbacks===0&&preview.wardForms===10)
assert(preview.readingFrames>0&&preview.readingFrames===preview.orbFrames&&preview.clip==='Idle1')
assert.equal(preview.bookFrames,reading.installed?preview.readingFrames:0)
if(reading.installed){
  assert(reading.installedTurns.some(x=>x.pixels>60))
  const book=read(ev+'reading/book.json')
  assert.equal(book.sha256,reading.installed)
  for(const [file,record] of Object.entries(book.sources))pair('native/inputs/ward/'+file,record)
  if(book.fit?.name==='SightWard_Skin69'){
    assert.equal(book.triangles,206)
    assert.equal(book.excludedTriangles,628)
    assert(reading.clearance.minGap>0&&reading.clearance.poses>=book.frames*16)
    assert.equal(reading.installedLoop.length,2)
    for(const t of reading.installedLoop)assert(t.loop.pixels===0&&t.change.pixels>60)
    const cycles=read(ev+'reading/cycles.json'),host=read(ev+'reading/host.json')
    for(const audit of [cycles,host]){
      assert(audit.passed&&audit.installed===reading.installed&&audit.runtime===reading.runtime)
    }
    assert(host.window.clip==='Idle1'&&host.window.wardForms===2&&host.window.bookFrames>0)
    assert.deepEqual(cycles.forms.map(f=>f.form),reading.forms.map(f=>f.form))
    for(const seq of cycles.forms){
      assert(seq.frames>0&&seq.contacts===seq.frames&&seq.bookFrames===seq.frames&&seq.orbFrames===seq.frames)
      assert(seq.maxContactError<.003&&seq.maxGripError<.003)
      pair(ev+'reading/'+seq.file,seq)
    }
  }
}else console.warn('Book input pending. Native page playback was tested with isolated fixtures only.')
const gallery=ev+'rebuild/'
const movie=read(gallery+'motion.json'),captures=read(gallery+'captures.json')
assert.equal(movie.runtime,info.runtimeExe.sha256)
assert.equal(captures.exe.current,movie.runtime)
assert.equal(captures.emission,info.emission.sha256)
for(const seq of movie.sequences){
  pair(gallery+seq.file,seq)
  assert(seq.frames>60&&seq.fps===40&&seq.backend==='d3d12'&&seq.dxr)
  if(seq.clip.startsWith('Spell'))assert(seq.spellFrames>=seq.frames*.75)
  assert(seq.angry?Math.abs(seq.peakZoom-1.5)<.001:seq.peakZoom===1)
}
const files=new Set(movie.sequences.map(s=>s.file))
for(const file of ['Light-flow','Light-idle','Dark-idle','Dark-run','Light-W','Fire-W','Dark-R','Water-R','Storm-Angry-R','Storm-W','Storm-R'])
  assert(files.has(file+'.webp'),file)
for(const frame of captures.frames){
  pair(gallery+frame.file,frame)
  assert(frame.result.backend==='d3d12'&&frame.result.stats.dxrDispatched)
}
const image=id=>captures.frames.find(f=>f.file===id+'.png')
assert.equal(image('storm-charge').result.cameraZoom,1.5)
assert.equal(image('storm-recover').result.cameraZoom,1)
assert.equal(image('storm-close').result.cameraZoom,1.5)
assert.notEqual(image('storm-regular').sha256,image('storm-clean').sha256)
const standingPixels=640/(2*Math.tan(17.5*Math.PI/180)*Math.hypot(3.75,.55))
for(const id of ['fire','light-dark','storm']){
  const w=read(gallery+id+'-preview.json')
  assert(w.passed&&w.snapshotReadbacks===0&&w.spellFrames>0&&w.directComposite&&w.framesRendered===w.framesPresented)
  assert(w.finalZoom===1&&w.zoomPercent===100)
  if(id!=='fire')assert(w.angryFrames>90&&Math.abs(w.angryPixelsPerUnit-standingPixels*w.peakZoom)<.1)
  if(id==='storm')assert(w.angryFrames>270&&w.peakZoom===1.875)
}
const docs=new Map()
for(const run of runs.runs){
  const {file,code}=run
  assert.equal(code,0,file);pair(file,run)
  const j=read(file)
  assert(j.adapter.toLowerCase().includes(run.gpu))
  assert(j.passed||j.mode==='capture'&&j.capture.litPixels>0,file)
  assert(!docs.has(file));docs.set(file,j)
}
const exclusions=runs.skipped||[]
assert(exclusions.length<=1)
for(const gpu of [nv,amd]){
  const p=docs.get(gpu+'runtime-parity-selftest.json')
  assert(p.forms===10&&p.staffOrbForms===4&&p.staffOrbHits===128&&p.staffTipHits===160)
  assert(p.staffTipMaxGap<.003&&p.staffOrbMinDot>.995)
  assert(p.fireGuideHits===12&&p.darkGuideHits===(reading.installed?84:72)&&p.stormChecks===2)
  assert(p.zoomChecks===(reading.installed?480:440)&&p.libraryLenses>0&&p.maxLensError<.003)
  assert(p.freeOrbSamples===60&&p.maxOrbGap<.0001&&p.softGlowPixels>0)
  assert(p.lightPrismSweeps===8&&p.lightPrismPixels.length===3&&p.lightPrismPixels.every(n=>n>0))
  assert(p.viewerThrows===10&&p.shieldSpheres===20&&p.angryCasts===10)
  assert(p.releaseLocks===30&&p.releaseMaxGap<.0001&&p.heatMasks===20&&p.heatPixels>0&&p.heatMaxRGB===0)
  assert.deepEqual(p.pauseJitterBudget,[64,8192])
  assert(p.pauseJitterTolerated>=0&&p.pauseJitterTolerated<=p.checks)
  assert(p.pauseJitterMaxPixels<=p.pauseJitterBudget[0]&&p.pauseJitterMaxSum<=p.pauseJitterBudget[1])
  if(gpu===nv)assert.equal(p.pauseJitterTolerated,0,'NVIDIA path requires exact pause pixels')
  for(const t of ['post','parity'])assert(docs.get(gpu+'runtime-'+t+'-selftest.json').passed)
  if(gpu===amd&&exclusions.length){
    const skip=exclusions[0]
    assert.equal(skip.test,'dxr')
    assert(skip.gpu==='amd'&&skip.adapter.vendorId===0x1002&&skip.adapter.deviceId===0x164e&&skip.adapter.dxrDispatchBlocked)
    assert(!docs.has(amd+'runtime-dxr-selftest.json'))
    assert.equal(docs.get(amd+'runtime-post-selftest.json').dxrDispatched,false)
    for(const name of ['default','requested']){
      const r=docs.get(amd+'raster-'+name+'.json')
      assert(r.vendorId===0x1002&&r.deviceId===0x164e&&r.adapterRasterDefault&&!r.stats.dxrDispatched&&r.capture.litPixels>100)
    }
    assert.equal(sha(amd+'raster-default.ppm'),sha(amd+'raster-requested.ppm'))
    console.warn('Incomplete DXR coverage on AMD. Skipped '+skip.reason)
  }else assert(docs.get(gpu+'runtime-dxr-selftest.json').passed)
}
const repeat=read(amd+'air-repeat.json')
assert.equal(repeat.kind,'lux-native-radeon-pause-repeat')
assert.equal(repeat.runtime,info.runtimeExe.sha256)
assert(repeat.passed&&repeat.runs>=300&&repeat.passes===repeat.runs&&repeat.failures.length===0)
assert.equal(repeat.passes,repeat.exactMatches+repeat.jitterToleratedRuns)
assert.equal(repeat.jitterToleratedEvents,repeat.jitterToleratedRuns)
assert.equal(repeat.samples.length,repeat.jitterToleratedRuns)
assert(repeat.maxToleratedPixels<=repeat.budget.pixels&&repeat.maxToleratedSum<=repeat.budget.sumAbs)
assert(repeat.samples.every(s=>s.pixels<=repeat.budget.pixels&&s.sumAbs<=repeat.budget.sumAbs))
for(const t of ['animation','vfx','motion','probability','probability-shapes','emission','trail-kind','palette','wing-palette','relationships','matoverride','slots']){
  assert(docs.get(nv+'runtime-'+t+'-selftest.json').passed)
}
const windows={}
for(const file of [amd+'window-amd',amd+'window-amd-nodxr',nv+'window-transparent',nv+'electron-native-window',nv+'window-ten-form-cycle',nv+'window-action-pause']){
  const j=docs.get(file+'.json')
  assert(j.passed&&j.framesRendered===j.framesPresented&&j.framesPresented>0&&j.peakMounts>=3)
  assert(j.directComposite&&j.snapshotReadbacks===(file.includes('electron')||file.includes('action-pause')?0:1))
  if(file.includes('action-pause'))assert(j.spellFrames>0&&j.clip==='Idle1'&&j.pausedSeconds>.35&&j.peakChildren>=2)
  assert(j.dxrFunctional&&j.dxrDispatchedLast===file.startsWith(nv))
  if(file===amd+'window-amd')assert(j.dxrWindowGate.includes('gated off'))
  if(file.includes('electron'))assert(j.form==='Magma'&&j.clip==='Spell4'&&j.actionFrames>0&&j.spellFrames>0)
  windows[file]={frames:j.framesPresented,dxr:j.dxrDispatchedLast,peakMounts:j.peakMounts,actionFrames:j.actionFrames}
}
const cycle=read(nv+'window-ten-form-cycle-events.json')
assert.deepEqual(cycle.requested,[cycle.initialForm,...cycle.observed])
assert.equal(new Set(cycle.requested).size,10);assert.equal(cycle.exit,0)
const ipc=fs.readFileSync(nv+'electron-bridge-messages.jsonl','utf8').split(/\r?\n/).filter(x=>x.startsWith('{')).map(x=>JSON.parse(x))
assert(ipc.some(x=>x.kind==='ready')&&ipc.some(x=>x.kind==='form'&&x.value==='Magma')&&ipc.at(-1).electronExit===0&&!ipc.some(x=>x.kind==='problem'))
const reference=read(nv+'cast-reference.json')
assert(reference.passed)
for(const [file,h] of Object.entries(reference.hashes))assert.equal(sha(file),h)
const vfx=docs.get(nv+'runtime-vfx-selftest.json'),anim=docs.get(nv+'runtime-animation-selftest.json'),rel=docs.get(nv+'runtime-relationships-selftest.json')
const unique=(arr,key)=>{
  const map=new Map(arr.map(x=>[key(x),x]))
  assert.equal(arr.length,map.size)
  return map
}
const systems=unique(vfx.systems,x=>x.form+'/'+x.name)
const clips=unique(anim.clipSummary,x=>x.form+'/'+x.name)
const tracks=unique(rel.tracks,t=>t.form+'/'+t.hash.toString(16).padStart(8,'0'))
const runtime={status:'confirmed',started:runs.started,finished:runs.finished,exe:info.runtimeExe,manifest:info.assetSummary.manifest,
  source:{systems:'runtime/runtime-vfx-selftest.json#/systems',clips:'runtime/runtime-animation-selftest.json#/clipSummary',
    actions:'runtime/runtime-relationships-selftest.json#/tracks',mounts:'runtime/runtime-relationships-selftest.json#/forms',
    cast:'runtime/cast-reference.json',identity:'runtime/acceptance-runs.json'},
  join:'systems[fx] uses the global native system index. forms[form].actions[hash] records seek/delivery probes. forms[form].clips[index] records pose checks. System renders use the owning profile. A lit frame can include the character alone.',
  systems:[],forms:{}}
const aliases=[],materialChecks=[],summary=[]
for(const x of m.systems){
  const r=systems.get(x.profile+'/'+x.name)
  assert(r?.passed&&r.emitters===x.count&&r.covered+r.inert===x.count)
  assert(raw.emitters.slice(x.first,x.first+x.count).every(e=>e.system===x.id))
  runtime.systems[x.index]={...r,status:'confirmed',id:x.id}
}
assert.equal(runtime.systems.length,systems.size)
for(const [name,f] of Object.entries(m.forms)){
  const row={profile:f.profile,gear:f.gear,status:'confirmed',...rel.forms[name],clips:[],actions:{}}
  assert.equal(row.mounts,f.mounts.length)
  for(const c of f.clips){
    const r=clips.get(name+'/'+c.name)
    assert(r?.passed&&Math.abs(r.duration-c.duration)<.001)
    row.clips[c.index]={...r,status:'confirmed'}
  }
  const resolved=[],holes=[]
  for(const a of f.actions){
    if(!a.anm)continue
    const t=tracks.get(name+'/'+a.hash)
    assert(t&&t.clip===a.clip&&t.notifications===a.events.length)
    const events=a.events.filter(e=>e.key)
    assert.equal(events.filter(e=>e.fx!=null).length,t.fx)
    assert.equal(events.filter(e=>e.fx==null).length,t.unresolved)
    for(const e of events){
      const b=f.bindings[e.key]
      assert.equal(e.fx,b.fx)
      if(e.fx==null){assert.equal(b.id,'00000000');holes.push(e)}
      else{assert.equal(b.id,runtime.systems[e.fx].id);resolved.push(e)}
    }
    row.actions[a.hash]={...t,status:'confirmed',fxIndices:events.map(e=>e.fx)}
  }
  for(const [key,b] of Object.entries(f.bindings)){
    if(b.alias!=null){
      assert.equal(runtime.systems[b.fx].id,b.id)
      aliases.push({form:name,key,...b})
    }
  }
  for(const mount of f.mounts){
    const j=model.models[name].skl.joints[mount.joint]
    assert(j.node===mount.node&&j.name.toLowerCase()===mount.bone.toLowerCase())
    assert.equal(f.bindings[mount.key].fx,mount.fx)
  }
  for(const t of f.targets){
    const x=m.systems.find(s=>s.profile===name&&s.name===t.name)
    assert(x&&raw.emitters[t.i].system===x.id)
    materialChecks.push({...t,fx:x.index,skn:f.skn,
      sourceFormMounted:f.mounts.some(y=>y.fx===x.index),
      draw:t.draw.map(d=>({...d,foundOn:Object.keys(m.forms).filter(n=>m.forms[n].materials.some(r=>r.materialHash===d.hash))}))})
  }
  runtime.forms[name]=row
  summary.push({name,gear:f.gear,materials:f.materials.length,joints:f.joints,mounts:row.mounts,beams:row.beams,particleKeys:resolved.length,
    nullKeys:holes.length,matchedJoints:resolved.filter(e=>e.node!=null).length,systems:vfx.systems.filter(s=>s.form===name).length})
}

console.log(JSON.stringify({verifiedRuns:runs.runs.length,skipped:runs.skipped?.length||0,priorFiles,currentFiles,
  runtime:info.runtimeExe.sha256,wardForms:preview.wardForms,bookInstalled:Boolean(reading.installed)}))

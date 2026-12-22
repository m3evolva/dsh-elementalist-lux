// Native D3D12 integration tests. All test geometry stays inside a temporary
// build folder, including the importer's own isolated runtime directory.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {spawnSync,spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {glbFixture,rawFixture} from './ward-fixture.mjs'
import {checkClearance} from './ward-clearance.mjs'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const scratch='build/reading',evidence='evidence/reading',binary='assets/runtime/lux-ward.bin'
const forms=['Light','Fire','Water','Nature','Air','Magma','Storm','Ice','Mystic','Dark']
const exe=path.resolve('build/lux-native-runtime.exe')
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const output=(file,obj)=>fs.writeFileSync(file,JSON.stringify(obj,null,2)+'\n')
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const env=gpu=>({...process.env,LUX_ADAPTER:gpu})
function run(program,args,gpu='nvidia',success=true){
  const r=spawnSync(program,args,{encoding:'utf8',windowsHide:true,env:env(gpu),timeout:60000,maxBuffer:1<<23})
  if(r.error)throw r.error
  if(success)assert.equal(r.status,0,r.stderr)
  else{assert.notEqual(r.status,0);return r.stderr}
  return r.stdout
}
fs.mkdirSync(scratch,{recursive:true})
fs.mkdirSync(evidence,{recursive:true})
const installed=fs.existsSync(binary)
const report={runtime:sha(exe),installed:installed?sha(binary):null,forms:[],started:new Date().toISOString()}
if(installed)run(process.execPath,['import-ward-book.mjs','--verify'])
const meta=installed?read(evidence+'/book.json'):null
const sightWard=meta?.fit?.name==='SightWard_Skin69'
if(sightWard){
  assert.equal(meta.triangles,206)
  assert.equal(meta.excludedTriangles,628)
  assert.deepEqual(meta.retained,['book','page1','page2','L_bookcover','R_bookcover'])
  assert(meta.turnAngles.every(angle=>angle>130))
  report.clearance=checkClearance(binary)
}
const dir=fs.mkdtempSync(scratch+'/isolation-')
// Only remove the generated files we own in this single-use directory.
function cleanup(){
  for(const rel of ['inputs/ward/check.glb','invalid.bin','assets/runtime/lux-ward.bin','evidence/reading/book.json','import-ward-book.mjs',
    ...['sample.skn','sample.skl','sample.tex','Idle.anm','Spawn.anm'].map(x=>'standalone/inputs/ward/'+x),
    'standalone/assets/runtime/lux-ward.bin','standalone/evidence/reading/book.json','standalone/import-ward-book.mjs']){
    const target=path.resolve(dir,rel)
    assert(target.startsWith(path.resolve(dir)+path.sep))
    if(fs.existsSync(target))fs.unlinkSync(target)
  }
  for(const prefix of ['standalone/','']){
    for(const sub of ['assets/runtime','assets','evidence/reading','evidence','inputs/ward','inputs',''])
      if(fs.existsSync(path.resolve(dir,prefix+sub)))fs.rmdirSync(path.resolve(dir,prefix+sub))
  }
}
process.on("exit",cleanup)
const fixture=dir+'/assets/runtime/lux-ward.bin',script=dir+'/import-ward-book.mjs'
fs.mkdirSync(dir+'/inputs/ward',{recursive:true})
fs.mkdirSync(dir+'/assets/runtime',{recursive:true})
fs.copyFileSync('import-ward-book.mjs',script)
glbFixture(dir+'/inputs/ward/check.glb')
const imported=JSON.parse(run(process.execPath,[script]))
assert.equal(imported.triangles,5)
assert.equal(imported.excludedTriangles,1)
assert(imported.turnAngles.every(a=>a>65))
run(process.execPath,[script,'--verify'])
report.testRig=imported
const raw=dir+'/standalone'
fs.mkdirSync(raw+'/inputs/ward',{recursive:true})
fs.mkdirSync(raw+'/assets/runtime',{recursive:true})
fs.copyFileSync('import-ward-book.mjs',raw+'/import-ward-book.mjs')
rawFixture(raw+'/inputs/ward')
const standalone=JSON.parse(run(process.execPath,[raw+'/import-ward-book.mjs']))
assert.equal(standalone.triangles,5)
assert.equal(standalone.excludedTriangles,1)
assert.equal(standalone.frames,3)
assert(standalone.turnAngles.every(a=>Math.abs(a-71.62)<.05))
assert(Math.abs(standalone.socketAtRest[1]-.28)<.0005)
run(process.execPath,[raw+'/import-ward-book.mjs','--verify'])
report.standaloneFixture=standalone
const bad=dir+'/invalid.bin',corrupt=fs.readFileSync(fixture)
corrupt.writeUInt32LE(5,64)
fs.writeFileSync(bad,corrupt)
assert.match(run(exe,['--capture','--clip','Reading','--book',bad],'nvidia',false),/invalid LXWB/)
if(!installed)assert.match(run(exe,['--capture','--clip','Reading'],'nvidia',false),/supplied ward book/)
const matrix=read('evidence/relationship-matrix.json')
function capture(form,tag,flags=[],gpu='nvidia',rig=installed?[]:['--ward-probe']){
  const name=scratch+'/'+tag+'.ppm'
  const j=JSON.parse(run(exe,['--capture','--clip','Reading','--time','2.3','--vfx','mounted','--form',form,
    '--out',name,'--width','640','--height','640',...rig,...flags],gpu))
  assert(j.backend==='d3d12'&&j.capture.litPixels>1000&&j.adapter.toLowerCase().includes(gpu))
  return {j,name,rgb:fs.readFileSync(name).subarray(-640*640*3)}
}
function delta(a,b){
  let pixels=0,peak=0
  for(let i=0;i<a.rgb.length;i+=3){
    const d=Math.max(...[0,1,2].map(k=>Math.abs(a.rgb[i+k]-b.rgb[i+k])))
    if(d>3)pixels++
    peak=Math.max(d,peak)
  }
  return {pixels,peak}
}
for(const form of forms){
  const on=capture(form,form+'-on'),off=capture(form,form+'-off',['--ward-orb','0'])
  const {reading:r,stats:s}=on.j,frameDelta=delta(on,off)
  assert.equal(r.ward,'ward_'+form.toLowerCase())
  assert(r.wardDraws>0&&r.tint.some(v=>v>.02)&&r.gripError<.003)
  assert.equal(off.j.reading.ward,'')
  assert.deepEqual(off.j.reading.socket,r.socket)
  assert.equal(s.hiddenPrimitives,form==='Light'?2:1)
  assert.equal(s.mountedInstances,matrix.forms[form].mounts.filter(m=>!/weapon/i.test(m.bone)).length)
  assert.equal(r.triangles>0,installed)
  if(sightWard){
    assert.equal(r.triangles,meta.triangles)
    assert(r.coverContact?.length===2 && r.coverContact.every(c=>Math.abs(c)<.003),JSON.stringify({form,r}))
  }
  assert(frameDelta.pixels>30&&frameDelta.peak>20,JSON.stringify({form,frameDelta}))
  report.forms.push({form,...r,delta:frameDelta,hidden:s.hiddenPrimitives,mounted:s.mountedInstances})
  console.log(form,r.ward,r.wardDraws,frameDelta.pixels)
}
const sampleRig=['--book',raw+'/assets/runtime/lux-ward.bin']
const rawHold=capture('Fire','raw-hold',['--page-time','0'], 'nvidia',sampleRig)
const rawTurn=capture('Fire','raw-turn',['--page-time','1.953333'], 'nvidia',sampleRig)
report.standaloneDelta=delta(rawHold,rawTurn)
assert(report.standaloneDelta.pixels>50)
report.pageTests=[]
for(const gpu of ['nvidia','amd']){
  const rig=['--book',fixture]
  const snap=t=>capture('Light','diag-'+gpu+'-'+t,['--ward-orb','0','--page-time',String(t)],gpu,rig)
  const held=snap(0),turn=snap(2.42),loop=snap(4.22),change=delta(held,turn)
  assert.equal(held.j.reading.triangles,5)
  assert.equal(held.j.reading.pageFrame,30)
  assert(Math.abs(turn.j.reading.pageFrame-15)<.001)
  assert(change.pixels>100)
  assert.equal(delta(held,loop).pixels,0)
  report.pageTests.push({gpu,adapter:held.j.adapter,change,loop:delta(held,loop)})
}
if(installed){
  const dur=(meta.frames-1)/meta.fps
  const snap=(name,t,gpu='nvidia')=>capture('Light',name,['--reading-view','detail','--ward-orb','0','--page-time',String(t)],gpu)
  const base=snap('open',0)
  const turns=[.15,.33,.5,.75,.88].map((t,i)=>{
    const frame=snap('page-'+i,1.92+t*dur)
    return {t,pageFrame:frame.j.reading.pageFrame,...delta(base,frame)}
  })
  assert(turns.some(x=>x.pixels>60))
  report.installedTurns=turns
  report.installedLoop=[]
  for(const gpu of ['nvidia','amd']){
    const start=gpu==='nvidia'?base:snap('open-amd',0,gpu)
    const loop=delta(start,snap('loop-'+gpu,3.22+dur,gpu))
    const change=delta(start,snap('turn-'+gpu,1.92+.75*dur,gpu))
    assert.equal(loop.pixels,0)
    assert(change.pixels>60)
    report.installedLoop.push({gpu,loop,change})
  }
  for(const view of ['pages','below','left','right','detail']){
    const form=['left','detail'].includes(view)?'Fire':'Light'
    capture(form,'view-'+view,['--reading-view',view,'--page-time',view==='below'?'2.02':view==='detail'?'2.3':'0'])
  }
}
const before=capture('Fire','pickup-last',['--reading-weight','.99999'])
const after=capture('Fire','pickup-end',['--reading-weight','1'])
report.transition=delta(before,after)
assert(report.transition.pixels<400,JSON.stringify(report.transition))
const metrics=evidence+'/window.json'
const child=spawn(exe,['--window','--clip','Idle1','--form','Light','--vfx','mounted','--width','408','--height','408',
  '--seconds','25','--stdin-control','--metrics',metrics,...(installed?[]:['--book',fixture])],
  {windowsHide:true,env:env('nvidia'),stdio:['pipe','pipe','inherit']})
const complete=new Promise((resolve,reject)=>{child.on('close',resolve);child.on('error',reject)})
const stream=createInterface({input:child.stdout})[Symbol.asyncIterator]()
const send=s=>child.stdin.write(s+'\n')
async function next(kind){
  while(true){
    const line=await stream.next()
    assert(!line.done,'native window closed before '+kind)
    if(!line.value.startsWith('{'))continue
    const j=JSON.parse(line.value)
    if(j.kind===kind)return j
  }
}
const states=report.windowStates=[]
async function sample(){
  send('reading-state')
  const r=await next('lux-native-reading-state')
  states.push(r)
  return r
}
try{
  await next('lux-native-window-ready')
  send('action read')
  await wait(650)
  const begin=await sample()
  assert(begin.weight===1&&begin.reading.triangles>0)
  await wait(1560)
  send('pause')
  const hold=await sample()
  assert(hold.paused&&hold.reading.time>1.9)
  await wait(300)
  assert.deepEqual((await sample()).reading,hold.reading)
  for(const form of forms.slice(1)){
    send('form '+form)
    await next('lux-native-window-form')
    const r=await sample()
    assert(r.paused&&r.form===form&&r.reading.ward==='ward_'+form.toLowerCase())
    assert.equal(r.reading.pageFrame,hold.reading.pageFrame)
    assert.equal(r.reading.time,hold.reading.time)
    assert(r.reading.wardDraws>0)
  }
  send('resume')
  await wait(420)
  const resumed=await sample()
  assert(!resumed.paused&&resumed.reading.time>hold.reading.time+.2)
  send('action idle')
  await wait(540)
  const end=await sample()
  assert.equal(end.reading.triangles,0)
  assert.equal(end.hidden,0)
  assert.equal(end.reading.ward,'')
}finally{
  if(!child.stdin.destroyed)send('quit')
}
assert.equal(await complete,0)
const summary=read(metrics)
assert(summary.passed&&summary.directComposite&&summary.snapshotReadbacks===0&&summary.wardForms===10)
assert(summary.bookFrames===summary.readingFrames&&summary.orbFrames===summary.readingFrames)
report.window=summary
assert.equal(sha(exe),report.runtime)
assert.equal(fs.existsSync(binary)?sha(binary):null,report.installed)
report.passed=true
report.finished=new Date().toISOString()
output(evidence+'/reading-tests.json',report)
console.log('Passed',report.forms.length,'forms,',summary.readingFrames,'reading frames,',summary.wardForms,'ward systems')


// Run from the 1.2.2 checkout only. All outputs stay in this checkout.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync,spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('../../',import.meta.url))
process.chdir(root)
const exe=path.resolve('native/build/lux-native-runtime.exe'),assets='native/assets/runtime/'
const tmp=path.resolve('native/build'),nv='native/evidence/runtime/',amd='native/evidence/runtime-amd/'
const forms=['Light','Magma','Dark','Nature','Fire','Mystic','Storm','Water','Ice','Air']
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const identity=()=>Object.fromEntries([exe,...fs.readdirSync(assets).sort().map(x=>assets+x)].map(f=>[path.relative(root,f).replaceAll('\\','/'),sha(f)]))
const results={started:new Date().toISOString(),identity:identity(),runs:[],skipped:[]}
const output=(file,obj)=>fs.writeFileSync(file,JSON.stringify(obj,null,2)+'\n')
const env=gpu=>({...process.env,TEMP:tmp,TMP:tmp,LUX_ADAPTER:gpu,LUX_NATIVE_DXR:'1'})
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const dim=n=>['--width',String(n),'--height',String(n)]
const gpuDir=gpu=>gpu==='amd'?amd:nv
function validate(gpu,file,started,code,args) {
  assert.equal(code,0,file)
  assert(fs.statSync(file).mtimeMs>=started-10,file+' stale')
  const j=read(file)
  assert(j.adapter?.toLowerCase().includes(gpu),file+' adapter '+j.adapter)
  if(j.mode==='capture')assert(j.capture.litPixels>0&&j.backend==='d3d12',file)
  else assert(j.passed,file)
  if(j.framesPresented){
    assert(j.transparentBackground&&j.framesPresented===j.framesRendered&&j.dxrFunctional&&j.peakMounts>=3)
    assert(j.directComposite)
    assert.equal(j.snapshotReadbacks,args.includes('--save-frame')?1:0)
    if(args.includes('--save-frame')){
      const ppm=fs.readFileSync(args[args.indexOf('--save-frame')+1])
      assert(ppm.subarray(-j.window.width*j.window.height*3).some(v=>v>20),'empty swapchain')
    }
    assert.equal(j.dxrDispatchedLast,gpu!=='amd')
    assert.equal(Boolean(j.dxrWindowGate),gpu==='amd'&&!file.includes('nodxr'))
  }
  results.runs.push({gpu,file,args,start:new Date(started).toISOString(),end:new Date().toISOString(),code,sha256:sha(file)})
  console.log(gpu,file.split('/').pop(),j.framesPresented||'pass')
  return j
}
function run(gpu,file,args,program=exe,extra={}){
  const started=Date.now()
  const p=spawnSync(program,args,{env:{...env(gpu),...extra},cwd:root,windowsHide:true,encoding:'utf8',maxBuffer:16<<20,timeout:180000})
  if(p.error) throw p.error
  if(p.status!==0)console.error(p.stderr,p.stdout.slice(-800))
  return validate(gpu,file,started,p.status,args)
}
for(const gpu of ['nvidia','amd']){
  const dir=gpuDir(gpu)
  const probe=spawnSync(exe,['--info'],{cwd:root,env:env(gpu),windowsHide:true,encoding:'utf8',timeout:15000})
  assert.equal(probe.status,0)
  const info=JSON.parse(probe.stdout)
  for(const [test,size] of Object.entries({anim:192,vfx:256,motion:0,probability:0,'probability-shapes':0,emission:0,'trail-kind':0,palette:256,'wing-palette':256,relationships:0,matoverride:256,slots:256,parity:256,post:384,dxr:384})){
    if(gpu==='amd'&&!['post','dxr','parity'].includes(test))continue
    if(test==='dxr'&&info.dxrDispatchBlocked){
      assert(gpu==='amd'&&info.vendorId===0x1002&&info.deviceId===0x164e)
      const reason='DXGI_ERROR_DEVICE_HUNG (0x887A0006) in native DXR on 1002:164e'
      results.skipped.push({gpu,test,reason,adapter:info})
      console.warn('SKIPPED',gpu,test,reason)
      // Independently verify the active fallback, including an explicit DXR
      // request. Both samples must be lit and byte-identical.
      let first
      for(const mode of ['default','requested']){
        const base=dir+'raster-'+mode
        const j=run(gpu,base+'.json',['--capture','--form','Fire','--clip','Idle1','--vfx','mounted','--time','0.5',
          ...dim(384),'--json',base+'.json','--out',base+'.ppm',...(mode==='default'?[]:['--dxr','1'])])
        assert(j.deviceId===0x164e&&j.adapterRasterDefault&&!j.stats.dxrDispatched&&j.stats.mountedInstances===3)
        const checksum=sha(base+'.ppm')
        if(first)assert.equal(first,checksum)
        first=checksum
      }
      continue
    }
    const file=dir+'runtime-'+(test==='anim'?'animation':test)+'-selftest.json'
    run(gpu,file,['--selftest-'+test,'--out-dir',dir,...(size?dim(size):[])])
  }
}
const capture=(name,form,clip,vfx,time=.5,n=512,extra=[])=>{
  const prefix=nv+name
  return run('nvidia',prefix+'.json',['--capture','--form',form,'--clip',clip,'--time',String(time),'--vfx',vfx,...dim(n),'--hdr','--json',prefix+'.json','--out',prefix+'.ppm',...extra])
}
for(const f of forms){
  capture('smoke-'+f.toLowerCase(),f,'Idle1','mounted',.5,256)
  capture('hero/'+f.toLowerCase()+'-spell1-qmis',f,'Spell1','q_mis')
}
capture('light-mounted-iweapon','Light','Idle1','i_weapon')
for(const dxr of [0,1])capture(dxr?'dxr-on':'dxr-off','Light','Idle1','mounted',.5,512,['--dxr',String(dxr),...(dxr?['--dxr-dump',nv+'dxr-vis.pgm']:[])])
const beam=capture('light-spell4-beam','Light','Spell4','r_mis_beam,r_cas',1.1)
assert(beam.stats.portraitBeams>0&&beam.stats.actionFx===2)
const automatic=capture('light-spell4-events','Light','Spell4','mounted',1.1)
assert(automatic.stats.portraitBeams===0&&automatic.stats.actionFx===2)
assert.equal(capture('light-spell4-disabled','Light','Spell4','mounted',1.1,512,['--client-events','0']).stats.actionFx,0)
// Same ANM, different graph tracks. The start has an extra event by frame 32.
const startPhase=capture('light-transform-water-start','Light','Transform_Start_Water','none',1.2,384)
const endPhase=capture('light-transform-water-end','Light','#ce3fdc95','none',1.2,384)
assert(startPhase.stats.actionFx>endPhase.stats.actionFx)
const win=(gpu,seconds,n,file)=>['--window','--form',forms[0],'--clip','Idle1','--vfx','mounted',...dim(n),'--seconds',String(seconds),'--x','200','--y','150','--metrics',file+'.json','--save-frame',file+'.ppm']
for(const [gpu,name,seconds,n] of [['amd','window-amd',2,384],['amd','window-amd-nodxr',2,384],['nvidia','window-transparent',4,512]]){
  const file=gpuDir(gpu)+name
  const explicit=name.endsWith('nodxr')
  run(gpu,file+'.json',[...win(gpu,seconds,n,file),...(explicit?['--dxr','0']:[])])
}
const bridge=nv+'electron-native-window.json'
const m=run('nvidia',bridge,['native/test/electron-bridge-smoke.cjs'],process.execPath,{
  LUX_ELECTRON_PATH:path.resolve('runtime/electron-45.5.0/electron.exe'), LUX_NATIVE_RUNTIME:exe,
  LUX_BRIDGE_LOG:path.resolve(nv+'electron-bridge-messages.jsonl'),LUX_BRIDGE_METRICS:path.resolve(bridge),
  LUX_BRIDGE_SWITCH_FORM:'Magma',LUX_BRIDGE_SWITCH_CLIP:'Spell4',LUX_BRIDGE_HOLD_MS:'4900',
  LUX_FORM:'Light',LUX_CLIP:'Idle1',LUX_NATIVE_VFX:'mounted',LUX_NATIVE_SIZE:'384'
})
assert(m.form==='Magma'&&m.clip==='Spell4'&&m.actionFrames>0&&m.spellFrames>0)
const cycle=nv+'window-ten-form-cycle',args=[...win('nvidia',12,384,cycle),'--stdin-control']
const start=Date.now(),p=spawn(exe,args,{cwd:root,env:env('nvidia'),windowsHide:true,stdio:['pipe','pipe','inherit']})
const events=[],exited=new Promise((resolve,reject)=>{p.once('error',reject);p.once('close',resolve)})
const timer=setTimeout(()=>p.kill(),30000)
for await(const line of createInterface({input:p.stdout})){
  if(!line.startsWith('{'))continue
  const x=JSON.parse(line)
  events.push({t:Date.now()-start,...x})
  if(x.kind==='lux-native-window-ready')forms.slice(1).forEach((f,i)=>setTimeout(()=>{if(!p.stdin.destroyed)p.stdin.write('form '+f+'\n')},1000*(i+1)))
}
const exit=await exited
clearTimeout(timer)
const observed=events.filter(e=>e.kind==='lux-native-window-form').map(e=>e.form),initialForm=events[0].form
output(cycle+'-events.json',{requested:forms,initialForm,observed,exit,events})
assert.deepEqual([initialForm,...observed],forms)
validate('nvidia',cycle+'.json',start,exit,args)
// Exercise the interactive action path separately from raw clip holds.
// No snapshot, the entire session must stay on the composition GPU.
const actionFile=nv+'window-action-pause.json'
const actionArgs=['--window','--form','Light','--clip','Idle1','--vfx','mounted',...dim(384),
  '--seconds','4.5','--x','200','--y','150','--metrics',actionFile,'--stdin-control']
const before=Date.now()
const actor=spawn(exe,actionArgs,{cwd:root,env:env('nvidia'),windowsHide:true,stdio:['pipe','pipe','inherit']})
const finished=new Promise((resolve,reject)=>{actor.once('error',reject);actor.once('close',resolve)})
const timeout=setTimeout(()=>actor.kill(),15000)
for await(const line of createInterface({input:actor.stdout})){
  if(!line.startsWith('{')||JSON.parse(line).kind!=='lux-native-window-ready')continue
  actor.stdin.write('action castW\n')
  setTimeout(()=>{if(!actor.stdin.destroyed)actor.stdin.write('pause\n')},800)
  setTimeout(()=>{if(!actor.stdin.destroyed)actor.stdin.write('resume\n')},1550)
}
const actionExit=await finished
clearTimeout(timeout)
const idle=validate('nvidia',actionFile,before,actionExit,actionArgs)
assert(idle.spellFrames>0&&idle.peakChildren>=2&&idle.pausedSeconds>.35&&idle.clip==='Idle1')
assert(Math.abs(idle.pausedSeconds+idle.mountClock-4.5)<.11)
// Export lossless PNG copies of native PPM/PGM captures from this run only.
const preview=spawnSync('py',['-3.14','-B','-c',[
  'from pathlib import Path','from PIL import Image',
  'for d in ("runtime","runtime-amd"):',
  '  for f in (Path("native/evidence") / d).rglob("*"):',
  '    if f.suffix.lower() in (".ppm",".pgm") and f.stat().st_mtime >= '+(Date.parse(results.started)/1000-0.1)+':',
  '      with Image.open(f) as im: im.save(f.with_suffix(".png"))'
].join('\n')],{env:env('nvidia'),cwd:root,windowsHide:true,stdio:'inherit'})
assert.equal(preview.status,0)
const reference=spawnSync(process.execPath,['native/test/check-cast-reference.mjs'],{cwd:root,windowsHide:true,stdio:'inherit'})
assert.equal(reference.status,0)
assert.deepEqual(results.identity,identity(),'runtime changed during acceptance')
results.finished=new Date().toISOString()
output(nv+'acceptance-runs.json',results)

// Exercise the plugin command handler with its real Electron and DX12 children.
// Only the host registration hooks are stand-ins. No Harness or client edits.
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const dir='evidence/reading/',exe=path.resolve('build/lux-native-runtime.exe')
const metrics=path.resolve(dir+'host-'+process.pid+'.json')
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const electron=path.resolve('../runtime/electron-45.5.0/electron.exe')
assert(fs.existsSync(electron)&&fs.existsSync(exe)&&fs.existsSync('assets/runtime/lux-ward.bin'))
Object.assign(process.env,{LUX_ELECTRON_PATH:electron,LUX_NATIVE_RUNTIME:exe,LUX_NATIVE_METRICS:metrics,
  LUX_WEB_ONLY:'1',LUX_NATIVE_SIZE:'416',LUX_ADAPTER:'nvidia',LUX_CLIP:'Idle1',LUX_NATIVE_VFX:'mounted',
  LUX_USER_DATA:path.resolve(dir,'host-profile'),LUX_UI_TEST_HIDDEN:'1'})
process.env.LUX_NO_SPEECH_WARM='1';process.env.LUX_NO_TRAY='1'
const {apply}=await import('../../lib/host.js')
const cleanup=[],commands=[]
let handle,pulse
apply({
  commands:{register(c){handle=c.handler}},
  webServer:{register(c){pulse=c.handler}},
  on(){},effect(cb){const end=cb();if(typeof end==='function')cleanup.push(end)}
})
async function send(rawInput){
  const result=await handle({rawInput})
  commands.push({rawInput,...result})
  assert.equal(result.kind,'success',result.text)
}
try{
  await send('desktop')
  let ready=false
  for(let i=0;i<100&&!ready;i++){
    await wait(100)
    pulse({url:'/lux-99007/pulse',method:'GET'},{writeHead(){},end(s){ready=JSON.parse(s).desktop}})
  }
  assert(ready,'native window did not open')
  assert.equal((await handle({rawInput:'zoom 300'})).kind,'error')
  await send('zoom 125%')
  await send('angry r')
  await wait(3740)
  await send('zoom reset')
  await send('read')
  await wait(2100)
  await send('Fire')
  await wait(1800)
  await send('idle')
  await wait(900)
}finally{
  for(const f of cleanup.reverse())f()
}
for(let i=0;i<60&&!fs.existsSync(metrics);i++)await wait(100)
const m=JSON.parse(fs.readFileSync(metrics,'utf8'))
assert(m.passed&&m.directComposite&&m.snapshotReadbacks===0)
const standingPixels=416/(2*Math.tan(17.5*Math.PI/180)*Math.hypot(3.75,.55))
assert(m.angryFrames>60&&Math.abs(m.peakZoom-1.875)<.001&&Math.abs(m.angryPixelsPerUnit-1.875*standingPixels)<.1&&m.finalZoom===1&&m.zoomPercent===100)
assert(m.form==='Fire'&&m.clip==='Idle1'&&m.wardForms===2)
assert(m.readingFrames>0&&m.bookFrames===m.readingFrames&&m.orbFrames===m.bookFrames)
assert(m.reading.triangles===0&&m.reading.ward==='')
fs.writeFileSync(dir+'host.json',JSON.stringify({passed:true,runtime:sha(exe),installed:sha('assets/runtime/lux-ward.bin'),commands,window:m},null,2)+'\n')
fs.unlinkSync(metrics)
console.log('Host commands verified',commands.map(c=>c.rawInput),m.readingFrames,m.fps)

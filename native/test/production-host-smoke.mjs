// Production integration: actual lib/host.js command handler -> Electron main
// -> native D3D12 window + local S1-mini worker. Only Cordis registration hooks
// and the Harness LLM are substituted; /lux speak needs no LLM.
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const dir='evidence/production/',exe=path.resolve('build/lux-native-runtime.exe')
const metrics=path.resolve(dir+'host-'+process.pid+'.json')
const electron=path.resolve('../runtime/electron-45.5.0/electron.exe')
  Object.assign(process.env,{LUX_ELECTRON_PATH:electron,LUX_NATIVE_RUNTIME:exe,LUX_NATIVE_METRICS:metrics,LUX_WEB_ONLY:'1',LUX_NO_AUTONOMY:'1',LUX_NATIVE_SIZE:'416',LUX_ADAPTER:'nvidia',LUX_CLIP:'Idle1',LUX_NATIVE_VFX:'mounted',LUX_SPEECH_TEST:'1',LUX_NO_LLM_WARM:'1',LUX_NO_TRAY:'1',LUX_USER_DATA:path.resolve(dir,'host-profile'),LUX_UI_TEST_HIDDEN:'1'})
const {apply}=await import('../../lib/host.js')
const cleanup=[],commands=[];let handle,webHandler,spoke,idleSpeech=null
apply({commands:{register(c){handle=c.handler}},webServer:{register(c){webHandler=c.handler}},on(){},effect(cb){const end=cb();if(typeof end==='function')cleanup.push(end)}})
async function send(rawInput){const result=await handle({rawInput});commands.push({rawInput,...result});assert.equal(result.kind,'success',`${rawInput}: ${result.text}`);return result}
async function pulse(){let raw='';await webHandler({url:'/lux-99007/pulse',method:'GET'},{writeHead(){},end(s){raw=s}});return JSON.parse(raw)}
try{
 await send('desktop');let info
 for(let i=0;i<120;i++){await wait(100);info=await pulse();if(info.desktop)break}
 assert(info?.desktop,'installed native window did not open')
 await send('zoom 125%');await send('angry r');await wait(900);await send('zoom reset');await send('read');await wait(800);await send('idle');await wait(500)
 const line='你好，我是拉克丝。今天想探索什么？'
 await send('speak '+line)
 for(let i=0;i<600;i++){await wait(100);info=await pulse();if(info.speech?.value==='speaking'){spoke=info.speech;break}}
 assert(spoke?.engine==='s1mini'&&spoke.voice==='s1mini-zh_Light'&&spoke.form==='Light'&&spoke.text===line,'S1-mini did not speak via installed host')
 assert(spoke.duration>0.05&&spoke.ms>0&&spoke.unitCount>1,'per-word S1-mini utterance did not begin')
 const st=JSON.parse((await send('status')).text);assert(st.desktop&&st.speech==='speaking'&&st.form==='Light')
 let idle=false;idleSpeech=null;for(let i=0;i<700;i++){await wait(150);const p=await pulse();if(p.speech?.value==='idle'){idle=true;idleSpeech=p.speech;break}}
 assert(idle,'speech playback did not finish')
 assert(idleSpeech.audibleUnits===idleSpeech.totalUnits&&idleSpeech.totalUnits>1&&idleSpeech.displayText===line,'not every spoken word/character was audibly rendered')
 console.log('Production host verified:',commands.map(c=>c.rawInput.split('\n')[0].slice(0,70)),spoke.voice,idleSpeech.duration+'s total',idleSpeech.audibleUnits+'/'+idleSpeech.totalUnits+' audible units')
}finally{for(const f of cleanup.reverse())f()}
for(let i=0;i<80&&!fs.existsSync(metrics);i++)await wait(100)
const m=JSON.parse(fs.readFileSync(metrics,'utf8'))
assert(m.passed&&m.directComposite&&m.snapshotReadbacks===0)
const result={kind:'lux-production-host-smoke',passed:true,desktopVersion:JSON.parse(fs.readFileSync('../package.json','utf8')).version,runtime:createHash('sha256').update(fs.readFileSync(exe)).digest('hex'),commands,speech:{engine:'s1mini',voice:'s1mini-zh_Light',form:'Light',text:'你好，我是拉克丝。今天想探索什么？',duration:idleSpeech?.duration,ms:idleSpeech?.ms,preparedSentenceDuration:spoke?.duration,audibleUnits:idleSpeech?.audibleUnits,totalUnits:idleSpeech?.totalUnits,displayText:idleSpeech?.displayText},window:{passed:m.passed,framesPresented:m.framesPresented,fps:m.fps,form:m.form,clip:m.clip,wardForms:m.wardForms,readingFrames:m.readingFrames,bookFrames:m.bookFrames,orbFrames:m.orbFrames,triangles:m.reading?.triangles,ward:m.reading?.ward,peakZoom:m.peakZoom,zoomPercent:m.zoomPercent,transparent:m.transparentBackground,directComposite:m.directComposite}}
fs.writeFileSync(dir+'host.json',JSON.stringify(result,null,2)+'\n');fs.rmSync(metrics,{force:true})
console.log(JSON.stringify({passed:true,version:result.desktopVersion,voice:result.speech?.voice,duration:result.speech?.duration}))

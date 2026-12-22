// DSH-style automatic load + real recovery verification for the companion.
// No LUX_WEB_ONLY: importing the plugin host must auto-spawn Electron/native.
import {setTimeout as wait} from 'node:timers/promises'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const nativeDir=path.resolve('.'),root=path.resolve('..'),out=path.resolve('evidence/production/dsh-reload');fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true})
const home=path.join(out,'home'),profile=path.join(out,'profile');fs.mkdirSync(home,{recursive:true});fs.mkdirSync(profile,{recursive:true})
Object.assign(process.env,{DSH_HOME:home,LUX_NO_AUTONOMY:'1',LUX_NATIVE_SIZE:'416',LUX_NATIVE_X:'160',LUX_NATIVE_Y:'110',LUX_NATIVE_VFX:'mounted',LUX_USER_DATA:profile,LUX_NO_SPEECH_WARM:'1',LUX_NO_LLM_WARM:'1',LUX_NO_TRAY:'1',LUX_DIAGNOSTIC_PROBE_MENU:'1'})
delete process.env.LUX_WEB_ONLY
const {apply}=await import('../../lib/host.js');const cleanup=[];let handle,webHandler
apply({commands:{register(c){handle=c.handler}},webServer:{register(c){webHandler=c.handler}},on(){},effect(cb){const end=cb();if(typeof end==='function')cleanup.push(end)}})
async function pulse(){let raw='';await webHandler({url:'/lux-99007/pulse',method:'GET'},{writeHead(){},end(s){raw=s}});return JSON.parse(raw)}
async function until(test,label,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){const x=await test();if(x)return x;await wait(100)}throw Error('timeout '+label)}
const diagFile=path.join(home,'elementalist-lux','desktop-lifecycle.jsonl'),hostLog=path.join(home,'elementalist-lux','host-lifecycle.jsonl');const readDiag=()=>fs.existsSync(diagFile)?fs.readFileSync(diagFile,'utf8').split('\n').filter(Boolean).map(x=>JSON.parse(x)):[]
let report={kind:'lux-dsh-auto-load-recovery-smoke',passed:false}
try{
 const first=await until(async()=>{const p=await pulse();return p.desktop&&p.ui?.visible&&p.helper?.pid?p:null},'automatic DSH-style launch and visible overlay')
 const snapshot=await until(async()=>{const e=readDiag().find(x=>x.event==='ui-render-snapshot');return e||null},'post-paint UI snapshot')
 const dom=readDiag().find(x=>x.event==='ui-dom-state');assert(dom&&dom.readyState==='complete'&&dom.stageHidden===false&&dom.panelHidden===false&&dom.visibility==='visible'&&dom.choices>=10,'interactive panel DOM is not rendered: '+JSON.stringify(dom));assert(snapshot.bytes>5000,'overlay render capture is blank: '+snapshot.bytes)
 const helper1=first.helper.pid,proc1=first.helper.launchCount
 // Kill only the Chromium renderer. Main/native/model must remain and overlay must be recreated.
 const childOut=spawnSync('powershell.exe',['-NoProfile','-Command',`Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq ${helper1} -and $_.CommandLine -match '--type=renderer' } | ForEach-Object { $_.ProcessId }`],{encoding:'utf8'}).stdout.trim().split(/\s+/).map(Number).filter(Boolean);assert(childOut.length>=1,'renderer pid not found');for(const pid of childOut)try{process.kill(pid)}catch{}
 await until(async()=>readDiag().some(x=>x.event==='overlay-renderer-gone'),'renderer-gone diagnostic')
 const recovered=await until(async()=>{const p=await pulse();return p.desktop&&p.ui?.visible&&p.helper?.pid===helper1&&readDiag().filter(x=>x.event==='ui-render-snapshot').length>=2?p:null},'overlay automatically recreated after renderer crash',20000)
 const snapshots=readDiag().filter(x=>x.event==='ui-render-snapshot');assert(snapshots.at(-1).bytes>5000);assert(readDiag().some(x=>x.event==='overlay-recreated'))
 // Kill the entire helper process tree as an unexpected crash. DSH host must relaunch it without reloading DSH.
 const killed=spawnSync('taskkill.exe',['/PID',String(helper1),'/T','/F'],{encoding:'utf8'});assert.equal(killed.status,0,killed.stderr||killed.stdout)
 const restarted=await until(async()=>{const p=await pulse();return p.desktop&&p.ui?.visible&&p.helper?.pid&&p.helper.pid!==helper1&&p.helper.launchCount>=proc1+1?p:null},'automatic watchdog relaunch',40000)
 const hostEvents=fs.readFileSync(hostLog,'utf8').split('\n').filter(Boolean).map(x=>JSON.parse(x));assert(hostEvents.some(x=>x.event==='helper-exit'&&!x.intentional));assert(hostEvents.some(x=>x.event==='restart-fire'));assert(hostEvents.some(x=>x.event==='helper-ready'&&x.pid===restarted.helper.pid));const finalSnap=await until(async()=>{const a=readDiag().filter(x=>x.event==='ui-render-snapshot');return a.length>=3?a.at(-1):null},'final post-recovery UI snapshot',20000)
 report={kind:'lux-dsh-auto-load-recovery-smoke',passed:true,automaticLoad:{helperPid:helper1,launchCount:proc1,ui:first.ui,dom,snapshot},rendererRecovery:{killedRendererPids:childOut,helperSurvived:true,ui:recovered.ui,snapshots:readDiag().filter(x=>x.event==='ui-render-snapshot').length},helperCrashRecovery:{killedHelperTree:helper1,restartedPid:restarted.helper.pid,launchCount:restarted.helper.launchCount,restartCount:restarted.helper.restartCount,ui:restarted.ui,finalSnapshotBytes:finalSnap.bytes},diagnostics:{hostLog:'home/elementalist-lux/host-lifecycle.jsonl',desktopLog:'home/elementalist-lux/desktop-lifecycle.jsonl',uiSnapshot:'home/elementalist-lux/ui-ready.png'}}
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,initialPid:helper1,rendererRecovered:true,restartedPid:restarted.helper.pid,launchCount:restarted.helper.launchCount,restartCount:restarted.helper.restartCount,uiVisible:restarted.ui.visible,snapshotBytes:finalSnap.bytes}))
}catch(e){report.error=e.stack||String(e);fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');throw e}finally{for(const fn of cleanup.reverse())try{fn()}catch{};await wait(1800)}

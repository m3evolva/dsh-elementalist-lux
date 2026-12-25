'use strict'
// Release-parity integration regression (R44): real isolated Electron main +
// native D3D12 runtime. Test-only parent messages replace SMTC snapshots.
// Proves: (1) an unqualified short Playing blip never reaches releasing/holding;
// (2) a rejected user action does not orphan native Dance_Loop;
// (3) an explicit persona request ends auto-dance before async inference.
const {spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const nativeDir=path.resolve(__dirname,'..'),root=path.resolve(nativeDir,'..'),out=path.join(nativeDir,'evidence/production/release-parity-20261225'),profile=path.join(out,'music-ownership-profile'),tracePath=path.join(out,'music-ownership-trace.csv'),metrics=path.join(out,'music-ownership-native.json')
fs.mkdirSync(out,{recursive:true});fs.rmSync(profile,{recursive:true,force:true});fs.mkdirSync(profile,{recursive:true});fs.rmSync(tracePath,{force:true});fs.rmSync(metrics,{force:true})
const env={...process.env,LUX_PARENT:'dsh',LUX_FORM:'Light',LUX_NO_AUTONOMY:'1',LUX_MUSIC_TEST_FORCE:'1',LUX_MUSIC_TEST_FEED:'1',LUX_MUSIC_REQUIRED_MS:'700',LUX_MUSIC_RELEASE_MS:'2500',LUX_MUSIC_POLL_MS:'1500',LUX_NO_PROACTIVE:'1',LUX_NO_SPEECH_WARM:'1',LUX_NO_LLM_WARM:'1',LUX_NO_TRAY:'1',LUX_NO_DESKTOP_FILES:'1',LUX_FULLSCREEN_GUARD:'0',LUX_UI_TEST_HIDDEN:'1',LUX_UI_DEBUG:'1',LUX_NATIVE_SIZE:'800',LUX_NATIVE_X:'120',LUX_NATIVE_Y:'60',LUX_NATIVE_VFX:'mounted',LUX_NATIVE_TRACE:tracePath,LUX_NATIVE_METRICS:metrics,LUX_SPEECH_TEST:'1',LUX_USER_DATA:profile,LUX_DIAGNOSTIC_DIR:path.join(out,'music-ownership-diag')};delete env.ELECTRON_RUN_AS_NODE
const p=spawn(path.join(root,'runtime/electron-45.5.0/electron.exe'),['--user-data-dir='+profile,path.join(root,'desktop/main.cjs')],{env,stdio:['ignore','ignore','pipe','ipc'],windowsHide:false})
let stderr='';const messages=[],started=Date.now();p.stderr.on('data',d=>stderr+=d);p.on('message',m=>messages.push({at:Date.now()-started,...m}));p.once('exit',(code,signal)=>messages.push({at:Date.now()-started,kind:'__exit',code,signal}));const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function until(f,label,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){const x=await f();if(x)return x;await wait(20)}throw Error('Timed out waiting for '+label+' '+stderr.slice(-1000))}
function rows(){if(!fs.existsSync(tracePath))return[];const lines=fs.readFileSync(tracePath,'utf8').trim().split(/\r?\n/);if(lines.length<2)return[];const h=lines[0].split(',');return lines.slice(1).map(l=>{const a=l.split(','),o={};h.forEach((k,i)=>o[k]=isNaN(Number(a[i]))?a[i]:Number(a[i]));return o})}
const snap=status=>({ok:true,at:Date.now(),sessions:status==='none'?[]:[{app:'QQMusic.exe',status}]});function push(status){p.send({kind:'music-dance-debug',payload:snap(status)})}
async function feed(status,ms){const end=Date.now()+ms;while(Date.now()<end){push(status);await wait(150)}}
const danceStarts=()=>messages.filter(m=>m.kind==='music-dance'&&m.phase==='dancing').length
;(async()=>{try{
  await until(()=>messages.find(m=>m.kind==='overlay-state'&&m.event==='loaded'),'overlay loaded',25000);await until(()=>messages.find(m=>m.kind==='native-window-ready')||rows().length>0,'native ready',25000);await until(()=>messages.find(m=>m.kind==='music-monitor'&&m.phase==='ready'),'injected monitor ready',5000);await wait(350)
  const obs=m=>messages.find(x=>x.kind==='music-presence'&&x.state===m)
  // Regression 1: 300ms Playing then Paused, far below requiredMs=700. The old
  // buggy arming branch returned releasing/qualifying=true at once and started Dance.
  messages.length=0;push('Playing');await wait(300);assert.equal(danceStarts(),0,'must not dance while still arming');push('Paused');await wait(320)
  assert.equal(danceStarts(),0,'unqualified short blip must never start a dance')
  assert.equal(messages.some(m=>m.kind==='music-presence'&&m.state==='releasing'),false,'unqualified blip must not enter releasing grace')
  assert(messages.some(m=>m.kind==='music-presence'&&m.state==='idle'&&m.qualifying===false),'must reset to idle/not qualifying after unqualified pause')
  await wait(500);assert.equal(danceStarts(),0)
  // Stable playback qualifies and auto-dances through the real native loop.
  const feedStart=feed('Playing',1200);await until(()=>danceStarts()===1,'qualified auto dance',4000);await feedStart
  let heartbeat=setInterval(()=>{try{push('Playing')}catch{}},150)
  await until(()=>rows().some(r=>r.clip==='Dance_Loop'),'native Dance_Loop',5000)
  const markRejected=messages.length;p.send({kind:'action',value:'__release_parity_invalid_action__'})
  await until(()=>messages.slice(markRejected).some(m=>m.kind==='ui-action-rejected'),'invalid action rejected',2000)
  await wait(250);assert.equal(danceStarts(),1);assert.equal(messages.some(m=>m.kind==='music-dance'&&m.phase==='stopped'),false,'rejected action must not clear ownership')
  const before=rows().filter(r=>r.clip==='Dance_Loop').length;await wait(300);assert(rows().filter(r=>r.clip==='Dance_Loop').length>before,'native must still be looping after rejected action')
  // Music ends -> still-owned auto-dance must stop and native must actually return.
  clearInterval(heartbeat);heartbeat=null;const stopMark=messages.length;push('Paused');await wait(180);assert.equal(messages.slice(stopMark).some(m=>m.kind==='music-dance'&&m.phase==='stopped'),false,'qualified pause grace should hold briefly')
  await feed('Paused',2700);const ended=await until(()=>messages.slice(stopMark).find(m=>m.kind==='music-dance'&&m.phase==='stopped'&&m.reason==='playback-ended'),'owned dance stops with music',3000);assert.equal(messages.slice(stopMark).some(m=>m.kind==='music-dance'&&m.reason==='user-action'),false)
  await until(()=>rows().at(-1)?.clip==='Idle1','native back to Idle1 after rejected-action regression',3000)
  await until(()=>messages.some(m=>m.kind==='music-presence'&&m.state==='idle'&&m.qualifying===false),'presence idle after pause',2000)
  // New playback -> second auto-dance; explicit persona request must synchronously
  // stop both host ownership and native Dance before the async reply can be none.
  const feed2=feed('Playing',1200);await until(()=>danceStarts()===2,'second qualified auto dance',4000);await feed2;let heartbeat2=setInterval(()=>{try{push('Playing')}catch{}},150);await until(()=>rows().at(-1)?.clip==='Dance_Loop'||rows().filter(r=>r.clip==='Dance_Loop').length>2,'second native Dance_Loop',4000)
  const personaMark=messages.length;const personaAt=Date.now();p.send({kind:'personaAsk',text:'你好'})
  const userStop=await until(()=>messages.slice(personaMark).find(m=>m.kind==='music-dance'&&m.phase==='stopped'&&m.reason==='user-persona'),'persona stops owned dance',3000);assert.equal(userStop.userControl,true);assert(Date.now()-personaAt<1000,'persona must release before local model latency')
  await until(()=>rows().slice(-3).some(r=>r.clip==='Idle1')||rows().at(-1)?.clip==='Idle1','native leaves Dance immediately after persona request',3000)
  clearInterval(heartbeat2);heartbeat2=null;const countAfterPersona=danceStarts();await feed('Playing',1000);assert.equal(danceStarts(),countAfterPersona,'same playback must stay suppressed after persona takeover');assert.equal(countAfterPersona,2,'exactly two qualified playback sessions should have started auto-dance')
  const tr=rows(),report={kind:'lux-music-dance-ownership-regression',passed:true,runtime:crypto.createHash('sha256').update(fs.readFileSync((process.env.LUX_NATIVE_RUNTIME||path.join(nativeDir,'build/lux-native-runtime.exe')))).digest('hex'),desktop:{main:path.join(root,'desktop/main.cjs'),musicMonitor:path.join(root,'desktop/music-monitor.cjs')},cases:{unqualifiedShortBlipDoesNotDance:true,rejectedActionDoesNotOrphanNativeDance:true,musicEndStillStopsOwnedDanceAfterRejectedAction:true,personaReleasesBeforeAsyncModelResponse:true,personaSuppressesRestartForSamePlayback:true},automaticDanceStarts:danceStarts(),nativeDanceLoopFrames:tr.filter(r=>r.clip==='Dance_Loop').length,nativeClips:[...new Set(tr.map(r=>r.clip))],evidence:{trace:'music-ownership-trace.csv',metrics:'music-ownership-native.json'},timeline:messages.filter(m=>['music-dance','music-presence','ui-action-rejected','ui-action'].includes(m.kind)).map(m=>({at:m.at,kind:m.kind,phase:m.phase,state:m.state,reason:m.reason,value:m.value,name:m.name,source:m.source,qualifying:m.qualifying,releaseMsRemaining:m.releaseMsRemaining}))}
  fs.writeFileSync(path.join(out,'music-dance-ownership.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,cases:report.cases,automaticDanceStarts:report.automaticDanceStarts,nativeDanceLoopFrames:report.nativeDanceLoopFrames}))
  const exitDone=new Promise(r=>p.once('exit',r));p.send({kind:'quit'});await Promise.race([exitDone,wait(4000)])
}catch(e){console.error(e.stack||e);if(stderr)console.error(stderr.slice(-1400));try{fs.writeFileSync(path.join(out,'music-ownership-failed.json'),JSON.stringify(messages.slice(-20),null,2))}catch{}process.exitCode=1}finally{try{p.kill()}catch{}}})()

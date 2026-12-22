// Production desktop IPC smoke: Electron main launches the verified native
// D3D12 window, prepares the local S1-mini voice, speaks through the Windows
// audio path and exits cleanly. Outputs stay under native/evidence/production.
const {spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..','..'),out=path.join(root,'native','evidence','production'),electron=path.join(root,'runtime','electron-45.5.0','electron.exe'),main=path.join(root,'desktop','main.cjs')
fs.mkdirSync(out,{recursive:true})
const stderrPath=path.join(out,'production-bridge-stderr.log'),logPath=path.join(out,'production-bridge-messages.jsonl'),metrics=path.join(out,'production-window.json'),reportPath=path.join(out,'production-bridge.json')
const env={...process.env,LUX_PARENT:'dsh',LUX_FORM:'Light',LUX_NO_AUTONOMY:'1',LUX_NATIVE_SIZE:'1360',LUX_NATIVE_X:'300',LUX_NATIVE_Y:'200',LUX_NATIVE_VFX:'mounted',LUX_NATIVE_METRICS:metrics,LUX_SPEECH_TEST:'1',LUX_NATIVE_DEBUG:'1',LUX_SPEECH_DEBUG:'1',LUX_UI_DEBUG:'1',LUX_UI_TEST_HIDDEN:'1',LUX_NO_LLM_WARM:'1',LUX_NO_TRAY:'1'}
delete env.ELECTRON_RUN_AS_NODE
fs.writeFileSync(logPath,'');fs.writeFileSync(stderrPath,'')
const p=spawn(electron,['--user-data-dir='+path.join(out,'electron-profile'),main],{env,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true})
const messages=[],started=Date.now();let ready=false,spoken=false,idle=false,finished=false,exitCode=null,timer,reportDetailed=false,speechUiPreparing=null,speechUiDuring=null,uiPrepAsked=false,uiSpeakAsked=false
const bubbleProbe=`(()=>{const b=document.querySelector('#bubble'),s=b.querySelector('small');return {hidden:b.hidden,text:b.querySelector('span').textContent,note:s.textContent,noteHidden:s.hidden}})()`
const log=m=>{const row={at:new Date().toISOString(),elapsedMs:Date.now()-started,...m};fs.writeFileSync(logPath,JSON.stringify(row)+'\n',{flag:'a'});messages.push(row);if(process.env.LUX_BRIDGE_VERBOSE)console.log(JSON.stringify(row))}
function finish(code,note=''){
 if(finished)return;finished=true;clearTimeout(timer)
 fs.appendFileSync(stderrPath,`\n[harness] finish code=${code} ${note}\n`)
 if(!reportDetailed)try{fs.writeFileSync(reportPath,JSON.stringify({kind:'lux-production-bridge-smoke',passed:code===0,exitCode:code,elapsedMs:Date.now()-started,ready,spoken,idle,messages,note:note||undefined},null,2)+'\n')}catch{}
 console.log(JSON.stringify({passed:code===0,exitCode:code,ready,spoken,idle,elapsedMs:Date.now()-started,note}));process.exitCode=code
}
p.stderr.on('data',d=>fs.appendFileSync(stderrPath,String(d)))
p.on('message',m=>{
 log(m)
 if(m?.kind==='ui-debug-result'&&m.id===7101)speechUiPreparing=m.value
 if(m?.kind==='ui-debug-result'&&m.id===7102)speechUiDuring=m.value
 if(!uiPrepAsked&&m?.kind==='speech-state'&&m.value==='synthesizing'&&m.phase==='preparing-sentence'){uiPrepAsked=true;setTimeout(()=>{if(p.connected)p.send({kind:'ui-debug',id:7101,op:'eval',code:bubbleProbe})},100)}
 if(!uiSpeakAsked&&m?.kind==='speech-state'&&m.value==='speaking'){uiSpeakAsked=true;setTimeout(()=>{if(p.connected)p.send({kind:'ui-debug',id:7102,op:'eval',code:bubbleProbe})},140)}
 if(m?.kind==='ready'&&!ready){
  ready=true
  // The window is already presenting. Request narration immediately; the
  // warm-up admitted at launch is ahead of this request in the worker queue.
  setTimeout(()=>{if(p.connected)p.send({kind:'speak',value:'道路已经显现，我要选定自己的命运了。',seed:2026122203})},600)
 }
 if(m?.kind==='speech-state'&&m.value==='speaking')spoken=true
 if(m?.kind==='speech-state'&&m.value==='idle'&&spoken){
  idle=true;setTimeout(()=>{if(p.connected)p.send({kind:'quit'})},250)
 }else if(m?.kind==='speech-state'&&m.value==='error'){finish(4,'speech error: '+m.error);try{p.kill()}catch{}}
})
p.once('error',e=>finish(5,e.message))
p.once('exit',(code,signal)=>{
 exitCode=code
 if(!ready||!spoken||!idle)return finish(2,`incomplete ready=${ready} spoken=${spoken} idle=${idle}`)
 try{
  const win=JSON.parse(fs.readFileSync(metrics,'utf8'));assert(win.passed&&win.directComposite&&win.snapshotReadbacks===0&&win.window.width===1360)
  const sp=messages.find(x=>x.kind==='speech-state'&&x.value==='speaking'&&x.engine==='s1mini')
  const done=messages.find(x=>x.kind==='speech-state'&&x.value==='idle'&&x.exitCode===0)
  assert(sp&&sp.engine==='s1mini'&&sp.voice==='s1mini-zh_Light'&&sp.duration>0.05&&sp.form==='Light'&&done)
  const prep=messages.find(x=>x.kind==='speech-state'&&x.value==='synthesizing'&&x.phase==='prepared-sentence'&&x.preparedUnits===x.totalUnits&&x.totalUnits>1)
  assert(prep&&prep.audibleUnits===0&&prep.displayText===''&&prep.duration>0.05&&prep.playbackMode==='single-buffer','sentence was not held ready before playback start: '+JSON.stringify(prep))
  assert(prep.synthesisMode==='whole-sentence'&&prep.synthesisCalls===1&&prep.boundaryJoins===0&&prep.gapMs===0&&prep.revealTiming==='whole-sentence-immediate-at-audio-onstart','sentence was split or resegmented instead of one natural synthesis pass: '+JSON.stringify(prep))
  assert(sp.at>=prep.at&&sp.audibleUnits===sp.totalUnits&&sp.displayText===done.text,'first speaking state did not show the complete sentence at actual playback start')
  assert(speechUiPreparing&&speechUiPreparing.hidden===true&&speechUiPreparing.text==='','R26: no preparation bubble may appear before playback: '+JSON.stringify(speechUiPreparing))
  assert(!/s1.?mini|qwen|model|模型|zh_light|en_light|gguf/i.test((speechUiPreparing.note||'')+(speechUiPreparing.text||'')),'model/engine metadata leaked into preparing bubble: '+JSON.stringify(speechUiPreparing))
  assert(speechUiDuring&&speechUiDuring.hidden===false&&speechUiDuring.text&&speechUiDuring.text.length>0&&speechUiDuring.noteHidden===true&&speechUiDuring.note==='','speaking bubble must show the complete sentence immediately and no model note: '+JSON.stringify(speechUiDuring))
  assert(done.audibleUnits===done.totalUnits&&done.totalUnits>1&&done.displayText==='道路已经显现，我要选定自己的命运了。','not every word had audible playback')
  const speakStates=messages.filter(x=>x.kind==='speech-state'&&['synthesizing','speaking','idle'].includes(x.value)),firstSpeak=speakStates.findIndex(x=>x.value==='speaking');assert(firstSpeak>0&&speakStates.slice(0,firstSpeak).every(x=>x.value==='synthesizing'&&x.audibleUnits===0),'playback started before the whole sentence was prepared');assert(sp.preparedUnits===sp.totalUnits&&sp.playbackMode==='single-buffer'&&sp.preparedUnits>1,'speaking did not begin with a complete prepared sentence');assert(speakStates.filter(x=>x.value==='synthesizing').length===2,'whole-sentence synthesis must not emit per-unit synthesis passes: '+JSON.stringify(speakStates.map(x=>[x.value,x.phase,x.preparedUnits])));const progress=messages.filter(x=>x.kind==='speech-state'&&x.value==='speaking'),display=progress.map(x=>x.displayText||'');assert(display.length===1&&display[0]===done.text,'whole sentence must be displayed once at playback start, not char-by-char: '+JSON.stringify(display));assert(done.displayText===done.text&&done.playbackMode==='single-buffer'&&done.preparedUnits===done.totalUnits&&done.synthesisCalls===1&&done.boundaryJoins===0);const playbackSpanMs=Date.parse(done.at)-Date.parse(sp.at),expectedMs=done.duration*1000;assert(Number.isFinite(playbackSpanMs)&&playbackSpanMs>=expectedMs-500&&playbackSpanMs<=expectedMs+2500,`playback span ${playbackSpanMs}ms vs audio ${expectedMs}ms: synthesis stalled playback`);const speechProof={firstSpeakingAt:sp.at,idleAt:done.at,preparedAt:prep.at,preparedToFirstSpeakingMs:Date.parse(sp.at)-Date.parse(prep.at),preparedStateValue:prep.value,preparedPhase:prep.phase,preparedUnits:sp.preparedUnits,totalUnits:sp.totalUnits,audioDurationSeconds:done.duration,synthesisReportedMs:done.ms,playbackWallMs:playbackSpanMs,playbackMode:done.playbackMode,gapMs:done.gapMs,synthesisMode:done.synthesisMode,synthesisCalls:done.synthesisCalls,boundaryJoins:done.boundaryJoins,revealTiming:done.revealTiming,sampleRate:done.sampleRate,frames:done.frames,progressUpdates:progress.length,displayTextUpdates:new Set(display).size,continuousSingleBuffer:true,noAudioBeforeFullSentence:true,bubbleDuringPreparation:speechUiPreparing,bubbleDuringSpeaking:speechUiDuring}
  reportDetailed=true;fs.writeFileSync(reportPath,JSON.stringify({kind:'lux-production-bridge-smoke',passed:code===0,exitCode:code,elapsedMs:Date.now()-started,ready,spoken,idle,speechProof,messages,window:{fps:win.fps,framesPresented:win.framesPresented,transparentBackground:win.transparentBackground,directComposite:win.directComposite,dxrDispatchedLast:win.dxrDispatchedLast,bookFrames:win.bookFrames},note:'native window + complete-sentence prebuffering + one continuous local S1-mini playback + clean quit'},null,2)+'\n')
  finish(code===0?0:3)
 }catch(e){finish(3,e.stack||e.message)}
})
timer=setTimeout(()=>{finish(6,'timeout');try{p.kill()}catch{}},120000);timer.unref?.()

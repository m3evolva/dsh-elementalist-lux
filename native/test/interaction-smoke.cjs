// Real Electron/Chromium interaction regression for the new transparent UI.
// It uses the actual overlay DOM, IPC, native stdin controls and Win32 move
// helper. The overlay is hidden only during automation to avoid disturbing the
// user's live companion; native frames are still presented and measured.
const {spawn,spawnSync}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..','..'),out=path.join(root,'native','evidence','production'),electron=path.join(root,'runtime','electron-45.5.0','electron.exe'),main=path.join(root,'desktop','main.cjs')
fs.mkdirSync(out,{recursive:true})
const profile=path.join(out,'interaction-profile');fs.rmSync(profile,{recursive:true,force:true});fs.mkdirSync(profile,{recursive:true})
const metrics=path.join(out,'interaction-window.json'),logPath=path.join(out,'interaction-messages.jsonl'),reportPath=path.join(out,'interaction.json'),stderrPath=path.join(out,'interaction-stderr.log')
// Exercise the final production geometry (1360px physical -> 1088px DIPs at 125%).
const env={...process.env,LUX_PARENT:'dsh',LUX_FORM:'Light',LUX_NO_AUTONOMY:'1',LUX_NATIVE_SIZE:'1360',LUX_NATIVE_X:'100',LUX_NATIVE_Y:'100',LUX_NATIVE_VFX:'mounted',LUX_NATIVE_METRICS:metrics,LUX_SPEECH_TEST:'1',LUX_NATIVE_DEBUG:'1',LUX_UI_DEBUG:'1',LUX_UI_TEST_HIDDEN:'1',LUX_USER_DATA:profile,LUX_NO_SPEECH_WARM:'1',LUX_NO_LLM_WARM:'1',LUX_NO_TRAY:'1'}
delete env.ELECTRON_RUN_AS_NODE
fs.writeFileSync(logPath,'');fs.writeFileSync(stderrPath,'')
const p=spawn(electron,['--user-data-dir='+profile,main],{env,stdio:['ignore','ignore','pipe','ipc'],windowsHide:true})
const started=Date.now(),messages=[];let seq=0,finished=false,timer,exited=false
const debugWaiters=new Map()
function log(m){const row={at:Date.now()-started,...m};messages.push(row);fs.appendFileSync(logPath,JSON.stringify(row)+'\n')}
p.stderr.on('data',d=>fs.appendFileSync(stderrPath,String(d)))
p.on('message',m=>{log(m);if(m?.kind==='ui-debug-result'&&debugWaiters.has(m.id)){const w=debugWaiters.get(m.id);debugWaiters.delete(m.id);clearTimeout(w.timer);m.error?w.reject(Error(m.error)):w.resolve(m.value)}})
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function until(test,label,timeout=90000){const end=Date.now()+timeout;while(Date.now()<end){const x=test();if(x)return x;await wait(40)}throw Error('Timed out waiting for '+label)}
function latest(kind,pred=()=>true){return [...messages].reverse().find(m=>m.kind===kind&&pred(m))}
function debug(op,data={}){return new Promise((resolve,reject)=>{const id=++seq,t=setTimeout(()=>{debugWaiters.delete(id);reject(Error('UI debug timeout '+op))},8000);debugWaiters.set(id,{resolve,reject,timer:t});p.send({kind:'ui-debug',id,op,...data})})}
const ev=code=>debug('eval',{code})
async function capture(filename){await wait(650);const r=await debug('capture',{path:path.join(out,filename)});await wait(80);return r}
function actualNativeRect(hwnd){const r=spawnSync(path.join(root,'desktop','LuxWindowAgent.exe'),[],{input:`rect ${hwnd}\n`,encoding:'utf8'});assert.equal(r.status,0);return JSON.parse(r.stdout.trim())}
const rightClick=`(()=>{document.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:180}));return true})()`
const clickNav=i=>ev(`(()=>{const b=document.querySelectorAll('#nav button')[${i}];if(!b)return false;b.click();return true})()`)
const clickChoice=sub=>ev(`(()=>{const b=[...document.querySelectorAll('#choices button')].find(b=>b.textContent.includes(${JSON.stringify(sub)}));if(!b)return false;b.click();return true})()`)
const clickKey=k=>ev(`(()=>{const b=[...document.querySelectorAll('#choices button')].find(b=>b.querySelector('strong')?.textContent===${JSON.stringify(k)});if(!b)return false;b.click();return true})()`)
async function finish(code,note=''){
 if(finished)return;finished=true;clearTimeout(timer)
 fs.appendFileSync(stderrPath,`\n[harness] finish code=${code} ${note}\n`)
 console.log(JSON.stringify({passed:code===0,exitCode:code,note,elapsedMs:Date.now()-started}));process.exitCode=code
}
p.once('error',e=>finish(5,e.message))
p.once('exit',()=>{exited=true})
timer=setTimeout(()=>{finish(6,'timeout');try{p.kill()}catch{}},180000);timer.unref?.()

async function run(){
 try{
  await until(()=>latest('overlay-state',m=>m.ready===true),'overlay ready',15000)
  let ov=latest('overlay-state'),info=await ev(`(()=>{const r=document.querySelector('#hit').getBoundingClientRect();return {hit:!!document.querySelector('#hit'),canvasCount:document.querySelectorAll('canvas').length,videoCount:document.querySelectorAll('video').length,panelHidden:document.querySelector('#panel').hidden,label:document.querySelector('#label').textContent,hitRect:{x:r.x,y:r.y,width:r.width,height:r.height},bridge:typeof window.luxUI?.send}})()`)
  assert(info.hit&&info.bridge==='function');assert.equal(info.canvasCount,0);assert.equal(info.videoCount,0);assert.equal(info.panelHidden,true);assert(info.label.includes('光明'))
  assert.equal(ov.native.x,100);assert.equal(ov.native.y,100);assert.equal(ov.bounds.width,1088);assert.equal(ov.bounds.height,1088)

  // Real Chromium context menu event opens the new user interface.
  assert.equal(await ev(rightClick),true);await wait(120)
  let menu=await ev(`(()=>({hidden:document.querySelector('#panel').hidden,nav:[...document.querySelectorAll('#nav button')].map(b=>b.textContent),choices:[...document.querySelectorAll('#choices button')].map(b=>b.textContent)}))()`)
  assert.equal(menu.hidden,false);assert.equal(menu.nav.length,4);assert(menu.choices.some(x=>x.includes('光之束缚')));assert(menu.choices.some(x=>x.includes('终极闪光')))
  // Switch tabs and check the cleaned catalog. No removed custom action is offered.
  await clickNav(0);await wait(80)
  let formChoices=await ev(`[...document.querySelectorAll('#choices button')].map(b=>b.textContent)`);assert.equal(formChoices.length,10);assert(formChoices.some(x=>x.includes('火焰')))
  await capture('ui-forms.png')
  assert.equal(await clickChoice('火焰'),true)
  await until(()=>latest('overlay-state',m=>m.form==='Fire'),'Fire selection through UI')
  await until(()=>messages.some(m=>m.kind==='form'&&m.value==='Fire'),'native form echo')
  await until(()=>messages.some(m=>m.kind==='transform-complete'&&m.form==='Fire'),'Fire transformation + original VFX completed',12000)
  await ev(`(()=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return true})()`);await wait(80)
  // Back to Light through real buttons.
  await ev(rightClick);await wait(60);await clickNav(0);await clickChoice('光明');await until(()=>latest('overlay-state',m=>m.form==='Light'),'Light restored')
  await ev(`(()=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return true})()`);await wait(80)
  await until(()=>messages.some(m=>m.kind==='transform-complete'&&m.form==='Light'),'Light transformation completed',12000)

  // Actions: every clicked button reaches native stdin and the shown items exclude retired props/custom actions.
  await ev(rightClick);await wait(60);await clickNav(1);await wait(80)
  const actionTexts=await ev(`[...document.querySelectorAll('#choices button')].map(b=>b.textContent)`)
  for(const wanted of ['光之束缚','曲光屏障','透光奇点','终极闪光','舞蹈','大笑','玩笑','阅读','玩光球','打个盹'])assert(actionTexts.some(x=>x.includes(wanted)),wanted)
  assert(actionTexts.includes('阅读'),'Reading button label should be exactly 阅读')
  for(const banned of ['蛋糕','面包','法力药水','观察晶石','调查文件','旧笔记'])assert(!actionTexts.some(x=>x.includes(banned)),'removed action leaked: '+banned)
  const actionPanelText=await ev(`document.querySelector('#choices').textContent`)
  for(const banned of ['原生动作','大元素使守卫之书','真实翻页'])assert(!actionPanelText.includes(banned),'technical note leaked: '+banned)
  assert.equal(await clickKey('Q'),true);await until(()=>latest('ui-action',m=>m.name==='castQ'),'Q action');await wait(280)
  await ev(rightClick);await wait(50);assert.equal(await clickKey('R'),true);await until(()=>latest('ui-action',m=>m.name==='castR'),'R action');await wait(420)
  await ev(rightClick);await wait(50);assert.equal(await clickChoice('生气 · 终极闪光'),true);await until(()=>latest('ui-action',m=>m.name==='angryR'),'Angry R action');await wait(720)
  await capture('ui-angry-r.png')
  await ev(rightClick);await wait(50);assert.equal(await clickChoice('大笑'),true);await until(()=>latest('ui-action',m=>m.name==='Laugh'),'Laugh action');await wait(350)
  await capture('ui-bubble.png')
  await ev(rightClick);await wait(50);assert.equal(await clickChoice('舞蹈'),true);await until(()=>latest('ui-action',m=>m.name==='Dance'),'Dance action');await wait(350)
  await ev(rightClick);await wait(50);assert.equal(await clickChoice('阅读'),true);await until(()=>latest('ui-action',m=>m.name==='read'),'Reading action');await wait(900)
  await capture('ui-reading.png')
  const readingBubble=await ev(`document.querySelector('#bubble').textContent`)
  for(const banned of ['原生动作','大元素使守卫之书','真实翻页'])assert(!readingBubble.includes(banned),'Reading bubble technical note leaked: '+banned)
  await ev(rightClick);await wait(50);assert.equal(await clickChoice('回到待机'),true);await until(()=>latest('ui-action',m=>['idle','Idle1'].includes(m.name)||m.portrait===undefined&&m.action==='idle'||latest('overlay-state')?.clip==='Idle1'),'Idle from UI')
  await wait(120)
  // Play with light enters Idle4 through the play semantic, which enables the original i_weapon orb VFX boost.
  await ev(rightClick);await wait(50);assert.equal(await clickChoice('玩光球'),true);await until(()=>latest('ui-action',m=>m.name==='play'),'play action');await wait(700)
  await capture('ui-play-orb.png')
  await ev(rightClick);await wait(50);assert.equal(await clickChoice('回到待机'),true);await until(()=>latest('overlay-state',m=>['Idle_In','Idle1'].includes(m.clip)),'Idle_IN after play');await wait(100)

  // Pointer gestures through the actual renderer event handlers.
  const before=latest('overlay-state').bounds
  const dragBase={bubbles:true,cancelable:true,pointerId:41,pointerType:'mouse',button:0,buttons:1,clientX:220,clientY:220,screenX:500,screenY:320};const gesture=await ev(`(()=>{const h=document.querySelector('#hit');const base=${JSON.stringify(dragBase)};h.dispatchEvent(new PointerEvent('pointerdown',base));h.dispatchEvent(new PointerEvent('pointermove',{...base,screenX:580,screenY:370}));const css=getComputedStyle(h);return {moving:document.querySelector('#stage').classList.contains('moving'),outline:css.outlineStyle,shadow:css.boxShadow}})()`);assert.equal(gesture.moving,true);assert.equal(gesture.outline,'none','drag outline must not draw a clipped line');assert.equal(gesture.shadow,'none','drag box-shadow must not draw a clipped line');await wait(180);await capture('ui-dragging.png');const gestureUp=await ev(`(()=>{const h=document.querySelector('#hit');h.dispatchEvent(new PointerEvent('pointerup',${JSON.stringify({...dragBase,buttons:0,screenX:580,screenY:370})}));return true})()`);assert.equal(gestureUp,true)
  const moved=await until(()=>latest('overlay-state',m=>m.event==='drag-end'),'drag end report')
  assert.equal(moved.bounds.x,before.x+80);assert.equal(moved.bounds.y,before.y+50)
  assert.equal(moved.native.x,Math.round((before.x+80)*1.25));assert.equal(moved.native.y,Math.round((before.y+50)*1.25))
  await until(()=>latest('speech-state',m=>m.value==='synthesizing'&&m.text?.includes('放这里')),'drag line begins sentence preparation')
  await wait(140)
  const osRect=actualNativeRect(moved.native.hwnd);assert.equal(osRect.ok,true);assert.equal(osRect.x,moved.native.x);assert.equal(osRect.y,moved.native.y);assert.equal(osRect.width,1360);assert.equal(osRect.height,1360)
  const saved=JSON.parse(fs.readFileSync(path.join(profile,'window-position.json'),'utf8'));assert.equal(saved.x,before.x+80);assert.equal(saved.y,before.y+50)
  const afterMove=await ev(`(()=>({bubbleHidden:document.querySelector('#bubble').hidden,bubbleText:document.querySelector('#bubble span').textContent,note:document.querySelector('#bubble small').textContent,shake:document.querySelector('#stage').classList.contains('moving')}))()`)
  assert.equal(afterMove.bubbleHidden,true,'no bubble may appear while the drag sentence is being prepared');assert(!/准备整句|就绪|S1-mini|qwen/i.test(afterMove.note));assert.equal(afterMove.shake,false)
  await capture('ui-dragged.png')
  // Short click = poke response. Its new preparation cancels the unfinished drag sentence.
  await ev(`(()=>{const h=document.querySelector('#hit');const base={bubbles:true,cancelable:true,pointerId:42,pointerType:'mouse',button:0,buttons:1,clientX:220,clientY:220,screenX:600,screenY:400};h.dispatchEvent(new PointerEvent('pointerdown',base));h.dispatchEvent(new PointerEvent('pointerup',{...base,buttons:0}));return true})()`)
  const poked=await ev(`(()=>({hidden:document.querySelector('#bubble').hidden,text:document.querySelector('#bubble span').textContent,note:document.querySelector('#bubble small').textContent,img:document.querySelector('#bubble img').getAttribute('src'),inputInside:!!document.querySelector('#bubble #bubbleForm #bubbleInput')}))()`) 
  assert.equal(poked.hidden,true,'poke reply must wait for prepared audio before popping');assert(!/准备整句|就绪|S1-mini|qwen/i.test(poked.note));assert.equal(typeof poked.inputInside,'boolean');assert(poked.inputInside===true)
  await wait(200);const pokeState=latest('speech-state',m=>['synthesizing','speaking'].includes(m.value));assert(pokeState&&pokeState.text&&!pokeState.text.includes('放这里'),'poke did not start its own voiced line')
  // Voice page is S1-mini only; trigger its test button and observe real IPC.
  await ev(rightClick);await wait(50);await clickNav(2);await wait(80)
  const voiceTexts=await ev(`(()=>({buttons:[...document.querySelectorAll('#choices button')].map(b=>b.textContent),text:document.querySelector('#choices').textContent}))()`)
  assert(voiceTexts.buttons.some(x=>x.includes('OpenAudio S1-mini')));assert(!/voxcpm|zipvoice/i.test(voiceTexts.buttons.join(' ')+voiceTexts.text))
  await capture('ui-voice.png')
  assert.equal(await clickChoice('试听中文'),true)
  await until(()=>messages.some(m=>m.kind==='speech-state'&&m.value==='synthesizing'),'voice button starts S1-mini')
  p.send({kind:'stopSpeaking'});await wait(150)
  p.send({kind:'quit'})
  await until(()=>exited,'exit',10000)
  const m=JSON.parse(fs.readFileSync(metrics,'utf8'))
  assert(m.passed&&m.directComposite&&m.snapshotReadbacks===0);assert.equal(m.form,'Light');assert(m.fps>50)
  assert(m.actionFrames>0||m.spellFrames>0,'native actions did not animate');assert(m.readingFrames>0&&m.bookFrames===m.readingFrames,'native Reading did not run')
  assert(m.angryFrames>30&&Math.abs(m.peakZoom-0.525)<.002,'Angry R camera did not smoothly reach its relative 1.5x peak')
  assert(m.playOrbFrames>0&&m.peakPlayOrbDraws>0,'play with light did not reach the native i_weapon orb VFX')
  const result={kind:'lux-interaction-smoke',passed:true,elapsedMs:Date.now()-started,overlay:{canvasCount:info.canvasCount,videoCount:info.videoCount,initialBounds:before,movedBounds:moved.bounds,nativeMovedTo:moved.native,osWindowRect:osRect,savedPosition:saved},ui:{tabs:menu.nav,actions:actionTexts,forms:formChoices,voiceButtons:voiceTexts.buttons,contextMenuOpened:true,pokeResponse:poked.text},native:{actions:['castQ','castR','angryR','Laugh','Dance','read','idle','play'],actionFrames:m.actionFrames,spellFrames:m.spellFrames,angryFrames:m.angryFrames,peakZoom:m.peakZoom,peakZoomRelative:m.peakZoom/0.35,readingFrames:m.readingFrames,bookFrames:m.bookFrames,orbFrames:m.orbFrames,bookTriangles:m.reading?.triangles,bookWard:m.reading?.ward,playOrbFrames:m.playOrbFrames,peakPlayOrbDraws:m.peakPlayOrbDraws,fps:m.fps,initialWindow:m.window,directComposite:m.directComposite},voice:{buttonTriggeredS1mini:true,longSynthesisStoppedForTest:true},captures:['ui-forms.png','ui-bubble.png','ui-angry-r.png','ui-reading.png','ui-dragged.png','ui-voice.png','ui-play-orb.png']}
  fs.writeFileSync(reportPath,JSON.stringify(result,null,2)+'\n')
  await finish(0)
 }catch(e){fs.writeFileSync(logPath,fs.readFileSync(logPath,'utf8')+'\n'+JSON.stringify({harnessError:e.stack||e.message})+'\n',{flag:'w'});try{p.send({kind:'quit'})}catch{};await wait(500);try{p.kill()}catch{};finish(1,e.stack||e.message)}
}
run()

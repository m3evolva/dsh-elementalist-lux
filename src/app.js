import {pastimes,idleChoices} from './pastimes.js'
import {reflections,energySamples,articulation} from './thoughts.js'
import {lengths} from './activity-meta.js'
import {planWalk,walkStep,planApproach,approachStep,spotBeside,gaitForSpeed,GAITS} from './travel.js'
import {unpack,forms,tones} from './model-meta.js'
import {initEffects} from './effects.js'
import {createEnvironmentFollower} from './gl-environment.js'
import {createRenderBackend} from './render-backend.js'
import {gpuActionClip,gpuFrameTime,gpuGaitClip,gpuGaitTime,GPU_STANDIN_ACTIONS,GPU_ACTION_DURATIONS} from './gpu-actions.js'
import {cn,intro,reaction,temperament,fileLine} from './persona.js'
import bank from './bank.json' with {type:'json'}
import {sections,portraits,lookup,label,caption,actionPortrait,directPortrait} from './portraits.js'
import styles from './style.css'
const sat=n=>Math.max(0,Math.min(n,1))
const GPU_FALLBACK_DURATION={castQ:1.4667,castW:2.3333,castE:2.3,castR:3.3,dance:8.9667,look:7.1667,play:5.9,flourish:5.9,laugh:3.5667,taunt:7.8,joke:9,strike:1.9667,run:0.8667,drag:4.6333,arrive:3.2,idle_in:0.5,trace:4.1,bow:2.9,spin:3.5,listen:3.8}
const fallbackDuration=a=>GPU_FALLBACK_DURATION[a]??lengths[a]??7.1333
export function mount(bridge=null) {
 const native=Boolean(bridge),base=native?'../':new URL('lux-99007/',document.baseURI.endsWith('/')?document.baseURI:document.baseURI.split('?')[0].replace(/\/?$/,'/')).href
 const node=document.createElement('div'),dom=node.attachShadow({mode:'open'})
 const id=q=>dom.querySelector(q),send=(cmd,value)=>bridge?.control(cmd,value)
 node.style.cssText='position:fixed;z-index:2147483000;pointer-events:none;bottom:0;right:0;isolation:isolate;'
 document.body.append(node)
 dom.innerHTML='<style>'+styles+'</style><div id="stage"><canvas id="gpu" width="650" height="650" aria-hidden="true"></canvas><div id="hit" role="button" aria-label="Elementalist Lux" tabindex="0"></div><button id="bubble" hidden><img alt=""><span></span><small id="speech-status" hidden></small></button><div id="label"></div><section id="panel" hidden><header><img alt=""><div><h1></h1><small></small></div><button id="close" aria-label="Close">×</button></header><nav></nav><div id="choices"></div><form><input maxlength="140" autocomplete="off" aria-label="Local interaction"><button aria-label="Send">➤</button></form></section></div>'
 const stage=id('#stage'),hit=id('#hit'),panel=id('#panel'),choices=id('#choices'),bubble=id('#bubble')
 let gpuCanvas=id('#gpu');gpuCanvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block;filter:drop-shadow(0 2px 2px #23193333)'
 const status=id('#speech-status')
 id('header img').src=base+'art/lux.webp'
 let pref={},key='elementalist-lux.99007.v1'
 try{pref=JSON.parse(localStorage.getItem(key))||{}}catch{}
 const locale=/^zh/i.test(navigator.language)
  let zh=pref.zh??locale,lang=['zh','en','off'].includes(pref.lang)?pref.lang:locale?'zh':'en',volume=Number.isFinite(pref.volume)?sat(pref.volume):.68
  let voiceMode=['edge','voxcpm','local'].includes(pref.voiceMode)?pref.voiceMode:'voxcpm',neuralVoice=typeof pref.neuralVoice==='string'?pref.neuralVoice:''
  let neuralVoices=pref.neuralVoices&&typeof pref.neuralVoices==='object'?{...pref.neuralVoices}:{}
  if(/^(?:zh|en)-/.test(neuralVoice))neuralVoices[neuralVoice.slice(0,2)]=neuralVoice
 let size=[380,440,540,640].includes(pref.size)?pref.size:440,allow=pref.allow!==false,quiet=Boolean(pref.quiet),respond=pref.respond!==false,sound=pref.sound!==false
 const idleChoice=idleChoices()
 let desktopLight=native&&pref.desktopLight!==false
 let environment=createEnvironmentFollower(),lightSample=null
 function applyLighting(){
  if(!gpu)return
  gpu.setEnvironmentLight(lightSample)
  const light=gpu.getEnvironmentLight()
  stage.dataset.gpuEnvironment=light.source
  stage.dataset.gpuIllumination=light.level.toFixed(3)
  stage.dataset.gpuKey=light.key.map(v=>v.toFixed(2)).join(',')
 }
 function followDesktop(on){
  desktopLight=!!on
  if(!desktopLight){environment=createEnvironmentFollower();lightSample=null;applyLighting()}
  send('desktopLight',desktopLight)
 }
 let hobbies=pref.hobbies??!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
 let expressive=pref.expressive??hobbies
 const reflect=reflections()
 let shareAfter=performance.now()+24000,recent='',invitation=null,levels=null
 let roam=pref.roam??!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,narrate=pref.narrate!==false
 let group=0,face='idle',motion=pref.motion??!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
 const art=(key,animate=motion)=>base+'art/'+key+(animate?'.gif':'.webp')+(native?'':'?v=120-cartoon')
 let form=forms.includes(pref.form)?pref.form:'Light',rig=null,loadID=0,act='idle',epoch=performance.now(),next=epoch+24000,gaze={x:0,y:0},goal={x:0,y:0},angry=false
 const gpuMode=true;let gpu=null,gpuFor='',gpuAttempt=0,gpuModel=null,gpuRenderer='',gpuHdrFormat='',gpuInternalLabel='',gpuDiag=null,nativeProbeStatus='',gpuRecoveryTimer=0,gpuRetryCount=0
  const gpuActionDuration=a=>gpu&&gpuFor===form&&!GPU_STANDIN_ACTIONS.has(a)?(GPU_ACTION_DURATIONS[a]??gpu.duration(gpuActionClip(a,gpu.clips)||'Idle1')):fallbackDuration(a)
 const GPU_POWER_CYCLE={auto:'high',high:'low',low:'auto'},GPU_SCALE_CYCLE={1:1.25,1.25:1.5,1.5:1}
 let gpuPower=['auto','high','low'].includes(pref.gpuPower)?pref.gpuPower:'auto',gpuScale=[1,1.25,1.5].includes(pref.gpuScale)?pref.gpuScale:1
 const GPU_UPSCALE_CYCLE={1:.75,.75:.67,.67:.5,.5:.33,.33:1};let gpuUpscale=[1,.75,.67,.5,.33].includes(pref.gpuUpscale)?pref.gpuUpscale:1
 let gpuActivePower=null,gpuPending=false
 let speaking=null,timeout,voiceTimer,dead=false,webSleep=false,tab=0,watching=[],drag=null,wasHot=false,frame=0,last=0,runId=0,audioCtx=null,activePeek=null
  const now=()=>performance.now(),choose=(a,b)=>zh?b:a
   function save(){try{localStorage.setItem(key,JSON.stringify({zh,lang,volume,size,allow,quiet,desktopLight,sound,form,respond,motion,roam,hobbies,expressive,narrate,voiceMode,neuralVoice,neuralVoices,gpuPower,gpuScale,gpuUpscale}))}catch{}}
  const voiceChoices={zh:[['zh-CN-XiaoyiNeural','晓伊 · 在线'],['zh-CN-XiaoxiaoNeural','晓晓 · 在线']],en:[['en-US-AriaNeural','Aria · Online'],['en-US-AvaNeural','Ava · Online']]}
   const activeVoice=()=>{const list=voiceChoices[lang]||voiceChoices.zh,preferred=neuralVoices[lang];return list.some(v=>v[0]===preferred)?preferred:list[0][0]}
 function resize(){node.style.width=node.style.height=native?'100%':'min('+size+'px,100vw,100vh)'}
 resize()
 const temper=temperament()
 const used=new Map()

 let speechId=0,speechURL=null,ttsBusy=false,ttsTimer,secondaryTimer
 function dropURL(){if(speechURL){URL.revokeObjectURL(speechURL);speechURL=null}}
 function silence(){
   levels=null
   clearTimeout(voiceTimer);clearTimeout(secondaryTimer);clearTimeout(ttsTimer)
   speechId++
   if(speaking){speaking.pause();speaking=null}
   if(ttsBusy){clearTimeout(timeout);timeout=setTimeout(closeBubble,3500)}
   ttsBusy=false
   dropURL();status.hidden=true
 }
 async function synthesize(line,force=false,privateFile=false){
   if(!line||!volume||lang==='off'||(!force&&!narrate))return
   silence()
   const text=line.replace(/https?:\/\/\S+/g,'').replace(/[\x00-\x1f*#_\x60]+/g,' ').replace(/\s+/g,' ').trim().slice(0,250)
   if(!text)return
   const spokenLang=/[\u3400-\u9fff\uf900-\ufaff]/u.test(text)?'zh':'en'
   const job={text,key:spokenLang+'_'+form,engine:privateFile&&voiceMode==='edge'?'local':voiceMode,voice:activeVoice()},token=speechId
   let usedEngine=voiceMode
   clearTimeout(timeout);ttsBusy=true
   status.hidden=false;status.textContent=choose('Synthesizing…','正在合成…')
   function finish(failed){
     if(token!==speechId)return
     clearTimeout(ttsTimer)
     if(speaking){speaking.pause();speaking=null}
     dropURL();ttsBusy=false
     status.textContent=failed?choose('Speech unavailable','语音暂不可用'):usedEngine==='local'&&voiceMode!=='local'?choose('Offline voice · 离线','离线语音'):choose('Synthesized','合成语音')
     timeout=setTimeout(closeBubble,failed?5200:activePeek?.action?6300:1600)
   }
   // Slow cold VoxCPM loads and a local fallback may legitimately exceed the
   // old one-minute budget. Backend Vox deadlines are separately bounded.
   ttsTimer=setTimeout(()=>{finish(true);speechId++},140000)
   try{
     let bytes
     let mime='audio/wav'
     if(native){
       const result=await bridge.speech(job)
       if(result&&typeof result==='object'&&!ArrayBuffer.isView(result)&&!Array.isArray(result)&&result.bytes){
         bytes=result.bytes;mime=result.mime||mime;usedEngine=result.engine||usedEngine
       }else bytes=result
     }
     else{
       const response=await fetch(base+'speech',{method:'POST',headers:{'Content-Type':'application/json','X-Lux-Speech':'local'},body:JSON.stringify(job)})
       if(!response.ok)throw Error('Speech unavailable')
       bytes=await response.arrayBuffer();mime=response.headers.get('content-type')||mime;usedEngine=response.headers.get('x-lux-engine')||usedEngine
     }
     if(dead||speechId!==token||bubble.hidden||webSleep)return
     clearTimeout(ttsTimer)
     const clip=new Blob([bytes],{type:mime})
     speechURL=URL.createObjectURL(clip)
     const a=speaking=new Audio(speechURL)
     clip.arrayBuffer().then(buffer=>new OfflineAudioContext(1,1,24000).decodeAudioData(buffer))
       .then(pcm=>{if(speaking===a&&speechId===token)levels=energySamples(pcm.getChannelData(0),pcm.sampleRate)})
       .catch(()=>{}) // Unsupported decoders should never block narration.
     a.volume=volume;a.onended=()=>finish(false);a.onerror=()=>finish(true)
     status.textContent=usedEngine==='local'&&voiceMode!=='local'?choose('Offline voice · 离线','离线语音'):choose('Synthesized','合成语音')
     await a.play()
   }catch{finish(true)}
 }
 function readAloud(line){
   hide();silence();play('listen');say(line,'reply',9000)
   if(lang==='off'||!volume){status.hidden=false;status.textContent=choose('Muted','已静音');return}
   synthesize(line,true)
 }

 let walk=null,walkTicket=0,due=0
 const waitToWalk=()=>{due=now()+28000+Math.random()*36000}
 function stopWalk(settle=false){
   ++walkTicket
   if(walk){walk=null;if(act==='run'){if(settle)play('idle_in');else{act='idle';epoch=now();stage.dataset.action='idle'}}}
   waitToWalk()
 }
 async function walkNow(dir=0,manual=false){
   if(!rig||walk||drag||webSleep||document.hidden||!panel.hidden||act==='rest'||angry)return
   if(!manual&&(act!=='idle'||!bubble.hidden||speaking||ttsBusy))return
   const ticket=++walkTicket
   waitToWalk()
   const rect=node.getBoundingClientRect()
   const area=native?await bridge.area().catch(()=>null):{x:rect.x,left:0,right:innerWidth-rect.width,size:rect.width}
   if(ticket!==walkTicket||!area||dead||drag||!panel.hidden||document.hidden||webSleep)return
   const plan=planWalk(area,dir)
   if(!plan)return
   if(manual){closeBubble();silence()}
   play('run',manual);walk=plan
 }
  function gaitClock(gait,phase){
   if(gait==='run_homeguard_in')return GAITS.run_homeguard_in.duration*Math.max(0,Math.min(1,phase))
   const g=GAITS[gait]||GAITS.run_base
   return g.duration*(phase-Math.floor(phase))
  }
  function disposeGpu(){
   gpuAttempt++
   clearTimeout(gpuRecoveryTimer);gpuRecoveryTimer=0
   gpuRetryCount=0
   if(gpu){try{gpu.destroy()}catch{}gpu=null}
   gpuFor='';gpuRenderer='';gpuHdrFormat='';gpuInternalLabel='';delete stage.dataset.gpuClip;delete stage.dataset.gpuClipStandin;delete stage.dataset.gpuNativeEmitterBoost;delete stage.dataset.gpuStaffStowed;delete stage.dataset.gpuGait;delete stage.dataset.gpuClipCount;gpuCanvas.style.display='none'
  }
  async function startGpu(f,data,model,token){
   if(!gpuMode||dead||!data||!model)return
   const attempt=++gpuAttempt
   if(gpu){try{gpu.destroy()}catch{}gpu=null}
   clearTimeout(gpuRecoveryTimer);gpuRecoveryTimer=0
   gpuRenderer='';gpuHdrFormat='';gpuInternalLabel=''
   gpuFor='';delete stage.dataset.gpuClip;delete stage.dataset.gpuClipStandin;delete stage.dataset.gpuNativeEmitterBoost;delete stage.dataset.gpuStaffStowed;delete stage.dataset.gpuGait;delete stage.dataset.gpuClipCount;stage.dataset.gpuContext='loading'
   try{
    const bitmap=await createImageBitmap(new Blob([model.image]))
    if(dead||!gpuMode||attempt!==gpuAttempt||token!==loadID||f!==form)return
    const dim=Math.round(650*gpuScale),c=document.createElement('canvas');c.id='gpu';c.width=dim;c.height=dim;c.setAttribute('aria-hidden','true');c.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block;filter:drop-shadow(0 2px 2px #23193333)'
    c.addEventListener('webglcontextlost',event=>{event.preventDefault();if(gpuFor!==f||gpuCanvas!==c||dead)return;gpuFor='';gpuRenderer='';gpuHdrFormat='';gpuInternalLabel='';stage.dataset.gpuContext='lost';clearTimeout(gpuRecoveryTimer);gpuRecoveryTimer=setTimeout(()=>{if(!dead&&gpuModel?.f===form)startGpu(form,gpuModel.data,gpuModel.model,loadID)},350)})
    gpuCanvas.replaceWith(c);gpuCanvas=c
    const next=await createRenderBackend({backend:'webgl2',canvas:c,arrayBuffer:data,image:bitmap,form:f,powerPreference:gpuPower==='high'?'high-performance':gpuPower==='low'?'low-power':'default',renderScale:gpuUpscale})
    if(dead||!gpuMode||attempt!==gpuAttempt||token!==loadID||f!==form){next.destroy();return}
    gpu=next;gpuFor=f;rig=next;applyLighting();gpuRetryCount=0;stage.dataset.gpuContext='ok'
    const adapter=next.adapterInfo();gpuRenderer=adapter.renderer;gpuHdrFormat=adapter.hdrFormat;gpuInternalLabel=adapter.internalWidth+'×'+adapter.internalHeight
    stage.dataset.gpuRenderer=adapter.renderer;stage.dataset.gpuVendor=adapter.vendor;stage.dataset.gpuBackend=next.id;stage.dataset.gpuPower=gpuActivePower||gpuPower;stage.dataset.gpuScale=String(gpuScale);stage.dataset.gpuBuffer=dim+'x'+dim;stage.dataset.gpuVersion=adapter.version;stage.dataset.gpuInternalBuffer=adapter.internalWidth+'x'+adapter.internalHeight;stage.dataset.gpuUpscale=String(gpuUpscale);stage.dataset.gpuUpscaler=adapter.upscaler;stage.dataset.hdrFormat=adapter.hdrFormat;stage.dataset.gpuRecovery=adapter.contextRecovery;stage.dataset.gpuValidationScope=adapter.validationScope.join(',');stage.dataset.gpuClipCount=String(adapter.animationCount)
    if(native&&bridge?.gpuInfo)bridge.gpuInfo().then(info=>{gpuDiag=info;if(!gpuPending&&info?.requested){gpuPower=info.requested;save()}gpuActivePower=info?.preference||gpuActivePower;gpuPending=!!gpuActivePower&&gpuPower!==gpuActivePower;if(gpuActivePower)stage.dataset.gpuPower=gpuActivePower;stage.dataset.gpuInventory=(info?.devices||[]).map(d=>`${d.active?'* ':''}${d.deviceString||d.driverVendor||''} (${d.vendorId}/${d.deviceId})`).join(' | ');stage.dataset.gpuFeatures=JSON.stringify(info?.features||{});if(!panel.hidden&&tab===3)openMenu(3)}).catch(()=>{})
   }catch(e){if(attempt!==gpuAttempt)return;gpu=null;gpuFor='';console.warn('Lux GPU portrait',String(e));if(gpuRetryCount<2&&!dead&&token===loadID){gpuRetryCount++;stage.dataset.gpuContext='retrying';gpuRecoveryTimer=setTimeout(()=>{gpuRecoveryTimer=0;if(!dead&&gpuModel?.f===form&&token===loadID)startGpu(form,data,model,token)},800*gpuRetryCount)}else stage.dataset.gpuContext='error'}
  }
 function updateDragWindow(){
   if(!drag?.moving)return
   const at=native?{x:window.screenX,y:window.screenY}:{x:node.getBoundingClientRect().left,y:node.getBoundingClientRect().top}
   const dx=at.x-drag.lastWinX,dy=at.y-drag.lastWinY,moved=Math.hypot(dx,dy)
   if(moved<=0)return
   drag.lastWinX=at.x;drag.lastWinY=at.y;drag.distance+=moved
   const elapsed=Math.max(16,now()-drag.started),speed=drag.distance/(elapsed/1000)
   drag.speed=speed
   const current=drag.gait==='run_homeguard_in'?'run_homeguard':drag.gait
   const next=gaitForSpeed(speed,drag.size,current)
   if(next!==current){
    if(next==='run_homeguard'){drag.gait='run_homeguard_in';drag.phase=0}
    else{drag.gait=next;drag.phase=drag.phase-Math.floor(drag.phase)}
   }
   drag.phase+=moved/(drag.size*GAITS[drag.gait].stride)
   if(drag.gait==='run_homeguard_in'&&drag.phase>=1){
    // IN has its own grounded push-off stride; carry only the travelled
    // overshoot into the loop, converted to the loop's larger glide unit.
    const carry=(drag.phase-1)*drag.size*GAITS.run_homeguard_in.stride
    drag.gait='run_homeguard';drag.phase=carry/(drag.size*GAITS.run_homeguard.stride)
   }
   if(Math.abs(dx)>.1)drag.turn+=(Math.sign(dx)-drag.turn)*.28;else drag.turn*=.96
 }
 function advance(ms){
   if(drag?.moving&&act==='drag'){
    updateDragWindow()
    if(drag.gait==='run_homeguard_in'&&drag.phase>=1){
     const carry=(drag.phase-1)*drag.size*GAITS.run_homeguard_in.stride
     drag.gait='run_homeguard';drag.phase=carry/(drag.size*GAITS.run_homeguard.stride)
    }
    return {time:gaitClock(drag.gait,drag.phase),turn:drag.turn||0,done:false}
   }
   if(!walk||act!=='run')return
   const approach=walk.kind==='approach'
   const p=approach?approachStep(walk,ms-epoch):walkStep(walk,ms-epoch)
   if(native)send('walk',approach?{x:p.x,y:p.y}:p.x)
   else {
    node.style.left=Math.max(0,Math.min(innerWidth-node.offsetWidth,p.x))+'px'
    if(approach)node.style.top=Math.max(0,Math.min(innerHeight-node.offsetHeight,p.y))+'px'
   }
   if(p.done){
    const finished=walk;walk=null
    if(finished.inspect){announceFile(finished.inspect);return}
    play('idle_in');return
   }
   return p
  }
 function speak(cue){
   if(lang==='off'||!volume)return
   let rows=bank[lang],a=rows[form+':'+cue]||rows['General:'+cue]
   if(!a?.length)return
   silence()
   const tag=form+lang+cue
   let i=Math.floor(Math.random()*a.length)
   if(i===used.get(tag))i=(i+1)%a.length
   used.set(tag,i)
   const audio=speaking=new Audio(base+'voice/'+a[i]+'.ogg')
   audio.volume=volume;audio.onended=()=>{if(speaking===audio)speaking=null}
   audio.play().catch(()=>{if(speaking===audio)speaking=null})
 }
 // A short low attack with two inharmonic tails, like a metal staff on stone.
 function tapTone(){
   if(!sound||lang==='off'||!volume)return
   try{
    const a=audioCtx??=new AudioContext();if(a.state==='suspended')a.resume().catch(()=>{})
    const t=a.currentTime
    for(const [f,g,d] of [[143,.13,.11],[357,.045,.13],[863,.015,.055]]){
      const osc=a.createOscillator(),gain=a.createGain()
      osc.frequency.value=f;gain.gain.setValueAtTime(.0001,t);gain.gain.linearRampToValueAtTime(volume*g,t+.002);gain.gain.exponentialRampToValueAtTime(.0001,t+d)
      osc.connect(gain).connect(a.destination);osc.start(t);osc.stop(t+d+.01)
    }
   }catch{}
 }
  function closeBubble(){
    if(ttsBusy)silence()
    clearTimeout(timeout);bubble.hidden=true
    const stale=activePeek;activePeek=null
    if(stale?.id&&native)send('releasePeek',stale.id)
    const pic=bubble.querySelector('img')
    pic.onerror=null;pic.removeAttribute('src')
  }
  function say(line,gif,ms=4900,peek=null){
    if(ttsBusy)silence()
    status.hidden=true
    if(activePeek?.id&&activePeek.id!==peek?.id&&native)send('releasePeek',activePeek.id)
    activePeek=peek
   const key=Object.hasOwn(lookup,gif)?gif:(actionPortrait[act]||'listen')
   face=key
   bubble.querySelector('span').textContent=line||caption(key,zh)
   const pic=bubble.querySelector('img')
   pic.hidden=false;pic.alt=label(key,zh)
   pic.onerror=()=>{pic.onerror=null;pic.src=base+'art/lux.webp'}
   pic.src=art(key)
   bubble.hidden=false;clearTimeout(timeout);timeout=setTimeout(closeBubble,ms)
 }
 function preview(key){
   if(!Object.hasOwn(lookup,key))return
   hide()
   if(key==='spark')return fury()
   if(key==='peace')temper.calm()
   play(lookup[key][3],true)
   say(caption(key,zh),key)
 }
 function hide(){panel.hidden=true;if(tab===4)choices.replaceChildren();id('#hit').style.pointerEvents='auto'}
 function play(a,voice=false,rage=false){
   if(a!=='idle'&&invitation){
     invitation=null
     if(activePeek?.action)closeBubble()
   }
   if(walk&&a!=='run')stopWalk()
   if(!walk&&a!=='run')++walkTicket
   if((act==='rest'||act==='nap')&&a==='listen')a='wake'
   const waking=a==='wake'?Math.max(0,1.55-(now()-epoch)/1000):0
   act=a;stage.dataset.action=a;face=rage?'spark':(actionPortrait[a]||'idle');epoch=now()-waking*1000;angry=rage;runId++
   if(a!=='run'&&a!=='idle'){
     next=epoch+32000+Math.random()*35000
     shareAfter=Math.max(shareAfter,epoch+18000)
   }
   clearTimeout(voiceTimer);clearTimeout(secondaryTimer)
   if(voice){
     silence()
     if(a==='castR')voiceTimer=setTimeout(()=>speak('R'),460)
     else{
       const cue=({castQ:'Q',castW:'W',castE:'E',strike:lang==='en'?'Attack':'Strike',laugh:'Laugh',taunt:'Taunt',joke:'Joke',run:'Move',arrive:form==='Light'?(lang==='en'?'Opening':'First'):'Change'})[a]
       if(cue)speak(cue)
 if(a==='castE')secondaryTimer=setTimeout(()=>{if(act==='castE')speak('E2')},gpuActionDuration(a)*740)
     }
   }
   if(a==='rest'||a==='nap')silence()
 }
 async function change(f,initial=false){
   if(!forms.includes(f))return
   recent=''
   stopWalk();silence();hide();closeBubble();const ticket=++loadID
   if(f!==form)disposeGpu()
   try{
     if(!rig||form!==f){
       let data
       if(native){let bytes=await bridge.model(f);data=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}
       else {const response=await fetch(base+'models/'+f+'.glb');if(!response.ok)throw Error('model');data=await response.arrayBuffer()}
       if(dead||ticket!==loadID)return
       await initEffects()
       const model=unpack(data)
       if(dead||ticket!==loadID)return
       // No CPU/Canvas2D rig is constructed for 1.2.1. This small timing
       // facade keeps the existing UI timers while the WebGL2 preview loads.
       gpuModel={f,data,model}
       rig={duration:a=>fallbackDuration(a)}
     }
      form=f;stage.style.setProperty('--accent',tones[f][0]);updateNameplate()
       if(gpuMode&&gpuModel?.f===f)startGpu(f,gpuModel.data,gpuModel.model,ticket)
     send('form',f);save();play(initial?'idle':'arrive',!initial)
     if(initial){due=now()+15000+Math.random()*7500;send('ready');const hello=choose('I’m Lux. Right-click to choose an element.','我是拉克丝。右键可以选择元素。');say(hello,'hello',3600);synthesize(hello)}
     else say(intro(form,zh),'change',4050)
   }catch(e){if(!dead&&ticket===loadID){say(choose('Could not open the '+f+' model. Choose another form.','无法加载模型，请选择其他形态。'),'concern',9000);send('ready');console.warn('Lux model',f,String(e))}}
 }
 function fury(){
   if(!allow){play('taunt',true);say(choose('You’re testing my patience. The staff stays down.','你在试探我的耐心。法杖先放下。'),'spark');return}
   play('castR',true,true);say(caption('spark',zh),'spark',3250)
 }
 function poke(){
   tapTone()
   if(act==='rest'||act==='nap'){play('listen');say(choose('Back to our experiment?','继续我们的实验吗？'),'wake');return}
   if(angry&&act==='castR')return
   const mood=temper.tap(now(),allow)
   if(mood==='rage')return fury()
   if(mood==='warn'){play('taunt');say(caption('warn',zh),'warn');return}
   if(mood==='cool'){play('listen');say(choose('Let’s give the room a moment to cool down.','先让房间凉快一会儿。'),'peace');return}
   const key=['listen','wonder','smile'][runId%3]
   play(lookup[key][3]);say(caption(key,zh),key,3200);synthesize(caption(key,zh))
 }
  function pastime(row){
   const [action,,,,en,ch]=row
   hide();play(action,true)
   const line=choose(en,ch)
   say(line,actionPortrait[action],3600)
   if(action!=='nap')synthesize(lang==='zh'?ch:en)
  }
  function express(invite=false){
   hide();silence()
   const [gesture,portrait,en,ch,action]=reflect(form,new Date().getHours(),recent,invite)
   recent=''
   shareAfter=now()+130000+Math.random()*95000
   play(gesture)
   if(action)invitation={action,until:now()+26000}
   say(choose(en,ch),portrait,action?10500:6100,action?{action}:null)
   if(action){
     const accept=document.createElement('strong')
     accept.textContent=choose('▸ Yes','▸ 好呀')
     bubble.querySelector('span').append(' ',accept)
   }
   synthesize(lang==='zh'?ch:en)
  }
  function answer(yes){
   const action=invitation?.action
   invitation=null
   hide();closeBubble();silence()
   if(yes&&action){
     const row=pastimes.find(x=>x[0]===action)
     if(row)return pastime(row)
     play(action)
     return
   }
   play('listen')
   say(choose('All right. I’ll save it for later.','好，那就留到下次吧。'),'peace',3200)
  }
  function local(q){
   const text=q.trim()
   shareAfter=Math.max(shareAfter,now()+18000)
   if(/^(thoughts?|express|how are you[?]?|what are you thinking[?]?|心情|说说心里话|想什么|在想什么|你在想什么[？?]?|你好吗[？?]?)$/i.test(text))return express()
   if(/^(invite|invitation|邀请|邀请我)$/i.test(text))return express(true)
   if(invitation&&now()<invitation.until){
     if(/^(yes|ok|sure|go ahead|好|好的|好呀|好啊|可以|来吧|行)$/i.test(text))return answer(true)
     if(/^(no|later|not now|不了|下次|等一下|以后再说)$/i.test(text))return answer(false)
   }
   const line=q.trim().match(/^(?:speak|say|朗读|说)\s+([\s\S]+)/i)
   if(line)return readAloud(line[1])
   if(/^(walk|move|walk left|walk right|散步|走动|向左|向右)$/i.test(q.trim()))return walkNow(/left|左/i.test(q)?-1:/right|右/i.test(q)?1:0,true)
    if(/^(stop|停下|停止移动)$/i.test(text)){stopWalk(true);silence();closeBubble();invitation=null;shareAfter=Math.max(shareAfter,now()+24000);next=now()+32000;if(Object.hasOwn(lengths,act)||act==='dance'||act==='play')play(act==='rest'||act==='nap'?'wake':'idle');return}
   const request=pastimes.find(row=>row[3].test(q.trim()))
   if(request)return pastime(request)
   if(/^(gif|gifs|portraits|表情)$/i.test(q.trim()))return openMenu(4)
   const expression=directPortrait(q)
   if(expression)return preview(expression)
   const r=reaction(q,zh,form)
   if(r.form)return change(r.form)
   if(r.rage)return fury()
   if(r.calm)temper.calm()
   play(r.act,true)
   say(r.line,r.calm?'peace':r.gif)
    if(!['castQ','castW','castE','castR','arrive','strike','laugh','taunt','joke','rest'].includes(r.act))synthesize(r.line)
  }
  function announceFile(m){
    // Existing previews stay on the machine, even with online speech selected.
    if(dead||webSleep||act==='rest'||angry||drag)return
    play('ponder')
    const spoken=fileLine(m,zh)
    const canOpen=Boolean(m.id&&m.info?.openable)
    say(spoken+(canOpen?choose('  ▸ Click to open','  ▸ 点气泡打开原件'):''),'discovery',12400,canOpen?{id:m.id}:null)
    synthesize(spoken,false,true)
  }
  async function inspectFile(m){
    if(act==='rest'||angry||webSleep||drag||!panel.hidden)return
    hide()
    // Only the native companion has a desktop position to walk to. Harness
    // overlays and non-desktop watched folders still get the spoken remark.
    if(!native||!m.icon||!rig||drag||document.hidden){announceFile(m);return}
    if(walk)stopWalk()
    const ticket=++walkTicket
    waitToWalk()
    const area=await bridge.area().catch(()=>null)
    if(ticket!==walkTicket||dead||drag||angry||act==='rest'||!panel.hidden||document.hidden||webSleep)return
    const spot=spotBeside(m.icon,area)
    const plan=spot&&planApproach(area,spot)
    if(!plan){announceFile(m);return}
    const notice=choose('A new file! I’ll go and take a look.','有新文件！我这就过去看看。')
    play('run')
    say(notice,'discovery',6400)
    synthesize(notice)
    walk={...plan,inspect:{file:m.file,count:m.count,info:m.info,id:m.id}}
  }
  function event(m){
   if(dead)return
   if(m.kind==='environmentLight'){if(desktopLight)environment.target(m.value);return}
   if(m.kind==='pointer'){
     pointer(m.x,m.y)
     const el=dom.elementFromPoint?.(m.x*innerWidth,m.y*innerHeight)
     const hot=Boolean(drag||el?.closest('#hit,#bubble,#panel')||(!el&&m.x>.33&&m.x<.67&&m.y>.28&&m.y<.93))
     if(hot!==wasHot){wasHot=hot;send('hot',hot)}
   }
   if(m.kind==='pause'){stopWalk();silence();return}
   if(m.kind==='menu')openMenu()
   if(m.kind==='watchState'){watching=m.value;if(!panel.hidden)openMenu(3)}
   if(m.kind==='watching'){hide();say(choose('I’ll notice new names in ','我会留意新文件名 · ')+m.value,'watch')}
   if(m.kind==='unavailable')say(choose('That folder is unavailable. I stopped watching it.','无法访问该文件夹，已停止观察。'),'concern')
    if(m.kind==='file'&&act!=='rest'&&!angry)inspectFile(m).catch(()=>announceFile(m))
   if(m.kind==='say'){hide();local(m.value)}
   if(m.kind==='reply'){hide();silence();play('listen');say(m.value,'reply',14000);synthesize(m.value)}
   if(respond&&panel.hidden&&act!=='rest'&&!angry&&!drag){
     if(m.kind==='thinking'&&act==='idle'){play('ponder');say(caption('think',zh),'think',3500)}
     if(['idle','ponder'].includes(act)){
       if(m.kind==='complete'){play('bow');say(caption('victory',zh),'victory',3900)}
       if(m.kind==='interrupted'){play('listen');say(choose('We’ve paused. I’ll wait for your signal.','我们先停一下，等你示意。'),'listen',3600)}
       if(m.kind==='problem'){play('listen');say(choose('That didn’t finish. Let’s check the message in Harness.','任务没有完成。看看 Harness 的提示吧。'),'concern',4700)}
     }
   }
 }
 function btn(title,fn,props={}){
   let b=document.createElement('button')
   if(props.wide)b.classList.add('wide')
   if(props.on)b.classList.add('on')
   if(props.tone){let i=document.createElement('i');i.style.setProperty('--swatch',props.tone);b.append(i)}
   if(props.k){let s=document.createElement('strong');s.textContent=props.k;b.append(s)}
   b.append(document.createTextNode(title));b.onclick=fn
   if(props.title)b.title=props.title
   ;(props.nav?id('nav'):choices).append(b)
 }
  function updateNameplate(){
   const name=zh?'大元素使 拉克丝':'Elementalist Lux',kind=zh?cn[forms.indexOf(form)]+'形态':form+' Form'
   id('#label').textContent=name+'  ·  '+kind
   hit.setAttribute('aria-label',zh?'大元素使 拉克丝，当前形态：'+cn[forms.indexOf(form)]:name+', '+form+' form')
  }
 function note(t){let p=document.createElement('p');p.className='wide';p.textContent=t;choices.append(p)}
 function openMenu(section=tab){
   stopWalk();tab=section;const current=bubble.hidden?(angry?'spark':actionPortrait[act]||'idle'):face;closeBubble();panel.hidden=false;panel.scrollTop=0;id('#hit').style.pointerEvents='none'
   id('h1').textContent=choose('Elementalist Lux','大元素使 拉克丝')
   id('header small').textContent=(zh?cn[forms.indexOf(form)]:form)+'   /   '+label(current,zh)
   id('form input').placeholder=choose('Try “time”, “play”, “sorry” …','试试「时间」「玩耍」「对不起」…')
   choices.replaceChildren();choices.classList.toggle('portraits',tab===4);id('nav').replaceChildren()
   ;(zh?['形态','动作','声音','桌面','表情']:['Forms','Actions','Voice','Desk','GIFs']).forEach((title,i)=>btn(title,()=>openMenu(i),{nav:true,on:tab===i}))
   function toggle(title,on,update){btn((on?'✓  ':'○  ')+title,()=>{update(!on);save();openMenu()},{on,wide:true})}
   if(tab===0)forms.forEach((f,i)=>btn(zh?cn[i]+'  '+f:f,()=>change(f),{tone:tones[f][0],on:f===form,title:zh?cn[i]+'形态 · '+f+' form':f+' form · '+cn[i]}))
   if(tab===1){
     const sleeping=act==='rest'||act==='nap'
     const rows=[['Q','Light Binding','光之束缚','castQ'],['W','Barrier','曲光屏障','castW'],['E','Singularity','透光奇点','castE'],['R','Final Spark','终极闪光','castR'],['✧','Trace stars','绘制星图','trace'],['✧','Staff orbit','旋杖','spin'],['✧','Bow','致意','bow'],['✧','Listen','倾听','listen'],['✧',sleeping?'Wake':'Sleep',sleeping?'醒来':'睡觉',sleeping?'listen':'rest'],['','Dance','舞蹈','dance'],['','Laugh','大笑','laugh'],['','Joke','玩笑','joke'],['','Flourish','挥杖','flourish']]
     btn(choose('Take a walk','散步'),()=>{hide();walkNow(0,true)},{wide:true})
     btn(choose('Share a thought','说说心里话'),()=>express())
     btn(choose('Invite me','邀请我'),()=>express(true))
     for(const row of pastimes)btn(choose(row[1],row[2]),()=>pastime(row))
     for(const [k,en,ch,a] of rows)btn(choose(en,ch),()=>{
       const key=sleeping&&a==='listen'&&en==='Wake'?'wake':actionPortrait[a]
       hide();play(a,true);say(caption(key,zh),key)
     },{k})
   }
    if(tab===2){
      for(const [v,title] of [['zh','中文语音'],['en','English'],['off','Mute · 静音']])btn(title,()=>{lang=v;save();silence();speak('Move');openMenu()},{on:lang===v})
      btn(choose('Play line','试听'),()=>speak(form==='Light'?'Move':'Change'))
      if(lang!=='off'){
        const sample=()=>lang==='zh'?'你好，我是拉克丝。今天想探索什么？':'Hello, I am Lux. What shall we explore today?'
        btn(choose('Lux game voice · Local VoxCPM2','拉克丝原声克隆 · 本地 VoxCPM2'),()=>{voiceMode='voxcpm';save();if(native)send('voiceMode',voiceMode);readAloud(sample())},{on:voiceMode==='voxcpm',wide:true})
         for(const [id,title] of voiceChoices[lang])btn(title,()=>{voiceMode='edge';neuralVoice=id;neuralVoices[lang]=id;save();if(native)send('voiceMode',voiceMode);readAloud(sample())},{on:voiceMode==='edge'&&activeVoice()===id})
        btn(choose('Lightweight offline voice · ZipVoice','轻量离线原音 · ZipVoice'),()=>{voiceMode='local';save();if(native)send('voiceMode',voiceMode);readAloud(sample())},{on:voiceMode==='local',wide:true})
      }
      const slider=document.createElement('input');slider.type='range';slider.min=0;slider.max=100;slider.setAttribute('aria-label','Volume');slider.value=volume*100;slider.className='wide'
      slider.oninput=()=>{volume=Number(slider.value)/100;if(speaking)speaking.volume=volume;save()};choices.append(slider)
      toggle(choose('Read replies and discoveries aloud','自动朗读回复与发现'),narrate,v=>{narrate=v;if(!v)silence()})
      btn(choose('Test synthesized speech','试听合成语音'),()=>readAloud(lang==='zh'?'我发现了一份新文件，我们一起看看吧。':'I noticed something new. Shall we look at it together?'),{wide:true})
      toggle(choose('Staff tap sound','杖柄轻叩声'),sound,v=>{sound=v;if(v)tapTone()})
    btn(zh?'Interface · English':'界面 · 中文',()=>{zh=!zh;save();updateNameplate();openMenu()},{wide:true})
      note(choose('Default: local VoxCPM2 cloning of Lux’s game voice on this GPU (first load takes a moment). Online voices need network; ZipVoice is the lightweight fallback. Spells use original recordings.','默认用本机显卡上的 VoxCPM2 克隆游戏原声（首次载入稍慢，之后本机合成）；在线神经语音需要网络；ZipVoice 是轻量回退。施法与内置语音仍用游戏原声。'))
   }
   if(tab===3){
     if(native){
       btn((watching.includes('desktop')?'✓ ':'')+choose('Desktop','观察桌面'),()=>send('desktop'),{on:watching.includes('desktop')})
       btn(watching.includes('folder')?choose('Stop folder','停止观察'):choose('Folder…','选择目录…'),()=>send('folder'),{on:watching.includes('folder')})
       note(choose('New files get a short local preview. Only a click opens a file.','本地预览新增文件，点击气泡才会打开原件。'))
     }else note(choose('Use /lux desktop in Harness to open the desktop companion and enable local file discovery.','在 Harness 输入 /lux desktop 打开桌面模式和本地文件观察。'))
     toggle(choose('Walk when idle','空闲时散步'),roam,v=>{roam=v;stopWalk()})
     toggle(choose('Activities when idle','空闲时自主活动'),hobbies,v=>{hobbies=v;next=now()+32000})
     toggle(choose('Share thoughts when idle','空闲时主动表达'),expressive,v=>{expressive=v;shareAfter=now()+24000})
     toggle(choose('React to Harness turns','响应 Harness 任务'),respond,v=>respond=v)
     toggle(choose('Final Spark when provoked','生气时施放终极闪光'),allow,v=>allow=v)
     toggle(choose('Animate portraits','动态表情'),motion,v=>motion=v)
      if(native){
       toggle(choose('Match desktop lighting','跟随桌面光照'),desktopLight,followDesktop)
       note(choose('Uses a few nearby screen colors locally. No screenshots are saved. Turn off for steady studio lighting.','仅在本机采样窗口周围少量颜色，不保存截图。关闭后使用固定的柔和光照。'))
      }
      toggle(choose('Reduce light effects','减少光效'),quiet,v=>quiet=v)
      btn(choose('GPU preference · ','显卡偏好 · ')+({auto:choose('Auto','自动'),high:choose('High performance / discrete','高性能独显'),low:choose('Low power / AMD iGPU','低功耗 AMD 核显')})[gpuPower]+(gpuPending?choose(' · restart to apply',' · 重启后生效'):''),()=>{gpuPower=GPU_POWER_CYCLE[gpuPower];save();gpuPending=gpuActivePower?gpuPower!==gpuActivePower:true;if(native&&bridge?.setGpuPreference)bridge.setGpuPreference(gpuPower).then(r=>{gpuPending=!!r?.restartRequired;if(!panel.hidden&&tab===3)openMenu(3)}).catch(()=>{});openMenu(3)},{wide:true})
      btn(choose('Internal render scale · ','内部渲染倍率 · ')+Math.round(gpuScale*100)+'%',()=>{gpuScale=GPU_SCALE_CYCLE[gpuScale];save();if(gpuModel?.f===form)startGpu(form,gpuModel.data,gpuModel.model,loadID);openMenu(3)},{wide:true})
      btn(choose('Realtime spatial upscale · ','实时空间超分 · ')+(gpuUpscale<1?Math.round(gpuUpscale*100)+'% → 100%':'Off'),()=>{gpuUpscale=GPU_UPSCALE_CYCLE[gpuUpscale];save();if(gpuModel?.f===form)startGpu(form,gpuModel.data,gpuModel.model,loadID);openMenu(3)},{wide:true})
      if(native&&gpuPending)btn(choose('Restart ElemeLux to apply GPU preference','重启 ElemeLux 以应用显卡偏好'),()=>bridge?.relaunch?.(),{wide:true})
      if(native&&bridge?.nativeGpuProbes)btn(choose('Native GPU diagnostics · ','原生 GPU 诊断 · ')+(nativeProbeStatus||choose('Run OpenGL / Vulkan / DXR smoke tests','运行 OpenGL / Vulkan / DXR 冒烟测试')),async()=>{nativeProbeStatus=choose('Running…','运行中…');openMenu(3);try{const r=await bridge.nativeGpuProbes(),gl=!!r?.opengl?.shaderTest?.passed,vs=r?.vulkanSmokes||[],vp=vs.filter(x=>x?.passed).length,rt=(r?.dxrHardwareDevices||[]).length;nativeProbeStatus=choose(`${gl?'PASS':'FAIL'} OpenGL shader · ${vp}/${vs.length} Vulkan render · ${rt} unique hardware DXR-capable GPUs (diagnostic only)`,`${gl?'通过':'失败'} OpenGL 着色器 · ${vp}/${vs.length} Vulkan 离屏渲染 · ${rt} 张去重后的支持 DXR 的硬件显卡（仅诊断）`)}catch(e){nativeProbeStatus=choose('Diagnostic error','诊断失败')}openMenu(3)},{wide:true})
      note(choose('Actual adapter: ','实际渲染器：')+(gpuRenderer||'…')+choose(' · active GPU mode: ',' · 当前生效显卡模式：')+({auto:choose('Auto','自动'),high:choose('High performance','高性能独显'),low:choose('Low power / AMD iGPU','低功耗 AMD 核显')})[gpuActivePower||gpuPower]+' · HDR '+(gpuHdrFormat||'…')+' · '+choose('internal ','内部 ')+(gpuInternalLabel||'…')+choose(' · validation scope: NVIDIA and AMD only; Intel GPUs are excluded. Internal render scale above 100% is supersampling; below 100% uses the app\'s realtime Lanczos2 spatial upscaler, not a vendor SDK. GPU preference is applied at next app start via Electron DXGI adapter flags; Windows per-app graphics settings can override it.',' · 验证范围：仅 NVIDIA 与 AMD；不包含 Intel 显卡。内部倍率高于 100% 是超采样；低于 100% 使用应用内实时 Lanczos2 空间超分，不是显卡厂商 SDK。显卡偏好在下次启动时通过 Electron 的 DXGI 适配器参数应用；Windows 的应用图形设置可以覆盖它。'))
      btn(choose('Size · ','尺寸 · ')+size,()=>{size=({380:440,440:540,540:640,640:380})[size];save();resize();send('size',size);openMenu()})
     if(native)btn(choose('Web only','返回窗口'),()=>send('web'))
     else btn(choose('Recenter','归位'),()=>{node.style.left=node.style.top='';hide()})
   }
   if(tab===4){
     const picker=document.createElement('div');picker.className='portraitGroups'
     picker.setAttribute('role','group');picker.setAttribute('aria-label',choose('Portrait groups','表情分类'))
     sections.forEach(([title,cn],i)=>{
       const b=document.createElement('button');b.textContent=choose(title,cn)
       b.setAttribute('aria-pressed',String(i===group))
       b.onclick=()=>{group=i;openMenu(4);choices.querySelectorAll('.portraitGroups button')[i].focus({preventScroll:true})}
       picker.append(b)
     })
     choices.append(picker)
     for(const [key,en,ch] of portraits.slice(group*6,group*6+6)){
       const b=document.createElement('button'),im=document.createElement('img'),name=document.createElement('span')
       im.alt='';im.src=art(key,false);im.decoding='async'
       b.dataset.portrait=key;b.title=caption(key,zh)
       name.textContent=choose(en,ch);b.append(im,name)
       const animate=()=>{if(motion)im.src=art(key)}
       const still=()=>{im.src=art(key,false)}
       b.addEventListener('pointerenter',animate);b.addEventListener('pointerleave',still)
       b.onfocus=animate;b.onblur=still
       b.onclick=()=>preview(key);choices.append(b)
     }
   }
 }
 id('#close').onclick=hide
 id('form').onsubmit=e=>{e.preventDefault();const v=id('form input').value.trim();if(!v)return;id('form input').value='';hide();local(v)}
  bubble.onclick=()=>{
   const peek=activePeek
   if(peek?.action&&invitation?.action===peek.action)return answer(true)
   if(peek?.id)activePeek=null // keep this one valid for the openFile message
   closeBubble()
   if(peek?.id&&native)send('openFile',peek.id)
  }
 hit.oncontextmenu=e=>{e.preventDefault();openMenu()}
 hit.onkeydown=e=>{if(e.key==='Enter')openMenu();else if(e.key===' ')poke()}
 function pointer(x,y){
   if(angry)return
   goal.x=sat(x+.05)*2-1;goal.y=sat(y+.14)*2-1
 }
 hit.onpointerdown=e=>{
   if(e.button!==0)return
   stopWalk();e.preventDefault();hit.setPointerCapture(e.pointerId)
   drag={x:e.screenX,y:e.screenY,left:node.getBoundingClientRect().left,top:node.getBoundingClientRect().top,moving:false,
    started:now(),lastWinX:native?window.screenX:node.getBoundingClientRect().left,lastWinY:native?window.screenY:node.getBoundingClientRect().top,
    distance:0,phase:0,gait:'run_slow',turn:0,speed:0,size:node.getBoundingClientRect().width}
   if(native)send('dragStart')
 }
 hit.onpointermove=e=>{
   if(!drag)return
   const x=e.screenX-drag.x,y=e.screenY-drag.y
   if(!drag.moving&&Math.hypot(x,y)>6){
    drag.moving=true;drag.turn=x>=0?1:-1
    play('drag');closeBubble()
   }
   if(!native&&drag.moving){
     node.style.left=Math.max(0,Math.min(innerWidth-node.offsetWidth,drag.left+x))+'px'
     node.style.top=Math.max(0,Math.min(innerHeight-node.offsetHeight,drag.top+y))+'px'
   }
 }
 function release(click){
   if(!drag)return
   updateDragWindow()
   if(native)send('dragEnd')
   const moved=drag.moving;drag=null
   if(moved)play('idle_in');else if(click)poke()
 }
 hit.onpointerup=()=>release(true);hit.onpointercancel=hit.onlostpointercapture=()=>release(false)
 const onmove=e=>{
   let r=stage.getBoundingClientRect();if(r.width)pointer((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)
   if(native){
     const hot=Boolean(drag||e.composedPath().some(el=>[panel,bubble,hit].includes(el)))
     if(hot!==wasHot){wasHot=hot;send('hot',hot)}
   }
 }
 const keydown=e=>{if(e.key==='Escape'&&!panel.hidden)hide()}
 window.addEventListener('pointermove',onmove,{passive:true})
 window.addEventListener('keydown',keydown)
 function tick(ms){
   if(dead)return
   frame=requestAnimationFrame(tick)
   if(!rig||webSleep||document.hidden||ms-last<(act==='rest'?78:act==='idle'?47:30))return
   last=ms
   if(roam&&ms>due&&act==='idle'&&panel.hidden&&!drag&&bubble.hidden&&!speaking&&!ttsBusy)walkNow()
   const step=advance(ms)
   let elapsed=step?.time??(ms-epoch)/1000
   if(elapsed>=gpuActionDuration(act)&&!['rest','idle','drag','run'].includes(act)){
     if(['play','nap'].includes(act))recent=act
     if(act==='dance')play('idle_in');else play('idle')
     elapsed=0
   }
   if(act==='idle'&&panel.hidden&&!drag&&bubble.hidden&&!ttsBusy&&!speaking){
     if(expressive&&ms>shareAfter){express();elapsed=0}
     else if(hobbies&&ms>next){play(idleChoice());elapsed=0}
   }
   for(const a of ['x','y'])gaze[a]+=(goal[a]-gaze[a])*.16
   if(!gpu||gpuFor!==form)return
   const sample=environment.next(ms)
   if(sample!==undefined){lightSample=sample;applyLighting()}
   gpu.setIdleGaze?.(gaze.x,gaze.y)
   if(gpu.getIdleGaze)stage.dataset.gpuGazeImmediate=[gpu.getIdleGaze().x,gpu.getIdleGaze().y].map(v=>v.toFixed(3)).join(',')
   gpu.setSpeechMouth?.(articulation(speaking,levels))
   // Pure WebGL2 presentation: there is no Canvas2D portrait fallback.
   // Companion-only pastimes use the explicit authored-clip routes in gpu-actions.js.
   let gpuClip=gpuActionClip(act,gpu.clips)||(act==='arrive'?({Light:'Transform_End',Air:'Transform_Air',Fire:'Transform_Fire',Water:'Transform_Water',Nature:'Transform_Nature',Magma:'Transform_Magma',Ice:'Transform_Ice',Storm:'Transform_Storm',Dark:'transform_End_Dark',Mystic:'Transform_Mystic'})[form]:null)
   let gpuStandin=GPU_STANDIN_ACTIONS.has(act)
   if(!gpuClip){console.warn('Lux unknown GPU action',String(act),'→ Idle1');gpuClip='Idle1';gpuStandin=true}
   if(gpuClip!=='Dance'&&!gpu.clips.includes(gpuClip)){gpuClip='Idle1';gpuStandin=true}
   const t=Math.max(elapsed,0)
   const gait=(act==='run'?walk?.gait:act==='drag'?drag?.gait:null),gaitRoute=(act==='run'||act==='drag')?gpuGaitClip(gait,gpu.clips):null
   if(gaitRoute){gpuClip=gaitRoute.clip;gpuStandin=gpuStandin||gaitRoute.standin}
   const localTime=gaitRoute?gpuGaitTime(gait,t,gpu.duration(gpuClip)):t
   try{
    // Walk/travel clocks accumulate unconstrained cycle time. Loop the original
    // run clips here too, otherwise sampleClip clamps to the last key and the
    // walk freezes after its first stride.
    gpu.renderFrame(gpuClip,gpuFrameTime(gpuClip,localTime,gpu.duration(gpuClip)),!quiet,true,true,true,t,act,step?.turn||0,angry)
    stage.dataset.gpuClip=gpuClip;stage.dataset.gpuClipStandin=gpuStandin?'true':'false'
    const nativeBoost=gpu.lastFx?.nativeEmitterBoost;if(nativeBoost)stage.dataset.gpuNativeEmitterBoost=nativeBoost.mode;else delete stage.dataset.gpuNativeEmitterBoost;stage.dataset.gpuStaffStowed=gpu.lastFx?.staffStowed?'true':'false';if(gaitRoute&&gait)stage.dataset.gpuGait=gait;else delete stage.dataset.gpuGait
    const ex=gpu.expression;stage.dataset.gpuExpression=ex?[ex.closed,ex.mouth,ex.smile].map(v=>v.toFixed(3)).join(','):'0,0,0';const ig=gpu.getIdleGaze?.()||{x:0,y:0};stage.dataset.gpuIdleGaze=[ig.x,ig.y].map(v=>v.toFixed(3)).join(',');stage.dataset.gpuGazeGoal=[goal.x,goal.y].map(v=>v.toFixed(3)).join(',');stage.dataset.gpuGazeApp=[gaze.x,gaze.y].map(v=>v.toFixed(3)).join(',');stage.dataset.gpuSpeechMouth=String(gpu.getSpeechMouth?.()??0)
    if(angry&&act==='castR')stage.dataset.gpuAngryR='true';else delete stage.dataset.gpuAngryR
    if(gpuCanvas.style.display!=='block')gpuCanvas.style.display='block'
   }catch(e){console.warn('Lux GPU portrait',String(e));gpuAttempt++;try{gpu.destroy()}catch{}gpu=null;gpuFor=''}
 }
 let interval,previous=-1,polling=false
 async function poll(){
  if(polling||dead)return
  polling=true
  try{
    const res=await fetch(base+'pulse',{cache:'no-store'});if(!res.ok)return
    const info=await res.json();if(dead)return
    webSleep=!!info.desktop;node.style.display=webSleep?'none':'block'
    if(webSleep){stopWalk();silence()}
    else{
      if(!rig&&loadID===0)await change(form,true)
      if(previous!==info.id&&Date.now()-info.at<6000)event(info)
    }
    previous=info.id
  }catch{}finally{polling=false}
 }
 waitToWalk()
 if(native){send('voiceMode',voiceMode);bridge.listen(event);followDesktop(desktopLight);change(form,true)}
 else {poll();interval=setInterval(poll,1700)}
 frame=requestAnimationFrame(tick)
  return ()=>{dead=true;disposeGpu();cancelAnimationFrame(frame);clearInterval(interval);clearTimeout(timeout);silence();audioCtx?.close();node.remove();window.removeEventListener('keydown',keydown);window.removeEventListener('pointermove',onmove)}
}

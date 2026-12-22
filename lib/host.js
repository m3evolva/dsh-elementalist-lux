import {appendFileSync,createReadStream,existsSync,mkdirSync,statSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {homedir} from 'node:os'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'

export const name='elementalistLux'
export const inject=['webServer','commands','agentDefaultModel','llm']
// Pure session-event mapping for the DSH work cues. R32 restores the original
// 1.2.0 language: `thinking` starts study, `complete` / `interrupted` /
// `problem` ends it. source:'harness-task' distinguishes real task lifecycle
// events from an explicit /lux ask consultation.
export function harnessTerminalKind(reason){
  const kind=typeof reason==='string'?reason:reason?.kind
  return !kind||kind==='completed'?'complete':kind==='aborted'||kind==='interrupted'?'interrupted':'problem'
}
export function harnessTaskCue(active,event){
  if(event?.type==='turn/start')return {active:true,emit:active?null:{kind:'thinking',source:'harness-task',phase:'start'}}
  if(event?.type==='turn/end')return {active:false,emit:active?{kind:harnessTerminalKind(event.data?.reason),source:'harness-task',phase:'end',reason:event.data?.reason?.kind||'completed'}:null}
  return {active:Boolean(active),emit:null}
}
const base=dirname(dirname(fileURLToPath(import.meta.url)))
const home=process.env.DSH_HOME||join(homedir(),'.dsh')
const native=process.platform!=='linux'||Boolean(process.env.DISPLAY||process.env.WAYLAND_DISPLAY)
const rel=process.platform==='win32'?'electron.exe':process.platform==='darwin'?'Electron.app/Contents/MacOS/Electron':'electron'
const own=join(home,'elementalist-lux','electron-45.5.0')
async function electron(){
  for(const exe of [process.env.LUX_ELECTRON_PATH,join(base,'runtime','electron-45.5.0',rel),join(home,'electron',rel),join(own,rel)])
    if(exe&&existsSync(exe)&&statSync(exe).isFile())return exe
  const {downloadArtifact}=await import('@electron/get')
  const {extract}=await import('@electron-internal/extract-zip')
  const zip=await downloadArtifact({version:'45.5.0',artifactName:'electron',platform:process.platform,arch:process.arch})
  mkdirSync(own,{recursive:true});await extract(zip,{dir:own})
  return join(own,rel)
}
export async function consult(ctx,question,signal,form){
  const {provider,model}=ctx.agentDefaultModel.currentSelection()
  if(!provider||!model)throw Error('no default model')
  const controller=AbortSignal.timeout(45000)
  const options={provider,model,signal:signal?AbortSignal.any([controller,signal]):controller,
    system:'Speak as Elementalist Lux in her '+form+' form. You are a Demacian light mage and a perceptive young scientist in a new world. Wonder at unfamiliar technology and ask precise questions. You are warm, quietly witty and independent. Use one or two concise sentences in the language of the question. Do not claim to see files or the desktop. No actions or tools.',
    messages:[{role:'user',content:[{type:'text',text:question}]}]}
  const blocks=new Map()
  for await(const chunk of ctx.llm.stream(options)){
    if(chunk.type==='text-delta')blocks.set(chunk.index,(blocks.get(chunk.index)||'')+chunk.text)
    if(chunk.type==='block-end'&&chunk.block?.type==='text')blocks.set(chunk.index,chunk.block.text)
  }
  const text=[...blocks.entries()].sort((a,b)=>a[0]-b[0]).map(([,v])=>v).join('').trim()
  if(!text)throw Error('empty')
  return text
}
export function apply(ctx){
  let child=null,boot=null,ready=false,disposed=false,enabled=true,stopping=false,intentionalStop=false,state={id:0,kind:'idle'},form='Light'
  let speechState={value:'idle'},lastProblem='',overlayState=null,modelState=null
  const harnessTaskSessions=new Set()
  const pendingPersona=new Map();let personaSeq=0
  const diagnosticDir=join(home,'elementalist-lux');const diagnosticLog=join(diagnosticDir,'host-lifecycle.jsonl')
let restartTimer=null,watchdog=null,launchCount=0,restartCount=0,lastExit=null,lastHeartbeat=0,lastStderrTail='',helperPid=null,lastProactiveEvent=null
  try{if(existsSync(diagnosticLog)&&statSync(diagnosticLog).size>2*1024*1024)appendFileSync(join(diagnosticDir,'host-lifecycle.previous.jsonl'),'')}catch{}
  function log(event,detail={}){try{mkdirSync(diagnosticDir,{recursive:true});appendFileSync(diagnosticLog,JSON.stringify({at:new Date().toISOString(),pid:process.pid,event,...detail})+'\n')}catch{}}
  log('plugin-apply',{enabled,webOnly:process.env.LUX_WEB_ONLY==='1',base})
  const send=info=>{if(child?.connected)child.send(info,()=>{})}
  function signal(kind,value){
    const notice={kind,value,id:state.id+1,at:Date.now()}
    if(ready){send(notice);state={id:notice.id,kind:'idle'}}
    else state=notice
  }
  function diagnostics(){return {pid:helperPid,launchCount,restartCount,lastExit,lastHeartbeat:lastHeartbeat?new Date(lastHeartbeat).toISOString():null,stderrTail:lastStderrTail.slice(-1600),diagnosticLog}}
  function scheduleRestart(reason){
    if(disposed||stopping||!enabled||restartTimer||!native||process.env.LUX_WEB_ONLY==='1')return
    const delay=Math.min(30000,1000*Math.pow(2,Math.min(restartCount,5)));restartCount++
    log('restart-scheduled',{reason,delayMs:delay,restartCount})
    restartTimer=setTimeout(()=>{restartTimer=null;log('restart-fire',{reason,restartCount});launch('watchdog-'+reason)},delay);restartTimer.unref?.()
  }
  function stop(){
    stopping=true;enabled=false;ready=false;helperPid=null
    if(restartTimer){clearTimeout(restartTimer);restartTimer=null}
    if(watchdog){clearInterval(watchdog);watchdog=null}
    for(const [id,p] of pendingPersona){clearTimeout(p.timer);p.reject(new Error('Lux desktop stopped'));pendingPersona.delete(id)}
    if(harnessTaskSessions.size){send({kind:'interrupted',source:'harness-task',phase:'end',reason:'host-exit'});harnessTaskSessions.clear()}
    log('plugin-stop',{hasChild:Boolean(child)})
    if(!child)return
    const c=child;child=null
    if(c.connected)c.send({kind:'quit'},()=>{})
    setTimeout(()=>{if(c.exitCode===null)c.kill()},3000).unref()
  }
  function launch(reason='auto'){
    if(reason==='desktop-command'&&!disposed){enabled=true;stopping=false;intentionalStop=false}
    if(!native||disposed||stopping)return
    if(!enabled||child||boot)return
    log('launch-begin',{reason,launchCount:launchCount+1})
    boot=electron().then(exe=>{
      if(disposed||!enabled||stopping)return
      const env={...process.env,LUX_PARENT:'dsh',LUX_FORM:form,LUX_DIAGNOSTIC_DIR:diagnosticDir}
      delete env.ELECTRON_RUN_AS_NODE
      const p=child=spawn(exe,[join(base,'desktop','main.cjs')],{env,stdio:['ignore','ignore','pipe','ipc'],windowsHide:true})
      launchCount++;helperPid=p.pid;ready=false;intentionalStop=false;lastHeartbeat=Date.now();lastStderrTail=''
      log('spawn',{pid:p.pid,reason,launchCount,exe})
      let lost=false
      const loss=(code,signal)=>{if(lost||p!==child)return;lost=true;child=null;ready=false;speechState={value:'idle'};overlayState=null;helperPid=null;lastHeartbeat=0;lastExit={code,signal:signal||null,at:new Date().toISOString(),intentional:intentionalStop};log('helper-exit',{code,signal:signal||null,intentional:intentionalStop,stderrTail:lastStderrTail.slice(-3000),restartCount});if(!intentionalStop)scheduleRestart('helper-exit')}
      p.once('error',()=>loss(null,'spawn-error'));p.once('exit',(code,signal)=>loss(code,signal));p.once('disconnect',()=>loss(null,'ipc-disconnect'))
      p.stderr.setEncoding('utf8');p.stderr.on('data',chunk=>{lastStderrTail+=String(chunk);if(lastStderrTail.length>12000)lastStderrTail=lastStderrTail.slice(-10000);try{mkdirSync(diagnosticDir,{recursive:true});appendFileSync(join(diagnosticDir,'desktop-stderr.log'),String(chunk))}catch{}})
      p.on('message',m=>{
        if(child!==p||!m)return
        lastHeartbeat=Date.now()
        if(m.kind==='ready'){
          ready=true;restartCount=0
          const pending=state
          state={id:state.id+1,kind:'idle'}
          if(pending.kind!=='idle'&&Date.now()-pending.at<6000)send(pending)
          log('helper-ready',{pid:p.pid,launchCount})
          if(harnessTaskSessions.size)send({kind:'thinking',source:'harness-task',phase:'start',resumed:true})
        }
        if(m.kind==='heartbeat'){lastHeartbeat=Date.now();return}
        if(m.kind==='proactive'){lastProactiveEvent=m;log('proactive-'+m.phase,{say:m.say,form:m.form,model:m.model,thinkingMs:m.thinkingMs,proactiveCount:m.proactiveCount,error:m.error})}
        if(m.kind==='shutdown'){intentionalStop=true;log('intentional-shutdown',{pid:p.pid,reason:m.reason||'reported'});return}
        if(m.kind==='form'&&/^[A-Za-z]{2,9}$/.test(m.value))form=m.value
        if(m.kind==='speech-state')speechState=m
        if(m.kind==='model-state')modelState={ready:m.ready,state:m.state,model:m.model,modelId:m.modelId,quantization:m.quantization,models:m.models?.map(x=>({id:x.id,displayName:x.displayName,sha256:x.sha256,builtin:x.builtin}))}
        if(m.kind==='persona-reply'&&m.id&&pendingPersona.has(m.id)){const q=pendingPersona.get(m.id);pendingPersona.delete(m.id);clearTimeout(q.timer);if(m.error)q.reject(new Error(m.error));else q.resolve(m)}
        if(m.kind==='problem'){lastProblem=m.value;log('helper-problem',{value:m.value})}
        if(m.kind==='overlay-state'){
          overlayState={ready:m.ready,visible:m.visible,bounds:m.bounds,clip:m.clip,lastAction:m.lastAction,facingDeg:m.facingDeg,transforming:m.transforming,pointerInteractive:m.pointerInteractive,mousePassthrough:true,proactive:m.proactive,proactiveBusy:m.proactiveBusy,proactiveCount:m.proactiveCount,lastProactive:m.lastProactive||null,clickRegion:m.shape||null,clickRegionCheck:m.overlayShapeCheck||null,layout:m.layout||null}
          if(m.event==='loaded'||m.event==='load-failed'||m.event==='renderer-gone'||m.event==='overlay-recreated'||m.event==='visibility-recovered')log('overlay',{event:m.event,ready:m.ready,visible:m.visible,bounds:m.bounds,error:m.error})
        }
      })
    }).catch(err=>{lastExit={error:String(err?.message||err),at:new Date().toISOString()};log('launch-error',{message:String(err?.stack||err)});scheduleRestart('launch-error')}).finally(()=>boot=null)
  }
  if(process.env.LUX_WEB_ONLY!=='1'){
    launch('dsh-apply')
    watchdog=setInterval(()=>{
      if(disposed||stopping||!enabled||!native||intentionalStop)return
      if(!child&&!boot&&!restartTimer){log('watchdog-missing-helper');restartCount++;launch('watchdog-missing')}
      else if(child&&ready&&lastHeartbeat&&Date.now()-lastHeartbeat>45000){log('watchdog-stale-heartbeat',{pid:child.pid});lastExit={error:'stale-heartbeat',at:new Date().toISOString()};try{child.kill()}catch{}}
    },5000);watchdog.unref?.()
  }
  const mime={glb:'model/gltf-binary',webp:'image/webp',gif:'image/gif',ogg:'audio/ogg'}
  ctx.effect(()=>ctx.webServer.register({kind:'prefix',path:'/lux-99007',handler:(req,res)=>{
    const key=(req.url||'').split('?')[0].replace(/^\/lux-99007\//,'')
    if(req.method!=='GET'){res.writeHead(405);res.end();return}
    if(key==='pulse'){
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify({desktop:ready,form,speech:speechState,ui:overlayState,model:modelState,proactive:lastProactiveEvent,helper:diagnostics(),...state}));return
    }
    if(!/^(?:models\/[A-Za-z]+\.glb|art\/[a-z]+\.(?:webp|gif)|voice\/[A-Za-z0-9_]+\.ogg)$/.test(key)){
      res.writeHead(404);res.end();return
    }
    const path=join(base,key)
    if(!existsSync(path)){res.writeHead(404);res.end();return}
    res.writeHead(200,{'Content-Type':mime[key.split('.').pop()],'Content-Length':statSync(path).size,'X-Content-Type-Options':'nosniff','Cache-Control':'private, max-age=3600'})
    createReadStream(path).on('error',()=>res.destroy()).pipe(res)
  }}),'Lux media')
  const okay=text=>({kind:'success',text})
  const fail=text=>({kind:'error',text})
  ctx.effect(()=>ctx.commands.register({name:'lux',recordInput:false,description:'Elementalist Lux · 大元素使 拉克丝 · 原生 D3D12 桌面伴侣',input:{hint:'[Fire | R | angry R | zoom 125 | read | speak 你好 | ask … | desktop]'},
    handler:async({rawInput='',agent,signal:cancel})=>{
      const text=rawInput.trim(),cmd=text.toLowerCase()
      if(!text)return okay('Lux  路  /lux Fire  路  /lux read  路  /lux idle  路  /lux action r  路  /lux angry r  路  /lux zoom 125  路  /lux speak 你好  路  /lux ask …  路  /lux desktop')
      if(/^(?:(?:action|clip)\s+)?(read|reading|study|阅读|读书|idle|待机)$/.test(cmd)){
        if(!ready)return fail('Open the native Lux desktop companion before sending actions.')
        const value=/(?:idle|待机)$/.test(cmd)?'idle':'read'
        if(value==='read'&&!existsSync(join(base,'native','assets','runtime','lux-ward.bin')))
          return fail('Reading needs the supplied Elementalist Ward book. See native/READING.md.')
        send({kind:'action',value})
        return okay(value==='read'?'Lux · Reading（大元素使守卫之书）':'Lux · Idle')
      }
      if(/^zoom(?:\s|$)/.test(cmd)){
        if(!ready)return fail('Open the native Lux desktop companion to set zoom.')
        const input=cmd.slice(4).trim()
        const percent=input==='reset'?100:/^\d{2,3}%?$/.test(input)?parseInt(input,10):0
        if(percent<50||percent>200)return fail('Use /lux zoom 50 to 200 or /lux zoom reset.')
        send({kind:'zoom',value:percent})
        return okay('Lux zoom '+percent+'%')
      }
      if(/^(?:action )?(?:angry ?r|rage|angry)$/.test(cmd)){
        if(!ready)return fail('Open the native Lux desktop companion to cast Angry R.')
        send({kind:'action',value:'angryR'})
        return okay('Lux casts Angry R')
      }
const mouseActions={play:'play',dance:'Dance',laugh:'Laugh',joke:'Joke',taunt:'Taunt',flourish:'Idle4'}
      if(Object.hasOwn(mouseActions,cmd)){
        if(!ready)return fail('Open the native Lux desktop companion before choosing an action.')
        send({kind:'action',value:mouseActions[cmd]})
        return okay(cmd==='play'?'Lux · Play with light（原生 Idle4 与原始杖端光球 VFX）':'Lux · '+cmd)
      }
      if(/^[qwer]$/.test(cmd)){
        if(!ready)return fail('Open the native Lux desktop companion before casting.')
        send({kind:'action',value:cmd})
        return okay('Lux casts '+cmd.toUpperCase())
      }
      const moveMatch=/^(?:walk|move)(?:\s+(slow|base|haste|homeguard))?$/.exec(cmd)
      if(moveMatch){
        if(!ready)return fail('Open the native Lux desktop companion before moving her.')
        const gait=moveMatch[1]||'base',value='walk'+gait[0].toUpperCase()+gait.slice(1)
        send({kind:'action',value})
        return okay('Lux starts calibrated '+gait+' locomotion toward a free on-screen point.')
      }
      if(cmd.startsWith('face ')){
        if(!ready)return fail('Open the native Lux desktop companion before choosing her gaze.')
        const raw=text.slice(5).trim().toLowerCase(),named={front:0,user:0,用户:0,面前:0,right:90,右:90,back:180,away:180,背对:180,left:270,左:270}
        let deg=Object.hasOwn(named,raw)?named[raw]:/^[-+]?\d{1,3}$/.test(raw)?Number(raw):NaN
        if(!Number.isFinite(deg))return fail('Use /lux face <0–359>, or left / right / back / front. 0 faces the user, 180 looks away.')
        deg=((Math.round(deg)%360)+360)%360;send({kind:'facing',value:deg,reason:'harness'});return okay('Lux turns to '+deg+'° (0° faces the user; 180° looks away).')
      }
      if(/^(?:speak|say)\s+/.test(text)){
        if(!ready)return fail('Open the native Lux desktop companion before speaking.')
        const line=text.replace(/^(?:speak|say)\s+/i,'').trim().slice(0,250)
        if(!line)return fail('Give Lux a line to speak.')
        send({kind:'speak',value:line,seed:Date.now()%2147483647})
        return okay('Lux speaks with the '+form+' S1-mini voice: '+line)
      }
      if(/^stop(?: speaking)?$/.test(cmd)){
        if(ready)send({kind:'stopSpeaking'})
        return okay('Lux speech stopped.')
      }
      if(cmd==='desktop'){
        if(!native)return fail('Lux needs a local graphical desktop for the native D3D12/DXR companion.')
        if(!child&&!boot){intentionalStop=false;launch('desktop-command')}
        return okay('Lux · Starting the native D3D12/DXR desktop companion with local S1-mini speech.')
      }
      if(cmd==='status'){
        return okay(JSON.stringify({desktop:ready,form,speech:speechState.value,model:modelState?{ready:modelState.ready,model:modelState.model,modelId:modelState.modelId}:undefined,ui:overlayState?{ready:overlayState.ready,visible:overlayState.visible,clip:overlayState.clip,lastAction:overlayState.lastAction,facingDeg:overlayState.facingDeg,transforming:overlayState.transforming}:null,problem:lastProblem||undefined,helper:diagnostics()}))
      }
      if(cmd.startsWith('ask ')||cmd.startsWith('persona ')){
        if(!ready)return fail('Open the local Lux desktop companion before asking her independent personality model.')
        signal('thinking')
        const prompt=text.slice(cmd.startsWith('ask ')?4:8).slice(0,500)
        if(!prompt)return fail('Give Lux something to respond to.')
        const id='harness-'+(++personaSeq)
        try{
          const reply=await new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>{pendingPersona.delete(id);reject(new Error('Local personality model timed out.'))},60000)
            pendingPersona.set(id,{resolve,reject,timer});send({kind:'personaAsk',id,text:prompt})
          })
          signal('reply',String(reply.reply||'').slice(0,250))
          return okay(JSON.stringify({lux:reply.reply,action:reply.action,facing:reply.facing??null,facingApplied:reply.facingSet??false,model:reply.model,engine:reply.engine,accepted:reply.accepted,elapsedMs:reply.elapsedMs}))
        }catch(err){signal('problem');pendingPersona.delete(id);return fail('Lux independent local model: '+String(err?.message||err))}
      }
      if(cmd.startsWith('action ')){
        if(!ready)return fail('Open the native Lux desktop companion before sending actions.')
        const value=text.slice(7).trim().slice(0,80);send({kind:'action',value});return okay('Lux · action '+value)
      }
      if(cmd.startsWith('clip ')){
        if(!ready)return fail('Open the native Lux desktop companion before changing clips.')
        const value=text.slice(5).trim().slice(0,120);send({kind:'clip',value});return okay('Lux · clip '+value)
      }
      const f=['Light','Air','Fire','Water','Nature','Magma','Ice','Storm','Dark','Mystic'].find((s,i)=>s.toLowerCase()===cmd||['光明','气旋','火烈','水流','自然','熔岩','冰霜','风暴','黑暗','秘术'][i]===text)
      if(f){form=f;send({kind:'form',value:f})}
      signal('say',text.slice(0,140));return okay(f?'Lux · '+f:'Lux · '+text.slice(0,140))
    }}),'Lux command')
  ctx.effect(()=>ctx.on('session/event',(session,event)=>{
    if(event?.type!=='turn/start'&&event?.type!=='turn/end')return
    const key=String(session?.id??'default')
    if(event.type==='turn/start'){
      // Keep the old 1.2.0 plain work cue for explicit/legacy consumers, then
      // send exactly one task-owned canonical cue for concurrent sessions.
      signal('thinking')
      if(harnessTaskSessions.has(key))return
      const cue=harnessTaskCue(harnessTaskSessions.size>0,event);harnessTaskSessions.add(key)
      if(cue.emit&&ready){send(cue.emit);log('harness-task-cue',{phase:'start',kind:cue.emit.kind,action:'read',session:key})}
    }else{
      const reason=event.data?.reason
      const terminal=harnessTerminalKind(reason)
      signal(terminal)
      if(!harnessTaskSessions.delete(key))return
      if(harnessTaskSessions.size)return
      const cue=harnessTaskCue(true,event)
      if(cue.emit&&ready){send(cue.emit);log('harness-task-cue',{phase:'end',kind:cue.emit.kind,action:'read',reason:cue.emit.reason,session:key})}
    }
  }),'Lux work cues')
  ctx.effect(()=>()=>{disposed=true;stop()},'Lux desktop')
}

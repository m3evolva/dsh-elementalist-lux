// DSH /lux ask -> desktop IPC -> independent local Qwen3.5-4B -> action/gaze + voiced reply.
import {setTimeout as wait} from 'node:timers/promises'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const dir='evidence/production/',exe=path.resolve('build/lux-native-runtime.exe'),metrics=path.resolve(dir+'persona-harness-'+process.pid+'.json'),electron=path.resolve('../runtime/electron-45.5.0/electron.exe')
Object.assign(process.env,{LUX_ELECTRON_PATH:electron,LUX_NATIVE_RUNTIME:exe,LUX_NATIVE_METRICS:metrics,LUX_WEB_ONLY:'1',LUX_NO_AUTONOMY:'1',LUX_NATIVE_SIZE:'416',LUX_ADAPTER:'nvidia',LUX_CLIP:'Idle1',LUX_NATIVE_VFX:'mounted',LUX_SPEECH_TEST:'1',LUX_NO_SPEECH_WARM:'1',LUX_NO_TRAY:'1',LUX_USER_DATA:path.resolve(dir,'persona-harness-profile'),LUX_UI_TEST_HIDDEN:'1'})
const {apply}=await import('../../lib/host.js');const cleanup=[];let handle,webHandler
apply({commands:{register(c){handle=c.handler}},webServer:{register(c){webHandler=c.handler}},on(){},effect(cb){const end=cb();if(typeof end==='function')cleanup.push(end)}})
async function send(rawInput){return await handle({rawInput})}
async function pulse(){let raw='';await webHandler({url:'/lux-99007/pulse',method:'GET'},{writeHead(){},end(s){raw=s}});return JSON.parse(raw)}
try{
 let r=await send('desktop');assert.equal(r.kind,'success');let info
 for(let i=0;i<150;i++){await wait(100);info=await pulse();if(info.desktop)break}assert(info?.desktop)
 r=await send('ask 请用一句话向我问好，自己选择面向哪里并选一个动作。');assert.equal(r.kind,'success',r.text);const answer=JSON.parse(r.text);assert(answer.lux&&answer.model==='Qwen3.5-4B'&&answer.engine?.includes('llama-server'),'independent model did not answer Harness command: '+r.text);assert.equal(answer.accepted,true,'chosen action not accepted');assert(['castQ','castW','castE','castR','angryR','Taunt','Idle2','Dance','Laugh','Joke','Idle3','play','read','idle','walkSlow','walkBase','walkHaste','walkHomeguard','none'].includes(answer.action),'unexpected action '+answer.action);assert(Number.isInteger(answer.facing)&&answer.facing>=0&&answer.facing<360,'no gaze heading returned: '+r.text)
 let speaking=null;for(let i=0;i<200;i++){await wait(100);info=await pulse();if(info.speech?.value==='speaking'){speaking=info.speech;break}}assert(speaking&&speaking.text===answer.lux&&speaking.unitCount>1,'independent model reply was not being spoken word by word')
 const model=info.model;assert(model?.ready&&model.modelId==='qwen3.5-4b')
 r=await send('face 137');assert.equal(r.kind,'success',r.text);let facing=null;for(let i=0;i<30;i++){info=await pulse();if(Math.abs((info.ui?.facingDeg??0)-137)<0.01){facing=info.ui.facingDeg;break}await wait(100)}assert.equal(facing,137,'explicit arbitrary gaze was not applied')
 const report={kind:'lux-persona-harness-smoke',passed:true,runtime:createHash('sha256').update(fs.readFileSync(exe)).digest('hex'),command:'/lux ask 请用一句话向我问好，自己选择面向哪里并选一个动作。',transport:'DSH command -> host IPC personaAsk -> Electron desktop -> independent local Qwen3.5-4B via llama.cpp -> persona-reply -> gaze/action engine + voiced S1-mini',answer,speech:{firstUnit:speaking.unitText,totalUnits:speaking.unitCount,engine:speaking.engine,text:speaking.text},model:{id:model.modelId,name:model.model},explicitFacing:{command:'/lux face 137',observedDeg:facing}}
 fs.writeFileSync(dir+'persona-harness.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,say:answer.lux,action:answer.action,model:answer.model,spokenUnits:speaking.unitCount,elapsedMs:answer.elapsedMs}))
}finally{for(const f of cleanup.reverse())f();for(let i=0;i<80&&!fs.existsSync(metrics);i++)await wait(100);try{fs.rmSync(metrics,{force:true})}catch{}}

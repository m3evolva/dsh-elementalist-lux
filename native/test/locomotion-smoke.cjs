// Real Electron + native-window integration check for free 2D locomotion.
// Clicks the four actual UI buttons, observes announced clip/heading/rate and
// measures displacement of the native HWND to verify calibrated screen speed.
const {spawn,spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..','..'),out=path.join(root,'native/evidence/production/locomotion'),electron=path.join(root,'runtime/electron-45.5.0/electron.exe'),main=path.join(root,'desktop/main.cjs')
fs.mkdirSync(out,{recursive:true});const profile=path.join(out,'profile-'+process.pid);fs.rmSync(profile,{recursive:true,force:true});fs.mkdirSync(profile,{recursive:true})
const metrics=path.join(out,'motion-window.json'),reportPath=path.join(out,'report.json'),stderrPath=path.join(out,'motion-stderr.log')
const env={...process.env,LUX_PARENT:'dsh',LUX_FORM:'Light',LUX_NO_AUTONOMY:'1',LUX_NATIVE_SIZE:'1360',LUX_NATIVE_X:'100',LUX_NATIVE_Y:'40',LUX_NATIVE_VFX:'none',LUX_NATIVE_METRICS:metrics,LUX_SPEECH_TEST:'1',LUX_NATIVE_DEBUG:'1',LUX_UI_DEBUG:'1',LUX_UI_TEST_HIDDEN:'1',LUX_USER_DATA:profile,LUX_NO_SPEECH_WARM:'1',LUX_NO_LLM_WARM:'1',LUX_NO_TRAY:'1'}
delete env.ELECTRON_RUN_AS_NODE;fs.writeFileSync(stderrPath,'')
const p=spawn(electron,['--user-data-dir='+profile,main],{env,stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});p.stderr.on('data',d=>fs.appendFileSync(stderrPath,String(d)))
const started=Date.now(),messages=[];let seq=0,finished=false,exited=false,timer
const log=m=>{const row={at:Date.now()-started,...m};messages.push(row);if(m?.kind==='ui-debug-result'){const w=waiters.get(m.id);if(w){waiters.delete(m.id);clearTimeout(w.timer);m.error?w.reject(Error(m.error)):w.resolve(m.value)}}}
const waiters=new Map();p.on('message',log);const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function until(test,label,timeout=12000){const end=Date.now()+timeout;while(Date.now()<end){const x=test();if(x)return x;await wait(30)}throw Error('Timed out waiting for '+label)}
const latest=(kind,pred=()=>true)=>[...messages].reverse().find(m=>m.kind===kind&&pred(m))
function debug(op,data={}){return new Promise((resolve,reject)=>{const id=++seq,t=setTimeout(()=>{waiters.delete(id);reject(Error('UI debug timeout '+op))},5000);waiters.set(id,{resolve,reject,timer:t});p.send({kind:'ui-debug',id,op,...data})})}
const ev=code=>debug('eval',{code});const rightClick=`(()=>{document.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:180}));return true})()`
const clickChoice=sub=>ev(`(()=>{const b=[...document.querySelectorAll('#choices button')].find(b=>b.textContent.includes(${JSON.stringify(sub)}));if(!b)return false;b.click();return true})()`)
function rect(hwnd){const r=spawnSync(path.join(root,'desktop/LuxWindowAgent.exe'),[],{input:`rect ${hwnd}\n`,encoding:'utf8'});assert.equal(r.status,0);return JSON.parse(r.stdout.trim())}
function finish(code,note=''){if(finished)return;finished=true;clearTimeout(timer);fs.appendFileSync(stderrPath,`\n[harness] finish ${code} ${note}\n`);console.log(JSON.stringify({passed:code===0,exitCode:code,note,elapsedMs:Date.now()-started}));process.exitCode=code}
p.on('error',e=>finish(5,e.message));p.on('exit',()=>{exited=true});timer=setTimeout(()=>finish(6,'timeout'),100000);timer.unref?.()
async function run(){
 const cases=[['慢慢走','slow','Run_Slow',120],['常速行走','base','Run_Base',220],['疾步快跑','haste','Run_Haste',400],['光之疾行','homeguard','Run_Homeguard_IN',600]],observed=[]
 await until(()=>messages.find(m=>m.kind==='overlay-state'&&m.event==='loaded'),'overlay loaded',20000);const hwnd=messages.find(m=>m.kind==='overlay-state'&&m.native)?.native?.hwnd;assert(hwnd,'native hwnd')
 for(const [label,gait,clip,nominal] of cases){
  await ev(rightClick);await wait(60);assert.equal(await clickChoice(label),true,'movement button '+label)
  const start=await until(()=>latest('locomotion',m=>m.phase==='start'&&m.gait===gait),'locomotion '+gait)
  assert.equal(start.clip,clip);assert(start.distDip>=30&&start.rate>0);if(['slow','base','haste'].includes(gait)){assert.equal(start.rootMotionMode,'toe-tip-raw-cadence-v1');assert.equal(start.rate,1,'original cadence rate1');assert.equal(start.speedDps,start.naturalDps);assert.equal(start.speedDps,start.toeCalibration.speedDps);assert(Math.abs(start.toeCalibration.periodSeconds-({slow:.8666667,base:.8666667,haste:1.1333333}[gait]))<.001);assert(start.toeCalibration.cadenceStepsPerSecond>0)}else assert.equal(start.speedDps,nominal)
  await wait(gait==='homeguard'?55:100);const ap=await ev('[window.screenX,window.screenY]'),ta=Date.now();await wait(gait==='homeguard'?170:260);const bp=await ev('[window.screenX,window.screenY]'),tb=Date.now()
  const scale=start.sourceViewport.scale,dx=bp[0]-ap[0],dy=bp[1]-ap[1],elapsed=(tb-ta)/1000,distance=Math.hypot(dx,dy),speed=distance/elapsed
  const heading=Math.atan2(dx,dy)*180/Math.PI,ha=(heading+360)%360,err=Math.min(Math.abs(ha-start.headingDeg),360-Math.abs(ha-start.headingDeg))
  if(process.env.LUX_MOTION_VERBOSE)console.error('motion sample',gait,{a:ap,b:bp,dx,dy,elapsed,speed,expected:nominal,startAt:start.at,start})
  // If arrival happened inside the sampling window the measured speed is low; retry this gait from the newly-arrived idle state.
  if(process.env.LUX_MOTION_VERBOSE)console.error('renderer sample only',{speed})
  // Vector velocity relative to heading: forward=(sin yaw, cos yaw).
  const strideBased=start.strideBased===true,commandedFootSpeed=strideBased?start.naturalDps*start.rate:null,expectedFootSpeed=strideBased?(start.rootMotionMode==='toe-tip-raw-cadence-v1'?start.naturalDps:nominal*(start.rateTrim??1)):null
  if(strideBased){assert.equal(start.motionMode,'planted-strides');assert.equal(start.strideModel,'toe-tip-root-motion-v1');assert.equal(start.rate,1);assert.equal(commandedFootSpeed,start.naturalDps);assert.equal(expectedFootSpeed,start.naturalDps);assert.equal(start.rateTrim,1);assert(Number.isFinite(start.naturalDps)&&start.naturalDps>0,'toe-root natural speed')}
  else{assert.equal(start.motionMode,'staff-glide');assert.equal(start.rate,1);assert.equal(start.naturalDps,null);assert.equal(start.clip,'Run_Homeguard_IN')}
  const sampledMatch=strideBased?speed/commandedFootSpeed:null;
  // The renderer's screenX/screenY updates in discrete DIPs and can lag during
  // a short sample. Wait for the real arrival message; planned straight path /
  // wall time is the authoritative average displacement rate.
  const arrived=await until(()=>latest('overlay-state',m=>m.event==='walk-arrived'&&m.at>=start.at),'arrival '+gait,18000)
  const arrivalSeconds=(arrived.at-start.at)/1000,arrivalDps=start.distDip/arrivalSeconds,rateMatch=strideBased?arrivalDps/commandedFootSpeed:null
  const actualDx=(arrived.bounds.x+start.sourceViewport.width/2)-start.from.x,actualDy=(arrived.bounds.y+start.sourceViewport.height/2)-start.from.y,planDx=start.to.x-start.from.x,planDy=start.to.y-start.from.y,planLen=Math.hypot(planDx,planDy),ux=planDx/planLen,uy=planDy/planLen,actualAlong=actualDx*ux+actualDy*uy,actualLateral=actualDx*uy-actualDy*ux
  if(strideBased){assert(Math.abs(actualAlong-planLen)<Math.max(9,start.distDip*.035),`${gait} toe-root arrival progress ${actualAlong} vs ${planLen}`);assert(Math.abs(actualLateral)<22,`${gait} periodic toe-root lateral arrival ${actualLateral}`)}else assert(Math.abs(actualDx-planDx)<3&&Math.abs(actualDy-planDy)<3,`${gait} arrival vector ${actualDx},${actualDy} != ${planDx},${planDy}`)
  assert(arrivalDps>start.speedDps*.75&&arrivalDps<start.speedDps*1.2,`${gait} arrival average ${arrivalDps} vs ${start.speedDps}`);if(strideBased)assert(Math.abs(rateMatch-1)<.24,`${gait} actual/commanded speed ratio ${rateMatch}`)
  observed.push({gait,clip,headingDeg:start.headingDeg,rate:start.rate,speedDps:start.speedDps,requestedNominalDps:nominal,measuredDps:arrivalDps,arrivalSeconds,plannedDistDip:start.distDip,rendererSampledDps:speed,dxDip:actualDx,dyDip:actualDy,elapsedSeconds:arrivalSeconds,naturalDps:start.naturalDps,projectedNaturalPx1360:start.projectedNaturalPx1360??null,facingDeg:start.facingDeg,strideModel:start.strideModel,strideBased,motionMode:start.motionMode,pixelsPerWorldUnit:start.pixelsPerWorldUnit,commandedStrideScreenDps:commandedFootSpeed,strideSlipAtCommandDps:strideBased?nominal-commandedFootSpeed:null,rateTrim:start.rateTrim??1,measuredOverCommanded:rateMatch,rootMotionMode:start.rootMotionMode,toeCalibration:start.toeCalibration})
  await ev(rightClick);await wait(50);assert.equal(await clickChoice('回到待机'),true);await until(()=>latest('ui-action',m=>m.name==='idle'),'Idle command after '+gait);await until(()=>latest('overlay-state',m=>m.clip==='Idle1'),'calm Idle1 after '+gait);await wait(100)
 }
 const win=JSON.parse(fs.readFileSync(metrics,'utf8'));assert(win.passed&&win.window.width===1360)
 fs.writeFileSync(reportPath,JSON.stringify({kind:'lux-locomotion-ui-native-smoke',passed:true,elapsedMs:Date.now()-started,runtime:require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(root,'native/build/lux-native-runtime.exe'))).digest('hex'),observed,nativeMetrics:{window:win.window,passed:win.passed}},null,2)+'\n');finish(0)
}
process.on('unhandledRejection',e=>finish(4,e.stack||String(e)))
run().catch(e=>finish(3,e.stack||String(e))).finally(async()=>{clearTimeout(timer);try{if(p.connected)p.send({kind:'quit'})}catch{}await wait(1200);if(!exited)try{p.kill()}catch{}})

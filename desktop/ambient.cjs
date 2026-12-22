// Poll only while the companion is visible. Electron owns the HWND.
// The renderer may opt out, but cannot request arbitrary sample locations.
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const {join}=require('node:path')
function decode(line){
 const v=line.trim().split(/ +/).map(Number)
 if(v.length!==5||v.some((n,i)=>!Number.isInteger(n)||n>255||n<(i<3?0:-255)))return null
 return {color:[v[0]/255,v[1]/255,v[2]/255],horizontal:v[3]/255,vertical:v[4]/255}
}

function attachAmbientLight(win,power,send){
 let enabled=false,locked=false,suspended=false,dead=false,sampler=null
 let timer=null,watchdog=null,previous='',misses=0
 const available=()=>enabled&&!dead&&!locked&&!suspended&&!win.isDestroyed()&&win.isVisible()&&!win.isMinimized()&&process.platform==='win32'
 const deliver=value=>{
  if(dead||win.isDestroyed()||win.webContents.isDestroyed())return
  const key=JSON.stringify(value)
  if(key!==previous){previous=key;send({kind:'environmentLight',value})}
 }
 function stop(){
  clearTimeout(timer);clearTimeout(watchdog)
  const old=sampler
  sampler=null;misses=0
  if(old){old.stdin.end();old.kill()}
  deliver(null)
 }
 function schedule(delay){clearTimeout(timer);timer=setTimeout(poll,delay);timer.unref()}
 function fail(child){
  if(child!==sampler)return
  stop()
  if(available())schedule(15000)
 }
 function poll(){
  if(!available()){stop();return}
  if(!sampler){
   const b=win.getNativeWindowHandle()
   const id=b.length>=8?b.readBigUInt64LE().toString():String(b.readUInt32LE())
   const child=spawn(join(__dirname,'AmbientLight.exe'),[id],{windowsHide:true,stdio:['pipe','pipe','ignore']})
   sampler=child
   child.on('error',()=>fail(child))
   child.stdin.on('error',()=>fail(child))
   child.stdout.on('error',()=>fail(child))
   child.once('exit',()=>fail(child))
   const lines=createInterface({input:child.stdout})
   lines.on('error',()=>fail(child))
   lines.on('line',line=>{
    if(child!==sampler)return
    clearTimeout(watchdog)
    if(!available()){stop();return}
    const sample=decode(line)
    if(sample){misses=0;deliver(sample)}
    else if(++misses>=4)deliver(null)
    schedule(400)
   })
  }
  const child=sampler
  watchdog=setTimeout(()=>fail(child),2500)
  watchdog.unref()
  child.stdin.write('\n')
 }
 function refresh(){stop();if(available())schedule(50)}
 const lock=()=>{locked=true;stop()},unlock=()=>{locked=false;refresh()}
 const pause=()=>{suspended=true;stop()},resume=()=>{suspended=false;refresh()}
 const events=[['lock-screen',lock],['unlock-screen',unlock],['suspend',pause],['resume',resume]]
 for(const [e,f] of events)power.on(e,f)
 for(const e of ['show','restore'])win.on(e,refresh)
 for(const e of ['hide','minimize'])win.on(e,stop)
 function destroy(){
  if(dead)return
  dead=true;stop()
  for(const [e,f] of events)power.removeListener(e,f)
  for(const e of ['show','restore'])win.removeListener(e,refresh)
  for(const e of ['hide','minimize'])win.removeListener(e,stop)
 }
 win.once('closed',destroy)
 return {setEnabled(value){if(enabled===(value===true))return;enabled=value===true;refresh()},destroy}
}
module.exports={attachAmbientLight,decode}


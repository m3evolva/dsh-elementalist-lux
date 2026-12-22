const {app, powerMonitor, BrowserWindow, ipcMain, screen, dialog, Menu, Tray, nativeImage, shell}=require('electron')
const {join,basename,resolve}=require('node:path')
const fs=require('node:fs')
const {createInterface}=require('node:readline')
const {execFile}=require('node:child_process')
const {randomUUID}=require('node:crypto')
const {attachAmbientLight}=require('./ambient.cjs')
const {watchNames}=require('./discovery.cjs')
const {probe}=require('./fileprobe.cjs')
app.setName('Elementalist Lux')
// Automatic narration is triggered by app events (the opening greeting, a
// discovered file, a reply), not only by a click, so media playback must not
// wait for a user gesture.
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required')
const dataRoot=process.env.LUX_USER_DATA||join(app.getPath('appData'),'DSH Elementalist Lux')
fs.mkdirSync(dataRoot,{recursive:true})
app.setPath('userData',dataRoot)
const dir=join(__dirname,'..'),prefs=join(app.getPath('userData'),'location.json')
// GPU selection is process-wide in Chromium/DXGI, so read the persisted
// preference before app readiness and ask Electron for the requested adapter.
const gpuPreferencePath=join(app.getPath('userData'),'gpu-preference.json')
let gpuPreference='auto',gpuSavedPreference='auto'
try{const saved=JSON.parse(fs.readFileSync(gpuPreferencePath,'utf8'));if(['auto','high','low'].includes(saved.preference)){gpuPreference=saved.preference;gpuSavedPreference=saved.preference}}catch{}
if(gpuPreference==='high')app.commandLine.appendSwitch('force_high_performance_gpu')
if(gpuPreference==='low')app.commandLine.appendSwitch('force_low_power_gpu')
let ambientLight,win,tray,offset=null,ignore=false,edge=440,lastPointer,voiceChoice='voxcpm',voiceModeKnown=false,capturePending=false
const watchers=new Map()
const inspections=new Map()
const PEEK_TTL=120000
let fileQueue=Promise.resolve(),fileSeq=0
const speech=require('./speech.cjs').createSpeech()
const nativeProbes=require('./native-probes.cjs')
function walkArea(){
 const bounds=win.getBounds(),area=screen.getDisplayMatching(bounds).workArea
 return {x:bounds.x,y:bounds.y,left:area.x,top:area.y,right:area.x+area.width-bounds.width,bottom:area.y+area.height-bounds.height,size:bounds.width,height:bounds.height}
}
const send=data=>{if(win&&!win.isDestroyed())win.webContents.send('lux:event',data)}
const hosted=process.env.LUX_PARENT==='dsh'
const ipc=hosted&&typeof process.send==='function'
function report(data){
 if(!hosted)return
 if(ipc){if(process.connected)process.send(data,()=>{});return}
 process.stdout.write('LUX '+JSON.stringify(data)+'\n')
}
function status(){send({kind:'watchState',value:[...watchers.keys()]})}
function stopWatch(key){watchers.get(key)?.stop();watchers.delete(key)}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
// Explorer's desktop ListView is the authoritative source of icon positions.
// The small C# helper only reads it (no clicks or file opens). Explorer can
// take a moment to display a newly created file, so retry briefly.
async function desktopIcon(name){
 const exe=join(__dirname,'DeskIcons.exe'),arg=String(name||'')
 if(!arg)return null
 for(let attempt=0;attempt<10;attempt++){
  try{
   const stdout=await new Promise((ok,no)=>execFile(exe,['--locate',arg],{encoding:'utf8',timeout:2500,windowsHide:true,maxBuffer:65536},(err,out)=>err?no(err):ok(out)))
   const cols=String(stdout).trimEnd().split('\t').map(Number)
   if(cols.length>=9&&cols.slice(1).every(Number.isFinite)){
    // [x,y,w,h] is the icon rectangle; the second rect includes its label.
    const icon={x:cols[1],y:cols[2],width:cols[3],height:cols[4]}
    const tl=screen.screenToDipPoint({x:icon.x,y:icon.y})
    const br=screen.screenToDipPoint({x:icon.x+icon.width,y:icon.y+icon.height})
    const labelBottom=screen.screenToDipPoint({x:cols[5],y:cols[6]+cols[8]})
    return {x:tl.x,y:tl.y,width:br.x-tl.x,height:Math.max(br.y,labelBottom.y)-tl.y}
   }
  }catch(err){if(err&&err.code!==2)break}
  if(attempt<9)await sleep(260)
 }
 return null
}
function isDesktopFolder(folder){try{return resolve(folder).toLowerCase()===resolve(app.getPath('desktop')).toLowerCase()}catch{return false}}
async function fileEvent(folder,detail){
 const event={kind:'file',file:detail.file,count:detail.count,seq:++fileSeq}
 const file=resolve(folder,detail.raw)
 // Look at local metadata/content and the desktop icon in parallel. A probe
 // failure must never suppress the original filename notification.
 const [info,icon]=await Promise.all([
  probe(file).catch(()=>null),
  isDesktopFolder(folder)?desktopIcon(detail.raw):Promise.resolve(null)
 ])
 if(icon)event.icon=icon
 if(info)event.info=info
 if(info?.openable){
  try{
   const st=await fs.promises.lstat(file)
   if(st.isFile()&&!st.isSymbolicLink()){
    const id=randomUUID();inspections.set(id,{path:file,openable:true,identity:{dev:st.dev,ino:st.ino,size:st.size,mtimeMs:st.mtimeMs,birthtimeMs:st.birthtimeMs},expires:Date.now()+PEEK_TTL})
    while(inspections.size>64)inspections.delete(inspections.keys().next().value)
    event.id=id
   }
  }catch{}
 }
 send(event)
}
function watch(key,folder){
 stopWatch(key)
 for (const [k,w] of watchers)if(w.folder===resolve(folder))stopWatch(k)
 const w=watchNames(folder,detail=>{fileQueue=fileQueue.then(()=>fileEvent(folder,detail)).catch(()=>{})},()=>{stopWatch(key);status();send({kind:'unavailable'})})
 w.folder=resolve(folder);watchers.set(key,w);status();send({kind:'watching',value:basename(folder)||'Desktop'})
}
function stopAll(){for(const k of watchers.keys())stopWatch(k);status()}
function move(x,y){
 const r=screen.getDisplayNearestPoint({x:Math.round(x+edge/2),y:Math.round(y+edge/2)}).workArea
 // Keep the body, the context menu and the grab handle reachable.
 const pad=Math.floor(edge*.09)
 win.setBounds({x:Math.round(Math.min(r.x+r.width-edge+pad,Math.max(r.x-pad,x))),y:Math.round(Math.min(r.y+r.height-edge+20,Math.max(r.y-15,y))),width:edge,height:edge})
}
function remember(){if(win&&!win.isDestroyed())fs.writeFileSync(prefs,JSON.stringify({...win.getBounds(),edge}))}
function hot(v){
 const next=!v
 if(ignore!==next){ignore=next;win.setIgnoreMouseEvents(ignore,{forward:true})}
}
function setSize(n){
 const {x,y}=win.getBounds(),old=edge;edge=Math.round(n)
 win.setSize(edge,edge);move(x+(old-edge)/2,y+old-edge);remember()
}
function onParent(m){
 if(m.kind==='quit')return app.quit()
 if(m.kind==='watch')return watch('folder',m.value)
 if(m.kind==='stopWatching')return stopAll()
 if(m.kind==='desktopWatch')return watch('desktop',app.getPath('desktop'))
 send(m)
}
// Windows GUI executables may close fd 0. Use the private channel that the
// Harness host supplies, retaining the line protocol for standalone launchers.
if(ipc){
 process.on('message',onParent)
 process.once('disconnect',()=>app.quit())
}else if(hosted){
 const lines=createInterface({input:process.stdin})
 lines.on('line',line=>{try{onParent(JSON.parse(line))}catch{}})
 if(process.platform!=='win32')lines.on('close',()=>app.quit())
}
if(!app.requestSingleInstanceLock())app.quit()
app.on('second-instance',()=>win?.show())
app.whenReady().then(()=>{
 let state={}
 try{state=JSON.parse(fs.readFileSync(prefs,'utf8'))}catch{}
 if([380,440,540,640].includes(state.edge))edge=state.edge
 win=new BrowserWindow({width:edge,height:edge,frame:false,transparent:true,backgroundColor:'#00000000',resizable:false,skipTaskbar:true,alwaysOnTop:true,show:false,hasShadow:false,
   title:'Elementalist Lux',webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false,preload:join(__dirname,'preload.cjs')}})
 ambientLight=attachAmbientLight(win,powerMonitor,send)
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 const r=screen.getPrimaryDisplay().workArea
 move(state.x??r.x+r.width-edge,state.y??r.y+r.height-edge)
 const icon=nativeImage.createFromPath(join(dir,'art','tray.png'))
 if(!icon.isEmpty()){
  win.setIcon(icon);tray=new Tray(icon.resize({width:20,height:20}));tray.setToolTip('Elementalist Lux')
  tray.setContextMenu(Menu.buildFromTemplate([
   {label:'Elementalist Lux',click:()=>{win.show();send({kind:'menu'})}},
   {label:'Move home · 归位',click:()=>{move(r.x+r.width-edge,r.y+r.height-edge);win.show()}},
   {label:'Show / Hide · 显示 / 隐藏',click:()=>{if(win.isVisible())win.hide();else win.showInactive()}},
   {label:'Stop file discovery · 停止观察',click:stopAll},
   {type:'separator'},{label:'Return to Harness · 返回窗口',click:()=>app.quit()}]))
 }
 ipcMain.handle('lux:speech',(e,job)=>{
  if(e.sender!==win.webContents||!win.isVisible())throw Error('Window unavailable')
  return speech.render(job)
 })
  ipcMain.handle('lux:area',e=>e.sender===win.webContents&&win.isVisible()&&!offset?walkArea():null)
 ipcMain.handle('lux:model',(_,form)=>{
  if(!['Light','Air','Water','Fire','Nature','Ice','Magma','Storm','Dark','Mystic'].includes(form))throw Error('Unknown form')
  return fs.promises.readFile(join(dir,'models',form+'.glb'))
 })
 ipcMain.handle('lux:gpu-info',async e=>{
  if(e.sender!==win.webContents)return null
  try{
   const info=await app.getGPUInfo('complete')
   return {preference:gpuPreference,requested:gpuSavedPreference,devices:(info.gpuDevice||[]).map(d=>({vendorId:d.vendorId,deviceId:d.deviceId,active:d.active,deviceString:d.deviceString||'',driverVendor:d.driverVendor||'',driverVersion:d.driverVersion||''})),features:app.getGPUFeatureStatus()}
  }catch(error){return {devices:[],features:{},error:String(error)}}
 })
 ipcMain.handle('lux:gpu-pref',(e,preference)=>{
  if(e.sender!==win.webContents||!['auto','high','low'].includes(preference))return null
  fs.mkdirSync(app.getPath('userData'),{recursive:true})
  fs.writeFileSync(gpuPreferencePath,JSON.stringify({preference}))
  gpuSavedPreference=preference
  return {preference,requested:gpuSavedPreference,active:gpuPreference,restartRequired:preference!==gpuPreference}
 })
 ipcMain.handle('lux:native-gpu-probes',async e=>{
  if(e.sender!==win.webContents)return null
  return nativeProbes.collect()
 })
 ipcMain.handle('lux:relaunch',e=>{
  if(e.sender!==win.webContents)return false
  setImmediate(()=>{app.relaunch();app.exit(0)})
  return true
 })
 ipcMain.on('lux:control',async(e,cmd,value)=>{
  if(e.sender!==win.webContents)return
  if(cmd==='desktopLight'){ambientLight.setEnabled(value===true);return}
  if(cmd==='ready'){
   lastPointer='';hot(false);win.showInactive();report({kind:'ready'});status()
   if(process.env.LUX_CAPTURE_PATH&&!capturePending){
    capturePending=true
    setTimeout(async()=>{
     try{
      const image=await win.webContents.capturePage(),size=image.getSize(),png=image.toPNG(),reportPath=process.env.LUX_CAPTURE_PATH.replace(/\.png$/i,'')+'.json'
      fs.writeFileSync(process.env.LUX_CAPTURE_PATH,png)
      fs.writeFileSync(reportPath,JSON.stringify({when:new Date().toISOString(),width:size.width,height:size.height,scaleFactor:screen.getPrimaryDisplay().scaleFactor,transparent:true,backgroundColor:'#00000000',hasShadow:false,backgroundThrottling:false,edge,capture:'webContents.capturePage().toPNG()'},null,2))
     }catch(error){console.error('capturePage failed',error)}
     if(process.env.LUX_CAPTURE_QUIT==='1')app.quit()
    },1200)
   }
  }
  if(cmd==='form')report({kind:'form',value})
  if(cmd==='voiceMode'&&['voxcpm','edge','local'].includes(value)){
   const changed=!voiceModeKnown||voiceChoice!==value
   voiceModeKnown=true
   if(voiceChoice!==value){voiceChoice=value;speech.setMode?.(value)}
   // Wait for the renderer's saved choice before preloading; this also warms
   // the newly selected engine after a switch (warm now only loads VoxCPM).
   if(changed)speech.warm?.({engine:value}).catch(()=>{})
  }
  if(cmd==='hot'&&!offset)hot(Boolean(value))
  if(cmd==='walk'&&!offset&&win.isVisible()&&value&&typeof value==='object'&&Number.isFinite(value.x)&&Number.isFinite(value.y)){
   const {left,right,top,bottom}=walkArea()
   // A little of the transparent padding above her head may sit outside the
   // work area so she can stand beside icons in the top row.
   win.setBounds({x:Math.round(Math.min(right,Math.max(left,value.x))),y:Math.round(Math.min(bottom+Math.round(edge*.08),Math.max(top-Math.round(edge*.34),value.y))),width:edge,height:edge})
  }else if(cmd==='walk'&&!offset&&win.isVisible()&&Number.isFinite(value)){
   const {x,left,right}=walkArea()
   if(right>=left&&Math.abs(value-x)<edge*.75)win.setBounds({x:Math.round(Math.min(right,Math.max(left,value))),y:win.getBounds().y,width:edge,height:edge})
  }
  if(cmd==='dragStart'){
   const p=screen.getCursorScreenPoint(),r=win.getBounds()
   offset={x:p.x-r.x,y:p.y-r.y};hot(true)
  }
  if(cmd==='dragEnd'){offset=null;remember()}
  if(cmd==='size'&&[380,440,540,640].includes(value))setSize(value)
  if(cmd==='releasePeek'&&typeof value==='string')inspections.delete(value)
  if(cmd==='openFile'&&typeof value==='string'){
   const item=inspections.get(value);inspections.delete(value)
   if(!item?.openable||Date.now()>item.expires)return
   try{
    const st=await fs.promises.lstat(item.path),a=item.identity
    // The preview and the click must describe the same unchanged regular file.
    if(!st.isFile()||st.isSymbolicLink()||st.dev!==a.dev||st.ino!==a.ino||st.size!==a.size||st.mtimeMs!==a.mtimeMs||st.birthtimeMs!==a.birthtimeMs)return
    const failure=await shell.openPath(item.path)
    if(failure&&process.env.LUX_SPEECH_DEBUG)console.error('Open file failed:',failure)
   }catch(err){if(process.env.LUX_SPEECH_DEBUG)console.error('Open file failed:',err?.message||err)}
  }
  if(cmd==='web')app.quit()
  if(cmd==='desktop')watchers.has('desktop')?(stopWatch('desktop'),status()):watch('desktop',app.getPath('desktop'))
  if(cmd==='folder'){
    if(watchers.has('folder')){stopWatch('folder');status();return}
    const choice=await dialog.showOpenDialog(win,{title:'Lux · Choose a folder to observe',properties:['openDirectory']})
    if(!choice.canceled&&choice.filePaths.length)watch('folder',choice.filePaths[0])
  }
 })
 // Main-process cursor sampling also covers platforms without forwarded mousemove.
 const tick=()=>{
  if(!win||win.isDestroyed())return
  if(win.isVisible()){
   const p=screen.getCursorScreenPoint()
   if(offset)move(p.x-offset.x,p.y-offset.y)
   const r=win.getBounds(),nx=(p.x-r.x)/r.width,ny=(p.y-r.y)/r.height
   const key=nx+','+ny
   if(lastPointer!==key){
    lastPointer=key
    send({kind:'pointer',x:nx,y:ny})
   }
  }
  setTimeout(tick,offset?16:70).unref()
 }
 tick()
 win.on('hide',()=>{send({kind:'pause'});speech.stop()})
 win.on('closed',()=>app.quit())
 win.on('unresponsive',()=>app.quit())
 win.webContents.on('render-process-gone',()=>app.quit())
 win.loadFile(join(__dirname,'index.html'))
})
app.on('before-quit',()=>{ambientLight?.destroy();speech.stop();stopAll();tray?.destroy()})

// Elementalist Lux 1.2.2 production desktop companion entry.
// Electron is the host/orchestrator. The visible character is the independent
// native D3D12/DXR executable with a DirectComposition transparent swap-chain.
// A separate transparent BrowserWindow hosts the new DOM-only interaction
// overlay (right-click panel, drag grip, bubbles). It creates no canvas, WebGL,
// 2D character context, Three.js scene or sprite rig.
// Narration is local OpenAudio S1-mini with our ten per-form LoRA exports.
const {app,Notification,Tray,Menu,nativeImage,BrowserWindow,ipcMain,screen,dialog,desktopCapturer}=require('electron')
const {spawn}=require('node:child_process')
const {existsSync,writeFileSync,appendFileSync,unlinkSync,mkdirSync,readFileSync}=require('node:fs')
const {join,dirname,extname}=require('node:path')
const {tmpdir}=require('node:os')
const {createSpeech,textLanguage}=require('./speech.cjs')
const {GAITS,GAIT_ORDER,chooseGait,pixelsPerUnitDIP,yawForVector,pickWaypoint,anchorLimits,toeRootPoint}=require('./locomotion.cjs')
const {spokenUnits,speechSchedule}=require('./utterance.cjs')
const {parsePcm16Wav}=require('./speech-buffer.cjs')
const {createLocalPersona}=require('./llm.cjs')
const {classifyAbuse,angerReply}=require('./moderation.cjs')
const {chooseCuriousTarget}=require('./curiosity.cjs')
const {snapshotDesktop,detectNewFiles,signatureChanged,readFileForUnderstanding,fallbackSummary}=require('./file-interest.cjs')
const {isExternalFullscreen}=require('./visibility.cjs')
const {normalizeOcr,clipForScreen,fallbackScreenSummary,externalWindowObservation,facingForWindow,chooseCaptureSource}=require('./screen-interest.cjs')
const {MusicPresence,cleanApp}=require('./music-monitor.cjs')
const voiceSamples=require('./speech/references.json')

if (app && typeof app.disableHardwareAcceleration === 'function') app.disableHardwareAcceleration()
// The companion plays short original graph SFX without a preceding page gesture.
if(app&&typeof app.commandLine?.appendSwitch==='function')app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required')
if(app&&process.env.LUX_USER_DATA){try{mkdirSync(process.env.LUX_USER_DATA,{recursive:true});app.setPath('userData',process.env.LUX_USER_DATA)}catch{}}
const FORMS = ['Light','Magma','Dark','Nature','Fire','Mystic','Storm','Water','Ice','Air']
const hosted = process.env.LUX_PARENT === 'dsh'
const ipc = hosted && typeof process.send === 'function'
const root = join(__dirname, '..')
const debug = process.env.LUX_NATIVE_DEBUG === '1'
const speech=createSpeech()
const persona=createLocalPersona()
let modelState=persona.status()
let tray=null,player=null,playerFile=null,speechGeneration=0,lastSpeech=null
let overlay=null,overlayReady=false,overlayLoadError='',nativeInfo=null,agent=null,queuedMoves=new Map(),moveInFlight=new Set(),arrivalPending=null
let nativeMotionClock=null
let curiosityTimer=null,curiosityBusy=false,curiosityCount=0,lastCuriosity=null,observeSeq=0,observeWaiters=new Map()
let autonomySetting=true,harnessTaskActive=false,harnessTaskReading=false,luxHiddenForFullscreen=false,fullscreenBusy=false,fullscreenTimer=null,lastFullscreenCheck=null
let lastExternalWindow=null,screenLookBusy=false,lastScreenLook=null,screenGazeHoldUntil=0
let musicDanceSetting=true,musicMonitor=null,musicMonitorRestart=null,musicMonitorErrors=0,musicWatchdog=null,lastMusicPresence={state:'idle',playing:false,holding:false,qualifying:false,app:null,sustainedMs:0},lastMusicDanceInfo=null,musicDanceActive=false,musicDanceSuppressed=false,lastMusicSnapshotAt=0
const musicMs=(name,fallback)=>{const n=Number(process.env[name]);return Number.isFinite(n)&&n>=0?n:fallback}
const musicTracker=new MusicPresence({requiredMs:Math.min(60000,musicMs('LUX_MUSIC_REQUIRED_MS',1800)),releaseGraceMs:Math.min(600000,musicMs('LUX_MUSIC_RELEASE_MS',3000)),maxObservationGapMs:Math.max(5000,musicPollMs()*3+1000)} )
// R45 original Skin7 SoundEventData audio pack. Only metadata (names, numeric
// ids and whitelisted Opus filenames) is read here; the overlay decodes the
// whitelisted local files in its WebAudio graph and native animation time
// decides when each original graph event starts/stops.
const graphSfxDir=join(root,'native','assets','sfx')
let graphSfxLookup=null,graphSfxManifest=null,graphSfxFiles=new Set(),graphSfxError='',pendingSfx=[]
try{
  graphSfxLookup=JSON.parse(readFileSync(join(graphSfxDir,'lookup.json'),'utf8'))
  graphSfxManifest=JSON.parse(readFileSync(join(graphSfxDir,'manifest.json'),'utf8'))
  for(const event of graphSfxManifest.events||[])for(const variant of event.variants||[])if(typeof variant.file==='string')graphSfxFiles.add(variant.file)
}catch(err){graphSfxError=String(err?.message||err).slice(0,240)}
let graphSfxSetting=true,graphSfxSeq=0
function graphSfxBaseAllowed(){return process.env.LUX_NO_GRAPH_SFX!=='1'&&(process.env.LUX_UI_TEST_HIDDEN!=='1'||process.env.LUX_GRAPH_SFX_TEST==='1')}
function graphSfxEnabled(){return graphSfxBaseAllowed()&&graphSfxSetting}
let fileWatchTimer=null,fileBaseline=null,pendingDesktopFiles=new Map(),desktopReadQueue=[],desktopReadBusy=false,desktopReadTimer=null,lastDesktopFile=null
let dragSession=null,actionTimer=null,walkTimer=null,phaseTimer=null,idleReturnTimer=null,savedPosition=null,lastSpeechState={value:'idle'},lastUiAction='',personaSeq=0
let motion=null,manualZoom=100,lastMotionReport=null,transforming=false,lastTransform=null
let facingDeg=0,autonomyTimer=null,autonomyActions=0,lastAutonomy=null
let turnGazeActive=false
let proactiveEnabled=process.env.LUX_NO_PROACTIVE!=='1'&&!(process.env.LUX_NO_AUTONOMY==='1'&&process.env.LUX_PROACTIVE_TEST_FORCE!=='1'),proactiveTimer=null,proactiveBusy=false,proactiveGeneration=0,lastUserActivityAt=Date.now(),lastProactiveAt=0,proactiveCount=0,recentProactive=[],panelOpen=false,lastProactiveInfo=null
let nativeLayout=null,pointerInteractive=false,pointerRegionReady=false
let overlayHwnd=null,overlayBox=null,lastOverlayBoundsCheck=null
let overlayShape=null,overlayShapeApplied=false
let nativeDisplayDisabled=false
let lastOverlayShapeCheck=null,overlayRegionSeq=0,overlayRegionPending=null
const diagnosticDir=process.env.LUX_DIAGNOSTIC_DIR||''
function diagnostic(event,detail={}){
  if(!diagnosticDir)return
  try{mkdirSync(diagnosticDir,{recursive:true});appendFileSync(join(diagnosticDir,'desktop-lifecycle.jsonl'),JSON.stringify({at:new Date().toISOString(),pid:process.pid,event,...detail})+'\n')}catch{}
}
diagnostic('main-module-loaded',{version:require('../package.json').version})

function report (message) {
  if(message&&['ready','quit','shutdown','problem','stopped','overlay-state','model-state','turn-start','turn-complete'].includes(message.kind))diagnostic('report',message)
  if (!hosted) return
  if (ipc) { if (process.connected) process.send(message, () => {}); return }
  process.stdout.write('LUX ' + JSON.stringify(message) + '\n')
}

function findNative () {
  const candidates = [
    process.env.LUX_NATIVE_RUNTIME,
    join(root, 'native', 'build', 'lux-native-runtime.exe'),
    join(root, 'native', 'build', 'Release', 'lux-native-runtime.exe'),
    join(process.resourcesPath || '', 'native', 'lux-native-runtime.exe')
  ].filter(Boolean)
  return candidates.find(p => existsSync(p)) || null
}

let child = null
let quitting = false, readyOnce = false
let form = FORMS.includes(process.env.LUX_FORM) ? process.env.LUX_FORM : 'Light'
const bookReady=()=>existsSync(join(root,'native','assets','runtime','lux-ward.bin'))
const needsBook=name=>/^(read|reading|study)$/i.test(name)
let clip = process.env.LUX_CLIP || 'Idle1'
let vfx = process.env.LUX_NATIVE_VFX !== undefined ? process.env.LUX_NATIVE_VFX : 'mounted'
// A fixed, generously sized stage: the original Idle4 orb is tossed above
// the hand, so give it headroom instead of translating Lux with the camera.
// The native renderer keeps a 35% optical fit in >=800px canvases, keeping
// the character near its prior apparent size while enlarging the transparent
// stage enough for the widest/tallest original Idle4 VFX without a pan.
const nativeSize = String(process.env.LUX_NATIVE_SIZE || '1360')
let restartTimer = null, readyFallback = null

function sendNative (line) {
  if (!child || !child.stdin || child.stdin.destroyed) return false
  try { child.stdin.write(String(line).replace(/[\r\n]/g, ' ') + '\n'); return true } catch { return false }
}

function sendOverlay(event){
  if(overlay&&overlayReady&&!overlay.isDestroyed())overlay.webContents.send('lux-ui-event',event)
}
function layoutSnapshot(){
  if(!nativeLayout)return null
  let safe={left:0,top:0,right:1,bottom:1}
  try{
    const b=overlayBox||overlay.getBounds(),area=screen.getDisplayMatching(b).workArea
    safe={left:Math.max(0,Math.min(1,(area.x-b.x)/b.width)),top:Math.max(0,Math.min(1,(area.y-b.y)/b.height)),right:Math.max(0,Math.min(1,(area.x+area.width-b.x)/b.width)),bottom:Math.max(0,Math.min(1,(area.y+area.height-b.y)/b.height))}
    if(safe.right-safe.left<.05||safe.bottom-safe.top<.05)safe={left:0,top:0,right:1,bottom:1}
  }catch{}
  return {...nativeLayout,safe}
}
function sendLayout(){const layout=layoutSnapshot();if(layout)sendOverlay({type:'layout',layout})}
function setOverlayPointer(interactive,source='renderer'){
  if(!overlay||overlay.isDestroyed())return
  const want=Boolean(interactive)
  if(pointerRegionReady&&pointerInteractive===want)return
  pointerInteractive=want;pointerRegionReady=true
  // OS click-through is enforced by the small Win32 window shape (see
  // applyOverlayShape); never toggle the whole transparent BrowserWindow back
  // into hit testing. This state is only hover/UI reporting.
  diagnostic('overlay-pointer-mode',{interactive:want,source,shapeHitTest:true})
  report({kind:'ui-pointer-mode',interactive:want,ignoringMouse:false,shapeHitTest:true,source})
  pushState()
  reportOverlay({event:'pointer-region',source})
}
function applyOverlayShape(raw){
  if(!overlay||overlay.isDestroyed())return false
  if(!Array.isArray(raw)||!raw.length||typeof overlay.setShape!=='function'){diagnostic('overlay-shape-error',{message:'setShape unavailable or empty shape'});return false}
  const rects=[]
  for(const r of raw.slice(0,12)){
    if(!r||!['x','y','width','height'].every(k=>Number.isFinite(r[k])))return false
    const x=Math.max(0,Math.round(r.x)),y=Math.max(0,Math.round(r.y)),width=Math.round(r.width),height=Math.round(r.height)
    if(width<1||height<1||width>4096||height>4096||x+width>8192||y+height>8192)return false
    rects.push({x,y,width,height})
  }
  try{
    // Electron/Win32 window shape: pixels outside these small visible regions
    // are physically absent from the window's hit-test/input region. Panel and
    // bubble rectangles are added while visible, so controls remain operable.
    overlay.setShape(rects);overlayShape=rects
    if(!overlayShapeApplied){overlay.setIgnoreMouseEvents(false);overlayShapeApplied=true;pointerRegionReady=true}
    diagnostic('overlay-shape',{rects,hitTesting:'win32-window-shape-only'})
    report({kind:'ui-shape',rects,ignoringMouse:false,wholeWindowInteractive:false})
    setImmediate(readOverlayShape)
    return true
  }catch(err){diagnostic('overlay-shape-error',{message:String(err?.stack||err)});return false}
}
function overlayState(extra={}){return {type:'state',form,clip,speech:lastSpeechState,model:modelState,gait:motion?.gait||null,moving:Boolean(motion),facingDeg,transforming,autonomy:autonomyEnabled(),autonomySetting,curiosity:curiosityEnabled(),minimizedForFullscreen:luxHiddenForFullscreen,proactive:proactiveEnabled,proactiveBusy,proactiveCount,musicDance:{enabled:Boolean(musicDanceEnabled()),setting:musicDanceSetting,active:musicDanceActive,phase:lastMusicPresence.state,app:lastMusicPresence.app||'',qualifying:Boolean(lastMusicPresence.qualifying)},graphSfx:{enabled:Boolean(graphSfxEnabled()),setting:graphSfxSetting,available:graphSfxFiles.size,catalogReady:Boolean(graphSfxLookup),error:graphSfxError||undefined},panelOpen,pointerInteractive,layout:layoutSnapshot(),shape:overlayShape,overlayShapeCheck:lastOverlayShapeCheck,...extra}}
function pushState(extra={}){sendOverlay(overlayState(extra))}
function reportOverlay(extra={}){
  report({kind:'overlay-state',visible:Boolean(overlay&&!overlay.isDestroyed()&&overlay.isVisible()),ready:overlayReady,error:overlayLoadError||undefined,overlayHwnd,bounds:overlayBox?{...overlayBox}:overlay&&!overlay.isDestroyed()?overlay.getBounds():null,native:nativeInfo?{hwnd:nativeInfo.hwnd,x:nativeInfo.x,y:nativeInfo.y}:null,form,clip,speech:lastSpeechState.value,lastAction:lastUiAction,facingDeg,transforming,pointerInteractive,autonomy:autonomyEnabled(),autonomySetting,curiosity:curiosityEnabled(),minimizedForFullscreen:luxHiddenForFullscreen,proactive:proactiveEnabled,proactiveBusy,proactiveCount,lastProactive:lastProactiveInfo,layout:nativeLayout,overlayBoundsCheck:lastOverlayBoundsCheck||undefined,shape:overlayShape,overlayShapeCheck:lastOverlayShapeCheck||undefined,...extra})
}
function stateFile(){return join(app.getPath('userData'),'window-position.json')}
function loadSavedPosition(){
  try{const p=JSON.parse(readFileSync(stateFile(),'utf8'));if(Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.width)&&Number.isFinite(p.height))savedPosition=p}catch{}
}
function fitSavedToStage(){
  if(!savedPosition||!app)return
  const display=screen.getPrimaryDisplay(),scale=displayScale(display),area=display.workArea,margin=8
  const width=Math.round(Number(nativeSize)/scale),height=width
  // The transparent stage may legitimately overhang a screen edge while the
  // actual character (centred around the stage centre) remains reachable.
  // Clamp her visual centre, not the oversized window rectangle.
  const halfWidth=width*(150/1088),halfHeight=height*(230/1088)
  const lim=anchorLimits(area,halfWidth,halfHeight,margin)
  const cx=Math.max(lim.left,Math.min(savedPosition.x+width/2,lim.right))
  const cy=Math.max(lim.top,Math.min(savedPosition.y+height/2,lim.bottom))
  savedPosition={x:Math.round(cx-width/2),y:Math.round(cy-height/2),width,height}
}
function savePosition(bounds=overlayBox||overlay?.getBounds()){
  if(!bounds||!app)return
  try{mkdirSync(app.getPath('userData'),{recursive:true});savedPosition={x:bounds.x,y:bounds.y,width:bounds.width,height:bounds.height};writeFileSync(stateFile(),JSON.stringify(savedPosition))}catch{}
}
function displayScale(display){return Number(display?.scaleFactor)||1}
function ensureAgent(){
  if(agent&&agent.exitCode===null)return agent
  const exe=join(__dirname,'LuxWindowAgent.exe')
  if(!existsSync(exe))return null
  try{
    const child=spawn(exe,[],{stdio:['pipe','pipe','ignore'],windowsHide:true});agent=child
    child.stdin.on('error',()=>{})
    child.stdout.setEncoding('utf8');let buffer=''
    child.stdout.on('data',chunk=>{
      buffer+=chunk;let i
      while((i=buffer.indexOf('\n'))>=0){
        const line=buffer.slice(0,i).trim();buffer=buffer.slice(i+1);let r
        try{r=JSON.parse(line)}catch{continue}
        if(r.observe===true){
          const waiting=observeWaiters.get(r.id)
          if(waiting){observeWaiters.delete(r.id);clearTimeout(waiting.timer);waiting.resolve(r)}
          continue
        }
        if(r.move===true){
          const key=String(r.hwnd);moveInFlight.delete(key);pumpAgentMoves(agent);settleArrivalIfReady();continue
        }
        if(r.region===true){
          // Replies are ordered but shape updates can happen while a reply is in
          // flight. Only the newest request id belongs to the current window
          // region; stale replies must never raise a false bounds problem.
          if(r.id!==overlayRegionSeq||!overlayRegionPending)continue
          const q=overlayRegionPending.expected||[],exp=q.length?{x:Math.min(...q.map(v=>v.x)),y:Math.min(...q.map(v=>v.y)),right:Math.max(...q.map(v=>v.x+v.width)),bottom:Math.max(...q.map(v=>v.y+v.height))}:null
          if(exp){exp.width=exp.right-exp.x;exp.height=exp.bottom-exp.y}
          const cssScale=displayScale(screen.getDisplayMatching(overlayBox||overlay.getBounds()))
          const expectedPhysical=exp?{x:Math.round(exp.x*cssScale),y:Math.round(exp.y*cssScale),width:Math.round(exp.width*cssScale),height:Math.round(exp.height*cssScale)}:null
          const check={at:Date.now(),requestId:r.id,ok:Boolean(r.ok),regionType:r.type,x:r.x,y:r.y,width:r.width,height:r.height,expectedDIP:exp,expectedPhysical,cssScale}
          check.good=Boolean(r.ok)&&(!expectedPhysical||(Math.abs(check.x-expectedPhysical.x)<=6&&Math.abs(check.y-expectedPhysical.y)<=6&&Math.abs(check.width-expectedPhysical.width)<=6&&Math.abs(check.height-expectedPhysical.height)<=6))
          lastOverlayShapeCheck=check;diagnostic('overlay-region-check',check);report({kind:'overlay-region-check',...check})
          if(!check.good)report({kind:'problem',value:'Win32 overlay input region does not match intended small UI rectangles: '+JSON.stringify(check)})
          continue
        }
        if(r.passive===true){const good=r.ok&&r.disabled&&r.layered&&r.transparent&&r.colorKeyed;if(good)nativeDisplayDisabled=true;const proof={disabled:Boolean(r.disabled),layered:Boolean(r.layered),transparent:Boolean(r.transparent),colorKeyed:Boolean(r.colorKeyed),exBefore:r.before,exAfter:r.after};diagnostic('native-display-only',proof);report({kind:'native-display-only',...proof});if(!good)report({kind:'problem',value:'Native display-only layered click-through setup failed: '+JSON.stringify(r)})}
        if(r.region!==true&&Number.isFinite(r.width)&&Number.isFinite(r.height)&&r.ok){
          lastOverlayBoundsCheck={at:Date.now(),x:r.x,y:r.y,width:r.width,height:r.height}
          const expected=nativeInfo?.width||(overlayBox?Math.round(overlayBox.width*displayScale(screen.getDisplayMatching(overlayBox))):null)
          const good=!expected||(Math.abs(r.width-expected)<=16&&Math.abs(r.height-expected)<=16)
          diagnostic('overlay-bounds-check',{expected,actual:lastOverlayBoundsCheck,good});report({kind:'overlay-bounds-check',expected,actual:lastOverlayBoundsCheck,good})
          if(!good){lastOverlayBoundsCheck=null;report({kind:'problem',value:'Overlay window bounds drifted outside fixed stage tolerance.'})}
        }
      }
    })
    child.on('exit',()=>{if(agent===child){agent=null;moveInFlight.clear();queuedMoves.clear();for(const w of observeWaiters.values()){clearTimeout(w.timer);w.resolve(null)}observeWaiters.clear()}})
    return child
  }catch{return null}
}
// R23 backpressure: never enqueue an unbounded trail of stale SetWindowPos
// positions. Keep at most one in flight per HWND and one latest pending target.
// If Win32 is briefly busy, old intermediate positions are dropped rather than
// making the visible window coast after the native animation has stopped.
function pumpAgentMoves(a=agent){
  if(!a||a.exitCode!==null)return
  for(const [key,m] of queuedMoves){
    if(moveInFlight.has(key))continue
    queuedMoves.delete(key);moveInFlight.add(key)
    try{a.stdin.write(`move ${key} ${m.x} ${m.y}\n`)}catch{moveInFlight.delete(key);break}
  }
}
function movePhysicalWindow(hwnd,x,y){const a=ensureAgent();if(!a||!hwnd)return false;queuedMoves.set(String(hwnd),{x:Math.round(x),y:Math.round(y)});pumpAgentMoves(a);return true}
function agentWindowVisibility(hwnd,visible){const a=ensureAgent();if(!a||!hwnd)return false;try{a.stdin.write(`${visible?'showwin':'hidewin'} ${hwnd}\n`);return true}catch{return false}}
function observeDesktop(timeoutMs=650){
  const a=ensureAgent();if(!a)return Promise.resolve(null)
  return new Promise(resolve=>{
    const id=++observeSeq,w={id,resolve,timer:null}
    w.timer=setTimeout(()=>{if(observeWaiters.delete(id))resolve(null)},timeoutMs);w.timer.unref?.()
    observeWaiters.set(id,w)
    try{a.stdin.write(`observe ${id}\n`)}catch{clearTimeout(w.timer);observeWaiters.delete(id);resolve(null)}
  })
}
function readOverlayBounds(){if(!overlayHwnd)return false;const a=ensureAgent();if(!a)return false;try{a.stdin.write(`rect ${overlayHwnd}\n`);return true}catch{return false}}
function readOverlayShape(){if(!overlayHwnd)return false;const a=ensureAgent();if(!a)return false;try{const id=++overlayRegionSeq;overlayRegionPending={id,expected:overlayShape?overlayShape.map(r=>({...r})):[]};a.stdin.write(`region ${overlayHwnd} ${id}\n`);return true}catch{return false}}
function disableNativeInput(){if(!nativeInfo?.hwnd||nativeDisplayDisabled)return false;const a=ensureAgent();if(!a)return false;try{a.stdin.write(`passive ${nativeInfo.hwnd}\n`);return true}catch{return false}}
function moveOverlayPhysical(x,y){return movePhysicalWindow(overlayHwnd,x,y)}
function overlayHandleOf(win){try{const b=win.getNativeWindowHandle();return b.length>=8?Number(b.readBigInt64LE(0)):b.readInt32LE(0)}catch{return null}}
function moveNativePhysical(x,y){
  if(!nativeInfo?.hwnd)return false
  nativeInfo.x=Math.round(x);nativeInfo.y=Math.round(y)
  return movePhysicalWindow(nativeInfo.hwnd,nativeInfo.x,nativeInfo.y)
}
function moveLuxDip(x,y){
  if(!overlay||overlay.isDestroyed())return
  x=Math.round(x);y=Math.round(y)
  const display=screen.getDisplayMatching(overlayBox||overlay.getBounds()),scale=displayScale(display)
  if(overlayBox){overlayBox.x=x;overlayBox.y=y}
  if(!moveOverlayPhysical(Math.round(x*scale),Math.round(y*scale)))overlay.setPosition(x,y,false)
  moveNativePhysical(Math.round(x*scale),Math.round(y*scale))
}
function recenter(){
  if(!overlay||overlay.isDestroyed())return
  const display=screen.getPrimaryDisplay(),b=overlayBox||overlay.getBounds(),scale=displayScale(display),bounds=display.workArea
  const width=Math.round(Number(nativeSize)/scale),height=width
  const x=Math.round(bounds.x+(bounds.width-width)/2),y=Math.round(bounds.y+(bounds.height-height)/2)
  overlay.setBounds({x,y,width,height});overlayBox={x,y,width:overlay.getBounds().width,height:overlay.getBounds().height};moveNativePhysical(Math.round(x*scale),Math.round(y*scale));savePosition({x,y,width,height});setTimeout(readOverlayBounds,250)
  reportOverlay({event:'recenter'})
}

let overlayRecoveryTimer=null,overlayRecoveryAttempts=0
function showOverlayWindow(win,reason='loaded'){
  if(!win||win.isDestroyed()||process.env.LUX_UI_TEST_HIDDEN==='1')return false
  try{win.setAlwaysOnTop(true,'screen-saver')}catch{}
  try{win.showInactive();win.moveTop()}catch{}
  // Some Windows shell focus transitions ignore the first showInactive.
  // A short verified retry makes the interactive surface visible after reload.
  const check=(attempt=0)=>{
    if(!overlay||overlay!==win||win.isDestroyed())return
    const visible=win.isVisible()&&!win.isMinimized()
    if(!visible&&attempt<4){try{win.show();win.moveTop()}catch{};setTimeout(()=>check(attempt+1),160);return}
    diagnostic('overlay-visibility',{reason,attempt,visible:win.isVisible(),minimized:win.isMinimized(),bounds:win.getBounds(),url:win.webContents.getURL()})
    if(!visible){diagnostic('overlay-visibility-failed',{reason,attempt});if(overlay===win)destroyOverlay();scheduleOverlayRecovery('still-invisible');return}
    reportOverlay({event:attempt||reason!=='loaded'?'visibility-recovered':'loaded',visible:win.isVisible(),overlayReady})
  }
  setTimeout(()=>check(0),80)
  // Capture after the compositor has presented the now-visible window.
  setTimeout(async()=>{
    if(!diagnosticDir||!overlay||overlay!==win||win.isDestroyed())return
    const probeMenu=process.env.LUX_DIAGNOSTIC_PROBE_MENU==='1'
    try{
      if(probeMenu){
        await win.webContents.executeJavaScript(`(()=>{document.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:Math.max(18,innerWidth-360),clientY:150}));return true})()`)
        await new Promise(r=>setTimeout(r,350))
      }
      const s=await win.webContents.executeJavaScript(`JSON.stringify({readyState:document.readyState,visibility:document.visibilityState,hasFocus:document.hasFocus(),bodyClass:document.body.className,stageHidden:document.querySelector('#stage')?.hidden,panelHidden:document.querySelector('#panel')?.hidden,panelText:document.querySelector('#nav')?.textContent,bubbleHidden:document.querySelector('#bubble')?.hidden,choices:document.querySelectorAll('#choices button').length,title:document.title,ua:navigator.userAgent})`)
      diagnostic('ui-dom-state',JSON.parse(s))
      const img=await win.webContents.capturePage()
      if(img&&!img.isEmpty()){const bytes=img.toPNG();mkdirSync(diagnosticDir,{recursive:true});writeFileSync(join(diagnosticDir,'ui-ready.png'),bytes);diagnostic('ui-render-snapshot',{bytes:bytes.length,width:img.getSize().width,height:img.getSize().height})}
      if(probeMenu)await win.webContents.executeJavaScript(`(()=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return document.querySelector('#panel')?.hidden})()`).then(hidden=>diagnostic('ui-probe-closed',{panelHidden:hidden}))
    }catch(err){diagnostic('ui-snapshot-error',{message:String(err?.stack||err)})}
  },900)
  return true
}
function scheduleOverlayRecovery(reason){
  if(quitting||process.env.LUX_UI_TEST_HIDDEN==='1'||overlayRecoveryTimer)return
  overlayRecoveryAttempts++
  const delay=Math.min(10000,300*Math.pow(2,Math.min(overlayRecoveryAttempts,5)))
  diagnostic('overlay-recovery-scheduled',{reason,attempt:overlayRecoveryAttempts,delay})
  overlayRecoveryTimer=setTimeout(()=>{
    overlayRecoveryTimer=null
    if(quitting||!app)return
    if(overlay)destroyOverlay()
    const rect=nativeInfo?{x:nativeInfo.x,y:nativeInfo.y,width:nativeInfo.width,height:nativeInfo.height}:null
    try{createOverlay(rect);reportOverlay({event:'overlay-recreated',attempt:overlayRecoveryAttempts})}catch(err){diagnostic('overlay-recovery-error',{message:String(err?.stack||err)});scheduleOverlayRecovery('create-error')}
  },delay);overlayRecoveryTimer.unref?.()
}
function createOverlay(rect=null){
  if(!app||overlay||process.env.LUX_NO_OVERLAY==='1'||quitting)return
  const display=screen.getPrimaryDisplay(),scale=displayScale(display),bounds=display.workArea
  const width=Math.round((rect?.width||Number(nativeSize))/scale),height=Math.round((rect?.height||Number(nativeSize))/scale)
  let x=rect?Math.round(rect.x/scale):Math.round(bounds.x+(bounds.width-width)/2)
  let y=rect?Math.round(rect.y/scale):Math.round(bounds.y+(bounds.height-height)/2)
  if(savedPosition&&!rect&&process.env.LUX_NATIVE_X===undefined&&process.env.LUX_NATIVE_Y===undefined){x=savedPosition.x;y=savedPosition.y}
  let win
  try{win=new BrowserWindow({x,y,width,height,transparent:true,frame:false,hasShadow:false,resizable:false,movable:false,skipTaskbar:true,alwaysOnTop:true,show:false,focusable:true,minimizable:false,maximizable:false,fullScreenable:false,roundedCorners:false,title:'Elementalist Lux UI',webPreferences:{preload:join(__dirname,'overlay-preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:false,backgroundThrottling:false,spellcheck:false}})}catch(err){diagnostic('overlay-create-error',{message:String(err?.message||err)});return}
  overlay=win;overlayReady=false;overlayLoadError='';pointerInteractive=false;pointerRegionReady=false;overlayHwnd=overlayHandleOf(win);overlayBox={x,y,width:win.getBounds().width,height:win.getBounds().height};lastOverlayBoundsCheck=null;lastOverlayShapeCheck=null;overlayRegionPending=null;overlayShape=null;overlayShapeApplied=false;diagnostic('overlay-created',{attempt:overlayRecoveryAttempts,hwnd:overlayHwnd,bounds:overlayBox})
  // The stage is a large transparent hit-test surface. Default every pixel to
  // click-through; only the renderer's character/UI hit-test opts back in.
  try{win.setIgnoreMouseEvents(true,{forward:true});pointerRegionReady=true}catch(err){diagnostic('overlay-pointer-init-error',{message:String(err?.message||err)})}
  try{win.setAlwaysOnTop(true,'screen-saver')}catch{}
  win.setMenuBarVisibility(false)
  win.webContents.on('did-finish-load',()=>{
    if(overlay!==win||win.isDestroyed())return
    overlayReady=true;overlayLoadError='';overlayRecoveryAttempts=0
    diagnostic('overlay-did-finish-load',{bounds:win.getBounds()})
    showOverlayWindow(win,'loaded');pushState();reportOverlay({event:'loaded'})
  })
  win.webContents.on('console-message',event=>{
    const msg=typeof event?.message==='string'?event.message:''
    const rawLevel=event?.level
    const level=typeof rawLevel==='number'?rawLevel:({verbose:0,debug:1,info:2,warning:3,error:4}[String(rawLevel||'').toLowerCase()]??2)
    if(debug)console.error('[Lux overlay console]',level,msg)
    if(level>=2||/error|exception|uncaught/i.test(msg))diagnostic('overlay-console',{level,message:String(msg).slice(0,800),source:event?.sourceId||undefined,line:event?.lineNumber||undefined})
  })
  win.webContents.on('did-fail-load',(_e,code,desc,url,isMainFrame)=>{if(overlay!==win)return;overlayLoadError=code+' '+desc;diagnostic('overlay-load-failed',{code,desc,url,isMainFrame});reportOverlay({event:'load-failed',error:overlayLoadError});if(isMainFrame!==false)scheduleOverlayRecovery('load-failed')})
  win.webContents.on('render-process-gone',(_e,details)=>{if(overlay!==win)return;overlayLoadError='renderer gone: '+details.reason;overlayReady=false;diagnostic('overlay-renderer-gone',{reason:details.reason,exitCode:details.exitCode});reportOverlay({event:'renderer-gone',error:overlayLoadError});if(overlay===win){dragSession=null;try{win.destroy()}catch{}}scheduleOverlayRecovery('renderer-gone')})
  win.webContents.on('unresponsive',()=>{if(overlay!==win)return;diagnostic('overlay-unresponsive');overlayLoadError='renderer unresponsive';overlayReady=false;reportOverlay({event:'renderer-unresponsive'});if(overlay===win){dragSession=null;try{win.destroy()}catch{}}scheduleOverlayRecovery('unresponsive')})
  win.on('closed',()=>{
    if(overlay!==win)return
    overlay=null;overlayReady=false;dragSession=null;diagnostic('overlay-closed',{quitting});if(!quitting)scheduleOverlayRecovery('closed')
  })
  win.loadFile(join(__dirname,'overlay.html')).catch(err=>{if(overlay===win){overlayLoadError=String(err?.message||err);diagnostic('overlay-load-reject',{message:overlayLoadError});scheduleOverlayRecovery('load-reject')}})
  return win
}
function destroyOverlay(){
  overlayReady=false;dragSession=null
  if(overlayRecoveryTimer){clearTimeout(overlayRecoveryTimer);overlayRecoveryTimer=null}
  const win=overlay;overlay=null
  overlayHwnd=null;overlayBox=null;overlayShape=null;overlayShapeApplied=false
  if(win&&!win.isDestroyed()){try{win.destroy()}catch{}}
}
function stopAudio(){
  speechGeneration++
  const p=player;player=null
  if(p){try{p.kill()}catch{}}
  const file=playerFile;playerFile=null
  if(file){try{unlinkSync(file)}catch{}}
}
function notify(text){
  if(overlayReady||process.env.LUX_SPEECH_TEST==='1'||typeof Notification!=='function')return
  try{if(Notification.isSupported())new Notification({title:'Lux · '+form,body:String(text).slice(0,180),silent:true}).show()}catch{}
}
function playWav(file,onStart,durationMs){
  return new Promise((resolve,reject)=>{
    const quoted=file.replace(/'/g,"''")
    // R47: Load() only makes audio ready; it is not playback. Play() starts
    // asynchronous output on SoundPlayer's playback thread. Emit the start
    // signal only after that call has returned and playback has had a brief
    // chance to reach the audio device, then keep this process alive for the
    // full prepared WAV duration (no blocking PlaySync-before-signal).
    const settleMs=35,holdMs=Math.max(100,Math.ceil(Number(durationMs)||3000)+180)-settleMs
    const ps=`$ErrorActionPreference='Stop'; $p=New-Object System.Media.SoundPlayer -ArgumentList '${quoted}'; $p.Load(); $p.Play(); [Threading.Thread]::Sleep(${settleMs}); [Console]::Out.WriteLine('LUX_AUDIO_START'); [Console]::Out.Flush(); [Threading.Thread]::Sleep(${holdMs})`
    let started=false,settled=false,guard=null
    const p=player=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',ps],{windowsHide:true,stdio:['ignore','pipe','ignore']})
    const start=()=>{if(started||settled)return;started=true;if(guard){clearTimeout(guard);guard=null}try{onStart?.()}catch{}}
    if(p.stdout){p.stdout.setEncoding('utf8');p.stdout.on('data',d=>{if(String(d).includes('LUX_AUDIO_START'))start()})}
    const finish=(error,result)=>{if(settled)return;settled=true;if(guard){clearTimeout(guard);guard=null}if(player===p)player=null;error?reject(error):resolve(result)}
    guard=setTimeout(()=>{if(started)return;try{p.kill()}catch{};finish(new Error('Prepared audio did not confirm playback start'))},15000)
    p.once('error',e=>finish(e));p.once('exit',code=>finish(code===0?null:new Error('Speech playback exited '+code)))
  })
}
async function speak(text,seed,options={}){
  if(luxHiddenForFullscreen)return
  const line=String(text||'').replace(/[\x00-\x1f]+/g,' ').trim().slice(0,250)
  const units=spokenUnits(line)
  if(!units.length)return
  stopAudio()
  const id=speechGeneration,voiceForm=form
  const total=units.length;let elapsedAudio=0,elapsedMs=0,voice='s1mini',lastEngine='s1mini',progressTimer=null,playbackStarted=0
  try{
    lastSpeech={form:voiceForm,engine:'s1mini',voice:'s1mini-'+voiceForm,text:line,units:units.map(x=>x.text),synthesisMode:'whole-sentence',synthesisCalls:0,boundaryJoins:0,gapMs:0}
    lastSpeechState={value:'synthesizing',phase:'preparing-sentence',...lastSpeech,unitIndex:0,unitCount:total,preparedUnits:0,audibleUnits:0,totalUnits:total,displayText:''};report({kind:'speech-state',...lastSpeechState});pushState()
    // Natural prosody: synthesize the COMPLETE sentence in one S1-mini call.
    // Do not synthesize Han characters/words independently or insert silence
    // between them; that destroyed coarticulation and sentence intonation.
    // One raw recording from the model is played as one SoundPlayer buffer.
    if(id!==speechGeneration||quitting)return
    const result=await speech.render({key:textLanguage(line)+'_'+voiceForm,text:line,seed})
    if(id!==speechGeneration||quitting)return
    if(!result.bytes||!result.bytes.length)throw new Error('Empty audio for sentence')
    const parsed=parsePcm16Wav(result.bytes)
    elapsedAudio=parsed.duration
    elapsedMs=Number(result.ms)||0;voice=result.voice||voice;lastEngine=result.engine||lastEngine
    if(!Number.isFinite(elapsedAudio)||elapsedAudio<=0)throw new Error('Prepared sentence has no playable audio')
    const file=join(tmpdir(),'lux-s1mini-'+process.pid+'-'+id+'-sentence.wav')
    writeFileSync(file,result.bytes);playerFile=file
    // R33: one complete sentence is synthesized, loaded and played as one
    // continuous buffer. The bubble now also presents the complete sentence
    // immediately at playback start. The old per-character karaoke reveal was
    // display-only, but made a whole-sentence recording look/sound segmented.
    lastSpeech={form:voiceForm,engine:lastEngine,voice,duration:elapsedAudio,ms:elapsedMs,text:line,displayText:'',unitIndex:0,unitCount:total,unitText:units[0].text,audibleUnits:0,totalUnits:total,preparedUnits:total,phase:'prepared-sentence',playbackMode:'single-buffer',gapMs:0,synthesisMode:'whole-sentence',synthesisCalls:1,boundaryJoins:0,revealTiming:'whole-sentence-immediate-at-audio-onstart',frames:parsed.frames,sampleRate:parsed.fmt.sampleRate}
    // Sentence + contiguous WAV are complete, but the guest has not spoken yet.
    // Keep the bubble in preparing state (ellipsis, no words) while PowerShell
    // loads SoundPlayer. updateDisplay promotes to speaking only from onStart,
    // which is emitted after Load() succeeded and immediately before PlaySync().
    lastSpeechState={value:'synthesizing',...lastSpeech};report({kind:'speech-state',...lastSpeechState});pushState()
    let shownText=''
    const updateDisplay=()=>{
      if(id!==speechGeneration||quitting||!playbackStarted)return
      if(shownText===line)return
      shownText=line
      lastSpeech={...lastSpeech,duration:elapsedAudio,ms:elapsedMs,displayText:line,unitIndex:total-1,unitText:units[total-1].text,audibleUnits:total}
      lastSpeechState={value:'speaking',...lastSpeech};report({kind:'speech-state',...lastSpeechState});pushState()
    }
    await playWav(file,()=>{
      playbackStarted=Date.now()
      lastSpeech={...lastSpeech,playbackStartedAt:playbackStarted}
      // R47 synchronized action hooks: invoked only after SoundPlayer.Play()
      // has started output. Publish the audible speaking state first, then
      // release any voice-coupled action from this post-playback signal.
      updateDisplay();notify(line)
      if(typeof options?.onStart==='function'){try{options.onStart()}catch(err){report({kind:'problem',value:'Synchronized action start hook failed: '+String(err?.message||err)})}}
    },Math.ceil(elapsedAudio*1000)+180)
    if(progressTimer){clearInterval(progressTimer);progressTimer=null}
    if(id!==speechGeneration||quitting)return
    lastSpeechState={value:'idle',exitCode:0,...lastSpeech,text:line,displayText:line,unitIndex:total-1,unitCount:total,audibleUnits:total,totalUnits:total,duration:elapsedAudio,ms:elapsedMs,voice,form:voiceForm,preparedUnits:total,playbackMode:'single-buffer',gapMs:0,synthesisMode:'whole-sentence',synthesisCalls:1,boundaryJoins:0,revealTiming:'whole-sentence-immediate-at-audio-onstart',frames:parsed.frames,sampleRate:parsed.fmt.sampleRate}
    report({kind:'speech-state',...lastSpeechState});pushState()
  }catch(err){
    if(id!==speechGeneration||quitting)return
    if(!playbackStarted&&typeof options?.onFailure==='function'){try{options.onFailure(err)}catch{}}
    if(debug)console.error('[Lux speech]',err?.message||err)
    lastSpeechState={value:'error',error:String(err?.message||err).slice(0,240),text:line};report({kind:'speech-state',...lastSpeechState});pushState()
  }finally{
    if(progressTimer)clearInterval(progressTimer)
    if(id===speechGeneration&&playerFile){try{unlinkSync(playerFile)}catch{};playerFile=null}
  }
}
function warmSpeech(){return process.env.LUX_NO_SPEECH_WARM==='1'?Promise.resolve(false):speech.warm({key:'zh_'+form}).catch(()=>false)}

function launch () {
  if (quitting || child) return
  const exe = findNative()
  if (!exe) {
    report({kind: 'problem', value: 'Native D3D12 runtime not found. Build native/build-native-runtime.ps1 first.'})
    return
  }
  if(needsBook(clip)&&!bookReady()){
    report({kind:'problem',value:'Reading needs a supplied ward book. Starting in Idle1.'})
    clip='Idle1'
  }
  const args = ['--window', '--form', form, '--clip', clip, '--width', nativeSize, '--height', nativeSize, '--vfx', vfx || 'none', '--stdin-control']
  if (process.env.LUX_NATIVE_X !== undefined) args.push('--x', String(process.env.LUX_NATIVE_X))
  if (process.env.LUX_NATIVE_Y !== undefined) args.push('--y', String(process.env.LUX_NATIVE_Y))
  if(process.env.LUX_NATIVE_X===undefined&&process.env.LUX_NATIVE_Y===undefined&&savedPosition&&app){
    const s=displayScale(screen.getPrimaryDisplay());args.push('--x',String(Math.round(savedPosition.x*s)),'--y',String(Math.round(savedPosition.y*s)))
  }
  if (process.env.LUX_NATIVE_DXR === '0') args.push('--dxr', '0')
if (process.env.LUX_NATIVE_METRICS) args.push('--metrics', process.env.LUX_NATIVE_METRICS)
if (process.env.LUX_NATIVE_TRACE) args.push('--frame-trace', process.env.LUX_NATIVE_TRACE)
  child = spawn(exe, args, {env: {...process.env}, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true})
  warmSpeech()
  let out = '', err = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    out += chunk
    let p
    while ((p = out.indexOf('\n')) >= 0) {
      const line = out.slice(0, p).trim(); out = out.slice(p + 1)
      if (!line.startsWith('{')) { if (debug) console.log('[Lux native]', line); continue }
      let msg = null
      try { msg = JSON.parse(line) } catch {}
      if (!msg) continue
      if (msg.kind === 'lux-native-window-ready') {
        readyOnce = true
        if (readyFallback) { clearTimeout(readyFallback); readyFallback = null }
        nativeInfo={hwnd:msg.hwnd,x:msg.x,y:msg.y,width:msg.width,height:msg.height}
        // Display-only D3D surface: disabling its Win32 input window removes it
        // from the input hit-test chain completely. All interaction belongs to
        // the shaped Electron overlay; D3D presentation keeps running.
        disableNativeInput()
        createOverlay({x:msg.x,y:msg.y,width:msg.width,height:msg.height})
        report({kind: 'ready'})
        report({kind: 'form', value: form})
        reportOverlay({event:'native-ready'})
        scheduleAutonomy(autonomyDelay())
        scheduleCuriosity(curiosityDelay())
        scheduleFullscreenPoll(120)
      } else if (msg.kind === 'lux-native-window-form' && FORMS.includes(msg.form)) {
        form = msg.form
        report({kind: 'form', value: form})
        warmSpeech()
        pushState()
        reportOverlay({event:'form'})
      } else if (msg.kind === 'lux-native-transform-start') {
        transforming=true;turnGazeActive=false;lastTransform={from:msg.from,target:msg.target,form:msg.target,clip:msg.clip,vfx:msg.vfx,startedAt:Date.now(),phase:'transforming'};diagnostic('transform-start',lastTransform);report({kind:'transform-start',...lastTransform});reportOverlay({event:'transform-start',...lastTransform});pushState();playTransformGraphSfx(msg.target)
      } else if (msg.kind === 'lux-native-transform-complete' && FORMS.includes(msg.form)) {
        transforming=false;turnGazeActive=false;form=msg.form;clip='Idle1';lastTransform={...lastTransform,target:msg.form,form:msg.form,phase:'complete',durationMs:lastTransform?.startedAt?Date.now()-lastTransform.startedAt:undefined};diagnostic('transform-complete',lastTransform);report({kind:'transform-complete',...lastTransform});report({kind:'form',value:form,phase:'transformed'});reportOverlay({event:'transform-complete',...lastTransform});pushState()
        } else if (msg.kind === 'lux-native-face-instant') {
          facingDeg=((Number(msg.facing)||0)%360+360)%360;turnGazeActive=false
          report({kind:'facing',degrees:facingDeg,autonomous:false,reason:msg.reason||'instant-facing'});reportOverlay({event:'facing',degrees:facingDeg,reason:msg.reason||'instant-facing'});pushState()
        } else if (msg.kind === 'lux-native-turn-start') {
          turnGazeActive=true
        report({kind:'turn-start',direction:msg.direction,additiveClip:msg.additiveClip,durationMs:Number(msg.duration)*1000,fromDeg:msg.from,targetDeg:msg.to});diagnostic('turn-start',msg);pushState()
        } else if (msg.kind === 'lux-native-turn-complete') {
          turnGazeActive=false
        report({kind:'turn-complete',direction:msg.direction,additiveClip:msg.additiveClip,nativeTurnFrames:msg.frames,facingDeg:msg.facing});diagnostic('turn-complete',msg);pushState()
      } else if (msg.kind === 'lux-native-sfx') {
        routeNativeGraphSfx(msg)
      } else if (msg.kind === 'lux-native-motion-clock') {
        const nativeTime=Number(msg.time),speed=Number(msg.speed),period=nativeMotionClock?.period
        let unwrapped=nativeTime,wrap=0
        if(nativeMotionClock&&nativeMotionClock.clip===msg.clip&&Number.isFinite(nativeTime)&&Number.isFinite(nativeMotionClock.nativeTime)){
          let delta=nativeTime-nativeMotionClock.nativeTime
          wrap=period||0;if(wrap>0&&delta<-wrap/2)delta+=wrap
          unwrapped=nativeMotionClock.time+delta
        }
        nativeMotionClock={epochMs:Number(msg.epochMs),nativeTime,time:unwrapped,unwrapped,speed,clip:String(msg.clip||''),period:wrap}
      } else if (msg.kind === 'lux-native-layout') {
        // Latch the neutral character footprint once. Never chase animated
        // bone bounds: UI and chat bubbles stay still relative to Lux.
        const nums=['left','top','right','bottom'].map(k=>Number(msg[k]));if(!nativeLayout&&nums.every(Number.isFinite)&&nums[2]>nums[0]&&nums[3]>nums[1]){nativeLayout={left:Math.max(0,nums[0]),top:Math.max(0,nums[1]),right:Math.min(1,nums[2]),bottom:Math.min(1,nums[3]),width:Number(msg.width)||0,height:Number(msg.height)||0};sendLayout()}
      } else if (debug) console.log('[Lux native]', line)
    }
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', chunk => { err += chunk; if (err.length > 8000) err = err.slice(-4000); if (debug) process.stderr.write(chunk) })
  // The native process emits a structured ready line after its first successful present.
  // Keep a bounded fallback so a broken renderer cannot leave the host waiting forever.
  readyFallback = setTimeout(() => {
    if (!quitting && child && !readyOnce) report({kind: 'problem', value: 'Native renderer did not present its first frame in time.'})
  }, 8000)
  child.once('error', error => {
    if (debug) console.error('[Lux native] spawn error:', error.message)
    if (!quitting) report({kind: 'problem', value: 'Native renderer failed to start: ' + error.message})
  })
  child.once('exit', (code, signal) => {
    if (readyFallback) { clearTimeout(readyFallback); readyFallback = null }
    const exited=child; child = null
    nativeInfo=null;dragSession=null
    if (quitting) return
    if (code===0) {
      // The user closed the companion from its own menu/Escape. Do not fight
      // that choice by respawning forever; /lux desktop can start it again.
      report({kind:'shutdown',reason:'native-window-closed'})
      report({kind:'stopped',value:'closed by user'})
      if(app){quitting=true;stopAudio();speech.stop();if(agent){try{agent.kill()}catch{};agent=null}destroyOverlay();if(tray){try{tray.destroy()}catch{}}app.quit()}
      return
    }
    if (debug) console.error(`[Lux native] exited code=${code} signal=${signal} stderr-tail=${err.slice(-1000)}`)
    report({kind: 'problem', value: `Native renderer stopped (${code ?? signal ?? 'unknown'}).`})
    destroyOverlay()
    if (!restartTimer&&exited) restartTimer = setTimeout(() => { restartTimer = null; launch() }, 1500)
  })
}

function shutdown (reason='shutdown',notifyHost=true) {
  if (quitting) return
  diagnostic('shutdown-begin',{reason})
  if(notifyHost)report({kind:'shutdown',reason})
  quitting = true
  clearAutonomy()
  clearProactive()
  stopMusicMonitor('shutdown');musicDanceActive=false;musicDanceSuppressed=false
  clearCuriosity();if(fullscreenTimer){clearTimeout(fullscreenTimer);fullscreenTimer=null}if(fileWatchTimer){clearInterval(fileWatchTimer);fileWatchTimer=null}if(desktopReadTimer){clearTimeout(desktopReadTimer);desktopReadTimer=null}
  stopAudio();speech.stop();try{persona.stop()}catch{}
  clearTimeout(actionTimer);actionTimer=null;clearMotionTimers();clearTimeout(idleReturnTimer);idleReturnTimer=null;dragSession=null;motion=null
  if(overlay&&!overlay.isDestroyed())savePosition()
  destroyOverlay()
  if(agent){try{agent.kill()}catch{};agent=null}
  if (tray) { try{tray.destroy()}catch{}; tray=null }
  if (restartTimer) { clearTimeout(restartTimer); restartTimer = null }
  if (readyFallback) { clearTimeout(readyFallback); readyFallback = null }
  if (child) {
    const c = child
    try { c.stdin.write('quit\n') } catch {}
    const timer = setTimeout(() => { try { c.kill() } catch {} }, 1200)
    c.once('exit', () => clearTimeout(timer))
  }
}

const UI_ACTIONS=new Set(['castQ','castW','castE','castR','angryR','Laugh','Joke','Taunt','Dance','Idle2','Idle3','Idle4','play','read','idle'])
const MOVE_ACTIONS={walkSlow:'slow',walkBase:'base',walkHaste:'haste',walkHomeguard:'homeguard',walk:'base'}
function autonomySettingFile(){return app?join(app.getPath('userData'),'autonomy-setting.json'):null}
function loadAutonomySetting(){
  if(process.env.LUX_NO_AUTONOMY==='1')return
  try{const p=JSON.parse(readFileSync(autonomySettingFile(),'utf8'));if(typeof p.enabled==='boolean')autonomySetting=p.enabled}catch{}
}
function saveAutonomySetting(){try{const f=autonomySettingFile();if(f){mkdirSync(dirname(f),{recursive:true});writeFileSync(f,JSON.stringify({enabled:autonomySetting}))}}catch{}}
function autonomyEnabled(){return process.env.LUX_NO_AUTONOMY!=='1'&&autonomySetting}
function setAutonomy(enabled,origin='ui'){
  if(process.env.LUX_NO_AUTONOMY==='1'){report({kind:'autonomy-setting-rejected',reason:'disabled-by-environment'});return false}
  autonomySetting=Boolean(enabled);saveAutonomySetting();clearAutonomy()
  if(!autonomySetting&&motion?.autonomous){report({kind:'autonomy',phase:'stop-manual-setting',reason:'autonomous movement turned off'});stopWalk(true);lastOverlayBoundsCheck=null;readOverlayBounds()}
  if(autonomySetting)scheduleAutonomy(autonomyDelay())
  report({kind:'autonomy-setting',enabled:autonomySetting,origin,persisted:true,curiosityStillAllowed:curiosityEnabled()});pushState();reportOverlay({event:'autonomy-setting',enabled:autonomySetting});return true
}
function musicDanceSettingFile(){return app?join(app.getPath('userData'),'music-dance-setting.json'):null}
function musicDanceBaseAllowed(){return process.env.LUX_NO_MUSIC_DANCE!=='1'&&(process.env.LUX_NO_AUTONOMY!=='1'||process.env.LUX_MUSIC_TEST_FORCE==='1')}
function musicDanceEnabled(){return musicDanceBaseAllowed()&&musicDanceSetting}
function loadMusicDanceSetting(){try{const p=JSON.parse(readFileSync(musicDanceSettingFile(),'utf8'));if(typeof p.enabled==='boolean'&&musicDanceBaseAllowed())musicDanceSetting=p.enabled}catch{}}
function saveMusicDanceSetting(){try{const f=musicDanceSettingFile();if(f){mkdirSync(dirname(f),{recursive:true});writeFileSync(f,JSON.stringify({enabled:musicDanceSetting}))}}catch{}}
function musicPollMs(){const n=Number(process.env.LUX_MUSIC_POLL_MS);return Number.isFinite(n)&&n>=250?Math.min(10000,Math.round(n)):1500}
function musicMonitorStatus(){return {enabled:Boolean(musicDanceEnabled()),setting:musicDanceSetting,source:musicMonitor?'windows-smtc':process.env.LUX_MUSIC_TEST_FEED==='1'?'injected-test':'stopped',pollMs:musicPollMs(),errors:musicMonitorErrors}}
function stopMusicMonitor(reason='disabled'){
  if(musicMonitorRestart){clearTimeout(musicMonitorRestart);musicMonitorRestart=null}
  if(musicWatchdog){clearInterval(musicWatchdog);musicWatchdog=null}
  const p=musicMonitor;musicMonitor=null
  if(p){try{p.__luxMusicExpectedExit=true;p.kill()}catch{}}
  diagnostic('music-monitor-stop',{reason,hadProcess:Boolean(p)})
}
function startMusicMonitor(){
  if(!musicDanceEnabled()||quitting||musicMonitor||musicMonitorRestart)return false
  if(process.env.LUX_MUSIC_TEST_FEED==='1'){
    musicTracker.reset();lastMusicPresence=musicTracker.status();report({kind:'music-monitor',phase:'ready',source:'injected-test',pollMs:musicPollMs(),audioCaptured:false});return true
  }
  const script=join(__dirname,'music-windows.ps1')
  let p
  try{p=spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-PollMs',String(musicPollMs())],{windowsHide:true,stdio:['ignore','pipe','pipe']})}
  catch(err){report({kind:'music-monitor',phase:'error',error:String(err?.message||err).slice(0,180)});return false}
  musicMonitor=p;let buf='',errText=''
  lastMusicSnapshotAt=Date.now()
  // Stdout silence is a fault even when the PowerShell/WinRT helper stays alive.
  // Without this, one stuck RequestAsync/PlaybackInfo call would keep a stale
  // "qualified" state and let the native Dance_Loop run forever.
  const staleLimitMs=Math.max(6000,musicPollMs()*3+1500)
  musicWatchdog=setInterval(()=>{
    if(p!==musicMonitor||quitting)return
    const staleMs=Date.now()-lastMusicSnapshotAt
    if(staleMs<=staleLimitMs)return
    musicMonitorErrors++
    report({kind:'music-monitor',phase:'error',error:'media-session snapshot watchdog timeout',staleMs,limitMs:staleLimitMs,policy:'stop-dance-and-restart'})
    stopMusicMonitor('snapshot-watchdog')
    stopMusicDance('monitor-stalled',true,false)
    musicTracker.reset();lastMusicPresence=musicTracker.status();pushState()
    if(!quitting&&musicDanceEnabled())musicMonitorRestart=setTimeout(()=>{musicMonitorRestart=null;if(!quitting&&musicDanceEnabled())startMusicMonitor()},1800)
  },Math.max(500,Math.min(2000,Math.floor(staleLimitMs/3))))
  p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8')
  p.stdout.on('data',chunk=>{
    if(p!==musicMonitor)return
    buf+=chunk
    if(buf.length>131072){musicMonitorErrors++;report({kind:'music-monitor',phase:'error',error:'media session probe output exceeded cap'});try{p.kill()}catch{};buf='';return}
    let i
    while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(!line)continue;try{ingestMusicSnapshot(JSON.parse(line),Date.now())}catch(err){musicMonitorErrors++;if(musicMonitorErrors<=3)report({kind:'music-monitor',phase:'parse-error',error:String(err?.message||err).slice(0,120)})}}
  })
  p.stderr.on('data',d=>{errText=(errText+String(d)).slice(-700)})
  p.once('error',err=>{musicMonitorErrors++;report({kind:'music-monitor',phase:'error',error:String(err?.message||err).slice(0,180)})})
  p.once('exit',(code,signal)=>{
    if(p!==musicMonitor)return
    musicMonitor=null
    if(p.__luxMusicExpectedExit||quitting||!musicDanceEnabled())return
    musicMonitorErrors++;report({kind:'music-monitor',phase:'error',code:code??null,signal:signal||null,error:errText.trim().slice(-200)||'Windows media session probe exited'});diagnostic('music-monitor-exit',{code,signal})
    musicMonitorRestart=setTimeout(()=>{musicMonitorRestart=null;if(!quitting&&musicDanceEnabled())startMusicMonitor()},1800)
  })
  report({kind:'music-monitor',phase:'started',source:'windows-smtc',pollMs:musicPollMs(),audioCaptured:false,reads:'app id + PlaybackStatus only'});diagnostic('music-monitor-start',{pollMs:musicPollMs()});return true
}
function releaseMusicDanceForUser(reason,stopNative=true){
  if(!musicDanceActive)return false
  // A user takeover must end both halves of the ownership state: the host flag
  // and the native looping Dance. If the new user command is later rejected,
  // the old automatic loop must not be left running without an owner. Callers
  // that are about to send a replacement native command may pass stopNative=false
  // to avoid an extra Idle round-trip in the 0.2s blend chain.
  return stopMusicDance(reason,stopNative,true)
}
function stopMusicDance(reason='playback-ended',stopNative=true,suppressForPlayback=false){
  if(!musicDanceActive)return false
  musicDanceActive=false;if(suppressForPlayback)musicDanceSuppressed=true
  lastMusicDanceInfo={phase:'stopped',reason,stoppedAt:Date.now(),app:lastMusicPresence.app||null,suppressedForPlayback:Boolean(suppressForPlayback),userControl:Boolean(suppressForPlayback)}
  report({kind:'music-dance',phase:'stopped',reason,app:lastMusicPresence.app||null,suppressedForPlayback:Boolean(suppressForPlayback),userControl:Boolean(suppressForPlayback)});diagnostic('music-dance-stop',lastMusicDanceInfo)
  if(stopNative&&child&&!quitting&&clip==='Dance')finishTimedAction()
  pushState();return true
}
function musicDanceEligible(){
  return Boolean(musicDanceEnabled()&&child&&overlayReady&&!quitting&&!luxHiddenForFullscreen&&!motion&&!actionTimer&&!dragSession&&!transforming&&!turnGazeActive&&!proactiveBusy&&!panelOpen&&!screenLookBusy&&clip==='Idle1'&&lastSpeechState.value==='idle'&&!musicDanceActive&&!musicDanceSuppressed)
}
function startMusicDance(){
  if(!musicDanceEligible())return false
  const app=lastMusicPresence.app||'unknown',at=Date.now()
  const accepted=beginAction('Dance',{source:'music-auto',musicAuto:true,portrait:'smile',reason:'system-music-playing'})
  if(!accepted)return false
  musicDanceActive=true
  lastMusicDanceInfo={phase:'dancing',app,startedAt:at,reason:'system-music-playing',auto:true,loop:true}
  report({kind:'music-dance',phase:'dancing',app,automatic:true,loop:true,sustainedMs:lastMusicPresence.sustainedMs,noVoice:true});diagnostic('music-dance-start',lastMusicDanceInfo);pushState();return true
}
function ingestMusicSnapshot(payload,now=Date.now()){
  if(!musicDanceEnabled())return false
  lastMusicSnapshotAt=now
  const previous=lastMusicPresence,next=musicTracker.observe(payload,now);lastMusicPresence=next
  if(previous.state!==next.state||previous.app!==next.app||previous.qualifying!==next.qualifying){
    report({kind:'music-presence',state:next.state,playing:next.playing,holding:next.holding,qualifying:next.qualifying,app:next.app||null,previousApp:next.previousApp||undefined,sustainedMs:next.sustainedMs,audioCaptured:false});diagnostic('music-presence',{state:next.state,qualifying:next.qualifying,app:next.app||null});pushState()
  }
  if(next.state==='idle'&&musicDanceSuppressed){musicDanceSuppressed=false;report({kind:'music-dance',phase:'rearmed',reason:'playback-session-ended'});pushState()}
  if(musicDanceActive&&(!child||clip!=='Dance'||lastUiAction!=='Dance'))stopMusicDance('state-changed',clip==='Dance',false)
  if(next.qualifying&&!musicDanceActive&&!musicDanceSuppressed)startMusicDance()
  else if(!next.qualifying&&musicDanceActive)stopMusicDance('playback-ended',true,false)
  return true
}
function setMusicDance(enabled,origin='ui'){
  if(!musicDanceBaseAllowed()){report({kind:'music-dance-setting',enabled:false,setting:musicDanceSetting,origin,rejected:true,reason:'disabled-by-environment'});pushState();return false}
  musicDanceSetting=Boolean(enabled);saveMusicDanceSetting()
  if(!musicDanceSetting){stopMusicDance('setting-off',true,false);stopMusicMonitor('setting-off');musicTracker.reset();lastMusicPresence=musicTracker.status();musicDanceSuppressed=false}
  else{musicTracker.reset();lastMusicPresence=musicTracker.status();startMusicMonitor()}
  report({kind:'music-dance-setting',enabled:musicDanceEnabled(),setting:musicDanceSetting,origin,persisted:true});diagnostic('music-dance-setting',{enabled:musicDanceSetting,origin});pushState();return musicDanceSetting
}
function graphSfxSettingFile(){return app?join(app.getPath('userData'),'graph-sfx-setting.json'):null}
function loadGraphSfxSetting(){try{const p=JSON.parse(readFileSync(graphSfxSettingFile(),'utf8'));if(typeof p.enabled==='boolean')graphSfxSetting=p.enabled}catch{}}
function saveGraphSfxSetting(){try{const f=graphSfxSettingFile();if(f){mkdirSync(dirname(f),{recursive:true});writeFileSync(f,JSON.stringify({enabled:graphSfxSetting}))}}catch(err){diagnostic('graph-sfx-setting-error',{message:String(err?.message||err)})}}
function sendSfxEvent(event){
  if(!overlay||overlay.isDestroyed()||!overlayReady){if(event.type==='sfx-play'&&pendingSfx.length<48)pendingSfx.push(event);return}
  overlay.webContents.send('lux-ui-event',event)
}
function flushPendingSfx(){if(!overlay||overlay.isDestroyed()||!overlayReady)return;const q=pendingSfx.splice(0);for(const event of q)if(graphSfxEnabled())overlay.webContents.send('lux-ui-event',event)}
function setGraphSfx(enabled,origin='ui'){
  if(!graphSfxBaseAllowed()){report({kind:'graph-sfx-setting',enabled:false,setting:graphSfxSetting,origin,rejected:true,reason:'disabled-by-environment'});pushState();return false}
  graphSfxSetting=Boolean(enabled);saveGraphSfxSetting()
  if(!graphSfxSetting){pendingSfx.length=0;sendOverlay({type:'sfx-reset'})}
  report({kind:'graph-sfx-setting',enabled:graphSfxEnabled(),setting:graphSfxSetting,origin,persisted:true});diagnostic('graph-sfx-setting',{enabled:graphSfxSetting,origin});pushState();return graphSfxSetting
}
function graphSfxCandidates(formName,trackHash,eventKey){
  const tf=String(formName||''),tr=(Number(trackHash)>>>0).toString(16).padStart(8,'0'),ev=(Number(eventKey)>>>0).toString(16).padStart(8,'0')
  const list=graphSfxLookup&&graphSfxLookup.forms&&graphSfxLookup.forms[tf]&&graphSfxLookup.forms[tf][tr]&&graphSfxLookup.forms[tf][tr][ev]
  return Array.isArray(list)?list:[]
}
function playGraphSfxFile(serial,file,name,origin){
  if(!graphSfxEnabled()||!graphSfxFiles.has(file))return false
  sendSfxEvent({type:'sfx-play',serial,file,name:name||''})
  diagnostic('graph-sfx',{phase:'queued',origin,serial,name:name||'',file});report({kind:'graph-sfx',phase:'queued',origin,serial,name:name||'',file})
  return true
}
function routeNativeGraphSfx(msg){
  if(msg.action==='stop'){sendSfxEvent({type:'sfx-stop',serial:msg.serial});diagnostic('graph-sfx',{phase:'stop',serial:msg.serial});report({kind:'graph-sfx',phase:'stop',serial:msg.serial});return}
  if(!graphSfxEnabled()||!graphSfxLookup)return
  const choice=graphSfxCandidates(msg.form,msg.track,msg.event)[0]
  if(!choice||!Array.isArray(choice.files)||!choice.files.length)return
  const file=choice.files.length===1?choice.files[0]:choice.files[Math.floor(Math.random()*choice.files.length)]
  playGraphSfxFile(msg.serial,file,choice.name,'graph')
}
function playTransformGraphSfx(target){
  if(!graphSfxEnabled()||!graphSfxLookup)return false
  const group=graphSfxLookup.transform&&graphSfxLookup.transform[target];if(!group)return false
  let played=false
  for(const entry of group.sfx||[]){if(!entry.files?.length)continue;played=playGraphSfxFile('transform-'+(++graphSfxSeq),entry.files[0],entry.name,'transform')||played}
  for(const entry of group.vo||[]){if(!entry.files?.length)continue;const f=entry.files[Math.floor(Math.random()*entry.files.length)];played=playGraphSfxFile('transform-'+(++graphSfxSeq),f,entry.name,'transform-voice')||played}
  return played
}
try{
  ipcMain.handle('lux-sfx-catalog',()=>[...graphSfxFiles])
  ipcMain.handle('lux-sfx-load',(_event,file)=>{const name=String(file||'');if(!graphSfxFiles.has(name))throw Error('unknown graph SFX asset');return readFileSync(join(graphSfxDir,name))})
}catch(err){graphSfxError=String(err?.message||err).slice(0,240)}
function autonomyDelay(){
  const fixed=Number(process.env.LUX_AUTONOMY_MS)
  if(Number.isFinite(fixed)&&fixed>=100)return Math.round(fixed)
  return 8500+Math.floor(Math.random()*9500)
}
function curiosityEnabled(){return process.env.LUX_NO_AUTONOMY!=='1'&&process.env.LUX_NO_CURIOSITY!=='1'}
function curiosityDelay(){
  const fixed=Number(process.env.LUX_CURIOSITY_MS)
  if(Number.isFinite(fixed)&&fixed>=100)return Math.round(fixed)
  return 4200+Math.floor(Math.random()*4200)
}
function clearCuriosity(){if(curiosityTimer){clearTimeout(curiosityTimer);curiosityTimer=null}}
function scheduleCuriosity(delay){
  clearCuriosity();if(!curiosityEnabled()||!child||quitting)return
  curiosityTimer=setTimeout(runCuriosity,Math.max(100,Math.round(Number(delay)||curiosityDelay())))
}
function curiosityEligible(){
  return curiosityEnabled()&&Boolean(child)&&overlayReady&&!quitting&&!luxHiddenForFullscreen&&!motion&&!actionTimer&&!dragSession&&!transforming&&!turnGazeActive&&clip==='Idle1'&&lastSpeechState.value==='idle'&&!proactiveBusy&&!panelOpen
}
async function runCuriosity(){
  curiosityTimer=null;if(!curiosityEnabled())return
  if(!curiosityEligible()){scheduleCuriosity(700);return}
  if(curiosityBusy){scheduleCuriosity(700);return}
  curiosityBusy=true
  try{
    const observation=await observeDesktop()
    if(!curiosityEligible())return
    if(observation&&observation.ok!==false){
      const self={x:nativeInfo.x+nativeInfo.width/2,y:nativeInfo.y+nativeInfo.height/2,width:nativeInfo.width,overlayHwnd,nativeHwnd:nativeInfo.hwnd}
      const scale=displayScale(screen.getDisplayNearestPoint({x:Math.round(self.x),y:Math.round(self.y)}))
      // Cursor over Lux's own visible UI means "being petted/operated", not a
      // remote point to stare at; foreground external windows still qualify.
      const sensed={...observation,cursorOk:observation.cursorOk&&!pointerInteractive}
      const target=chooseCuriousTarget({observation:sensed,self,stageWidthDip:overlayBox?.width||nativeSize,displayScale:scale,cycle:curiosityCount,last:lastCuriosity})
      if(target){
        curiosityCount++
        const info={phase:target.hold?'gazing-hold':'notice',targetKind:target.kind,targetYawDeg:+target.yawDeg.toFixed(2),deltaPx:target.distance==null?null:+target.distance.toFixed(1),hold:target.hold,count:curiosityCount,source:'desktop-observer',autonomous:true,label:target.kind==='window'?'foreground-window':target.label}
        if(!target.hold)setFacing(target.yawDeg,{autonomous:true,reason:target.reason})
        lastCuriosity={...info,yawDeg:target.yawDeg,at:Date.now()}
        report({kind:'curiosity',...info,reason:target.reason});reportOverlay({event:'curious-look',targetKind:target.kind,yawDeg:info.targetYawDeg,hold:target.hold});diagnostic('curiosity',info);pushState()
      }
    }
  }catch(err){diagnostic('curiosity-error',{message:String(err?.message||err)})}
  finally{curiosityBusy=false;if(curiosityEnabled())scheduleCuriosity(curiosityDelay())}
}
function fullscreenGuardEnabled(){return process.platform==='win32'&&process.env.LUX_FULLSCREEN_GUARD!=='0'}
function fullscreenPollMs(){const n=Number(process.env.LUX_FULLSCREEN_POLL_MS);return Number.isFinite(n)&&n>=80?Math.round(n):750}
function scheduleFullscreenPoll(delay=fullscreenPollMs()){
  if(!fullscreenGuardEnabled())return
  if(fullscreenTimer)clearTimeout(fullscreenTimer)
  fullscreenTimer=setTimeout(pollFullscreen,Math.max(50,Math.round(Number(delay)||fullscreenPollMs())))
}
function minimizeForFullscreen(state){
  if(luxHiddenForFullscreen)return
  luxHiddenForFullscreen=true;clearAutonomy();clearCuriosity();clearTimeout(actionTimer);actionTimer=null;clearTimeout(idleReturnTimer)
  if(motion)stopWalk(false)
  if(lastSpeechState.value!=='idle'){stopAudio();lastSpeechState={value:'idle',reason:'minimized-for-fullscreen'};report({kind:'speech-state',...lastSpeechState})}
  try{if(overlay&&!overlay.isDestroyed())overlay.hide()}catch{}
  agentWindowVisibility(nativeInfo?.hwnd,false);sendNative('pause')
  const info={phase:'minimized',reason:'external-fullscreen-app',appClass:state.class||'',coverage:state.coverage,windowSize:[state.width,state.height],nativeHwnd:nativeInfo?.hwnd||null,overlayHidden:Boolean(overlay&&!overlay.isDestroyed()&&!overlay.isVisible())}
  report({kind:'lux-visibility',...info});reportOverlay({event:'minimized-for-fullscreen',...info});diagnostic('lux-visibility',info)
}
function restoreFromFullscreen(){
  if(!luxHiddenForFullscreen)return
  luxHiddenForFullscreen=false
  agentWindowVisibility(nativeInfo?.hwnd,true)
  try{if(overlay&&!overlay.isDestroyed()&&process.env.LUX_UI_TEST_HIDDEN!=='1'){overlay.showInactive();overlay.moveTop()}}catch{}
  sendNative('resume');readOverlayBounds()
  const info={phase:'restored',reason:'external-fullscreen-ended',nativeHwnd:nativeInfo?.hwnd||null,overlayVisible:Boolean(overlay&&!overlay.isDestroyed()&&overlay.isVisible())}
  report({kind:'lux-visibility',...info});reportOverlay({event:'visibility-restored',...info});diagnostic('lux-visibility',info)
  if(autonomyEnabled())scheduleAutonomy(autonomyDelay());if(curiosityEnabled())scheduleCuriosity(curiosityDelay());scheduleDesktopReads()
}
async function pollFullscreen(){
  fullscreenTimer=null
  if(!fullscreenGuardEnabled()||quitting)return
  if(fullscreenBusy||!nativeInfo||!overlay||overlay.isDestroyed()||!child){scheduleFullscreenPoll(400);return}
  fullscreenBusy=true
  try{
    const obs=await observeDesktop(500);if(!obs||quitting)return
    const external=externalWindowObservation(obs,{overlayHwnd,nativeHwnd:nativeInfo.hwnd});if(external)lastExternalWindow=external
    const state=isExternalFullscreen(obs,{overlayHwnd,nativeHwnd:nativeInfo.hwnd})
    lastFullscreenCheck={at:Date.now(),fullscreen:state.fullscreen,reason:state.reason,coverage:state.coverage??null,style:state.style??null,class:state.class??String(obs.class||'').slice(0,80)}
    if(state.fullscreen&&!luxHiddenForFullscreen)minimizeForFullscreen(state)
    else if(!state.fullscreen&&luxHiddenForFullscreen)restoreFromFullscreen()
  }catch(err){diagnostic('fullscreen-guard-error',{message:String(err?.message||err)})}
  finally{fullscreenBusy=false;if(!quitting)scheduleFullscreenPoll()}
}
function runLocalOcr(imagePath){
  return new Promise((resolve,reject)=>{
    const script=join(__dirname,'ocr-windows.ps1')
    const p=spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-ImagePath',imagePath],{windowsHide:true,stdio:['ignore','pipe','pipe']})
    let out='',err='',done=false
    const finish=(e,v)=>{if(done)return;done=true;clearTimeout(timer);e?reject(e):resolve(v)}
    const timer=setTimeout(()=>{try{p.kill()}catch{};finish(new Error('Local OCR timed out'))},25000)
    p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');p.stdout.on('data',d=>{out+=d;if(out.length>400000){try{p.kill()}catch{};finish(new Error('OCR output exceeded cap'))}});p.stderr.on('data',d=>{err+=d})
    p.once('error',e=>finish(e))
    p.once('exit',code=>{if(done)return;if(code!==0)return finish(new Error('Local OCR unavailable ('+code+'): '+err.slice(-160)));try{const line=out.replace(/^\ufeff/,'').trim().split(/\r?\n/).filter(Boolean).at(-1);finish(null,JSON.parse(line))}catch(e){finish(new Error('Local OCR returned invalid output: '+String(e.message||e)))}})
  })
}
async function lookAtActiveWindow(origin='ui'){
  if(screenLookBusy){report({kind:'screen-look',phase:'busy',origin});return false}
  if(!child||!overlayReady||quitting)return false
  if(luxHiddenForFullscreen){report({kind:'screen-look',phase:'deferred',origin,reason:'minimized-for-fullscreen'});return false}
  screenLookBusy=true;let temp=null
  try{
    const own={overlayHwnd,nativeHwnd:nativeInfo?.hwnd}
    const obs=await observeDesktop(800)
    let target=externalWindowObservation(obs,own)
    if(target)lastExternalWindow=target
    else if(lastExternalWindow)target=lastExternalWindow
    if(!target){report({kind:'screen-look',phase:'error',origin,code:'no-external-active-window'});return false}
    const self={x:nativeInfo.x+nativeInfo.width/2,y:nativeInfo.y+nativeInfo.height/2}
    const gaze=facingForWindow(target.window,self)
    // On-demand only: user action starts this look. Never log raw pixels or
    // window titles in diagnostic reports; title is used only as local OCR
    // context and source-name fallback.
    if(gaze){
      screenGazeHoldUntil=Date.now()+15000
      setFacing(gaze.yawDeg,{autonomous:false,reason:'active-window-look',target:'active-window'})
      report({kind:'screen-look',phase:'gazed',origin,target:'active-window',appClass:target.class||'',yawDeg:gaze.yawDeg,deltaPx:gaze.distancePx,holdMs:15000})
    }
    const w=target.window,width=Math.max(640,Math.min(1920,Math.round(w.right-w.left))),height=Math.max(420,Math.min(1200,Math.round(w.bottom-w.top)))
    const sources=await desktopCapturer.getSources({types:['window'],thumbnailSize:{width,height},fetchWindowIcons:false})
    const source=chooseCaptureSource(sources,target.foreground,target.title)
    if(!source||source.thumbnail.isEmpty()){report({kind:'screen-look',phase:'error',origin,code:'window-not-capturable',appClass:target.class||''});return false}
    const png=source.thumbnail.toPNG();if(!png?.length)throw new Error('Empty window thumbnail')
    temp=join(tmpdir(),'lux-screen-look-'+process.pid+'-'+Date.now()+'.png');writeFileSync(temp,png)
    report({kind:'screen-look',phase:'captured',origin,appClass:target.class||'',pngBytes:png.length,captureSize:source.thumbnail.getSize(),retained:false})
    if(luxHiddenForFullscreen||quitting)return false
    const ocr=await runLocalOcr(temp)
    if(!ocr?.ok)throw new Error(ocr?.error||'Windows OCR returned no result')
    const raw=normalizeOcr(Array.isArray(ocr.lines)&&ocr.lines.length?ocr.lines.join('\n'):ocr.text),text=clipForScreen(raw,3400)
    const summaryInput={text,windowTitle:target.title,truncated:raw.length>text.length}
    report({kind:'screen-look',phase:'ocr',origin,language:ocr.language||'',width:ocr.width||null,height:ocr.height||null,chars:text.length,lines:text?text.split('\n').length:0,truncated:summaryInput.truncated,readOnly:true,screenshotSaved:false,debugPreview:process.env.LUX_UI_DEBUG==='1'?text.slice(0,300):undefined})
    let understood=null,error=null,fallback=false
    if(text)try{understood=await persona.understandScreen(summaryInput)}catch(err){error=String(err?.message||err).slice(0,180)}
    if(luxHiddenForFullscreen||quitting)return false
    const summary=understood?.summary||fallbackScreenSummary(text,target.title);if(!understood)fallback=true
    lastScreenLook={at:new Date().toISOString(),appClass:target.class||'',origin,summary,engine:understood?.engine||'local-ocr-fallback',model:understood?.model||null,fallback,ocrChars:text.length,understandingMs:understood?.elapsedMs??null,yawDeg:gaze?.yawDeg??null}
    lastAutonomy={...lastAutonomy,phase:'screen-look',at:Date.now(),reason:'active-window-look'}
    report({kind:'screen-look',phase:'understood',origin,appClass:target.class||'',summary,engine:lastScreenLook.engine,model:lastScreenLook.model,fallback,understandingMs:lastScreenLook.understandingMs,ocrChars:text.length,error:error||undefined,screenshotSaved:false})
    reportOverlay({event:'screen-look',phase:'understood',summary,appClass:target.class||''});pushState()
    if(summary)speak(summary)
    return true
  }catch(err){
    report({kind:'screen-look',phase:'error',origin,error:String(err?.message||err).slice(0,240),screenshotSaved:false})
    return false
  }finally{
    if(temp){try{unlinkSync(temp)}catch{}}
    screenLookBusy=false
  }
}
function setFacing(value,meta={}){
  const n=Number(value);if(!Number.isFinite(n)||!child)return false
  facingDeg=((n%360)+360)%360
  sendNative(`face ${facingDeg.toFixed(3)}`)
  const info={degrees:facingDeg,autonomous:Boolean(meta.autonomous),reason:meta.reason||'explicit'}
  report({kind:'facing',...info});reportOverlay({event:'facing',...info});lastAutonomy=info.autonomous?{...info,at:Date.now()}:lastAutonomy;pushState();return true
}
function clearAutonomy(){if(autonomyTimer){clearTimeout(autonomyTimer);autonomyTimer=null}}
function scheduleAutonomy(delay){
  clearAutonomy();if(!autonomyEnabled()||!child||quitting)return
  autonomyTimer=setTimeout(runAutonomy,Math.max(100,Math.round(Number(delay)||autonomyDelay())))
}
function proactiveDelay(initial=false){
  const fixed=Number(process.env.LUX_PROACTIVE_MS)
  if(Number.isFinite(fixed)&&fixed>=100)return Math.round(fixed)
  return initial?32000+Math.floor(Math.random()*23000):52000+Math.floor(Math.random()*68000)
}
function proactiveMaxCount(){const n=Number(process.env.LUX_PROACTIVE_MAX);return Number.isFinite(n)&&n>=0?Math.floor(n):Infinity}
function proactiveSettingFile(){return app?join(app.getPath('userData'),'proactive-setting.json'):null}
function loadProactiveSetting(){
  if(process.env.LUX_NO_PROACTIVE==='1')return
  if(process.env.LUX_PROACTIVE_TEST_FORCE==='1')return
  try{const p=JSON.parse(readFileSync(proactiveSettingFile(),'utf8'));if(typeof p.enabled==='boolean')proactiveEnabled=p.enabled}catch{}
}
function saveProactiveSetting(){try{const f=proactiveSettingFile();if(f){mkdirSync(dirname(f),{recursive:true});writeFileSync(f,JSON.stringify({enabled:proactiveEnabled}))}}catch{}}
function clearProactive(){if(proactiveTimer){clearTimeout(proactiveTimer);proactiveTimer=null}}
function scheduleProactive(delay){clearProactive();if(!proactiveEnabled||quitting)return;proactiveTimer=setTimeout(runProactive,Math.max(100,Math.round(Number(delay)||proactiveDelay())))}
function proactiveQuietMs(){const n=Number(process.env.LUX_PROACTIVE_IDLE_MS);return Number.isFinite(n)&&n>=0?n:12000}
function noteUserActivity(source='ui'){
  lastUserActivityAt=Date.now()
  if(proactiveBusy){proactiveGeneration++;report({kind:'proactive',phase:'cancelled',reason:'user-activity',source})}
  if(proactiveEnabled&&!proactiveBusy)scheduleProactive(proactiveDelay())
}
function setProactive(enabled,origin='ui'){
  proactiveEnabled=Boolean(enabled)
  if(proactiveBusy)proactiveGeneration++
  clearProactive();saveProactiveSetting();diagnostic('proactive-setting',{enabled:proactiveEnabled,origin});report({kind:'proactive-setting',enabled:proactiveEnabled,origin});pushState();reportOverlay({event:'proactive-setting',proactive:proactiveEnabled})
  if(proactiveEnabled&&!proactiveBusy){lastUserActivityAt=Date.now();scheduleProactive(proactiveDelay(true))}
  return proactiveEnabled
}
function proactiveEligible(now=Date.now()){
  return Boolean(proactiveEnabled&&child&&overlayReady&&!quitting&&!motion&&!actionTimer&&!dragSession&&!transforming&&clip==='Idle1'&&lastSpeechState.value==='idle'&&!panelOpen&&now-lastUserActivityAt>=proactiveQuietMs()&&persona.status().ready&&proactiveCount<proactiveMaxCount())
}
function proactivePeriod(){const h=new Date().getHours();return h<6?'深夜':h<11?'上午':h<14?'中午':h<18?'下午':h<22?'傍晚':'夜晚'}
function runProactive(){
  proactiveTimer=null
  if(!proactiveEnabled||quitting)return
  const now=Date.now()
  if(!proactiveEligible(now)){
    if(proactiveCount>=proactiveMaxCount())return
    const quietLeft=Math.max(0,proactiveQuietMs()-(now-lastUserActivityAt))
    scheduleProactive(Math.max(250,Math.min(3000,quietLeft||2500)))
    return
  }
  // Reserve a quiet window: do not let the movement scheduler start an
  // unrelated gaze/walk while the local model is thinking or Lux is speaking.
  clearAutonomy()
  const token=++proactiveGeneration,started=Date.now(),voiceForm=form
  proactiveBusy=true
  lastProactiveInfo={phase:'thinking',startedAt:started,form:voiceForm}
  report({kind:'proactive',phase:'thinking',form:voiceForm});reportOverlay({event:'proactive-thinking'});diagnostic('proactive-thinking',{form:voiceForm})
  persona.initiate({requestedForm:voiceForm,period:proactivePeriod(),idleMinutes:Math.round((now-lastUserActivityAt)/6000)/10,recentProactive:recentProactive.slice(-3)}).then(async result=>{
    if(token!==proactiveGeneration||!proactiveEnabled||quitting){report({kind:'proactive',phase:'discarded',reason:'cancelled-or-disabled'});return}
    if(!proactiveEligible()){report({kind:'proactive',phase:'discarded',reason:'no-longer-idle'});return}
    const say=String(result.say||'').trim();if(!say)throw new Error('Empty proactive line')
    const at=Date.now();lastProactiveAt=at;proactiveCount++;recentProactive.push(say);if(recentProactive.length>6)recentProactive=recentProactive.slice(-6)
    lastProactiveInfo={phase:'speaking',form:voiceForm,say,at,model:result.model,elapsedMs:Date.now()-started,proactiveCount}
    report({kind:'proactive',phase:'speaking',say,form:voiceForm,model:result.model,thinkingMs:Date.now()-started,proactiveCount});reportOverlay({event:'proactive-speaking'});diagnostic('proactive-speaking',{say,form:voiceForm,thinkingMs:at-started})
    await speak(say)
    lastProactiveInfo={...lastProactiveInfo,phase:'done',finishedAt:Date.now(),speechState:lastSpeechState.value}
    report({kind:'proactive',phase:'done',say,form:voiceForm,proactiveCount,playbackMode:lastSpeechState.playbackMode,synthesisMode:lastSpeechState.synthesisMode})
  }).catch(err=>{
    if(token!==proactiveGeneration||quitting)return
    const message=String(err?.message||err).slice(0,300);lastProactiveInfo={phase:'error',error:message,at:Date.now()};report({kind:'proactive',phase:'error',error:message});diagnostic('proactive-error',{message})
  }).finally(()=>{
    proactiveBusy=false
    pushState();reportOverlay({event:'proactive-idle'})
    if(!quitting&&proactiveEnabled&&proactiveCount<proactiveMaxCount())scheduleProactive(proactiveDelay())
    if(autonomyEnabled()&&!autonomyTimer&&!motion&&!actionTimer&&!dragSession&&!transforming&&lastSpeechState.value==='idle')scheduleAutonomy(autonomyDelay())
  })
}
function runAutonomy(){
  autonomyTimer=null
  if(!autonomyEnabled()||!child||quitting)return
  if(luxHiddenForFullscreen)return
  if(Date.now()<screenGazeHoldUntil){scheduleAutonomy(screenGazeHoldUntil-Date.now()+300);return}
  if(proactiveBusy){scheduleAutonomy(700);return}
  // Never interrupt speaking, a selected action, drag, transformation or an
  // authored rest return. She chooses her own next move when truly idle.
  if(motion||actionTimer||dragSession||transforming||turnGazeActive||clip!=='Idle1'||lastSpeechState.value!=='idle'){scheduleAutonomy(700);return}
  if(autonomyActions%2===0){
    // First choose a side/back-facing direction; later wander anywhere in 360°.
    const heading=autonomyActions===0?Math.round(110+Math.random()*130):Math.round(Math.random()*359)
    autonomyActions++;setFacing(heading,{autonomous:true,reason:'idle-look'});scheduleAutonomy(autonomyDelay());return
  }
  const choices=['slow','base','base','base','haste','haste','homeguard'];const gait=choices[Math.floor(Math.random()*choices.length)]
  autonomyActions++
  const started=startWalk({autonomous:true,gait,speed:GAITS[gait].nominalDps})
  if(!started)scheduleAutonomy(1200)
}
function clearMotionTimers(){if(walkTimer){clearInterval(walkTimer);walkTimer=null}if(phaseTimer){clearTimeout(phaseTimer);phaseTimer=null}}
function scheduleIdleReturn(){
  clearTimeout(idleReturnTimer)
  idleReturnTimer=setTimeout(()=>{if(clip==='Idle_In'){clip='Idle1';lastUiAction='idle';pushState();reportOverlay({event:'idle-return'});if(!autonomyTimer)scheduleAutonomy(autonomyDelay())}},7480)
}
function stopWalk(sendIdle=false){
  const was=motion;arrivalPending=null;clearMotionTimers();motion=null
  if(was)lastMotionReport={...was,phase:'stopped'}
  if(sendIdle&&child){
    clearTimeout(idleReturnTimer);sendNative('stop');clip='Idle1';lastUiAction='walk-end';lastMotionReport=lastMotionReport?{...lastMotionReport,phase:'resting'}:lastMotionReport;pushState();reportOverlay({event:'walk-end'});report({kind:'locomotion',phase:'idle',gait:was?.gait||null,restClip:'Idle1',settled:true})
  }
}
function settleArrivalIfReady(){
  if(!arrivalPending||!motion||quitting)return
  if(agent&&(moveInFlight.size||queuedMoves.size))return
  const {autonomousWalk,finalBox}=arrivalPending;arrivalPending=null
  savePosition(finalBox);stopWalk(true);lastOverlayBoundsCheck=null;readOverlayBounds();reportOverlay({event:'walk-arrived',autonomous:autonomousWalk});if(autonomyEnabled())scheduleAutonomy(autonomyDelay())
}
function finishTimedAction(){stopWalk(false);if(!child||quitting)return;clearTimeout(idleReturnTimer);sendNative('stop');clip='Idle1';lastUiAction='auto-idle';pushState();reportOverlay({event:'auto-idle'})}
function beginAction(name,meta={}){
  if(luxHiddenForFullscreen){report({kind:'ui-action-deferred',value:String(name),reason:'minimized-for-fullscreen'});return false}
  clearTimeout(actionTimer);actionTimer=null
  if(transforming){report({kind:'ui-action-rejected',value:String(name).slice(0,80),reason:'form transformation in progress'});return false}
  if(Object.hasOwn(MOVE_ACTIONS,name)){
    const forced=MOVE_ACTIONS[name]
    const started=startWalk({...meta,gait:forced,speed:forced==='slow'?120:forced==='base'?220:forced==='haste'?400:600})
    if(started&&musicDanceActive&&!meta.musicAuto)releaseMusicDanceForUser('user-action',false)
    return started
  }
  stopWalk(false);clearTimeout(idleReturnTimer)
  if(!UI_ACTIONS.has(name)){report({kind:'ui-action-rejected',value:String(name).slice(0,80),reason:'not in cleaned action catalog'});return false}
  if(!child||!child.stdin||child.stdin.destroyed){report({kind:'ui-action-rejected',value:name,reason:'native window is not running'});return false}
  if(name==='read'&&!bookReady()){report({kind:'problem',value:'Reading needs the supplied Elementalist Ward book.'});return false}
  // Release only after validation. The accepted action below replaces the native
  // Dance in the same command batch, so no intermediate Idle is needed here.
  if(musicDanceActive&&!meta.musicAuto)releaseMusicDanceForUser('user-action',false)
  lastUiAction=name
  if(name==='idle'){
    sendNative('stop');clip='Idle1'
  }else{
    clip=name==='read'?'Reading':name==='play'?'Idle4':name
    sendNative(name==='read'?'action Reading':'action '+name)
  }
  if(Number(meta.ms)>0){actionTimer=setTimeout(()=>{actionTimer=null;finishTimedAction()},Math.max(400,Math.min(30000,Number(meta.ms))))}
  pushState({line:typeof meta.line==='string'?meta.line:undefined,face:typeof meta.face==='string'?meta.face:undefined})
 report({kind:'ui-action',name,clip,portrait:meta.portrait,line:meta.line,source:meta.source||undefined})
  reportOverlay({event:'action',action:name})
  return true
}
function startWalk(meta={}){
  if(!overlay||overlay.isDestroyed()||!nativeInfo)return false
  if(motion)stopWalk(false)
  nativeMotionClock=null
  clearMotionTimers();clearTimeout(actionTimer);actionTimer=null;clearTimeout(idleReturnTimer)
  const b=overlayBox||overlay.getBounds(),display=screen.getDisplayMatching(b),scale=displayScale(display),area=display.workArea
  // Native stage has a fixed square size. Electron may report extra invisible
  // borders on a moved window; never let those alter stride calibration or the
  // character anchor. The actual native HWND is authoritative.
  const width=Math.round((nativeInfo.width||Number(nativeSize))/scale),height=width
  const halfWidth=width*(150/1088),halfHeight=width*(230/1088)
  const current={x:nativeInfo.x/scale+width/2,y:nativeInfo.y/scale+width/2}
  const way=pickWaypoint({current,workArea:area,halfWidth,halfHeight})
  let target={...way.target}
  if(meta.target&&Number.isFinite(meta.target.x)&&Number.isFinite(meta.target.y)){
    const lim=way.lim;target={x:Math.max(lim.left,Math.min(meta.target.x,lim.right)),y:Math.max(lim.top,Math.min(meta.target.y,lim.bottom))}
  }
  let dx=target.x-current.x,dy=target.y-current.y,dist=Math.hypot(dx,dy)
  if(dist<48){
    // A tiny screen/edge corner: reflect to the opposite legal anchor.
    const lim=way.lim;target.x=Math.max(lim.left,Math.min(2*lim.left+lim.right-current.x,lim.right));dx=target.x-current.x;dy=0;dist=Math.abs(dx)
    if(dist<48){target.y=Math.max(lim.top,Math.min(2*lim.top+lim.bottom-current.y,lim.bottom));dy=target.y-current.y;dist=Math.hypot(dx,dy)}
  }
  if(dist<30){report({kind:'locomotion',phase:'blocked',reason:'no room to move'});return false}
  const forced=Object.hasOwn(GAITS,meta.gait)?meta.gait:null
  let requested=Number(meta.speed)
  if(forced&&(!Number.isFinite(requested)||requested<=0))requested=GAITS[forced].nominalDps
  if(!Number.isFinite(requested)||requested<=0)requested=220
  // Two different angles are required: heading is the 2D screen path, while
  // facing is the 3D yaw whose projected ground-forward axis lies on that
  // path. Under the elevated player camera these differ strongly on diagonals.
  const heading=yawForVector(dx,dy)
  const g=chooseGait(requested,{gait:forced,headingDeg:heading,stageWidthDip:width,zoomPercent:manualZoom})
  const strideBased=g.strideBased!==false,pxWorld=pixelsPerUnitDIP(width,scale,manualZoom)
  const facingHeading=Number.isFinite(g.facingYawDeg)?g.facingYawDeg:heading
  const speed=g.targetSpeedDps,durationSeconds=dist/speed,started=Date.now();facingDeg=facingHeading
  turnGazeActive=false
  const toeProfile=g.toeCalibration||null
  motion={startX:b.x,startY:b.y,targetX:target.x-width/2,targetY:target.y-width/2,widthDIP:width,heightDIP:height,dx:target.x-current.x,dy:target.y-current.y,dist,speed,heading,facingDeg:facingHeading,gait:g.name,rate:g.rate,started,durationSeconds,gaitClip:g.clip,phase:'accelerating',autonomous:Boolean(meta.autonomous),strideBased,motionMode:g.motionMode||'planted-strides',naturalDps:g.naturalDps,projectedNaturalPx1360:g.projectedNaturalPx1360??null,toeProfile,rootMotionMode:toeProfile?'toe-tip-raw-cadence-v1':'linear'}
  lastMotionReport={...motion,gait:g.name,rate:g.rate,speed,clip:g.clip}
  // A walk begins already aligned. The slow additive TurnL/R blend is right
  // for idle gaze, but during it the planted-foot trajectory would face the
  // previous heading; snap only locomotion starts so every frame is locked.
  sendNative(`faceinst ${facingHeading.toFixed(3)}`);sendNative(`gait ${g.name} ${g.rate.toFixed(5)}`)
  clip=g.clip;lastUiAction='walk'
  const autonomous=Boolean(meta.autonomous)
  if(autonomous){lastAutonomy={phase:'walk-start',gait:g.name,at:Date.now(),autonomous:true};report({kind:'autonomy',phase:'walk-start',gait:g.name})}
  const toeAudit=toeProfile?{source:toeProfile.source,speedDps:g.targetSpeedDps,periodSeconds:toeProfile.period,cadenceStepsPerSecond:2/toeProfile.period,cycleDistanceDip:toeProfile.cycleDistanceDip,cycleDisplacementDip:toeProfile.cycleDisplacementDip,requestedHeadingDeg:toeProfile.headingDeg,contacts:toeProfile.contacts,rootWiggleMaxDip:Math.max(...toeProfile.points.map((q,i)=>Math.hypot(q[0]-toeProfile.averageVelocityDip[0]*toeProfile.times[i],q[1]-toeProfile.averageVelocityDip[1]*toeProfile.times[i])))}:null
  const atStart={phase:'start',gait:g.name,clip:g.clip,rate:g.rate,rateTrim:g.rateTrim??1,speedDps:speed,headingDeg:heading,facingDeg:facingHeading,distDip:dist,naturalDps:g.naturalDps,projectedNaturalPx1360:g.projectedNaturalPx1360??null,strideModel:g.strideModel||'authored-staff-glide',pixelsPerWorldUnit:pxWorld,strideBased,motionMode:g.motionMode||'planted-strides',rootMotionMode:toeProfile?'toe-tip-raw-cadence-v1':'linear',toeCalibration:toeAudit,movementCorridor:{maxRiseOverRun:.18,headingDeg:heading,riseOverRun:dx!==0?dy/dx:null},from:{x:current.x,y:current.y},to:target,sourceViewport:{width,height,scale},autonomous}
  report({kind:'locomotion',...atStart});reportOverlay({event:'walk-start',...atStart})
  pushState({gait:g.name,motion:'moving'});if(!autonomous)report({kind:'ui-action',name:'walk',clip:g.clip,line:meta.line||''})
  if(g.name==='homeguard'){
    phaseTimer=setTimeout(()=>{if(!motion||motion.gait!=='homeguard')return;motion.gaitClip=g.loop;clip=g.loop;pushState();report({kind:'locomotion',phase:'loop',gait:'homeguard',clip:g.loop})},Math.max(50,Math.round(966.667/g.rate)))
  }
  walkTimer=setInterval(()=>{
    if(!motion)return
    if(!overlay||overlay.isDestroyed()||!nativeInfo){stopWalk(false);return}
    let x,y,p
    if(motion.toeProfile){
      if(!nativeMotionClock||nativeMotionClock.clip!==motion.gaitClip||!Number.isFinite(nativeMotionClock.time)){
        if(process.env.LUX_MOTION_TRACE)try{appendFileSync(process.env.LUX_MOTION_TRACE+'.clock','wait '+JSON.stringify({at:Date.now(),want:motion.gaitClip,clock:nativeMotionClock})+'\n')}catch{}
        return
      }
      nativeMotionClock.period=motion.toeProfile.period
      // Clock lines carry the animation time of the just-presented frame.
      // Default lead zero measured best for the short original-rate contacts;
      // the override is retained only for latency diagnostics.
      const clockLeadSeconds=Number(process.env.LUX_TOE_CLOCK_LEAD_MS??0)/1000
      const nowMs=Date.now(),elapsedSeconds=nativeMotionClock.time+clockLeadSeconds+Math.max(0,nowMs-nativeMotionClock.epochMs)/1000*(nativeMotionClock.speed||1)
      const q=toeRootPoint(motion.toeProfile,elapsedSeconds)
      x=motion.startX+q.x;y=motion.startY+q.y;p=q.progress/motion.dist
    }else{
      p=Math.min(1,(Date.now()-motion.started)/(motion.durationSeconds*1000))
      x=motion.startX+motion.dx*p;y=motion.startY+motion.dy*p
    }
    motion.finalX=x;motion.finalY=y
    if(process.env.LUX_MOTION_TRACE)try{appendFileSync(process.env.LUX_MOTION_TRACE,`${Date.now()},${motion.gait},${motion.rate},${x},${y}\n`)}catch{}
    const rawX=Math.round(x),rawY=Math.round(y)
    if(!Number.isFinite(rawX)||!Number.isFinite(rawY)){diagnostic('walk-position-invalid',{rawX,rawY});stopWalk(true);return}
    // Electron 45's native argument converter rejects JavaScript negative zero
    // (which Math.round returns for values in (-0.5,0] on Windows). A top-edge
    // autonomous walk can legitimately cross that physical coordinate.
    const nextX=rawX===0?0:rawX,nextY=rawY===0?0:rawY
    try{
      // Move both native surfaces with Win32 SetWindowPos(SWP_NOSIZE). Electron
      // setPosition on this transparent topmost window accumulated width/height
      // on every tick until its renderer exceeded tile-memory limits. The
      // tracked overlay box stays at the fixed stage size permanently.
      if(!moveOverlayPhysical(Math.round(x*scale),Math.round(y*scale)))overlay.setBounds({x:nextX,y:nextY,width:motion.widthDIP,height:motion.heightDIP},false)
      if(overlayBox){overlayBox.x=nextX;overlayBox.y=nextY}
    }catch(err){diagnostic('walk-set-position-error',{nextX,nextY,message:String(err?.message||err)});report({kind:'problem',value:'Walk positioning failed: '+String(err?.message||err)});stopWalk(true);if(autonomyEnabled())scheduleAutonomy(autonomyDelay());return}
    moveNativePhysical(Math.round(x*scale),Math.round(y*scale))
    if(p>=1){
      const autonomousWalk=Boolean(motion?.autonomous),finalBox={x:Math.round(Number.isFinite(motion.finalX)?motion.finalX:motion.targetX),y:Math.round(Number.isFinite(motion.finalY)?motion.finalY:motion.targetY),width:motion.widthDIP,height:motion.heightDIP}
      arrivalPending={autonomousWalk,finalBox};clearInterval(walkTimer);walkTimer=null
      settleArrivalIfReady()
    }
  },8) // R23: ask at 125Hz; Windows coalesces to ~64Hz instead of sleeping past every other 16ms tick.
  return true
}
function handleUiDrag(phase,p={}){
  if(phase==='start'){
    if(!overlay||overlay.isDestroyed()||!nativeInfo)return
    if(musicDanceActive)releaseMusicDanceForUser('user-drag')
    stopWalk(false);clearTimeout(actionTimer);actionTimer=null;clearTimeout(idleReturnTimer);idleReturnTimer=null
    if(clip!=='Idle1'){sendNative('action idle');clip='Idle1';pushState()}
    const b=overlayBox||overlay.getBounds(),display=screen.getDisplayMatching(b),scale=displayScale(display)
    dragSession={x:b.x,y:b.y,ox:Math.round(b.x*scale),oy:Math.round(b.y*scale),widthDIP:b.width,heightDIP:b.height,nx:nativeInfo.x,ny:nativeInfo.y,scale}
    ensureAgent();report({kind:'ui-drag',phase:'start'})
  }else if(phase==='move'){
    if(!dragSession||!overlay||overlay.isDestroyed())return
    const dx=Math.round(Number(p.dx)||0),dy=Math.round(Number(p.dy)||0)
    const x=dragSession.x+dx,y=dragSession.y+dy
    const ox=dragSession.ox+Math.round(dx*dragSession.scale),oy=dragSession.oy+Math.round(dy*dragSession.scale)
    if(!moveOverlayPhysical(ox,oy))overlay.setBounds({x,y,width:dragSession.widthDIP,height:dragSession.heightDIP},false)
    if(overlayBox){overlayBox.x=x;overlayBox.y=y}
    moveNativePhysical(dragSession.nx+Math.round(dx*dragSession.scale),dragSession.ny+Math.round(dy*dragSession.scale))
  }else if(phase==='end'){
    if(!dragSession)return
    dragSession=null;if(overlay&&!overlay.isDestroyed()){if(overlayBox)savePosition({...overlayBox});readOverlayBounds()}
    report({kind:'ui-drag',phase:'end',bounds:overlayBox?{...overlayBox}:overlay&&!overlay.isDestroyed()?overlay.getBounds():null});reportOverlay({event:'drag-end'})
  }
}
function publishModelState(event='model-state'){
  modelState=persona.status()
  sendOverlay({type:'model-state',model:modelState});report({kind:'model-state',...modelState});pushState()
}
function handlePersonaRequest(message,origin='ui'){
  const id=message.id||('persona-'+(++personaSeq)),text=String(message.text||'').replace(/[\x00-\x1f]+/g,' ').trim().slice(0,500)
  if(!text){report({kind:'persona-reply',id,error:'empty request',origin});return false}
  // A persona request is an explicit user interaction even when its asynchronous
  // model reply ends up choosing no action. Stop auto-dance now; otherwise the
  // ownership flag is cleared by the next snapshot while native Dance_Loop lives on.
  if(musicDanceActive)releaseMusicDanceForUser('user-persona')
  const assessment=classifyAbuse(text)
  if(assessment.abusive){
    // Do not generate, reward or mirror abusive content. The dignity boundary
    // is deterministic and local; the user's text never reaches the persona
    // language model. Trigger the original angry ultimate animation/VFX and
    // speak one short boundary line only after its audio is ready.
    const reply=angerReply(assessment.categories,text)
    lastUiAction='angryR'
    report({kind:'anger-trigger',id,origin,categories:assessment.categories,severity:assessment.severity,source:message.source||origin,textChars:text.length,policy:'local-dignity-boundary',llmCalled:false,reply,actionSync:'audio-onstart'})
    sendOverlay({type:'anger-trigger',id,categories:assessment.categories})
    let released=false
    const releaseAtAudioStart=(via='audio-onstart',error=null)=>{
      if(released)return;released=true
      const accepted=beginAction('angryR',{line:reply,face:'spark',reason:'abuse-policy'})
      const at=Date.now()
      report({kind:'action-synced-start',mode:'abuse-ultimate',name:'angryR',triggerId:id,via,accepted,audioStartedAt:at,error:error?String(error?.message||error).slice(0,180):undefined})
      report({kind:'persona-reply',id,origin,text,reply,action:'angryR',accepted,facing:0,facingSet:accepted,model:null,engine:'moderation-policy',elapsedMs:0,tokens:0,synchronized:via==='audio-onstart'})
    }
    speak(reply,undefined,{onStart:()=>releaseAtAudioStart('audio-onstart'),onFailure:err=>{report({kind:'anger-audio-unavailable',id,error:String(err?.message||err).slice(0,180)});releaseAtAudioStart('audio-error-fallback',err)}})
    return true
  }
  lastUiAction='persona';report({kind:'persona-request',id,origin,text})
  persona.respond(text,{requestedForm:form}).then(result=>{
    if(quitting)return
  const action=result.action||'none',hasFacing=Number.isFinite(result.facing),queuedAction=action!=='none',queuedFacing=hasFacing&&!Object.hasOwn(MOVE_ACTIONS,action)
  const baseReply={kind:'persona-reply',id,origin,text,reply:result.say,action,facing:result.facing??null,model:result.model,engine:result.engine,elapsedMs:result.elapsedMs,tokens:result.tokens}
  // R47: the personality model may pair a reply with an action/facing. Those
  // are visible motion: do not start them when the model returns (while local
  // S1-mini is still preparing the sentence). Release them only from the
  // post-Play audio-start callback, same as UI actionWithSpeech and abuse R.
  if(!queuedAction&&!queuedFacing){report({...baseReply,accepted:false,facingSet:false,synchronized:false});sendOverlay({type:'persona-reply',id,say:result.say,action,facing:result.facing??null});speak(result.say);return}
  let released=false
  const releaseAtAudioStart=(via='audio-onstart',error=null)=>{
    if(released)return;released=true
    let accepted=false,facingSet=false
    if(queuedFacing)facingSet=setFacing(result.facing,{reason:'persona',autonomous:true})
    if(queuedAction)accepted=beginAction(action,{line:result.say,face:'reply'})
    const at=Date.now()
    report({...baseReply,accepted,facingSet,synchronized:via==='audio-onstart',audioStartedAt:at,via,error:error?String(error?.message||error).slice(0,180):undefined})
    if(queuedAction)report({kind:'action-synced-start',mode:'persona-action',name:action,triggerId:id,via,accepted,facingSet,audioStartedAt:at,error:error?String(error?.message||error).slice(0,180):undefined})
  }
  report({kind:'action-sync-queued',mode:'persona-action',name:action,line:result.say,queuedAt:Date.now(),reason:'wait for real S1-mini playback start'})
  sendOverlay({type:'persona-reply',id,say:result.say,action,facing:result.facing??null})
  speak(result.say,undefined,{onStart:()=>releaseAtAudioStart('audio-onstart'),onFailure:err=>{const detail=String(err?.message||err).slice(0,180);report({kind:'action-speech-unavailable',mode:'persona-action',name:action,id,error:detail,released:false});report({...baseReply,accepted:false,facingSet:false,synchronized:false,error:detail});sendOverlay({type:'persona-error',id,error:detail})}})
  }).catch(err=>{
    const error=String(err?.message||err).slice(0,300);report({kind:'persona-reply',id,origin,error,model:modelState.model});report({kind:'problem',value:'Independent personality model: '+error});sendOverlay({type:'persona-error',id,error});publishModelState('model-error')
  })
  return true
}
function requestForm(next,origin='ui'){
  if(!FORMS.includes(next)||!child||quitting)return false
  if(next===form&&!transforming)return false
  if(transforming&&lastTransform?.target===next)return false
  if(musicDanceActive)releaseMusicDanceForUser('user-form')
  stopWalk(false);clearTimeout(actionTimer);actionTimer=null;clearTimeout(idleReturnTimer);idleReturnTimer=null
  const from=form;form=next;transforming=true;clip='Transform_'+next;lastUiAction='transform';lastTransform={from,target:next,phase:'preparing',startedAt:Date.now()}
  sendNative('form '+next);warmSpeech();pushState()
  report({kind:'form',value:next,phase:'transforming',from,origin});report({kind:'transform-request',from,target:next,origin});reportOverlay({event:'form-'+origin,...lastTransform})
  return true
}
function beginActionAtSpeechStart(name,meta={}){
  const line=String(meta.line||'').replace(/[\x00-\x1f]+/g,' ').trim().slice(0,250),at=Date.now()
  if(!line)return beginAction(name,meta)
  let fired=false
  const fire=(via='audio-onstart',error=null)=>{
    if(fired||quitting)return;fired=true
    const accepted=beginAction(name,{...meta,line})
    report({kind:'action-synced-start',mode:'ui-action',name,accepted,via,audioStartedAt:Date.now(),error:error?String(error?.message||error).slice(0,180):undefined})
    if(!accepted)stopAudio()
  }
  report({kind:'action-sync-queued',name,line,queuedAt:at,reason:'wait for actual S1-mini playback start'})
  speak(line,undefined,{onStart:()=>fire('audio-onstart'),onFailure:err=>{report({kind:'action-speech-unavailable',name,error:String(err?.message||err).slice(0,180),released:false});if(!fired){fired=true;report({kind:'action-sync-cancelled',name,reason:'speech playback did not start'})}}})
  return true
}
function handleUi(type,p={}){
  if(['action','actionWithSpeech','form','speak','personaAsk','stopSpeaking','zoom','recenter','chooseModel','useDefaultModel','dragStart','dragMove','dragEnd','toggleAutonomy','toggleMusicDance','toggleGraphSfx','lookAtActiveWindow'].includes(type))noteUserActivity('ui:'+type)
  if(type==='ready'){overlayReady=true;sendLayout();pushState();flushPendingSfx();reportOverlay({event:'ui-ready'});return}
  if(type==='panelVisibility'){panelOpen=Boolean(p.open);pushState();if(!panelOpen&&proactiveEnabled){lastUserActivityAt=Date.now();scheduleProactive(proactiveDelay())}return}
  if(type==='toggleProactive'){setProactive(!proactiveEnabled,'ui');return}
  if(type==='toggleAutonomy'){setAutonomy(!autonomyEnabled(),'ui');return}
  if(type==='toggleMusicDance'){setMusicDance(!musicDanceSetting,'ui');return}
  if(type==='toggleGraphSfx'){setGraphSfx(!graphSfxSetting,'ui');return}
  if(type==='lookAtActiveWindow'){lookAtActiveWindow('ui');return}
  if(type==='shape'){applyOverlayShape(p.rects);return}
  if(type==='pointerRegion'){setOverlayPointer(Boolean(p.interactive),String(p.source||'renderer-hit-test').slice(0,40));return}
  if(type==='action'){beginAction(String(p.name||''),p);return}
  if(type==='actionWithSpeech'){beginActionAtSpeechStart(String(p.name||''),p);return}
  if(type==='form'&&FORMS.includes(p)){requestForm(p,'ui');return}
  if(type==='zoom'&&Number.isFinite(p)){const v=Math.round(p);if(v>=50&&v<=200){manualZoom=v;sendNative('zoom '+v);reportOverlay({event:'zoom',zoom:v})}return}
  if(type==='speak'&&typeof p.text==='string'){speak(p.text);return}
  if(type==='personaAsk'){handlePersonaRequest({id:p.id||('ui-'+(++personaSeq)),text:p.text,source:p.source||'menu'},'ui');return}
  if(type==='chooseModel'){
    Promise.resolve().then(async()=>{
      if(!dialog||!overlay)return
      const picked=await dialog.showOpenDialog(overlay,{title:'Choose a local personality model',properties:['openFile'],filters:[{name:'GGUF language model',extensions:['gguf']}]})
      if(picked.canceled||!picked.filePaths?.length)return
      report({kind:'model-import-start',source:picked.filePaths[0]});modelState={...persona.status(),state:'importing'};pushState()
      try{const imported=await persona.chooseFile(picked.filePaths[0]);report({kind:'model-imported',modelId:imported.model.id,displayName:imported.model.displayName,copiedBytes:imported.model.sizeBytes,sha256:imported.model.sha256,originalRequired:false});publishModelState('model-loaded')}
      catch(err){report({kind:'problem',value:'Model import failed: '+String(err?.message||err)});publishModelState('model-error')}
    }).catch(err=>report({kind:'problem',value:'Model dialog failed: '+String(err?.message||err)}));return
  }
  if(type==='useDefaultModel'){
    Promise.resolve().then(async()=>{modelState={...persona.status(),state:'loading'};pushState();try{const r=await persona.useDefault();report({kind:'model-loaded',modelId:r.model.id,displayName:r.model.displayName});publishModelState('model-loaded')}catch(err){report({kind:'problem',value:'Default model failed: '+String(err?.message||err)});publishModelState('model-error')}});return
  }
  if(type==='stopSpeaking'){stopAudio();lastSpeechState={value:'idle'};report({kind:'speech-state',...lastSpeechState});pushState();return}
  if(type==='recenter'){recenter();return}
  if(type==='quit'){shutdown();if(app)app.quit();return}
  if(type==='dragStart'){handleUiDrag('start');return}
  if(type==='dragMove'){handleUiDrag('move',p);return}
  if(type==='dragEnd'){handleUiDrag('end');return}
}

if(app&&ipcMain)ipcMain.on('lux-ui',(event,message)=>{
  if(!overlay||overlay.isDestroyed()||event.sender!==overlay.webContents||!message||typeof message.type!=='string')return
  handleUi(message.type,message.payload===undefined?{}:message.payload)
})

function desktopWatchDirectory(){return process.env.LUX_DESKTOP_DIR||(app?app.getPath('desktop'):null)}
function desktopPollMs(){const n=Number(process.env.LUX_FILE_WATCH_MS);return Number.isFinite(n)&&n>=80?Math.round(n):1300}
function desktopStableMs(){const n=Number(process.env.LUX_FILE_STABLE_MS);return Number.isFinite(n)&&n>=100?Math.round(n):900}
function startDesktopFileWatcher(){
  if(process.env.LUX_NO_DESKTOP_FILES==='1'||fileWatchTimer)return
  const dir=desktopWatchDirectory();if(!dir)return
  fileBaseline=snapshotDesktop(dir);pendingDesktopFiles.clear()
  const info={phase:'ready',enabled:true,initialFiles:fileBaseline.size,readOnly:true,pollMs:desktopPollMs(),stableMs:desktopStableMs()}
  report({kind:'desktop-file-watch',...info});diagnostic('desktop-file-watch',info)
  fileWatchTimer=setInterval(pollDesktopFiles,desktopPollMs())
}
function pollDesktopFiles(){
  if(quitting)return
  const dir=desktopWatchDirectory();if(!dir)return
  const current=snapshotDesktop(dir),now=Date.now()
  if(!fileBaseline){fileBaseline=current;return}
  for(const fresh of detectNewFiles(fileBaseline,current)){
    pendingDesktopFiles.set(fresh.name,{firstSeen:now,signature:fresh.signature,path:fresh.path})
    report({kind:'desktop-file-watch',phase:'detected',name:fresh.name,extension:extname(fresh.name).toLowerCase(),bytes:fresh.size,readOnly:true});diagnostic('desktop-file-detected',{name:fresh.name,bytes:fresh.size})
  }
  for(const [name,p] of pendingDesktopFiles){
    const cur=current.get(name)
    if(!cur){pendingDesktopFiles.delete(name);continue}
    if(signatureChanged({signature:p.signature},cur)){p.signature=cur.signature;p.firstSeen=now;continue}
    if(now-p.firstSeen>=desktopStableMs()){
      pendingDesktopFiles.delete(name)
      desktopReadQueue.push({...cur,detectedAt:p.firstSeen,stableAfterMs:now-p.firstSeen})
      report({kind:'desktop-file-watch',phase:'stable',name:cur.name,bytes:cur.size});diagnostic('desktop-file-stable',{name:cur.name,bytes:cur.size})
      scheduleDesktopReads(20)
    }
  }
  fileBaseline=current
}
function scheduleDesktopReads(delay=0){
  if(quitting||desktopReadBusy||desktopReadTimer||!desktopReadQueue.length)return
  desktopReadTimer=setTimeout(()=>{desktopReadTimer=null;processDesktopReads()},Math.max(0,Number(delay)||0));desktopReadTimer.unref?.()
}
async function processDesktopReads(){
  if(desktopReadBusy||quitting||!desktopReadQueue.length)return
  const ready=child&&overlayReady&&!luxHiddenForFullscreen&&!transforming&&clip==='Idle1'&&lastSpeechState.value==='idle'&&!harnessTaskReading
  if(!ready){scheduleDesktopReads(650);return}
  desktopReadBusy=true
  try{
    while(desktopReadQueue.length&&child&&overlayReady&&!luxHiddenForFullscreen&&!transforming&&clip==='Idle1'&&lastSpeechState.value==='idle'&&!harnessTaskReading){
      const info=desktopReadQueue.shift()
      try{
        const decoded=readFileForUnderstanding(info.path)
        report({kind:'file-read',phase:'read',name:info.name,extension:decoded.extension||extname(info.name).toLowerCase(),bytes:decoded.bytes,bytesRead:decoded.bytesRead||0,textKind:decoded.kind,encoding:decoded.encoding||null,chars:decoded.text?.length||0,truncated:Boolean(decoded.truncated),readOnly:true})
        let understood=null,fallback=false,error=null
        if(decoded.ok){
          try{understood=await persona.understandFile({name:decoded.name,extension:decoded.extension,bytes:decoded.bytes,truncated:decoded.truncated,textKind:decoded.kind,text:decoded.text})}catch(err){error=String(err?.message||err).slice(0,180)}
        }
        if(luxHiddenForFullscreen){desktopReadQueue.unshift(info);break}
        const summary=understood?.summary||fallbackSummary(info.name,decoded,error||'source-unreadable');if(!understood)fallback=true
        lastDesktopFile={name:info.name,path:info.path,extension:decoded.extension||extname(info.name).toLowerCase(),bytes:decoded.bytes,textKind:decoded.kind,chars:decoded.text?.length||0,summary,model:understood?.model||null,engine:understood?.engine||'read-only-fallback',fallback,understandingMs:understood?.elapsedMs??null,at:new Date().toISOString()}
        report({kind:'file-understood',phase:'understood',name:info.name,extension:lastDesktopFile.extension,bytes:decoded.bytes,textKind:decoded.kind,chars:lastDesktopFile.chars,summary,engine:lastDesktopFile.engine,model:lastDesktopFile.model,fallback,understandingMs:lastDesktopFile.understandingMs,error:error||undefined})
        reportOverlay({event:'file-noticed',name:info.name,extension:lastDesktopFile.extension,bytes:decoded.bytes,readable:decoded.ok})
        // Reading animation and spoken understanding are released together at
        // the real PlaySync boundary (R28 beginActionAtSpeechStart).
        beginActionAtSpeechStart('read',{face:'read',line:summary,reason:'desktop-new-file',fileName:info.name})
        break // one new file at a time; next waits for speech to finish
      }catch(err){report({kind:'file-error',name:info?.name||'',error:String(err?.message||err).slice(0,240)})}
    }
  }finally{desktopReadBusy=false;if(desktopReadQueue.length)scheduleDesktopReads(800)}
}
function handleHarnessTask(message){
  const terminal=message.kind==='interrupted'||message.kind==='problem'||message.kind==='complete'
  const phase=String(message.phase||(terminal?'end':message.kind==='thinking'?'start':''))
  const cue=message.kind==='thinking'?'thinking':terminal?message.kind:undefined
  if(phase==='start'){
    if(harnessTaskActive){report({kind:'harness-task-link',phase:'duplicate-start-ignored',action:'read',source:'deepseek-harness'});return}
    harnessTaskActive=true
    if(luxHiddenForFullscreen){report({kind:'harness-task-link',phase:'deferred',reason:'minimized-for-fullscreen',source:'deepseek-harness'});return}
    const accepted=beginAction('read',{face:'read',reason:'harness-task-start',source:'deepseek-harness',line:''})
    harnessTaskReading=accepted
    report({kind:'harness-task-link',phase:accepted?'start':'start-busy',action:'read',accepted,source:'deepseek-harness',cue:cue||'harness-task',atWall:Date.now(),clip})
    if(accepted)diagnostic('harness-task-link',{phase:'start',clip,cue:cue||'harness-task'})
  }else if(phase==='end'){
    const wasReading=harnessTaskReading&&clip==='Reading'
    harnessTaskActive=false;harnessTaskReading=false
    if(wasReading&&!luxHiddenForFullscreen){stopWalk(false);sendNative('stop');clip='Idle1';lastUiAction='harness-task-complete';pushState();reportOverlay({event:'auto-idle',reason:'harness-task-end',cue:cue||'harness-task'})}
    report({kind:'harness-task-link',phase:'end',action:'read',wasReading,stopped:wasReading&&!luxHiddenForFullscreen,source:'deepseek-harness',cue:cue||'harness-task',terminalReason:message.reason||message.cue||undefined,atWall:Date.now(),clip})
    if(wasReading&&!luxHiddenForFullscreen)diagnostic('harness-task-link',{phase:'end',clip,cue:cue||'harness-task',reason:message.reason||undefined})
  }
}
function onParentMessage (m) {
  if (!m || typeof m !== 'object') return
  if(['personaAsk','form','facing','action','clip','zoom','reply','speak'].includes(m.kind))noteUserActivity('host:'+m.kind)
  if (m.kind === 'quit') { shutdown(); if (app) app.quit(); return }
  if (m.kind === 'personaAsk' && typeof m.text === 'string') { handlePersonaRequest({id:m.id,text:m.text},'harness'); return }
  if (m.kind === 'ui-debug' && process.env.LUX_UI_DEBUG === '1') { debugUi(m); return }
  if (m.kind === 'music-dance-debug' && process.env.LUX_MUSIC_TEST_FEED === '1' && m.payload) { ingestMusicSnapshot(m.payload,Date.now()); return }
  if(m.kind==='lookAtActiveWindow'){noteUserActivity('host:lookAtActiveWindow');lookAtActiveWindow('host');return}
  if(m.source==='harness-task'&&(m.kind==='thinking'||m.kind==='complete'||m.kind==='interrupted'||m.kind==='problem')){handleHarnessTask(m);return}
  if (m.kind === 'harness-task') { handleHarnessTask(m); return }
  if (m.kind === 'form' && FORMS.includes(m.value)) { requestForm(m.value,'host'); return }
  if (m.kind === 'facing'){ if(!setFacing(m.value,{reason:m.reason||'explicit'}))report({kind:'facing-rejected',value:m.value});return }
  if ((m.kind==='action'||m.kind==='clip')&&needsBook(m.value)&&!bookReady()){
    report({kind:'problem',value:'Reading needs a supplied ward book. See native/READING.md.'})
    return
  }
  if (m.kind === 'zoom' && Number.isInteger(m.value) && m.value >= 50 && m.value <= 200) {
    manualZoom=m.value;sendNative('zoom ' + m.value);reportOverlay({event:'zoom',zoom:m.value})
    return
  }
  if (m.kind === 'clip' && typeof m.value === 'string') {
    stopWalk(false);clearTimeout(idleReturnTimer)
    // An explicit clip command is a manual takeover. Stop and suppress the
    // same playback session; otherwise the next music snapshot would either
    // re-claim an Idle1 request or clear ownership without stopping native.
    if(musicDanceActive)releaseMusicDanceForUser('user-clip')
    if(m.value==='Idle_In'){sendNative('stop');clip='Idle1';report({kind:'locomotion',phase:'idle-request-remapped',requested:'Idle_In',restClip:'Idle1',reason:'raw Idle_In is a 7.43s root-motion performance, not stable rest'});pushState();reportOverlay({event:'clip'});return}
    clip=m.value;sendNative('clip ' + clip);pushState();reportOverlay({event:'clip'});return
  }
  if (m.kind === 'action' && typeof m.value === 'string') {
    if(Object.hasOwn(MOVE_ACTIONS,m.value)){beginAction(m.value,{});return}
    beginAction(m.value,{});reportOverlay({event:'action-from-host'});return
  }
  if (m.kind === 'vfx' && typeof m.value === 'string') { vfx = m.value; sendNative('vfx ' + (vfx || 'none')); return }
  if (m.kind === 'pause') { sendNative('pause'); return }
  if (m.kind === 'resume') { sendNative('resume'); return }
  // Narration: explicit speak requests and Harness /lux ask replies use the
  // current element adapter; generated PCM16 is played locally by SoundPlayer.
  if ((m.kind === 'reply' || m.kind === 'speak') && typeof m.value === 'string') { speak(m.value,m.seed); return }
  if (m.kind === 'stopSpeaking') { stopAudio();lastSpeechState={value:'idle'};report({kind:'speech-state',...lastSpeechState});pushState(); return }
}

async function debugUi(m){
  try{
    if(!overlay||overlay.isDestroyed())throw Error('overlay is not open')
    if(m.op==='eval'){
      const wrapped=`(async()=>{try{return {__luxOk:true,value:await (${String(m.code)})}}catch(e){return {__luxOk:false,error:String(e&&e.stack||e)}}})()`
      const result=await overlay.webContents.executeJavaScript(wrapped,true)
      if(!result.__luxOk)throw Error(result.error)
      report({kind:'ui-debug-result',id:m.id,value:result.value})
    }
    else if(m.op==='capture'){
      const image=await overlay.webContents.capturePage();if(!m.path)throw Error('capture needs path');mkdirSync(dirname(m.path),{recursive:true});writeFileSync(m.path,image.toPNG());report({kind:'ui-debug-result',id:m.id,value:{path:m.path,width:image.getSize().width,height:image.getSize().height}})
    }else if(m.op==='input'){
      for(const event of Array.isArray(m.events)?m.events:[])overlay.webContents.sendInputEvent(event);report({kind:'ui-debug-result',id:m.id,value:{sent:Array.isArray(m.events)?m.events.length:0}})
    }else if(m.op==='insertText'){
      await overlay.webContents.insertText(String(m.text||''));report({kind:'ui-debug-result',id:m.id,value:{inserted:String(m.text||'')}})
    }else if(m.op==='walk'){
      const started=startWalk({...m.meta,autonomous:false});report({kind:'ui-debug-result',id:m.id,value:{started}})
    }else if(m.op==='recenter'){
      recenter();report({kind:'ui-debug-result',id:m.id,value:{recenter:true}})
    }else throw Error('unknown debug op')
  }catch(err){report({kind:'ui-debug-result',id:m.id,error:String(err?.stack||err)})}
}

if (ipc) process.on('message', onParentMessage)
// An IPC disconnect not preceded by an explicit quit/stop is a helper failure,
// not a user exit. Clean up silently so the host watchdog sees an unexpected
// loss and respawns; reporting a normal shutdown here suppressed recovery.
process.on('disconnect', () => { if (ipc && !quitting) { diagnostic('parent-ipc-disconnect-unexpected'); shutdown('ipc-disconnect',false); if (app) app.quit() } })
process.on('SIGINT', () => { shutdown(); if (app) app.quit() })
process.on('SIGTERM', () => { shutdown(); if (app) app.quit() })

function createTray(){
  if(!app||tray||process.env.LUX_NO_TRAY==='1')return
  try{
    const image=nativeImage.createFromPath(join(root,'art','tray.png'))
    if(image.isEmpty())return
    tray=new Tray(image.resize({width:20,height:20}))
    tray.setToolTip('Elementalist Lux 1.2.2 · OpenAudio S1-mini')
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:'Elementalist Lux 1.2.2 · '+form,enabled:false},
      {label:'Speak sample · 试听当前形态',click:()=>speak((voiceSamples['zh_'+form]||voiceSamples.zh_Light).text)},
      {type:'separator'},
      {label:'Exit · 退出',click:()=>{shutdown();if(app)app.quit()}}
    ]))
  }catch(err){if(debug)console.error('[Lux tray]',err?.message||err)}
}

if (app) {
  app.setName('Elementalist Lux - Native D3D12')
  app.on('window-all-closed', () => {})
  app.on('before-quit', ()=>shutdown('app-before-quit'))
  app.on('will-quit', ()=>shutdown('app-will-quit'))
  app.whenReady().then(() => { diagnostic('app-ready');loadSavedPosition();fitSavedToStage();loadProactiveSetting();loadAutonomySetting();loadMusicDanceSetting();loadGraphSfxSetting();createTray();launch();startDesktopFileWatcher();scheduleProactive(proactiveDelay(true));if(musicDanceEnabled())startMusicMonitor(); if(process.env.LUX_NO_LLM_WARM!=='1')persona.start().then(()=>publishModelState('model-loaded')).catch(err=>{report({kind:'problem',value:'Local personality model unavailable: '+String(err?.message||err)});publishModelState('model-error')}) })
  setInterval(()=>report({kind:'heartbeat',at:Date.now(),overlayVisible:Boolean(overlay&&!overlay.isDestroyed()&&overlay.isVisible())}),10000)
} else {
  launch()
}
process.on('uncaughtException',err=>{diagnostic('uncaught-exception',{message:String(err?.stack||err)});try{report({kind:'problem',value:'Desktop helper fatal: '+String(err?.message||err)})}catch{};setTimeout(()=>process.exit(1),80)})
process.on('unhandledRejection',err=>{diagnostic('unhandled-rejection',{message:String(err?.stack||err)})})

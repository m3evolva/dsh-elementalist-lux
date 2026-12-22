// Capture deterministic modelviewer.lol reference screenshots + public WASM VFX statistics.
// Run with: runtime/electron-45.5.0/electron.exe native/build/modelviewer-tools/capture.cjs --out-dir <dir> [--only <name>]
const {app, BrowserWindow, session} = require('electron');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../../..');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('use-angle', 'd3d11');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const arg = (k, d = null) => {const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d;};
const outDir = path.resolve(arg('out-dir', path.join(root, 'native/evidence/reference-modelviewer'))); fs.mkdirSync(outDir, {recursive:true});
const only = arg('only', null);
const SCENES = [
  {id:'Idle1', form:'Light', clip:'Idle1', times:[0.5, 2.0]},
  {id:'Joke', form:'Light', clip:'Joke', times:[2.7, 3.0, 3.4]}, // raw MatOverride event at frame 80 = 2.6667s, its delay/until windows
  {id:'Spell1', form:'Light', clip:'Spell1', times:[0.35, 0.8]},
  {id:'Spell4', form:'Light', clip:'Spell4', times:[0.8, 1.4]},
  {id:'Transform_Water', form:'Light', clip:'transform_Start_Water', times:[0.5, 1.1, 2.0]},
  {id:'Transform_Magma', form:'Light', clip:'transform_Start_Magma', times:[0.5, 1.2, 2.4]},
  {id:'Dance', form:'Light', clip:'Dance_Loop', times:[0.5, 2.0, 4.0]},
].filter(s => !only || s.id === only);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const JS_UI = `(()=>{const st=document.querySelector('#k-stage'),sl=document.querySelector('[role=slider]'),cv=document.getElementById('canvas'),play=document.querySelector('.k-play');const r=sl?sl.getBoundingClientRect():null,c=cv?cv.getBoundingClientRect():null;return {ready:!!st&&!st.hasAttribute('data-loading')&&st.hasAttribute('data-ready'),ex:!!window.__lolExports,stats:!!window.__lolStats,slider:r?{x:r.x,y:r.y,width:r.width,height:r.height,now:sl.getAttribute('aria-valuenow'),max:sl.getAttribute('aria-valuemax'),min:sl.getAttribute('aria-valuemin')}:null,canvas:c?{x:c.x,y:c.y,width:c.width,height:c.height,bw:cv.width,bh:cv.height,opacity:getComputedStyle(cv).opacity}:null,play:play?play.getAttribute('aria-label'):null}})()`;
async function main() {
  await app.whenReady();
  await session.defaultSession.clearCache();
  const win = new BrowserWindow({show:false, width:1280, height:1000, backgroundColor:'#000000', webPreferences:{preload:path.join(__dirname,'preload.cjs'), contextIsolation:false, sandbox:false, nodeIntegration:false, backgroundThrottling:false, webSecurity:true}});
  const wc = win.webContents;
  const logs=[]; wc.on('console-message', (e)=>logs.push({level:e.level,message:String(e.message||'').slice(0,500)}));
  wc.on('render-process-gone', (_,details)=>{console.error('renderer gone', details);});
  const summary = {schema:1, generator:'native/build/modelviewer-tools/capture.cjs', startedAt:new Date().toISOString(), urlTemplate:'https://modelviewer.lol/model-viewer?id=99007', electron:process.versions.electron, chrome:process.versions.chrome, captures:[], failures:[]};
  for (const scene of SCENES) for (const t of scene.times) {
    const name = `${scene.id}@${t.toFixed(3)}s`;
    const metaPath=path.join(outDir,name+'.meta.json'), pngPath=path.join(outDir,name+'.png'), wasmPath=path.join(outDir,name+'.wasm.json');
    if (fs.existsSync(metaPath)&&fs.existsSync(pngPath)&&fs.existsSync(wasmPath)) {
      try { const prev=JSON.parse(fs.readFileSync(metaPath,'utf8')); if(prev.canvasSaved&&!prev.error){summary.captures.push(prev); console.log('SKIP EXISTING',name,'actual',prev.actualTime); continue;} } catch (_) {}
    }
    // Do not rely on pauseat (it can fire before the clip has started) or a time= URL (playback advances before ready).
    // Start at zero, pause via the site's own button, then seek with a trusted pointer click on its own timeline track.
    const url = `https://modelviewer.lol/model-viewer?id=99007&clip=${encodeURIComponent(scene.clip)}&form=${encodeURIComponent(scene.form)}&time=0`;
    let error=null, data=null, stats=null, ui=null, actualTime=null, shot=null;
    try {
      await wc.loadURL(url);
      let ready=false;
      for (let k=0; k<240; k++) {
        await sleep(300);
        try { ui=await wc.executeJavaScript(JS_UI); if (ui.ready && ui.ex && ui.stats && ui.slider && ui.canvas && ui.canvas.opacity!=='0') { ready=true; break; } } catch(e) { error=String(e); }
      }
      if (!ready) throw new Error('modelviewer did not become ready: '+JSON.stringify(ui));
      // Pause via the site's own button.
      await wc.executeJavaScript(`(()=>{const b=document.querySelector('.k-play');if(b&&b.getAttribute('aria-label')==='Pause animation')b.click();return true})()`);
      await sleep(250);
      ui=await wc.executeJavaScript(JS_UI);
      // Seek using trusted mouse input on the site's own timeline track.
      win.show(); await sleep(350); ui=await wc.executeJavaScript(JS_UI);
      let sl=ui.slider; // seek with iterative correction against the site's own ARIA reported time
      for (let attempt=0; attempt<5; attempt++) {
        const now=Number(await wc.executeJavaScript(`document.querySelector('[role=slider]')?.getAttribute('aria-valuenow')`));
        if (Number.isFinite(now) && Math.abs(now-t)<=0.035) break;
        const span=Math.max(1e-6,Number(sl.max)-Number(sl.min||0));
        const delta=Number.isFinite(now) ? (t-now) : (t-Number(sl.min||0));
        const fraction=Math.max(0,Math.min(1,(Number.isFinite(now)?now:Number(sl.min||0))/span + delta/span));
        const x=Math.round(sl.x+Math.min(0.998,Math.max(0.002,fraction))*sl.width), y=Math.round(sl.y+sl.height*0.5);
        wc.sendInputEvent({type:'mouseDown',x,y,button:'left',clickCount:1}); wc.sendInputEvent({type:'mouseUp',x,y,button:'left',clickCount:1});
        await sleep(400);
      }
      actualTime=await wc.executeJavaScript(`document.querySelector('[role=slider]')?.getAttribute('aria-valuenow')`);
      // Let paused lazy VFX slots / textures finish loading and rendering.
      await sleep(2200);
      // Read direct public WASM VFX stats.
      stats=await wc.executeJavaScript('window.__lolStats ? window.__lolStats() : null');
      // Capture the canvas rectangle from the compositor (toDataURL is cleared by the site's WebGL config).
      const rect=ui.canvas;
      shot=await wc.capturePage({x:Math.max(0,Math.round(rect.x)),y:Math.max(0,Math.round(rect.y)),width:Math.max(1,Math.round(rect.width)),height:Math.max(1,Math.round(rect.height))});
      fs.writeFileSync(path.join(outDir,name+'.png'),shot.toPNG());
      data={w:shot.getSize().width,h:shot.getSize().height};
      fs.writeFileSync(path.join(outDir,name+'.wasm.json'), JSON.stringify(stats,null,2)+'\n');
      const meta={scene:scene.id,form:scene.form,clip:scene.clip,targetTime:t,actualTime:actualTime!==null?Number(actualTime):null,formattedTime:actualTime,url,dims:data,canvasCssRect:rect,ui,canvasSaved:true,wasmStats:stats?{activeGen:stats.activeGen,count:stats.count,activeSystemCount:stats.activeSystemCount}:null,error};
      summary.captures.push(meta); fs.writeFileSync(path.join(outDir,name+'.meta.json'),JSON.stringify(meta,null,2)+'\n');
      console.log('CAPTURE',name,'actual',actualTime,'dims',data,'wasm',stats&&{count:stats.count,active:stats.activeSystemCount,gen:stats.activeGen});
    } catch(e) { summary.failures.push({scene:scene.id,time:t,error:String(e)}); console.error('FAIL',name,e); }
  }
  win.destroy(); summary.finishedAt=new Date().toISOString(); summary.logs=logs.slice(-120); fs.writeFileSync(path.join(outDir,'capture-summary.json'),JSON.stringify(summary,null,2)+'\n');
  app.quit();
}
main().catch(e=>{console.error(e); app.exit(1);});

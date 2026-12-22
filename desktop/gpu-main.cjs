// Transparent WebGL2 desktop shell (opt-in preview while the classic app is
// being migrated). No Canvas2D pet surface is loaded in this window.
const {app,BrowserWindow,ipcMain}=require('electron')
const {join}=require('node:path')
const fs=require('node:fs')
if(process.env.LUX_GPU_CDP_PORT)app.commandLine.appendSwitch('remote-debugging-port',String(Number(process.env.LUX_GPU_CDP_PORT)||0))
app.setName('Elementalist Lux WebGL2 Preview')
const dir=join(__dirname,'..')
const FORMS=['Light','Magma','Dark','Nature','Fire','Mystic','Storm','Water','Ice','Air']
let win=null
app.whenReady().then(()=>{
 const initial=FORMS.includes(process.env.LUX_GPU_FORM)?process.env.LUX_GPU_FORM:'Light'
 win=new BrowserWindow({
  width:520,height:520,frame:false,transparent:true,backgroundColor:'#00000000',hasShadow:false,resizable:false,alwaysOnTop:true,skipTaskbar:false,show:false,
  title:'Elementalist Lux · WebGL2',webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,preload:join(__dirname,'gpu-preload.cjs'),backgroundThrottling:false}
 })
 win.setTitle('Elementalist Lux · WebGL2')
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 ipcMain.handle('lux-gpu:model',(e,form)=>{
  if(e.sender!==win.webContents||!FORMS.includes(form))throw Error('Unknown form')
  return fs.promises.readFile(join(dir,'models',form+'.glb'))
 })
 ipcMain.on('lux-gpu:ready',e=>{if(e.sender===win.webContents){win.showInactive();if(process.env.LUX_GPU_SMOKE)console.log('LUX_GPU_READY')}})
 ipcMain.on('lux-gpu:close',e=>{if(e.sender===win.webContents)win.close()})
 win.once('ready-to-show',()=>win.showInactive())
 win.on('closed',()=>app.quit())
 win.loadFile(join(__dirname,'gpu.html'),{query:{form:initial,scale:String(process.env.LUX_GPU_SCALE||'1')}})
})
app.on('before-quit',()=>{win?.destroy()})

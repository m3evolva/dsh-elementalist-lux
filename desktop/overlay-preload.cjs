// Narrow, context-isolated bridge for the UI-only overlay. The renderer cannot
// access Node, the network or the filesystem; it only emits named UI gestures.
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('luxUI',{
  send:(type,payload)=>ipcRenderer.send('lux-ui',{type,payload}),
  onEvent:cb=>ipcRenderer.on('lux-ui-event',(_,event)=>cb(event)),
  sfxCatalog:()=>ipcRenderer.invoke('lux-sfx-catalog'),
  loadSfx:file=>ipcRenderer.invoke('lux-sfx-load',file)
})

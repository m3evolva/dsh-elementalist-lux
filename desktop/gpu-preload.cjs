const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('luxGPU',{
 model:form=>ipcRenderer.invoke('lux-gpu:model',form),
 ready:()=>ipcRenderer.send('lux-gpu:ready'),
 close:()=>ipcRenderer.send('lux-gpu:close')
})

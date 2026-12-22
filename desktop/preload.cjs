const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('luxHost',{
 area:()=>ipcRenderer.invoke('lux:area'),
 speech:job=>ipcRenderer.invoke('lux:speech',job),
 model:form=>ipcRenderer.invoke('lux:model',form),
 gpuInfo:()=>ipcRenderer.invoke('lux:gpu-info'),
 setGpuPreference:preference=>ipcRenderer.invoke('lux:gpu-pref',preference),
 relaunch:()=>ipcRenderer.invoke('lux:relaunch'),
 nativeGpuProbes:()=>ipcRenderer.invoke('lux:native-gpu-probes'),
 control:(cmd,v)=>ipcRenderer.send('lux:control',cmd,v),
 listen:cb=>ipcRenderer.on('lux:event',(_,e)=>cb(e))
})

// Independent native graphics capability wrappers used by diagnostics only.
// These binaries never render the Lux character and never change driver state.
const {execFile}=require('node:child_process')
const path=require('node:path')
const root=path.join(__dirname,'..','native','build')
function run(exe,args=[]){
 return new Promise(resolve=>{
  execFile(path.join(root,exe),args,{timeout:15000,windowsHide:true,maxBuffer:1048576,encoding:'utf8'},(error,stdout,stderr)=>{
   try{const data=JSON.parse(String(stdout).trim());data.probeExit=error?Number(error.code||1):0;resolve(data)}catch{resolve({error:String(error?.message||stderr||'invalid probe output'),probeExit:1})}
  })
 })
}
exports.collect=async()=>{
 const [opengl,vulkan,dxr]=await Promise.all([run('lux-gl-probe.exe'),run('lux-vulkan-probe.exe'),run('lux-dxr-probe.exe')])
 const devices=(vulkan.devices||[]).map((d,i)=>({index:i,name:d.name,vendorId:d.vendorId}))
 // Exercise each enumerated adapter, not only the host default. This keeps
 // NVIDIA + AMD coverage visible in the Electron diagnostics surface.
 const vulkanSmokes=await Promise.all(devices.map(d=>run('lux-vulkan-smoke.exe',[String(d.index)])))
 // DXGI can list the same physical adapter more than once (observed NVIDIA).
 // Keep the raw report, and expose a vendor/device-deduplicated hardware list
 // so UI counts do not overstate the number of distinct GPUs.
 const uniqueDxr=new Map()
 for(const a of dxr.adapters||[])if(a?.hardwareRaytracing&&!a.software)uniqueDxr.set(`${a.vendorId}:${a.deviceId}`,{vendorId:a.vendorId,deviceId:a.deviceId,name:a.name})
 const dxrHardwareDevices=[...uniqueDxr.values()]
 return {when:new Date().toISOString(),opengl,vulkan,vulkanSmoke:vulkanSmokes[0]||null,vulkanSmokes,dxr,dxrHardwareDevices}
}

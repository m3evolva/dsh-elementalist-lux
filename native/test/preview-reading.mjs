// Only a local DirectComposition window is opened. No desktop helper or game process.
import fs from 'node:fs'
import path from 'node:path'
import {spawn,spawnSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'

const cwd=fileURLToPath(new URL('../',import.meta.url))
const files=fs.readdirSync(path.join(cwd,'inputs/ward'),{recursive:true})
const installed=()=>fs.existsSync(path.join(cwd,'assets/runtime/lux-ward.bin'))
if(!installed()&&files.some(n=>/\.(glb|skn)$/i.test(n))){
  const result=spawnSync(process.execPath,['import-ward-book.mjs'],{cwd,stdio:'inherit',windowsHide:true})
  if(result.status!==0)process.exit(result.status??1)
}
const preview=installed()
console.log(preview?'Reading with the supplied animated book.':'Pose and elemental light preview only. No book source has been supplied.')
console.log('Press Escape to close the native preview.')
const forms=['Light','Fire','Water','Nature','Air','Magma','Storm','Ice','Mystic','Dark']
const args=['--window','--form',forms[0],'--clip','Idle1','--width','640','--height','640',
  '--stdin-control','--vfx','mounted','--seconds','25',...(preview?[]:['--ward-probe'])]
if(process.argv.includes('--metrics'))args.push('--metrics','evidence/reading/preview.json')
const p=spawn(path.join(cwd,'build/lux-native-runtime.exe'),args,{cwd,stdio:['pipe','pipe','inherit'],windowsHide:true})
const exited=new Promise((resolve,reject)=>{p.once('close',resolve);p.once('error',reject)})
p.stdin.on('error',e=>{if(e.code!=='EPIPE')throw e})
const timers=[]
function after(ms,line){
  timers.push(setTimeout(()=>{if(!p.stdin.destroyed)p.stdin.write(line+'\n')},ms))
}
for await(const line of createInterface({input:p.stdout})){
  if(!line.startsWith('{'))continue
  const m=JSON.parse(line)
  if(m.kind==='lux-native-window-ready'){
    after(420,'action read')
    after(3000,'pause')
    after(3800,'resume')
    forms.slice(1).forEach((f,i)=>after(5250+i*1875,'form '+f))
    after(22900,'action idle')
  }else if(m.kind==='lux-native-window-form')console.log(m.form)
}
timers.forEach(clearTimeout)
process.exitCode=(await exited)??1

// A single local 1.2.2 window. No host settings or game client are touched.
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
const cwd=fileURLToPath(new URL('../',import.meta.url))
const fire=process.argv.includes('--fire'),storm=process.argv.includes('--storm')
const args=['--window','--form',storm?'Storm':fire?'Fire':'Light','--clip','Idle1','--width','640','--height','640',
  '--stdin-control','--vfx','mounted','--seconds',storm?'17':fire?'24':'41']
if(process.argv.includes('--metrics'))args.push('--metrics',storm?'evidence/rebuild/storm-preview.json':fire?'evidence/rebuild/fire-preview.json':'evidence/rebuild/light-dark-preview.json')
const child=spawn(cwd+'build/lux-native-runtime.exe',args,{cwd,windowsHide:true,stdio:['pipe','pipe','inherit']})
const closed=new Promise((resolve,reject)=>{child.once('close',resolve);child.once('error',reject)})
child.stdin.on('error',e=>{if(e.code!=='EPIPE')throw e})
const cues=storm?[
  [650,'action angryR'],[4500,'action castW'],[7300,'action castR'],
  [11100,'zoom 125'],[12050,'action angryR'],[15800,'zoom 100']
]:fire?[
  [550,'pause'],[1500,'vfx none'],[2700,'vfx mounted'],[4100,'resume'],
  [5500,'action Run'],[8100,'action castQ'],[10200,'action castW'],
  [13200,'action castE'],[15900,'action castR'],[20100,'action Dance']
]: [
  [7600,'action castW'],[10100,'action idle'],[11000,'form Dark'],
  [15750,'pause'],[16250,'vfx none'],[17400,'vfx mounted'],[18300,'resume'],
  [19400,'action Run'],[21600,'action castR'],[24900,'action read'],[29600,'action idle'],
  [30100,'form Storm'],[30400,'zoom 150'],[32400,'zoom 100'],
  [32800,'action castW'],[35500,'action angryR']
]
const timers=[]
for await(const line of createInterface({input:child.stdout})){
  console.log(line)
  if(!line.startsWith('{')||JSON.parse(line).kind!=='lux-native-window-ready')continue
  for(const [ms,cmd] of cues)timers.push(setTimeout(()=>{
    if(!child.stdin.destroyed)child.stdin.write(cmd+'\n')
  },ms))
}
timers.forEach(clearTimeout)
process.exitCode=(await closed)??1

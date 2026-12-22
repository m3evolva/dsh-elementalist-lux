// Consecutive DX12 frames. Idle loops are sampled to the nearest 25 ms.
import {encode} from './encode-webp.mjs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const exe='build/lux-native-runtime.exe',out='evidence/rebuild/',scratch='build/gallery/'
for(const dir of [out,scratch])fs.mkdirSync(dir,{recursive:true})
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const size=640,fps=40,data={runtime:sha(exe),size,sequences:[]}
const clips=JSON.parse(fs.readFileSync('evidence/runtime/runtime-animation-selftest.json')).clipSummary
for(const [form,clip,file,pose,angry=false] of [
  ['Light','Idle1','Light-flow.webp',4.74],['Light','Idle1','Light-idle.webp'],
  ['Dark','Idle1','Dark-idle.webp'],['Dark','Run_Base','Dark-run.webp'],
  ['Light','Spell2','Light-W.webp'],['Fire','Spell2','Fire-W.webp'],
  ['Dark','Spell4','Dark-R.webp'],['Water','Spell4','Water-R.webp'],
  ['Storm','Spell2','Storm-W.webp'],['Storm','Spell4','Storm-R.webp'],
  ['Storm','Spell4','Storm-Angry-R.webp',null,true]
]){
  const duration=clips.find(c=>c.name===clip&&c.form===form).duration
  const spell=clip.startsWith("Spell")
  const count=Math.round(fps*(pose?6:clip==='Run_Base'?duration*3:duration))
  const raw=scratch+file+'-'+process.pid+'.rgba'
  const args=['--capture','--form',form,'--clip',clip,'--time',pose??0,'--loop',spell?0:1,'--showcase',spell?1:0,
    '--vfx','mounted','--vfx-time',0,'--width',size,'--height',size,'--fps',fps,
    '--frames',count,'--sequence',raw,...(pose?['--hold-pose']:[]),...(angry?['--angry-r']:[])]
  try{
    const p=spawnSync(exe,args.map(String),{env:{...process.env,LUX_ADAPTER:'nvidia'},windowsHide:true,encoding:'utf8',timeout:90000})
    if(p.status!==0)throw p.error||Error(p.stderr)
    const result=JSON.parse(p.stdout)
    assert(result.backend==='d3d12'&&result.form===form&&result.dxr&&result.frames===count)
    assert(result.held===Boolean(pose)&&result.fps===fps&&!result.bookFrames)
    assert(angry?Math.abs(result.peakZoom-1.5)<.001:result.peakZoom===1)
    assert(spell?result.spellFrames>=fps/2:result.spellFrames===0)
    encode(raw,out+file,size,count,fps)
    data.sequences.push({...result,clip,file,pose,angry,bytes:fs.statSync(out+file).size,sha256:sha(out+file)})
    console.log(file,count,'frames')
  }finally{if(fs.existsSync(raw))fs.unlinkSync(raw)}
}
assert.equal(sha(exe),data.runtime)
fs.writeFileSync(out+'motion.json',JSON.stringify(data,null,2)+'\n')

// Encode 50 Hz native DX12 offscreen captures on black as animated WebP.
// One temporal pass per form. No tweening, re-projection or synthetic frames.
import {encode} from './encode-webp.mjs'
import {fileURLToPath} from 'node:url'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const dir='evidence/reading/',exe='build/lux-native-runtime.exe',pack='assets/runtime/lux-ward.bin'
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const audit=JSON.parse(fs.readFileSync(dir+'book.json','utf8'))
assert.equal(sha(pack),audit.sha256)
const size=640,fps=50,frames=Math.round((3.22+(audit.frames-1)/audit.fps)*fps)
const data={runtime:sha(exe),installed:sha(pack),width:size,height:size,forms:[]}
for(const form of ['Light','Fire','Water','Nature','Air','Magma','Storm','Ice','Mystic','Dark']){
  const raw='build/reading/'+form+'-cycle-'+process.pid+'.rgba'
  const name=form+'-turn.webp'
  try{
    const args=['--capture','--clip','Reading','--form',form,'--time',0,'--vfx','mounted',
      '--reading-view','detail','--width',size,'--height',size,'--frames',frames,'--fps',fps,'--reading-sequence',raw]
    const r=spawnSync(exe,args.map(String),{windowsHide:true,encoding:'utf8',timeout:90000,env:{...process.env,LUX_ADAPTER:'nvidia'}})
    if(r.error)throw r.error
    assert.equal(r.status,0,r.stderr)
    const j=JSON.parse(r.stdout)
    assert(j.form===form&&j.backend==='d3d12'&&j.frames===frames&&j.fps===fps)
    assert(j.maxGripError<.003&&j.maxContactError<.003&&j.contacts===frames)
    assert(j.orbFrames===frames&&j.bookFrames===frames)
    encode(raw,dir+name,size,frames,fps)
    data.forms.push({...j,file:name,sha256:sha(dir+name),bytes:fs.statSync(dir+name).size})
    console.log(form,j.frames,j.maxContactError,fs.statSync(dir+name).size)
  }finally{if(fs.existsSync(raw))fs.unlinkSync(raw)}
}
assert.equal(sha(exe),data.runtime)
assert.equal(sha(pack),data.installed)
fs.writeFileSync(dir+'cycles.json',JSON.stringify({...data,passed:true},null,2)+'\n')

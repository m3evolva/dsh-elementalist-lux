// The old preview bundles are still directly reachable from legacy HTML.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {idleChoices,pastimes} from '../../src/pastimes.js'
import {lengths} from '../../src/activity-meta.js'
import {portraits,actionPortrait} from '../../src/portraits.js'
import {GPU_ACTION_CLIPS,GPU_ACTION_DURATIONS} from '../../src/gpu-actions.js'

process.chdir(fileURLToPath(new URL('../../',import.meta.url)))
const removed=['search','curious','inspect','eat','cake','drink']
const files=['src/gl-action-props.js','src/procedural-props.js']
files.forEach(f=>assert(!fs.existsSync(f),f))
for(const old of removed){
  for(const table of [GPU_ACTION_CLIPS,GPU_ACTION_DURATIONS,lengths,actionPortrait])assert(!Object.hasOwn(table,old),old)
  assert(!pastimes.some(row=>row[0]===old))
  assert(!portraits.some(row=>row[3]===old))
}
const pick=idleChoices(()=>.35),samples=Array.from({length:140},()=>pick())
assert(!samples.some(act=>removed.includes(act)))
assert(!Object.hasOwn(GPU_ACTION_CLIPS,'read')&&!Object.hasOwn(GPU_ACTION_CLIPS,'study'))
const read=f=>fs.readFileSync(f,'utf8')
const help=read('lib/host.js').split('\n').find(s=>s.includes('if(!text)return okay('))
for(const old of [...removed,'find','bread'])assert(!help.includes('/lux '+old),old)
assert(help.includes('/lux read')&&help.includes('/lux idle'))
const dev=process.env.LUX_DEV_DIR||'C:/Users/m3evo/Documents/ChatGPT/Elementalist Lux fan story/dev'
const {build}=createRequire(path.resolve(dev,'texture.mjs'))('esbuild')
const result=await build({entryPoints:['src/desktop.js','src/gl-desktop.js'],outdir:'lib',bundle:true,platform:'browser',
  format:'iife',nodePaths:[path.resolve(dev,'../node_modules')],target:'es2022',legalComments:'eof',minify:true,
  loader:{'.css':'text'},metafile:true,write:false})
for(const name of files)assert(!Object.hasOwn(result.metafile.inputs,name))
const outputs={}
for(const out of result.outputFiles){
  const file=path.relative(process.cwd(),out.path).replaceAll('\\','/')
  assert(Buffer.from(out.contents).equals(fs.readFileSync(file)),file+' is stale')
  const text=out.text
  assert(!/snackDeadline|proceduralInteract|createPropBatch|Drink mana|Eat bread|Eat cake|Examine a crystal/.test(text))
  outputs[file]=createHash('sha256').update(out.contents).digest('hex')
}
const models=fs.readdirSync('models').filter(f=>f.endsWith('.glb'))
assert.equal(models.length,10)
let clipCount=0
for(const name of models){
  const b=fs.readFileSync('models/'+name),g=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)))
  assert(!g.animations.some(a=>removed.includes(a.name.toLowerCase())))
  clipCount+=g.animations.length
}
const data={passed:true,removed,absent:files,idleSampleCount:samples.length,remainingIdle:[...new Set(samples)],
  sourceModels:models.length,clipCount,rebuiltBundles:outputs}
fs.writeFileSync('native/evidence/reading/retired-props.json',JSON.stringify(data,null,2)+'\n')
console.log(data)

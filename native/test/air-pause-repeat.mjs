// Repeated fresh-process pause checks on the integrated Radeon raster path.
// The runtime keeps the zero-pixel rule for deterministic devices. This
// stress run records how often identical submits land within the bounded
// floating-point jitter allowance of 1002:164e.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const value=(name,fallback)=>{
  const i=process.argv.indexOf(name)
  return i<0?fallback:process.argv[i+1]
}
const count=Number(value('--runs','300'))
assert(Number.isInteger(count)&&count>0,'--runs must be a positive integer')
const out=value('--out','evidence/runtime-amd/air-repeat.json')
const exe='build/lux-native-runtime.exe',scratch='build/air-repeat'
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const runtime=sha(exe)
const startedAt=new Date().toISOString(),clock=Date.now()
fs.rmSync(scratch,{recursive:true,force:true})
fs.mkdirSync(scratch,{recursive:true})
let adapter='',exactMatches=0,jitterRuns=0,jitterEvents=0,maxPixels=0,maxSum=0
const samples=[],failures=[]
for(let run=1;run<=count;++run){
  const p=spawnSync(exe,['--selftest-parity','--forms','Air','--width','256','--height','256','--out-dir',scratch],{
    cwd:process.cwd(),env:{...process.env,LUX_ADAPTER:'amd',LUX_NATIVE_DXR:'0'},
    windowsHide:true,encoding:'utf8',timeout:120000,maxBuffer:16<<20
  })
  let result
  try{result=JSON.parse(p.stdout.trim().split(/\r?\n/).at(-1))}
  catch{failures.push({run,exit:p.status,error:'unreadable selftest output',stderr:String(p.stderr||'').slice(-800)});break}
  adapter=result.adapter||adapter
  if(p.status!==0||!result.passed){
    failures.push({run,exit:p.status,failures:result.failures||[]})
    break
  }
  assert.equal(result.adapter,'AMD Radeon(TM) Graphics')
  assert.deepEqual(result.pauseJitterBudget,[64,8192])
  const tolerated=result.pauseJitterTolerated||0
  if(tolerated){
    jitterRuns++
    jitterEvents+=tolerated
    maxPixels=Math.max(maxPixels,result.pauseJitterMaxPixels||0)
    maxSum=Math.max(maxSum,result.pauseJitterMaxSum||0)
    samples.push({run,events:tolerated,pixels:result.pauseJitterMaxPixels,sumAbs:result.pauseJitterMaxSum})
  }else exactMatches++
  if(run%50===0)console.log(`air pause repeat ${run}/${count}: exact=${exactMatches} jitterRuns=${jitterRuns} failures=${failures.length}`)
}
const after=sha(exe)
assert.equal(after,runtime,'runtime changed during repeat run')
const passes=exactMatches+jitterRuns
const passed=failures.length===0&&passes===count
const report={
  schema:2,kind:'lux-native-radeon-pause-repeat',startedAt,generatedAt:new Date().toISOString(),
  durationSeconds:Number(((Date.now()-clock)/1000).toFixed(2)),runtime,adapter,width:256,height:256,
  runs:count,passed,passes,exactMatches,jitterToleratedRuns:jitterRuns,jitterToleratedEvents:jitterEvents,
  budget:{pixels:64,sumAbs:8192},maxToleratedPixels:maxPixels,maxToleratedSum:maxSum,samples,failures
}
fs.mkdirSync(path.dirname(out),{recursive:true})
fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify({runtime,runs:count,passes,exactMatches,jitterToleratedRuns:jitterRuns,jitterToleratedEvents:jitterEvents,maxToleratedPixels:maxPixels,maxToleratedSum:maxSum,passed}))
if(!passed)process.exitCode=1

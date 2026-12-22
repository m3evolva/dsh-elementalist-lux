// Production speech path smoke: desktop/speech.cjs -> S1-mini Python worker ->
// trained per-form LoRA export -> official codec -> PCM16 WAV.
// No mock model: this exercises the exact module used by the native companion.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto')
const root=path.resolve(__dirname,'..','..'),out=path.join(root,'native','evidence','production'),speechModule=require(path.join(root,'desktop','speech.cjs'))
fs.mkdirSync(out,{recursive:true})
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex')
async function main(){
 const speech=speechModule.createSpeech()
 const started=Date.now(),cases=[
  {key:'zh_Light',text:'道路已经显现，我要选定自己的命运了。',seed:2026122201},
  {key:'en_Air',text:'Flighty and unpredictable? I am just a free spirit!',seed:2026122202}
 ]
 try{
  const status=speech.status();assert(status.s1mini.available,'S1-mini runtime or per-form exports unavailable')
  const samples=[]
  for(const c of cases){
   const t0=Date.now(),r=await speech.render(c)
   assert.equal(r.engine,'s1mini');assert.equal(r.mime,'audio/wav');assert(Buffer.isBuffer(r.bytes));assert.equal(r.bytes.toString('latin1',0,4),'RIFF')
   assert(r.bytes.length>10000&&r.bytes.length<5_000_000)
   const file=path.join(out,c.key+'__production-smoke.wav');fs.writeFileSync(file,r.bytes)
   samples.push({...c,file:path.relative(root,file).replaceAll('\\','/'),bytes:r.bytes.length,sha256:sha(file),duration:r.duration,sampleRate:r.sampleRate,engine:r.engine,voice:r.voice,ms:r.ms,wallMs:Date.now()-t0})
   console.log(c.key,r.engine,r.voice,r.duration+'s',r.bytes.length+' bytes',Date.now()-t0+'ms wall')
  }
  const report={kind:'lux-s1mini-production-speech-smoke',passed:true,engine:'s1mini',engineCount:1,retired:['voxcpm'],durationMs:Date.now()-started,module:path.relative(root,path.join(root,'desktop','speech.cjs')).replaceAll('\\','/'),worker:'desktop/speech/s1mini_worker.py',references:'desktop/speech/s1mini-references.json',samples}
  fs.writeFileSync(path.join(out,'s1mini-smoke.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,engineCount:1,samples:samples.length}))
 }finally{speech.stop()}
}
main().catch(e=>{console.error(e);process.exitCode=1})

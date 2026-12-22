// Offline synthesis. All paths, text, and reference audio stay in this process.
const path=require('node:path')
const voices=require('./references.json')
const sherpa=require('./engine/node_modules/sherpa-onnx-node')
const config={model:{zipvoice:{tokens:'./tokens.txt',encoder:'./encoder.int8.onnx',decoder:'./decoder.int8.onnx',vocoder:'./vocos_24khz.onnx',lexicon:'./lexicon.txt',dataDir:'./espeak-ng-data'},provider:'cpu',numThreads:4,debug:false},maxNumSentences:1}
const engine=new sherpa.OfflineTts(config)
function wav(samples,rate){
 const buf=Buffer.alloc(44+2*samples.length)
 buf.write('RIFF');buf.writeUInt32LE(buf.length-8,4);buf.write('WAVEfmt ',8)
 buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22)
 buf.writeUInt32LE(rate,24);buf.writeUInt32LE(rate*2,28);buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34)
 buf.write('data',36);buf.writeUInt32LE(buf.length-44,40)
 let peak=.025
 for(let i=0;i<samples.length;i++)peak=Math.max(peak,Math.abs(samples[i]))
 if(!Number.isFinite(peak)||peak===.025||samples.length<rate*.1)throw Error('No audio')
 const gain=Math.min(2,.88/peak)
 for(let i=0;i<samples.length;i++)buf.writeInt16LE(Math.round(32767*gain*samples[i]*Math.min(1,i/128,(samples.length-i)/240)),44+2*i)
 return buf
}
function synthesize({text,key}){
 if(!Object.hasOwn(voices,key)||typeof text!=='string'||!text.trim()||text.length>250)throw Error('Invalid prompt')
 const ref=sherpa.readWave(path.join('references',key+'.wav'),false)
 const generationConfig=new sherpa.GenerationConfig({speed:1,referenceAudio:ref.samples,referenceSampleRate:ref.sampleRate,referenceText:voices[key].text,numSteps:4,extra:{min_char_in_sentence:10}})
 const audio=engine.generate({text,generationConfig,enableExternalBuffer:false})
 return wav(audio.samples,audio.sampleRate)
}
if(process.send){
 process.on('message',job=>{
  try{process.send({id:job.id,wave:synthesize(job).toString('base64')})}
  catch(err){if(process.env.LUX_SPEECH_DEBUG)console.error(err.message);process.send({id:job.id,error:'Synthesis failed'})}
 })
 process.on('disconnect',()=>process.exit(0))
}
module.exports=synthesize

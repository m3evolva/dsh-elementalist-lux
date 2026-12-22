'use strict'
// Join independently synthesized PCM16 WAV units into one in-memory playback
// buffer. Nothing is played until every lexical unit has been prepared.
function parsePcm16Wav(buffer){
  if(!Buffer.isBuffer(buffer)||buffer.length<44||buffer.toString('ascii',0,4)!=='RIFF'||buffer.toString('ascii',8,12)!=='WAVE')throw Error('Not a RIFF/WAVE file')
  let fmt=null,data=null,offset=12
  while(offset+8<=buffer.length){
    const id=buffer.toString('ascii',offset,offset+4),size=buffer.readUInt32LE(offset+4),start=offset+8,end=start+size
    if(end>buffer.length)throw Error('Truncated WAV chunk '+id)
    if(id==='fmt '){if(size<16)throw Error('Short WAV fmt chunk');fmt={audioFormat:buffer.readUInt16LE(start),channels:buffer.readUInt16LE(start+2),sampleRate:buffer.readUInt32LE(start+4),byteRate:buffer.readUInt32LE(start+8),blockAlign:buffer.readUInt16LE(start+12),bits:buffer.readUInt16LE(start+14)}}
    if(id==='data')data={start,length:size}
    offset=end+(size&1)
  }
  if(!fmt||!data)throw Error('WAV is missing fmt or data chunk')
  if(fmt.audioFormat!==1||fmt.bits!==16||fmt.channels<1||fmt.channels>2||!fmt.sampleRate)throw Error('Expected PCM16 mono/stereo WAV, got '+JSON.stringify(fmt))
  if(fmt.blockAlign!==fmt.channels*2||fmt.byteRate!==fmt.sampleRate*fmt.blockAlign||data.length%fmt.blockAlign!==0)throw Error('Invalid PCM16 WAV layout')
  return {fmt,data:buffer.subarray(data.start,data.start+data.length),frames:data.length/fmt.blockAlign,duration:data.length/fmt.byteRate}
}
function joinPcm16Wavs(buffers,{gapMs=28}={}){
  if(!Array.isArray(buffers)||!buffers.length)throw Error('No WAV units to prepare')
  const parsed=buffers.map(parsePcm16Wav),first=parsed[0].fmt
  for(const w of parsed){for(const k of ['channels','sampleRate','bits','blockAlign','byteRate'])if(w.fmt[k]!==first[k])throw Error('Cannot join WAVs with differing '+k)}
  const gapFrames=Math.max(0,Math.round(first.sampleRate*gapMs/1000)),silence=Buffer.alloc(gapFrames*first.blockAlign)
  let totalFrames=0,dataBytes=0,units=[]
  for(let i=0;i<parsed.length;i++){
    if(i){totalFrames+=gapFrames;dataBytes+=gapFrames*first.blockAlign}
    const w=parsed[i],startFrame=totalFrames
    units.push({startMs:startFrame/first.sampleRate*1000,endMs:(startFrame+w.frames)/first.sampleRate*1000,durationMs:w.duration*1000,frames:w.frames})
    totalFrames+=w.frames;dataBytes+=w.data.length
  }
  const dataSize=totalFrames*first.blockAlign,wav=Buffer.allocUnsafe(44+dataSize)
  wav.write('RIFF',0,'ascii');wav.writeUInt32LE(36+dataSize,4);wav.write('WAVEfmt ',8,'ascii');wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(first.channels,22);wav.writeUInt32LE(first.sampleRate,24);wav.writeUInt32LE(first.byteRate,28);wav.writeUInt16LE(first.blockAlign,32);wav.writeUInt16LE(first.bits,34);wav.write('data',36,'ascii');wav.writeUInt32LE(dataSize,40)
  let at=44
  for(let i=0;i<parsed.length;i++){
    if(i&&gapFrames){silence.copy(wav,at);at+=silence.length}
    parsed[i].data.copy(wav,at);at+=parsed[i].data.length
  }
  if(at!==wav.length)throw Error('Internal WAV assembly length mismatch')
  return {bytes:wav,sampleRate:first.sampleRate,channels:first.channels,bits:first.bits,totalFrames,durationMs:totalFrames/first.sampleRate*1000,gapMs,unitCount:parsed.length,units}
}
module.exports={parsePcm16Wav,joinPcm16Wavs}

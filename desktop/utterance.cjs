'use strict'
// Display/reveal units for an utterance: Han characters and words. The whole
// sentence is synthesized in one pass; these units only schedule the gradual
// text reveal against that recording's real playback clock.
function spokenUnits(text){
  const source=String(text||'')
  const rx=/[\p{Script=Han}]|[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*|[^\p{L}\p{N}]+/gu
  const units=[];let pending=''
  for(const m of source.matchAll(rx)){
    const token=m[0]
    if(/[\p{L}\p{N}]/u.test(token)){units.push({text:pending+token,speech:token});pending=''}
    else if(units.length)units[units.length-1].text+=token
    else pending+=token
  }
  if(pending){if(units.length)units[units.length-1].text+=pending}
  return units
}
// S1-mini returns waveform audio without word timestamps. Allocate the real
// recording duration across display units by approximate spoken weight:
// Han characters, Latin syllable groups, and punctuation pauses. This is only
// a reveal schedule; audio itself is never split, stretched, or re-synthesized.
function speechSchedule(units,durationMs){
  if(!Array.isArray(units)||!units.length||!Number.isFinite(durationMs)||durationMs<=0)return []
  const weights=units.map(u=>{
    const speech=String(u.speech||u.text||'')
    const han=(speech.match(/\p{Script=Han}/gu)||[]).length
    const rest=speech.replace(/\p{Script=Han}/gu,'')
    let latin=(rest.toLowerCase().match(/[aeiouy]+/g)||[]).length
    if(!latin&&rest.trim())latin=Math.max(1,Math.ceil(rest.replace(/[^\p{L}\p{N}]/gu,'').length/3))
    let weight=han+latin
    const text=String(u.text||'')
    if(/[，,、;；:：—–-]\s*$/.test(text))weight+=.65
    if(/[。.!！?？…]\s*$/.test(text))weight+=1.15
    return Math.max(.35,weight)
  })
  const total=weights.reduce((a,b)=>a+b,0)
  let cursor=0
  return weights.map((weight,index)=>{const startMs=cursor/total*durationMs;cursor+=weight;return {index,startMs,endMs:cursor/total*durationMs,weight}})
}
module.exports={spokenUnits,speechSchedule}

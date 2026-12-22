'use strict'
// Whole-sentence speech uses real model audio without cuts. Display units are
// scheduled over its actual duration by approximate syllable/pause weights.
const {spokenUnits,speechSchedule}=require('../../desktop/utterance.cjs'),assert=require('node:assert/strict')
for(const [line,duration] of [['道路已经显现，我要选定自己的命运了。',11054.80725623583],['Hello, world! Stay a little longer.',8300]]){
 const units=spokenUnits(line),p=inputSchedule(units,duration)
 assert.equal(units.map(x=>x.text).join(''),line);assert(p.length>1)
 assert.equal(p[0].startMs,0);assert(Math.abs(p.at(-1).endMs-duration)<1e-8)
 for(let i=0;i<p.length;i++){
  assert(p[i].endMs>p[i].startMs);assert(p[i].weight>=.35)
  if(i){assert(Math.abs(p[i].startMs-p[i-1].endMs)<1e-9);assert(p[i].startMs>=p[i-1].startMs)}
 }
 // Every unit has a distinct reveal slot anchored to real audio time.
 assert(new Set(p.map(x=>x.startMs)).size===p.length)
}
const zh=speechSchedule(spokenUnits('你，好。'),1000);assert(zh[0].weight===1.65&&zh[1].weight===2.15,'Chinese punctuation pause weights');assert(zh[1].endMs-zh[1].startMs>zh[0].endMs-zh[0].startMs)
const empty=speechSchedule([],1000);assert.deepEqual(empty,[]);assert.deepEqual(speechSchedule(spokenUnits('hi'),0),[])
function inputSchedule(units,durationMs){return speechSchedule(units,durationMs)}
console.log(JSON.stringify({passed:true,kind:'lux-whole-sentence-reveal-schedule',chineseUnits:zh.length,chineseWeights:zh.map(x=>x.weight),audioSplit:false,joinsInserted:0}))

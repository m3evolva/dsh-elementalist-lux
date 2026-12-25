'use strict'
// Release-parity regression: an unqualified Playing blip must not enter the
// release grace and trigger a dance after it pauses. Only a session that has
// actually sustained requiredMs may hold across short inter-track gaps.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {MusicPresence}=require('../../desktop/music-monitor.cjs')
const root=path.resolve(__dirname,'../..'),out=path.join(root,'native/evidence/production/release-parity-20261225');fs.mkdirSync(out,{recursive:true})
const snap=status=>({ok:true,sessions:status?[{app:'QQMusic.exe',status}]:[]})
const p=new MusicPresence({requiredMs:1800,releaseGraceMs:3000,maxObservationGapMs:6000})
let r=p.observe(snap('Playing'),0);assert.equal(r.state,'arming');assert.equal(r.qualifying,false)
r=p.observe(snap('Playing'),900);assert.equal(r.qualifying,false)
r=p.observe(snap('Paused'),1000);assert.equal(r.state,'idle','short blip pause must reset');assert.equal(r.qualifying,false);assert.equal(r.holding,false);assert.equal(r.app,null)
r=p.observe(snap('Playing'),2000);r=p.observe(snap('Playing'),3900);assert.equal(r.state,'playing');assert.equal(r.qualifying,true)
r=p.observe(snap('Paused'),4200);assert.equal(r.state,'releasing');assert.equal(r.qualifying,true);assert.equal(r.holding,true)
r=p.observe(snap('Paused'),7300);assert.equal(r.state,'idle');assert.equal(r.qualifying,false)
// A blip recurring with short pauses must never accumulate across observations.
let qualified=false
for(let t=0;t<10000;t+=1000){const a=p.observe(snap('Playing'),t);qualified=qualified||a.qualifying;const b=p.observe(snap('Paused'),t+600);qualified=qualified||b.qualifying}
assert.equal(qualified,false,'unqualified blips must not qualify through release grace')
// Switching app after A qualified must not cut Dance immediately. B arms while
// A's grace keeps qualifying; once B itself reaches requiredMs it takes over.
const sw=new MusicPresence({requiredMs:700,releaseGraceMs:900,maxObservationGapMs:6000})
sw.observe(snap('Playing'),0);let a=sw.observe(snap('Playing'),800);assert.equal(a.qualifying,true)
const playingApp=(status,app)=>({ok:true,sessions:[{app,status}]})
let b=sw.observe(playingApp('Playing','Spotify.exe'),900);assert.equal(b.state,'arming');assert.equal(b.app,'Spotify.exe');assert.equal(b.qualifying,true,'old qualified grace must continue');assert.equal(b.holding,true)
b=sw.observe(playingApp('Playing','Spotify.exe'),1400);assert.equal(b.qualifying,true);assert.equal(b.sustainedMs,500)
b=sw.observe(playingApp('Playing','Spotify.exe'),1600);assert.equal(b.state,'playing');assert.equal(b.qualifying,true);assert.equal(b.app,'Spotify.exe');assert.equal(b.sustainedMs,700,'new app must complete its own full sustained window')
// If the new app cannot qualify before the old session's grace expires, the
// old dance stops and the new app must restart from arming.
const sw2=new MusicPresence({requiredMs:700,releaseGraceMs:500,maxObservationGapMs:6000})
sw2.observe(snap('Playing'),0);sw2.observe(snap('Playing'),800)
b=sw2.observe(playingApp('Playing','Spotify.exe'),900);assert.equal(b.qualifying,true)
b=sw2.observe(playingApp('Playing','Spotify.exe'),1350);assert.equal(b.qualifying,false,'expired old grace must not be refreshed by a still-arming new app');assert.equal(b.state,'arming');assert.equal(b.holding,false)
// A long gap still discards both candidate and qualified state.
b=sw.observe(snap('Playing'),8001);assert.equal(b.qualifying,false);assert.equal(b.state,'arming');assert.equal(b.sustainedMs,0)
const report={kind:'lux-music-dance-arming-regression',passed:true,runtime:'desktop/music-monitor.cjs',cases:{shortPlayingThenPausedResets:true,onlyQualifiedHoldsAcrossPause:true,repeatedBlipsNeverAccumulate:true,appSwitchHoldsOldQualifiedGrace:true,newAppQualifiesBeforeOldGraceExpires:true,expiredOldGraceRequiresNewAppQualification:true,observationGapStillRearms:true},requiredMs:1800,releaseGraceMs:3000}
fs.writeFileSync(path.join(out,'music-dance-arming-unit.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report))

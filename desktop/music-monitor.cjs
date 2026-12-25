'use strict'
// R37: privacy-minimal Windows system media-session presence. This module does
// not capture audio, use a microphone, or retain media titles. It consumes the
// playback status/app id reported by Windows SMTC and decides when a stable
// music playback session should start/stop Lux's native looping Dance.
const PLAYING=new Set(['playing',4,'4'])
const EXCLUDED=[/(?:^|[\\/])powershell(?:\.exe)?$/i,/(?:^|[\\/])pwsh(?:\.exe)?$/i,/(?:^|[\\/])luxw?indowagent(?:\.exe)?$/i,/(?:^|[\\/])lux-native-runtime(?:\.exe)?$/i,/dsh-elementalist-lux.*(?:speech|voice|s1mini)/i]
function cleanApp(raw){return String(raw||'unknown').replace(/[\x00-\x1f]+/g,' ').trim().slice(0,180)||'unknown'}
function isExcludedApp(app){return EXCLUDED.some(rx=>rx.test(app))}
function playingSessions(snapshot){
  if(!snapshot||snapshot.ok===false||!Array.isArray(snapshot.sessions))return []
  const out=[]
  for(const s of snapshot.sessions){
    if(!s||typeof s!=='object')continue
    const app=cleanApp(s.app||s.AUMID||s.sourceAppUserModelId)
    const status=String(s.status??'').trim()
    if(!PLAYING.has(status.toLowerCase())&&!PLAYING.has(s.status))continue
    if(isExcludedApp(app))continue
    out.push({app,status:'Playing'})
  }
  return out.sort((a,b)=>a.app.localeCompare(b.app))
}
class MusicPresence{
  constructor({requiredMs=1800,releaseGraceMs=3000,maxObservationGapMs=6000}={}){
    this.requiredMs=requiredMs;this.releaseGraceMs=releaseGraceMs;this.maxObservationGapMs=maxObservationGapMs;this.reset()
  }
  reset(){this.firstSeenAt=null;this.qualifiedLastPlayingAt=null;this.lastObservedAt=null;this.app=null;this.qualifiedApp=null;this.qualifiedSinceAt=null;this.qualified=false;return this.status()}
  status(){return {state:'idle',playing:false,holding:false,qualifying:false,app:null,sustainedMs:0}}
  observe(snapshot,now=Date.now()){
    const gapExceeded=this.lastObservedAt!=null&&now-this.lastObservedAt>this.maxObservationGapMs
    if(gapExceeded){const previous=this.qualifiedApp||this.app;this.reset();this.lastObservedAt=now;this._previousApp=previous}
    else this.lastObservedAt=now
    const active=playingSessions(snapshot),primary=active[0]||null
    if(primary){
      // Candidate timing belongs to the app that is playing now. A qualified
      // previous app keeps its own grace clock while a new primary accumulates.
      if(this.firstSeenAt==null||this.app!==primary.app){this.firstSeenAt=now;this.app=primary.app}
      const sustained=Math.max(0,now-this.firstSeenAt)
      const sameQualified=this.qualified&&this.qualifiedApp===primary.app
      if(sameQualified){
        this.qualifiedLastPlayingAt=now
        return {state:'playing',playing:true,holding:false,qualifying:true,app:primary.app,sustainedMs:Math.max(0,now-(this.qualifiedSinceAt??this.firstSeenAt)),sessions:active.map(x=>x.app)}
      }
      const oldHolding=this.qualified&&this.qualifiedApp!==primary.app&&now-this.qualifiedLastPlayingAt<this.releaseGraceMs
      if((!oldHolding||sustained>=this.requiredMs)&&sustained>=this.requiredMs){
        this.qualified=true;this.qualifiedApp=primary.app;this.qualifiedSinceAt=this.firstSeenAt;this.qualifiedLastPlayingAt=now
        return {state:'playing',playing:true,holding:false,qualifying:true,app:primary.app,sustainedMs:sustained,sessions:active.map(x=>x.app)}
      }
      // During the old session's short grace a new primary is just arming:
      // keep dancing (qualifying=true, holding=true) while its own timer runs.
      if(oldHolding)return {state:'arming',playing:true,holding:true,qualifying:true,app:primary.app,sustainedMs:sustained,sessions:active.map(x=>x.app)}
      if(this.qualified&&!oldHolding){this.qualified=false;this.qualifiedApp=null;this.qualifiedSinceAt=null;this.qualifiedLastPlayingAt=null}
      return {state:'arming',playing:true,holding:false,qualifying:false,app:primary.app,sustainedMs:sustained,sessions:active.map(x=>x.app)}
    }
    if(this.qualifiedLastPlayingAt!=null&&this.qualified){
      const since=Math.max(0,now-this.qualifiedLastPlayingAt)
      if(since<this.releaseGraceMs)return {state:'releasing',playing:false,holding:true,qualifying:true,app:this.qualifiedApp,sustainedMs:this.qualifiedSinceAt==null?0:Math.max(0,this.qualifiedLastPlayingAt-this.qualifiedSinceAt),releaseMsRemaining:Math.max(0,this.releaseGraceMs-since)}
    }
    const previous=this.qualifiedApp||this.app||this._previousApp;this.reset();this._previousApp=null;return {...this.status(),previousApp:previous||undefined}
  }
}
module.exports={PLAYING,cleanApp,isExcludedApp,playingSessions,MusicPresence}

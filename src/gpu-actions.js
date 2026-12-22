// Clip selection for the archived WebGL preview. Reading runs in DX12.
import {GAITS} from './travel.js'
import {lengths} from './activity-meta.js'
export const GPU_ACTION_CLIPS=Object.freeze({
 idle:'Idle1',idle_in:'Idle_In',idle_out:'Idle1',
 castQ:'Spell1',castW:'Spell2',castE:'Spell3',castR:'Spell4',
 look:'Idle3',play:'Idle4',flourish:'Idle4',laugh:'Laugh',taunt:'Taunt',joke:'Joke',
 strike:'Attack1',dance:'Dance',run:'Run_Base',drag:'Run_Homeguard_Loop',
 run_slow:'Run_Slow',run_base:'Run_Base',run_haste:'Run_Haste',run_homeguard:'Run_Homeguard_Loop',run_homeguard_in:'Run_Homeguard_IN',run_variation:'Run_Variation',turnL:'TurnL',turnR:'TurnR',
 wave:'Idle1',share:'Idle1',ponder:'Idle1',
 rest:'Idle1',nap:'Idle1',wake:'Idle1',trace:'Idle1',spin:'Idle1',bow:'Idle1',listen:'Idle1'
})
export const GPU_STANDIN_ACTIONS=new Set()
export const GPU_ACTION_DURATIONS=Object.freeze({...lengths,bow:2.9,trace:4.1,spin:3.5,listen:3.8})
// Authored clips whose raw duration is shorter than the scheduler/travel clock.
// Their GPU frame time must wrap; one-shot action clips must not.
export const GPU_LOOP_CLIPS=new Set(['Idle1','Idle2','Idle3','Idle4','Run_Slow','Run_Base','Run_Haste','Run_Homeguard_Loop'])
export function gpuFrameTime(clip,time,duration){
 const t=Math.max(time,0),d=Number(duration)
 return GPU_LOOP_CLIPS.has(clip)&&d>0?t%d:t
}
// Travel gaits now come from the re-pulled full-animation client GLBs. Exact
// authored clips are used without stand-in flags; the older normalization path
// remains only as a fallback if a future packed model omits a gait clip.
const GPU_GAIT_CLIPS={run_slow:'Run_Slow',run_base:'Run_Base',run_haste:'Run_Haste',run_homeguard:'Run_Homeguard_Loop',run_homeguard_in:'Run_Homeguard_IN'}
export function gpuGaitClip(gait,clips){
 if(!gait)return null
 const wanted=GPU_GAIT_CLIPS[gait],fallback=gait==='run_homeguard'?'Run_Homeguard_Loop':'Run_Base'
 const available=Array.isArray(clips)&&clips.includes(wanted)
 if(available)return {clip:wanted,standin:false}
 const hasFallback=Array.isArray(clips)&&clips.includes(fallback)
 return {clip:hasFallback?fallback:'Idle1',standin:true}
}
export function gpuGaitTime(gait,time,clipDuration){
 const g=GAITS[gait],t=Math.max(time,0),d=Number(clipDuration)
 if(!g||!Number.isFinite(d)||d<=0||Math.abs(d-g.duration)<1e-3)return t
 return t/g.duration*d
}
export function gpuActionClip(action,clips){
 let clip=GPU_ACTION_CLIPS[action]
 if(clip&&clip!=='Dance'&&Array.isArray(clips)&&!clips.includes(clip))clip='Idle1'
 return clip||null
}

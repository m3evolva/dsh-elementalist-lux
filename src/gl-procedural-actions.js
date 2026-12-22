// Joint-only gestures remaining in the archived WebGL preview.
import {Quaternion, Vector3, Euler} from 'three'
import {lengths} from './activity-meta.js'
const pi=Math.PI,{sin}=Math,unit=x=>Math.min(1,Math.max(0,x)),ease=x=>unit(x)**2*(3-2*unit(x))
const X=new Vector3(1,0,0)
const rot=(x=0,y=0,z=0)=>new Quaternion().setFromEuler(new Euler(x,y,z,'YXZ'))
export const PROCEDURAL_ACTION_LENGTHS=Object.freeze({...lengths})
export const PROCEDURAL_ACTIONS=Object.freeze(new Set(Object.keys(PROCEDURAL_ACTION_LENGTHS)))

export function proceduralRoutine(action,t,clock,weapon,move){
 if(!Object.hasOwn(PROCEDURAL_ACTION_LENGTHS,action))return null
 const duration=PROCEDURAL_ACTION_LENGTHS[action]
 const window=(a,b,r=.48)=>ease((t-a)/r)*ease((b-t)/r)
 const sleep=action==='rest'||action==='nap'||action==='wake'
 const k=action==='wake'?ease(1-t/duration):window(0,action==='rest'?Infinity:duration,sleep?1.55:.58)
 const nap=sleep?k:0,breathe=sin(t*1.88)
 const closed=nap?ease((nap-.39)/.42):k*unit(1-Math.abs((t+.41)%3.56-1.39)/.114)
 const thought=['wave','ponder','share'].includes(action)?k:0
 const wave=action==='wave'?thought:0,ponder=action==='ponder'?thought:0
 if(nap>0&&weapon){
  weapon.p.lerp(new Vector3(-.245,1.15,-.30),k)
  weapon.q.slerp(rot(0,.04,.68),k)
  weapon.s.multiplyScalar(1-.99*nap)
 }
 const lean=.18*nap+.078*thought
 move('Spine1',X,lean);move('Spine2',X,lean*.68)
 move('Spine1',new Vector3(0,1,0),-.16*wave)
 move('Spine3',new Vector3(0,0,1),.18*nap+.089*thought*sin(2*t))
 move('Neck',new Vector3(0,0,1),.26*nap)
 if(nap){
  for(const [s,sign] of [['L',1],['R',-1]]){
   move(s+'_Hip',X,-nap*(1.03+sign*.21))
   move(s+'_KneeLower',X,nap*(1.36+sign*.12))
   move(s+'_Foot',X,.28*nap)
   for(let j=1;j<=4;j++)move(s+'_Skirt'+j,X,nap*(j===1?-.53:.12))
  }
  move('Spine2',new Vector3(0,0,1),.14*nap)
  move('Neck',X,.18*nap)
 }
 const gaze=.15*ponder*sin(t*2.3)-.073*thought
 const look=.16*nap+.081*thought*sin(t*3.5)+.097*ponder
 const attention=rot(look+.036*k*breathe,gaze,nap*.32+.16*wave-.22*ponder+.041*thought*breathe).multiply(rot(0,pi))
 return {action,attention,closed,k,t,nap,breathe,thought,smile:thought*(ponder?.11:.96),
  yaw:-.31*nap+.09*thought+.38*(1-k),pitch:-.13+.14*nap,roll:1.34*nap,
  focus:1+.055*k+.17*nap+.03*thought,rise:.013*nap*breathe+.012*thought*breathe}
}

// Per-vertex expression bases derived from the shared face topology, ported
// from read-only stable1.2.0 expression.js. The three model-space offset bases
// (closed eyes, open mouth, smile corners) are applied in gl-character.js's
// vertex shader before GPU skinning; no CPU vertex rewrite is done per frame.
import {Vector3,Matrix3} from 'three'
const sat=x=>Math.min(1,Math.max(0,x))
export function expressionBasis(positions,inverseBind){
 const head=inverseBind.clone().invert(),p=new Vector3(),offset=new Vector3()
 const closed=new Float32Array(positions.length),mouth=new Float32Array(positions.length),smile=new Float32Array(positions.length)
 const matrix=new Matrix3().setFromMatrix4(inverseBind)
 for(let i=0;i<positions.length;i+=3){
  p.fromArray(positions,i).applyMatrix4(inverseBind)
  const x=Math.abs(p.x),y=p.y,z=p.z
  if(z>-.07||x>.065||y>.08||y<-.038)continue
  const v=(x-.035)/.025
  const lash=.0487+.006*v*v+.001*v,side=Math.sign(p.x)
  let blink=0,jaw=0
  if(Math.abs(v)<1&&y>.044&&y<=.078&&z>-.114&&z<-.077){
   const f=sat(6*(1-Math.abs(v)))*sat((.077-y)/.010)
   blink=(lash-y)*f*sat((y-.044)/.006)
  }
  if(x<.043&&z<-.084&&y<.005)jaw=sat((.043-x)/.024)*sat((.005-y)/.009)*sat((y+.038)/.022)
  const corner=sat(1-Math.abs(x-.023)/.018)*sat(1-Math.abs(y+.006)/.02)*sat((-.085-z)/.009)
  if(!(blink||jaw||corner))continue
  // Stable1.2.0 offset = closed*(0,blink,-.28blink)
  //                    + mouth*(0,-.014jaw,-.002jaw)
  //                    + smile*(.003corner*side,.006corner,0),
  // converted from head-local metres into binding space by inverseBind^-1.
  if(blink){
   offset.set(0,blink,-.28*blink).applyMatrix3(matrix)
   closed[i]=offset.x;closed[i+1]=offset.y;closed[i+2]=offset.z
  }
  if(jaw){
   offset.set(0,-.014*jaw,-.002*jaw).applyMatrix3(matrix)
   mouth[i]=offset.x;mouth[i+1]=offset.y;mouth[i+2]=offset.z
  }
  if(corner){
   offset.set(.003*corner*side,.006*corner,0).applyMatrix3(matrix)
   smile[i]=offset.x;smile[i+1]=offset.y;smile[i+2]=offset.z
  }
 }
 return {closed,mouth,smile}
}

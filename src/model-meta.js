// Lightweight GLB metadata/accessor helpers shared by GPU renderers and UI.
// Deliberately independent from the retired Canvas2D rig/raster modules.
import catalog from './models.json' with {type:'json'}
export const forms=Object.keys(catalog)
export const tones={Light:['#ffd675','#acf9ff'],Air:['#66fbe1','#c3eaff'],Fire:['#ff633c','#ffd96b'],Water:['#4495ff','#69f4ff'],Nature:['#6be899','#f0f997'],Magma:['#ff5129','#ffa646'],Ice:['#aaf1ff','#a8a3ff'],Storm:['#a388ff','#6be4ff'],Dark:['#ac68f7','#fd669f'],Mystic:['#ff98c8','#96ffe3']}
export function unpack(file){
 const v=new DataView(file),n=v.getUint32(12,true)
 if(v.getUint32(0,true)!==0x46546c67||v.getUint32(8,true)!==file.byteLength)throw Error('GLB header')
 const g=JSON.parse(new TextDecoder().decode(new Uint8Array(file,20,n))),cache=new Map()
 function get(i){
  if(cache.has(i))return cache.get(i)
  const a=g.accessors[i],b=g.bufferViews[a.bufferView],N={VEC2:2,VEC3:3,VEC4:4,SCALAR:1,MAT4:16}[a.type],T={5126:Float32Array,5125:Uint32Array,5123:Uint16Array,5121:Uint8Array}[a.componentType],st=(b.byteStride||T.BYTES_PER_ELEMENT*N)/T.BYTES_PER_ELEMENT
  const raw=new T(file,28+n+(b.byteOffset||0)+(a.byteOffset||0),st*(a.count-1)+N);let out=raw
  if(st!==N){out=new T(N*a.count);for(let j=0;j<a.count;j++)for(let k=0;k<N;k++)out[j*N+k]=raw[j*st+k]}
  cache.set(i,out);return out
 }
 const b=g.bufferViews[g.images[0].bufferView]
 return {g,get,image:new Uint8Array(file,28+n+(b.byteOffset||0),b.byteLength)}
}

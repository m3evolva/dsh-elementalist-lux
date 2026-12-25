// R39: export the complete original Lux animation-graph blend classification.
// Reads both installed clients read-only; writes only our compact LXAB asset.
// Unlike the legacy LXEM timed-blends table (which has only explicit mTime),
// this keeps TimeBlendData and TransitionClipBlendData as distinct kinds.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const at=name=>new URL(name,import.meta.url),read=name=>fs.readFileSync(at(name))
const matrix=JSON.parse(read('evidence/relationship-matrix.json')),lib='file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs',clients=[]
for(const [region,[file,digest]] of Object.entries(matrix.clients)){
  process.env.LUX_WAD=file;const client=await import(lib+'?animation-blends-'+region);assert.equal(createHash('sha256').update(client.wad).digest('hex'),digest);clients.push(client)
}
const graphs=clients.map(c=>c.props(c.entry('DATA/Characters/Lux/Animations/Skin7.bin')).entries.find(o=>o['45e122f8']))
assert.deepEqual(graphs[0]['309113ad'],graphs[1]['309113ad'],'KR/CN animation blend tables must agree')
const graph=graphs[0],raw=graph['309113ad'];assert.equal(graph['1e53f13e'],0,'cascade blend unexpectedly enabled')
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0);return b},f32=n=>{const b=Buffer.alloc(4);b.writeFloatLE(n);return b}
const TIME='3d7f07ef',TRANSITION='1620ad7f',DEFAULT_TIME=0.2
let explicitZero=0,explicitPointOne=0,implicitDefault=0,transition=0
const rows=[]
for(const [key,v] of raw){
  const bits=BigInt('0x'+key),from=Number(bits>>32n),to=Number(bits&0xffffffffn);let kind,value
  if(v.$===TIME){
    kind=0
    if(Object.prototype.hasOwnProperty.call(v,'ac251151')){
      value=v.ac251151
      if(value===0)explicitZero++;else if(Math.abs(value-.1)<1e-5)explicitPointOne++;else throw Error('unexpected TimeBlendData '+value)
    }else{value=DEFAULT_TIME;implicitDefault++}
  }else if(v.$===TRANSITION){
    kind=1;value=parseInt(v.ca2b847d,16);assert(Number.isInteger(value));transition++
  }else throw Error('unknown BaseBlendData '+v.$)
  rows.push([from,to,kind,value])
}
assert.equal(rows.length,62);assert.equal(explicitZero,14);assert.equal(explicitPointOne,16);assert.equal(implicitDefault,12);assert.equal(transition,20)
const asset=Buffer.concat([Buffer.from('LXAB'),u32(1),u32(rows.length),u32(explicitZero+explicitPointOne+implicitDefault),u32(transition),u32(0),f32(DEFAULT_TIME),...rows.flatMap(([from,to,kind,value])=>[u32(from),u32(to),u32(kind),kind===0?f32(value):u32(value)])])
const stats={entries:rows.length,timeBlends:explicitZero+explicitPointOne+implicitDefault,transitionBlends:transition,timeExplicitZero:explicitZero,timeExplicitPointOne:explicitPointOne,timeImplicitDefaultPointTwo:implicitDefault,cascadeBlend:false,defaultSeconds:DEFAULT_TIME}
const out='assets/runtime/lux-animation-blends.bin';const audit={file:out,bytes:asset.length,sha256:createHash('sha256').update(asset).digest('hex'),localGraphs:matrix.clients,stats}
if(process.argv.includes('--verify')){
  assert(asset.equals(read(out)),'Stale LXAB');assert.deepEqual(JSON.parse(read('evidence/animation-blends.json')),JSON.parse(JSON.stringify(audit)))
}else{fs.writeFileSync(at(out),asset);fs.writeFileSync(at('evidence/animation-blends.json'),JSON.stringify(audit,null,2)+'\n')}
console.log(JSON.stringify(audit))

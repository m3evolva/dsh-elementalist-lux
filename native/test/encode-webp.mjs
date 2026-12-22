// Encode consecutive native RGBA readbacks without changing their timing.
import {createRequire} from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const dev=process.env.LUX_DEV_DIR||'C:/Users/m3evo/Documents/ChatGPT/Elementalist Lux fan story/dev'
const {createCanvas}=createRequire(path.resolve(dev,'texture.mjs'))('@napi-rs/canvas')
const chunk=(id,bytes)=>{
  const h=Buffer.alloc(8)
  h.write(id)
  h.writeUInt32LE(bytes.length,4)
  return Buffer.concat([h,bytes,Buffer.alloc(bytes.length%2)])
}
export function encode(rawFile,destination,size,frames,fps){
  assert(Number.isInteger(1000/fps))
  const len=size*size*4
  assert.equal(fs.statSync(rawFile).size,frames*len)
  const canvas=createCanvas(size,size),ctx=canvas.getContext('2d'),pixels=ctx.createImageData(size,size)
  const file=fs.openSync(rawFile,'r')
  const header=Buffer.alloc(10),timing=Buffer.alloc(16)
  header[0]=2
  for(const [h,o] of [[header,4],[timing,6]]){
    h.writeUIntLE(size-1,o,3)
    h.writeUIntLE(size-1,o+3,3)
  }
  timing.writeUIntLE(1000/fps,12,3)
  timing[15]=2
  const chunks=[Buffer.from('WEBP'),chunk('VP8X',header),chunk('ANIM',Buffer.alloc(6))]
  try{
    for(let frame=0;frame<frames;++frame){
      assert.equal(fs.readSync(file,pixels.data,0,len,null),len)
      // DirectComposition supplies premultiplied RGB, identical to a PPM capture on black.
      for(let i=3;i<len;i+=4)pixels.data[i]=255
      ctx.putImageData(pixels,0,0)
      const webp=canvas.toBuffer('image/webp',94)
      const blocks=[timing]
      for(let j=12;j<webp.length;){
        const n=webp.readUInt32LE(j+4),end=j+8+n+(n%2)
        if(['VP8 ','VP8L'].includes(webp.toString('ascii',j,j+4)))blocks.push(webp.subarray(j,end))
        j=end
      }
      assert.equal(blocks.length,2)
      chunks.push(chunk('ANMF',Buffer.concat(blocks)))
    }
  }finally{fs.closeSync(file)}
  fs.writeFileSync(destination+'.tmp',chunk('RIFF',Buffer.concat(chunks)))
  fs.renameSync(destination+'.tmp',destination)
}

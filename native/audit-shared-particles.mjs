// Read-only WAD v3 search. Match literal path hashes from the graph in all FINAL TOCs.
// Scan shared payloads for PROP graph references and SKN records, even if paths are unknown.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {zstdDecompressSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const lib='file:///C:/Users/m3evo/Documents/ChatGPT/Elementalist%20Lux%20fan%20story/dev/league.mjs'
const {h64}=await createRequire(lib)('xxhash-wasm')()
const sha=b=>createHash('sha256').update(b).digest('hex')
const root=path.dirname(fileURLToPath(import.meta.url))
const clients={KR:'D:/Riot Games/League of Legends/Game/DATA/FINAL',CN:'D:/WeGameApps/英雄联盟/Game/DATA/FINAL'}
for(const [region,base] of Object.entries(clients)){
  process.env.LUX_WAD=base+'/Champions/Lux.wad.client'
  const {skin,props,entry,fnv,wad}=await import(lib+'?'+region)
  const linked=skin.links.map(file=>({file,sha256:sha(entry(file)),...props(entry(file))}))
  const text=JSON.stringify([skin,...linked])
  const paths=[...new Set(text.match(/(?:ASSETS|DATA)\/[^"]+?\.(?:tex|skn|skl|scb|scn|anm|bin|dds|sco)(?=")/ig))].sort()
  const assets=paths.map(file=>({file,hash:h64(file.toLowerCase()).toString(16),matches:[]}))
  const targets=new Map(assets.map(x=>[BigInt('0x'+x.hash),x]))
  const shared=[],catalog=[],graphRefs=[],undecodedCandidates=[]
  const main=new Map(skin.entries.find(x=>x.$==='ef3a0f33').d2f58721)
  const needles=[...new Set([...main].filter(([,h])=>h==='00000000'||h==='58efb40b').map(([k])=>k).concat(['95dabe4f','897469b4','bf43dc01','30375186','a1953857']))]
  const tokens=needles.map(h=>[h,Buffer.from(h,'hex').reverse()])
  const strings=new Set()
  for(const file of fs.readdirSync(base,{recursive:true}).filter(f=>/\.wad\.client$/i.test(f)).sort()){
    const fd=fs.openSync(path.join(base,file),'r')
    const read=(off,n)=>{let b=Buffer.alloc(n);assert.equal(fs.readSync(fd,b,0,n,off),n);return b}
    try{
      const hdr=read(0,272),n=hdr.readUInt32LE(268)
      assert.equal(hdr[2],3)
      const toc=read(272,n*32)
      const record={file,entries:n,tocSha256:sha(toc)}
      catalog.push(record)
      const scan=/^(Global|DATA|Scripts|Bootstrap\.windows|Maps[\\/]Shipping[\\/]Common|Champions[\\/]Lux)\.wad\.client$/i.test(file)
      const stats={...record,props:0,decoded:0,skn:0,scb:0,unread:[],materialHits:[],links:[]}
      if(scan){shared.push(stats);stats.archiveSha256=sha(fs.readFileSync(path.join(base,file)))}
      for(let i=0;i<n;i++){
        const p=i*32,h=toc.readBigUInt64LE(p),asset=targets.get(h)
        if(!scan&&!asset)continue
        const hash=h.toString(16),k=toc[p+20]&15,size=toc.readUInt32LE(p+16)
        let b
        try{
          const raw=read(toc.readUInt32LE(p+8),toc.readUInt32LE(p+12))
          b=k===0?raw:zstdDecompressSync(raw,{maxOutputLength:Math.max(size,1)})
          assert.equal(b.length,size)
        }catch(e){stats.unread.push({hash,k,size,reason:e.message.slice(0,100)});continue}
        if(asset)asset.matches.push({file,sha256:sha(b),size})
        if(!scan||b.length<12)continue
        const head=b.toString('latin1',0,4)
        if(head==='PROP'){
          stats.props++
          let data
          try{data=props(b);stats.decoded++}catch(e){stats.unread.push({hash,reason:e.message.slice(0,100)})}
          if(!data){
            // Search unsupported PROP payloads too, without promoting byte hits to graph edges.
            for(const [key,bytes] of tokens){
              for(let at=b.indexOf(bytes);at!==-1;at=b.indexOf(bytes,at+1))
                undecodedCandidates.push({file,hash,key,at,status:'inferred'})
            }
          }
          for(const l of data?.links||[])if(/lux/i.test(l))stats.links.push([hash,l])
          for(const [key,bytes] of tokens)if(data&&b.includes(bytes)){
            for(const obj of data.entries){
              if(!JSON.stringify(obj).includes('"'+key+'"'))continue
              function walk(o,field=''){
                if(o===key)graphRefs.push({file,hash,id:obj.id,type:obj.$,key,field})
                else if(o&&typeof o==='object')for(const [k,v] of Object.entries(o))walk(v,field+'/'+k)
              }
              walk(obj)
            }
          }
        }else if(b.readUInt32LE(0)===0x00112233){
          stats.skn++
          for(let r=0;r<b.readUInt32LE(8)&&12+80*(r+1)<=b.length;r++){
            const at=12+80*r,name=b.toString('latin1',at,at+64).split('\0')[0]
            if(/wings?|fountain|water_fx|magma|storm|collar_leaves/i.test(name)||needles.includes(fnv(name).toString(16).padStart(8,'0')))
              stats.materialHits.push({hash,record:r,name,vertices:b.readUInt32LE(at+68),indices:b.readUInt32LE(at+76)})
          }
        }else if(b.toString('latin1',0,8)==='r3d2Mesh')stats.scb++
        if(head==='PROP'||head==='r3d2'||b.readUInt32LE(4)===0x22fd4fc3)
          for(const s of b.toString('latin1').match(/[a-zA-Z0-9_]{2,75}/g)||[])strings.add(s)
      }
    }finally{fs.closeSync(fd)}
  }
  const hits=[...strings].map(name=>({name,id:fnv(name).toString(16).padStart(8,'0')})).filter(x=>needles.includes(x.id))
  const summary={tocCount:catalog.length,assets:assets.length,missing:assets.filter(a=>!a.matches.length).map(a=>a.file),
    outsideLuxOnly:assets.filter(a=>a.matches.length&&!a.matches.some(v=>v.file.endsWith('\\Lux.wad.client'))).map(a=>a.file),
    alsoInOtherWads:assets.filter(a=>a.matches.length>1).length,
    undecodedByteHits:undecodedCandidates.length,externalRefs:graphRefs.filter(x=>!x.file.endsWith('\\Lux.wad.client')).length}
  fs.writeFileSync(path.join(root,'evidence','shared-particles-'+region+'.json'),JSON.stringify({region,base,luxSha256:sha(wad),summary,
    source:'Skin7.bin and all its direct links. All FINAL tables for literal path hashes. Payload search limited to shared[], exact field-value hits are candidates only.',needles,hits,shared,assets,graphRefs,undecodedCandidates,catalog},null,2))
  console.log(region,JSON.stringify(summary).slice(0,1000),hits.slice(0,12),shared.map(x=>[x.file,x.props,x.decoded,x.skn,x.unread.length]))
}

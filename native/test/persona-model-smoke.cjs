// Independent personality model: real default Qwen3.5-4B inference plus a
// self-contained import test proving the original user-selected file can be
// removed after selection: only the hashed copy inside the catalog remains.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..','..'),out=path.join(root,'native/evidence/production/persona');fs.mkdirSync(out,{recursive:true})
const llm=require('../../desktop/llm.cjs')
async function run(){
 const catalog=llm.listModels();const def=catalog.models.find(x=>x.id===catalog.defaultId);assert.equal(def.displayName,'Qwen3.5-4B');assert.equal(def.id,'qwen3.5-4b');assert.equal(def.quantization,'Q4_K_M');assert(def.installed&&def.sizeBytes===2740937888&&def.sha256==='00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4'&&def.sha256=== (await llm.hashFile(def.path)))
 const service=llm.createLocalPersona({root:llm.MODEL_ROOT});let first,second,diag
 try{
  let t=Date.now();first=await service.respond('你好，请用一句话向我问好，并选一个动作。',{requestedForm:'Light'});first.loadAndInferMs=Date.now()-t
  t=Date.now();second=await service.respond('Let us take a slow walk. Choose a movement.',{requestedForm:'Light'});second.warmInferMs=Date.now()-t
  diag=service.status();assert(diag.ready&&diag.model===def.displayName);assert(first.say&&llm.ALLOWED_ACTIONS.has(first.action));assert(first.say.includes('拉克丝'),'model invented another identity: '+first.say);assert(Number.isInteger(first.facing)&&first.facing>=0&&first.facing<360,'model did not choose a bounded gaze heading');assert(second.action==='walkSlow','default model did not select movement action: '+second.action);assert(second.say&&/walk|stroll|slow|走|步/i.test(second.say),'movement reply not coherent: '+second.say)
 }finally{await service.stop()}
 // Isolated library: fake valid GGUF header/size is enough to test byte copy,
 // SHA-256 verification, catalog ownership and original-file independence.
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lux-model-import-'));const lib=path.join(tmp,'library');fs.mkdirSync(lib);fs.writeFileSync(path.join(lib,'catalog.json'),JSON.stringify({schema:1,defaultId:'none',activeId:'none',models:[]}))
 const srcDir=path.join(tmp,'outside');fs.mkdirSync(srcDir);const src=path.join(srcDir,'My Custom Persona.GGUF');const bytes=Buffer.alloc(2*1024*1024);bytes.write('GGUF',0,'ascii');for(let i=4;i<bytes.length;i++)bytes[i]=(i*31)&255;fs.writeFileSync(src,bytes);const originalHash=await llm.hashFile(src)
 let imported=await llm.importModel(src,{root:lib,displayName:'My Custom Persona',now:()=> '2026-12-22T00:00:00.000Z'});assert.equal(imported.entry.id,'user-'+originalHash.slice(0,12)+'-my-custom-persona');assert(imported.entry.path.startsWith(lib+path.sep));assert.equal(imported.entry.sha256,originalHash);assert.equal(imported.entry.sizeBytes,bytes.length);assert(!JSON.stringify(imported).includes(srcDir),'original path leaked into catalog')
 fs.unlinkSync(src);fs.rmSync(srcDir,{recursive:true,force:true});assert(!fs.existsSync(src));const library=llm.listModels(lib);const active=library.models.find(x=>x.id===library.activeId);assert(active&&active.installed&&active.path.startsWith(lib+path.sep));assert.equal(await llm.hashFile(active.path),originalHash);assert(!JSON.stringify(library).includes(srcDir));fs.rmSync(tmp,{recursive:true,force:true})
 const report={kind:'lux-independent-personality-model-smoke',passed:true,defaultOption:def,protocol:'OpenAI-compatible local llama.cpp /v1/chat/completions; CPU portable runtime, model loaded from plugin-owned directory',actualInference:{first,second,status:{ready:diag.ready,model:diag.model,modelId:diag.modelId,quantization:diag.quantization,engine:first.engine}},userModelImport:{sourceRemovedBeforeVerification:true,destinationInsideLibrary:true,originalPathNotPersisted:true,bytes:bytes.length,sha256:originalHash,displayName:'My Custom Persona',importedId:imported.entry.id,remainingCopyHashVerified:true}}
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,model:def.displayName,first:first.say,firstAction:first.action,second:second.say,secondAction:second.action,loadAndInferMs:first.loadAndInferMs,warmInferMs:second.warmInferMs,importSourceDeleted:true}))
}
run().catch(e=>{console.error(e);process.exitCode=1})

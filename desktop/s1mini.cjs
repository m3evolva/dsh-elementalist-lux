// Local OpenAudio S1-mini speech backed by the ten trained per-form LoRA exports.
// All model files live outside the plugin package; override with LUX_S1MINI_HOME,
// LUX_S1MINI_PYTHON or LUX_S1MINI_DEVICE. VoxCPM is deliberately not used.
const {spawn}=require('node:child_process')
const {existsSync,readFileSync}=require('node:fs')
const {join}=require('node:path')
const {createInterface}=require('node:readline')

const HOST=process.platform==='win32'?'win32':'posix'
const home=process.env.LUX_S1MINI_HOME||'D:\\Elementalist-Lux-DSH-voice-training'
const python=process.env.LUX_S1MINI_PYTHON||(HOST==='win32'?join(home,'venv','Scripts','python.exe'):join(home,'venv','bin','python'))
const exportsRoot=join(home,'exports')
const baseModel=join(home,'checkpoints','openaudio-s1-mini')
const script=join(__dirname,'speech','s1mini_worker.py')
const refsPath=join(__dirname,'speech','s1mini-references.json')
const IDLE_MS=30*60*1000
const JOB_TIMEOUT=180000

function references(){
  try{return JSON.parse(readFileSync(refsPath,'utf8'))}catch{return {}}
}
function formFor(key){
  const refs=references();return refs[key]?.form||null
}
function available(key='zh_Light'){
  const form=formFor(key)
  return Boolean(form)&&[python,script,baseModel+'\\codec.pth',join(exportsRoot,form,'model.pth'),join(exportsRoot,form,'config.json')].every(existsSync)
}

function createS1Mini(){
  let child=null,current=null,waiting=null,seq=0,idle=null,watchdog=null,stderrTail=[],lastStatus=null,loading=false
  function debug(...args){if(process.env.LUX_SPEECH_DEBUG)console.error('[Lux S1-mini]',...args)}
  function finish(err,result){
    const item=current;current=null
    clearTimeout(watchdog);watchdog=null;loading=false
    if(item){if(err)item.reject(err);else item.resolve(result)}
    if(waiting){const job=waiting;waiting=null;start(job)}
    else idle=setTimeout(()=>stopWorker(),IDLE_MS).unref?.()
  }
  function stopWorker(code='LUX_S1MINI_STOPPED'){
    clearTimeout(idle);clearTimeout(watchdog);idle=watchdog=null;loading=false
    const p=child;child=null
    if(p){try{p.stdin.end()}catch{};try{p.kill()}catch{}}
    const error=new Error('Local S1-mini voice stopped');error.code=code
    if(current){const i=current;current=null;i.reject(error)}
    if(waiting){const i=waiting;waiting=null;i.reject(error)}
  }
  function onClosed(p,err){
    if(p!==child)return
    child=null
    const detail=stderrTail.slice(-4).join(' | ')
    if(process.env.LUX_SPEECH_DEBUG)debug('worker closed',err?.message||err,detail)
    const error=new Error('Local S1-mini worker unavailable'+(detail?': '+detail:'')+(err?.message?': '+err.message:''))
    if(current)finish(error)
    else if(waiting){const job=waiting;waiting=null;start(job)}
  }
  function launch(){
    stderrTail=[]
    const args=[script,'--home',home]
    if(process.env.LUX_S1MINI_DEVICE)args.push('--device',process.env.LUX_S1MINI_DEVICE)
    const env={...process.env,PYTHONUNBUFFERED:'1',PYTHONIOENCODING:'utf-8',PYTHONUTF8:'1',PYTHONWARNINGS:'ignore',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}
    const p=child=spawn(python,args,{cwd:join(__dirname,'speech'),windowsHide:true,stdio:['pipe','pipe','pipe'],env})
    p.stdin.on('error',()=>{})
    p.stderr.setEncoding('utf8');p.stderr.on('data',chunk=>{const lines=String(chunk).split(/\r?\n/).filter(Boolean);if(lines.length)stderrTail.push(...lines);if(stderrTail.length>40)stderrTail.splice(0,stderrTail.length-40);if(process.env.LUX_SPEECH_DEBUG)for(const l of lines)console.error('[s1mini]',l)})
    const reader=createInterface({input:p.stdout})
    reader.on('line',line=>{
      if(p!==child)return
      let m;try{m=JSON.parse(line)}catch{return}
      if(m.type==='ready'){
        loading=false;lastStatus={ready:true,sampleRate:m.sampleRate,loadMs:m.loadMs,torch:m.torch,languageModel:m.languageModel,tts:m.tts}
        debug('service ready',JSON.stringify(lastStatus))
        if(!current){clearTimeout(watchdog);watchdog=null;clearTimeout(idle);idle=setTimeout(()=>stopWorker(),IDLE_MS).unref?.()}
        return
      }
      if(m.type==='model'){
        lastStatus={...lastStatus,modelForm:m.form,modelLoadMs:m.loadMs}
        debug('model loaded',JSON.stringify(lastStatus))
        return
      }
      if(m.type==='fatal'){
        debug('fatal',m.error);child=null;try{p.kill()}catch{}
        const error=new Error('Local S1-mini failed to load: '+m.error)
        if(current)finish(error)
        else if(waiting){const job=waiting;waiting=null;start(job)}
        return
      }
      if(!current||m.id!==current.id)return
      if(m.type==='result'&&m.wave){
        finish(null,{bytes:Buffer.from(m.wave,'base64'),mime:'audio/wav',engine:'s1mini',voice:'s1mini-'+current.key,ms:m.ms,sampleRate:m.sampleRate,duration:m.duration,frames:m.frames,sampling:m.sampling})
      }else if(m.type==='error')finish(new Error('Local S1-mini: '+(m.error||'synthesis failed')))
    })
    p.once('error',err=>onClosed(p,err))
    p.once('exit',(code,signal)=>onClosed(p,new Error('exit '+code+(signal?' '+signal:''))))
  }
  function start(job){
    current=job;clearTimeout(idle);clearTimeout(watchdog);loading=true
    if(!child)launch()
    if(!child)return finish(new Error('Local S1-mini worker could not start'))
    watchdog=setTimeout(()=>{debug('request timeout');stopWorker('LUX_S1MINI_TIMEOUT')},JOB_TIMEOUT).unref?.()
    try{child.stdin.write(JSON.stringify({id:job.id,key:job.key,text:job.text,seed:job.seed})+'\n')}catch(err){finish(err)}
  }
  function render({key,text,seed}={}){
    return new Promise((resolve,reject)=>{
      if(!available(key))return reject(new Error('Local S1-mini runtime or trained adapter is not installed'))
      if(typeof text!=='string'||!text.trim()||text.length>250)return reject(new Error('Invalid text or form'))
      const job={key,text:text.trim(),seed,id:++seq,resolve,reject}
      if(!current)start(job)
      else{waiting?.reject(Object.assign(new Error('Speech superseded'),{code:'LUX_S1MINI_SUPERSEDED'}));waiting=job}
    })
  }
  function warm({key='zh_Light'}={}){
    if(!available(key))return Promise.resolve(false)
    if(child){
      clearTimeout(idle);idle=null
      try{child.stdin.write(JSON.stringify({type:'warm',key})+'\n')}catch{}
      return Promise.resolve(true)
    }
    launch();clearTimeout(idle);clearTimeout(watchdog);lastStatus=null
    watchdog=setTimeout(()=>{debug('service load timeout');stopWorker('LUX_S1MINI_TIMEOUT')},JOB_TIMEOUT).unref?.()
    try{child.stdin.write(JSON.stringify({type:'warm',key})+'\n')}catch{}
    return Promise.resolve(true)
  }
  function status(){return {available:available(),running:Boolean(child),engine:'s1mini',modelRoot:exportsRoot,last:lastStatus}}
  return {render,warm,stop:stopWorker,status,available,engine:'s1mini'}
}

module.exports={createS1Mini,available,formFor,home,exportsRoot}

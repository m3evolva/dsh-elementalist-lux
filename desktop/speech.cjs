// Speech for Elementalist Lux 1.2.2.
// Local narration is OpenAudio S1-mini with the ten trained per-form LoRA
// exports. VoxCPM and the earlier ZipVoice/Edge switching paths are retired:
// the desktop companion has one coherent local voice engine.
const {createS1Mini}=require('./s1mini.cjs')
const references=require('./speech/references.json')
function validText(text){return typeof text==='string'&&Boolean(text.trim())&&text.length<=250&&/[\p{L}\p{N}]/u.test(text)}
const HAN=/[\u3400-\u9fff\uf900-\ufaff]/u
const LATIN=/[\p{Script=Latin}]/u
// R47: this is the prompt/reference language, not just a label for the line.
// S1-mini's original per-form Chinese references often swallowed or blurred
// embedded English words (for example middleware / bug / test). The same
// per-form adapter with its original English reference keeps the Chinese and
// the code-switched English terms intact, while pure Chinese stays on the zh
// reference. Mixed lines still use one whole-sentence synthesis call; do not
// split them into per-word/per-character units (that was the R18 regression).
function isCodeMixed(text){const value=String(text??'');return HAN.test(value)&&LATIN.test(value)}
function textLanguage(text){const value=String(text??'');return HAN.test(value)&&!LATIN.test(value)?'zh':'en'}
// The displayed UI language is independent of the language actually spoken.
// A form-qualified key is chosen from the words, so Chinese text never gets an
// English prompt and every reply uses the currently selected element adapter.
function voiceKey(key,text){
 const base=Object.hasOwn(references,key)?key:'zh_Light',form=base.slice(base.indexOf('_')+1),wanted=textLanguage(text)+'_'+form
 return Object.hasOwn(references,wanted)?wanted:(textLanguage(text)==='zh'?'zh_Light':'en_Light')
}
function createSpeech(){
 const local=createS1Mini()
 async function render(options={}){
  const {key,text,seed}=options||{}
  if(options.engine&&options.engine!=='s1mini')throw Error('Only the trained local S1-mini voice is available')
  if(!validText(text))throw Error('Invalid text')
  const line=text.trim(),refKey=voiceKey(key,line)
  return local.render({key:refKey,text:line,seed})
 }
 function warm(options={}){
  const key=Object.hasOwn(references,options.key)?options.key:'zh_Light'
  return local.warm({key})
 }
 function setMode(mode){if(mode!=='s1mini')local.stop()}
 function status(){return {s1mini:local.status()}}
 return {render,stop:local.stop,warm,setMode,status,engine:'s1mini'}
}
module.exports={createSpeech,textLanguage,isCodeMixed,voiceKey,ENGINE:'s1mini'}

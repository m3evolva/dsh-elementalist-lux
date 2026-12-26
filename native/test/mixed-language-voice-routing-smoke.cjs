'use strict'
// R47 regression for code-switched speech routing. The small installer/runtime
// always synthesizes the complete sentence once; routing chooses which original
// per-form reference prompts the same S1-mini adapter.
const path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../..')
const {textLanguage,isCodeMixed,voiceKey}=require(path.join(root,'desktop/speech.cjs'))
const references=require(path.join(root,'desktop/speech/s1mini-references.json'))
const cases=[
 ['纯中文基准：今天天气很好，我们出去走走吧。','zh',false,'zh_Light'],
 ['I fixed the bug. Let us take a look together.','en',false,'en_Light'],
 ['中文加英文词：这个 bug 我会修好，给我一点时间，好吗？','en',true,'en_Light'],
 ['中文加产品名：我已经帮你把 DeepSeek Harness 的更新检查好了。','en',true,'en_Light'],
 ['中文加字母R：R 技能的施法方向应该和动作保持一致。','en',true,'en_Light'],
 ['英文句子加中文：Let us check the R skill, 然后再说。','en',true,'en_Light'],
 ['中英紧邻：这个是middleware的问题，让我重新start一下。','en',true,'en_Light'],
 ['中文夹英文短语：稳住，one ray all the way to the horizon，就是这种感觉。','en',true,'en_Light'],
 ['纯中文带数字：版本 2.0 已经在二零二六年发布。','zh',false,'zh_Light'],
 ['纯中文带中文标点：「你好」，世界。','zh',false,'zh_Light'],
]
const forms=['Light','Water','Fire','Air','Nature','Ice','Magma','Mystic','Dark','Storm'];const rows=[]
for(const [text,wantLanguage,wantMixed,wantKey] of cases){const lang=textLanguage(text),mixed=isCodeMixed(text),key=voiceKey(lang+'_Light',text);assert.equal(lang,wantLanguage,'language '+text);assert.equal(mixed,wantMixed,'mixed '+text);assert.equal(key,wantKey,'route '+text);rows.push({text,language:lang,codeMixed:mixed,referenceKey:key})}
for(const form of forms){for(const lang of ['zh','en']){assert(Object.hasOwn(references,lang+'_'+form),'missing original '+lang+' reference for '+form)}const zh=voiceKey('zh_'+form,'只有中文的一句话。'),en=voiceKey('en_'+form,'Only English here.'),mixed=voiceKey('zh_'+form,'把 R 技能的 direction 修好。');assert.equal(zh,'zh_'+form);assert.equal(en,'en_'+form);assert.equal(mixed,'en_'+form,'mixed route '+form)}
const report={kind:'lux-r47-mixed-language-voice-routing-smoke',passed:true,engine:'s1mini',synthesis:'whole-sentence single call; original per-form references',routing:'Han-only -> zh reference; Latin-only or Han+Latin -> en reference',cases:rows,formsChecked:forms.length,allTenFormsMixedRouteCorrect:true,referencesAt:'desktop/speech/s1mini-references.json'}
if(process.env.LUX_R47_EVIDENCE_DIR){require('node:fs').mkdirSync(process.env.LUX_R47_EVIDENCE_DIR,{recursive:true});require('node:fs').writeFileSync(path.join(process.env.LUX_R47_EVIDENCE_DIR,'routing.json'),JSON.stringify(report,null,2)+'\n')}
console.log(JSON.stringify({passed:true,cases:rows.length,forms:forms.length,routes:rows.map(r=>[r.language,r.referenceKey])}))

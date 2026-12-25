/* Elementalist Lux · new function-parity interaction overlay.
   DOM/CSS only: no character canvas, WebGL context, Three.js or sprite rig.
   The avatar bubbles and portrait expressions are inherited decorative assets;
   all motion comes from the native D3D12 runtime behind this transparent window. */
;(() => {
  'use strict'
  const $ = q => document.querySelector(q)
  const stage = $('#stage'), hit = $('#hit'), label = $('#label'), bubble = $('#bubble'), panel = $('#panel'), choices = $('#choices'), nav = $('#nav'), chat = $('#chat'), chatForm = $('#chatForm'), bubbleInput = $('#bubbleInput'), bubbleForm = $('#bubbleForm'), formAvatar = $('#formAvatar')
  if (!window.luxUI) throw Error('Lux UI bridge unavailable')
  const send = (type, payload) => window.luxUI.send(type, payload)
  const FORMS = ['Light', 'Magma', 'Dark', 'Nature', 'Fire', 'Mystic', 'Storm', 'Water', 'Ice', 'Air']
  const META = {
    Light: {zh:'光明', color:'#ffd675'}, Air: {zh:'气旋', color:'#66fbe1'}, Fire: {zh:'火焰', color:'#ff633c'}, Water: {zh:'水流', color:'#4495ff'}, Nature: {zh:'自然', color:'#6be899'}, Magma: {zh:'熔岩', color:'#ff5129'}, Ice: {zh:'冰霜', color:'#aaf1ff'}, Storm: {zh:'风暴', color:'#a388ff'}, Dark: {zh:'黑暗', color:'#ac68f7'}, Mystic: {zh:'秘术', color:'#ff98c8'}
  }
  // R45 original Skin7 graph SFX. Native animation time decides event starts
  // and stops; this renderer only decodes whitelisted local Opus buffers and
  // mixes short one-shot voices with WebAudio. No recording/network path exists.
  const sfxEngine={ctx:null,master:null,buffers:new Map(),loading:new Map(),nodes:new Map(),cancelled:new Set(),preloading:false,preloaded:false,played:0,stopped:0,errors:0,last:null}
  let graphSfxOn=false,graphSfxAvailable=0
  function sfxContext(){
    if(sfxEngine.ctx)return sfxEngine.ctx
    const AC=window.AudioContext||window.webkitAudioContext
    if(!AC)throw Error('WebAudio unavailable')
    const ctx=new AC({latencyHint:'interactive'})
    const master=ctx.createGain();master.gain.value=0.72;master.connect(ctx.destination)
    sfxEngine.ctx=ctx;sfxEngine.master=master;return ctx
  }
  function sfxBuffer(file){
    if(sfxEngine.buffers.has(file))return Promise.resolve(sfxEngine.buffers.get(file))
    if(sfxEngine.loading.has(file))return sfxEngine.loading.get(file)
    const pending=(async()=>{
      const raw=await window.luxUI.loadSfx(file)
      const bytes=raw instanceof ArrayBuffer?raw:raw&&raw.buffer?raw.buffer.slice(raw.byteOffset||0,(raw.byteOffset||0)+(raw.byteLength||raw.length||0)):new Uint8Array(raw).buffer
      const decoded=await sfxContext().decodeAudioData(bytes)
      sfxEngine.buffers.set(file,decoded)
      return decoded
    })().catch(err=>{sfxEngine.errors++;sfxEngine.last={error:String(err?.message||err).slice(0,180),file};throw err}).finally(()=>sfxEngine.loading.delete(file))
    sfxEngine.loading.set(file,pending);return pending
  }
  async function preloadGraphSfx(){
    if(sfxEngine.preloading||sfxEngine.preloaded||!graphSfxOn||!graphSfxAvailable)return
    sfxEngine.preloading=true
    try{
      const files=await window.luxUI.sfxCatalog()
      for(const file of files){if(!graphSfxOn)break;try{await sfxBuffer(file)}catch{};if(sfxEngine.buffers.size%8===0)await new Promise(r=>setTimeout(r,0))}
      sfxEngine.preloaded=graphSfxOn&&sfxEngine.buffers.size>=files.length
    }catch(err){sfxEngine.errors++;sfxEngine.last={error:String(err?.message||err).slice(0,180),file:'catalog'}}
    finally{sfxEngine.preloading=false}
  }
  function stopGraphSfx(serial,fade=0.035){
    const node=sfxEngine.nodes.get(serial)
    if(!node){if(typeof serial==='number'){sfxEngine.cancelled.add(serial);if(sfxEngine.cancelled.size>512)sfxEngine.cancelled.clear()};return}
    sfxEngine.nodes.delete(serial);sfxEngine.stopped++
    const ctx=sfxEngine.ctx,now=ctx.currentTime
    try{
      node.gain.gain.cancelScheduledValues(now);node.gain.gain.setValueAtTime(node.gain.gain.value,now);node.gain.gain.linearRampToValueAtTime(0.00001,now+fade)
      node.source.stop(now+fade+0.01)
    }catch{}
  }
  async function playGraphSfx(event){
    if(!graphSfxOn||!event||typeof event.file!=='string')return
    const serial=event.serial,ctx=sfxContext()
    if(ctx.state==='suspended')ctx.resume().catch(()=>{})
    sfxEngine.cancelled.delete(serial)
    let buffer
    try{buffer=await sfxBuffer(event.file)}catch{return}
    if(!graphSfxOn||sfxEngine.cancelled.has(serial)){sfxEngine.cancelled.delete(serial);return}
    try{
      const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=buffer;gain.gain.value=1
      source.connect(gain).connect(sfxEngine.master)
      const node={source,gain,file:event.file,name:event.name||'',startedAt:ctx.currentTime,duration:buffer.duration}
      sfxEngine.nodes.set(serial,node);sfxEngine.played++;sfxEngine.last={serial,file:event.file,name:event.name||'',at:Date.now(),state:ctx.state,duration:buffer.duration}
      source.onended=()=>{if(sfxEngine.nodes.get(serial)===node)sfxEngine.nodes.delete(serial)}
      source.start()
    }catch(err){sfxEngine.errors++;sfxEngine.last={error:String(err?.message||err).slice(0,180),file:event.file}}
  }
  function resetGraphSfx(){
    for(const serial of [...sfxEngine.nodes.keys()])stopGraphSfx(serial,0.025)
    sfxEngine.cancelled.clear()
  }
  window.__luxSfxDiag=()=>({enabled:graphSfxOn,available:graphSfxAvailable,decoded:sfxEngine.buffers.size,loading:sfxEngine.loading.size,preloading:sfxEngine.preloading,preloaded:sfxEngine.preloaded,active:sfxEngine.nodes.size,played:sfxEngine.played,stopped:sfxEngine.stopped,errors:sfxEngine.errors,state:sfxEngine.ctx?.state||'none',last:sfxEngine.last})
  const PREF_KEY = 'elementalist-lux.native-ui.v1'
  let pref = {}
  try { pref = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {} } catch {}
  let zh = typeof pref.zh === 'boolean' ? pref.zh : !/^en/i.test(navigator.language)
let tab = 1, form = 'Light', speech = {value:'idle'}, modelState = {}, clip = 'Idle1', speakingLine = '', speechFace = 'reply', sleeping = false, bubbleTimer = 0, busyTimer = 0, menuAnchor = null, proactiveOn = true, autonomyOn = true, musicDanceOn = true, musicDanceActive = false
  let characterLayout = null, pointerClaimed = false, lastPointer = null, lastInputShape = ''
  const choose = (en, cn) => zh ? cn : en
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  function save() { try { localStorage.setItem(PREF_KEY, JSON.stringify({zh})) } catch {} }
  function accent() { stage.style.setProperty('--accent', META[form].color) }
  // Invisible stage areas are passed through at OS level. Only the projected
  // character, an open bubble or the visible menu may claim the pointer.
  function interactiveAt(x, y) {
    if (drag) return true
    const e = document.elementFromPoint(x, y)
    return !!(e && e.closest && e.closest('#hit,#bubble,#panel'))
  }
  function claimPointer(next, source = 'hit-test') {
    next = Boolean(next)
    if (pointerClaimed === next) return
    pointerClaimed = next
    send('pointerRegion', {interactive: next, source})
  }
  function refreshPointer(source = 'layout') {
    if (drag) { claimPointer(true, source); return }
    if (!lastPointer) { claimPointer(false, source); return }
    claimPointer(interactiveAt(lastPointer.x, lastPointer.y), source)
  }
  function placeUI() {
    const l = characterLayout
    if (!l || !Number.isFinite(l.left) || !Number.isFinite(l.right)) return
    const W = innerWidth, H = innerHeight, sf = l.safe || {}
    const safeL = clamp((sf.left ?? 0) * W, 0, W - 1), safeR = clamp((sf.right ?? 1) * W, safeL + 1, W)
    const safeT = clamp((sf.top ?? 0) * H, 0, H - 1), safeB = clamp((sf.bottom ?? 1) * H, safeT + 1, H)
    const L = l.left * W, T = l.top * H, R = l.right * W, B = l.bottom * H, C = (L + R) / 2
    const pad = 7
    hit.style.left = Math.max(0, L - pad) + 'px'; hit.style.top = Math.max(0, T - pad) + 'px'
    hit.style.width = Math.max(16, R - L + pad * 2) + 'px'; hit.style.height = Math.max(24, B - T + pad * 2) + 'px'
    label.style.left = clamp(C, safeL + 4, safeR - 4) + 'px'
    label.style.top = Math.max(safeT + 4, T - 40) + 'px'
    if (!bubble.hidden) {
      const bw = bubble.offsetWidth || 280, bh = bubble.offsetHeight || 88
      const bx = clamp(C, safeL + bw / 2 + 4, safeR - bw / 2 - 4)
      let by = T - bh - 17
      if (by < safeT + 4) by = Math.min(B + 15, safeB - bh - 4)
      bubble.style.left = bx + 'px'; bubble.style.top = Math.max(safeT + 4, by) + 'px'
    }
    if (!panel.hidden) {
      const pw = panel.offsetWidth || 342, gap = 14
      // Keep the menu compact beside her upper body instead of growing from
      // the floor to the top of the screen; long tabs scroll inside.
      const cap = Math.max(160, Math.min(640, safeB - safeT - 16))
      panel.style.maxHeight = cap + 'px'
      const ph = Math.min(panel.offsetHeight || 450, cap)
      let px
      if (R + gap + pw <= safeR) px = R + gap
      else if (L - gap - pw >= safeL) px = L - gap - pw
      else px = (safeR - R >= L - safeL) ? Math.min(R + gap, safeR - pw) : Math.max(safeL, L - gap - pw)
      px = clamp(px, safeL, Math.max(safeL, safeR - pw))
      const py = clamp(T + 10, safeT + 8, Math.max(safeT + 8, safeB - ph - 8))
      panel.style.left = px + 'px'; panel.style.top = py + 'px'; panel.style.right = 'auto'
    }
    syncInputShape()
  }
  // The huge overlay remains transparent. Its real Win32 input region is
  // restricted to these small visible/interactive rectangles, so moving the
  // mouse elsewhere can never be captured even if hover bookkeeping is stale.
  function syncInputShape() {
    const rs = []
    for (const el of [hit, bubble, panel]) {
      if (el !== hit && el.hidden) continue
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      // Bubble has a ::after tail that extends ~7px below its border box.
      // Include that tail in the painted/clickable region, with no outer shadow.
      const pad = el === bubble ? 10 : 2
      const x = Math.max(0, Math.floor(r.left) - pad), y = Math.max(0, Math.floor(r.top) - pad)
      rs.push({x,y,width:Math.max(1, Math.ceil(r.right) + pad - x),height:Math.max(1, Math.ceil(r.bottom) + pad - y)})
    }
    const key = JSON.stringify(rs)
    if (key === lastInputShape) return
    lastInputShape = key
    send('shape', {rects: rs})
  }
  function setForm(next, rerender = true) {
    if (!FORMS.includes(next)) return
    form = next; stage.dataset.form = form; accent(); updateFormIdentity(); updateLabel(); if (rerender && !panel.hidden) render()
  }
  function updateFormIdentity() {
    const low = form.toLowerCase()
    formAvatar.src = '../art/forms/avatar-' + low + '.png'
    formAvatar.title = formAvatar.alt = choose(form + ' form portrait', META[form].zh + '形态头像')
    stage.dataset.element = low
  }
  function updateLabel() { label.textContent = choose('Elementalist Lux', '大元素使 拉克丝') + '  ·  ' + choose(form + ' form', META[form].zh + '形态') }
  function portraitUrl(name) { return '../art/' + (name || 'idle') + '.webp' }
  function showBubble(line, face = 'reply', extra = '') {
    if (!line) return
    bubble.querySelector('img').src = portraitUrl(face)
    bubble.querySelector('img').alt = ''
    bubble.querySelector('span').textContent = line
    bubble.querySelector('small').hidden = !extra
    bubble.querySelector('small').textContent = extra || ''
    bubble.hidden = false
    placeUI(); refreshPointer('bubble-open')
    clearTimeout(bubbleTimer)
    bubbleTimer = setTimeout(() => hideBubble(), Math.max(6500, Math.min(18000, line.length * 260)))
  }
  function hideBubble() { bubble.hidden = true; clearTimeout(bubbleTimer); bubbleInput.value=''; placeUI(); refreshPointer('bubble-closed') }
  function speechNote(s) {
    // The bubble is for Lux's words, not engine/persona/model metadata.
    if (s.value === 'error') return choose('Voice unavailable', '语音暂不可用')
    return ''
  }
  function applySpeech(next) {
    speech = next || {value:'idle'}
    const note = speechNote(speech)
    if (speech.text) speakingLine = speech.text
    if (speech.value === 'synthesizing') {
      // Preparation is silent and invisible. In particular no "preparing
      // sentence" placeholder bubble may appear before audio playback starts.
      if (!bubble.hidden) hideBubble()
    } else if (speech.value === 'speaking') {
      if (bubble.hidden) showBubble(speech.displayText || '…', speechFace, '')
      // Reveal words only from the real audio clock. The bubble itself appears
      // on the first speaking state, which main emits after SoundPlayer Load()
      // and immediately before PlaySync().
      bubble.querySelector('span').textContent = speech.displayText || ''
      const sm = bubble.querySelector('small'); sm.hidden = true; sm.textContent = ''
      placeUI()
      clearTimeout(bubbleTimer)
    } else if (speech.value === 'error' && speakingLine) {
      showBubble(speakingLine, 'concern', note)
    }
  }

  // Authoritative allowed actions: the cleaned catalog from 1.2.2. The six
  // removed custom snack/investigation/old-book actions are intentionally absent.
  const ACTIONS = [
    {k:'Q', en:'Light Binding', zh:'光之束缚', cmd:'castQ', face:'binding', enLine:'Light Binding.', zhLine:'光之束缚。'},
    {k:'W', en:'Barrier', zh:'曲光屏障', cmd:'castW', face:'barrier', enLine:'Stand close. There’s room under the shield for both of us.', zhLine:'靠近一点，这面屏障也护得住你。'},
    {k:'E', en:'Singularity', zh:'透光奇点', cmd:'castE', face:'orb', enLine:'How much light can I fit into one point?', zhLine:'一个光点里，能装下多少光呢？'},
    {k:'R', en:'Final Spark', zh:'终极闪光', cmd:'castR', face:'focus', enLine:'Steady. One ray, all the way to the horizon.', zhLine:'稳住。一束光，直到地平线。'},
    {k:'', en:'Bow', zh:'致意', cmd:'Taunt', face:'hello', enLine:'Lux, at your service.', zhLine:'拉克丝，听候差遣。'},
    {k:'', en:'Listen', zh:'倾听', cmd:'Idle2', face:'listen', enLine:'Go on. You had me at the part about the prism.', zhLine:'接着说。你一提到棱镜，我就听入迷了。', ms:3800},
    {k:'', en:'Dance', zh:'舞蹈', cmd:'Dance', face:'smile', enLine:'Watch the light keep time.', zhLine:'看，光也在跟着节拍。'},
    {k:'', en:'Laugh', zh:'大笑', cmd:'Laugh', face:'laugh', enLine:'You should have seen your face when the prism split!', zhLine:'棱镜裂开的那一瞬，你的表情太有意思了！'},
    {k:'', en:'Joke', zh:'玩笑', cmd:'Joke', face:'laugh', enLine:'A light mage walks into a bar… and orders something illuminating.', zhLine:'光法师走进一家店……点了一份“亮晶晶”。'},
    {k:'', en:'Angry R', zh:'生气 · 终极闪光', cmd:'angryR', face:'spark', enLine:'I warned you. Now look straight at me.', zhLine:'我提醒过你。现在，看着我。', danger:true}
  ]
  const PASTIMES = [
    {en:'Play with light', zh:'玩光球', cmd:'play', face:'wonder', enLine:'Watch the light dance between my hands.', zhLine:'看，光球在我的双手之间跳舞。', ms:5900},
    {en:'Take a nap', zh:'打个盹', cmd:'Idle3', face:'sleep', enLine:'Just a short rest. Wake me if the light changes.', zhLine:'只眯一小会儿。光有变化就叫醒我。', ms:9000, rest:true}
  ]
  const THOUGHTS = [
    {Light:['I used to hide my light under my sleeves. I like letting it out here.', '以前我总把光藏在袖子里。在你这儿，我可以让它照出来。']},
    {Storm:['Hear that? Well… the thunder in my head is very impressive.', '听见了吗？好吧……我脑袋里的雷声倒是很响。']},
    {Water:['Sometimes I miss the sound of rain on the roofs of Demacia.', '有时候，我会想念雨点敲在德玛西亚屋顶上的声音。']},
    {Nature:['If I plant a seed here, will you help me name the first flower?', '要是我在这里种下一粒种子，第一朵花就由你来取名，好吗？']},
    {Mystic:['I dreamed I was a butterfly. What do you suppose it dreamed?', '我梦见自己是一只蝴蝶。你说，那只蝴蝶又梦见了什么？']}
  ]
  function button(title, fn, props = {}) {
    const b = document.createElement('button'); b.type = 'button'
    if (props.wide) b.classList.add('wide')
    if (props.on) b.classList.add('on')
    if (props.danger) b.classList.add('primary')
    if (props.color) { const i = document.createElement('i'); i.style.setProperty('--swatch', props.color); b.append(i) }
    if (props.icon) { const im = document.createElement('img'); im.className = 'element-icon'; im.alt = ''; im.src = props.icon; b.append(im) }
    if (props.k) { const s = document.createElement('strong'); s.textContent = props.k; b.append(s) }
    b.append(document.createTextNode(title))
    if (props.hint) { const e = document.createElement('em'); e.textContent = props.hint; b.append(e) }
    b.onclick = fn; if (props.title) b.title = props.title
    if (props.id) b.id = props.id
    ;(props.nav ? nav : choices).append(b); return b
  }
  function note(text) { const p = document.createElement('p'); p.className = 'note'; p.textContent = text; choices.append(p) }
  function section(text) { const s = document.createElement('div'); s.className = 'section'; s.textContent = text; choices.append(s) }
  function closePanel() { if (panel.hidden) return; panel.hidden = true; send('panelVisibility', {open:false}); placeUI(); refreshPointer('menu-closed') }
  function openPanel(which = tab, anchor = null) {
    menuAnchor = anchor; tab = which; panel.hidden = false; choices.replaceChildren(); nav.replaceChildren(); panel.scrollTop = 0
    send('panelVisibility', {open:true})
    ;[['Forms', '形态'], ['Actions', '动作'], ['Voice', '语音'], ['Desk', '桌面']].forEach(([en, cn], i) => button(choose(en, cn), () => openPanel(i), {nav:true, on:tab===i}))
    render()
    placeUI(); refreshPointer('menu-open')
  }
  function act(a, table = null) {
    if (table === 'pastime') PASTIMES.includes(a) || (a = PASTIMES[Number(a)]) || (a = PASTIMES[0])
    if (!a) return
    // Support array indices from the declarative catalog or direct objects.
    if (typeof a === 'string' || typeof a === 'number') { const i = Number(a); if (!Number.isFinite(i)) return; a = (table === 'pastime' ? PASTIMES : ACTIONS)[i] }
    if (!a) return
    const line = choose(a.enLine, a.zhLine || a.enLine)
    // R28: let main prepare the sentence first, then start the native action
    // and its voice at the same PlaySync boundary. No immediate/early motion.
    closePanel(); hideBubble(); speakingLine=line; speechFace=a.face || 'reply'
    stage.dataset.action = a.cmd
    send('actionWithSpeech', {name:a.cmd, portrait:a.face, line, ms:a.ms || 0, rest:!!a.rest, face:a.face})
    clearTimeout(busyTimer)
    if (a.ms) busyTimer = setTimeout(() => { stage.dataset.action = 'Idle1' }, a.ms)
  }
  function setFormFromUI(f) { if (!FORMS.includes(f) || f === form) { closePanel(); return } closePanel(); send('form', f) }
  function render() {
    choices.replaceChildren()
    if (tab === 0) {
      section(choose('Ten elements', '十种元素形态'))
      for (const f of FORMS) button(choose(f + ' · ' + META[f].zh, META[f].zh + ' · ' + f), () => setFormFromUI(f), {icon:'../art/forms/element-' + f.toLowerCase() + '.png', on:f===form, title:META[f].zh + '形态 · ' + f})
      note(choose('Switching element prewarms that form’s own S1-mini adapter.', '切换形态会自动预热该形态专属的 S1-mini 语音适配器。'))
    } else if (tab === 1) {
      section(choose('Spells & actions', '技能与动作'))
      ACTIONS.forEach((a, i) => button(choose(a.en, a.zh), () => act(ACTIONS[i]), {k:a.k, danger:a.danger, on:a.cmd==='read'&&clip==='Reading'}))
      const readIndex = ACTIONS.length
      button(choose('Reading', '阅读'), () => {
        closePanel(); hideBubble(); speakingLine=choose('Let me turn to the next page.', '让我翻到下一页。'); speechFace='read'; send('actionWithSpeech', {name:clip==='Reading'?'idle':'read', portrait:'read', line:speakingLine, ms:0, face:'read'})
      }, {k:'', wide:true, on:clip==='Reading'})
      section(choose('Small pastimes', '小小消遣'))
      PASTIMES.forEach((a, i) => button(choose(a.en, a.zh), () => act(PASTIMES[i], 'pastime'), {wide:true}))
      section(choose('Move freely', '自由移动'))
      ;[['slow','Take a slow stroll','慢慢走'],['base','Walk at a base pace','常速行走'],['haste','Break into a quick run','疾步快跑'],['homeguard','Launch into Homeguard','光之疾行']].forEach(([gait,en,zhLabel])=>button(choose(en,zhLabel),()=>{closePanel();clearTimeout(busyTimer);stage.dataset.action='Run';send('action',{name:'walk'+gait.charAt(0).toUpperCase()+gait.slice(1),gait})},{wide:true,title:choose('Any direction, calibrated stride','任意方向，步速与步长匹配')}))
      button(choose('Share a thought', '说说心里话'), () => { const t = THOUGHTS[Math.floor(Math.random()*THOUGHTS.length)]; const row = t[form] || t.Light; closePanel(); say(choose(row[0], row[1]), 'reply') }, {wide:true})
      button(choose('Wake / return to idle', '回到待机'), () => { closePanel(); hideBubble(); send('action', {name:'idle'}) }, {wide:true})
      note(choose('Removed snack, crystal, magnifier, mana and old-journal actions are not part of this UI.', '已删除的零食、晶石、放大镜、法力药水和旧笔记动作不在新界面中。'))
    } else if (tab === 2) {
      section(choose('Independent personality model', '独立人格小模型'))
  button(modelState.model || 'Qwen3.5-4B', () => {}, {wide:true, on:modelState.ready, title:modelState.path || ''})
      if (modelState.ready) note(choose('Ready locally · ' + (modelState.quantization || 'GGUF'), '本地已就绪 · ' + (modelState.quantization || 'GGUF')))
      else if (modelState.loading || modelState.state === 'loading') note(choose('Loading local model…', '正在加载本地模型…'))
      else note(choose('Local model not ready — choose a model to load it.', '本地模型未就绪——请选择模型来加载。'))
      button(choose('Choose a GGUF model file…', '选择 GGUF 模型文件…'), () => { send('chooseModel') }, {wide:true})
  button(choose('Use default · Qwen3.5-4B', '恢复默认 · Qwen3.5-4B'), () => { send('useDefaultModel') }, {wide:true})
      note(choose('Your chosen file is copied and verified into Lux’s own model folder, then loaded from there. The original file may be removed.', '选择后会复制并校验到拉克丝自己的模型文件夹，再从目录内副本加载；原始文件可以删除。'))
      section(choose('Local neural voice', '本地神经语音'))
      button(choose('OpenAudio S1-mini · per-form LoRA', 'OpenAudio S1-mini · 逐形态 LoRA'), () => {}, {wide:true, on:true})
      note(choose('One local engine only. The current element chooses the trained adapter; Chinese and English lines use their own prompts. Older engine fallbacks are not part of this companion.', '仅使用 S1-mini 这一个本地引擎：按当前形态选择已训练适配器，中英文台词各自选用提示；旧的引擎回退已移除。'))
      button(zh ? '试听中文 · Hello, I am Lux.' : 'Test English · Hello, I am Lux.', () => { closePanel(); showVoice(zh ? '你好，我是拉克丝。今天想探索什么？' : 'Hello, I am Lux. What shall we explore today?', 'hello') }, {wide:true})
      button(choose('Speak the current line', '朗读刚才那句'), () => { if (speakingLine) { closePanel(); speakLine(speakingLine) } }, {wide:true})
      button(speech.value === 'speaking' || speech.value === 'synthesizing' ? choose('■ Stop voice', '■ 停止语音') : choose('Voice state: idle', '语音状态：待机'), () => { if (!['speaking','synthesizing'].includes(speech.value)) return; send('stopSpeaking'); showBubble(choose('Voice stopped.', '已停止语音。'), 'idle') }, {wide:true, on:['speaking','synthesizing'].includes(speech.value)})
      button(zh ? 'Interface · English' : '界面 · 中文', () => { zh = !zh; save(); updateLabel(); openPanel(2) }, {wide:true})
      note(choose('S1-mini runs on this PC’s GPU. The first use of a form loads its adapter and can take several seconds; playback is not streaming.', 'S1-mini 在本机 GPU 上运行。每个形态首次使用要载入适配器，可能需要数秒；不是流式播放。'))
    } else {
      section(choose('Window', '窗口'))
      button(choose('Look at the active window', '注视当前窗口'), () => { closePanel(); send('lookAtActiveWindow') }, {wide:true, title:choose('Read text on the active window locally, look toward it, and tell you what Lux noticed. The screenshot is discarded immediately.','让拉克丝看向当前活动窗口，在本机识别其中的文字并用一句话告诉你她看到了什么。截图处理完立即丢弃，不会保存或上传。')})
      note(choose('A look happens only when you click here. Lux reads visible text locally; the screenshot is never saved or uploaded.','只有点击这里时她才会看当前活动窗口。文字在本机识别，截图不会保存或上传。'))
      button(choose('Music auto-dance · ' + (musicDanceActive ? 'Dancing' : musicDanceOn ? 'On' : 'Off'), '音乐自动舞动 · ' + (musicDanceActive ? '正在舞蹈' : musicDanceOn ? '开' : '关')), () => { musicDanceOn = !musicDanceOn; send('toggleMusicDance'); render() }, {wide:true, on:musicDanceOn || musicDanceActive, title:choose('When a Windows media app reports music playing steadily, Lux enters her native looping Dance. Starting a manual action or dragging pauses it for that playback session. Only app playback status is read — no microphone, audio recording, song titles or lyrics.','当 Windows 媒体应用报告音乐稳定播放时，拉克丝自动进入原版循环舞蹈。手动操作会暂停本次播放期间的自动舞蹈。只读取应用的播放状态，不开启麦克风、不录音，也不读取歌曲名或歌词。')})
    button(choose('Original graph SFX · ' + (graphSfxOn ? 'On' : 'Off'), '原版图音效 · ' + (graphSfxOn ? '开' : '关')), () => { send('toggleGraphSfx') }, {wide:true, on:graphSfxOn, title:choose('Play the original Skin7 SoundEventData cues extracted from the installed game client. The original audio files are bundled locally.','播放从本机客户端原版 Skin7 SoundEventData 提取的原始音效和形态语音；原始音频文件已随插件本地打包。')})
      note(choose('Listens only to Windows media playback status. A short pause between tracks is tolerated; sustained pause, stopped or app exit makes her return to idle.','仅监听 Windows 媒体播放状态：切歌的短暂间隙不会打断，持续暂停、结束或播放器退出后会回到待机。'))
      button(choose('Autonomous movement · ' + (autonomyOn ? 'On' : 'Off'), '自主移动 · ' + (autonomyOn ? '开' : '关')), () => { send('toggleAutonomy'); render() }, {wide:true, on:autonomyOn, title:choose('Let Lux choose her own walks. Turning this off still allows curious glances.','让拉克丝自己决定何时散步；关闭后仍会好奇地张望，但不会自主走路。')})
      note(choose('When movement is off, she stays where you placed her; manual walk buttons and curious glances still work.', '关闭自主移动后，她会留在你放下的位置；手动走路按钮仍可使用，也仍会好奇地四处张望。'))
      button(choose('Lux may speak up · ' + (proactiveOn ? 'On' : 'Off'), '拉克丝主动交流 · ' + (proactiveOn ? '开' : '关')), () => { proactiveOn = !proactiveOn; send('toggleProactive'); render() }, {wide:true, on:proactiveOn})
      note(choose('When nothing is happening she may occasionally start a short, natural conversation. Opens only while idle; disabled automatically while you are typing or moving her.', '空闲时她会偶尔主动开口，和你说一句自然的话；你正在操作、打字或移动她时不会打断。'))
      button(choose('Recenter on screen', '窗口回到屏幕中央'), () => { closePanel(); send('recenter') }, {wide:true})
      button(choose('Use 100% zoom', '缩放回到 100%'), () => { closePanel(); send('zoom', 100) }, {wide:true})
      button(choose('Use 125% zoom', '缩放到 125%'), () => { closePanel(); send('zoom', 125) }, {wide:true})
      button(choose('Drag Lux', '怎么拖动'), () => { closePanel(); say(choose('Hold the left mouse button on me and drag. Release to set me down.', '按住我的身体左键拖动，松开就放好了。'), 'wonder') }, {wide:true})
      note(choose('Right-click opens this panel again. A short left click is a poke; Escape closes the panel; /lux commands in Harness still work.', '再次右键可打开此面板；左键轻点会得到回应；Esc 关闭面板；Harness 的 /lux 命令仍可使用。'))
      button(zh ? 'Interface · English' : '界面 · 中文', () => { zh = !zh; save(); updateLabel(); openPanel(3) }, {wide:true})
      button(choose('Exit Lux', '退出拉克丝'), () => { closePanel(); send('quit') }, {wide:true, danger:true})
    }
    updateLabel()
    requestAnimationFrame(() => { if (!panel.hidden) { placeUI(); refreshPointer('menu-render') } })
  }
  // All voiced lines follow the same rule: request speech only. The reply
  // bubble is opened later by applySpeech('speaking'), once the prepared audio
  // actually begins. Never show a preparation bubble or metadata note.
  function showVoice(line, face) { speakingLine = line; speechFace = face || 'reply'; send('speak', {text:line, face:speechFace}) }
  function speakLine(line, face = 'reply') { speakingLine = line; speechFace = face; send('speak', {text:line, face}) }
  function say(line, face = 'reply', extra = '') { speakingLine = line; speechFace = face; if(extra && extra!=='') speechNote(speech); send('speak', {text:line, face}) }

  // Gesture implementation: a threshold separates a poke from a drag. Pointer
  // capture keeps events flowing even while the window itself is moving.
  let drag = null
  // With OS mouse passthrough enabled, Electron forwards mousemove here.
  // Claim the pointer only while it is actually over the character or an
  // opened interactive bubble/menu; release it immediately everywhere else.
  window.addEventListener('mousemove', e => {
    lastPointer = {x:e.clientX, y:e.clientY}
    if (drag) { claimPointer(true, 'drag'); return }
    claimPointer(interactiveAt(e.clientX, e.clientY), 'hit-test')
  }, {passive:true})
  window.addEventListener('mouseleave', () => { lastPointer = null; claimPointer(false, 'window-leave') })
  window.addEventListener('blur', () => { claimPointer(false, 'window-blur') })
  window.addEventListener('focus', () => refreshPointer('window-focus'))
  window.addEventListener('resize', () => { placeUI(); refreshPointer('resize') })
  hit.addEventListener('pointerdown', e => {
    if (e.button !== 0) return
    e.preventDefault(); try { hit.setPointerCapture(e.pointerId) } catch {}
    drag = {id:e.pointerId, sx:e.screenX, sy:e.screenY, moved:false}
    claimPointer(true, 'drag-press')
  })
  hit.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return
    const dx = e.screenX - drag.sx, dy = e.screenY - drag.sy
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    if (!drag.moved) { drag.moved = true; stage.classList.add('moving'); hideBubble(); send('dragStart', {}) }
    send('dragMove', {dx, dy})
  })
  function endDrag(e) {
    if (!drag || drag.id !== e.pointerId) return
    const d = drag; drag = null
    try { hit.releasePointerCapture(e.pointerId) } catch {}
    lastPointer = {x:e.clientX, y:e.clientY}
    refreshPointer('drag-release')
    if (d.moved) { stage.classList.remove('moving'); send('dragEnd', {}); say(choose('Right here? A fine spot for a little light.', '放这里吗？很适合晒一晒光。'), 'smile') }
    else poke()
  }
  hit.addEventListener('pointerup', endDrag)
  hit.addEventListener('pointercancel', e => { if (drag && drag.id === e.pointerId) { drag = null; stage.classList.remove('moving'); send('dragEnd', {}); lastPointer = {x:e.clientX,y:e.clientY}; refreshPointer('drag-cancel') } })
  let pokes = []
  function poke() {
    const now = Date.now(); pokes = pokes.filter(x => now - x < 4500); pokes.push(now)
    if (pokes.length >= 4) { pokes = []; closePanel(); act(ACTIONS.find(a => a.cmd === 'angryR')); return }
    const rows = [['hello','Hello? Right-click if you want to choose something for me to do.','嗯？右键可以给我选点事情做。'], ['smile','That tickles. I was just counting the colours in my light.','好痒。我刚才正在数光里的颜色。'], ['listen',"I'm here. Your right-click menu has all my forms and actions.",'我在。右键菜单里有我的形态和动作。']]
    const r = rows[pokes.length % rows.length]
    say(choose(r[1], r[2]), r[0])
  }
  document.addEventListener('contextmenu', e => { e.preventDefault(); hideBubble(); openPanel(tab, {x:e.clientX, y:e.clientY}) })
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closePanel(); hideBubble(); send('stopSpeaking') } })
  $('#close').onclick = closePanel
  function submitChat(raw, source='panel') {
    const q=String(raw||'').trim(); if(!q)return false
    // This is now the same live composer used by the bubble and the menu.
    // Clear/hide immediately: no thinking/preparing speech bubble is allowed.
    chat.value=''; bubbleInput.value=''; closePanel(); if(source==='bubble')hideBubble()
    const low = q.toLowerCase()
    const aliases = [
      [/^(?:fire|火焰|火)$/i, () => send('form','Fire')], [/^(?:water|水流|水)$/i, () => send('form','Water')], [/^(?:light|光明)$/i, () => send('form','Light')],
      [/(?:angry|生气|愤怒)/i, () => act(ACTIONS.find(a => a.cmd === 'angryR'))], [/^(?:dance|跳舞|舞蹈)$/i, () => act(ACTIONS.find(a => a.cmd === 'Dance'))],
      [/^(?:laugh|大笑|笑一个|笑一笑)$/i, () => act(ACTIONS.find(a => a.cmd === 'Laugh'))], [/^(?:joke|讲个笑话|讲个玩笑|开玩笑)$/i, () => act(ACTIONS.find(a => a.cmd === 'Joke'))],
[/^(?:w|barrier|屏障|曲光屏障)$/i, () => act(ACTIONS[1])],
      [/^(?:q|binding|束缚)$/i, () => act(ACTIONS[0])], [/^(?:e|singularity|奇点)$/i, () => act(ACTIONS[2])], [/^(?:r|final spark|终极闪光)$/i, () => act(ACTIONS[3])],
      [/^(?:read|book|读书|看书|阅读)$/i, () => act({cmd:'read', face:'read', enLine:'Let me turn to the next page.', zhLine:'让我翻到下一页。', ms:0})],
      [/^(?:play|orb|玩光球|玩耍|玩)$/i, () => act(PASTIMES[0], 'pastime')], [/^(?:sleep|nap|打个盹|睡觉)$/i, () => act(PASTIMES[1], 'pastime')],
      [/^(?:idle|待机|休息|回到待机)$/i, () => act({cmd:'idle', face:'idle', enLine:'At ease.', zhLine:'待机。', ms:0})],
      [/^(?:hello|hi|你好|嗨|哈喽)[!！。.?？\s]*$/i, () => speakLine(zh ? '你好，我是拉克丝。今天想探索什么？' : 'Hello, I am Lux. What shall we explore today?', 'hello')],
      [/^(?:thanks|thank you|谢谢|感谢|谢谢你)[!！。.?？\s]*$/i, () => { const l = choose('We did it together. I am keeping that result.', '这是我们一同做到的。这个结果我会记住。'); say(l,'thanks') }]
    ]
    for (const [rx, fn] of aliases) if (rx.test(low)) { closePanel(); fn(); return }
    const thinkId = 'ui-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)
    send('personaAsk', {text:q, id:thinkId, source})
    return true
  }
  chatForm.addEventListener('submit', e => { e.preventDefault(); submitChat(chat.value,'panel') })
  bubbleForm.addEventListener('submit', e => { e.preventDefault(); submitChat(bubbleInput.value,'bubble') })
  bubbleInput.addEventListener('pointerdown', e => { e.stopPropagation() })
  window.luxUI.onEvent(event => {
    if (!event || !event.type) return
    if (event.type === 'layout') {
      characterLayout = event.layout || null; placeUI(); refreshPointer('native-layout'); return
    }
    if (event.type === 'state') {
      if (event.form) setForm(event.form)
      if (typeof event.clip === 'string') { clip = event.clip; stage.dataset.action = clip; if (/^Reading/i.test(clip)) sleeping = false; if (!panel.hidden && tab === 1) render() }
      if (event.speech) applySpeech(event.speech)
      if (event.model) { modelState = event.model; if (!panel.hidden && tab === 2) render() }
      if (typeof event.autonomy === 'boolean' && event.autonomy !== autonomyOn) { autonomyOn = event.autonomy; if (!panel.hidden && tab === 3) render() }
      if (typeof event.proactive === 'boolean' && event.proactive !== proactiveOn) { proactiveOn = event.proactive; if (!panel.hidden && tab === 3) render() }
      if (event.musicDance && (event.musicDance.enabled !== musicDanceOn || event.musicDance.active !== musicDanceActive)) { musicDanceOn = Boolean(event.musicDance.enabled); musicDanceActive = Boolean(event.musicDance.active); if (!panel.hidden && tab === 3) render() }
      if (event.graphSfx) {
        graphSfxOn = Boolean(event.graphSfx.enabled); graphSfxAvailable = Number(event.graphSfx.available) || 0
        if (!graphSfxOn) resetGraphSfx(); else if (!sfxEngine.preloaded) preloadGraphSfx()
        if (!panel.hidden && tab === 3) render()
      }
      if (event.line) { speakingLine = event.line }
      if (event.face) { speechFace=event.face; bubble.querySelector('img').src = portraitUrl(event.face) }
    } else if (event.type === 'sfx-play') { void playGraphSfx(event) }
    else if (event.type === 'sfx-stop') stopGraphSfx(event.serial)
    else if (event.type === 'sfx-reset') resetGraphSfx()
    else if (event.type === 'persona-error') { showBubble('', 'concern'); speakingLine = ''; showBubble(choose('I lost my train of thought. Please try again in a moment.', '我刚刚走神了，请稍后再试一次。'), 'concern', '') }
    else if (event.type === 'anger-trigger') { hideBubble(); bubble.querySelector('img').src=portraitUrl('spark') }
    else if (event.type === 'hide-bubble') hideBubble()
    else if (event.type === 'menu') openPanel(Number.isInteger(event.tab) ? event.tab : 1)
  })
  accent(); updateFormIdentity(); updateLabel(); placeUI(); send('ready')
})()

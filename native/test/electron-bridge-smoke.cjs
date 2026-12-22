// Reproducible smoke test for the native Electron bridge. Launches the real
// production desktop/main.cjs with a Node IPC channel, waits for the native
// D3D12/DXR ready line, optionally switches form/clip/action, then quits cleanly.
const {spawn} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..', '..')
const electron = process.env.LUX_ELECTRON_PATH || path.join(root, 'runtime', 'electron-45.5.0', 'electron.exe')
const out = process.env.LUX_BRIDGE_LOG || path.join(root, 'native', 'evidence', 'runtime', 'electron-bridge-messages.jsonl')
const metrics = process.env.LUX_BRIDGE_METRICS || path.join(root, 'native', 'evidence', 'runtime', 'electron-native-window.json')
const switchForm = process.env.LUX_BRIDGE_SWITCH_FORM || ''
const switchClip = process.env.LUX_BRIDGE_SWITCH_CLIP || ''
const holdMs = Number(process.env.LUX_BRIDGE_HOLD_MS || 4200)
const env = {...process.env, LUX_PARENT: 'dsh', LUX_FORM: process.env.LUX_FORM || 'Light', LUX_NATIVE_METRICS: metrics,
  LUX_NATIVE_SIZE: process.env.LUX_NATIVE_SIZE || '384', LUX_NATIVE_X: process.env.LUX_NATIVE_X || '260', LUX_NATIVE_Y: process.env.LUX_NATIVE_Y || '160',
  LUX_NATIVE_VFX: process.env.LUX_NATIVE_VFX || 'mounted', LUX_NATIVE_DEBUG: '1'}
env.LUX_NO_SPEECH_WARM='1';env.LUX_NO_TRAY='1'
delete env.ELECTRON_RUN_AS_NODE
fs.mkdirSync(path.dirname(out), {recursive: true})
fs.writeFileSync(out, '')
const log = line => fs.appendFileSync(out, line + '\n')
const p = spawn(electron, ['--user-data-dir=' + path.join(root, 'native', 'build', 'electron-evidence-profile'), path.join(root, 'desktop', 'main.cjs')], {env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true})
let msgCount = 0, ready = false, exitCode = null, finished = false
const finalize = code => {
  if (finished) return
  finished = true; exitCode = code
  console.log(JSON.stringify({kind: 'electron-bridge-smoke', ready, messages: msgCount, exitCode: code, log: out, metrics}))
  setTimeout(() => process.exit(code === 0 && ready ? 0 : 1), 150)
}
p.stdout.on('data', d => log('[stdout] ' + String(d).trim()))
p.stderr.on('data', d => log('[stderr] ' + String(d).trim()))
p.on('message', m => {
  msgCount++; log(JSON.stringify(m))
  if (m?.kind === 'ready') {
    ready = true
    setTimeout(() => { if (switchForm) { log(JSON.stringify({sent: 'form', value: switchForm})); p.send({kind: 'form', value: switchForm}) } }, 1800)
    setTimeout(() => { if (switchClip) { log(JSON.stringify({sent: 'clip', value: switchClip})); p.send({kind: 'clip', value: switchClip}) } }, 2400)
    setTimeout(() => { log(JSON.stringify({sent: 'quit'})); p.send({kind: 'quit'}) }, holdMs)
  }
})
p.on('exit', (code, signal) => { log(JSON.stringify({electronExit: code, signal})); finalize(code ?? 1) })
setTimeout(() => { if (!finished) { log('TIMEOUT'); try { p.kill() } catch {} ; finalize(2) } }, Math.max(holdMs + 6000, 12000)).unref()

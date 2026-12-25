// Elementalist Lux v0.2.0 downloader edition (R46 runtime).
// This entry stays small so DSH can install the plugin quickly. On activation
// it obtains the verified full runtime, then hands the same Cordis context to
// the real host.js from that runtime.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describeStatus, getPaths, prepareRuntime, readStatus } from './installer.js'

export const name = 'elementalistLux'
export const inject = ['webServer', 'commands', 'agentDefaultModel', 'llm']

function okay(text) {
  return { kind: 'success', text }
}

export function apply(ctx) {
  const paths = getPaths()
  let disposed = false
  let running = null
  let runtimeApplied = false
  let activeController = null
  let retryTimer = null

  async function boot() {
    if (disposed || running || runtimeApplied) return
    const controller = new AbortController()
    activeController = controller
    const current = (async () => {
      try {
        const result = await prepareRuntime({ paths, signal: controller.signal })
        if (disposed) return
        const hostUrl = pathToFileURL(join(result.runtimeDir, 'lib', 'host.js')).href
        const runtime = await import(hostUrl)
        if (disposed) return
        runtimeApplied = true
        await runtime.apply(ctx)
      } catch (error) {
        if (disposed || error?.name === 'AbortError') return
        if (error?.code === 'INSTALLER_BUSY') {
          if (!disposed && !retryTimer) {
            retryTimer = setTimeout(() => { retryTimer = null; void boot() }, 5000)
            retryTimer.unref?.()
          }
          return
        }
        console.error(`[dsh-elementalist-lux] runtime installation failed: ${error?.stack || error}`)
      }
    })()
    running = current
    try {
      await current
    } finally {
      if (running === current) running = null
      if (activeController === controller) activeController = null
    }
  }

  // The status command is available while the large first-run download is in
  // progress. The real runtime registers its own `/lux` command after loading.
  ctx.effect(() => ctx.commands.register({
    name: 'lux-install',
    recordInput: false,
    description: 'Elementalist Lux 运行时下载器：查看进度，或输入 /lux-install retry 重试',
    input: { hint: '[retry]' },
    handler: async ({ rawInput = '' } = {}) => {
      const argument = String(rawInput).trim().toLowerCase()
      if (argument === 'retry' || argument === '重试') {
        if (runtimeApplied) return okay('Elementalist Lux 运行时已安装，无需重试。')
        if (running) return okay(`下载器正在运行。\n${describeStatus(readStatus(paths))}`)
        if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
        void boot()
        return okay('已重新启动 Elementalist Lux 运行时下载。\n稍等片刻再输入 /lux-install 查看进度。')
      }
      return okay(describeStatus(readStatus(paths)))
    },
  }), 'Lux installer status')

  ctx.effect(() => {
    void boot()
    return () => {
      disposed = true
      activeController?.abort()
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
    }
  }, 'Lux runtime bootstrap')
}

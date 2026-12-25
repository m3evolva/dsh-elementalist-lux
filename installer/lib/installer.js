// First-run downloader for the full Elementalist Lux runtime.
// The npm installer only carries this code. The runtime and third-party assets
// stay in the public GitHub Release; nothing is downloaded until the plugin is
// activated by DeepSeek Harness.

import { createHash, randomUUID } from 'node:crypto'
import { appendFileSync, closeSync, createReadStream, createWriteStream, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs'
import { open as openFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { setTimeout as delay } from 'node:timers/promises'

export const RELEASE = 'v0.2.0'
export const PACKAGE_VERSION = '0.2.0'
export const REPOSITORY = 'm3evolva/dsh-elementalist-lux'
export const RELEASE_BASE_URL = `https://github.com/${REPOSITORY}/releases/download/${RELEASE}`

export const ARCHIVE_NAME = 'dsh-elementalist-lux-v0.2.0-Windows-x64.zip'
export const ARCHIVE_BYTES = 3368713069
export const ARCHIVE_SHA256 = '88da51d1a2c273eef6447e7bd302dad668612deda24c8ecf8f3951587c4e3110'
export const RUNTIME_ROOT_NAME = 'dsh-elementalist-lux'
export const RUNTIME_FILES = 2193
export const RUNTIME_BYTES = 3935954089
export const PARTS = Object.freeze([
  {
    name: `${ARCHIVE_NAME}.part-001`,
    bytes: 1610612736,
    sha256: '5c94261edffc174aec3ad9111e60786a3b032bde743c75648cd4e4efd922c45e',
  },
  {
    name: `${ARCHIVE_NAME}.part-002`,
    bytes: 1610612736,
    sha256: '2dc3df637c9590236b89e3c659476df2ae83ba8b1d9166e71bca868b050212dd',
  },
  {
    name: `${ARCHIVE_NAME}.part-003`,
    bytes: 147487597,
    sha256: 'b715386ed26bc17443c414e6cae9767f8c66eeae657f938c32966acd36b19b15',
  },
])
export const TOTAL_DOWNLOAD_BYTES = PARTS.reduce((sum, part) => sum + part.bytes, 0)
const MAX_ATTEMPTS = 8
const USER_AGENT = `dsh-elementalist-lux-installer/${PACKAGE_VERSION}`

export class InstallerBusyError extends Error {
  constructor(pid) {
    super(`另一个 Elementalist Lux 安装进程正在运行（PID ${pid}）。`)
    this.name = 'InstallerBusyError'
    this.code = 'INSTALLER_BUSY'
    this.pid = pid
  }
}

/** All paths used by the downloader. The root is configurable for isolated tests. */
export function getPaths(root) {
  const base = root || process.env.LUX_INSTALL_ROOT || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'elementalist-lux')
  const downloadDir = join(base, 'downloads', RELEASE)
  const versionDir = join(base, 'installations', RELEASE)
  return {
    base,
    downloadsRoot: join(base, 'downloads'),
    downloadDir,
    archivePath: join(downloadDir, ARCHIVE_NAME),
    installationsDir: join(base, 'installations'),
    versionDir,
    runtimeDir: join(versionDir, RUNTIME_ROOT_NAME),
    markerPath: join(versionDir, '.install-complete.json'),
    statusPath: join(base, 'installer-status.json'),
    logPath: join(base, 'installer.log'),
    lockPath: join(base, 'installer.lock'),
  }
}

function abortError() {
  const error = new Error('Elementalist Lux runtime installation was cancelled.')
  error.name = 'AbortError'
  return error
}

function errorText(error) {
  if (!error) return '未知错误'
  const messages = []
  if (error.message) messages.push(error.message)
  const cause = error.cause
  if (cause?.code && !messages.some((part) => part.includes(cause.code))) messages.push(`[${cause.code}]`)
  if (cause?.message && cause.message !== error.message) messages.push(cause.message)
  return messages.join(' ') || String(error)
}

function describeBytes(value) {
  if (!Number.isFinite(value)) return '0 MB'
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}

export function readStatus(paths) {
  try {
    return JSON.parse(readFileSync(paths.statusPath, 'utf8'))
  } catch {
    return null
  }
}

export function describeStatus(status) {
  if (!status) return 'Elementalist Lux 下载器：尚无安装记录。请稍等片刻再输入 /lux-install。'
  const percent = Number.isFinite(status.percent) ? `${status.percent.toFixed(1)}%` : '—'
  const lines = [`Elementalist Lux 运行时：${status.message || status.phase}（${percent}）`]
  if (status.phase === 'downloading' && status.currentAsset) {
    lines.push(`当前文件：${status.currentAsset}  ${describeBytes(status.assetBytes)} / ${describeBytes(status.assetTotalBytes)}`)
  }
  if (status.phase === 'downloading' || status.phase === 'verifying' || status.phase === 'reassembling' || status.phase === 'extracting' || status.phase === 'starting') {
    lines.push(`总进度：${describeBytes(status.downloadedBytes || 0)} / ${describeBytes(status.totalBytes || TOTAL_DOWNLOAD_BYTES)}`)
    lines.push(`首次安装需下载约 ${(TOTAL_DOWNLOAD_BYTES / 1e9).toFixed(2)} GB；完成后会自动校验、解压并加载拉克丝。可稍后再次输入 /lux-install 查看。`)
  }
  if (status.phase === 'ready') {
    lines.push(`运行时目录：${status.installDir}`)
    lines.push('已安装并自动加载。输入 /lux desktop 或 /lux status 使用。')
  }
  if (status.phase === 'error') {
    lines.push(`上次错误：${status.error || status.message}`)
    lines.push(`日志：${status.logPath}`)
    lines.push('可输入 /lux-install retry 从断点重试。')
  }
  if (status.phase === 'paused') lines.push('可输入 /lux-install retry 继续下载。')
  return lines.join('\n')
}

function createReporter(paths, listener) {
  let status = {
    release: RELEASE,
    phase: 'starting',
    message: '准备下载 Elementalist Lux 运行时…',
    percent: 0,
    downloadedBytes: 0,
    totalBytes: TOTAL_DOWNLOAD_BYTES,
    updatedAt: new Date().toISOString(),
  }
  let lastWrite = 0
  let lastProgress = 0
  function persist() {
    try {
      mkdirSync(dirname(paths.statusPath), { recursive: true })
      writeFileSync(paths.statusPath, `${JSON.stringify(status, null, 2)}\n`, 'utf8')
    } catch {
      // A status-write failure must never break the download itself.
    }
    try {
      listener?.(status)
    } catch {
      // The plugin is allowed to use a simple observer; observer errors are irrelevant.
    }
  }
  return {
    get status() { return status },
    update(patch) {
      status = { ...status, ...patch, updatedAt: new Date().toISOString() }
      const now = Date.now()
      const important = patch.phase !== undefined || patch.message !== undefined || patch.error !== undefined || patch.currentAsset !== undefined || now - lastProgress > 450 || now - lastWrite < 0
      if (important) {
        lastWrite = now
        lastProgress = now
        persist()
      }
    },
    progress(patch) {
      status = { ...status, ...patch, updatedAt: new Date().toISOString() }
      const now = Date.now()
      if (now - lastProgress > 450) {
        lastProgress = now
        lastWrite = now
        persist()
      }
    },
    log(message) {
      try {
        mkdirSync(dirname(paths.logPath), { recursive: true })
        appendFileSync(paths.logPath, `[${new Date().toISOString()}] ${message}\n`, 'utf8')
      } catch {
        // Logging is best effort.
      }
      console.log(`[dsh-elementalist-lux] ${message}`)
    },
    flush() { persist() },
  }
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

function acquireLock(paths) {
  mkdirSync(paths.base, { recursive: true })
  const token = randomUUID()
  const record = JSON.stringify({ pid: process.pid, token, startedAt: new Date().toISOString() })
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const fd = openSync(paths.lockPath, 'wx')
      try { writeSync(fd, record) } finally { closeSync(fd) }
      return () => {
        try {
          const current = JSON.parse(readFileSync(paths.lockPath, 'utf8'))
          if (current.token === token) unlinkSync(paths.lockPath)
        } catch { /* already released or removed */ }
      }
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      let holder = null
      try { holder = JSON.parse(readFileSync(paths.lockPath, 'utf8')) } catch { /* lock is still being written */ }
      if (holder?.pid && pidAlive(holder.pid)) throw new InstallerBusyError(holder.pid)
      let old = false
      if (!holder) {
        try { old = Date.now() - statSync(paths.lockPath).mtimeMs > 30000 } catch { old = true }
      }
      if (holder || old) {
        try { unlinkSync(paths.lockPath) } catch { /* another process may have removed it */ }
      } else {
        throw new InstallerBusyError(0)
      }
    }
  }
  throw new InstallerBusyError(0)
}

/** True only when the completion marker and the essential runtime files are present. */
export function isRuntimeReady(paths) {
  try {
    const marker = JSON.parse(readFileSync(paths.markerPath, 'utf8'))
    return marker.release === RELEASE
      && marker.archiveSha256 === ARCHIVE_SHA256
      && existsSync(join(paths.runtimeDir, 'lib', 'host.js'))
      && existsSync(join(paths.runtimeDir, 'package.json'))
      && existsSync(join(paths.runtimeDir, 'desktop', 'main.cjs'))
  } catch {
    return false
  }
}

async function hashFile(path, signal, onProgress) {
  const hash = createHash('sha256')
  let bytes = 0
  let last = 0
  for await (const chunk of createReadStream(path, { highWaterMark: 1024 * 1024 })) {
    if (signal?.aborted) throw abortError()
    hash.update(chunk)
    bytes += chunk.length
    const now = Date.now()
    if (onProgress && now - last > 750) {
      last = now
      onProgress(bytes)
    }
  }
  onProgress?.(bytes)
  return { sha256: hash.digest('hex'), bytes }
}

function isLoopbackAsset(url) {
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]'
  } catch {
    return false
  }
}

let cachedSystemProxy

// curl.exe reads proxy environment variables itself. On Windows, when no
// environment proxy is set, also honor the per-user system proxy (the same one
// the browser uses). This matters for large downloads from GitHub Releases.
function getSystemProxyUrl() {
  if (cachedSystemProxy !== undefined) return cachedSystemProxy
  cachedSystemProxy = null
  if (process.env.LUX_INSTALL_DIRECT === '1') return null
  if (['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy'].some((name) => process.env[name])) return null
  try {
    const reg = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe')
    if (!existsSync(reg)) return null
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
    const enabledOut = execFileSync(reg, ['query', key, '/v', 'ProxyEnable'], { encoding: 'utf8', windowsHide: true, timeout: 5000 })
    const enabled = /REG_DWORD\s+0x([0-9a-f]+)/i.exec(enabledOut)
    if (!enabled || Number.parseInt(enabled[1], 16) !== 1) return null
    const serverOut = execFileSync(reg, ['query', key, '/v', 'ProxyServer'], { encoding: 'utf8', windowsHide: true, timeout: 5000 })
    const raw = /ProxyServer\s+REG_SZ\s+(.+)/i.exec(serverOut)?.[1]?.trim()
    if (!raw) return null
    let value = raw
    if (raw.includes('=')) {
      const entries = new Map()
      for (const item of raw.split(';')) {
        const at = item.indexOf('=')
        if (at > 0) entries.set(item.slice(0, at).trim().toLowerCase(), item.slice(at + 1).trim())
      }
      value = entries.get('https') || entries.get('http') || ''
    }
    if (!value) return null
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `http://${value}`
    cachedSystemProxy = value
  } catch {
    cachedSystemProxy = null
  }
  return cachedSystemProxy
}

async function downloadPart(part, index, options) {
  const { paths, reporter, signal, baseUrl, beforeBytes, maxAttempts = MAX_ATTEMPTS } = options
  const destination = join(paths.downloadDir, part.name)
  const url = `${baseUrl.replace(/\/$/, '')}/${part.name}`
  const curl = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe')
  if (!existsSync(curl)) throw new Error(`找不到 Windows 自带的下载工具：${curl}`)
  const proxy = isLoopbackAsset(url) ? null : getSystemProxyUrl()
  const setProgress = (bytes, message) => {
    const safeBytes = Math.max(0, Math.min(bytes, part.bytes))
    const downloadedBytes = beforeBytes + safeBytes
    reporter.progress({
      phase: 'downloading',
      message,
      currentAsset: part.name,
      assetIndex: index + 1,
      assetCount: PARTS.length,
      assetBytes: safeBytes,
      assetTotalBytes: part.bytes,
      downloadedBytes,
      totalBytes: TOTAL_DOWNLOAD_BYTES,
      percent: Math.max(0, Math.min(99.9, downloadedBytes / TOTAL_DOWNLOAD_BYTES * 100)),
    })
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      let existing = 0
      if (existsSync(destination)) {
        existing = statSync(destination).size
        if (existing > part.bytes) {
          rmSync(destination, { force: true })
          existing = 0
        }
        if (existing === part.bytes) {
          reporter.update({ phase: 'verifying', message: `正在校验已下载的 ${part.name}…`, currentAsset: part.name, assetIndex: index + 1, assetBytes: existing, assetTotalBytes: part.bytes, assetProvider: baseUrl })
          const cached = await hashFile(destination, signal)
          if (cached.sha256 === part.sha256) {
            reporter.log(`Using already verified ${part.name}`)
            setProgress(part.bytes, `${part.name} 已通过 SHA-256 校验。`)
            return
          }
          reporter.log(`Cached ${part.name} failed SHA-256 verification; downloading again`)
          rmSync(destination, { force: true })
          existing = 0
        }
      }

      const progressMessage = existing > 0 ? `正在续传 ${part.name}…` : `正在下载 ${part.name}…`
      setProgress(existing, progressMessage)
      if (attempt === 1) reporter.log(`Downloading ${part.name} (${part.bytes} bytes)${proxy ? ' via Windows system proxy' : ''}`)
      else reporter.log(`Retry ${attempt}/${maxAttempts}: ${part.name}`)

      const args = ['--location', '--fail', '--silent', '--show-error', '--connect-timeout', '30', '--output', destination]
      if (existing > 0) args.push('--continue-at', '-')
      if (proxy) args.push('--proxy', proxy)
      args.push(url)

      await new Promise((resolve, reject) => {
        let child
        try {
          child = spawn(curl, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], ...(signal ? { signal } : {}) })
        } catch (error) {
          reject(error)
          return
        }
        let stderr = ''
        let settled = false
        const timer = setInterval(() => {
          try {
            const size = existsSync(destination) ? statSync(destination).size : 0
            setProgress(size, progressMessage)
          } catch { /* the file may be between create and stat */ }
        }, 500)
        timer.unref?.()
        const finish = (error) => {
          if (settled) return
          settled = true
          clearInterval(timer)
          if (error) reject(error)
          else resolve()
        }
        child.stderr.setEncoding('utf8')
        child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-8000) })
        child.once('error', (error) => finish(error))
        child.once('close', (code, childSignal) => {
          const size = existsSync(destination) ? statSync(destination).size : 0
          if (code === 0) {
            setProgress(size, progressMessage)
            finish()
            return
          }
          const detail = stderr.trim().slice(-2000) || '无错误输出'
          const error = new Error(`curl 退出码 ${code}${childSignal ? `（${childSignal}）` : ''}：${detail}`)
          error.curlExit = code
          finish(error)
        })
      })

      const size = existsSync(destination) ? statSync(destination).size : 0
      setProgress(size, progressMessage)
      reporter.update({ phase: 'verifying', message: `正在校验 ${part.name} 的 SHA-256…`, currentAsset: part.name, assetIndex: index + 1, assetBytes: Math.min(size, part.bytes), assetTotalBytes: part.bytes, assetProvider: baseUrl })
      if (size !== part.bytes) throw new Error(`下载不完整：期望 ${part.bytes} 字节，实际收到 ${size} 字节。`)
      const checked = await hashFile(destination, signal, (bytes) => {
        reporter.progress({ message: `正在校验 ${part.name}：${Math.floor(bytes / part.bytes * 100)}%` })
      })
      if (checked.sha256 !== part.sha256) {
        rmSync(destination, { force: true })
        throw new Error('SHA-256 校验失败，已丢弃损坏的分卷。')
      }
      reporter.log(`Verified ${part.name} (${part.bytes} bytes)`)
      setProgress(part.bytes, `${part.name} 已通过 SHA-256 校验。`)
      return
    } catch (error) {
      if (signal?.aborted || error?.name === 'AbortError') throw abortError()
      if (error?.curlExit === 33) {
        // HTTP range not satisfiable: a damaged/stale resume file must be dropped.
        try { rmSync(destination, { force: true }) } catch { /* best effort */ }
      }
      const message = errorText(error)
      reporter.log(`${part.name} attempt ${attempt}/${maxAttempts} failed: ${message}`)
      if (attempt >= maxAttempts) throw new Error(`下载 ${part.name} 失败：${message}`)
      reporter.update({ phase: 'downloading', message: `${part.name} 下载中断，正在重试（${attempt}/${maxAttempts}）…`, currentAsset: part.name, assetIndex: index + 1 })
      try {
        await delay(Math.min(30000, 1500 * 2 ** (attempt - 1)), undefined, signal ? { signal } : undefined)
      } catch (delayError) {
        if (delayError?.name === 'AbortError') throw abortError()
        throw delayError
      }
    }
  }
}
async function ensureArchive(paths, reporter, signal) {
  const zipPath = paths.archivePath
  mkdirSync(paths.downloadDir, { recursive: true })
  if (existsSync(zipPath)) {
    const size = statSync(zipPath).size
    if (size === ARCHIVE_BYTES) {
      reporter.update({ phase: 'verifying', message: '正在核验已合并的完整 ZIP 的 SHA-256…', currentAsset: null })
      reporter.log('Checking existing complete ZIP archive')
      const existing = await hashFile(zipPath, signal, (bytes) => {
        reporter.progress({ message: `正在核验完整 ZIP：${Math.floor(bytes / ARCHIVE_BYTES * 100)}%` })
      })
      if (existing.sha256 === ARCHIVE_SHA256) {
        reporter.log('Reusing verified ZIP archive')
        for (const part of PARTS) { try { unlinkSync(join(paths.downloadDir, part.name)) } catch { /* already removed */ } }
        return zipPath
      }
      reporter.log(`Existing ZIP ${zipPath} failed SHA-256 verification; removing it`)
      rmSync(zipPath, { force: true })
    } else {
      reporter.log(`Removing incomplete ZIP archive (${size} bytes)`)
      rmSync(zipPath, { force: true })
    }
  }

  const temporary = `${zipPath}.assembling`
  rmSync(temporary, { force: true })
  reporter.update({ phase: 'reassembling', message: `正在合并 ${PARTS.length} 个已校验的下载分卷…`, percent: 100 })
  reporter.log(`Reassembling ${PARTS.length} verified parts into the full ZIP`)
  let handle = null
  let written = 0
  try {
    handle = await openFile(temporary, 'w')
    for (const [index, part] of PARTS.entries()) {
      reporter.update({ phase: 'reassembling', message: `正在合并分卷 ${index + 1}/${PARTS.length}…`, currentAsset: part.name })
      for await (const chunk of createReadStream(join(paths.downloadDir, part.name), { highWaterMark: 1024 * 1024 })) {
        if (signal?.aborted) throw abortError()
        if (written + chunk.length > ARCHIVE_BYTES) throw new Error('分卷总长度超过预期的完整 ZIP 大小。')
        await handle.write(chunk)
        written += chunk.length
      }
    }
    await handle.sync()
    await handle.close()
    handle = null
  } catch (error) {
    if (handle) await handle.close().catch(() => {})
    rmSync(temporary, { force: true })
    throw error
  }

  if (written !== ARCHIVE_BYTES) {
    rmSync(temporary, { force: true })
    throw new Error(`合并后的 ZIP 大小不符：期望 ${ARCHIVE_BYTES} 字节，实际 ${written} 字节。`)
  }
  reporter.update({ phase: 'verifying', message: '正在校验合并后的完整 ZIP 的 SHA-256…', currentAsset: null })
  const result = await hashFile(temporary, signal, (bytes) => {
    reporter.progress({ message: `正在校验完整 ZIP：${Math.floor(bytes / ARCHIVE_BYTES * 100)}%` })
  })
  if (result.sha256 !== ARCHIVE_SHA256) {
    rmSync(temporary, { force: true })
    throw new Error('完整 ZIP 的 SHA-256 校验失败，已删除合并文件。')
  }
  renameSync(temporary, zipPath)
  reporter.log(`Verified full archive: ${zipPath}`)
  for (const part of PARTS) { try { unlinkSync(join(paths.downloadDir, part.name)) } catch { /* already removed */ } }
  return zipPath
}

function extractZip(zipPath, destination, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return }
    const systemRoot = process.env.SystemRoot || 'C:\\Windows'
    const tar = join(systemRoot, 'System32', 'tar.exe')
    if (!existsSync(tar)) { reject(new Error(`找不到 Windows 自带的解压工具：${tar}`)); return }
    let child
    try {
      child = spawn(tar, ['-xf', zipPath, '-C', destination], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], signal })
    } catch (error) {
      reject(error)
      return
    }
    let stderr = ''
    let settled = false
    const finish = (error) => {
      if (settled) return
      settled = true
      if (error) reject(error)
      else resolve()
    }
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-8000) })
    child.once('error', finish)
    child.once('close', (code) => {
      if (code === 0) finish()
      else finish(new Error(`tar.exe 解压失败（退出码 ${code}）：${stderr.trim().slice(-2000) || '无错误输出'}`))
    })
  })
}

function measureTree(root) {
  let files = 0
  let bytes = 0
  const stack = [root]
  while (stack.length) {
    const dir = stack.pop()
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name)
      if (entry.isDirectory()) stack.push(file)
      else if (entry.isFile()) {
        files += 1
        bytes += statSync(file).size
      } else {
        throw new Error(`解压目录中出现不支持的文件类型：${file}`)
      }
    }
  }
  return { files, bytes }
}

function cleanupStaleStaging(paths) {
  try {
    for (const name of readdirSync(paths.installationsDir)) {
      if (name.startsWith(`.staging-${RELEASE}-`)) {
        try { rmSync(join(paths.installationsDir, name), { recursive: true, force: true }) } catch { /* best effort */ }
      }
    }
  } catch { /* installations directory does not exist yet */ }
}

async function extractAndActivate(paths, zipPath, reporter, signal) {
  mkdirSync(paths.installationsDir, { recursive: true })
  cleanupStaleStaging(paths)
  const staging = join(paths.installationsDir, `.staging-${RELEASE}-${process.pid}-${Date.now()}`)
  mkdirSync(staging, { recursive: true })
  reporter.update({ phase: 'extracting', message: `正在解压完整运行时（约 ${(RUNTIME_BYTES / 1e9).toFixed(2)} GB，可能需要几分钟）…`, percent: 100, currentAsset: null })
  reporter.log(`Extracting ${zipPath} -> ${staging}`)
  try {
    await extractZip(zipPath, staging, signal)
    const stagedRuntime = join(staging, RUNTIME_ROOT_NAME)
    if (!existsSync(join(stagedRuntime, 'package.json')) || !existsSync(join(stagedRuntime, 'lib', 'host.js'))) {
      throw new Error('解压结果中缺少 dsh-elementalist-lux/lib/host.js；ZIP 内容不符合预期。')
    }
    reporter.update({ phase: 'verifying', message: '正在核对解压后的文件数量和总大小…', percent: 100 })
    const measured = measureTree(stagedRuntime)
    if (measured.files !== RUNTIME_FILES || measured.bytes !== RUNTIME_BYTES) {
      throw new Error(`解压文件校验失败：期望 ${RUNTIME_FILES} 个文件 / ${RUNTIME_BYTES} 字节，实际 ${measured.files} 个文件 / ${measured.bytes} 字节。`)
    }
    const marker = {
      release: RELEASE,
      packageVersion: PACKAGE_VERSION,
      archiveSha256: ARCHIVE_SHA256,
      archiveBytes: ARCHIVE_BYTES,
      files: measured.files,
      bytes: measured.bytes,
      installedAt: new Date().toISOString(),
    }
    writeFileSync(join(staging, '.install-complete.json'), `${JSON.stringify(marker, null, 2)}\n`, 'utf8')

    if (existsSync(paths.versionDir)) {
      reporter.log(`Replacing previous invalid runtime at ${paths.versionDir}`)
      const old = join(paths.installationsDir, `.old-${RELEASE}-${process.pid}-${Date.now()}`)
      try {
        renameSync(paths.versionDir, old)
        rmSync(old, { recursive: true, force: true })
      } catch {
        rmSync(paths.versionDir, { recursive: true, force: true })
      }
    }
    renameSync(staging, paths.versionDir)
    reporter.log(`Runtime ready at ${paths.runtimeDir}`)
    reporter.update({
      phase: 'ready',
      message: '运行时安装完成，正在启动 Elementalist Lux…',
      percent: 100,
      downloadedBytes: ARCHIVE_BYTES,
      totalBytes: TOTAL_DOWNLOAD_BYTES,
      currentAsset: null,
      installDir: paths.runtimeDir,
      installedAt: marker.installedAt,
    })
    try { rmSync(paths.downloadDir, { recursive: true, force: true }) } catch { /* best effort disk cleanup */ }
    return paths.runtimeDir
  } catch (error) {
    try { rmSync(staging, { recursive: true, force: true }) } catch { /* best effort */ }
    throw error
  }
}

/**
 * Ensure the full runtime is present and return it. Safe to call on every
 * activation: a verified installation is reused without touching the network.
 * A part downloaded in an earlier activation is resumed (HTTP Range) and
 * verified before it is reused.
 *
 * @param {object} [options]
 * @param {string} [options.root] test override for the install root
 * @param {AbortSignal} [options.signal]
 * @param {string} [options.assetBaseUrl] release download base URL override
 * @param {boolean} [options.force] reinstall even when a marker exists
 * @param {(status: object) => void} [options.onStatus]
 */
export async function prepareRuntime(options = {}) {
  const paths = options.paths || getPaths(options.root)
  const signal = options.signal
  const reporter = createReporter(paths, options.onStatus)
  const baseUrl = options.assetBaseUrl || process.env.LUX_INSTALL_ASSET_BASE_URL || RELEASE_BASE_URL

  if (!options.force && isRuntimeReady(paths)) {
    const marker = JSON.parse(readFileSync(paths.markerPath, 'utf8'))
    reporter.update({ phase: 'ready', message: '运行时已安装，正在加载 Elementalist Lux…', percent: 100, downloadedBytes: ARCHIVE_BYTES, totalBytes: TOTAL_DOWNLOAD_BYTES, installDir: paths.runtimeDir, installedAt: marker.installedAt })
    return { runtimeDir: paths.runtimeDir, paths, reused: true, reporter }
  }
  if (signal?.aborted) throw abortError()

  mkdirSync(paths.base, { recursive: true })
  reporter.update({ phase: 'starting', message: '准备下载 Elementalist Lux 运行时…', percent: 0, downloadedBytes: 0, totalBytes: TOTAL_DOWNLOAD_BYTES, installDir: paths.runtimeDir, logPath: paths.logPath, downloadDir: paths.downloadDir })
  const releaseLock = acquireLock(paths)
  try {
    reporter.log(`Installing Elementalist Lux ${RELEASE} runtime from ${baseUrl}`)
    mkdirSync(paths.downloadDir, { recursive: true })
    cleanupStaleStaging(paths)
    let completed = 0
    for (const [index, part] of PARTS.entries()) {
      await downloadPart(part, index, { paths, reporter, signal, baseUrl, beforeBytes: completed, maxAttempts: options.maxAttempts })
      completed += part.bytes
    }
    const zipPath = await ensureArchive(paths, reporter, signal)
    reporter.update({ phase: 'verifying', message: `${PARTS.length} 个分卷及完整 ZIP 均已通过 SHA-256 校验。`, percent: 100, currentAsset: null })
    const runtimeDir = await extractAndActivate(paths, zipPath, reporter, signal)
    return { runtimeDir, paths, reused: false, reporter }
  } catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') {
      reporter.update({ phase: 'paused', message: '下载已暂停；重新启用插件或输入 /lux-install retry 可继续。' })
      throw abortError()
    }
    const message = errorText(error)
    reporter.update({ phase: 'error', message: `安装失败：${message}`, error: message, logPath: paths.logPath })
    reporter.log(`Install failed: ${error?.stack || message}`)
    throw error
  } finally {
    releaseLock()
  }
}

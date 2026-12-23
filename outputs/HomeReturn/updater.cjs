'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawn } = require('node:child_process')

const DEFAULT_REPO = 'LancePerdue23/Lookout'
const CHECK_INTERVAL_MS = 6 * 3600 * 1000

function parseVersion(raw) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(String(raw || '').trim())
  if (!m) return null
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: m[4] || ''
  }
}

function compareVersions(a, b) {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  if (!pa || !pb) return 0
  for (const k of ['major', 'minor', 'patch']) {
    if (pa[k] !== pb[k]) return pa[k] > pb[k] ? 1 : -1
  }
  if (pa.pre === pb.pre) return 0
  if (!pa.pre) return 1
  if (!pb.pre) return -1
  return pa.pre > pb.pre ? 1 : -1
}

function allowedDownloadUrl(url, repo) {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:') return false
    if (u.hostname === 'github.com') return u.pathname.toLowerCase().startsWith('/' + repo.toLowerCase() + '/releases/download/')
    return u.hostname === 'objects.githubusercontent.com' || u.hostname === 'release-assets.githubusercontent.com'
  } catch {
    return false
  }
}

function selectReleaseAsset(release, repo) {
  const assets = Array.isArray(release?.assets) ? release.assets : []
  const installer = assets.find(a =>
    typeof a?.name === 'string' &&
    /^Lookout-Setup-\d+\.\d+\.\d+.*\.exe$/i.test(a.name) &&
    allowedDownloadUrl(a.browser_download_url, repo)
  )
  const checksums = assets.find(a =>
    a?.name === 'SHA256SUMS.txt' &&
    allowedDownloadUrl(a.browser_download_url, repo)
  )
  return { installer: installer || null, checksums: checksums || null }
}

function parseChecksum(text, filename) {
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^([a-f0-9]{64})\s+\*?(.+)$/i.exec(line.trim())
    if (m && m[2].trim().toLowerCase() === filename.toLowerCase()) return m[1].toLowerCase()
  }
  return null
}

function sanitizeNotes(body) {
  return String(body || '')
    .replace(/\r\n/g, '\n')
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim()
    .slice(0, 420)
}

function detectInstallDir() {
  const exe = process.env.LOOKOUT_APP_EXE || path.resolve(__dirname, '..', 'Lookout.exe')
  if (fs.existsSync(exe)) return path.dirname(exe)
  return null
}

function create({
  version,
  repo = process.env.LOOKOUT_UPDATE_REPO || DEFAULT_REPO,
  fetchImpl = globalThis.fetch,
  spawnImpl = spawn,
  installDir = detectInstallDir(),
  onExit = () => setTimeout(() => process.exit(0), 600)
} = {}) {
  let checking = null
  let installing = false
  let info = {
    current: version,
    status: 'idle',
    available: false,
    latest: null,
    url: `https://github.com/${repo}/releases/latest`,
    notes: '',
    assetName: null,
    assetUrl: null,
    assetSize: 0,
    checksumUrl: null,
    percent: 0,
    error: '',
    checkedAt: 0
  }

  function state() {
    return {
      current: info.current,
      status: info.status,
      available: info.available,
      latest: info.latest,
      url: info.url,
      notes: info.notes,
      assetName: info.assetName,
      assetSize: info.assetSize,
      canInstall: Boolean(info.available && info.assetUrl),
      percent: info.percent,
      error: info.error,
      checkedAt: info.checkedAt
    }
  }

  async function check({ force = false } = {}) {
    if (installing) return state()
    if (!force && info.checkedAt && Date.now() - info.checkedAt < CHECK_INTERVAL_MS) return state()
    if (checking) return checking

    info.status = 'checking'
    info.error = ''
    checking = (async () => {
      try {
        const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
          headers: {
            'Accept': 'application/vnd.github+json',
            'User-Agent': `Lookout/${version}`
          },
          signal: AbortSignal.timeout(8000)
        })
        if (res.status === 404) {
          info = { ...info, status: 'up-to-date', available: false, latest: version, error: '', checkedAt: Date.now() }
          return state()
        }
        if (!res.ok) throw new Error(`GitHub returned ${res.status}`)
        const release = await res.json()
        const tag = String(release.tag_name || release.name || '').trim()
        const latest = tag.replace(/^v/i, '')
        const parsed = parseVersion(latest)
        if (!parsed) throw new Error('Release tag did not include a version.')
        const available = compareVersions(latest, version) > 0
        const { installer, checksums } = selectReleaseAsset(release, repo)
        info = {
          ...info,
          status: available ? 'available' : 'up-to-date',
          available,
          latest,
          url: typeof release.html_url === 'string' && release.html_url.startsWith('https://github.com/')
            ? release.html_url
            : `https://github.com/${repo}/releases/latest`,
          notes: sanitizeNotes(release.body),
          assetName: installer?.name || null,
          assetUrl: installer?.browser_download_url || null,
          assetSize: Number(installer?.size) || 0,
          checksumUrl: checksums?.browser_download_url || null,
          percent: 0,
          error: '',
          checkedAt: Date.now()
        }
      } catch (e) {
        info = {
          ...info,
          status: info.available ? 'available' : 'error',
          error: force ? 'Could not check for updates. Check your internet connection.' : '',
          checkedAt: force ? 0 : Date.now() - CHECK_INTERVAL_MS + 600000
        }
      } finally {
        checking = null
      }
      return state()
    })()

    return checking
  }

  async function downloadFile(url, destPath, expectedSize) {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': `Lookout/${version}` },
      signal: AbortSignal.timeout(180000)
    })
    if (!res.ok) throw new Error(`Download failed (${res.status}).`)
    const total = Number(res.headers.get('content-length')) || expectedSize || 0
    const hash = crypto.createHash('sha256')
    fs.mkdirSync(path.dirname(destPath), { recursive: true })
    const out = fs.createWriteStream(destPath)
    let received = 0
    try {
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader()
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          const buf = Buffer.from(value)
          hash.update(buf)
          received += buf.length
          if (!out.write(buf)) await new Promise(r => out.once('drain', r))
          if (total > 0) info.percent = Math.min(99, Math.round((received / total) * 100))
        }
      } else {
        const buf = Buffer.from(await res.arrayBuffer())
        hash.update(buf)
        out.write(buf)
        info.percent = 99
      }
      await new Promise((resolve, reject) => {
        out.once('error', reject)
        out.end(resolve)
      })
      return hash.digest('hex')
    } catch (e) {
      out.destroy()
      try { fs.unlinkSync(destPath) } catch {}
      throw e
    }
  }

  async function install() {
    if (installing) return { message: 'Update is already in progress.' }
    if (!info.available || !info.assetUrl || !info.assetName) {
      await check({ force: true })
    }
    if (!info.available || !info.assetUrl || !info.assetName) {
      throw new Error('No downloadable Windows update is available right now.')
    }

    installing = true
    info.status = 'downloading'
    info.percent = 1
    info.error = ''

    const safeName = path.basename(info.assetName)
    const updateDir = path.join(os.tmpdir(), 'LookoutUpdate')
    const installerPath = path.join(updateDir, safeName)

    ;(async () => {
      try {
        const actualSha = await downloadFile(info.assetUrl, installerPath, info.assetSize)
        if (info.checksumUrl) {
          info.status = 'verifying'
          const sumRes = await fetchImpl(info.checksumUrl, {
            headers: { 'User-Agent': `Lookout/${version}` },
            signal: AbortSignal.timeout(15000)
          })
          if (sumRes.ok) {
            const expected = parseChecksum(await sumRes.text(), safeName)
            if (expected && expected !== actualSha) {
              try { fs.unlinkSync(installerPath) } catch {}
              throw new Error('Update download failed verification. Please try again.')
            }
          }
        }

        const localPrograms = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs').toLowerCase() : ''
        const isPerUser = Boolean(installDir && localPrograms && installDir.toLowerCase().startsWith(localPrograms))
        const setupArgs = [
          ...(isPerUser ? ['/CURRENTUSER'] : []),
          '/SILENT',
          '/CLOSEAPPLICATIONS',
          '/NORESTART',
          '/RELAUNCH=1',
          ...(isPerUser && installDir ? [`/DIR=${installDir}`] : [])
        ]

        if (isPerUser) {
          info.status = 'installing'
          info.percent = 100
          const child = spawnImpl(installerPath, setupArgs, {
            detached: true,
            stdio: 'ignore',
            windowsHide: false
          })
          child.unref?.()
          onExit()
        } else {
          // Use Lookout.exe's native ShellExecute helper so Windows UAC opens cleanly in the foreground.
          // Do not exit prematurely: the installer's PrepareToInstall stops Lookout once UAC is approved.
          const launcher = installDir ? path.join(installDir, 'Lookout.exe') : ''
          if (launcher && fs.existsSync(launcher)) {
            const helper = spawnImpl(launcher, ['--run-installer', installerPath, ...setupArgs], {
              stdio: 'ignore',
              windowsHide: true
            })
            const code = await new Promise((resolve, reject) => {
              helper.once('error', reject)
              helper.once('exit', c => resolve(c ?? 1))
            })
            if (code === 2) {
              installing = false
              info.status = 'available'
              info.percent = 0
              info.error = 'Update cancelled.'
              return
            }
            if (code !== 0) throw new Error('Could not launch the update installer.')
          } else {
            const child = spawnImpl(installerPath, setupArgs, {
              detached: true,
              stdio: 'ignore',
              windowsHide: false
            })
            child.unref?.()
          }
          info.status = 'installing'
          info.percent = 100
          onExit()
        }
      } catch (e) {
        installing = false
        info.status = 'error'
        info.error = e.message || 'Could not install the update.'
        info.percent = 0
      }
    })()

    return { message: `Downloading Lookout v${info.latest}…` }
  }

  return { check, install, state }
}

module.exports = { create, parseVersion, compareVersions, selectReleaseAsset, parseChecksum, sanitizeNotes }

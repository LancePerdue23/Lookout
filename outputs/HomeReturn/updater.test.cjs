'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const updater = require('./updater.cjs')

test('compareVersions handles semver ordering and v-prefixes', () => {
  assert.equal(updater.compareVersions('1.0.0', '1.0.0'), 0)
  assert.equal(updater.compareVersions('v1.0.1', '1.0.0'), 1)
  assert.equal(updater.compareVersions('1.10.0', '1.2.0'), 1)
  assert.equal(updater.compareVersions('1.0.0', '1.0.1'), -1)
  assert.equal(updater.compareVersions('1.0.0', '1.0.0-beta.1'), 1)
  assert.equal(updater.compareVersions('2.0.0', '1.9.9'), 1)
})

test('selectReleaseAsset picks Lookout installer and SHA256SUMS only from trusted GitHub hosts', () => {
  const repo = 'LancePerdue23/Lookout'
  const release = {
    assets: [
      { name: 'Lookout-1.1.0-win-x64-portable.zip', browser_download_url: `https://github.com/${repo}/releases/download/v1.1.0/Lookout-1.1.0-win-x64-portable.zip` },
      { name: 'Lookout-Setup-1.1.0.exe', browser_download_url: `https://github.com/${repo}/releases/download/v1.1.0/Lookout-Setup-1.1.0.exe`, size: 46000000 },
      { name: 'SHA256SUMS.txt', browser_download_url: `https://github.com/${repo}/releases/download/v1.1.0/SHA256SUMS.txt` }
    ]
  }
  const picked = updater.selectReleaseAsset(release, repo)
  assert.equal(picked.installer?.name, 'Lookout-Setup-1.1.0.exe')
  assert.equal(picked.checksums?.name, 'SHA256SUMS.txt')

  const untrusted = updater.selectReleaseAsset({
    assets: [{ name: 'Lookout-Setup-1.1.0.exe', browser_download_url: 'https://evil.example/Lookout-Setup-1.1.0.exe' }]
  }, repo)
  assert.equal(untrusted.installer, null)
})

test('updater detects newer release, verifies SHA-256, and launches silent in-place upgrade', async () => {
  const repo = 'LancePerdue23/Lookout'
  const fakeBinary = Buffer.from('MZ-fake-lookout-installer-1.1.0')
  const sha = crypto.createHash('sha256').update(fakeBinary).digest('hex')
  const installerUrl = `https://github.com/${repo}/releases/download/v1.1.0/Lookout-Setup-1.1.0.exe`
  const sumUrl = `https://github.com/${repo}/releases/download/v1.1.0/SHA256SUMS.txt`

  const fetchImpl = async url => {
    if (url.endsWith('/releases/latest')) {
      return new Response(JSON.stringify({
        tag_name: 'v1.1.0',
        html_url: `https://github.com/${repo}/releases/tag/v1.1.0`,
        body: '## Highlights\n- Faster updates',
        assets: [
          { name: 'Lookout-Setup-1.1.0.exe', browser_download_url: installerUrl, size: fakeBinary.length },
          { name: 'SHA256SUMS.txt', browser_download_url: sumUrl }
        ]
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (url === installerUrl) return new Response(fakeBinary, { status: 200 })
    if (url === sumUrl) return new Response(`${sha}  Lookout-Setup-1.1.0.exe\n`, { status: 200 })
    return new Response('', { status: 404 })
  }

  let launched = null
  let exited = false
  const localInstall = `${process.env.LOCALAPPDATA}\\Programs\\Lookout`
  const u = updater.create({
    version: '1.0.0',
    repo,
    fetchImpl,
    installDir: localInstall,
    spawnImpl: (file, args) => { launched = { file, args }; return { unref() {} } },
    onExit: () => { exited = true }
  })

  const state = await u.check({ force: true })
  assert.equal(state.available, true)
  assert.equal(state.latest, '1.1.0')
  assert.equal(state.canInstall, true)

  await u.install()
  for (let i = 0; i < 40 && !exited; i++) await new Promise(r => setTimeout(r, 25))
  assert.equal(exited, true)
  assert.ok(launched)
  assert.ok(launched.file.endsWith('Lookout-Setup-1.1.0.exe'))
  assert.ok(launched.args.includes('/SILENT'))
  assert.ok(launched.args.includes('/RELAUNCH=1'))
  assert.ok(launched.args.includes('/CURRENTUSER'))
  try { fs.unlinkSync(launched.file) } catch {}
})

test('updater rejects mismatched SHA-256 without launching installer', async () => {
  const repo = 'LancePerdue23/Lookout'
  const installerUrl = `https://github.com/${repo}/releases/download/v1.2.0/Lookout-Setup-1.2.0.exe`
  const sumUrl = `https://github.com/${repo}/releases/download/v1.2.0/SHA256SUMS.txt`
  const fetchImpl = async url => {
    if (url.endsWith('/releases/latest')) {
      return new Response(JSON.stringify({
        tag_name: 'v1.2.0',
        html_url: `https://github.com/${repo}/releases/tag/v1.2.0`,
        assets: [
          { name: 'Lookout-Setup-1.2.0.exe', browser_download_url: installerUrl, size: 12 },
          { name: 'SHA256SUMS.txt', browser_download_url: sumUrl }
        ]
      }), { status: 200 })
    }
    if (url === installerUrl) return new Response(Buffer.from('corrupted-bin'), { status: 200 })
    if (url === sumUrl) return new Response(`${'0'.repeat(64)}  Lookout-Setup-1.2.0.exe\n`, { status: 200 })
    return new Response('', { status: 404 })
  }

  let launched = false
  const u = updater.create({
    version: '1.0.0',
    repo,
    fetchImpl,
    installDir: `${process.env.LOCALAPPDATA}\\Programs\\Lookout`,
    spawnImpl: () => { launched = true; return { unref() {} } },
    onExit: () => {}
  })
  await u.check({ force: true })
  await u.install()
  for (let i = 0; i < 40 && u.state().status !== 'error'; i++) await new Promise(r => setTimeout(r, 25))
  assert.equal(launched, false)
  assert.equal(u.state().status, 'error')
  assert.match(u.state().error, /verification/i)
})

test('updater handles elevated Program Files install via Lookout.exe and stays alive if UAC is cancelled', async t => {
  const os = require('node:os')
  const path = require('node:path')
  const { EventEmitter } = require('node:events')
  const fakeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lookout-pf-'))
  fs.writeFileSync(path.join(fakeDir, 'Lookout.exe'), '')
  t.after(() => fs.rmSync(fakeDir, { recursive: true, force: true }))

  const repo = 'LancePerdue23/Lookout'
  const fakeBinary = Buffer.from('MZ-fake-lookout-installer-1.0.2')
  const sha = crypto.createHash('sha256').update(fakeBinary).digest('hex')
  const installerUrl = `https://github.com/${repo}/releases/download/v1.0.2/Lookout-Setup-1.0.2.exe`
  const sumUrl = `https://github.com/${repo}/releases/download/v1.0.2/SHA256SUMS.txt`
  const fetchImpl = async url => {
    if (url.endsWith('/releases/latest')) {
      return new Response(JSON.stringify({
        tag_name: 'v1.0.2',
        html_url: `https://github.com/${repo}/releases/tag/v1.0.2`,
        assets: [
          { name: 'Lookout-Setup-1.0.2.exe', browser_download_url: installerUrl, size: fakeBinary.length },
          { name: 'SHA256SUMS.txt', browser_download_url: sumUrl }
        ]
      }), { status: 200 })
    }
    if (url === installerUrl) return new Response(fakeBinary, { status: 200 })
    if (url === sumUrl) return new Response(`${sha}  Lookout-Setup-1.0.2.exe\n`, { status: 200 })
    return new Response('', { status: 404 })
  }

  let exited = false
  let spawnCall = null
  const u = updater.create({
    version: '1.0.1',
    repo,
    fetchImpl,
    installDir: fakeDir,
    spawnImpl: (file, args) => {
      spawnCall = { file, args }
      const ev = new EventEmitter()
      setTimeout(() => ev.emit('exit', 2), 10) // Simulate UAC cancel
      return ev
    },
    onExit: () => { exited = true }
  })

  await u.check({ force: true })
  await u.install()
  for (let i = 0; i < 40 && u.state().error !== 'Update cancelled.'; i++) await new Promise(r => setTimeout(r, 20))
  assert.equal(exited, false)
  assert.equal(u.state().status, 'available')
  assert.equal(u.state().error, 'Update cancelled.')
  assert.equal(spawnCall.file, path.join(fakeDir, 'Lookout.exe'))
  assert.equal(spawnCall.args[0], '--run-installer')
  assert.ok(!spawnCall.args.some(a => a.startsWith('/DIR=')))
  try { fs.unlinkSync(spawnCall.args[1]) } catch {}
})

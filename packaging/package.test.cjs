'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync, spawn } = require('node:child_process')
const { setTimeout: delay } = require('node:timers/promises')

const repoRoot = path.resolve(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
const version = pkg.version
const releaseDir = path.join(repoRoot, 'dist-release')
const stageDir = path.join(__dirname, 'stage', 'Lookout')
const installerPath = path.join(releaseDir, `Lookout-Setup-${version}.exe`)
const portableZip = path.join(releaseDir, `Lookout-${version}-win-x64-portable.zip`)
const sumsPath = path.join(releaseDir, 'SHA256SUMS.txt')

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex')
}

function walkFiles(dir) {
  const results = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) results.push(...walkFiles(full))
    else results.push(full)
  }
  return results
}

test('Release artifacts exist, match SHA256SUMS, and exclude test/dev/personal files', () => {
  assert.ok(fs.existsSync(installerPath), `Missing installer: ${installerPath}`)
  assert.ok(fs.existsSync(portableZip), `Missing portable zip: ${portableZip}`)
  assert.ok(fs.existsSync(sumsPath), `Missing checksum file: ${sumsPath}`)

  const installerSize = fs.statSync(installerPath).size
  const zipSize = fs.statSync(portableZip).size
  assert.ok(installerSize > 20 * 1024 * 1024, `Installer unexpectedly small: ${installerSize}`)
  assert.ok(zipSize > 20 * 1024 * 1024, `Portable zip unexpectedly small: ${zipSize}`)

  const sums = new Map(
    fs.readFileSync(sumsPath, 'utf8')
      .trim()
      .split(/\r?\n/)
      .map(line => {
        const [hash, name] = line.trim().split(/\s+/)
        return [name, hash]
      })
  )
  assert.equal(sums.get(path.basename(installerPath)), sha256(installerPath))
  assert.equal(sums.get(path.basename(portableZip)), sha256(portableZip))

  // Inspect staged app directory for leaks and personal backgrounds
  const appFiles = walkFiles(path.join(stageDir, 'app')).map(f => path.relative(stageDir, f))
  for (const rel of appFiles) {
    assert.ok(!/\.test\.cjs$/i.test(rel), `Test file leaked into package: ${rel}`)
    assert.ok(!/mockups/i.test(rel), `Mockup leaked into package: ${rel}`)
    assert.ok(!/\.(dpapi|pem)$/i.test(rel), `Secret file leaked into package: ${rel}`)
    assert.ok(!/launcher\.json|continue\.json|weather\.json|phone\.json/i.test(rel), `Personal file leaked: ${rel}`)
    assert.ok(!/(^|[\\/])(Orange|Dust)\.jpg$/i.test(rel), `Personal wallpaper leaked into package: ${rel}`)
  }
})

test('Installer performs isolated install, self-contained runtime check, upgrade, and clean uninstall', { timeout: 120000 }, async t => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'lookout-pkg-test-'))
  const installDir = path.join(sandbox, 'Lookout')
  const fakeLocalAppData = path.join(sandbox, 'LocalAppData')
  fs.mkdirSync(fakeLocalAppData, { recursive: true })
  const uninstaller = path.join(installDir, 'unins000.exe')

  t.after(() => {
    try {
      if (fs.existsSync(uninstaller)) {
        execFileSync(uninstaller, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { timeout: 60000 })
      }
    } catch {}
    fs.rmSync(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
  })

  // 1. Fresh silent per-user install in isolated directory (never touches live port 50690)
  execFileSync(installerPath, [
    '/CURRENTUSER',
    '/VERYSILENT',
    '/SUPPRESSMSGBOXES',
    '/NORESTART',
    '/NOICONS',
    '/SKIPSTOP=1',
    `/DIR=${installDir}`
  ], { timeout: 90000 })

  const installedExe = path.join(installDir, 'Lookout.exe')
  const installedNode = path.join(installDir, 'runtime', 'node.exe')
  const installedApp = path.join(installDir, 'app')
  assert.ok(fs.existsSync(installedExe), 'Lookout.exe not installed')
  assert.ok(fs.existsSync(installedNode), 'Bundled node.exe not installed')
  assert.ok(fs.existsSync(uninstaller), 'Uninstaller not created')
  assert.ok(fs.existsSync(path.join(installDir, 'README.txt')), 'README.txt not installed')
  assert.ok(fs.existsSync(path.join(installDir, 'THIRD-PARTY-NOTICES.txt')), 'THIRD-PARTY-NOTICES.txt not installed')
  assert.ok(fs.existsSync(path.join(installedApp, 'doom', 'doom.wasm')), 'doom.wasm not installed')

  const versionJson = JSON.parse(fs.readFileSync(path.join(installedApp, 'version.json'), 'utf8'))
  assert.equal(versionJson.version, version)

  // Verify PE FileVersion embedded in Lookout.exe
  const peVersion = execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    `(Get-Item -LiteralPath '${installedExe.replace(/'/g, "''")}').VersionInfo.FileVersion`
  ], { encoding: 'utf8' }).trim()
  assert.equal(peVersion, `${version.split('-')[0]}.0`)

  // 2. Verify every required dependency & FFmpeg resolves purely from installed directory
  const cleanEnv = { ...process.env, LOCALAPPDATA: fakeLocalAppData, APPDATA: fakeLocalAppData }
  delete cleanEnv.NODE_PATH
  const resolved = execFileSync(installedNode, [
    '-e',
    `const mods = ['dns-packet','lgtv2','playwright-core','qrcode','selfsigned','ws','@ffmpeg-installer/win32-x64/ffmpeg.exe'];
     const paths = mods.map(m => require.resolve(m));
     console.log(JSON.stringify(paths));`
  ], { cwd: installedApp, env: cleanEnv, encoding: 'utf8' })
  const resolvedPaths = JSON.parse(resolved)
  for (const p of resolvedPaths) {
    assert.ok(p.toLowerCase().startsWith(installDir.toLowerCase()), `Module resolved outside installDir: ${p}`)
  }

  // 3. Verify offline phone TLS certificate generation works inside isolated profile
  execFileSync(installedNode, [
    '-e',
    `const path = require('node:path');
     const setup = require('./setup.cjs');
     setup.phoneCredentials(path.join(process.env.LOCALAPPDATA, 'SmartCastHomeReturn')).then(c => {
       require('node:tls').createSecureContext(c);
       process.exit(0);
     });`
  ], { cwd: installedApp, env: cleanEnv, timeout: 15000 })
  assert.ok(fs.existsSync(path.join(fakeLocalAppData, 'SmartCastHomeReturn', 'phone-cert.pem')))

  // 4. Verify installed Guest Mode (try.cjs) runs cleanly from bundled node.exe without writing data
  const guestAppData = path.join(sandbox, 'GuestLocalAppData')
  fs.mkdirSync(guestAppData, { recursive: true })
  const guestProc = spawn(installedNode, ['try.cjs'], {
    cwd: installedApp,
    env: { ...cleanEnv, LOCALAPPDATA: guestAppData, NO_OPEN: '1' },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  try {
    const guestUrl = await new Promise((resolve, reject) => {
      let out = ''
      const timer = setTimeout(() => reject(new Error('Guest mode timed out')), 10000)
      guestProc.stdout.on('data', chunk => {
        out += chunk.toString()
        const m = out.match(/http:\/\/127\.0\.0\.1:\d+\/try/)
        if (m) { clearTimeout(timer); resolve(m[0]) }
      })
      guestProc.once('exit', code => { clearTimeout(timer); reject(new Error(`Guest mode exited early: ${code}`)) })
    })
    const res = await fetch(guestUrl)
    assert.equal(res.status, 200)
    const html = await res.text()
    assert.match(html, /Lookout/)
    assert.deepEqual(fs.readdirSync(guestAppData), [])
  } finally {
    guestProc.kill()
  }

  // 5. Verify --stop --only-own exits 0 cleanly without touching any external instance
  execFileSync(installedExe, ['--stop', '--only-own'], { timeout: 10000 })

  // 6. Verify installed server.cjs boots on isolated loopback ports and reports version
  const serverCopyDir = path.join(sandbox, 'server-smoke')
  fs.cpSync(installedApp, serverCopyDir, { recursive: true })
  const serverFile = path.join(serverCopyDir, 'server.cjs')
  let src = fs.readFileSync(serverFile, 'utf8')
    .replaceAll('50690', '54690')
    .replaceAll('4176', '4476')
    .replaceAll('4177', '4477')
    .replaceAll('4178', '4478')
    .replace("if(process.platform==='win32'){", 'if(false){')
  fs.writeFileSync(serverFile, src)
  const serverProc = spawn(installedNode, ['server.cjs'], {
    cwd: serverCopyDir,
    env: {
      ...cleanEnv,
      LOOKOUT_APP_EXE: installedExe,
      LOOKOUT_NO_UPDATE_CHECK: '1',
      NODE_PATH: path.join(installDir, 'node_modules'),
      NO_OPEN: '1'
    },
    stdio: 'ignore'
  })
  try {
    let state = null
    for (let i = 0; i < 50; i++) {
      await delay(100)
      if (serverProc.exitCode !== null) throw new Error('Installed server exited early')
      const r = await fetch('http://127.0.0.1:54690/state').catch(() => null)
      if (r?.ok) { state = await r.json(); break }
    }
    assert.ok(state, 'Installed server did not respond on /state')
    assert.equal(state.version, version)
    assert.equal(state.stage, 0)
    assert.equal(state.canUninstall, true)
    assert.equal(state.update?.current, version)

    const layout = await (await fetch('http://127.0.0.1:54690/layout')).json()
    assert.deepEqual(layout.walls, ['Lookout', 'Moonrise', 'Midnight'])
    assert.equal(layout.wall, 'Lookout')

    const stats = await (await fetch('http://127.0.0.1:54690/preview/stats')).json()
    assert.ok(stats.tvName && stats.tvMode, 'Screen 7 stats missing TV identity fields')
    const previewHtml = await (await fetch('http://127.0.0.1:54690/preview')).text()
    assert.ok(!previewHtml.includes('D32h-G9'), 'Hardcoded TV model still present in screen 7')
  } finally {
    serverProc.kill()
  }

  // 7. Upgrade test: preserve user profile data across reinstall
  const sentinelFile = path.join(fakeLocalAppData, 'SmartCastHomeReturn', 'launcher.json')
  const sentinelContent = JSON.stringify({ apps: ['YouTube', 'Netflix'], wall: 'Orange', transparency: 90 })
  fs.writeFileSync(sentinelFile, sentinelContent)

  execFileSync(installerPath, [
    '/CURRENTUSER',
    '/VERYSILENT',
    '/SUPPRESSMSGBOXES',
    '/NORESTART',
    '/NOICONS',
    '/SKIPSTOP=1',
    `/DIR=${installDir}`
  ], { timeout: 90000 })
  assert.equal(fs.readFileSync(sentinelFile, 'utf8'), sentinelContent, 'Upgrade altered user settings!')
  assert.ok(fs.existsSync(installedExe), 'Lookout.exe missing after upgrade')

  // 8. Clean silent uninstall removes program files while preserving user data
  execFileSync(uninstaller, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { timeout: 60000 })
  for (let i = 0; i < 30 && fs.existsSync(installedExe); i++) await delay(200)
  assert.ok(!fs.existsSync(installedExe), 'Lookout.exe was not removed by uninstaller')
  assert.ok(!fs.existsSync(installedNode), 'Bundled node.exe was not removed by uninstaller')
  assert.equal(fs.readFileSync(sentinelFile, 'utf8'), sentinelContent, 'Silent uninstall removed user data!')
})

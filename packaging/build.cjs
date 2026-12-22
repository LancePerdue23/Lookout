'use strict'
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFileSync } = require('node:child_process')

const repoRoot = path.resolve(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
const version = pkg.version
if (!/^\d+\.\d+\.\d+/.test(version || '')) {
  throw new Error('package.json must define a semver version (e.g. 1.0.0)')
}

const homeReturnDir = path.join(repoRoot, 'outputs', 'HomeReturn')
const stageRoot = path.join(__dirname, 'stage')
const stageAppRoot = path.join(stageRoot, 'Lookout')
const stageAppDir = path.join(stageAppRoot, 'app')
const stageRuntimeDir = path.join(stageAppRoot, 'runtime')
const stageModulesDir = path.join(stageAppRoot, 'node_modules')
const releaseDir = path.join(repoRoot, 'dist-release')

// Explicit runtime allow-list: guarantees no tests, mockups, or personal data ever enter a package.
const APP_FILES = [
  'server.cjs',
  'setup.cjs',
  'signin.cjs',
  'vault.cjs',
  'gallery.cjs',
  'film.cjs',
  'waves.cjs',
  'waves-relay.cjs',
  'flow.cjs',
  'ais.cjs',
  'try.cjs',
  'tv-vizio.cjs',
  'tv-browser.cjs',
  'tv-assist.cjs',
  'pc.html',
  'tv.html',
  'phone.html',
  'waves.html',
  'ai.html',
  'sync.html',
  'try.html',
  'tvcheck.html',
  'Lookout.jpg',
  'Moonrise.jpg',
  'lookout.ico',
  'tray.ps1',
  'updater.cjs'
]

function findCsc() {
  const candidates = [
    path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
  ]
  const found = candidates.find(f => fs.existsSync(f))
  if (!found) throw new Error('Could not find .NET Framework csc.exe to build Lookout.exe')
  return found
}

function findIscc() {
  const candidates = [
    process.env.ISCC_PATH,
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Inno Setup 6', 'ISCC.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Inno Setup 6', 'ISCC.exe')
  ].filter(Boolean)
  const found = candidates.find(f => fs.existsSync(f))
  if (!found) throw new Error('Could not find Inno Setup compiler (ISCC.exe). Install JRSoftware.InnoSetup.')
  return found
}

function sha256(filePath) {
  const hash = crypto.createHash('sha256')
  hash.update(fs.readFileSync(filePath))
  return hash.digest('hex')
}

function copyClean(src, dst) {
  fs.cpSync(src, dst, {
    recursive: true,
    filter: source => {
      const base = path.basename(source)
      if (base === '.bin' || base === '.cache' || base === '.package-lock.json') return false
      return true
    }
  })
}

function writeInstalledReadme(target) {
  const text = `Lookout ${version}
===============

Open Lookout from the Start Menu or Desktop shortcut to connect your TV.

Quick start:
1. Make sure your TV and PC are on the same home Wi-Fi or Ethernet network.
2. Open Lookout. Your dashboard opens automatically at http://127.0.0.1:50690/.
3. Click Connect beside your TV and confirm the four-digit code.
4. Close the browser tab anytime — Lookout stays running quietly in the Windows system tray.

Guest Mode:
Choose "Try Lookout (Guest Mode)" from the Start Menu or "Try Lookout without pairing"
in the dashboard to explore without saving settings or pairing a TV.

Your settings:
TV pairing, custom wallpapers, and Watch history are stored under:
%LOCALAPPDATA%\\SmartCastHomeReturn

Upgrading Lookout preserves your settings automatically.
See THIRD-PARTY-NOTICES.txt for open-source license notices.
`
  fs.writeFileSync(target, text, 'utf8')
}

function buildLauncher(csc, outExe) {
  const asmInfo = path.join(stageRoot, 'AssemblyInfo.g.cs')
  const fourPart = version.split('-')[0] + '.0'
  fs.writeFileSync(asmInfo, `using System.Reflection;
[assembly: AssemblyTitle("Lookout")]
[assembly: AssemblyProduct("Lookout")]
[assembly: AssemblyDescription("Lookout TV launcher and controller")]
[assembly: AssemblyVersion("${fourPart}")]
[assembly: AssemblyFileVersion("${fourPart}")]
`, 'utf8')

  execFileSync(csc, [
    '/nologo',
    '/target:winexe',
    '/platform:x64',
    '/optimize+',
    `/win32icon:${path.join(homeReturnDir, 'lookout.ico')}`,
    '/r:System.dll',
    '/r:System.Windows.Forms.dll',
    `/out:${outExe}`,
    path.join(__dirname, 'LookoutLauncher.cs'),
    asmInfo
  ], { stdio: 'inherit' })
}

function main() {
  const skipInstaller = process.argv.includes('--stage-only')
  const majorNode = parseInt(process.versions.node.split('.')[0], 10)
  if (majorNode < 24) {
    throw new Error(`Node.js 24+ is required to package Lookout (found ${process.versions.node})`)
  }

  const csc = findCsc()
  const iscc = skipInstaller ? null : findIscc()

  console.log(`Packaging Lookout v${version} (Node ${process.versions.node})...`)

  // 1. Clean stage & release directories
  fs.rmSync(stageRoot, { recursive: true, force: true })
  fs.mkdirSync(stageAppDir, { recursive: true })
  fs.mkdirSync(stageRuntimeDir, { recursive: true })
  fs.mkdirSync(path.join(stageAppDir, 'doom'), { recursive: true })
  fs.mkdirSync(releaseDir, { recursive: true })

  // 2. Stage runtime application files
  for (const file of APP_FILES) {
    const src = path.join(homeReturnDir, file)
    if (!fs.existsSync(src)) throw new Error(`Missing required runtime file: ${src}`)
    fs.copyFileSync(src, path.join(stageAppDir, file))
  }
  fs.copyFileSync(
    path.join(homeReturnDir, 'doom', 'doom.wasm'),
    path.join(stageAppDir, 'doom', 'doom.wasm')
  )
  fs.writeFileSync(
    path.join(stageAppDir, 'version.json'),
    JSON.stringify({ version, node: process.versions.node, builtAt: new Date().toISOString() }, null, 2) + '\n',
    'utf8'
  )

  // 3. Stage package metadata, docs, and bundled Node.js runtime
  fs.writeFileSync(
    path.join(stageAppRoot, 'package.json'),
    JSON.stringify({ name: pkg.name, version, private: true }, null, 2) + '\n',
    'utf8'
  )
  writeInstalledReadme(path.join(stageAppRoot, 'README.txt'))
  fs.copyFileSync(
    path.join(__dirname, 'THIRD-PARTY-NOTICES.txt'),
    path.join(stageAppRoot, 'THIRD-PARTY-NOTICES.txt')
  )
  fs.copyFileSync(process.execPath, path.join(stageRuntimeDir, 'node.exe'))

  // 4. Stage production dependencies
  const srcModules = path.join(repoRoot, 'node_modules')
  if (!fs.existsSync(srcModules)) throw new Error('node_modules not found. Run npm ci first.')
  copyClean(srcModules, stageModulesDir)

  // Verify required modules and FFmpeg resolve cleanly inside staged directory
  const requiredModules = [...Object.keys(pkg.dependencies || {}), '@ffmpeg-installer/win32-x64/ffmpeg.exe']
  for (const mod of requiredModules) {
    require.resolve(mod, { paths: [stageAppDir] })
  }

  // 5. Compile native Lookout.exe launcher
  console.log('Compiling Lookout.exe launcher...')
  buildLauncher(csc, path.join(stageAppRoot, 'Lookout.exe'))

  if (skipInstaller) {
    console.log(`Staged build ready at ${stageAppRoot}`)
    return
  }

  // 6. Build Windows installer with Inno Setup
  const installerPath = path.join(releaseDir, `Lookout-Setup-${version}.exe`)
  if (fs.existsSync(installerPath)) fs.unlinkSync(installerPath)
  console.log('Compiling Windows installer (Inno Setup)...')
  execFileSync(iscc, [
    `/DAppVersion=${version}`,
    `/DStageDir=${stageAppRoot}`,
    `/DOutputDir=${releaseDir}`,
    `/DIconPath=${path.join(homeReturnDir, 'lookout.ico')}`,
    path.join(__dirname, 'Lookout.iss')
  ], { stdio: 'inherit' })

  // 7. Build portable ZIP archive
  const portableZip = path.join(releaseDir, `Lookout-${version}-win-x64-portable.zip`)
  if (fs.existsSync(portableZip)) fs.unlinkSync(portableZip)
  console.log('Creating portable ZIP archive...')
  execFileSync('tar.exe', ['-a', '-c', '-f', portableZip, '-C', stageRoot, 'Lookout'], { stdio: 'inherit' })

  // 8. Generate SHA256SUMS.txt
  const artifacts = [installerPath, portableZip]
  const lines = artifacts.map(file => `${sha256(file)}  ${path.basename(file)}`)
  fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), lines.join('\n') + '\n', 'utf8')

  console.log('\nRelease artifacts ready:')
  for (const file of artifacts) {
    const mb = (fs.statSync(file).size / (1024 * 1024)).toFixed(2)
    console.log(`  ${path.basename(file)}  (${mb} MB)`)
  }
  console.log(`  SHA256SUMS.txt`)
}

main()

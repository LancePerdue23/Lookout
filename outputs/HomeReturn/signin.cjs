const fs = require('node:fs')
const path = require('node:path')
const {execFile} = require('node:child_process')
const run = require('node:util').promisify(execFile)
const powershell = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
const networkFile = path.join(process.env.LOCALAPPDATA, 'SmartCastHomeReturn', 'network.json')
// Names of the networks this PC is on now
async function networks() {
 const {stdout} = await run(powershell, ['-NonInteractive','-NoProfile','-Command',
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-NetConnectionProfile -ErrorAction SilentlyContinue | ForEach-Object { $_.Name }'], {windowsHide:true,timeout:20000})
 return stdout.split(/\r?\n/).filter(n => n && n !== 'Identifying...')
}
// Sign-in starts only: true on the network saved when the option was turned on, false on another one.
// With no network yet (a router restarting after a power cut) it keeps waiting.
exports.atHome = async (list = networks, wait = 15000) => {
 let home
 try {home = JSON.parse(fs.readFileSync(networkFile, 'utf8')).name} catch {return true}
 for (let others = 0;;) {
  const now = await list().catch(() => [])
  if (now.includes(home)) return true
  // two readings in a row: Wi-Fi can come up after another adapter
  if (now.length ? ++others >= 2 : (others = 0)) return false
  await new Promise(done => setTimeout(done, wait))
 }
}
const name = 'Lookout TV controller.lnk'
const folder = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
const shortcut = path.join(folder, name)
function launcherExe() {
 const candidates = [process.env.LOOKOUT_APP_EXE, path.resolve(__dirname, '..', 'Lookout.exe')].filter(Boolean)
 return candidates.find(file => fs.existsSync(file)) || ''
}
exports.enabled = () => fs.existsSync(shortcut)
exports.set = async enabled => {
 if (process.platform !== 'win32' || typeof enabled !== 'boolean') throw Error('Windows sign-in setting unavailable.')
 if (enabled) {
  const [home] = await networks().catch(() => [])
  if (!home) throw Error('Connect to your home network first, then turn this on.')
  fs.mkdirSync(path.dirname(networkFile), {recursive:true})
  fs.writeFileSync(networkFile, JSON.stringify({name: home}))
 }
 const exe = launcherExe()
 const command = `
 $ErrorActionPreference='Stop'
 $shell=New-Object -ComObject WScript.Shell
 $link=$shell.CreateShortcut($env:LOOKOUT_LINK)
 $label='Lookout TV controller for '+$env:LOOKOUT_HOME
 if(Test-Path -LiteralPath $env:LOOKOUT_LINK){
   $owned = ($link.Description -eq $label) -or ($link.Description -like 'Lookout TV controller for *')
   if(-not $owned){throw 'Shortcut belongs to another application.'}
   if($env:LOOKOUT_MODE -eq 'off'){
     if($link.Description -ne $label){throw 'Shortcut belongs to another installation.'}
     Remove-Item -LiteralPath $env:LOOKOUT_LINK
     exit 0
   }
 }
 if($env:LOOKOUT_MODE -eq 'on'){
   if($env:LOOKOUT_EXE){
     $link.TargetPath=$env:LOOKOUT_EXE
     $link.WorkingDirectory=(Split-Path -Parent $env:LOOKOUT_EXE)
     $link.Arguments='--sign-in'
     $link.IconLocation=$env:LOOKOUT_EXE+',0'
     $link.WindowStyle=1
   }else{
     # conhost --headless: no console window, so nothing on the taskbar
     $link.TargetPath=[IO.Path]::GetFullPath($env:SystemRoot+'/System32/conhost.exe')
     $link.WorkingDirectory=$env:LOOKOUT_HOME
     $link.Arguments='--headless "'+$env:LOOKOUT_NODE+'" "'+(Join-Path $env:LOOKOUT_HOME 'server.cjs')+'" --sign-in'
     $link.WindowStyle=7
   }
   $link.Description=$label
   $link.Save()
 }
 `
 try {
  await run(powershell,
   ['-NonInteractive','-NoProfile','-Command',command],
   {windowsHide:true,timeout:10000,env:{...process.env,LOOKOUT_MODE:enabled?'on':'off',LOOKOUT_HOME:__dirname,LOOKOUT_NODE:process.execPath,LOOKOUT_EXE:exe,LOOKOUT_LINK:shortcut}})
 } catch {throw Error('Could not update the Lookout shortcut. Check your Windows Startup folder for another installation.')}
 if(exports.enabled()!==enabled)throw Error('Windows did not save the startup setting.')
}

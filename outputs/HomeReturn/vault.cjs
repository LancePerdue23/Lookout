const path=require('node:path'),fs=require('node:fs'),{spawnSync}=require('node:child_process')
const dir=path.join(process.env.LOCALAPPDATA,'SmartCastHomeReturn')
const file=path.join(dir,'pairing.dpapi')
function transform(input,mode){
 const script="$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $r=[Security.Cryptography.ProtectedData]::"+mode+"($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($r))"
 const ps=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
 const proc=spawnSync(ps,['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:10000,input:input.toString('base64'),encoding:'utf8'})
 if(proc.status!==0||!proc.stdout)throw Error('Windows protected storage unavailable')
 return Buffer.from(proc.stdout.trim(),'base64')
}
exports.load=()=>fs.existsSync(file)?JSON.parse(transform(fs.readFileSync(file),'Unprotect').toString()):null
exports.save=obj=>{
 const encrypted=transform(Buffer.from(JSON.stringify(obj)),'Protect')
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(file+'.tmp',encrypted)
 fs.renameSync(file+'.tmp',file)
}
exports.clear=()=>{for(const f of [file,file+'.tmp'])if(fs.existsSync(f))fs.unlinkSync(f)}

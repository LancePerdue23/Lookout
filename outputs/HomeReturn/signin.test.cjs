// node signin.test.cjs - which networks let the sign-in start continue
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict')
process.env.LOCALAPPDATA=fs.mkdtempSync(path.join(os.tmpdir(),'lookout-net-'))
const {atHome}=require('./signin.cjs'),dir=path.join(process.env.LOCALAPPDATA,'SmartCastHomeReturn')
const seq=(...steps)=>{let i=0;return async()=>{const s=steps[Math.min(i++,steps.length-1)];if(s==='fail')throw Error('x');return s}}
;(async()=>{
 assert.equal(await atHome(seq(['any']),1),true) // nothing saved: an older setup keeps starting
 fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,'network.json'),'{"name":"home"}')
 assert.equal(await atHome(seq(['home']),1),true)
 assert.equal(await atHome(seq(['VPN','home']),1),true)
 assert.equal(await atHome(seq(['cafe']),1),false)
 assert.equal(await atHome(seq([],'fail',[],[],['home']),1),true) // router still restarting
 assert.equal(await atHome(seq(['VPN'],['home']),1),true)
 assert.equal(await atHome(seq([],['cafe']),1),false)
 console.log('ok')
})().finally(()=>fs.rmSync(process.env.LOCALAPPDATA,{recursive:true,force:true}))

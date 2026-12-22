// Real PC controller in a temporary profile. Everything stays on loopback.
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {spawn}=require('node:child_process'),{once}=require('node:events')
const {setTimeout:delay}=require('node:timers/promises')
const {launchBrowser}=require('./waves.cjs')
const chrome=path.join(process.env.ProgramFiles||'','Google','Chrome','Application','chrome.exe')
test('A TV browser needs PC approval, remembers its session and hides native controls',{skip:!fs.existsSync(chrome),timeout:30000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lookout-browser-'))
 let child,br
 async function stop(){
  if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await exited}
 }
 t.after(async()=>{await br?.close();await stop();fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})})
 for(const f of fs.readdirSync(__dirname))if(/\.(cjs|html|jpg)$/.test(f))fs.copyFileSync(path.join(__dirname,f),path.join(dir,f))
 const file=path.join(dir,'server.cjs')
 let src=fs.readFileSync(file,'utf8').replaceAll('50690','53690').replaceAll('4176','4376').replaceAll('4177','4377').replaceAll('4178','4378')
 src=src.replaceAll("'0.0.0.0'","'127.0.0.1'").replace("next===address||next==='127.0.0.1'","false")
  .replace("if(process.platform==='win32'){","if(false){")
  .replace('function route(address){','function route(){return Promise.resolve("127.0.0.1")}\nfunction realRoute(address){')
 fs.writeFileSync(file,src)
 fs.appendFileSync(path.join(dir,'setup.cjs'),'\nmodule.exports.local=a=>a==="127.0.0.1"||a==="127.0.0.2";module.exports.interfaces=()=>[{address:"127.0.0.1"}]')
 fs.appendFileSync(path.join(dir,'tv-assist.cjs'),`
 module.exports.discover=async()=>[{ip:'127.0.0.2',connector:'samsung',name:'Samsung TV'}]
 module.exports.open=(brand,ip,url,report)=>{if(brand==='lg')report('manual');return ()=>{}}
 `)
 fs.appendFileSync(path.join(dir,'tv-vizio.cjs'),'\nmodule.exports.discover=async()=>[]')
 const url='http://127.0.0.1:53690',display='http://127.0.0.1:4376/'
 async function boot(){
  const env={...process.env,LOCALAPPDATA:dir,APPDATA:dir,NODE_PATH:path.resolve(__dirname,'../../node_modules'),NO_OPEN:'1'}
  child=spawn(process.execPath,['server.cjs'],{cwd:dir,env,stdio:['ignore','ignore','inherit']})
  for(let i=0;i<50;i++){
   await delay(100)
   if(child.exitCode!==null)throw Error('Controller exited')
   if(await fetch(url+'/state').then(r=>r.ok).catch(()=>false))return
  }
  throw Error('Controller did not start')
 }
 await boot()
 br=await launchBrowser()
 const pc=await br.newPage(),tv=await br.newPage(),errors=[]
 for(const p of [pc,tv]){
  p.setDefaultTimeout(5500)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort())
 }
 await pc.goto(url)
 const prefs=path.join(dir,'SmartCastHomeReturn')
 const files=()=>fs.existsSync(prefs)?fs.readdirSync(prefs):[]
 assert.deepEqual(files(),[])
 await pc.goto(url+'/try')
 const demo=pc.frameLocator('iframe')
 await demo.locator('#apps button[title=Watch]').click()
 assert.match(await demo.locator('#msg').textContent(),/stays closed/)
 await pc.click('#share')
 await pc.waitForSelector('#notice:has-text("http://")')
 const link=(await pc.textContent('#notice')).match(/http:\/\/[^ ]+/)[0]
 await tv.goto(link)
 assert.equal((await fetch(link)).status,410)
 const trialTV=tv.frameLocator('iframe')
 await trialTV.locator('#paper').click()
 await trialTV.locator('#picker').waitFor()
 await tv.keyboard.press('ArrowDown')
 await tv.keyboard.press('Enter')
 assert.equal(await tv.frames()[1].evaluate(()=>window.cfg.wall),'Moonrise')
 assert.equal(await tv.frames()[1].evaluate(()=>{try{return !!window.localStorage}catch{return false}}),false)
 assert.deepEqual(await tv.context().cookies(),[])
 await pc.click('#end')
 await tv.waitForSelector('#notice:has-text("Trial ended")',{timeout:9000})
 assert.deepEqual(files(),[])
 await pc.goto(url)
 await pc.click('.device:has-text("Samsung")')
 await pc.waitForSelector('#pairTitle:has-text("Allow")')
 await pc.click('#cancel')
 await pc.click('#manual summary')
 await pc.selectOption('#brand','lg')
 await pc.fill('#ip','127.0.0.2')
 await pc.click('#start')
 await pc.waitForSelector('#instructions:has-text("Automatic opening")')
 await pc.click('#cancel')
 assert.deepEqual(files(),[])
 await pc.click('#browser')
 await pc.waitForSelector('#instructions:has-text("4376")')
 await tv.goto(display)
 const pin=await tv.textContent('h1')
 assert.match(pin,/^\d{4}$/)
 assert.equal((await fetch(display+'ready')).status,403)
 await pc.fill('#pin',pin)
 await tv.waitForSelector('#apps button[title=Watch]')
 assert.equal(await tv.locator('#ports button').count(),0)
 assert.equal(await tv.locator('#apps button').count(),1)
 await pc.waitForSelector('#home')
 await pc.waitForSelector('#qr')
 assert(await pc.evaluate(()=>document.querySelector('#qr').naturalWidth>0))
 assert(await pc.isHidden('#launch'))
 assert(await pc.isHidden('#automatic'))
 assert.equal((await fetch(display)).status,403)
 assert.equal((await fetch(tv.url())).status,403)
 await tv.keyboard.press('ArrowDown')
 await tv.keyboard.press('ArrowUp')
 await tv.keyboard.press('Enter')
 await tv.waitForSelector('#picker')
 await tv.goto('about:blank')
 await stop();await boot()
 await tv.goto(display)
 await tv.waitForSelector('#apps button[title=Watch]')
 assert.deepEqual(errors,[])
})

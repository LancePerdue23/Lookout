const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const setup={...require('./setup.cjs'),...require('./tv-vizio.cjs')}
const {launchBrowser}=require('./waves.cjs')

test('Discovery accepts local SmartCast replies and ignores other services and ports',()=>{
 const name='_viziocast._tcp.local',data='Living Room.'+name
 const packet={type:'response',answers:[{type:'PTR',name,data}],additionals:[{type:'SRV',name:data,data:{port:7345}}]}
 const ip='192.168.1.20'
 assert.deepEqual(setup.television(packet,ip),{name:'Living Room',ip})
 assert.equal(setup.television(packet,'203.0.113.12'),undefined)
 packet.additionals[0].data.port=8009
 assert.equal(setup.television(packet,ip),undefined)
 assert.equal(setup.television({...packet,answers:[{type:'PTR',name:'_other._tcp.local',data}]},ip),undefined)
})

test('Fresh Windows profile creates and reuses a working phone certificate',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lookout-setup-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const first=await setup.phoneCredentials(dir)
 require('node:tls').createSecureContext(first)
 const next=await setup.phoneCredentials(dir)
 assert.equal(String(next.cert),String(first.cert))
 assert.equal(String(next.key),String(first.key))
})

const chrome=path.join(process.env.ProgramFiles||'','Google','Chrome','Application','chrome.exe')
test('Desktop pairs with one click and PIN, retries, opens TV once and restores dashboard',{skip:!fs.existsSync(chrome)},async t=>{
 const browser=await launchBrowser()
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:1280,height:800}})
 page.setDefaultTimeout(4500)
 const errors=[],calls=[]
 page.on('pageerror',e=>errors.push(e.message))
 const tv={ip:'192.168.1.20',name:'Living Room',connector:'vizio'}
 const second={ip:'192.168.1.21',name:'Office',connector:'vizio'}
 const selected=[]
 const state={stage:0,current:{},log:[],returns:0}
 const layout={apps:['Hulu'],library:['Hulu','Netflix'],walls:['Lookout','Moonrise','Midnight'],wall:'Lookout',transparency:90}
 let available=true
 await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url()).pathname
  if(url==='/')return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'pc.html'),'utf8').replace('TV_ADDRESS','')})
  if(url.startsWith('/preview/wall/'))return route.fulfill({path:path.join(__dirname,path.basename(url)+'.jpg')})
  if(req.method()==='POST')calls.push(url)
  const body=req.postDataJSON()
  let json={message:'OK'}
  switch(url){
   case '/state':json=state;break
   case '/layout':if(req.method()==='GET')json=layout;break
   case '/discover':json={tvs:available?[tv,second]:[]};break
   case '/start':selected.push(body);Object.assign(state,{stage:1,ip:body.ip,tvName:body.name});break
   case '/cancel':state.stage=0;break
   case '/pair':
    if(body.pin!==(state.ip===second.ip?'0123':'4567'))json={error:'Invalid PIN'}
    else Object.assign(state,{stage:2,current:{on:true,id:'4/17',input:'SMARTCAST'},enabled:true,saved:true,home:{}})
    break
   case '/launch':state.connected=state.loaded=true;break
   case '/signin':json={enabled:false};break
   case '/phone-link':json={url:'http://example.test/',qr:'data:image/gif;base64,R0lGODlhAQABAAAAACw='};break
  }
  return route.fulfill({json})
 })
 const shot=async name=>{if(process.env.LOOKOUT_SHOTS)await page.screenshot({path:path.join(process.env.LOOKOUT_SHOTS,name+'.png')})}
 await page.goto('http://localhost/')
 await page.waitForSelector('.device')
 await shot('first')
 assert.equal(await page.locator('.device').count(),2)
 await page.click('.device:has-text("Living Room")')
 await page.waitForSelector('#target:has-text("Living Room")')
 await page.click('#cancel')
 await page.click('.device:has-text("Office")')
 await page.waitForSelector('#target:has-text("Office")')
 assert.deepEqual(selected,[tv,second])
 await page.fill('#pin','4567')
 await page.waitForSelector('#problem:has-text("Code not accepted")')
 assert(!calls.includes('/launch'))
 await page.fill('#pin','0123')
 await page.waitForSelector('#home')
 await page.waitForSelector('#qr')
 await shot('paired')
 assert.equal(await page.textContent('#name'),'Office')
 assert.deepEqual(calls,['/discover','/start','/cancel','/discover','/start','/pair','/pair','/launch'])
 await page.reload()
 await page.waitForSelector('#home')
 await page.click('[data-page=design]')
 await page.click('#walls button:first-child')
 await page.click('#save')
 await page.waitForSelector('#notice:has-text("OK")')
 await page.click('[data-page=settings]')
 await page.waitForSelector('#forget')
 assert.equal(calls.filter(x=>x==='/launch').length,1)
 state.stage=0;available=false
 await page.setViewportSize({width:375,height:740})
 await page.reload()
 await page.waitForSelector('#search:has-text("No TVs")')
 await page.click('#manual summary')
 await page.fill('#ip',tv.ip)
 await page.click('#start')
 await page.waitForSelector('#pin')
 await page.click('#cancel')
 await page.waitForSelector('#find')
 assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth))
 assert.deepEqual(errors,[])
})

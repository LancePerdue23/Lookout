'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {launchBrowser}=require('./waves.cjs')
const chrome=path.join(process.env.ProgramFiles||'','Google','Chrome','Application','chrome.exe')

const testProviders={
 players:[
  ['Fallback','https://fallback.example','/','primaryColor=0278fd&player=jw&autoplay=true']
 ],
 relayOrigin:'https://relay.example',
 relayLabel:'Relay',
 relayEventPrefix:'player',
 fallbackIndex:0
}
const wavesHtml=(relay=false)=>fs.readFileSync(path.join(__dirname,'waves.html'),'utf8')
 .replace('/*RELAY*/false',String(relay))
 .replace('/*PROVIDERS*/null',JSON.stringify(testProviders))

test('Waves remote keeps the player and sends one seek per confirmed jump',{skip:!fs.existsSync(chrome)},async t=>{
 const browser=await launchBrowser()
 t.after(()=>browser.close())
 const page=await browser.newPage()
 page.setDefaultTimeout(5000)
 const html=wavesHtml(false)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 let loads=0
 await page.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.pathname==='/preview')return route.fulfill({contentType:'text/html',body:'<body><script>window.lookoutWind=function(){}</script>'+html})
  if(url.pathname==='/preview/waves')return route.fulfill({json:{
   items:[{title:'Example',path:'/movies/123'}],
   history:{m123:{s:0,e:0,times:{s0e0:{watched:42,duration:120}}}}
  }})
  if(url.origin==='https://relay.example'){
   loads++
   if(loads===2)return route.fulfill({contentType:'text/html',body:`<script>parent.postMessage({type:'player:error'},'http://localhost')</script>`})
   return route.fulfill({contentType:'text/html',body:`<script>
    window.commands=[]
    onmessage=e=>commands.push(e.data)
    parent.postMessage({type:'player:timeupdate',currentTime:42,duration:120},'http://localhost')
   </script>`})
  }
  return route.fulfill({contentType:'text/html',body:'<body>'})
 })
 await page.goto('http://localhost/preview')
 await page.evaluate(()=>window.lookoutWaves.open())
 await page.waitForSelector('.wc')
 const press=key=>page.keyboard.press(key)
 await press('Enter')
 await page.waitForFunction(()=>document.querySelector('#wstatus').textContent.includes('0:42 /'))
 const frame=page.frames()[1]
 assert.equal(new URL(frame.url()).searchParams.get('t'),'42')
 for(const key of ['Enter','Enter','ArrowRight','ArrowRight','ArrowLeft','Enter'])await press(key)
 await frame.waitForFunction(()=>commands.length>=5)
 assert.deepEqual(await frame.evaluate(()=>commands.map(c=>[c.command,...c.args])),[['pause'],['play'],['pause'],['seek',52],['play']])
 assert.equal(loads,1)
 await press('Escape')
 await press('Enter')
 await page.waitForSelector('iframe[src^="https://fallback.example/movie/123"]')
 assert.match(await page.locator('iframe').getAttribute('src'),/startAt=42/)
 // LAN HTTP pages cannot provide WebCrypto to the embedded player.
 await page.goto('http://192.0.2.1/preview')
 await page.evaluate(()=>window.lookoutWaves.open())
 await page.waitForSelector('.wc')
 await press('Enter')
 await page.waitForSelector('iframe[src^="https://fallback.example/movie/123"]')
 assert.equal(loads,2)
 assert.deepEqual(errors,[])
})

test('TV relay failure falls back to secondary player with the same resume point',{skip:!fs.existsSync(chrome)},async t=>{
 const browser=await launchBrowser()
 t.after(()=>browser.close())
 const page=await browser.newPage()
 page.setDefaultTimeout(5000)
 const html=wavesHtml(true)
 const requests=[]
 await page.route('**/*',route=>{
  const req=route.request()
  if(req.method()==='POST'){
   const message=req.postDataJSON()
   if(message.event==='wavesRelay')requests.push(message)
   return route.fulfill({json:{ok:false}})
  }
  if(req.url().endsWith('/waves'))return route.fulfill({json:{
   items:[{title:'Example',path:'/movies/123'}],
   history:{m123:{s:0,e:0,times:{s0e0:{watched:42,duration:120}}}}
  }})
  return route.fulfill({contentType:'text/html',body:req.url().endsWith('/tv')?'<body><script>window.lookoutWind=function(){}</script>'+html:'<body>'})
 })
 await page.goto('http://192.0.2.1/tv')
 await page.evaluate(()=>window.lookoutWaves.open())
 await page.waitForSelector('.wc')
 await page.keyboard.press('Enter')
 await page.waitForSelector('iframe[src^="https://fallback.example/movie/123"]')
 assert.match(await page.locator('iframe').getAttribute('src'),/startAt=42/)
 assert.deepEqual(requests,[{event:'wavesRelay',action:'start',quality:'1080',path:'/movies/123',season:0,episode:0,start:42}])
 assert.equal(await page.locator('#wplayer video').count(),0)
})

test('relay rejects unknown titles and stale sessions without launching a browser',async()=>{
 const relay=require('./waves-relay.cjs')
 assert.deepEqual(await relay.handle({action:'start',path:'https://example.com',start:0}),{ok:false})
 assert.deepEqual(await relay.handle({action:'answer',id:'missing',sdp:''}),{ok:false})
})

test('Watch episode drawer keeps current playback until selection and supports season changes',{skip:!fs.existsSync(chrome)},async t=>{
 const browser=await launchBrowser()
 t.after(()=>browser.close())
 const page=await browser.newPage()
 page.setDefaultTimeout(4500)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 const html=wavesHtml(false)
 const starts=[]
 await page.route('**/*',route=>{
  const url=new URL(route.request().url())
  if(url.pathname==='/preview')return route.fulfill({contentType:'text/html',body:'<body><script>window.lookoutWind=function(){}</script>'+html})
  if(url.pathname==='/preview/waves')return route.fulfill({json:{items:[{title:'Example',path:'/tv/123'}],history:{123:{s:1,e:2,times:{s1e2:{watched:22,duration:120}}}}}})
  if(url.pathname.endsWith('/seasons/123'))return route.fulfill({json:{rows:[{number:1,count:2},{number:2,count:9}]}})
  if(url.hostname==='relay.example'){
   starts.push([url.searchParams.get('s'),url.searchParams.get('e')])
   return route.fulfill({contentType:'text/html',body:`<script>parent.postMessage({type:'player:timeupdate',currentTime:22,duration:120},'http://localhost')</script>`})
  }
  return route.fulfill({json:{}})
 })
 await page.goto('http://localhost/preview')
 await page.evaluate(()=>window.lookoutWaves.open())
 await page.waitForSelector('.wc')
 async function keys(...names){for(const k of names)await page.keyboard.press(k)}
 await keys('Enter')
 await page.waitForFunction(()=>document.querySelector('#wat').textContent==='0:22')
 await keys('ArrowUp','Enter','ArrowLeft','ArrowDown','ArrowRight','ArrowDown')
 assert.equal(await page.locator('#wenums .wf span').innerText(),'Episode 2')
 await keys('Escape')
 assert.deepEqual(starts,[['1','2']])
 await keys('ArrowUp','Enter','ArrowLeft','ArrowDown','ArrowRight','ArrowDown','Enter')
 await page.waitForFunction(()=>document.querySelector('#wat').textContent==='0:22')
 assert.deepEqual(starts,[['1','2'],['2','2']])
 assert.equal(await page.locator('#waves.drawer').count(),0)
 await keys('ArrowUp','ArrowRight','ArrowRight','Enter')
 assert.equal(await page.locator('#wsettings').isVisible(),true)
 await keys('Escape')
 assert.equal(await page.locator('#wsettings').isVisible(),false)
 assert.deepEqual(errors,[])
})

test('Watch Down opens settings and English CC retries, follows the title clock and toggles without reload',{skip:!fs.existsSync(chrome)},async t=>{
 const browser=await launchBrowser()
 t.after(()=>browser.close())
 const page=await browser.newPage()
 page.setDefaultTimeout(5000)
 const html=wavesHtml(true)
 let attempts=0,starts=0
 const errors=[]
 page.on('pageerror',error=>errors.push(error.message))
 await page.route('**/*',route=>{
  const req=route.request()
  if(req.method()==='POST'){
   const data=req.postDataJSON()
   if(data.action==='start'){
    starts++
    return route.fulfill({json:{id:'test',stream:'test',offset:30,duration:120}})
   }
   if(data.action==='captions'&&++attempts>1)return route.fulfill({json:{ok:true,sdh:true,cues:[[31,34,'[music]'],[34,40,'Next line']]}})
   return route.fulfill({json:{ok:false}})
  }
  if(req.url().endsWith('/waves'))return route.fulfill({json:{items:[{title:'Sample',path:'/movies/123'}]}})
  if(req.url().endsWith('/tv'))return route.fulfill({contentType:'text/html',body:'<body><script>window.lookoutWind=function(){};window.MediaSource=class{static isTypeSupported(){return true}};Object.defineProperty(HTMLVideoElement.prototype,"src",{set(){}});URL.createObjectURL=()=>"mock"</script>'+html})
  return route.fulfill({json:{}})
 })
 await page.goto('http://192.0.2.1/tv')
 await page.evaluate(()=>window.lookoutWaves.open())
 await page.waitForSelector('.wc')
 const press=k=>page.keyboard.press(k)
 await press('Enter')
 await page.waitForFunction(()=>document.querySelector('#wplayer video')?.ontimeupdate)
 const tick=seconds=>page.evaluate(seconds=>{
  const v=document.querySelector('#wplayer video')
  Object.defineProperty(v,'readyState',{configurable:true,value:4})
  Object.defineProperty(v,'currentTime',{configurable:true,value:seconds})
  v.ontimeupdate()
 },seconds)
 await tick(2)
 await press('ArrowDown')
 await page.waitForSelector('#wsettings .wf')
 await press('Enter')
 await page.waitForFunction(()=>document.querySelector('#wcaption').textContent==='[music]')
 assert.equal(attempts,2)
 await press('Escape')
 await tick(4)
 assert.equal(await page.locator('#wcaption').innerText(),'Next line')
 await page.locator('#wcc').click()
 assert.equal(await page.locator('#wcaption').textContent(),'')
 await page.locator('#wsettingsBtn').click()
 await page.waitForSelector('#wsettings .wf')
 await press('Enter')
 assert.equal(await page.locator('#wcaption').innerText(),'Next line')
 assert.equal(starts,1)
 assert.equal(attempts,2)
 assert.deepEqual(errors,[])
})

test('Watch providers fetch validates HTTPS public URLs, imports, exports, and clears cleanly',async t=>{
 const os=require('node:os')
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lookout-providers-'))
 const prev=process.env.LOCALAPPDATA
 process.env.LOCALAPPDATA=tmp
 const modPath=require.resolve('./waves.cjs')
 const prevCached=require.cache[modPath]
 delete require.cache[modPath]
 t.after(()=>{
  process.env.LOCALAPPDATA=prev
  if(prevCached)require.cache[modPath]=prevCached
  else delete require.cache[modPath]
  fs.rmSync(tmp,{recursive:true,force:true})
 })
 const w=require('./waves.cjs')
 assert.equal(w.providerSummary().configured,false)
 await assert.rejects(()=>w.fetchProviders('http://example.com/providers.json'),/HTTPS/)
 await assert.rejects(()=>w.fetchProviders('https://127.0.0.1/providers.json'),/public HTTPS/)
 await assert.rejects(()=>w.fetchProviders('https://192.168.1.5/providers.json'),/public HTTPS/)
 const sample={catalogue:'https://catalogue.example',relayOrigin:'https://relay.example',players:[['Primary','https://player.example','/','autoplay=true']]}
 const fakeFetch=async()=>new Response(JSON.stringify(sample),{status:200,headers:{'content-type':'application/json'}})
 const summary=await w.fetchProviders('https://config.example/providers.json',fakeFetch)
 assert.equal(summary.configured,true)
 assert.equal(summary.players,2)
 assert.equal(summary.sourceUrl,'https://config.example/providers.json')
 assert.ok(w.exportProviders().includes('https://relay.example'))
 // Background refresh updates when online and preserves existing config when offline
 const updated={...sample,players:[...sample.players,['Backup','https://backup.example','/','']]}
 assert.equal(await w.refreshSavedProviders(async()=>new Response(JSON.stringify(updated),{status:200})),true)
 assert.equal(w.providerSummary().players,3)
 assert.equal(await w.refreshSavedProviders(async()=>{throw Error('offline')}),false)
 assert.equal(w.providerSummary().players,3)
 const cleared=w.clearProviders()
 assert.equal(cleared.configured,false)
 assert.equal(w.exportProviders(),null)
})

test('Watch metadata search and season lookup work without scraping catalogue sites',async()=>{
 const w=require('./waves.cjs')
 const fakeFetch=async url=>{
  if(url.endsWith('/catalog/movie/top/search=dune.json')){
   return new Response(JSON.stringify({metas:[{id:'tt1160419',name:'Dune'}]}),{status:200})
  }
  if(url.endsWith('/catalog/series/top/search=dune.json')){
   return new Response(JSON.stringify({metas:[{id:'tt10466872',name:'Dune: Prophecy'}]}),{status:200})
  }
  if(url.endsWith('/meta/movie/tt1160419.json')){
   return new Response(JSON.stringify({meta:{id:'tt1160419',name:'Dune',moviedb_id:438631}}),{status:200})
  }
  if(url.endsWith('/meta/series/tt10466872.json')){
   return new Response(JSON.stringify({meta:{id:'tt10466872',name:'Dune: Prophecy',moviedb_id:90228,videos:[{season:1,episode:1},{season:1,episode:6}]}}),{status:200})
  }
  return new Response('{}',{status:404})
 }
 const items=await w.metaSearch('https://meta.example','dune',fakeFetch)
 assert.deepEqual(items,[
  {path:'/movies/438631-dune',title:'Dune',pic:'tt1160419.jpg'},
  {path:'/tv/90228-dune-prophecy',title:'Dune: Prophecy',pic:'tt10466872.jpg'}
 ])
 const rows=await w.metaSeasons('https://meta.example',items[1],fakeFetch)
 assert.deepEqual(rows,[{number:1,count:6}])
})

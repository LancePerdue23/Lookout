// Exercise both web controls against one simulated recorder, with no LAN traffic.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {launchBrowser}=require('../HomeReturn/waves.cjs')
const host='https://lookout-tv.pages.dev',pc='http://127.0.0.1:50690'
const preview=fs.readFileSync(path.join(__dirname,'walls','Orange.jpg'))
const clip=execFileSync(require.resolve('@ffmpeg-installer/win32-x64/ffmpeg.exe'),[
 '-loglevel','error','-f','lavfi','-i','color=c=orange:s=320x180:r=24','-t','2','-c:v','libx264','-pix_fmt','yuv420p',
 '-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'],{windowsHide:true})
;(async()=>{
 const browser=await launchBrowser()
 try{
  const desktop=await browser.newPage(),phone=await browser.newPage({viewport:{width:390,height:844}})
  const errors=[],actions=[]
  const layout={wall:'Dust',walls:['Lookout','Moonrise','Midnight','Orange','Dust'],names:{},apps:['Hulu'],library:['Hulu'],moving:[],transparency:85,motion:true}
  const engine={sceneTitle:'Sunset',recording:0,recordingId:0}
  function finish(){
   engine.recording=0;engine.recorded={name:'Orange',moving:true}
   layout.wall='Orange';layout.moving=['Orange']
  }
  for(const page of [desktop,phone]){
   page.setDefaultTimeout(8000)
   page.on('pageerror',e=>errors.push(e.message))
   await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url()),p=u.pathname
    const headers={'Access-Control-Allow-Origin':host,'Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'}
    const json=data=>r.fulfill({headers,json:data})
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers})
    if(p==='/')return r.fulfill({path:path.resolve(__dirname,u.origin===host?'dist/index.html':'../HomeReturn/pc.html')})
    if(p.endsWith('.mp4'))return r.fulfill({headers,contentType:'video/mp4',body:clip})
    if(p.includes('/wall/')||p.includes('/gallery/')||p.endsWith('.jpg'))return r.fulfill({headers,contentType:'image/jpeg',body:preview})
    if(p==='/layout')return json(layout)
    if(p==='/signin')return json({enabled:false})
    if(p==='/state')return json({stage:2,saved:true,enabled:true,current:{on:true},engine:{...engine,wall:layout.wall},log:[]})
    if(p.endsWith('/state'))return json({...layout,...engine,tv:1,mode:'',more:[]})
    if(p==='/engine'||p.endsWith('/gallery')){
     actions.push(p);engine.recordingId++;engine.recording=3200
     return json({...layout,...engine,ok:true,message:'Recording'})
    }
    if(p.endsWith('/vol'))return json({ok:true,level:12})
    return r.abort()
   })
  }
  await desktop.goto(pc)
  await desktop.click('[data-page=design]')
  await phone.goto(host+'/#pc=192.168.1.60/abcdef12')
  await phone.click('[data-open]:visible')
  await phone.waitForSelector('#engine-source:has-text("Sunset")')
  await desktop.click('#captureScene')
  await phone.waitForSelector('#picture-progress:visible')
  assert(await phone.isDisabled('#pictures-engine'))
  finish()
  await desktop.click('#enginePlay')
  await desktop.waitForFunction(()=>document.querySelector('#enginePlayer').currentTime>0)
  await phone.click('#engine-preview')
  await phone.waitForFunction(()=>document.querySelector('#engine-video').currentTime>0)
  await phone.click('[data-close]')
  assert(await phone.evaluate(()=>!document.querySelector('#engine-video').hasAttribute('src')))
  await phone.click('[data-open]:visible')
  await phone.click('#pictures-engine')
  await desktop.waitForSelector('#engineProgress:visible')
  finish()
  await phone.waitForSelector('#picture-note:has-text("saved with its animation")')
  assert.deepEqual(actions,['/engine','/abcdef12/gallery'])
  assert.deepEqual(errors,[])
  console.log('ok  PC and hosted remote start and follow each other’s job, preview a real MP4 and stop preview on close')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

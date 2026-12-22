// Runs a copy of HomeReturn's controller with a pretend TV (other ports, no pairing data, no real TV) and checks the handover.
// Needs "node bench.cjs" running, which stands in for the hosted site. node test-pc.cjs
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert')
process.env.NODE_TLS_REJECT_UNAUTHORIZED='0'
const src=path.join(__dirname,'..','HomeReturn'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'lookout-pc-')),app=path.join(dir,'app'),data=path.join(dir,'data','SmartCastHomeReturn')
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),HOST='http://localhost:4190',code='abcdef12',P='https://127.0.0.1:4278/'+code
fs.mkdirSync(app);fs.mkdirSync(data,{recursive:true})
for(const f of fs.readdirSync(src))if(/\.(cjs|html|jpg)$/.test(f))fs.copyFileSync(path.join(src,f),path.join(app,f))
fs.writeFileSync(path.join(data,'phone.json'),JSON.stringify({code}));fs.writeFileSync(path.join(data,'weather.json'),'{"lat":1.5,"lon":2.5,"place":"Testville"}')
// Use a fresh profile so the controller has to create its own phone certificate.
let s=fs.readFileSync(path.join(app,'server.cjs'),'utf8')
const swap=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.split(a).join(b)}
for(const [a,b] of [['50690','52690'],['4176','4276'],['4177','4277'],['4178','4278']])s=s.split(a).join(b)
swap("const HOSTED='https://lookout-tv.pages.dev'","const HOSTED='"+HOST+"'")
swap('function route(address){','function route(){return Promise.resolve("127.0.0.2")}\nfunction realRoute(address){')
swap('function put(path,value){',`let fakeApp='17';function put(path,value){
 if(path==='/app/launch'){fakeApp=value.VALUE.APP_ID;require('fs').writeFileSync(__dirname+'/launch.txt',String(value.VALUE.MESSAGE))}
 return Promise.resolve(/power_mode/.test(path)?{VALUE:1}:/current_input/.test(path)?{VALUE:'SMARTCAST',HASHVAL:1}:/app.current/.test(path)?{NAME_SPACE:4,APP_ID:fakeApp}:{VALUE:14,HASHVAL:1})
}
function realPut(path,value){`)
fs.writeFileSync(path.join(app,'server.cjs'),s)
fs.writeFileSync(path.join(app,'vault.cjs'),"exports.load=()=>({id:'t',ip:'127.0.0.1',token:'t',cert:'t',secret:'5'.repeat(32),enabled:true,home:{on:true,input:'SMARTCAST',id:'4/1'}});exports.save=exports.clear=()=>{}")
// A pretend Steam folder with a sample scene showing, whatever this PC has on its desktop.
const steam=path.join(dir,'Steam','steamapps'),scene=path.join(steam,'workshop','content','431960','123456','scene.pkg'),engine=path.join(steam,'common','wallpaper_engine')
fs.mkdirSync(path.dirname(scene),{recursive:true});fs.mkdirSync(engine,{recursive:true});fs.writeFileSync(scene,'x')
fs.writeFileSync(path.join(path.dirname(scene),'project.json'),JSON.stringify({title:'Sample Scene'}))
fs.writeFileSync(path.join(engine,'config.json'),JSON.stringify({me:{general:{wallpaperconfig:{selectedwallpapers:{Monitor0:{file:scene}}}}}}))
const env={...process.env,NODE_PATH:path.resolve(__dirname,'../../node_modules'),LOCALAPPDATA:path.join(dir,'data'),'ProgramFiles(x86)':dir,NO_OPEN:'1'};let out=''
const pc=spawn(process.execPath,['server.cjs'],{cwd:app,env});pc.stdout.on('data',d=>out+=d);pc.stderr.on('data',d=>out+=d)
const exe=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(f=>fs.existsSync(f))
const br=spawn(exe,['--headless=new','--remote-debugging-port=4192','--user-data-dir='+path.join(dir,'chrome'),'--no-first-run','about:blank'],{stdio:'ignore'})
const post=(p,b,h={})=>fetch(P+p,{method:'POST',headers:{'Content-Type':'application/json',Origin:HOST,...h},body:JSON.stringify(b)})
const ok=n=>console.log('ok  '+n),launch=()=>fs.readFileSync(path.join(app,'launch.txt'),'utf8'),state=async()=>(await fetch(P+'/state')).json()
;(async()=>{
 await sleep(2500)
 let r=await fetch(P+'/key',{method:'OPTIONS',headers:{Origin:HOST,'Access-Control-Request-Method':'POST'}});assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-origin'),HOST)
 r=await fetch(P+'/state',{headers:{Origin:'https://evil.example'}});assert.equal(r.headers.get('access-control-allow-origin'),null);ok('only the hosted app may use the PC link')
 r=await fetch(P,{redirect:'manual'});assert.equal(r.headers.get('location'),HOST+'/#pc=127.0.0.2/'+code);assert.match(await (await fetch(P+'/classic')).text(),/data-waves/);ok('short address opens the hosted app; the old remote is at /classic')
 const t0=Date.now();while(!fs.existsSync(path.join(app,'launch.txt'))&&Date.now()-t0<25000)await sleep(300)
 assert.match(launch(),/^http:\/\/127\.0\.0\.2:4276\//);ok('hosted copy on screen: the PC takes over after '+Math.round((Date.now()-t0)/1000+2.5)+' s')
 let t;for(let i=0;i<20&&!t;i++){try{t=(await (await fetch('http://127.0.0.1:4192/json')).json()).find(x=>x.type==='page')}catch{await sleep(250)}}
 const ws=new WebSocket(t.webSocketDebuggerUrl),w={},errors=[];let n=0;await new Promise(r=>ws.onopen=r)
 ws.onmessage=m=>{const j=JSON.parse(m.data);if(w[j.id])w[j.id](j.result||j);if(j.method==='Runtime.exceptionThrown')errors.push(j.params.exceptionDetails.exception?.description)}
 const cdp=(method,params={})=>new Promise(r=>{w[++n]=r;ws.send(JSON.stringify({id:n,method,params}))}),js=async x=>(await cdp('Runtime.evaluate',{expression:x,returnByValue:true})).result.value
 await cdp('Runtime.enable')
 assert.equal((await post('/waves',{action:'open'},{Origin:'https://evil.example'})).status,403)
 assert.equal((await post('/waves',{action:'pc'})).status,400)
 assert.equal((await (await post('/waves',{action:'open'})).json()).ok,true)
 assert.match(await (await fetch(launch())).text(),/"showWaves":true/);ok('hosted Waves launches on the PC version and rejects other origins')
 assert.equal((await (await post('/app',{name:'Lookout',go:'dash'})).json()).ok,true);assert.match(launch(),/#go=dash$/)
 await cdp('Page.navigate',{url:launch()});await sleep(2500);let st=await state();assert.equal(st.mode,'dash');assert.ok(st.tv>0);ok('phone opens the PC version straight on a screen')
 const tap=async k=>{await post('/key',{t:'down',k});await post('/key',{t:'up',k});await sleep(500);return (await state()).mode}
 assert.equal(await tap(55),'');assert.equal(await tap(53),'ai');assert.equal(await tap(53),'');ok('button 5 works on the PC version')
 await post('/wallpaper',{name:'Moonrise'});await sleep(600);assert.equal((await state()).wall,'Moonrise');assert.equal(await js('window.cfg.wall'),'Moonrise');ok('wallpaper changes from the phone')
 // A recorded wallpaper: paused behind the menus and other screens, moving on 0.
 const clip=Buffer.from(await cdp('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d'),m=new MediaRecorder(c.captureStream(),{mimeType:'video/mp4;codecs=avc1.4D401F'}),d=[];m.ondataavailable=e=>d.push(e.data);m.start();for(let i=0;i<75;i++){x.fillStyle='hsl('+i*12+',90%,50%)';x.fillRect(0,0,640,360);await new Promise(r=>setTimeout(r,33))}await new Promise(r=>{m.onstop=r;m.stop()});return btoa(String.fromCharCode(...new Uint8Array(await new Blob(d).arrayBuffer())))})()`}).then(r=>r.result.value),'base64')
 const wallId='Desktop1-0123456789ab'
 fs.mkdirSync(path.join(data,'gallery'),{recursive:true})
 fs.copyFileSync(path.join(app,'Lookout.jpg'),path.join(data,'gallery',wallId+'.jpg'))
 fs.writeFileSync(path.join(data,'gallery',wallId+'.123456.mp4'),clip)
 r=await (await post('/gallery',{action:'engine'})).json();assert.equal(r.recording,1);await sleep(800);r=await state();assert.equal(r.recording,0);assert.deepEqual(r.recorded,{name:wallId,moving:true});assert.deepEqual(r.moving,[wallId]) // already recorded, so Wallpaper Engine stays closed
 const dashboard='http://127.0.0.1:52690'
 const capture=origin=>fetch(dashboard+'/engine',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'})
 assert.equal((await capture('https://example.org')).status,403)
 assert.equal((await capture(dashboard)).status,200)
 await sleep(200)
 const result=await (await fetch(dashboard+'/state')).json()
 assert.equal(result.engine.sceneTitle,'Sample Scene')
 assert.equal(result.engine.recorded.name,wallId)
 assert.deepEqual((await (await fetch(dashboard+'/layout')).json()).moving,[wallId])
 const preview=await fetch(P+'/gallery/'+wallId+'.mp4',{headers:{Origin:HOST,Range:'bytes=0-9'}})
 assert.equal(preview.status,206);assert.equal((await preview.arrayBuffer()).byteLength,10)
 assert.equal((await fetch(P+'/gallery/'+wallId+'.mp4',{headers:{Origin:'https://example.org'}})).status,403)
 ok('PC and hosted capture share the recorded scene and protect the animation preview')
 const film=()=>js("(function(f){return [!f.paused,f.currentTime>0,f.style.opacity,f.hasAttribute('src'),document.getElementById('sky').className].join()})(document.getElementById('film'))")
 await sleep(1200);assert.match(await film(),/^false,.*,1,true,$/);const rest=await js("document.getElementById('film').currentTime");await sleep(400);assert.equal(await js("document.getElementById('film').currentTime"),rest);await tap(48);await sleep(900);assert.equal(await film(),'true,true,1,true,')
 await tap(55);await sleep(900);assert.match(await film(),/^false,.*,1,true,$/);await tap(55);await sleep(900);assert.equal(await film(),'true,true,1,true,')
 await sleep(2600);assert.equal(await film(),'true,true,1,true,') // past the end: it starts over
 await tap(13);await sleep(600);assert.match(await film(),/^false,.*,1,true,$/)
 // back from another screen the same frame is still there, never the plain picture first; the picker changes nothing until OK
 await js("window.dips=0;window.watch=setInterval(function(){var f=document.getElementById('film');if(f.style.opacity!=='1'||f.readyState<2)dips++},10)")
 await tap(55);await sleep(500);await tap(55);await sleep(900)
 const behind=()=>js("document.getElementById('wall').style.backgroundImage+document.getElementById('fade').style.backgroundImage"),was=await behind()
 await tap(49);await tap(40);await tap(40);await sleep(700);assert.equal(await js("document.getElementById('picker').style.display"),'block');assert.equal(await behind(),was)
 await tap(8);await sleep(300);assert.equal(await js("clearInterval(watch),document.getElementById('picker').style.display+dips"),'none0');ok('screens return to the same picture; the picker waits for OK')
 const part=await fetch(launch().split('#')[0].replace(/\/\d+$/,'/0/wall/'+wallId+'.mp4'),{headers:{Range:'bytes=0-9'}});assert.equal(part.status,206);assert.equal((await part.arrayBuffer()).byteLength,10)
 await post('/gallery',{action:'icons',accent:true});await sleep(900);assert.equal((await state()).accent,true);assert(await js("[].every.call(document.querySelectorAll('.tile,.port'),function(b){return b.classList.contains('hue')})"));ok('icons take the wallpaper colour')
 await post('/wallpaper',{name:'Moonrise'});await sleep(400);ok('recorded wallpaper plays on 0 and rests on menus and panels')
 await tap(56);pc.kill();const t1=Date.now();let u='';while(Date.now()-t1<30000){u=await js('location.href');if(String(u).startsWith(HOST))break;await sleep(500)}
 assert.match(u,/^http:\/\/localhost:4190\/tv\/#o=-?\d+&wx=1\.5%2C2\.5%2CTestville&w=Moonrise&ic=1&go=night$/);await sleep(900)
 assert.equal(await js("document.getElementById('xnight').style.display+cfg.wall+(document.querySelector('#ai,#xai')?'ai':'')"),'blockMoonrise');ok('PC goes away: the TV moves to the hosted copy in '+Math.round((Date.now()-t1)/1000)+' s, same screen and wallpaper, no AI screen')
 assert.deepEqual(errors,[]);ok('no script errors')
})().catch(e=>{console.error('FAILED '+e.message+'\n'+out.slice(-600));process.exitCode=1}).finally(()=>{pc.kill();br.kill();setTimeout(()=>{try{fs.rmSync(dir,{recursive:true,force:true})}catch{}process.exit()},900)})

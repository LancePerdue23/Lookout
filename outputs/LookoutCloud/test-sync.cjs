// The TV's own copy with the PC gone: pictures and loops travel through the sync frame, then 0 plays and menus stay still.
// node build.cjs && node test-sync.cjs (no network: every address is answered from dist/ and HomeReturn)
const fs=require('fs'),path=require('path'),assert=require('assert'),{launchBrowser}=require('../HomeReturn/waves.cjs')
const HOST='https://lookout-tv.pages.dev',PC='http://192.168.1.50:4176',dist=path.join(__dirname,'dist'),name='Desktop1-0123456789ab'
const jpg=fs.readFileSync(path.join(__dirname,'walls','Moonrise.jpg'))
;(async()=>{
 // Newer Chrome gives the frame separate storage; the TV's browser is older.
 const b=await launchBrowser(['--disable-features=ThirdPartyStoragePartitioning']),c=await b.newContext({serviceWorkers:'block'}),p=await c.newPage(),errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 let film,white,asked=[]
 await c.route('**/*',r=>{
  const u=new URL(r.request().url()),html=body=>r.fulfill({contentType:'text/html',body})
  if(u.origin===HOST){
   if(u.pathname==='/sync')return html(fs.readFileSync(path.join(dist,'sync.html'),'utf8'))
   const f=path.join(dist,u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname)
   return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''})
  }
  if(u.origin!==PC)return r.abort()
  if(u.pathname==='/')return html(fs.readFileSync(path.join(__dirname,'..','HomeReturn','sync.html'),'utf8'))
  asked.push(u.pathname);r.fulfill({body:u.pathname.endsWith('.mp4')?film:u.pathname.endsWith(name)?white:jpg})
 })
 await p.goto(HOST+'/sync')
 // The encoder takes about a second to start, so draw for longer than that.
 film=Buffer.from(await p.evaluate(async()=>{
  const c=document.createElement('canvas');c.width=640;c.height=360;const x=c.getContext('2d'),m=new MediaRecorder(c.captureStream(),{mimeType:'video/mp4;codecs=avc1.4D401F'}),d=[];m.ondataavailable=e=>d.push(e.data);m.start()
  for(let i=0;i<75;i++){x.fillStyle='hsl('+i*12+',90%,50%)';x.fillRect(0,0,640,360);await new Promise(r=>setTimeout(r,33))}
  await new Promise(r=>{m.onstop=r;m.stop()});return btoa(String.fromCharCode(...new Uint8Array(await new Blob(d).arrayBuffer())))
 }),'base64')
 assert(film.length>1000,'no test video')
 white=Buffer.from(await p.evaluate(()=>{const c=document.createElement('canvas');c.width=1280;c.height=720;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,1280,720);return c.toDataURL('image/jpeg').split(',')[1]}),'base64')
 const inked=()=>p.evaluate(()=>{const all=[...document.querySelectorAll('#clock,#ampm,#date,#paper,#appsTitle,.tile')];return all.filter(e=>e.classList.contains('ink')).length/all.length})
 await p.goto(PC)
 const sync=cfg=>p.evaluate(cfg=>new Promise((ok,no)=>{const sent=[];window.copyPictures(cfg,'/x',m=>sent.push(m.event));const t=setInterval(()=>{if(!document.querySelector('iframe')){clearInterval(t);ok(sent)}},50);setTimeout(()=>no(Error('sync did not finish: '+sent)),15000)}),cfg)
 const walls=['Lookout','Moonrise','Midnight',name]
 // The PC sends clean titles, but the frame keeps only valid ones for walls in the list.
 const names={[name]:' Neon\u0007  City ',Moonrise:'Not a desktop wallpaper','Desktop2-aaaaaaaaaaaa':'Not in the list',Lookout:'Built-ins keep their names'}
 assert.deepEqual(await sync({walls,wall:name,moving:[name],names}),['cachedWall']);assert.equal(asked.filter(f=>f.endsWith('.mp4')).length,1);console.log('ok  pictures and loops copied')
 asked=[];await sync({walls,wall:name,moving:[name],names});assert.deepEqual(asked,[]);console.log('ok  nothing is sent twice')
 await p.goto(HOST+'/tv/');await p.waitForFunction(()=>cfg.moving&&cfg.moving.length===1)
 assert.deepEqual(await p.evaluate(()=>cfg.names),{[name]:'Neon City'})
 const look=()=>p.evaluate(()=>{const f=document.getElementById('film');return {playing:!f.paused&&f.currentTime>0,shown:f.style.opacity,src:f.getAttribute('src')?.slice(0,5)||null,loop:f.loop}})
 await p.waitForTimeout(1500)
 const rest=()=>p.evaluate(()=>{const f=document.getElementById('film');return [f.paused,f.style.opacity,!!f.src]})
 assert.deepEqual(await rest(),[true,'1',true])
 assert.equal(await inked(),1);console.log('ok  black icons on a white wallpaper')
 const rows=()=>p.evaluate(()=>[...document.querySelectorAll('#picker button')].map(b=>b.textContent)),current=()=>p.evaluate(()=>cfg.wall)
 await p.keyboard.press('1');await p.waitForFunction(()=>[...document.querySelectorAll('#picker canvas')].every(c=>c.style.backgroundImage||c.getContext('2d').getImageData(80,45,1,1).data[3]===255))
 assert.deepEqual(await rows(),['Lookout','Moonrise','Midnight','Neon City'])
 assert.equal(await p.evaluate(()=>document.querySelectorAll('#picker img').length),0)
 assert.equal(await p.evaluate(()=>[...document.querySelectorAll('#picker canvas')][3].getContext('2d').getImageData(80,45,1,1).data.slice(0,3).join()),'255,255,255');console.log('ok  picker shows names and small pictures')
 await p.keyboard.press('ArrowUp');assert.equal(await current(),name);await p.keyboard.press('Escape');assert.equal(await current(),name);console.log('ok  moving through the picker or leaving it changes nothing')
 await p.keyboard.press('1');await p.keyboard.press('ArrowUp');await p.keyboard.press('Enter');assert.equal(await current(),'Midnight')
 await p.keyboard.press('1');await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');assert.equal(await current(),name);console.log('ok  OK applies the wallpaper')
 const pick=await p.evaluate(()=>{const d=[],add=(n,c)=>{while(n--)d.push(...c,255)};add(900,[91,67,220]);add(100,[212,60,85]);const a=lookoutAccent(d),g=[];for(let i=0;i<1000;i++)g.push(200,200,200,255);return [a[0],lookoutAccent(g)]})
 assert(pick[0]<20&&pick[1]===null,'accent '+pick);assert(await p.evaluate(()=>lookoutSame([4,.75],212,60,85)&&!lookoutSame([4,.75],91,67,220)));console.log('ok  accent stands out from the main colour, none for grey')
 await p.keyboard.press('0');await p.waitForTimeout(900);assert.deepEqual(await look(),{playing:true,shown:'1',src:'blob:',loop:true});console.log('ok  0 plays the saved loop')
 await p.keyboard.press('Enter');await p.waitForTimeout(700);assert.deepEqual(await rest(),[true,'1',true]);console.log('ok  menus are still again')
 await p.goto(PC);await sync({walls:walls.slice(0,3),wall:'Lookout',moving:[]})
 await p.goto(HOST+'/tv/');await p.waitForFunction(()=>cfg.moving);assert.deepEqual(await p.evaluate(()=>new Promise(r=>openPictures(d=>{d.transaction('images').objectStore('images').getAllKeys().onsuccess=e=>r(e.target.result)}))),['Lookout','Moonrise','index']);console.log('ok  removed wallpapers leave the TV')
 await p.waitForTimeout(500);assert.equal(await inked(),0);console.log('ok  white icons on a darker one')
 const at=()=>p.evaluate(()=>document.querySelector('.active').title),fill=n=>p.evaluate(n=>{const e=document.querySelector('.tile[title="'+n+'"]');return e&&getComputedStyle(e.querySelector('svg [fill^="#"]')).fill},n)
 assert.equal(await fill('Netflix'),'rgb(255, 255, 255)')
 await p.evaluate(()=>lookoutWall(cfg.walls.indexOf('Midnight')));await p.waitForTimeout(300);assert.equal(await fill('Netflix'),'rgb(237, 20, 39)');console.log('ok  logos lose their colour only where it would vanish')
 await p.keyboard.press('ArrowRight');const tile=await at();await p.keyboard.press('ArrowDown');assert.equal(await at(),tile);assert.equal(await p.evaluate(()=>document.querySelectorAll('.port').length+' '+getComputedStyle(document.getElementById('inputs')).visibility),'0 hidden');console.log('ok  no HDMI buttons without the PC')
 await p.keyboard.press('Enter');await p.reload();await p.waitForFunction(()=>document.querySelector('.active'));assert.equal(await at(),tile);console.log('ok  starts on the tile opened last')
 // Red only behind the second tile of a blue picture.
 await p.evaluate(()=>{const c=document.createElement('canvas'),x=c.getContext('2d'),r=document.querySelectorAll('.tile')[1].getBoundingClientRect();c.width=1280;c.height=720;x.fillStyle='#5b43dc';x.fillRect(0,0,1280,720);x.fillStyle='#d43c55';x.fillRect(r.left,r.top,r.width,r.height);pictureUrls.Moonrise=c.toDataURL();cfg.accent=true;lookoutWall(cfg.walls.indexOf('Moonrise'))})
 await p.waitForTimeout(900);const backed=await p.evaluate(()=>[...document.querySelectorAll('.tile')].map(e=>[e.classList.contains('backed'),e.classList.contains('hue'),e.style.color]))
 assert(backed.every(b=>!b[0]),JSON.stringify(backed));assert(backed.every(b=>b[1]&&b[2]!=='rgb(255, 255, 255)'),JSON.stringify(backed));console.log('ok  no tile gets a dark backing')
 assert.deepEqual(errors,[]);console.log('ok  no script errors');await b.close()
})().catch(e=>{console.error(e);process.exit(1)})

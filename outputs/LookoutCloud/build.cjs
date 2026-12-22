// Builds dist/ (what goes on the web host) from HomeReturn's live tv.html and phone.html.
// Every replacement must match exactly once, so a change to those pages stops the build instead of shipping a broken page.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert'),vm=require('vm')
const src=path.join(__dirname,'..','HomeReturn'),out=path.join(__dirname,'dist'),rd=f=>fs.readFileSync(path.join(__dirname,f),'utf8')
const swap=(s,a,b)=>{assert.equal(s.split(a).length,2,'expected exactly one: '+a.slice(0,70));return s.split(a).join(b)}
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i,'cannot cut: '+a);return s.slice(0,i)+s.slice(j)}
const saved=f=>{try{return JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'SmartCastHomeReturn',f)))}catch{return {}}}
const isRelease=Boolean(process.env.LOOKOUT_RELEASE)
const WALLS=['Lookout','Moonrise','Midnight'],DRAWN=WALLS.filter(w=>w!=='Midnight') // same names and order as the PC version
const table=JSON.parse(fs.readFileSync(path.join(src,'server.cjs'),'utf8').match(/^const apps=(\{.*\})/m)[1])
const prefs=isRelease?{}:saved('launcher.json')
const apps=(prefs.apps||['YouTube','Netflix','Prime Video','Disney+','Hulu','Plex']).filter(n=>table[n])
const ids=JSON.stringify(Object.fromEntries(Object.keys(table).map(n=>[n,[table[n].NAME_SPACE,table[n].APP_ID]])))
const cfg={apps,wall:'Lookout',walls:WALLS,transparency:prefs.transparency??90}
const fill=(s,p)=>swap(swap(s,'/*APPS*/{}',ids),'/*PREFS*/{}',JSON.stringify(p))

// ---- TV page ----
let t=fs.readFileSync(path.join(src,'tv.html'),'utf8')
t=swap(t,'<!--WAVES-->','<script src="./companion.js"></script>\n<script>\n'+rd('gallery.js')+'\n'+fill(rd('tv-local.js'),cfg)+'</script>')
t=swap(t,'var cfg=/*CONFIG*/null,','var cfg=window.lookoutCfg(),')
t=swap(t,'if(preview){if(done)done({ok:true});return}','return lookoutLocal(b,done)')
t=swap(t,"if(preview){if(b.event!=='stats')return;x.open('GET','/preview/stats',true);x.send();return}",'return lookoutLocal(b,done)')
t=swap(t,'setTimeout(connectStyle,200);if(cfg.showWaves)window.lookoutWaves.open()','')
t=cut(t,"if(cfg.capabilities&&!cfg.capabilities.inputs)","if(cfg.apps.length===6)");t=swap(t,"if(cfg.apps.length===6)$('apps').className='seven'",'')
t=swap(t," if(name==='Watch')return window.lookoutWaves.open()\n",'')
t=swap(t,"message('Could not open '+name+'. Check the PC controller.')","message('Could not open '+name)")
// The TV gives web pages no way to switch inputs, so there are no HDMI buttons here.
t=swap(t,'<div id="inputs">','<div id="inputs" style="visibility:hidden">') // keeps its space, so Apps sits as high as on the PC version
t=swap(t,"return assetBase+'/wall/'+name}","return (window.pictureUrls||{})[name]||'./'+name+'.jpg'}")
t=swap(t,"done(assetBase+'/wall/'+name+'.mp4')",'pictureFilm(name,done)')
t=swap(t,"x.open('GET',root+'/doom.wasm',true)","x.open('GET','./doom.wasm',true)")
t=swap(t,'Could not download Doom from the PC.','Could not download Doom.');t=swap(t,'Doom is not on the PC yet (restart the controller).','Doom is not available.')
t=swap(t,"if(!trial)try{padSource=new EventSource(root+'/style')}catch(err){}",'')
// dashboard: the PC panel now shows the TV's own numbers
for(const [a,b] of [['HOST PC TELEMETRY','TV TELEMETRY'],['The PC running Lookout','Lookout runs on this TV'],['CPU LOAD','FRAMES PER SECOND'],['<span>MEMORY</span>','<span>PAGE MEMORY</span>'],['CONTROLLER UPTIME','OPEN FOR'],['<span>CONTROLLER</span>','<span>LOOKOUT COPY</span>'],['LAN ROUND TRIP','INTERNET ROUND TRIP'],['GREEN: PC CPU','GREEN: FRAMES PER SECOND'],
 ["s.cpu.toFixed(1)+'%'",'s.cpu.toFixed(0)'],["s.pc?s.pc+':4176':'—'","s.pc||'—'"],["'TV '+(s.tv||'—')+' &nbsp;|&nbsp; PC '+(s.pc||(preview?'PREVIEW':'—'))","'NO PC NEEDED'"]])t=swap(t,a,b)

// ---- phone page ----
let p=fs.readFileSync(path.join(src,'phone.html'),'utf8')
p=swap(p,"var code=location.pathname.split('/')[1],api='/'+code,",'var ')
p=swap(p,'<script>\nvar ','<script>\n'+fill(rd('phone-local.js'),{...cfg,more:['Apple TV+','HBO Max'].filter(n=>!apps.includes(n))})+'</script>\n<script>\nvar ')
// Share the phone controls, but only the PC serves the TV catalogue and players.
p=swap(p,'<button class="c-btn" data-waves','<button class="c-btn hide" data-pc data-waves')
p=swap(p,'<button data-waves style="color:#6cebd9"><svg data-i="play"></svg>Watch</button>','')
p=swap(p,'id="a-apps"></div>','id="a-apps"><button class="tile hide" data-pc data-waves style="background:#103844;color:#83f6e2">Watch</button></div>')
p=swap(p,"fetch('/'+code+'/waves',","local('/waves',")
p=p.replace(/<button([^>]*data-k="53"[^>]*><svg data-i="ai"><\/svg>AI<\/button>)/g,(m,x)=>'<button data-pc'+(/class="/.test(x)?x.replace('class="','class="hide '):' class="hide"'+x)) // the AI screen reads logs on the PC, so it shows only while the PC is on
assert(p.includes('data-pc'),'AI button not found')
p=p.split("fetch(api+'/").join("local('/")
p=swap(p,"img.src=api+'/wall?'+encodeURIComponent(name);$('#abg').style.backgroundImage='url(\"'+img.src+'\")'","wallSrc(name).then(function(u){if(name!==wallName)return;img.src=u;$('#abg').style.backgroundImage='url(\"'+u+'\")'})")
// same logos as the TV tiles
const art=t.slice(t.indexOf('function svg(body)'),t.indexOf('var row=1,col=0'));assert(art.includes("'Netflix':svg("),'TV logos not found')
p=swap(p,'/*LOGOS*/{}','(function(){'+art+'return art})()')
p=swap(p,"off:['PC offline','Check that the PC is on.','Retry'],idle:['TV not listening','Open Lookout on the TV.','Retry']","off:['TV not reachable','Check that it is on and on this Wi-Fi.','Retry'],idle:['Not paired','Connect your TV to use the remote.','Set up']")
p=swap(p,'<title>Lookout Remote</title>','<title>Lookout Remote</title><meta name="apple-mobile-web-app-title" content="Lookout"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><link rel="apple-touch-icon" href="icon.png"><link rel="icon" href="icon.png">')
p=swap(p,'setInterval(poll,1500)','setInterval(poll,2500)')
p=swap(p,"vol('get')\n</script>","if(tvKey||pcAt)vol('get')\n"+rd('phone-setup.js')+'\n'+rd('gallery-phone.js')+'</script>')
p=swap(p,'<!-- ============ Settings ============ -->',rd('phone-setup.html')+'<!-- ============ Settings ============ -->')
p=swap(p,' <!--MORE SETTINGS-->',rd('phone-settings.html'))

// ---- checks: scripts parse, nothing still points at the PC, no private data ----
for(const [n,h] of [['tv',t],['phone',p]]){
 for(const m of h.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1],{filename:n})
 for(const bad of ['=new EventSource(root','fetch(api','10.0.0.','/*CONFIG*/'])assert(!h.includes(bad),n+' still contains '+bad)
}
assert.equal((p.match(/data-pc data-waves/g)||[]).length,2)
assert(!/<button[^>]*>[^<]*Doom/.test(p),'Doom is an easter egg: no button for it')
assert(!t.includes("tile('Watch'")&&!t.includes('data-waves'))
const wx=saved('weather.json');for(const v of [wx.place,wx.lat&&String(wx.lat),saved('phone.json').code])if(v)assert(!(t+p).includes(v),'private data in the page')

// ---- write ----
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(path.join(out,'tv'),{recursive:true})
const build=crypto.createHash('sha256').update(p).digest('hex').slice(0,16) // the phone app compares this with version.txt
fs.writeFileSync(path.join(out,'index.html'),swap(p,'/*BUILD*/',build));fs.writeFileSync(path.join(out,'version.txt'),build);fs.writeFileSync(path.join(out,'tv','index.html'),t);fs.writeFileSync(path.join(out,'tv','ping.txt'),'ok')
fs.copyFileSync(path.join(__dirname,'..','LookoutDirect','companion.js'),path.join(out,'tv','companion.js'))
fs.copyFileSync(path.join(__dirname,'icon.png'),path.join(out,'icon.png'))
fs.copyFileSync(path.join(src,'doom','doom.wasm'),path.join(out,'tv','doom.wasm'))
for(const w of DRAWN)fs.copyFileSync(path.join(__dirname,'walls',w+'.jpg'),path.join(out,'tv',w+'.jpg'))
const files=['companion.js','doom.wasm',...DRAWN.map(w=>w+'.jpg')],h=crypto.createHash('sha256').update(t);for(const f of files)h.update(fs.readFileSync(path.join(out,'tv',f)))
fs.writeFileSync(path.join(out,'tv','sw.js'),swap(swap(rd('sw.js'),'/*VERSION*/',h.digest('hex').slice(0,16)),'/*FILES*/',JSON.stringify(['./',...files])))
fs.writeFileSync(path.join(out,'sync.html'),'<!doctype html><meta charset=utf-8><script>'+rd('gallery.js')+'\nsyncReceiver()</script>')
fs.writeFileSync(path.join(out,'_headers'),'/tv/*\n  X-Frame-Options: SAMEORIGIN\n/sync\n  Content-Security-Policy: default-src \'none\'; script-src \'unsafe-inline\'; frame-ancestors http://*:4176\n/*\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n/\n  X-Frame-Options: SAMEORIGIN\n  Cache-Control: no-cache\n/tv/sw.js\n  Cache-Control: no-cache\n')
console.log('Built dist/ with apps: '+apps.join(', '))

const http=require('node:http'), https=require('node:https'), fs=require('node:fs'), net=require('node:net'), dgram=require('node:dgram'), crypto=require('node:crypto'), os=require('node:os')
const waves=require('./waves.cjs'),ais=require('./ais.cjs')
const relay=require('./waves-relay.cjs')
let wavesLaunch=0
const {spawn}=require('node:child_process')
const signin=require('./signin.cjs'),setup=require('./setup.cjs')
const vizio=require('./tv-vizio.cjs'),browser=require('./tv-browser.cjs')
const connectors=[vizio,browser]
const assist=require('./tv-assist.cjs')
let assistance=null
function stopAssist(){
 assistance?.cancel?.()
 assistance=null
}
const trial=require('./try.cjs'),visits=trial.create()
let connector=vizio,invite,inviteTimer,tvName='',searching
function closeTV(){
 stopAssist()
 clearTimeout(inviteTimer);invite=null
 if(lan){lan.close();lan.closeAllConnections();lan=null}
}
const online=()=>[...streams].some(r=>r.lookoutTV&&!r.destroyed)
const page=name=>fs.readFileSync(__dirname+'/'+name+'.html','utf8')
let id=crypto.randomUUID(), secret=crypto.randomBytes(16).toString('hex')
let ip,host,token,challenge,cert,lan,origin,busy=false,log=[],last=0,info={},loaded=false
function reply(res,data,status=200){
 res.writeHead(status,{'Content-Type':typeof data==='string'?'text/html; charset=utf-8':'application/json','Cache-Control':'no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'})
 res.end(typeof data==='string'?data:JSON.stringify(data))
}
async function body(req,limit=32768){
 let s=''
 for await(const b of req){s+=b;if(s.length>limit)throw Error('Request too long')}
 return JSON.parse(s)
}
function route(address){
 return new Promise((resolve,reject)=>{
  const sock=dgram.createSocket('udp4')
  sock.on('error',e=>{sock.close();reject(e)})
  sock.connect(7345,address,()=>{resolve(sock.address().address);sock.close()})
 })
}
function put(path,value){
 if(!connector.request)throw Error('TV controls unavailable.')
 return connector.request({ip,agent,token,cert,body,pin:fp=>{cert=fp}},path,value)
}
function note(s){log.unshift(new Date().toTimeString().slice(0,8)+'.'+String(Date.now()%1000).padStart(3,'0')+'   '+s);log.length=Math.min(log.length,12);keep(log[0])}
// The dashboard shows 12 lines; the file keeps enough to explain a Home press that was missed.
function keep(line){
 try{const f=path.join(prefsDir,'controller.log');if(fs.existsSync(f)&&fs.statSync(f).size>500000)fs.renameSync(f,f+'.old');fs.appendFileSync(f,new Date().toLocaleDateString('sv')+' '+line+'\n')}catch{}
}
function reset(){wakePending=false;failures=retryAt=detectedAt=verifiedAt=0;last=0;info={};loaded=false;log=[]}

const apps={"YouTube":{"NAME_SPACE":5,"APP_ID":"1","MESSAGE":null},"Netflix":{"NAME_SPACE":3,"APP_ID":"1","MESSAGE":null},"Prime Video":{"NAME_SPACE":2,"APP_ID":"4","MESSAGE":null},"Disney+":{"NAME_SPACE":2,"APP_ID":"75","MESSAGE":null},"Hulu":{"NAME_SPACE":2,"APP_ID":"3","MESSAGE":null},"Plex":{"NAME_SPACE":2,"APP_ID":"9","MESSAGE":null},"Apple TV+":{"NAME_SPACE":3,"APP_ID":"4","MESSAGE":null},"Peacock":{"NAME_SPACE":2,"APP_ID":"88","MESSAGE":null},"Tubi":{"NAME_SPACE":2,"APP_ID":"61","MESSAGE":null},"HBO Max":{"NAME_SPACE":2,"APP_ID":"128","MESSAGE":null}}
const path=require('node:path')
const appVersion=(()=>{
 if(process.env.LOOKOUT_VERSION)return String(process.env.LOOKOUT_VERSION)
 for(const f of [path.join(__dirname,'version.json'),path.join(__dirname,'..','..','package.json')]){
  try{const v=JSON.parse(fs.readFileSync(f,'utf8')).version;if(v)return String(v)}catch{}
 }
 return '1.0.0'
})()
const updater=require('./updater.cjs').create({version:appVersion,onExit:()=>{relay.close();setTimeout(()=>process.exit(0),500)}})
function uninstallExe(){
 const candidates=[
  process.env.LOOKOUT_APP_EXE&&path.join(path.dirname(process.env.LOOKOUT_APP_EXE),'unins000.exe'),
  path.resolve(__dirname,'..','unins000.exe')
 ].filter(Boolean)
 return candidates.find(f=>fs.existsSync(f))||''
}
const prefsDir=path.join(process.env.LOCALAPPDATA,'SmartCastHomeReturn')
const prefFile=path.join(prefsDir,'launcher.json'),photo=path.join(prefsDir,'custom.jpg')
const library=Object.keys(apps)
const builtInWalls=()=>['Lookout','Moonrise','Midnight','Orange','Dust'].filter(w=>w==='Midnight'||fs.existsSync(path.join(__dirname,w+'.jpg')))
const defaultWall=()=>builtInWalls().includes('Lookout')?'Lookout':builtInWalls()[0]
let prefs={apps:library.slice(0,6),wall:defaultWall(),motion:true,transparency:90,accent:false}
const gallery=require('./gallery.cjs'),recorder=require('./film.cjs')
let cachedWall='',syncFailed=false,recording=0,recorded=null,sceneTitle='',sceneAt=0,recordingId=0
function engineState(){
 if(Date.now()-sceneAt>5000){sceneTitle=gallery.currentScene();sceneAt=Date.now()}
 return {sceneTitle,recording:recording?Math.max(1,Date.now()-recording):0,recordingId,recorded,cachedWall,syncFailed}
}
// Runs here rather than in the phone's request, so locking the phone does not stop it. Phones follow it through /state.
function recordWallpaper(){
 if(recording)return
 recording=Date.now();recordingId=recording;recorded=null;sceneAt=0
 const tell=()=>{for(const s of streams)s.write('event: recording\ndata: '+(recording?1:0)+'\n\n')}
 tell();note('Recording the Wallpaper Engine wallpaper')
 gallery.engine(recorder.record).then(name=>{
  settings({...prefs,wall:name})
  recorded={name,moving:gallery.moving().includes(name)};note('Wallpaper saved, '+(recorded.moving?'with':'without')+' movement')
 }).catch(e=>{note('Wallpaper recording: '+e.message);recorded={error:e.message.startsWith('Library full')?e.message:'failed'}})
 .finally(()=>{recording=0;tell();updateGallery()})
}
function updateGallery(){
 cachedWall='';syncFailed=false
 for(const s of streams)s.write('event: gallery\ndata: '+JSON.stringify({wall:prefs.wall,walls:walls(),moving:gallery.moving(),names:gallery.names(),accent:prefs.accent,motion:prefs.motion})+'\n\n')
}
function walls(){return builtInWalls().concat(fs.existsSync(photo)?['Custom']:[],gallery.list())}
function settings(x,write=true){
 if(!Array.isArray(x.apps)||!x.apps.length||x.apps.length>6||x.apps.some(n=>!library.includes(n))||new Set(x.apps).size!==x.apps.length||!walls().includes(x.wall))throw Error('Choose one to six different apps and a wallpaper.')
 const next={transparency:Number.isInteger(x.transparency)&&x.transparency>=0&&x.transparency<=100?x.transparency:prefs.transparency,apps:x.apps,wall:x.wall,motion:typeof x.motion==='boolean'?x.motion:prefs.motion,accent:typeof x.accent==='boolean'?x.accent:prefs.accent}
 if(write){fs.mkdirSync(prefsDir,{recursive:true});fs.writeFileSync(prefFile+'.tmp',JSON.stringify(next));fs.renameSync(prefFile+'.tmp',prefFile)}
 prefs=next
}
if(fs.existsSync(prefFile)){try{const savedPrefs=JSON.parse(fs.readFileSync(prefFile));if(!walls().includes(savedPrefs.wall))savedPrefs.wall=defaultWall();settings(savedPrefs,false)}catch{note('Restored default layout')}}
let prevCpu
function hostStats(){
 const t=os.cpus().reduce((a,c)=>{const v=c.times;a.idle+=v.idle;a.all+=v.user+v.nice+v.sys+v.irq+v.idle;return a},{idle:0,all:0})
 const d=prevCpu&&t.all-prevCpu.all,cpu=d?Math.round(1000*(1-(t.idle-prevCpu.idle)/d))/10:null
 prevCpu=t
 const livePhone=token&&phone.listening&&(connector===browser||phoneTls?.listening)?phoneUrl()+(connector===browser?'/classic':''):null
 const label=tvName||(connector===vizio?'VIZIO TV':'TV Browser')
 const tvModeLabel=connector===vizio?'VIZIO SmartCast':'TV Browser'
 return {cpu,memUsed:os.totalmem()-os.freemem(),memTotal:os.totalmem(),up:Math.round(process.uptime()),tv:ip,tvName:label,tvMode:tvModeLabel,pc:host,phone:livePhone,version:appVersion,localTime:localTime(),wx:weather()}
}
// Weather for the dashboard: location from weather.json in prefsDir, refreshed every 15 minutes
let wx=null,wxAt=0
function weather(){
 if(Date.now()-wxAt<900000)return wx
 wxAt=Date.now()
 let w;try{w=JSON.parse(fs.readFileSync(path.join(prefsDir,'weather.json')))}catch{return wx=null}
 if(!Number.isFinite(w.lat)||!Number.isFinite(w.lon))return wx=null
 fetch('https://api.open-meteo.com/v1/forecast?latitude='+w.lat+'&longitude='+w.lon+'&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=1',{signal:AbortSignal.timeout(8000)})
  .then(r=>r.json()).then(j=>{const c=j.current,d=j.daily;wx={place:String(w.place||'').slice(0,40),temp:Math.round(c.temperature_2m),code:c.weather_code,wind:Math.round(c.wind_speed_10m),hum:c.relative_humidity_2m,hi:Math.round(d.temperature_2m_max[0]),lo:Math.round(d.temperature_2m_min[0])}})
  .catch(()=>{wxAt=Date.now()-840000}) // failed: try again in a minute, keep the last reading
 return wx
}
function wasm(res){
 fs.readFile(__dirname+'/doom/doom.wasm',(e,d)=>{
  if(e)return reply(res,'',404)
  res.writeHead(200,{'Content-Type':'application/wasm','Content-Length':d.length,'Cache-Control':'private, max-age=86400'});res.end(d)
 })
}
function localTime(){
 const now=new Date()
 return now.getTime()-now.getTimezoneOffset()*60000
}
// Keep large inline graphics out of the launch response. Stable URLs allow reuse across sessions.
const graphics=new Map()
function graphic(res,key){
 const data=graphics.get(key)
 if(!data)return reply(res,'',404)
 res.writeHead(200,{'Content-Type':'image/png','Content-Length':data.length,'Cache-Control':'private, max-age=604800, immutable'})
 res.end(data)
}
function render(preview=false,showWaves=false){
 const root=preview?'/preview':'/'+secret+'/0'
 // A function replacement and no "<": titles are strangers' text inside a script.
 let html=page('tv').replace('/*CONFIG*/null',()=>JSON.stringify({...prefs,tvName:tvName||(connector===vizio?'VIZIO TV':'TV Browser'),apps:connector.capabilities.apps?prefs.apps:[],capabilities:connector.capabilities,preview,fallback:connector===vizio?fallback():null,showWaves,localTime:localTime(),walls:walls(),moving:gallery.moving(),names:gallery.names()}).replace(/</g,'\\u003c'))
 html=html.replace(/data:image\/png;base64,([A-Za-z0-9+/=]{4096,})/g,(_,b64)=>{
  const key=crypto.createHash('sha256').update(b64).digest('hex').slice(0,20)
  if(!graphics.has(key)){
   if(graphics.size>=32)graphics.delete(graphics.keys().next().value)
   graphics.set(key,Buffer.from(b64,'base64'))
  }
  return root+'/graphic/'+key
 })
 if(prefs.wall!=='Midnight'&&prefs.wall!=='Custom')html=html.replace('<title>', '<link rel="preload" as="image" href="'+root+'/wall/'+prefs.wall+'"><title>')
 return html.replace('<!--WAVES-->',()=>page('sync')+page('waves').replace('/*RELAY*/false',String(!preview)).replace('/*PROVIDERS*/null',()=>JSON.stringify(waves.clientProviders()).replace(/</g,'\\u003c'))).replace('<!--AI-->',()=>(preview?'':'<script src="'+root+'/paint.js"></script>')+page('ai'))
}
function sendLauncher(req,res,preview=false){
 const page=render(preview,!preview&&wavesLaunch>0&&wavesLaunch===serial&&req.url.endsWith('/'+serial))
 if(!/\bgzip\b/.test(req.headers['accept-encoding']||''))return reply(res,page)
 const data=require('node:zlib').gzipSync(page,{level:3})
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Encoding':'gzip','Content-Length':data.length,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'})
 res.end(data)
}
// The TV asks for parts of a loop, and needs them to start it over.
function film(res,name,range){
 const file=gallery.moving().includes(name)&&gallery.film(name)
 let data;try{data=fs.readFileSync(file)}catch{return reply(res,'',404)}
 const m=/^bytes=(\d+)-(\d*)$/.exec(range||''),from=m?+m[1]:0,to=Math.min(m&&m[2]?+m[2]:Infinity,data.length-1)
 const head={'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':'private, max-age=86400'}
 if(from>to){res.writeHead(416,{'Content-Range':'bytes */'+data.length});return res.end()}
 if(m)head['Content-Range']='bytes '+from+'-'+to+'/'+data.length
 res.writeHead(m?206:200,{...head,'Content-Length':to-from+1});res.end(data.subarray(from,to+1))
}
function image(res,name,range){
 if(name.endsWith('.mp4'))return film(res,name.slice(0,-4),range)
 if(!walls().includes(name)||name==='Midnight')return reply(res,'',404)
 const file=name==='Custom'?photo:gallery.file(name)||path.join(__dirname,name+'.jpg')
 let jpg;try{jpg=fs.readFileSync(file)}catch{return reply(res,'',404)}
 res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':jpg.length,'Cache-Control':name==='Custom'?'private, no-store':'private, max-age=86400'})
 res.end(jpg)
}
let enabled=false,armed=false,serial=0,home=null,current={},same=0,quiet=0,returns=0,checking=false
function valid(a){return connector.valid?.(a)===true}
const vault=require('./vault.cjs')
let retryAt=0,retried=false,firstSend=0
let saved=false,detectedAt=0,sentAt=0,delay=null,verifiedAt=0,unavailable=false,started=false
const agent=new https.Agent({keepAlive:true,maxSockets:3,maxCachedSessions:0,timeout:6000})
function persist(){
 try{vault.save({connector:connector.id,id,ip,tvName,token,cert,secret,enabled,home});saved=true}
 catch{saved=false;note('Cannot save pairing under this Windows account.')}
}
function listenTV(){
 if(lan)return Promise.resolve()
 return new Promise((resolve,reject)=>{
  const server=http.createServer(serve)
  server.once('error',reject)
  server.listen(4176,host,()=>{lan=server;resolve()})
 })
}
let routeChecked=0,failures=0,wakePending=false
async function ensureListener(){
 const address=ip,session=token,next=await route(address)
 if(session!==token||address!==ip)throw Error('Pairing changed')
 if(next===address||next==='0.0.0.0')throw Error('No route to the TV')
 if(lan&&host!==next){
  lan.close();lan.closeAllConnections();lan=null
  agent.destroy()
  note('Network changed. Reconnecting the TV listener.')
 }
 host=next
 if(!lan)await listenTV()
 routeChecked=Date.now()
}
async function restore(){
 try{
  const data=vault.load()
  if(!data)return
  const restored=connectors.find(c=>c.id===(data.connector||'vizio'))
  if(!restored)throw Error()
  connector=restored
  if((connector===vizio&&!data.cert)||!data.token||!net.isIPv4(data.ip)||!data.secret)throw Error()
  ;({id,ip,tvName='',token,cert,secret,enabled,home}=data)
  saved=true;note('Loaded protected pairing')
  await ensureListener()
  if(!tvName&&connector.discover){
   const address=ip,session=token
   connector.discover().then(tvs=>{if(session===token)tvName=tvs.find(t=>t.ip===address)?.name||''}).catch(()=>{})
  }
 }catch{note('Could not restore pairing or TV listener. Check network and port 4176.')}
}
const currentApp=()=>connector.currentApp(put)
async function waitUntil(deadline){
 const ms=deadline-Date.now()
 if(ms>0)await new Promise(resolve=>setTimeout(resolve,ms))
}
const readTV=since=>connector.readTV(put,waitUntil,since)
let timer,earlyPoll=false
function schedule(ms){clearTimeout(timer);timer=setTimeout(tick,ms)}
// Lookout is on screen but not from here (the hosted copy): once this PC is back, show the PC version again
let hostedSince=0,claimed=false
async function claim(a){
 const mine=[...streams].some(r=>r.lookoutTV)
 if(mine||a.id!==connector.launcherId)claimed=false
 if(!enabled||!home||mine||!valid(a)||a.id!==connector.launcherId){hostedSince=0;return false}
 if(!hostedSince)hostedSince=Date.now()
 if(claimed||Date.now()-hostedSince<10000||Date.now()-sentAt<15000)return false
 claimed=true;busy=true;note('Hosted Lookout is showing. Switching to the PC version')
 try{await act('/launch',{})}catch(e){note(e.message)}finally{busy=false}
 return true
}
async function tick(){
 if(checking)return
 if(busy||!token){schedule(600);return}
 if(connector===browser){
  try{if(!lan||Date.now()-routeChecked>15000)await ensureListener()}catch{}
  schedule(4000);return
 }
 checking=true
 const version=serial,key=token
 try{
  if(!lan||unavailable||Date.now()-routeChecked>15000)await ensureListener()
  if(busy||version!==serial||key!==token)return
  let a
  if(enabled&&valid(current)&&Date.now()-verifiedAt<5500){
   a={...current,id:await currentApp()}
  }else{
   a=await readTV();verifiedAt=Date.now()
  }
  if(busy||version!==serial||key!==token)return
  if(unavailable)note('TV connection restored')
  unavailable=false;failures=0
  if(enabled&&home&&a.on===false)wakePending=true
  if(a.id!==current.id||a.input!==current.input||a.on!==current.on){
   note(a.on?'Input '+a.input+' • App '+(a.id||'unknown'):'Standby')
   same=0
  }
 current=a;same++
  if(await claim(a))return
  // Only resume after confirmed standby. Never switch away from an input on wake.
  if(wakePending&&enabled&&home&&valid(a)){
   if(a.input===home.input&&a.id===home.id){
    if(same<2)return
    armed=true
   }
   wakePending=false
  }
  if(enabled&&a.on&&/^HDMI/i.test(a.input)){wakePending=false;armed=true;retryAt=0;return}
  if(!enabled||!home||!valid(a)){retryAt=0;armed=false;return}
  if(a.id!==home.id){
   retryAt=0
   if(same>=2&&Date.now()>=quiet)armed=true
   return
  }
  if((!armed&&!retryAt)||Date.now()<quiet)return
  const retry=!!retryAt
  if(retry&&Date.now()<retryAt)return
  if(retry){retryAt=0;if(retried){note("Home still active. Use Show launcher.");detectedAt=0;return}}
  const t=Date.now()
  // Use the existing settling window for verification instead of adding it to API time.
  const confirm=await readTV(retry?0:t)
  if(!retry)await waitUntil(t+450)
  if(!enabled||busy||version!==serial||key!==token||(!armed&&!retry))return
  if(!confirm.on||confirm.input!==home.input||confirm.id!==home.id){
   current=confirm;same=1;armed=false;return
  }
  busy=true;armed=false
  try{
   if(!retry){detectedAt=t;retried=false;firstSend=Date.now()}
   else{retried=true;note('Home still active. Retrying once')}
   await act('/launch',{automatic:true})
   if(detectedAt)retryAt=Date.now()+2200
  }catch(e){
   if(!retry){retryAt=Date.now()+2500;note('Launch failed. Will recheck Home before retrying.')}
   else{retryAt=detectedAt=0;note('Launch failed twice. Still watching. '+e.message)}
  }
  finally{busy=false}
 }catch(e){if(!busy&&key===token){if(!unavailable)note('TV unavailable. Retrying automatically.')
  unavailable=true;failures++;current={error:e.message};same=0;verifiedAt=0}}
 finally{
  checking=false
  const soon=earlyPoll;earlyPoll=false
  schedule(unavailable?Math.min(5000,750*Math.pow(2,Math.min(failures-1,3))):!enabled?2400:soon?20:!current.on?3000:!valid(current)?400:200)
 }
}
const streams=new Set()
function stream(res,isTV=false){
 res.lookoutTV=isTV
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'})
 streams.add(res)
 res.write('data: '+prefs.transparency+'\n\n')
 res.on('close',()=>streams.delete(res))
}
setInterval(()=>{for(const r of streams)r.write(': keepalive\n\n')},20000).unref()
// Phone controller: http://<this PC>:4177/<code> on the home network; presses are relayed to the TV page as 'pad' events on the style stream
let phoneCode,tvMode='',phoneStarted=false
function enablePhone(){
 if(phoneStarted)return
 phoneStarted=true
try{phoneCode=JSON.parse(fs.readFileSync(path.join(prefsDir,'phone.json'))).code}catch{}
if(!/^[0-9a-f]{8}$/.test(phoneCode||'')){phoneCode=crypto.randomBytes(4).toString('hex');try{fs.mkdirSync(prefsDir,{recursive:true});fs.writeFileSync(path.join(prefsDir,'phone.json'),JSON.stringify({code:phoneCode}))}catch{}}
 phone.listen(4177,'0.0.0.0')
 startPhone()
}
const phoneUrl=()=>host&&phoneCode?'http://'+host+':4177/'+phoneCode:null
const homeNet=a=>/^(::ffff:)?(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(a||'')
// The hosted app (LookoutCloud) is the one phone app: it uses this PC while it answers, and the TV directly when it does not
const HOSTED='https://lookout-tv.pages.dev'
function fallback(){
 let w={};try{w=JSON.parse(fs.readFileSync(path.join(prefsDir,'weather.json')))}catch{}
 return HOSTED+'/tv/#o='+new Date().getTimezoneOffset()+(Number.isFinite(w.lat)&&Number.isFinite(w.lon)?'&wx='+encodeURIComponent(w.lat+','+w.lon+','+String(w.place||'').slice(0,40)):'')
}
async function phoneHandler(req,res){
 if(req.headers.origin===HOSTED&&homeNet(req.socket.remoteAddress)){
  res.setHeader('Access-Control-Allow-Origin',HOSTED)
  if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Private-Network':'true','Access-Control-Max-Age':'600'});return res.end()}
 }
 if(req.method==='GET'&&!/\/(state|wall|favicon)/.test(req.url))note('Phone page '+(homeNet(req.socket.remoteAddress)?'':'REFUSED, not a home address, ')+'from '+String(req.socket.remoteAddress).replace('::ffff:','')+(req.url.split('/')[1]===phoneCode?'':' (wrong code)'))
 if(!homeNet(req.socket.remoteAddress)||req.url.split('/')[1]!==phoneCode)return reply(res,'',404)
 if(req.url.startsWith('/'+phoneCode+'/gallery')){
  if(req.headers.origin!==HOSTED||!req.socket.encrypted)return reply(res,'',403)
  const route=req.url.split('/').slice(2)
  if(req.method==='GET'&&route[0]==='gallery'&&route.length===2){
   if(route[1].endsWith('.mp4'))return film(res,route[1].slice(0,-4),req.headers.range)
   if(walls().includes(route[1]))return image(res,route[1])
   try{
    const [file,type,builtin]=gallery.source(route[1])
    if(fs.statSync(file).size>16000000)throw Error()
    const data=fs.readFileSync(file)
    if(builtin){res.setHeader('Access-Control-Expose-Headers','X-Builtin');res.setHeader('X-Builtin',builtin)}
    res.writeHead(200,{'Content-Type':'image/'+type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
    return res.end(data)
   }catch{return reply(res,'',404)}
  }
  if(req.method!=='POST'||req.headers['content-type']!=='application/json')return reply(res,'',403)
  try{
   const b=await body(req,1600000)
   if(b.action==='remove'){
    if(!gallery.list().includes(b.name))throw Error()
    if(prefs.wall===b.name)settings({...prefs,wall:defaultWall()})
    gallery.remove(b.name)
   }else if(b.action==='icons'){
    settings({...prefs,accent:b.accent===true})
   }else if(b.action==='engine'){
    // If this fails the phone saves the preview still instead.
    recordWallpaper()
    return reply(res,{ok:true,walls:walls(),wall:prefs.wall,moving:gallery.moving(),names:gallery.names(),recording:1})
   }else if(b.action==='add'){
    const name=gallery.add(b.photo,b.type)
    settings({...prefs,wall:name})
   }else throw Error()
   updateGallery()
   return reply(res,{ok:true,walls:walls(),wall:prefs.wall,moving:gallery.moving(),names:gallery.names()})
  }catch(e){return reply(res,{ok:false,error:e.message.startsWith('Library full')?e.message:'Could not save this change.'})}
 }
 if(req.method==='POST'&&req.url==='/'+phoneCode+'/waves'){
  try{
   const hosted=req.headers.origin===HOSTED
   if(req.headers['content-type']!=='application/json'||(!hosted&&req.headers.origin!=='http://'+req.headers.host))return reply(res,'',403)
   const {action,q}=await body(req,500)
   if(!['open','filter','back','pc'].includes(action)||(hosted&&action==='pc'))return reply(res,'',400)
   const targets=[...streams].filter(r=>r.lookoutTV&&!r.destroyed)
   if(action==='open'&&connector.capabilities.launch&&(!targets.length||current.id!==connector.launcherId)){
    if(busy||!token)return reply(res,{ok:false})
    busy=true
    try{await act('/launch',{waves:true});return reply(res,{ok:true})}finally{busy=false}
   }
   for(const r of targets)r.write('event: waves\ndata: '+JSON.stringify({action,q:String(q||'').slice(0,50)})+'\n\n')
   return reply(res,{ok:!!targets.length})
  }catch{return reply(res,{ok:false})}
 }
 // The short address opens the hosted app and links it to this PC (the part after # never leaves the phone). /classic is the old PC-only remote.
 if(req.method==='GET'&&req.url==='/'+phoneCode+'/classic')return reply(res,page('phone')+(connector===browser?'<style>[data-v],#slider,[data-app],[data-go="apps"],#a-apps,.a-lab{display:none!important}</style>':''))
 if(req.method==='GET'&&req.url==='/'+phoneCode){res.writeHead(302,{Location:HOSTED+'/#pc='+host+'/'+phoneCode,'Cache-Control':'no-store'});return res.end()}
 if(req.method==='POST'&&req.url==='/'+phoneCode+'/wallpaper'){
  let b;try{b=await body(req,200)}catch{return reply(res,'',400)}
  if(!walls().includes(b.name))return reply(res,'',400)
  settings({...prefs,wall:b.name});for(const r of streams)r.write('event: wall\ndata: '+b.name+'\n\n')
  return reply(res,{ok:true})
 }
 // mode is the Lookout screen ('' home, dash, night, doom); app means the page is hidden behind an app or input
 if(req.method==='GET'&&req.url==='/'+phoneCode+'/state')return reply(res,{tv:[...streams].filter(r=>r.lookoutTV).length,walls:walls(),moving:gallery.moving(),names:gallery.names(),...engineState(),motion:prefs.motion,accent:prefs.accent,mode:info.event==='hidden'||info.visibility==='hidden'?'app':tvMode,wall:prefs.wall,apps:connector.capabilities.apps?prefs.apps:[],more:(connector.capabilities.apps?['Apple TV+','HBO Max']:[]).filter(n=>!prefs.apps.includes(n))})
 if(req.method==='GET'&&req.url.split('?')[0]==='/'+phoneCode+'/wall')return image(res,prefs.wall)
 if(req.method==='POST'&&req.url==='/'+phoneCode+'/vol'){
  if(!connector.capabilities.volume)return reply(res,{ok:false})
  let b;try{b=await body(req,100)}catch{return reply(res,'',400)}
  if(!['down','up','mute','get'].includes(b.v)&&!(b.v==='set'&&Number.isInteger(b.n)&&b.n>=0&&b.n<=100))return reply(res,'',400)
  try{
   return reply(res,{ok:true,level:await connector.volume(put,b)})
  }catch(e){note('Volume: '+e.message);return reply(res,{ok:false})}
 }
 // Check page: can the phone reach the TV's own API directly (the step toward running without this PC)?
 if(req.method==='GET'&&req.url==='/'+phoneCode+'/tvcheck')return reply(res,page('tvcheck').split('TV_ADDRESS').join(net.isIPv4(ip||'')?ip:''))
 if(req.method==='POST'&&req.url==='/'+phoneCode+'/tvcheck'){
  let b;try{b=await body(req,600)}catch{return reply(res,'',400)}
  note('Phone to TV check: '+(b.ok?'OK in '+Number(b.ms)+' ms':'failed '+String(b.err||'').slice(0,60))+' • secure '+!!b.secure+' • '+String(b.ua||'').replace(/[^\w .;()\/,-]/g,'').slice(0,70))
  return reply(res,{ok:true})
 }
 if(req.method==='POST'&&req.url==='/'+phoneCode+'/app'){
  if(!connector.capabilities.launch)return reply(res,{ok:false})
  let b;try{b=await body(req,200)}catch{return reply(res,'',400)}
  if(b.name==='Lookout'){
   if(busy||!token)return reply(res,{ok:false})
   busy=true
   try{await act('/launch',{go:['dash','night','doom','ai'].includes(b.go)?b.go:''});return reply(res,{ok:true})}catch(e){note(e.message);return reply(res,{ok:false})}finally{busy=false}
  }
  if(!library.includes(b.name)&&!/^HDMI [12]$/.test(b.name))return reply(res,'',400)
  return reply(res,{ok:await open(b.name)})
 }
 if(req.method==='POST'&&req.url==='/'+phoneCode+'/key'){
  try{
   const b=await body(req,200)
   if(!['down','up'].includes(b.t)||!Number.isInteger(b.k)||b.k<1||b.k>255)throw Error()
   const m='event: pad\ndata: '+JSON.stringify({t:b.t,k:b.k,r:!!b.r})+'\n\n'
   for(const r of streams)r.write(m)
   return reply(res,{ok:true,tv:streams.size})
  }catch{return reply(res,'',400)}
 }
 reply(res,'',404)
}
const phone=http.createServer(phoneHandler)
phone.on('error',e=>note('Phone controller is off: '+e.message))
// https copy of the phone page on 4178: the hosted phone app is a secure page and may only talk to secure addresses.
// Self-signed certificate in prefsDir (phone-cert.pem / phone-key.pem), so the phone shows a warning once.
let phoneTls=null
async function startPhone(){
 try{
  phoneTls=https.createServer(await setup.phoneCredentials(prefsDir),phoneHandler)
  phoneTls.on('error',e=>note('Secure phone page is off: '+e.message))
  phoneTls.listen(4178,'0.0.0.0')
 }catch(e){note('Phone setup failed: '+e.message)}
}
// Launch an app or HDMI input on the TV (from the Lookout page or the phone remote)
async function open(name){
 if(!connector.capabilities.apps)return false
 const port=/^HDMI [12]$/.test(name)
 if(busy)return false
 busy=true
 try{const start=Date.now();detectedAt=retryAt=0;armed=false;quiet=Date.now()+1400;if(port){await connector.hdmi(put,name.slice(-1));verifiedAt=0}else await connector.openApp(put,apps[name]);note(name+' acknowledged in '+(Date.now()-start)+' ms');return true}catch(e){note(e.message);return false}finally{busy=false}
}
async function serve(req,res){
 if(connector===browser){
  if(req.headers.host!==host+':4176')return reply(res,'',403)
  if(invite&&req.method==='GET'&&req.url==='/'){
   if(assistance&&req.socket.remoteAddress!==assistance.ip)return reply(res,'',403)
   if(assistance)assistance.status='code'
   return invite.display(req,res,reply)
  }
  if(!token||req.socket.remoteAddress!==ip||browser.cookie(req)!==token)return reply(res,'',403)
  if(req.method==='GET'&&req.url==='/ready')return reply(res,{ok:true})
  if(req.method==='GET'&&req.url==='/'){
   res.writeHead(302,{Location:'/'+secret+'/'+serial,'Cache-Control':'no-store'});return res.end()
  }
 }
 if(req.socket.remoteAddress!==ip)return reply(res,'',403)
 const parts=req.url.split('/')
 if(req.method==='GET'&&parts[1]===secret&&/^\d+$/.test(parts[2])&&parts[3]==='waves'){
  if(parts.length===6&&parts[4]==='stream'&&parts[2]===String(serial))return relay.serve(parts[5],res)
  if(parts.length===6&&parts[4]==='details')return reply(res,await waves.details(parts[5]))
  if(parts.length===6&&parts[4]==='search')return reply(res,await waves.search(parts[5]))
  if(parts.length===6&&parts[4]==='seasons')return reply(res,{rows:await waves.seasons(parts[5])})
  if(parts.length===4)return reply(res,await waves.catalogue())
  if(parts.length===5)return waves.cover(res,parts[4])
 }
 if(req.method==='GET'&&parts[1]===secret&&parts[2]==='0'&&parts[3]==='graphic'&&parts.length===5)return graphic(res,parts[4])
 // Asked for between the tiles and the rest of the page: waiting on it lets the TV draw what it already has.
 if(req.method==='GET'&&parts[1]===secret&&parts[2]==='0'&&parts[3]==='paint.js'){await new Promise(done=>setTimeout(done,30));res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});return res.end()}
 if(req.method==='GET'&&parts[1]===secret&&parts[2]==='0'&&parts[3]==='doom.wasm'&&parts.length===4)return wasm(res)
 if(req.method==='GET'&&parts[1]===secret&&/^\d+$/.test(parts[2])&&parts.length===4&&parts[3]==='style')return stream(res,true)
 if(req.method==='GET'&&parts[1]===secret&&/^\d+$/.test(parts[2])&&parts[3]==='wall'&&parts.length===5)return image(res,parts[4],req.headers.range)
 if(!req.url.startsWith('/'+secret+'/')||!/^\d+$/.test(req.url.split('/')[2])||req.url.split('/').length!==3)return reply(res,'',404)
 if(req.method==='GET'){loaded=true;note('TV requested the page');return sendLauncher(req,res)}
 if(req.method!=='POST')return reply(res,'',405)
 try{
  const b=await body(req)
  
  if(b.event==='wavesRelay'&&req.headers['x-lookout']==='waves'&&req.url.endsWith('/'+serial))return reply(res,await relay.handle(b))
  if(b.event==='wavesPlace'&&req.headers['x-lookout']==='waves'&&req.url.endsWith('/'+serial))return reply(res,{ok:waves.savePlace(b)})
  if(b.event==='wavesSeasons'){note('1Waves • '+Number(b.count)+' seasons loaded');return reply(res,{ok:true})}
  if(b.event==='wavesReady'){note('1Waves • '+Number(b.total)+' titles • player sandbox '+(b.frame?'available':'unavailable'));return reply(res,{ok:true})}
  if(b.event==='wavesPC'&&req.headers['x-lookout']==='waves'&&req.url.endsWith('/'+serial))return reply(res,{ok:await waves.firefox(b.path,b.season,b.episode)})
  if(b.event==='clock')return reply(res,{localTime:localTime(),transparency:prefs.transparency})
  if(b.event==='stats')return reply(res,hostStats())
  if(b.event==='ai')return reply(res,ais.read())
  if(b.event==='navigation'){
   if(Number.isFinite(b.ms)&&b.ms>=0&&b.ms<2000)note('Navigation to next frame callback '+Math.round(b.ms)+' ms')
   return reply(res,{ok:true})
  }
  if(b.event==='timing'){
   note('TV frame interval '+Number(b.frame)+' ms')
   if(b.paint>0)note('TV first paint '+Number(b.paint)+' ms')
   return reply(res,{ok:true})
  }
  if(b.event==='film'){note('Wallpaper loops '+(b.how==='by itself'?b.how:'with a restart'));return reply(res,{ok:true})}
  if(b.event==='cachedWall'){
   if(req.url.endsWith('/'+serial)&&b.name===prefs.wall){
    syncFailed=!!b.failed
    cachedWall=syncFailed?'':b.name
   }
   return reply(res,{ok:true})
  }
  if(b.event==='style')return reply(res,{transparency:prefs.transparency})
  if(b.event==='wall'){settings({...prefs,wall:b.name});return reply(res,{ok:true})}
  const port=b.event==='input'&&/^HDMI [12]$/.test(b.name)
  if(port||(b.event==='app'&&prefs.apps.includes(b.name)))return reply(res,{ok:await open(b.name)})
  if(b.event==='mode'){tvMode=['dash','night','doom','ai'].includes(b.mode)?b.mode:'';return reply(res,{ok:true})}
  if(b.event==='open'){tvMode=''
   if(b.run>0)note('TV load: page received '+Number(b.page)+' ms • tiles ready '+Number(b.run)+' ms')
   if(detectedAt&&req.url.endsWith('/'+serial)){
    returns++;retryAt=0
    delay={toCommand:firstSend-detectedAt,toPage:Date.now()-detectedAt}
    note('Home to page '+delay.toPage+' ms • Command sent at '+delay.toCommand+' ms')
    detectedAt=0
   }else note('Page started'+(sentAt&&req.url.endsWith('/'+serial)?' • '+(Date.now()-sentAt)+' ms from command':''))
  }
  if(b.event==='hidden'&&enabled){if(checking)earlyPoll=true;else schedule(20)}
  if(b.event==='key')note('Remote: '+String(b.key).slice(0,36))
  if(b.event==='visibility')note('Page '+b.visibility)
  info=b;last=Date.now();reply(res,{ok:true})
 }catch{reply(res,'',400)}
}
async function act(path,b){
 if(path==='/engine'){
  if(!token)throw Error('Connect your TV first.')
  recordWallpaper()
  return 'Saving the first monitor’s wallpaper…'
 }
 
 if(path==='/transparency'){
  const n=b.transparency
  if(!Number.isInteger(n)||n<0||n>100)throw Error('Choose 0 to 100 percent.')
  settings({...prefs,transparency:n})
  for(const r of streams)r.write('data: '+n+'\n\n')
  return 'Saved'
 }
 if(path==='/layout'){
  if(b.photo){
   if(typeof b.photo!=='string'||!b.photo.startsWith('data:image/jpeg;base64,/9j/'))throw Error('Select an image first.')
   fs.mkdirSync(prefsDir,{recursive:true})
   fs.writeFileSync(photo,Buffer.from(b.photo.split(',')[1],'base64'))
  }
  settings(b);updateGallery();return connector.capabilities.launch?'Saved. Choose Open on TV to refresh your apps.':'Layout saved.'
 }
 if(path==='/cancel'&&!token){
  closeTV();connector=vizio;challenge=cert=null;agent.destroy();return 'Choose a TV.'
 }
 if(path==='/browser'&&!token){
  const brand=b.connector
  if(brand&&(!Object.hasOwn(assist.brands,brand)||!setup.local(b.ip)))throw Error('Choose a TV on this network.')
  closeTV();agent.destroy();reset()
  connector=browser;tvName=brand?assist.brands[brand]:'TV browser';ip=challenge=cert=null;home=null;enabled=armed=false
  const addresses=setup.interfaces().map(a=>a.address)
  const preferred=await route(brand?b.ip:'192.0.2.1').catch(()=>null)
  host=addresses.includes(preferred)?preferred:addresses[0]
  if(!host)throw Error('Connect this PC to your home network first.')
  if(brand&&addresses.includes(b.ip))throw Error('Choose your TV instead of this PC.')
  await listenTV()
  invite=browser.invite();challenge='browser'
  if(brand){
   const attempt=assistance={brand,ip:b.ip,status:'approve'}
   attempt.cancel=assist.open(brand,b.ip,'http://'+host+':4176/',status=>{
    if(assistance===attempt&&attempt.status!=='code')attempt.status=status
   })
  }
  inviteTimer=setTimeout(()=>{if(invite){closeTV();challenge=null;connector=vizio}},300000)
  return 'Open the address on your TV.'
 }
 if(path==='/forget'){
  vault.clear();closeTV();connector=vizio;tvName='';ip=host=undefined;relay.close()
  saved=false;id=crypto.randomUUID();secret=crypto.randomBytes(16).toString('hex')
  enabled=armed=false;token=challenge=cert=home=null;current={};agent.destroy();reset()
  return 'Local pairing removed. Pair again when ready.'
 }
 if(path==='/learn'&&token&&connector.capabilities.automatic){
  const a=await readTV()
  if(!valid(a)||a.id!==current.id||same<2||a.input!==current.input||['4/17','5/1','3/1'].includes(a.id))throw Error('Wait on Vizio Home until its app ID and input are stable.')
  home=a;enabled=true;armed=false;note('Learned Home '+a.id);persist()
  try{await act('/launch',{})}catch(e){enabled=false;throw e}
  return 'Check the launcher appears, then press Home to test.'
 }
 if(path==='/enable'&&home){enabled=true;armed=false;persist();return 'Watching for the next return to Home.'}
 if(path==='/pause'){wakePending=false;retryAt=detectedAt=0;enabled=false;armed=false;persist();note('Paused');return 'Paused. You can use Vizio Home.'}
 if(path==='/quit'){relay.close();setTimeout(()=>process.exit(0),200);return 'Controller stopped.'}
 if(path==='/start'){
  if(token)throw Error('Remove the current pairing before connecting another TV.')
  const next=connectors.find(c=>c.id===(b.connector||'vizio')&&c.start)
  if(!next)throw Error('Unsupported TV type.')
  if(!setup.local(b.ip))throw Error('Enter a private IPv4 address like 192.168.1.42.')
  closeTV();connector=next
  enabled=armed=false;home=null;same=0;current={};ip=b.ip;token=challenge=cert=null;reset()
  tvName=typeof b.name==='string'?b.name.trim().slice(0,64):''
  agent.destroy()
  host=await route(ip)
  if(host===ip)throw Error('That is this PC. Use the TV address.')
  challenge=await connector.start(put,id);return 'Enter the four digits shown on the TV.'
 }
 if(path==='/pair'){
  if(challenge==null||!/^\d{4}$/.test(b.pin))throw Error('Start pairing and enter the four-digit PIN.')
  if(connector===browser){
   const match=invite.pair(b.pin)
   stopAssist()
   ip=match.ip;token=match.token;serial=Date.now();invite=null;clearTimeout(inviteTimer)
  }else token=await connector.pair(put,id,b.pin,challenge)
  challenge=null;home=connector.home||null;enabled=connector.capabilities.automatic;persist();enablePhone();schedule(100)
  return saved?'Pairing saved.':'Paired for this session only.'
 }
 if(path==='/launch'&&token&&connector.capabilities.launch){
  if(!b.automatic){wakePending=false;detectedAt=retryAt=0}
  await ensureListener()
  last=0;loaded=false;armed=false;quiet=Date.now()+1200;serial=Date.now();wavesLaunch=b.waves?serial:0
  sentAt=Date.now()
  if(!detectedAt||sentAt-detectedAt>15000)detectedAt=0
  await connector.launch(put,'http://'+host+':4176/'+secret+'/'+serial+(b.go?'#go='+b.go:''))
  note('Launch accepted');return 'Opening Lookout on your TV…'
 }
 throw Error('Start pairing first.')
}
const pc=http.createServer(async(req,res)=>{
 if(!started)return reply(res,'Starting…',503)
 if(req.headers.host!==origin.slice(7))return reply(res,'',403)
 if(req.method==='GET'){
  if(req.url==='/try')return trial.send(res,trial.page())
  if(req.url==='/')return reply(res,page('pc').replace('TV_ADDRESS',ip||(net.isIPv4(process.argv[2])?process.argv[2]:'')))
  
  if(req.url.startsWith('/preview/waves/details/'))return reply(res,await waves.details(req.url.split('/')[4]))
  if(req.url.startsWith('/preview/waves/search/'))return reply(res,await waves.search(req.url.split('/')[4]))
  if(req.url.startsWith('/preview/waves/seasons/'))return reply(res,{rows:await waves.seasons(req.url.split('/')[4])})
  if(req.url==='/preview/waves')return reply(res,await waves.catalogue())
  if(req.url.startsWith('/preview/waves/'))return waves.cover(res,req.url.split('/')[3])
  if(req.url==='/preview/style')return stream(res)
  if(req.url==='/preview')return sendLauncher(req,res,true)
  if(req.url==='/preview/doom.wasm')return wasm(res)
  if(req.url==='/preview/stats')return reply(res,hostStats())
  if(req.url==='/preview/ai')return reply(res,ais.read())
  if(req.url.startsWith('/preview/graphic/'))return graphic(res,req.url.split('/')[3])
  if(req.url==='/signin')return reply(res,{enabled:signin.enabled()})
  if(req.url.startsWith('/preview/wall/'))return image(res,req.url.split('/')[3],req.headers.range)
  if(req.url==='/layout')return reply(res,{...prefs,library,walls:walls(),moving:gallery.moving(),names:gallery.names(),cachedWall})
  if(req.url==='/phone-link'){
   if(!token||!phoneUrl()||(connector!==browser&&!phoneTls?.listening)||!phone.listening)return reply(res,{error:'Phone remote unavailable. Check Activity for details.'},503)
   const url=phoneUrl()+(connector===browser?'/classic':'')
   try{return reply(res,{url,qr:await require('qrcode').toDataURL(url,{width:220,margin:4})})}
   catch{return reply(res,{url})}
  }
  if(req.url==='/watch/providers/export'){
   const raw=waves.exportProviders()
   if(!raw)return reply(res,{error:'No Watch providers configured.'},404)
   res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="providers.json"','Cache-Control':'no-store'})
   return res.end(raw)
  }
  if(req.url==='/state')return reply(res,{
   version:appVersion,canUninstall:Boolean(uninstallExe()),update:updater.state(),watchProviders:waves.providerSummary(),
   tvName,connector:connector.id,capabilities:connector.capabilities,assistance:assistance?.status,
   engine:token?{...engineState(),wall:prefs.wall}:null,
   browserUrl:connector===browser&&host?'http://'+host+':4176/':null,
   connected:online()&&(connector===browser||current.id===connector.launcherId),
   phoneHost:token&&phone.listening&&(connector===browser||phoneTls?.listening)?host:null,
   saved,delay,enabled,armed,home,current,same,returns,loaded,
   age:last?Math.round((Date.now()-last)/1000):null,info,log,stage:token?2:challenge!=null?1:0,ip
  })
  return reply(res,'',404)
 }
 if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return reply(res,'',403)
 if(req.url.startsWith('/try/')){
  try{
   const {key}=await body(req,200)
   return reply(res,await trial.action(visits,req.url,key))
  }catch(e){return reply(res,{error:e.message},400)}
 }
 if(req.url==='/discover'&&!token){
  try{
   searching??=Promise.allSettled([assist.discover(),...connectors.filter(c=>c.discover).map(async c=>
    (await c.discover()).map(tv=>({...tv,connector:c.id})))]).then(groups=>{
     const found=new Map()
     for(const result of groups)if(result.status==='fulfilled')for(const tv of result.value)found.set(tv.ip,tv)
     return [...found.values()]
    }).finally(()=>{searching=null})
   return reply(res,{tvs:await searching})
  }catch{return reply(res,{error:'Discovery unavailable. Enter your TV address below.'},503)}
 }
 if(req.url==='/watch/providers'){
  try{
   const b=await body(req,65536)
   if(b.clear)return reply(res,{message:'Watch providers cleared.',watchProviders:waves.clearProviders()})
   if(typeof b.url==='string')return reply(res,{message:'Watch providers updated from URL.',watchProviders:await waves.fetchProviders(b.url)})
   if(b.config&&typeof b.config==='object')return reply(res,{message:'Watch providers imported.',watchProviders:waves.saveProviders(b.config)})
   return reply(res,{error:'Provide an HTTPS URL or a valid providers.json file.'},400)
  }catch(e){return reply(res,{error:e.message},400)}
 }
 if(req.url==='/update/check'){
  try{return reply(res,{update:await updater.check({force:true})})}
  catch(e){return reply(res,{error:e.message},500)}
 }
 if(req.url==='/update/install'){
  try{return reply(res,await updater.install())}
  catch(e){return reply(res,{error:e.message},400)}
 }
 if(req.url==='/uninstall'){
  const unins=uninstallExe()
  if(!unins)return reply(res,{error:'Uninstaller is only available for installed copies of Lookout.'},400)
  try{
   const child=spawn(unins,[],{detached:true,stdio:'ignore',windowsHide:false})
   child.unref()
   relay.close()
   setTimeout(()=>process.exit(0),500)
   return reply(res,{message:'Opening the Lookout uninstaller…'})
  }catch(e){return reply(res,{error:'Could not start the uninstaller: '+e.message},500)}
 }
 if(busy)return reply(res,{error:'Controller busy. Try again.'},409)
 if(req.url==='/signin'){
  try{await signin.set((await body(req,150)).enabled);return reply(res,{enabled:signin.enabled()})}
  catch(e){return reply(res,{error:e.message},400)}
 }
 busy=true
 try{reply(res,{message:await act(req.url,await body(req,req.url==='/layout'?3000000:32768))})}
 catch(e){reply(res,{error:e.code==='EADDRINUSE'?'PC port 4176 is busy. Close the other test window.':e.message})}
 finally{busy=false}
})
pc.on('error',e=>{
 if(e.code==='EADDRINUSE'&&process.argv.includes('--sign-in'))process.exit(0)
 throw e
})
const begin=()=>
pc.listen(50690,'127.0.0.1',async()=>{
 origin='http://127.0.0.1:'+pc.address().port
 await restore()
 const manual=!process.argv.includes('--sign-in')&&!process.env.NO_OPEN
 if(process.platform==='win32'){
  const tray=spawn(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-STA','-File',path.join(__dirname,'tray.ps1'),String(process.pid),...(manual&&saved?['-Announce']:[])],{windowsHide:true,stdio:'ignore'})
  tray.on('error',()=>note('Could not start tray icon'))
  tray.on('exit',()=>note('Tray icon closed'))
 }
 started=true;schedule(100)
 if(token)enablePhone()
 if(!process.env.LOOKOUT_NO_UPDATE_CHECK){
  setTimeout(()=>{updater.check().catch(()=>{});waves.refreshSavedProviders().catch(()=>{})},5000).unref()
  setInterval(()=>{updater.check().catch(()=>{});waves.refreshSavedProviders().catch(()=>{})},6*3600000).unref()
 }
 console.log('Lookout '+appVersion+'  |  Open '+origin)
 if(process.platform==='win32'&&manual&&!saved)require('node:child_process').spawn('cmd.exe',['/d','/c','start',origin],{windowsHide:true})
})
if(process.argv.includes('--sign-in'))signin.atHome().then(home=>home?begin():process.exit(0));else begin()

// Guest sessions never load the controller, vault, gallery, Watch or AI modules.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto')
const {local,interfaces}=require('./setup.cjs')
const read=file=>fs.readFileSync(path.join(__dirname,file))
const walls=['Lookout','Moonrise','Midnight','Orange','Dust'].filter(w=>w==='Midnight'||fs.existsSync(path.join(__dirname,w+'.jpg')))
function demo(){
 const pictures={}
 for(const w of walls)if(w!=='Midnight')pictures[w]='data:image/jpeg;base64,'+read(w+'.jpg').toString('base64')
 const config={preview:true,trial:true,apps:['YouTube','Netflix','Prime Video','Disney+','Hulu','Plex'],wall:'Lookout',walls,pictures,accent:true,transparency:90}
 // The sandbox has an opaque origin and no permission to contact the network.
 const policy='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'">'
 return read('tv.html').toString().replace('<title>',policy+'<title>').replace('/*CONFIG*/null',()=>JSON.stringify(config))
}
function page(guest=false,standalone=false){
 const content=demo().replaceAll('&','&amp;').replaceAll('"','&quot;')
 return read('try.html').toString().replace('/*GUEST*/false',String(guest)).replace('/*STANDALONE*/false',String(standalone)).replace('DEMO_CONTENT',()=>content)
}
function send(res,data,status=200){
 res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'})
 res.end(data)
}
// One short-lived listener per controller. A second request cannot take over an active visit.
function create(allowed=local){
 let session
 function end(s){
  if(!s||s!==session)return
  clearTimeout(s.timer);session=null
  s.server.close();s.server.closeAllConnections()
 }
 async function share(host){
  if(!allowed(host))throw Error('Connect to your home network first.')
  if(session)throw Error('A trial is already open. End it in the other tab or wait for it to expire.')
  const s=session={key:crypto.randomBytes(16).toString('hex'),link:'/'+crypto.randomBytes(5).toString('hex')}
  const expire=ms=>{clearTimeout(s.timer);s.timer=setTimeout(()=>end(s),ms);s.timer.unref()}
  s.server=http.createServer((req,res)=>{
   const peer=req.socket.remoteAddress
   if(req.method!=='GET'||req.headers.host!==s.address||!allowed(peer)||s!==session)return send(res,'',403)
   if(req.url===s.link&&!s.peer){
    s.peer=peer;expire(30*60000)
    return send(res,page(true))
   }
   if(req.url===s.link+'/active'&&s.peer===peer)return send(res,'ok')
   send(res,'This invitation has expired or was already used.',410)
  })
  try{
   await new Promise((resolve,reject)=>{s.server.once('error',reject);s.server.listen(0,host,resolve)})
   s.address=host+':'+s.server.address().port
   expire(300000)
   return {url:'http://'+s.address+s.link,key:s.key}
  }catch(e){end(s);throw e}
 }
 return {share,stop(key){if(session&&key===session.key)end(session)},active(key){return !!session&&key===session.key}}
}
async function action(visits,route,key){
 if(route==='/try/share'){
  const addresses=interfaces().map(a=>a.address)
  const host=await new Promise(resolve=>{
   const sock=require('node:dgram').createSocket('udp4')
   function done(address){sock.close();resolve(addresses.includes(address)?address:addresses[0])}
   sock.once('error',()=>done())
   // Ask Windows which interface it would route through. No datagram is sent.
   sock.connect(80,'192.0.2.1',()=>done(sock.address().address))
  })
  return visits.share(host)
 }
 if(route==='/try/end')visits.stop(key)
 return {active:visits.active(key)}
}
module.exports={page,create,send,action}

// A separate, dependency-free entry point for trying Lookout before setup.
if(require.main===module){
 const visits=create()
 let origin,closing
 const server=http.createServer(async(req,res)=>{
  if(req.headers.host!==origin.slice(7))return send(res,'',403)
  if(req.method==='GET'&&req.url==='/try'){
   clearTimeout(closing)
   return send(res,page(false,true))
  }
  if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json'||!req.url.startsWith('/try/'))return send(res,'',403)
  try{
   let body=''
   for await(const data of req){body+=data;if(body.length>200)throw Error('Request too long')}
   const {key}=JSON.parse(body)
   if(req.url==='/try/close'){
    visits.stop(key)
    closing=setTimeout(()=>process.exit(0),1800)
    return send(res,'{}')
   }
   send(res,JSON.stringify(await action(visits,req.url,key)))
  }catch(e){send(res,JSON.stringify({error:e.message}),400)}
 })
 server.listen(0,'127.0.0.1',()=>{
  origin='http://127.0.0.1:'+server.address().port
  const url=origin+'/try'
  if(process.env.NO_OPEN)console.log(url)
  else require('node:child_process').spawn('explorer.exe',[url],{windowsHide:true})
 })
 setTimeout(()=>process.exit(0),3600000).unref()
}


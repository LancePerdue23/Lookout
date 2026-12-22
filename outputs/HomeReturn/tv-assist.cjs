// Use the TV's remote-control API only to open the normal browser invitation.
// Keep control credentials out of the browser pairing and never use them for trials.
const dgram=require('node:dgram'),{local,interfaces}=require('./setup.cjs')
const services={
 lg:'urn:lge-com:service:webos-second-screen:1',
 samsung:'urn:samsung.com:service:MainTVAgent2:1',
 renderer:'urn:schemas-upnp-org:device:MediaRenderer:1'
}
const brands={lg:'LG webOS',samsung:'Samsung TV'}
function parse(data,ip){
 if(!local(ip)||data.length>8192)return
 const lines=data.toString().split(/\r?\n/)
 if(!/^HTTP\/1\.[01] 200\b/.test(lines.shift()))return
 const headers={}
 for(const line of lines){
  const i=line.indexOf(':')
  if(i>0)headers[line.slice(0,i).toLowerCase()]=line.slice(i+1).trim()
 }
 const st=(headers.st||'').toLowerCase()
 const server=headers.server||''
 let brand
 if(st===services.lg||st===services.renderer.toLowerCase()&&/webos/i.test(server))brand='lg'
 if(st===services.samsung.toLowerCase()||st===services.renderer.toLowerCase()&&/samsung/i.test(server))brand='samsung'
 // Ignore LOCATION entirely. Only offer the peer that sent a matching response.
 if(brand)return {ip,name:brands[brand],connector:brand}
}
async function discover(){
 const found=new Map()
 await Promise.all(interfaces().map(({address})=>new Promise(resolve=>{
  const sock=dgram.createSocket('udp4')
  const timer=setTimeout(done,1800)
  function done(){clearTimeout(timer);try{sock.close()}catch{}resolve()}
  sock.on('error',done)
  sock.on('message',(data,peer)=>{
   if(address===peer.address)return
   const tv=parse(data,peer.address)
   if(tv)found.set(tv.ip,tv)
  })
  sock.bind(0,address,()=>{
   try{
    sock.setMulticastInterface(address)
    for(const service of Object.values(services)){
     sock.send('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 1\r\nST: '+service+'\r\n\r\n',1900,'239.255.255.250')
    }
   }catch{done()}
  })
 })))
 return [...found.values()]
}
function open(brand,ip,url,report,drivers={}){
 if(!Object.hasOwn(brands,brand)||!local(ip))throw Error('Choose a supported TV on your home network.')
 let closed=false,disconnect=()=>{}
 const timer=setTimeout(()=>finish('manual'),35000)
 function finish(status){
  if(closed)return
  closed=true;clearTimeout(timer)
  if(status)report(status)
  disconnect()
 }
 const fail=()=>finish('manual')
 try{
  if(brand==='lg'){
   const TV=drivers.LG||require('lgtv2')
   const tv=new TV({host:ip,secure:true,verifyCert:'lg',clientKey:'',learnMac:false,reconnect:0,
    saveKey:(_key,done)=>done(),handshakeTimeout:6000,timeout:30000})
   disconnect=()=>{tv.disconnect().catch(()=>{})}
   tv.on('error',fail)
   tv.on('close',fail)
   tv.once('connect',()=>{
    if(!closed)tv.request('ssap://system.launcher/open',{target:url},err=>finish(err?'manual':'sent'))
   })
  }else{
   const WS=drivers.WS||require('ws')
   // Samsung TVs use a local self-signed certificate. No saved token is sent.
   const name=encodeURIComponent(Buffer.from('Lookout').toString('base64'))
   const ws=new WS('wss://'+ip+':8002/api/v2/channels/samsung.remote.control?name='+name,{
    rejectUnauthorized:false,handshakeTimeout:6000,maxPayload:262144,followRedirects:false})
   disconnect=()=>ws.close()
   ws.on('error',fail)
   ws.on('close',fail)
   let sent=false
   ws.on('message',raw=>{
    if(sent||closed)return
    let data
    try{data=JSON.parse(raw)}catch{return fail()}
    if(['ms.channel.unauthorized','ms.channel.timeOut','ms.error'].includes(data?.event))return fail()
    if(data?.event!=='ms.channel.connect')return
    sent=true
    ws.send(JSON.stringify({method:'ms.channel.emit',params:{event:'ed.apps.launch',to:'host',
     data:{appId:'org.tizen.browser',action_type:'NATIVE_LAUNCH',metaTag:url}}}),err=>finish(err?'manual':'sent'))
   })
  }
 }catch{fail()}
 return ()=>finish()
}
module.exports={brands,parse,discover,open}

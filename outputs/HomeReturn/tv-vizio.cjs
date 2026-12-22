const https=require('node:https')
const dgram=require('node:dgram')
const {local,interfaces}=require('./setup.cjs')
const service='_viziocast._tcp.local'
function television(packet,ip){
 if(!local(ip)||packet.type!=='response')return
 const records=[...packet.answers,...packet.additionals]
 const ptr=records.find(r=>r.type==='PTR'&&r.name.toLowerCase()===service)
 if(!ptr||!ptr.data.toLowerCase().endsWith('.'+service))return
 const srv=records.find(r=>r.type==='SRV'&&r.name===ptr.data)
 if(srv&&srv.data.port!==7345)return
 // Only contact the peer that actually replied, never an address from a record.
 const name=ptr.data.slice(0,-service.length-1).replace(/[\x00-\x1f]/g,'').trim().slice(0,64)
 return {ip,name:name||'VIZIO TV'}
}
async function discover(){
 const dns=require('dns-packet'),found=new Map()
 const query=dns.encode({type:'query',questions:[{name:service,type:'PTR'}]})
 await Promise.all(interfaces().map(({address})=>new Promise(resolve=>{
  const socket=dgram.createSocket('udp4')
  const send=()=>socket.send(query,5353,'224.0.0.251')
  let retry
  const timer=setTimeout(close,1900)
  function close(){clearTimeout(timer);clearTimeout(retry);try{socket.close()}catch{}resolve()}
  socket.on('error',close)
  socket.on('message',(data,r)=>{
   if(r.port!==5353||r.address===address||data.length>9000)return
   try{const tv=television(dns.decode(data),r.address);if(tv)found.set(tv.ip,tv)}catch{}
  })
  socket.bind(0,address,()=>{
   try{socket.setMulticastInterface(address);send();retry=setTimeout(send,850)}catch{close()}
  })
 })))
 return [...found.values()]
}
async function start(put,id){
 const item=await put('/pairing/start',{DEVICE_ID:id,DEVICE_NAME:'Lookout'})
 if(item.PAIRING_REQ_TOKEN==null||Number(item.CHALLENGE_TYPE??1)!==1)throw Error('No PIN challenge from this TV.')
 return item.PAIRING_REQ_TOKEN
}
async function pair(put,id,pin,challenge){
 const item=await put('/pairing/pair',{DEVICE_ID:id,CHALLENGE_TYPE:1,RESPONSE_VALUE:pin,PAIRING_REQ_TOKEN:challenge})
 if(!item.AUTH_TOKEN)throw Error('No pairing token. Start again.')
 return item.AUTH_TOKEN
}
function launch(put,url){
 return put('/app/launch',{VALUE:{NAME_SPACE:4,APP_ID:'17',MESSAGE:url}})
}
function request({ip,agent,token,cert,body,pin},path,value){
 return new Promise((resolve,reject)=>{
  const data=value?JSON.stringify(value):''
  // SmartCast uses a local self-signed certificate. Pin it across restarts.
  const req=https.request({host:ip,port:7345,path,method:value?'PUT':'GET',agent,rejectUnauthorized:false,
   headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data),...(token?{AUTH:token}:{})}},async r=>{
    try{
     const j=await body(r),result=j.STATUS?.RESULT
     if(r.statusCode!==200||result!=='SUCCESS')throw Error('TV response: '+String(result||r.statusCode).slice(0,70))
     resolve(j.ITEM||j.ITEMS?.[0]||{})
    }catch(e){reject(e)}
   })
  req.on('error',reject)
  const timer=setTimeout(()=>req.destroy(Error('TV timed out. Check the IP, power and Wi-Fi.')),9000)
  req.on('close',()=>clearTimeout(timer))
  req.on('socket',s=>{const ready=()=>{
   const fp=s.getPeerCertificate().fingerprint256
   if(!fp||(cert&&fp!==cert))return req.destroy(Error('TV certificate changed. Restart pairing.'))
   pin(fp);req.end(data)
  };if(s.connecting||s.secureConnecting)s.once('secureConnect',ready);else ready()})
 })
}
async function hdmi(put,n){
 const endpoint='/menu_native/dynamic/tv_settings/devices/current_input'
 for(const target of ['hdmi'+n,'HDMI-'+n]){
  const existing=await put(endpoint)
  if(existing.HASHVAL==null)throw Error('No input status')
  if([existing.VALUE?.NAME,existing.VALUE,existing.VALUE?.CNAME].includes('HDMI-'+n))return
  try{await put(endpoint,{REQUEST:'MODIFY',VALUE:target,HASHVAL:existing.HASHVAL})}
  catch(e){if(target.startsWith('hdmi')&&/INVALID|HASHVAL|BAD_PARAMETER/.test(e.message))continue;throw e}
  return
 }
}

function valid(a){return a.on&&/^(SMARTCAST|CAST|VIZIO HOME|HOME|SMARTCAST HOME|VIZIO SMARTCAST)$/i.test(a.input)&&/^\d+\/[\w.-]+$/.test(a.id)}
async function currentApp(put){
 const item=await put('/app/current')
 const a=item.VALUE||item
 return a.NAME_SPACE!=null&&a.APP_ID!=null?String(a.NAME_SPACE)+'/'+String(a.APP_ID):''
}
async function readTV(put,waitUntil,homeSince=0){
 const power=await put('/state/device/power_mode')
 if(Number(power.VALUE)!==1)return {on:false}
 // Start power verification immediately. Keep input and foreground checks near launch.
 if(homeSince)await waitUntil(homeSince+230)
 const input=await put('/menu_native/dynamic/tv_settings/devices/current_input')
 const name=String(input.VALUE?.NAME||input.VALUE?.CNAME||input.VALUE||'').trim().slice(0,45)
 if(!/^(SMARTCAST|CAST|VIZIO HOME|HOME|SMARTCAST HOME|VIZIO SMARTCAST)$/i.test(name))return {on:true,input:name,id:''}
 if(homeSince)await waitUntil(homeSince+350)
 return {on:true,input:name,id:await currentApp(put)}
}
async function volume(put,b){
 const code={down:0,up:1,mute:4}[b.v],vol='/menu_native/dynamic/tv_settings/audio/volume'
 if(b.v==='set'){const cur=await put(vol);await put(vol,{REQUEST:'MODIFY',HASHVAL:cur.HASHVAL,VALUE:b.n})}
 else if(code!==undefined)await put('/key_command/',{KEYLIST:[{CODESET:5,CODE:code,ACTION:'KEYPRESS'}]})
 const v=await put(vol).catch(()=>({}))
 return Number.isFinite(v.VALUE)?v.VALUE:null
}
function openApp(put,app){return put('/app/launch',{VALUE:app})}
module.exports={id:'vizio',capabilities:{apps:true,inputs:true,automatic:true,launch:true,volume:true},
 home:{on:true,input:'SMARTCAST',id:'4/1'},discover,television,start,pair,launch,request,hdmi,valid,currentApp,readTV,volume,openApp,launcherId:'4/17'}

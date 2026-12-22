// A browser opts in by displaying a code. Only the local PC can approve it.
// The short address never contains a pairing key and can be bookmarked.
const {randomBytes,randomInt}=require('node:crypto')
const {local}=require('./setup.cjs')
function invite(){
 const expires=Date.now()+5*60000
 const pending=new Map()
 function display(req,res,reply){
  const ip=req.socket.remoteAddress
  if(!local(ip)||Date.now()>=expires)return reply(res,'Setup expired. Start again on the PC.',403)
  const prior=pending.get(ip)
  let entry=prior
  if(!entry||cookie(req)!==entry.key){
   if(pending.size>=10)return reply(res,'Restart setup on the PC.',429)
   let pin
   do{pin=String(randomInt(10000)).padStart(4,'0')}while([...pending.values()].some(p=>p.pin===pin))
   entry={ip,pin,key:randomBytes(24).toString('hex')}
   pending.set(ip,entry)
  }
  res.setHeader('Set-Cookie','lookout='+entry.key+'; HttpOnly; SameSite=Lax; Max-Age=31536000; Path=/')
  reply(res,'<!doctype html><meta charset="utf-8"><title>Lookout</title><style>body{background:#101318;color:white;text-align:center;font:3vw sans-serif;margin:14vh auto}h1{color:#ffb492;font-size:11vw;letter-spacing:.15em;margin:4vh}</style>Lookout<h1>'+entry.pin+'</h1>Enter this code on your PC.<script>setInterval(function(){var x=new XMLHttpRequest();x.open("GET","/ready");x.onload=function(){if(x.status===200)location.replace("/")};x.send()},1500)</script>')
 }
 function pair(pin){
  if(Date.now()<expires)for(const entry of pending.values())if(entry.pin===pin)return {ip:entry.ip,token:entry.key}
  throw Error('Check the code or restart TV browser setup.')
 }
 return {display,pair,expires}
}
function cookie(req){return /(?:^|;\s*)lookout=([a-f0-9]{48})(?:;|$)/.exec(req.headers.cookie||'')?.[1]}
module.exports={id:'browser',capabilities:{apps:false,inputs:false,automatic:false,launch:false,volume:false},invite,cookie}

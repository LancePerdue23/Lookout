const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const crypto=require('node:crypto'),net=require('node:net')
const local=ip=>net.isIPv4(ip)&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
const interfaces=()=>Object.values(os.networkInterfaces()).flat().filter(a=>!a.internal&&local(a.address))
async function phoneCredentials(dir){
 const keyFile=path.join(dir,'phone-key.pem'),certFile=path.join(dir,'phone-cert.pem')
 try{
  const key=fs.readFileSync(keyFile),cert=fs.readFileSync(certFile)
  const x=new crypto.X509Certificate(cert)
  if(Date.parse(x.validTo)>Date.now()&&x.checkPrivateKey(crypto.createPrivateKey(key)))return {key,cert}
 }catch(e){if(e.code!=='ENOENT')throw e}
 const altNames=interfaces().map(a=>({type:7,ip:a.address}))
 const pem=await require('selfsigned').generate([{name:'commonName',value:'Lookout PC'}],{
  keySize:2048,algorithm:'sha256',notAfterDate:new Date(Date.now()+365*86400000),
  extensions:[{name:'basicConstraints',cA:false},{name:'extKeyUsage',serverAuth:true},
   {name:'subjectAltName',altNames:[{type:2,value:'localhost'},...altNames]}]
 })
 fs.mkdirSync(dir,{recursive:true})
 for(const [file,value] of [[keyFile,pem.private],[certFile,pem.cert]]){
  fs.writeFileSync(file+'.tmp',value,{mode:0o600})
  fs.renameSync(file+'.tmp',file)
 }
 return {key:pem.private,cert:pem.cert}
}
module.exports={interfaces,phoneCredentials,local}

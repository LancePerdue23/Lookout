const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events')
const {parse,open}=require('./tv-assist.cjs')
const ip='192.168.1.42',url='http://192.168.1.4:4176/'
test('Discovery identifies LG and Samsung by advertised services without following device URLs',()=>{
 const response=(st,server='')=>'HTTP/1.1 200 OK\r\nST: '+st+'\r\nServer: '+server+'\r\nLocation: http://other.invalid/device.xml\r\n\r\n'
 const lg=response('urn:lge-com:service:webos-second-screen:1')
 assert.deepEqual(parse(lg,ip),{ip,name:'LG webOS',connector:'lg'})
 assert.equal(parse(response('urn:samsung.com:service:MainTVAgent2:1'),ip).connector,'samsung')
 const media='urn:schemas-upnp-org:device:MediaRenderer:1'
 assert.equal(parse(response(media,'WebOS/5.0'),ip).connector,'lg')
 assert.equal(parse(response(media,'UPnP/1.0 Samsung'),ip).connector,'samsung')
 assert.equal(parse(response(media,'UPnP/1.0'),ip),undefined)
 assert.equal(parse(lg,'203.0.113.1'),undefined)
})
test('Samsung waits for permission, sends the browser URL once, handles denial and cancels',()=>{
 let ws
 const sent=[],events=[]
 class WS extends EventEmitter{
  constructor(dest){super();this.dest=dest;ws=this}
  close(){this.closed=true;this.emit('close')}
  send(msg,cb){sent.push(JSON.parse(msg));cb()}
 }
 const start=()=>open('samsung',ip,url,state=>events.push(state),{WS})
 const accept=()=>ws.emit('message',JSON.stringify({event:'ms.channel.connect',data:{token:'discard'}}))
 start()
 assert.match(ws.dest,/^wss:\/\/192\.168\.1\.42:8002\//)
 assert(!ws.dest.includes('token'))
 ws.emit('message','{"event":"ms.channel.unauthorized"}')
 assert(ws.closed)
 const cancel=start()
 cancel();accept()
 assert.equal(sent.length,0)
 start();accept();accept()
 assert.equal(sent.length,1)
 assert.deepEqual(sent[0].params.data,{appId:'org.tizen.browser',action_type:'NATIVE_LAUNCH',metaTag:url})
 assert.deepEqual(events,['manual','sent'])
})
test('LG requests only browser opening after approval and discards the remote key',()=>{
 let tv
 const requests=[],events=[]
 class LG extends EventEmitter{
  constructor(options){super();this.config=options;tv=this}
  async disconnect(){this.closed=true}
  request(uri,body,cb){requests.push({uri,body});cb(null,{returnValue:true})}
 }
 const start=()=>open('lg',ip,url,state=>events.push(state),{LG})
 start()
 assert.equal(tv.config.learnMac,false)
 assert.equal(tv.config.clientKey,'')
 tv.emit('error',Error('Permission declined'))
 assert(tv.closed)
 start()
 assert.equal(requests.length,0)
 tv.emit('connect')
 assert.deepEqual(requests,[{uri:'ssap://system.launcher/open',body:{target:url}}])
 assert.deepEqual(events,['manual','sent'])
 assert(tv.closed)
})

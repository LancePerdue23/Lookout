// Local test bench: node bench.cjs, then open http://localhost:4190/bench
// Shows dist/'s TV and phone pages side by side with a fake TV API between them. Never contacts a real TV.
const http=require('http'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'dist')
const type={'.html':'text/html; charset=utf-8','.js':'text/javascript','.jpg':'image/jpeg','.wasm':'application/wasm','.txt':'text/plain'}
const bench=`<!doctype html><title>bench</title><body style="margin:0;background:#333;display:flex;gap:8px"><iframe id=tv style="border:0;width:860px;height:484px;background:#000"></iframe><iframe id=ph src="/?bench" style="border:0;width:375px;height:760px"></iframe>
<script>
var tv=document.getElementById('tv'),S=window.S={power:0,ns:4,app:'1',input:'SMARTCAST',vol:14,log:[],pcOn:false,pcTV:false,pcWall:'Moonrise',pcKeys:[]},busy=Promise.resolve(),nav={8:38,0:40,1:37,7:39,2:13}
function press(k){var c=k.CODESET,n=k.CODE,key='',code=0
 if(c===11&&n===1){setTimeout(function(){S.power=1},1500);return}
 if(c===5){S.vol+=n===1?1:n===0?-1:0;return}
 if(S.app!=='17')return S.log.push('to app: '+c+'/'+n)
 if(c===0){key=String.fromCharCode(n);code=n>=97&&n<=122?n-32:n===44?188:n===46?190:n}else if(c===3)code=nav[n];else if(c===4&&n===0)code=8;else return
 var d=tv.contentDocument;['keydown','keyup'].forEach(function(t){var e=d.createEvent('Event');e.initEvent(t,true,true);e.keyCode=e.which=code;e.key=key;d.dispatchEvent(e)})}
window.api=function(path,method,auth,body){
 var ok=function(i){return {STATUS:{RESULT:'SUCCESS'},ITEM:i||{}}},bad=function(r){return {STATUS:{RESULT:r}}}
 if(path==='/state/device/power_mode')return ok({VALUE:S.power})
 if(path==='/pairing/start')return ok({PAIRING_REQ_TOKEN:55,CHALLENGE_TYPE:1})
 if(path==='/pairing/pair')return body.RESPONSE_VALUE==='1234'&&body.PAIRING_REQ_TOKEN===55?ok({AUTH_TOKEN:'fake'}):bad('PAIRING_DENIED')
 if(auth!=='fake')return bad('REQUIRES_PAIRING')
 if(path==='/key_command/'){body.KEYLIST.forEach(function(k){busy=busy.then(function(){press(k);return new Promise(function(r){setTimeout(r,25)})})});return busy.then(function(){return ok()})}
 if(path==='/app/current')return ok({VALUE:{NAME_SPACE:S.ns,APP_ID:S.app}})
 if(path==='/app/launch'){S.pcTV=false;S.ns=body.VALUE.NAME_SPACE;S.app=body.VALUE.APP_ID;tv.src=S.app==='17'?body.VALUE.MESSAGE:'about:blank';S.log.push('launch '+S.ns+'/'+S.app+' '+body.VALUE.MESSAGE);return ok()}
 if(/audio\\/volume$/.test(path)){if(method==='PUT')S.vol=body.VALUE;return ok({VALUE:S.vol,HASHVAL:1})}
 if(/current_input$/.test(path)){if(method==='PUT'){S.input=body.VALUE;S.app='';S.log.push('input '+body.VALUE)}return ok({VALUE:S.input,HASHVAL:2})}
 return bad('URI_NOT_FOUND')}
// a fake PC controller at 192.168.1.60, on or off with S.pcOn
window.pc=function(path,b){
 if(!S.pcOn)throw TypeError('PC off')
 var d=tv.contentDocument,shown=S.app==='17'&&S.pcTV
 if(path==='/state')return {tv:shown?2:0,mode:!shown?'':{xdash:'dash',xnight:'night',xdoom:'doom'}[['xdash','xnight','xdoom'].filter(function(i){var e=d.getElementById(i);return e&&e.style.display==='block'})[0]]||'',wall:S.pcWall,apps:['YouTube','Netflix'],more:[]}
 if(path==='/key'){S.pcKeys.push(b.t+b.k);var e=d.createEvent('Event');e.initEvent(b.t==='down'?'keydown':'keyup',true,true);e.keyCode=e.which=b.k;e.repeat=b.r;e.key='';d.dispatchEvent(e);return {ok:true,tv:2}}
 if(path==='/app'){S.log.push('pc '+b.name+(b.go?' '+b.go:''));if(b.name==='Lookout'){S.ns=4;S.app='17';S.pcTV=true;tv.src='/tv/?pc'+Date.now()+'#go='+(b.go||'')}else S.app='1';return {ok:true}}
 if(path==='/wallpaper'){S.pcWall=b.name;return {ok:true}}
 if(path==='/waves'){(S.waves||(S.waves=[])).push(b);return {ok:true}}
 if(path==='/vol')return {ok:true,level:S.vol}
 throw Error(path)}
</script>`
const fake=`<script>(function(){var real=window.fetch;window.fetch=function(u,o){var q=/^https:\\/\\/192\\.168\\.1\\.60:4178\\/abcdef12(.*)/.exec(u);if(q&&!/wall\\?/.test(q[1]))return Promise.resolve().then(function(){return parent.pc(q[1],o&&o.body&&JSON.parse(o.body))}).then(function(j){return {ok:true,json:function(){return j}}});var m=/^https:\\/\\/[\\d.]+:7345(.*)/.exec(u);if(!m)return real(u,o);o=o||{}
 return new Promise(function(r){setTimeout(r,40)}).then(function(){return parent.api(m[1],o.method,o.headers&&o.headers.AUTH,o.body&&JSON.parse(o.body))}).then(function(j){return {json:function(){return j}}})}})()</script>`
http.createServer((q,s)=>{
 const u=new URL(q.url,'http://x');let f=decodeURIComponent(u.pathname)
 if(f==='/bench'){s.writeHead(200,{'Content-Type':type['.html']});return s.end(bench)}
 if(f.endsWith('/'))f+='index.html'
 const file=path.join(root,f);if(!file.startsWith(root+path.sep))return s.writeHead(403).end()
 fs.readFile(file,(e,d)=>{if(e)return s.writeHead(404).end();s.writeHead(200,{'Content-Type':type[path.extname(f)]||'text/plain'});s.end(u.search==='?bench'?d.toString().replace('<style>',fake+'<style>'):d)})
}).listen(4190,'127.0.0.1',()=>console.log('http://localhost:4190/bench'))

// Uses the PC controller while it answers; otherwise talks straight to the TV's own remote API on the home network.
// The pairing key stays in this phone's storage and is only ever sent to the TV.
var BUILD='/*BUILD*/',APPS=/*APPS*/{},PREFS=/*PREFS*/{},tvUrl=new URL('tv/',location.href).href
var ls=function(k,v){if(v===undefined)return localStorage.getItem(k);if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}
var tvIp=ls('lookout-ip')||'',tvKey=ls('lookout-key')||'',screenNow=ls('lookout-screen')||'',away=false
function tvCall(path,body){
 var c=new AbortController(),t=setTimeout(function(){c.abort()},7000),h={'Content-Type':'application/json'};if(tvKey)h.AUTH=tvKey
 return fetch('https://'+tvIp+':7345'+path,{method:body?'PUT':'GET',headers:h,body:body?JSON.stringify(body):undefined,cache:'no-store',signal:c.signal})
 .then(function(r){return r.json()}).then(function(j){clearTimeout(t);var s=j.STATUS&&j.STATUS.RESULT;if(s!=='SUCCESS'){var e=Error(s||'No answer');e.tv=true;throw e}return j.ITEM||(j.ITEMS&&j.ITEMS[0])||{}},function(e){clearTimeout(t);throw e})
}
// ---- the PC, when it is on: same routes as the PC's own phone page, over https on port 4178 ----
function pcAddress(value){
 var m=/^(?:https?:\/\/)?((?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3})(?::417[78])?\/([0-9a-f]{8})\/?$/i.exec(value.trim())
 if(!m||m[1].split('.').some(function(x){return +x>255||String(+x)!==x}))return ''
 return m[1]+'/'+m[2].toLowerCase()
}
var pcAt=pcAddress(ls('lookout-pc')||''),pcUp=false,pcTv=false,pcTried=0,pcChecking=null
;(function(){ // the PC's short address links it: #pc=<home address>/<code>
 var m=location.hash.indexOf('#pc=')===0&&pcAddress(location.hash.slice(4))
 if(m){pcAt=m;ls('lookout-pc',pcAt)}
 if(/^#pc/.test(location.hash))history.replaceState(null,'',location.pathname)
})()
function pcUrl(path){var i=pcAt.split('/');return 'https://'+i[0]+':4178/'+i[1]+path}
function pcCall(path,b){
 var c=new AbortController(),t=setTimeout(function(){c.abort()},b?8000:2500)
 return fetch(pcUrl(path),b?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b),signal:c.signal}:{cache:'no-store',signal:c.signal})
 .then(function(r){if(!r.ok)throw Error('PC '+r.status);return r.json()}).then(function(j){clearTimeout(t);return j},function(e){clearTimeout(t);throw e})
}
function pcSet(up){
 if(!up){pcTv=false;$('#wsheet').classList.add('hide')}
 $('#s-pcnow').textContent=up?'Connected to the PC.':pcAt?'PC unreachable. Check Wi-Fi and trust the PC address if needed.':'No PC linked. You can still use the TV directly.'
 $('#s-pctrust').classList.toggle('hide',!pcAt||up)
 $('#s-pcforget').classList.toggle('hide',!pcAt)
 $('#s-pclink').classList.toggle('hide',up)
 if(!up&&window.wallStatus)window.wallStatus(null)
 if(up===pcUp)return
 pcUp=up;wallName=null
 $$('[data-pc]').forEach(function(b){b.classList.toggle('hide',!up)})
 $('#a-apps').scrollLeft=0 // 1Waves joins at the front, which would leave the strip scrolled past it
}
function checkPC(){
 if(!pcAt)return Promise.resolve(null)
 if(pcChecking)return pcChecking
 var address=pcAt
 pcTried=Date.now()
 pcChecking=pcCall('/state').catch(function(){return null}).then(function(j){
  if(address!==pcAt)return null
  pcChecking=null
  if(!j||!Array.isArray(j.apps)||typeof j.tv!=='number'){pcSet(false);return null}
  pcSet(true);pcTv=j.tv>0
  if(window.wallStatus)window.wallStatus(j)
  if(PREFS.walls.indexOf(j.wall)>=0)ls('lookout-wall',j.wall)
  return j
 })
 return pcChecking
}
function wavesCommand(b){
 if(!pcUp){pcSet(false);return Promise.resolve({ok:false})}
 var opening=b.action==='open'
 return (opening&&tvKey&&!pcDrives()?wake():Promise.resolve()).then(function(){
  if(!pcUp)return {ok:false}
  return pcCall('/waves',b).catch(function(e){pcSet(false);throw e})
 }).then(function(result){
  if(opening&&result.ok){away=false;setScreen('')}
  return result
 })
}
function pcDrives(){return pcUp&&pcTv&&!away} // the PC version is on screen, so its live link is quicker than the TV's own remote API
// The real wallpaper comes from the PC and is kept on this phone, so the colours stay right when the PC is off
function wallSrc(name){
 var spare='tv/'+encodeURIComponent(PREFS.walls.indexOf(name)>=0&&PREFS.walls.indexOf(name)<5?name:PREFS.wall)+'.jpg'
 if(!window.caches)return Promise.resolve(spare)
 return caches.open('lookout-walls').then(function(c){
  var blob=function(r){return r.blob().then(function(b){return URL.createObjectURL(b)})}
  return (name==='Custom'&&pcUp?Promise.resolve():c.match('/wall/'+name)).then(function(hit){
   if(hit)return blob(hit)
   if(!pcUp)return spare
   return fetch(pcUrl('/gallery/'+encodeURIComponent(name))).then(function(r){if(!r.ok)throw Error();return c.put('/wall/'+name,r.clone()).then(function(){return blob(r)})})
  })
 }).catch(function(){return spare})
}
function setScreen(m){screenNow=m;ls('lookout-screen',m)}
// Keys queue here and go out in batches, one request at a time, so they stay in order
var outbox=[],sending=null
function pushKeys(list){
 outbox=outbox.concat(list)
 if(!sending)sending=(function next(){
  if(!outbox.length){sending=null;return Promise.resolve()}
  return tvCall('/key_command/',{KEYLIST:outbox.splice(0,12).map(function(k){return {CODESET:k[0],CODE:k[1],ACTION:'KEYPRESS'}})}).then(next,function(e){outbox=[];sending=null;throw e})
 })()
 return sending||Promise.resolve()
}
function chars(s){return s.split('').map(function(c){return [0,c.charCodeAt(0)]})}
var PAD=[38,40,37,39,17,32,188,190,16,9,27,13],NAV={38:[3,8],40:[3,0],37:[3,1],39:[3,7],13:[3,2],8:[4,0],27:[4,0]},heldAt={},trail=''
var SCREENS={dash:'D',night:'N',doom:'G',ai:'I'}
function goScreen(m){
 if(away)return openLookout(m) // an app is on screen: letters would go to it
 setScreen(m)
 return tvKey?pushKeys(chars(SCREENS[m]||'H')):openLookout(m)
}
function key(b){
 if(pcDrives())return pcCall('/key',b)
 var k=b.k,down=b.t==='down'
 if(screenNow==='doom'&&!away){
  if(k===57){if(!down)return Promise.resolve();setScreen('');return pushKeys(chars('9'))}
  var i=PAD.indexOf(k===8?27:k)
  if(i>=0){
   if(b.r&&Date.now()-(heldAt[k]||0)<1000)return Promise.resolve()
   heldAt[k]=down?Date.now():0
   return pushKeys(chars(String.fromCharCode((down?65:77)+i)))
  }
  return down&&!b.r?pushKeys(chars(String.fromCharCode(k).toLowerCase())):Promise.resolve()
 }
 if(!down||(b.r&&(outbox.length||!NAV[k])))return Promise.resolve()
 // the code also starts Doom on the TV; without the PC this is the only way to know the gamepad is wanted
 trail=(trail+k).slice(-18)
 if(trail==='383840403739373913'&&!away){trail='';setScreen('doom');return pushKeys([NAV[13]])}
 var s={55:'dash',56:'night',53:pcUp?'ai':undefined}[k]
 if(s)return goScreen(screenNow===s&&!away?'':s)
 if((k===8||k===27)&&screenNow)setScreen('')
 return pushKeys(NAV[k]?[NAV[k]]:chars(String.fromCharCode(k).toLowerCase()))
}
function wait(ms){return new Promise(function(r){setTimeout(r,ms)})}
function wake(){
 return tvCall('/state/device/power_mode').then(function(p){
  if(p.VALUE)return
  return tvCall('/key_command/',{KEYLIST:[{CODESET:11,CODE:1,ACTION:'KEYPRESS'}]}).then(function(){
   return (function again(n){
    if(n>12)throw Error('The TV did not turn on')
    return wait(1000).then(function(){return tvCall('/state/device/power_mode').catch(function(){return {}})}).then(function(q){return q.VALUE?wait(2500):again(n+1)})
   })(0)
  })
 })
}
function openLookout(go){
 if(!pcUp&&pcAt)return checkPC().then(function(){return launchLookout(go)})
 return launchLookout(go)
}
function launchLookout(go){
 if(pcUp)return (tvKey?wake():Promise.resolve()).then(function(){return pcCall('/app',{name:'Lookout',go:go})}).then(function(r){if(!r.ok)throw Error('PC');away=false;setScreen(go||'')})
 var h='o='+new Date().getTimezoneOffset()+(ls('lookout-wx')?'&wx='+encodeURIComponent(ls('lookout-wx')):'')+'&w='+encodeURIComponent(ls('lookout-wall')||PREFS.wall)+'&ic='+(ls('lookout-accent')==='1'?1:0)+(go?'&go='+go:'')
 return wake().then(function(){return tvCall('/app/launch',{VALUE:{NAME_SPACE:4,APP_ID:'17',MESSAGE:tvUrl+'#'+h}})}).then(function(){away=false;setScreen(go||'')})
}
function hdmi(n){
 var p='/menu_native/dynamic/tv_settings/devices/current_input'
 function attempt(v){return tvCall(p).then(function(c){return tvCall(p,{REQUEST:'MODIFY',VALUE:v,HASHVAL:c.HASHVAL})})}
 return attempt('hdmi'+n).catch(function(e){if(!e.tv)throw e;return attempt('HDMI-'+n)})
}
function openApp(name){
 if(name==='Lookout')return openLookout('')
 var run=/^HDMI/.test(name)?function(){return hdmi(name.slice(-1))}:function(){return tvCall('/app/launch',{VALUE:{NAME_SPACE:APPS[name][0],APP_ID:APPS[name][1],MESSAGE:null}})}
 return (pcUp?(tvKey?wake():Promise.resolve()).then(function(){return pcCall('/app',{name:name})}).then(function(r){if(!r.ok)throw Error('PC')}):wake().then(run)).then(function(){away=true;setScreen('')})
}
function volume(b){
 if(!tvKey)return pcCall('/vol',b)
 var p='/menu_native/dynamic/tv_settings/audio/volume',code={down:0,up:1,mute:4}[b.v]
 return (b.v==='set'?tvCall(p).then(function(c){return tvCall(p,{REQUEST:'MODIFY',HASHVAL:c.HASHVAL,VALUE:b.n})}):code!==undefined?pushKeys([[5,code]]):Promise.resolve())
 .then(function(){return tvCall(p)}).then(function(v){return {ok:true,level:typeof v.VALUE==='number'?v.VALUE:null}})
}
function state(){
 if(!pcAt||document.hidden||(!pcUp&&Date.now()-pcTried<10000))return direct()
 return checkPC().then(function(j){
  if(!j)return direct()
  if(!pcTv)return direct().then(function(s){s.wall=j.wall;return s}) // the TV is not on the PC version
  away=j.mode==='app';setScreen(away?'':j.mode);j.apps=['Lookout'].concat(j.apps);return j
 })
}
function direct(){
 var s={mode:away?'app':screenNow,wall:ls('lookout-wall')||PREFS.wall,apps:['Lookout'].concat(PREFS.apps),more:PREFS.more,tv:tvKey?1:0}
 if(!tvKey||document.hidden)return Promise.resolve(s)
 return tvCall('/app/current').then(function(j){
  var a=j.VALUE||j;away=!(a.NAME_SPACE===4&&String(a.APP_ID)==='17');s.mode=away?'app':screenNow;return s
 })
}
// Opening this app while the TV sits on Vizio Home (4/1) opens Lookout. Apps, other inputs and a TV that is off are left alone.
// With the PC on, its own automatic return does this. Tries for about 10 seconds, as the TV may still be starting; any press stops it.
var autoRun=0
function autoOpen(){
 var run=++autoRun,tries=0
 if(!tvKey)return
 ;(function look(){
  if(run!==autoRun||document.hidden||++tries>5)return
  var again=function(){return wait(2000).then(look)}
  return checkPC().then(function(){
   if(pcUp)return
   return tvCall('/state/device/power_mode').then(function(p){
    if(!p.VALUE)return again()
    return tvCall('/menu_native/dynamic/tv_settings/devices/current_input').then(function(i){
     var v=i.VALUE,n=v&&(v.NAME||v.CNAME)||v
     if(!/^(SMARTCAST|CAST|VIZIO HOME|HOME|SMARTCAST HOME|VIZIO SMARTCAST)$/i.test(n))return
     return tvCall('/app/current').then(function(j){
      var a=j.VALUE||j;if(a.APP_ID==null)return again()
      if(a.NAME_SPACE===4&&String(a.APP_ID)==='1'&&run===autoRun)return openLookout('').then(poll)
     })
    })
   }).catch(again)
  })
 })()
}
// Same answers the PC controller gave, so the page needs no other changes
function local(path,o){
 if(path==='/key'||path==='/app'||path==='/waves')autoRun++
 var b=o&&o.body?JSON.parse(o.body):{},ok=function(p){return p.then(function(){return {ok:true,tv:1}})}
 var job=path==='/state'?state():path==='/waves'?wavesCommand(b):path==='/key'?ok(key(b)):path==='/vol'?volume(b):path==='/app'?ok(openApp(b.name)):Promise.reject(Error(path))
 return job.then(function(j){return {json:function(){return j}}})
}

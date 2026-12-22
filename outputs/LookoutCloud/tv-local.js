// Stands in for the PC controller on the TV page: settings, clock, weather, stats and app launching.
// The phone passes personal bits in the URL fragment, which browsers never send to the web host:
//   o = clock offset in minutes, wx = lat,lon,place, w = wallpaper, go = screen to open
;(function(){
var store=function(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}}
var apps=/*APPS*/{},base=/*PREFS*/{},started=Date.now()
function readHash(){
 var h={};location.hash.slice(1).split('&').forEach(function(p){var i=p.indexOf('=');if(i>0)try{h[p.slice(0,i)]=decodeURIComponent(p.slice(i+1))}catch(e){}})
 if(/^-?\d{1,3}$/.test(h.o||''))store('lookout-offset',h.o)
 if(/^-?[\d.]+,-?[\d.]+,[^<>]{0,40}$/.test(h.wx||''))store('lookout-wx',h.wx)
 window.requestedWall=h.w
 if(/^[01]$/.test(h.ic||''))store('lookout-accent',h.ic)
 if(base.walls.indexOf(h.w)>=0)store('lookout-wall',h.w)
 window.lookoutGo=/^(dash|night|doom)$/.test(h.go||'')?h.go:''
}
readHash()
window.addEventListener('hashchange',function(){readHash();if(window.cfg){window.cfg.accent=store('lookout-accent')==='1';window.lookoutInk()}if(window.cfg&&window.cfg.walls.indexOf(window.requestedWall)>=0)window.lookoutWall(window.cfg.walls.indexOf(window.requestedWall));if(window.lookoutShow)window.lookoutShow(window.lookoutGo)})
function localTime(){var o=store('lookout-offset');return Date.now()-(o===null?new Date().getTimezoneOffset():+o)*60000}
window.lookoutCfg=function(){
 var c=JSON.parse(JSON.stringify(base)),w=store('lookout-wall');if(c.walls.indexOf(w)>=0)c.wall=w
 c.accent=store('lookout-accent')==='1'
 c.localTime=localTime();return c
}
var wx=null,wxAt=0
function weather(){
 var p=(store('lookout-wx')||'').split(',');if(p.length<3||Date.now()-wxAt<900000)return
 wxAt=Date.now()
 fetch('https://api.open-meteo.com/v1/forecast?latitude='+(+p[0])+'&longitude='+(+p[1])+'&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=1')
 .then(function(r){return r.json()}).then(function(j){var c=j.current,d=j.daily
  wx={place:p.slice(2).join(','),temp:Math.round(c.temperature_2m),code:c.weather_code,wind:Math.round(c.wind_speed_10m),hum:c.relative_humidity_2m,hi:Math.round(d.temperature_2m_max[0]),lo:Math.round(d.temperature_2m_min[0])}})
 .catch(function(){wxAt=Date.now()-840000}) // retry in a minute, keep the last reading
}
function tvKind(){
 var u=navigator.userAgent||''
 if(/VIZIO|SmartCast/i.test(u)||'vizioConnection' in window)return 'VIZIO SmartCast'
 if(/Tizen|SMART-TV/i.test(u))return 'Samsung Tizen'
 if(/Web0S|webOS|NetCast/i.test(u))return 'LG webOS'
 if(/Android TV|BRAVIA|AFT/i.test(u))return 'Android TV'
 if(/Roku/i.test(u))return 'Roku TV'
 return 'Smart TV'
}
function stats(done){
 weather()
 var frames=0,on=true,t0=performance.now(),ms=null
 requestAnimationFrame(function f(){frames++;if(on)requestAnimationFrame(f)})
 var x=new XMLHttpRequest(),p0=Date.now();x.open('GET','./ping.txt?'+p0,true);x.timeout=900;x.onload=function(){ms=Date.now()-p0};x.send()
 setTimeout(function(){on=false
  var m=performance.memory,o=navigator.serviceWorker&&navigator.serviceWorker.controller,kind=tvKind()
  done({localTime:localTime(),tvName:kind,tvMode:'Hosted TV',tv:'THIS TV',pc:o?'SAVED':'ONLINE',phone:location.host,cpu:Math.min(100,frames*1000/(performance.now()-t0)),up:Math.floor((Date.now()-started)/1000),memUsed:m&&m.usedJSHeapSize,memTotal:m&&m.jsHeapSizeLimit,wx:wx},ms)
 },1000)
}
function launch(name,done){
 var a=apps[name],over=false,fin=function(ok){if(!over){over=true;done({ok:ok})}}
 if(!a)return fin(false)
 window.loadLookoutVizio().then(function(r){
  if(!r.sdk||typeof r.sdk.launchApp!=='function')return fin(false)
  setTimeout(function(){fin(false)},9000)
  try{r.sdk.launchApp(a[0],a[1],null,function(s){fin(s==='SUCCESS')})}catch(e){fin(false)}
 })
}
window.lookoutLocal=function(b,done){
 done=done||function(){}
 if(b.event==='stats')return stats(done)
 if(b.event==='app')return launch(b.name,done)
 if(b.event==='wall')store('lookout-wall',b.name)
 done({ok:true,localTime:localTime(),transparency:base.transparency})
}
if(navigator.serviceWorker)navigator.serviceWorker.register('./sw.js').catch(function(){})
if(/VIZIO|SmartCast/i.test(navigator.userAgent)||'vizioConnection' in navigator)window.addEventListener('load',function(){window.loadLookoutVizio()})
})()

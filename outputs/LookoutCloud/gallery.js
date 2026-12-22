// Shared by the write-only sync frame and the offline TV. No network requests.
function openPictures(done,fail){
 try{
  var request=indexedDB.open('lookout-pictures',1)
  request.onupgradeneeded=function(){request.result.createObjectStore('images')}
  request.onerror=request.onblocked=fail
  request.onsuccess=function(){done(request.result)}
 }catch(e){fail()}
}
// The PC cleans titles already; this keeps a bad one from ever reaching the TV page.
function cleanNames(o,list){
 var r={}
 if(o&&typeof o==='object')list.forEach(function(n){
  var t=Object.prototype.hasOwnProperty.call(o,n)&&o[n]
  if(/^Desktop\d{1,2}-[a-f0-9]{12}$/.test(n)&&typeof t==='string'&&(t=t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g,' ').replace(/\s+/g,' ').trim().slice(0,40)))r[n]=t
 })
 return r
}
function syncReceiver(){
 var origin,db,remaining=[],films=[],moving=[],names={},list,selected,stills=false,motion=true,missed=false
 function tell(data){parent.postMessage(data,origin)}
 function failed(){if(origin)tell({error:true})}
 function next(){
  if(remaining.length)return tell({need:remaining.shift()})
  if(stills)return tell(films.length?{need:films.shift()}:{done:true,error:missed})
  var tx=db.transaction('images','readwrite'),s=tx.objectStore('images')
  s.put({walls:list,wall:selected,moving:moving,names:names,motion:motion},'index')
  s.openCursor().onsuccess=function(e){
   var c=e.target.result
   if(c){if(c.key!=='index'&&list.indexOf(c.key)<0&&moving.indexOf(c.key.replace('.mp4',''))<0)c.delete();c.continue()}
  }
  tx.onabort=failed
  tx.oncomplete=function(){
   var decoded=false
   try{decoded=Date.now()-Number(localStorage.getItem('lookout-picture-check'))<60000}catch(e){}
   // The pictures are safe. Loops are larger, so one that does not fit only loses its movement.
   stills=true
   tell({saved:selected,decoded:decoded,more:films.length>0})
   if(films.length)next()
  }
 }
 window.addEventListener('message',function(e){
  if(e.source!==parent||!/^http:\/\/(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+:4176$/.test(e.origin))return
  var p=e.data||{}
  if(p.walls&&!origin){
   if(!Array.isArray(p.walls)||p.walls.length>18||p.walls.indexOf(p.wall)<0||p.walls.some(function(n){return !/^(Lookout|Moonrise|Midnight|Orange|Dust|Custom|(Desktop|Photo)\d{1,2}-[a-f0-9]{12})$/.test(n)}))return
   origin=e.origin;list=p.walls;selected=p.wall;names=cleanNames(p.names,list)
   motion=p.motion!==false
   if(Array.isArray(p.moving))moving=p.moving.filter(function(n){return list.indexOf(n)>=0})
   openPictures(function(d){
    db=d
    var tx=d.transaction('images'),s=tx.objectStore('images')
    list.forEach(function(n){
     if(n==='Midnight')return
     s.count(n).onsuccess=function(e){if(!e.target.result||n==='Custom')remaining.push(n)}
    })
    moving.forEach(function(n){s.count(n+'.mp4').onsuccess=function(e){if(!e.target.result)films.push(n+'.mp4')}})
    tx.oncomplete=next;tx.onabort=failed
   },failed)
  }else if(db&&e.origin===origin&&list.indexOf(p.name)>=0&&p.bytes instanceof ArrayBuffer&&p.bytes.byteLength<2300000){
   var tx=db.transaction('images','readwrite')
   tx.objectStore('images').put(p.bytes,p.name)
   tx.oncomplete=next;tx.onabort=failed
  }else if(stills&&e.origin===origin&&moving.indexOf(String(p.name).replace(/\.mp4$/,''))>=0&&p.bytes instanceof ArrayBuffer){
   if(!p.bytes.byteLength||p.bytes.byteLength>=30000000){missed=true;return next()}
   var ftx=db.transaction('images','readwrite')
   ftx.objectStore('images').put(p.bytes,p.name)
   ftx.oncomplete=next
   ftx.onabort=function(){missed=true;next()}
  }
 })
}
// One loop at a time: the TV has little memory. No saved copy means the wallpaper stays still.
var filmBlob
function pictureFilm(name,done){
 openPictures(function(db){
  db.transaction('images').objectStore('images').get(name+'.mp4').onsuccess=function(e){
   db.close()
   if(filmBlob)URL.revokeObjectURL(filmBlob)
   filmBlob=e.target.result&&URL.createObjectURL(new Blob([e.target.result],{type:'video/mp4'}))
   if(filmBlob)done(filmBlob)
  }
 },function(){})
}
function readPictures(){
 openPictures(function(db){
  var req=db.transaction('images').objectStore('images').get('index')
  req.onsuccess=function(){
   if(!req.result)return
   var list=req.result.walls,urls={}
   var chosen=window.requestedWall||req.result.wall
   try{if(!window.requestedWall)chosen=localStorage.getItem('lookout-wall')||chosen}catch(e){}
   if(list.indexOf(chosen)<0)chosen=req.result.wall
   var tx=db.transaction('images')
   list.forEach(function(n){
    if(n==='Midnight')return
    tx.objectStore('images').get(n).onsuccess=function(e){
     if(e.target.result)urls[n]=URL.createObjectURL(new Blob([e.target.result],{type:'image/jpeg'}))
    }
   })
   tx.oncomplete=function(){
    window.pictureUrls=urls
    window.refreshPictures({walls:list,wall:chosen,moving:req.result.moving,names:req.result.names||{},motion:req.result.motion!==false})
    if(window===top&&urls[chosen]){
     var probe=new Image()
     probe.onload=function(){try{if(probe.naturalWidth>0)localStorage.setItem('lookout-picture-check',Date.now())}catch(e){}}
     probe.src=urls[chosen]
    }
    db.close()
   }
  }
 },function(){})
}

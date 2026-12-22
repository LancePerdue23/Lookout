;(function(){
 var menu=$('#s-wall'),grid=$('#picture-grid'),note=$('#picture-note'),files=$('#pictures-files'),busy=false,signature='',moving=[],following=false
 var preview=$('#engine-preview'),video=$('#engine-video'),clip=''
 function stopPreview(){
  if(!video.hidden){video.pause();video.removeAttribute('src');video.load();video.hidden=true}
  preview.textContent='Preview animation'
 }
 preview.onclick=function(){
  if(!video.hidden)return stopPreview()
  if(!clip||!pcUp)return
  video.hidden=false;video.src=pcUrl('/gallery/'+encodeURIComponent(clip)+'.mp4')
  preview.textContent='Close preview'
  video.play().catch(function(){})
 }
 video.onerror=function(){if(!video.hidden){stopPreview();note.textContent='Preview unavailable. Check the PC connection.'}}
 document.addEventListener('visibilitychange',function(){if(document.hidden)stopPreview()})
 new MutationObserver(function(){if($('#sheet').classList.contains('hide'))stopPreview()}).observe($('#sheet'),{attributes:true,attributeFilter:['class']})
 function show(){
  var key=JSON.stringify([PREFS.walls,moving,wallNames,pcUp,$('#pictures').open])
  if(signature===key)return
  signature=key;grid.textContent='';menu.textContent=''
  PREFS.walls.forEach(function(n,i){
   menu.appendChild(new Option(wallTitle(n),n))
   if(i<5||!$('#pictures').open)return
   var tile=document.createElement('div'),pick=document.createElement('button'),img=new Image(),name=document.createElement('b'),kind=document.createElement('small')
   tile.className='pic';tile.wall=n;pick.type='button';img.alt='';name.textContent=wallTitle(n);kind.textContent=moving.indexOf(n)>=0?'Animated':'Still'
   pick.append(img,name,kind)
   pick.onclick=function(){menu.value=n;menu.onchange();mark()}
   wallSrc(n).then(function(url){img.src=url})
   tile.appendChild(pick);grid.appendChild(tile)
   if(!pcUp||n==='Custom')return
   var del=document.createElement('button')
   del.type='button';del.className='danger';del.textContent='Remove';del.setAttribute('aria-label','Remove '+wallTitle(n))
   del.onclick=function(){
    if(!confirm('Remove '+wallTitle(n)+' from Lookout? The TV updates on its next sync.'))return
    run(async function(){
     await change({action:'remove',name:n})
     if(window.caches)await (await caches.open('lookout-walls')).delete('/wall/'+n)
     return 'Removed from the PC library.'
    })
   }
   tile.appendChild(del)
  })
  menu.value=ls('lookout-wall')||PREFS.wall;mark()
 }
 function mark(){Array.from(grid.children).forEach(function(t){t.classList.toggle('sel',t.wall===menu.value)})}
 menu.addEventListener('change',mark)
 $('#pictures').ontoggle=show
 var icons=$('#s-ink');icons.value=ls('lookout-accent')==='1'?'1':'0'
 icons.onchange=function(){
  ls('lookout-accent',icons.value);ls('lookout-accent-new','1')
  if(pcUp)return tellPC()
  if(tvKey&&!away&&screenNow!=='doom')launchLookout(screenNow).catch(function(){link(-1)})
 }
 // A choice made while the PC is off is kept until the PC has it; only then does the PC's own setting count again.
 function tellPC(){
  var sent=icons.value
  return pcCall('/gallery',{action:'icons',accent:sent==='1'}).then(function(r){if(r.ok&&icons.value===sent)ls('lookout-accent-new',null)}).catch(function(){pcSet(false)})
 }
 window.wallStatus=function(j){
  if(j&&ls('lookout-accent-new'))tellPC()
  if(j&&Array.isArray(j.walls)){
   PREFS.walls=j.walls;ls('lookout-library',JSON.stringify(j.walls))
   ls('lookout-wall',j.wall)
  }
  if(j&&Array.isArray(j.moving)){moving=j.moving;ls('lookout-moving',JSON.stringify(moving))}
  if(j&&j.names&&typeof j.names==='object'){wallNames=j.names;ls('lookout-names',JSON.stringify(wallNames))}
  if(j&&typeof j.accent==='boolean'&&!ls('lookout-accent-new')&&document.activeElement!==icons){icons.value=j.accent?'1':'0';ls('lookout-accent',icons.value)}
  // Any phone shows the recording, also one that was locked or reopened meanwhile.
  var bar=$('#picture-progress');bar.hidden=!(j&&j.recording)
  if(j&&j.recording){bar.value=Math.min(97,j.recording/500);note.textContent='Recording the animation on the PC… '+Math.round(j.recording/1000)+' s. It stops when the wallpaper repeats, or after about 50 s.';following=true}
  else if(following&&j&&!busy){following=false;note.textContent=j.recorded&&!j.recorded.error?'Scene saved.':'Recording unavailable. Check Wallpaper Engine.'}
  if(!j){note.textContent='';following=false}
  var next=j&&moving.indexOf(j.wall)>=0?j.wall:''
  if(clip!==next){stopPreview();clip=next}
  preview.hidden=!clip
  $('#engine-source').textContent=!j?'Link your Windows PC in PC connection to save a scene. Previously synced animations stay on the TV.':j.sceneTitle===''?'Choose a wallpaper in Wallpaper Engine on the PC’s first monitor.':(j.sceneTitle||'First monitor')+' · Saves a silent loop from the first monitor. Press 0 on the TV to play.'
  $('#pictures-engine').disabled=!j||!!j.recording||j.sceneTitle===''
  $('#pictures-engine').textContent=j&&j.recording?'Recording…':'Save & apply scene'
  $('#pictures-online').hidden=!j
  $('#picture-state').textContent=!j?'':j.syncFailed?'Offline copy incomplete. Keep the PC on and reopen Lookout on the TV.':j.cachedWall===j.wall?'Saved on TV · '+wallTitle(j.wall):'Waiting for the TV to save the library.'
  if(clip&&j.motion===false)$('#picture-state').textContent+=' Enable animation in PC Appearance to play it.'
  show()
  if(j&&document.activeElement!==menu){menu.value=j.wall;mark()}
 }
 try{var old=JSON.parse(ls('lookout-library'));if(Array.isArray(old)&&old.length>=5)PREFS.walls=old;var kept=JSON.parse(ls('lookout-names'));if(kept&&typeof kept==='object')wallNames=kept}catch(e){}
 try{var loops=JSON.parse(ls('lookout-moving'));if(Array.isArray(loops))moving=loops}catch(e){}
 window.wallStatus(null)
 async function run(fn){
  if(busy||!pcUp)return
  busy=true;note.textContent='Saving…'
  try{note.textContent=await fn()}catch(e){note.textContent=e.message||'Could not save. Check the PC connection.'}
  finally{busy=false;files.value=''}
 }
 async function change(b){
  var result=await pcCall('/gallery',b)
  if(!result.ok)throw Error(result.error)
  window.wallStatus(result);theme(result.wall)
  return result
 }
 async function save(blob,type){
  var url=URL.createObjectURL(blob),img=new Image()
  try{
   img.src=url;await img.decode()
   var canvas=document.createElement('canvas'),w=canvas.width=1280,h=canvas.height=720
   var z=Math.max(w/img.width,h/img.height),dw=img.width*z,dh=img.height*z
   canvas.getContext('2d').drawImage(img,(w-dw)/2,(h-dh)/2,dw,dh)
   await change({action:'add',type:type,photo:canvas.toDataURL('image/jpeg',.87)})
  }finally{URL.revokeObjectURL(url)}
 }
 $('#pictures-add').onclick=function(){files.click()}
 files.onchange=function(){
  var batch=Array.from(files.files)
  run(async function(){
   var count=0
   for(var file of batch){
    note.textContent='Saving '+(count+1)+' of '+batch.length
    try{await save(file,'photo');count++}catch(e){throw Error(count+' saved. '+e.message)}
   }
   return count+' saved. Select a picture to switch.'
  })
 }
 ;['engine','windows'].forEach(function(k){
  $('#pictures-'+k).onclick=function(){run(async function(){
   if(k==='engine'){
    await change({action:'engine'})
    var j,misses=0
    do{
     await new Promise(function(r){setTimeout(r,1000)})
     try{j=await pcCall('/state');misses=0;window.wallStatus(j)}catch(e){if(++misses>20)throw Error('Lost the PC. The recording carries on there.')}
    }while(!j||j.recording||misses)
    following=false
    var done=j.recorded||{error:'failed'}
    if(!done.error){theme(done.name);return wallTitle(done.name)+(done.moving?' saved with its animation. Press 0 on the TV to play it.':' saved. This wallpaper has no movement.')}
    if(done.error!=='failed')throw Error(done.error)
   }
   var r=await fetch(pcUrl('/gallery/'+k),{cache:'no-store'})
   if(!r.ok)throw Error('Wallpaper unavailable. Try a photo instead.')
   if(r.headers.get('X-Builtin')==='Orange'){
    await pcCall('/wallpaper',{name:'Orange'});menu.value='Orange';ls('lookout-wall','Orange');theme('Orange')
    return 'Could not record the movement. Orange keeps its haze.'
   }
   await save(await r.blob(),'desktop')
   return k==='engine'?'Could not record the movement. Saved as a still.':'Saved as a desktop still.'
  })}
 })
})()

// ---- first-time setup: trust the TV's certificate, then pair with the code it shows ----
;(function(){
 var sh=$('#setup'),say=function(t){$('#s-msg').textContent=t},pin=null,id=ls('lookout-id')||'lookout-'+Math.random().toString(36).slice(2,10)
 function tvNow(){$('#s-tvnow').textContent=tvKey?'Paired with '+tvIp+'.':'Not paired yet.'}
 function open(){sh.classList.remove('hide');$('#s-ip').value=tvIp;ip()}
 function ip(){
  var v=$('#s-ip').value.trim(),good=/^(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/.test(v) // home networks only
  $('#s-trust').classList.toggle('off',!good);$('#s-pair').disabled=!good
  if(good){if(v!==tvIp){tvKey='';ls('lookout-key',null)}tvIp=v;ls('lookout-ip',v);$('#s-trust').href='https://'+v+':7345/state/device/power_mode'}
 }
 $('#s-ip').addEventListener('input',ip)
 $('#s-pair').onclick=function(){
  say('Asking the TV for a code\u2026');ls('lookout-id',id)
  tvCall('/pairing/start',{DEVICE_NAME:'Lookout Remote',DEVICE_ID:id}).then(function(i){pin=i;$('#s-code').classList.remove('hide');$('#s-pin').focus();say('Type the code shown on the TV.')},
  function(e){say(e.tv?'The TV said '+e.message+'. Wait a moment and try again.':'Could not reach the TV. Check it is on, then do step 1 first.')})
 }
 $('#s-code').onsubmit=function(e){e.preventDefault()
  if(!pin)return
  tvCall('/pairing/pair',{DEVICE_ID:id,CHALLENGE_TYPE:pin.CHALLENGE_TYPE,RESPONSE_VALUE:$('#s-pin').value.trim(),PAIRING_REQ_TOKEN:pin.PAIRING_REQ_TOKEN}).then(function(i){
   if(!i.AUTH_TOKEN)throw Error('no key')
   tvKey=i.AUTH_TOKEN;ls('lookout-key',tvKey);pin=null;$('#s-pin').value='';$('#s-code').classList.add('hide');sh.classList.add('hide');tvNow();poll();vol('get')
  }).catch(function(e){say(e.tv?'The TV said '+e.message+'. Check the code or ask for a new one.':'Pairing did not finish. Try again.')})
 }
 $('#s-close').onclick=function(){sh.classList.add('hide');tvNow()}
 $('#s-usepc').onclick=function(){
  sh.classList.add('hide');$('#sheet').classList.remove('hide')
  $('#s-pc').scrollIntoView({block:'nearest'})
 }
 $('#s-open').onclick=function(){$('#sheet').classList.add('hide');open()}
 $$('[data-retry]').forEach(function(b){b.addEventListener('click',function(){if(!tvKey)open()})})
 tvNow();buildApps({apps:['Lookout'].concat(PREFS.apps),more:PREFS.more}) // apps show even while the TV is unreachable
 if(!tvKey&&!pcAt)open()
 // Installed phone apps may have separate storage from the browser that opened the link.
 function updatePC(address){
  $('#s-pctransfer').classList.toggle('hide',!address)
  $('#s-pcmanual').value='';$('#s-pcmanual').classList.add('hide')
  $('#s-pccopied').textContent='For your Home Screen app. Keep this address private.'
  pcAt=address;pcChecking=null;pcTried=0
  ls('lookout-pc',address||null)
  $('#s-pcaddress').value=''
  pcSet(false)
  if(address){
   $('#s-pctrust').href=pcUrl('')
   $('#s-pcnow').textContent='Checking PC connection…'
  }else $('#s-pctrust').removeAttribute('href')
  poll()
 }
 $('#s-pclink').onsubmit=function(e){
  e.preventDefault()
  var value=$('#s-pcaddress').value.trim(),address=value?pcAddress(value):pcAt
  if(!address){$('#s-pcnow').textContent='Enter the full local address including the eight characters after the slash.';return}
  updatePC(address)
 }
 $('#s-pcforget').onclick=function(){updatePC('')}
 $('#s-pccopy').onclick=function(){
  if(!pcAt)return
  var link=pcAt.replace('/',':4177/'),note=$('#s-pccopied'),field=$('#s-pcmanual')
  function manual(){
   if(!pcAt||pcAddress(link)!==pcAt)return
   field.value=link;field.classList.remove('hide');field.focus();field.select()
   note.textContent='Copy this private address and paste it in the Home Screen app under PC connection.'
  }
  if(!navigator.clipboard||!navigator.clipboard.writeText)return manual()
  navigator.clipboard.writeText(link).then(function(){
   note.textContent='Copied. Open the Home Screen app and paste it in Settings → PC connection.'
  },manual)
 }
 if(pcAt){
  $('#s-pctransfer').classList.remove('hide')
  $('#s-pctrust').href=pcUrl('')
  $('#s-pcnow').textContent='Checking PC connection…'
 }
 // A Home Screen app comes back without loading again, so it would keep an old version for days.
 document.addEventListener('visibilitychange',function(){
  if(!document.hidden)fetch('version.txt',{cache:'no-store'}).then(function(r){return r.ok?r.text():BUILD}).then(function(v){
   if(v===BUILD||sessionStorage.getItem('lookout-build')===v)return
   sessionStorage.setItem('lookout-build',v);location.reload()
  }).catch(function(){})
 })
 document.addEventListener('visibilitychange',function(){
  if(!document.hidden&&pcAt){pcTried=0;poll()}
 })
 autoOpen();document.addEventListener('visibilitychange',function(){if(!document.hidden)autoOpen()})
 // wallpaper: sets the TV (when Lookout is showing) and this remote's colours
 PREFS.walls.forEach(function(n){$('#s-wall').appendChild(new Option(n,n))})
 $('#s-wall').value=ls('lookout-wall')||PREFS.wall
 $('#s-wall').onchange=function(){var i=PREFS.walls.indexOf(this.value);ls('lookout-wall',this.value);theme(this.value);if(pcUp)return pcCall('/wallpaper',{name:this.value}).catch(function(){pcSet(false)});if(i>=5){if(tvKey&&!away&&screenNow!=='doom')launchLookout(screenNow).catch(function(){link(-1)});return}if(tvKey&&!away&&screenNow!=='doom')pushKeys(chars(String.fromCharCode(80+i))).catch(function(){link(-1)})}
 // weather town: stored here, handed to the TV when Lookout opens
 var found=[],note=function(t){$('#s-wxnote').textContent=t};$('#s-town').value=(ls('lookout-wx')||'').split(',').slice(2).join(',')
 $('#s-find').onsubmit=function(e){e.preventDefault()
  fetch('https://geocoding-api.open-meteo.com/v1/search?count=10&name='+encodeURIComponent($('#s-town').value.split(',')[0].trim())).then(function(r){return r.json()}).then(function(j){
   found=j.results||[];var s=$('#s-towns');s.textContent='';s.classList.remove('hide')
   s.appendChild(new Option(found.length?'Choose your town':'No match',''));found.forEach(function(f,i){s.appendChild(new Option([f.name,f.admin1,f.country_code].filter(Boolean).join(', '),i))})
  }).catch(function(){note('Could not search. Try again.')})
 }
 $('#s-towns').onchange=function(){var f=found[this.value];if(!f)return
  ls('lookout-wx',f.latitude.toFixed(2)+','+f.longitude.toFixed(2)+','+f.name.replace(/[<>]/g,'').slice(0,40));$('#s-town').value=f.name;this.classList.add('hide');note('Saved. The TV picks it up next time you open Lookout from here.')}
})()

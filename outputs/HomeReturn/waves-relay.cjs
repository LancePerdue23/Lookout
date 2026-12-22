'use strict'
const waves=require('./waves.cjs')
const {randomUUID}=require('node:crypto')
const {spawn}=require('node:child_process')
const {setTimeout:delay}=require('node:timers/promises')
const {once}=require('node:events')
let active

function playerUrl({path,season,episode,start,quality}){
 const origin=waves.providers().relayOrigin
 if(!origin||!waves.mainTwo(path,season,episode)||!Number.isInteger(start)||start<0||start>86400)return
 const id=path.match(/\/(\d+)/)[1]
 const route=path.startsWith('/tv/')?'tv/'+id+'?s='+season+'&e='+episode+'&':'movie/'+id+'?'
 return origin+'/embed/'+route+'quality='+(quality==='720'?'720':'1080')+'&autoplay=true&autonext=false&continueprompt=false'+(start?'&t='+start:'')
}

function stopStream(session){
 const stream=session.stream
 session.stream=null
 if(!stream)return
 stream.process?.kill()
 stream.response?.end()
}
function close(session=active){
 if(!session)return
 if(active===session)active=null
 clearTimeout(session.timer)
 stopStream(session)
 session.browser?.close().catch(()=>{})
}

// Runs in the player. MediaRecorder supplies timestamped H.264 and Opus chunks.
// Keep the player alive across seeks, replacing only the outgoing recording.
async function record(target){
 const v=document.querySelector('video')
 if(window.lookoutRecorder){
  v.removeEventListener('ended',window.lookoutEnd)
  window.lookoutRecorder.stop()
  window.lookoutRecorder.stream.getTracks().forEach(t=>t.stop())
 }
 if(target!=null){
  v.currentTime=target
  if(v.seeking)await new Promise(resolve=>v.addEventListener('seeked',resolve,{once:true}))
  await v.play()
 }
 const stream=v.captureStream()
 if(!stream.getAudioTracks().length||!stream.getVideoTracks().length)throw Error('Missing tracks')
 const rec=window.lookoutRecorder=new MediaRecorder(stream,{
  mimeType:'video/mp4;codecs="avc1.42E028,opus"',videoBitsPerSecond:5500000,videoKeyFrameIntervalDuration:500
 })
 const blobs=[]
 rec.ondataavailable=e=>blobs.push(e.data)
 window.lookoutEnd=()=>{if(rec.state!=='inactive')rec.stop()}
 v.addEventListener('ended',window.lookoutEnd,{once:true})
 window.lookoutRead=async()=>{
  if(!blobs.length)return rec.state==='inactive'||v.error?null:''
  const reader=new FileReader()
  const result=new Promise((resolve,reject)=>{
   reader.onload=()=>resolve(reader.result.split(',')[1])
   reader.onerror=reject
  })
  reader.readAsDataURL(new Blob(blobs.splice(0)))
  return result
 }
 rec.start(200)
 return {offset:v.currentTime,duration:v.duration}
}

async function begin(session,target){
 stopStream(session)
 clearTimeout(session.timer)
 session.timer=setTimeout(()=>close(session),15000)
 const timing=await session.frame.evaluate(record,target)
 const stream=session.stream={id:randomUUID()}
 return {ok:true,id:session.id,stream:stream.id,...timing}
}

// A single private HTTP response per playback position. Copy H.264, convert
// only audio to AAC for SmartCast. No media files are written to disk.
async function serve(id,res){
 const session=active,stream=session?.stream
 if(!stream||stream.id!==id||stream.response)return res.writeHead(404).end()
 clearTimeout(session.timer)
 stream.response=res
 const current=()=>session.stream===stream
 const abort=()=>{if(current())close(session)}
 res.once('close',abort)
 try{
  const proc=stream.process=spawn(session.ffmpeg,[
   '-nostdin','-protocol_whitelist','pipe','-probesize','32768','-analyzeduration','100000','-f','mp4','-i','pipe:0',
   '-c:v','copy','-c:a','aac','-ar','48000','-b:a','128k',
   '-movflags','empty_moov+default_base_moof+frag_keyframe','-frag_duration','250000','-f','mp4','pipe:1'
  ],{windowsHide:true,stdio:['pipe','pipe','ignore']})
  proc.once('error',abort)
  proc.stdin.on('error',abort)
  res.writeHead(200,{'Content-Type':'video/mp4','Cache-Control':'no-store'})
  res.flushHeaders()
  proc.stdout.pipe(res)
  while(current()){
   const chunk=await session.frame.evaluate(()=>window.lookoutRead())
   if(!current())return
   if(chunk===null){proc.stdin.end();return}
   if(chunk&&!proc.stdin.write(Buffer.from(chunk,'base64')))await once(proc.stdin,'drain')
   await delay(150)
  }
 }catch{abort()}
}

async function control(session,{action,target}){
 if(action==='rate'){
  if(![0.75,1,1.25,1.5].includes(target))return {ok:false}
  await session.frame.evaluate(rate=>{document.querySelector('video').playbackRate=rate},target)
  return {ok:true}
 }
 if(action==='seek'){
  if(!Number.isInteger(target)||target<0||target>86400)return {ok:false}
  return begin(session,target)
 }
 await session.frame.evaluate(async action=>{
  const v=document.querySelector('video'),rec=window.lookoutRecorder
  if(action==='pause'){v.pause();rec.pause()}
  else{rec.resume();await v.play()}
 },action)
 return {ok:true}
}

// Read captions exposed by the player's own subtitle picker. captureStream
// only transports audio and video, so the TV renders cues on its title clock.
async function englishCaptions(frame){
 function readTrack(){
  const video=document.querySelector('video')
  const track=Array.from(video?.textTracks||[]).find(t=>
   ['captions','subtitles'].includes(t.kind)&&t.cues?.length&&
   (/^en(g)?(-|$)/i.test(t.language)||/^English\b/i.test(t.label)))
  if(!track)return null
  const cues=Array.from(track.cues).slice(0,9000).map(c=>[
   c.startTime,c.endTime,c.getCueAsHTML().textContent.trim().slice(0,600)
  ]).filter(c=>c[2]&&c[1]>c[0]).sort((a,b)=>a[0]-b[0])
  return cues.length?{ok:true,sdh:/SDH|\bCC\b/i.test(track.label),cues}:null
 }
 const existing=await frame.evaluate(readTrack)
 if(existing)return existing
 const menu=frame.locator('button[aria-label="Subtitle settings"],button[title="Subtitle settings"]').first()
 await menu.evaluate(el=>el.click(),null,{timeout:2000})
 // Wait for the language list, not the matching heading or the initial
 // single external track that appears before built-in tracks are populated.
 const english=frame.locator('button').filter({has:frame.getByText('English',{exact:true})}).first()
 await english.waitFor({state:'attached',timeout:3500})
 await frame.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>/^English\s*\d+$/i.test(b.textContent.trim())),null,{timeout:2000}).catch(()=>{})
 await english.evaluate(el=>el.click(),null,{timeout:4000})
 const waitForTrack=async timeout=>{
  const handle=await frame.waitForFunction(readTrack,null,{timeout,polling:250}).catch(()=>null)
  if(!handle)return null
  try{return await handle.jsonValue()}finally{await handle.dispose()}
 }
 const builtIn=frame.getByText('Built-in',{exact:true})
 const best=frame.getByText(/Top rated/i)
 for(const option of [builtIn,best]){
  const found=await option.first().evaluate(el=>{el.click();return true},null,{timeout:1600}).catch(()=>false)
  const result=await waitForTrack(found?3500:600)
  if(result)return result
 }
 return {ok:false}
}

async function handle(data){
 if(data.action!=='start'){
  const session=active
  if(!session||session.id!==data.id)return {ok:false}
  if(data.action==='captions'){
   if(!session.captions)session.captions=englishCaptions(session.frame).catch(()=>({ok:false}))
   const result=await session.captions
   if(!result.ok)session.captions=null
   return result
  }
  if(data.action==='stop'){close(session);return {ok:true}}
  if(!['pause','play','seek','rate'].includes(data.action))return {ok:false}
  session.queue=session.queue.then(()=>control(session,data)).catch(()=>{close(session);return {ok:false}})
  return session.queue
 }
 const url=playerUrl(data)
 if(!url)return {ok:false}
 close()
 const session=active={id:randomUUID(),queue:Promise.resolve()}
 session.timer=setTimeout(()=>close(session),30000)
 try{
  session.ffmpeg=require.resolve('@ffmpeg-installer/win32-x64/ffmpeg.exe')
  const browser=session.browser=await waves.launchBrowser(['--autoplay-policy=no-user-gesture-required','--mute-audio'])
  if(active!==session)throw Error('Cancelled')
  const p=await browser.newPage({serviceWorkers:'block',acceptDownloads:false})
  p.setDefaultTimeout(20000)
  await p.route('http://localhost/',r=>r.fulfill({contentType:'text/html',body:
   '<iframe sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; encrypted-media" referrerpolicy="no-referrer" src="'+url+'"></iframe>'}))
  await p.goto('http://localhost/',{waitUntil:'domcontentloaded'})
  const frame=session.frame=await p.locator('iframe').elementHandle().then(el=>el.contentFrame())
  await frame.waitForFunction(()=>{const v=document.querySelector('video');return v&&!v.paused&&v.currentTime>0&&v.readyState>=2})
  return await begin(session,null)
 }catch{close(session);return {ok:false}}
}
module.exports={handle,close,serve}


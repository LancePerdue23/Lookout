// Records what Wallpaper Engine draws, so scenes, web pages and videos all become the same thing: a still and a silent loop.
const path=require('path'),{execFile}=require('child_process'),{launchBrowser}=require('./waves.cjs')
const engine=(...args)=>new Promise((ok,no)=>execFile(path.join(process.env['ProgramFiles(x86)'],'Steam','steamapps','common','wallpaper_engine','wallpaper32.exe'),['-control',...args],{timeout:15000},e=>e?no(e):ok()))
let busy=false
// Resolves to {still: jpeg data URL, film: mp4 Buffer, or null when nothing moved, loop: ms after which it repeated, or 0}
exports.record=async folder=>{
 if(busy)throw Error('Already recording a wallpaper.')
 busy=true
 // A new name each time: Wallpaper Engine closes windows late, and would take the next recording with it.
 const title='LookoutCapture'+Date.now()
 let browser
 try{
  // Far past every monitor, so the mouse can neither appear in the picture nor tilt a scene that follows it.
  // Positive on purpose: Wallpaper Engine puts negative positions on the main screen. The hidden 16x38 frame makes it 1280x720.
  await engine('openWallpaper','-file',path.join(folder,'project.json'),'-playInWindow',title,'-width','1264','-height','682','-x','20000','-y','20000','-borderless')
  await new Promise(r=>setTimeout(r,3000))
  browser=await launchBrowser(['--auto-select-window-capture-source-by-title='+title])
  const page=await browser.newPage()
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<title>Recorder</title>'}))
  await page.goto('http://localhost/') // screen capture needs a secure origin
  const {still,film,loop}=await Promise.race([page.evaluate(`(${capture})(${findEnd},${mp4})`),new Promise((_,no)=>setTimeout(no,80000,Error('Wallpaper Engine did not draw the wallpaper.')))])
  return {still,film:film&&Buffer.from(film,'base64'),loop}
 }finally{
  if(browser)await browser.close().catch(()=>{})
  await engine('closeWallpaper','-location',title).catch(()=>{})
  busy=false
 }
}
// Where to end the loop, or 0 if no repeat has shown yet. scores: [ms since the start, difference from the start], in order.
// A repeat is a clear dip in the difference. It need not reach zero: sparks and noise differ each time round.
function findEnd(scores,usual,MIN,MAX,FADE){
 const now=scores[scores.length-1][0]
 let dip=null,peak=0
 for(const [at,score] of scores){
  if(at>now-400)break // wait until it has clearly passed
  if(score<.55*usual&&peak>1.6*score&&(!dip||score<.7*dip[1]||(score<dip[1]&&at-dip[0]<400)))dip=[at,score]
  peak=Math.max(peak,score)
 }
 if(!dip)return 0
 // Whole rounds only, with time left to fade.
 const end=dip[0]*Math.ceil(Math.max(MIN,now+FADE)/dip[0])
 return end<=MAX?end:0
}
exports.findEnd=findEnd
// Runs in the page. Records until the wallpaper repeats itself, so it loops where it does on the desktop.
// Many scenes never repeat (drifting smoke, random sparks). Those get the longest recording, fading into its start.
async function capture(findEnd,mp4){
 const MIN=8000,MAX=40000,FADE=1500
 const stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:30,cursor:'never'},audio:false})
 const video=document.createElement('video');video.muted=true;video.srcObject=stream;await video.play()
 const make=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c}
 const canvas=make(1280,720),ctx=canvas.getContext('2d'),tiny=make(64,36),tctx=tiny.getContext('2d',{willReadFrequently:true})
 const frame=()=>new Promise(r=>video.requestVideoFrameCallback(r))
 const draw=()=>{
  const z=Math.max(1280/video.videoWidth,720/video.videoHeight),w=video.videoWidth*z,h=video.videoHeight*z
  ctx.drawImage(video,(1280-w)/2,(720-h)/2,w,h)
 }
 const sample=()=>{tctx.drawImage(canvas,0,0,64,36);return tctx.getImageData(0,0,64,36).data}
 // Wait out a blank window while a large scene loads.
 for(const t=performance.now();performance.now()-t<12000;){
  await frame();draw()
  const s=sample();if(s.some((v,i)=>i%4<3&&Math.abs(v-s[i%4])>12))break
 }
 await new Promise(r=>setTimeout(r,1000))
 // The encoder's first second is soft, so it warms up on frames that are thrown away.
 const chunks=[];let config=null,broken=null,began=0
 const encoder=new VideoEncoder({output:(c,meta)=>{
  if(meta?.decoderConfig?.description)config=meta.decoderConfig
  if(c.timestamp<began||!began)return
  const data=new Uint8Array(c.byteLength);c.copyTo(data);chunks.push({data,at:c.timestamp,key:c.type==='key'})
 },error:e=>{broken=e}})
 encoder.configure({codec:'avc1.4D401F',width:1280,height:720,bitrate:4000000,framerate:30,latencyMode:'realtime',avc:{format:'avc'}})
 let stamp=0
 const encode=keyFrame=>{
  if(broken)throw broken
  stamp=Math.max(stamp+1,Math.round(performance.now()*1000))
  if(keyFrame)began=stamp
  const f=new VideoFrame(canvas,{timestamp:stamp});encoder.encode(f,{keyFrame});f.close()
 }
 const head=[],start=performance.now()
 while(performance.now()-start<FADE){await frame();draw();encode(false);head.push({at:performance.now()-start,sig:sample(),image:await createImageBitmap(canvas)})}
 await encoder.flush();await frame();draw();encode(true)
 const first=sample(),poster=await createImageBitmap(canvas)
 const diff=(a,b)=>{let d=0;for(let i=0;i<a.length;i++)d+=Math.abs(a[i]-b[i]);return d/a.length*4/3}
 let moved=false,steps=0,range=0,count=0,last=first,recent=[],scores=[],loop=0,peak=0,clip=false
 for(const t=performance.now();;){
  await frame()
  const at=performance.now()-t,end=loop||MAX;if(at>=end)break
  draw()
  const sig=sample()
  if(!moved)moved=sig.some((v,i)=>Math.abs(v-first[i])>6)
  count++;steps+=diff(sig,last);range+=diff(sig,first);last=sig
  recent.push({at,sig});while(recent[0].at<at-FADE-200)recent.shift()
  if(at>=FADE+300&&at<end-FADE){
   // How far the last stretch is from the one just before the recording began.
   let score=0
   for(let k=0;k<5;k++){
    const near=(list,want)=>list.reduce((a,b)=>Math.abs(b.at-want)<Math.abs(a.at-want)?b:a)
    score+=diff(near(recent,at-FADE*k/4).sig,near(head,FADE*(1-k/4)).sig)/5
   }
   scores.push([at,score])
   // An exact repeat (a video clip) needs no fade: stop on the frame that leads straight into the first one.
   const exact=Math.min(1.6*steps/count+.1,.35*range/count),before=scores.length>1?scores[scores.length-2][1]:Infinity
   if(at>=MIN&&before<exact&&score>=before){loop=at;break}
   if(before<exact&&peak>2*exact)clip=true
   peak=Math.max(peak,score)
   if(!clip)loop=findEnd(scores,range/count,MIN,MAX,FADE)||loop
  }
  const p=(at-(loop||MAX)+FADE)/FADE
  if(p>0){ctx.globalAlpha=Math.min(1,p);ctx.drawImage(head[Math.min(head.length-1,Math.floor(p*head.length))].image,0,0);ctx.globalAlpha=1}
  encode(false)
 }
 const length=Math.round(performance.now()*1000)-began;await encoder.flush();encoder.close()
 ctx.drawImage(poster,0,0);const still=canvas.toDataURL('image/jpeg',.87)
 stream.getTracks().forEach(t=>t.stop())
 if(!moved||!chunks.length||!config)return {still,film:null,loop}
 const url=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(new Blob([mp4(chunks,new Uint8Array(config.description),length)]))})
 return {still,film:url.split(',')[1],loop}
}
// A plain MP4 around the encoded frames, with its length up front. Times are in 1/90000 s.
function mp4(chunks,avcC,length){
 const n32=(...v)=>v.flatMap(x=>[x>>>24&255,x>>>16&255,x>>>8&255,x&255]),n16=(...v)=>v.flatMap(x=>[x>>>8&255,x&255]),zero=n=>Array(n).fill(0)
 const box=(type,...body)=>{const b=body.flat();return [...n32(b.length+8),...[...type].map(c=>c.charCodeAt(0)),...b]}
 const unity=n32(65536,0,0,0,65536,0,0,0,0x40000000),ticks=us=>Math.round(us*.09),t0=chunks[0].at,total=ticks(length)
 const times=chunks.map((c,i)=>(i+1<chunks.length?ticks(chunks[i+1].at-t0):Math.max(total,ticks(c.at-t0)+1))-ticks(c.at-t0))
 const size=chunks.reduce((a,c)=>a+c.data.length,0),keys=chunks.flatMap((c,i)=>c.key?[i+1]:[])
 const ftyp=box('ftyp',[...'isom'].map(c=>c.charCodeAt(0)),n32(512),[...'isomiso2avc1mp41'].map(c=>c.charCodeAt(0)))
 const moov=start=>box('moov',
  box('mvhd',n32(0,0,0,90000,total,65536),n16(256),zero(10),unity,zero(24),n32(2)),
  box('trak',box('tkhd',n32(3,0,0,1,0,total),zero(16),unity,n32(1280<<16,720<<16)),
   box('mdia',box('mdhd',n32(0,0,0,90000,total),n16(0x55c4,0)),box('hdlr',n32(0,0),[...'vide'].map(c=>c.charCodeAt(0)),zero(13)),
    box('minf',box('vmhd',n32(1),zero(8)),box('dinf',box('dref',n32(0,1),box('url ',n32(1)))),
     box('stbl',box('stsd',n32(0,1),box('avc1',zero(6),n16(1),zero(16),n16(1280,720),n32(0x480000,0x480000,0),n16(1),zero(32),n16(24,65535),box('avcC',[...avcC]))),
      box('stts',n32(0,times.length),times.flatMap(t=>n32(1,t))),
      box('stss',n32(0,keys.length,...keys)),
      box('stsc',n32(0,1,1,chunks.length,1)),
      box('stsz',n32(0,0,chunks.length,...chunks.map(c=>c.data.length))),
      box('stco',n32(0,1,start)))))))
 const start=ftyp.length+moov(0).length+8,out=new Uint8Array(start+size)
 out.set([...ftyp,...moov(start),...n32(size+8),...[...'mdat'].map(c=>c.charCodeAt(0))])
 let at=start;for(const c of chunks){out.set(c.data,at);at+=c.data.length}
 return out
}

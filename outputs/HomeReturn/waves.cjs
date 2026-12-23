'use strict'
const fs=require('node:fs'),path=require('node:path')
const flow=require('./flow.cjs')
const dir=path.join(process.env.LOCALAPPDATA,'SmartCastHomeReturn','waves')
const providersFile=path.join(dir,'providers.json')
const httpsOrigin=v=>{try{const u=new URL(v);return u.protocol==='https:'?u.origin:''}catch{return ''}}
const httpsUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'?u.href:''}catch{return ''}}
function normalizeProviders(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Provider config must be a JSON object.')
 const players=Array.isArray(raw.players)?raw.players.filter(p=>Array.isArray(p)&&typeof p[0]==='string'&&p[0].trim()&&httpsOrigin(p[1])&&typeof p[2]==='string').map(p=>[
  p[0].trim().slice(0,40),
  httpsOrigin(p[1]),
  p[2].slice(0,80),
  ...(typeof p[3]==='string'?[p[3].slice(0,400)]:[]),
  ...(typeof p[4]==='string'?[p[4].slice(0,400)]:[])
 ]):[]
 const relayOrigin=httpsOrigin(raw.relayOrigin)
 const catalogue=httpsOrigin(raw.catalogue)
 const backupCatalogue=httpsOrigin(raw.backupCatalogue)
 const backupDb=httpsOrigin(raw.backupDb)
 if(!players.length&&!relayOrigin&&!catalogue)throw Error('Config must include at least one HTTPS player or catalogue.')
 const out={
  catalogue,
  backupCatalogue,
  backupDb,
  relayOrigin,
  relayLabel:typeof raw.relayLabel==='string'&&raw.relayLabel.trim()?raw.relayLabel.trim().slice(0,32):'PC Relay',
  relayEventPrefix:typeof raw.relayEventPrefix==='string'&&/^[a-z0-9_-]{1,24}$/i.test(raw.relayEventPrefix)?raw.relayEventPrefix:'player',
  fallbackIndex:Number.isInteger(raw.fallbackIndex)&&raw.fallbackIndex>=0&&raw.fallbackIndex<players.length?raw.fallbackIndex:Math.min(3,Math.max(0,players.length-1)),
  altOrigin:httpsOrigin(raw.altOrigin),
  errorEvent:typeof raw.errorEvent==='string'?raw.errorEvent.slice(0,64):'',
  pcFallback:httpsUrl(raw.pcFallback),
  metadata:httpsOrigin(raw.metadata),
  players
 }
 const sourceUrl=httpsUrl(raw.sourceUrl)
 if(sourceUrl)out.sourceUrl=sourceUrl
 return out
}
function providers(){
 try{
  return normalizeProviders(JSON.parse(fs.readFileSync(providersFile,'utf8')))
 }catch{
  return {catalogue:'',backupCatalogue:'',backupDb:'',relayOrigin:'',relayLabel:'PC Relay',relayEventPrefix:'player',fallbackIndex:0,altOrigin:'',errorEvent:'',pcFallback:'',metadata:'',players:[]}
 }
}
function saveProviders(raw,sourceUrl=''){
 const next=normalizeProviders(sourceUrl?{...raw,sourceUrl}:raw)
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(providersFile+'.tmp',JSON.stringify(next,null,2)+'\n','utf8')
 fs.renameSync(providersFile+'.tmp',providersFile)
 stamp=0;retry=0
 return providerSummary()
}
function clearProviders(){
 for(const f of [providersFile,providersFile+'.tmp'])if(fs.existsSync(f))fs.unlinkSync(f)
 list=[];stamp=0;retry=0
 return providerSummary()
}
async function fetchProviders(rawUrl,fetchImpl=globalThis.fetch){
 let u
 try{u=new URL(String(rawUrl||'').trim())}catch{throw Error('Enter a valid HTTPS URL.')}
 if(u.protocol!=='https:')throw Error('Provider URL must use HTTPS.')
 const h=u.hostname.toLowerCase()
 if(h==='localhost'||h.endsWith('.local')||/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$)/.test(h))throw Error('Provider URL must be a public HTTPS address.')
 const res=await fetchImpl(u.href,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)})
 if(!res.ok)throw Error('Could not fetch provider config (HTTP '+res.status+').')
 const text=await res.text()
 if(text.length>65536)throw Error('Provider config file is too large.')
 let parsed
 try{parsed=JSON.parse(text)}catch{throw Error('URL did not return valid JSON.')}
 return saveProviders(parsed,u.href)
}
async function refreshSavedProviders(fetchImpl=globalThis.fetch){
 const url=providers().sourceUrl
 if(!url)return false
 try{await fetchProviders(url,fetchImpl);return true}catch{return false}
}
function providerSummary(){
 const p=providers()
 const totalPlayers=p.players.length+(p.relayOrigin?1:0)
 return {
  configured:totalPlayers>0||Boolean(p.catalogue),
  players:totalPlayers,
  hasCatalogue:Boolean(p.catalogue||p.backupCatalogue||p.metadata),
  hasRelay:Boolean(p.relayOrigin),
  sourceUrl:p.sourceUrl||''
 }
}
function exportProviders(){
 if(!fs.existsSync(providersFile))return null
 return fs.readFileSync(providersFile,'utf8')
}
function clientProviders(){
 const p=providers()
 return {players:p.players,relayOrigin:p.relayOrigin,relayLabel:p.relayLabel,relayEventPrefix:p.relayEventPrefix,fallbackIndex:p.fallbackIndex,altOrigin:p.altOrigin,errorEvent:p.errorEvent}
}
const cache=path.join(dir,'catalogue.json')
const valid=p=>typeof p==='string'&&/^\/(movies|tv)\/\d+[-a-z0-9]*$/i.test(p)
let list=[],stamp=0,flight,retry=0,lastOpen=0
try{list=JSON.parse(fs.readFileSync(cache)).filter(i=>valid(i.path));stamp=fs.statSync(cache).mtimeMs}catch{}
const resumeFile=path.join(dir,'continue.json')
// Preserve existing numeric series keys. Movie IDs can overlap series IDs.
function historyKey(p){
 const id=p.split('/')[2].split('-')[0]
 return p.startsWith('/movies/')?'m'+id:id
}
let history={}
try{
 const saved=JSON.parse(fs.readFileSync(resumeFile,'utf8'))
 for(const [key,v] of Object.entries(saved)){
  if(valid(v?.item?.path)&&historyKey(v.item.path)===key&&typeof v.item.title==='string'&&(!v.item.pic||/^[a-zA-Z0-9]+\.jpg$/.test(v.item.pic))&&Number.isInteger(v.s)&&Number.isInteger(v.e)&&v.times)history[key]=v
 }
}catch{}
const extra=new Map(),searches=new Map(),recent=new Map()
const slugify=t=>String(t||'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
function metaRows(videos){
 const found=new Map()
 for(const v of videos||[]){
  if(Number.isInteger(v?.season)&&v.season>0&&v.season<=999&&Number.isInteger(v?.episode)&&v.episode>0&&v.episode<=10000){
   found.set(v.season,Math.max(found.get(v.season)||0,v.episode))
  }
 }
 return [...found].sort((a,b)=>a[0]-b[0]).map(([number,count])=>({number,count}))
}
async function metaJson(metaOrigin,route,fetchImpl=globalThis.fetch){
 const r=await fetchImpl(metaOrigin+'/'+route+'.json',{signal:AbortSignal.timeout(5500)})
 if(!r.ok)throw Error('Metadata unavailable')
 return r.json()
}
async function metaCatalog(metaOrigin,type,fetchImpl=globalThis.fetch){
 if(!metaOrigin)return []
 const {metas}=await metaJson(metaOrigin,'catalog/'+type+'/top',fetchImpl)
 const out=[]
 for(const m of metas||[]){
  const id=Number(m?.moviedb_id),name=String(m?.name||'').trim()
  if(!Number.isSafeInteger(id)||id<=0||!name||name.length>170)continue
  const prefix=type==='series'?'/tv/':'/movies/'
  const slug=slugify(name)
  const pic=/^tt\d+$/.test(m?.id)?m.id+'.jpg':''
  out.push({path:prefix+id+(slug?'-'+slug:''),title:name,pic})
 }
 return out
}
async function metaSearch(metaOrigin,q,fetchImpl=globalThis.fetch){
 if(!metaOrigin)return []
 const enc=encodeURIComponent(q)
 const [movies,series]=await Promise.all([
  metaJson(metaOrigin,'catalog/movie/top/search='+enc,fetchImpl).then(j=>(j.metas||[]).slice(0,8).map(m=>({type:'movie',m}))).catch(()=>[]),
  metaJson(metaOrigin,'catalog/series/top/search='+enc,fetchImpl).then(j=>(j.metas||[]).slice(0,8).map(m=>({type:'series',m}))).catch(()=>[])
 ])
 const combined=[]
 for(let i=0;i<Math.max(movies.length,series.length);i++){
  if(movies[i])combined.push(movies[i])
  if(series[i])combined.push(series[i])
 }
 const resolved=await Promise.all(combined.slice(0,12).map(async({type,m})=>{
  const imdb=typeof m?.id==='string'&&/^tt\d+$/.test(m.id)?m.id:''
  let id=Number(m?.moviedb_id),name=String(m?.name||'').trim(),videos=null
  if((!Number.isSafeInteger(id)||id<=0)&&imdb){
   const detail=await metaJson(metaOrigin,'meta/'+type+'/'+imdb,fetchImpl).catch(()=>null)
   id=Number(detail?.meta?.moviedb_id)
   if(!name&&detail?.meta?.name)name=String(detail.meta.name).trim()
   videos=detail?.meta?.videos
  }
  if(!Number.isSafeInteger(id)||id<=0||!name||name.length>170)return null
  const prefix=type==='series'?'/tv/':'/movies/'
  const slug=slugify(name)
  if(type==='series'&&videos){
   const rows=metaRows(videos)
   if(rows.length)seasonCache.set(String(id),{at:Date.now(),rows})
  }
  return {path:prefix+id+(slug?'-'+slug:''),title:name,pic:imdb?imdb+'.jpg':''}
 }))
 return [...new Map(resolved.filter(Boolean).map(i=>[i.path,i])).values()]
}
async function metaSeasons(metaOrigin,title,fetchImpl=globalThis.fetch){
 if(!metaOrigin||!title)return []
 const imdb=title.pic?.match(/^(tt\d+)\.jpg$/)?.[1]
 let id=imdb||''
 if(!id){
  const cleanTitle=title.title.replace(/\s*\(\d{4}\)$/,'')
  const clean=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
  const {metas}=await metaJson(metaOrigin,'catalog/series/top/search='+encodeURIComponent(cleanTitle),fetchImpl).catch(()=>({}))
  const match=(metas||[]).find(m=>clean(m?.name||'')===clean(cleanTitle))
  if(match?.id&&/^tt\d+$/.test(match.id))id=match.id
 }
 if(!id)return []
 const {meta}=await metaJson(metaOrigin,'meta/series/'+id,fetchImpl).catch(()=>({}))
 return metaRows(meta?.videos)
}
async function findTitles(q){
 const cfg=providers()
 if(cfg.metadata){
  const viaMeta=await metaSearch(cfg.metadata,q).catch(()=>null)
  if(viaMeta?.length)return viaMeta
 }
 if(cfg.catalogue||(cfg.backupCatalogue&&cfg.backupDb)){
  const browser=await launchBrowser()
  try{
   const primary=cfg.catalogue?await waveTitles(browser,cfg.catalogue,q).catch(()=>null):null
   if(primary?.length)return primary
   const other=cfg.backupCatalogue&&cfg.backupDb?await flow.read(browser,{site:cfg.backupCatalogue,db:cfg.backupDb,query:q}).catch(()=>null):null
   if(other?.length)return other
   if(primary)return primary
   if(other)return other
  }finally{await browser.close()}
 }
 const needle=q.toLowerCase()
 const local=known().filter(i=>i.title.toLowerCase().includes(needle))
 if(local.length)return local
 throw Error('Search unavailable')
}
async function waveTitles(browser,site,q){
  for(let attempt=0;attempt<2;attempt++){
   const page=await browser.newPage({serviceWorkers:'block',acceptDownloads:false})
   try{
    const url=site+'/search?query='+encodeURIComponent(q)
    await page.context().route('**/*',route=>{
     const r=route.request(),u=new URL(r.url())
     if(u.origin===site&&r.method()==='GET'&&(
      (r.resourceType()==='document'&&r.frame()===page.mainFrame()&&u.pathname==='/search')||
      (r.resourceType()==='script'&&u.pathname.startsWith('/_next/static/'))||
      u.pathname==='/api/search/query'))return route.continue()
     return route.abort()
    })
    const response=page.waitForResponse(r=>{
     const u=new URL(r.url())
     return u.pathname==='/api/search/query'&&u.origin===site&&u.searchParams.get('query')===q&&r.ok()
    },{timeout:8000}).then(r=>r.json()).catch(()=>null)
    await page.goto(url,{timeout:8000,waitUntil:'domcontentloaded'})
    const data=await response
    if(!Array.isArray(data?.results))continue
    if(!data.results.length)return []
    await page.waitForSelector('a#film-card',{state:'attached',timeout:2000})
    const cards=await page.locator('a#film-card').evaluateAll(nodes=>nodes.map(a=>({
     path:a.getAttribute('href'),title:a.querySelector('h3')?.textContent.trim()
    })))
    const results=[]
    for(const card of cards){
     if(!valid(card.path)||!card.title||card.title.length>170)continue
     const id=+card.path.split('/')[2].split('-')[0]
     const info=data.results.find(i=>i.id===id&&i.media_type===(card.path.startsWith('/tv/')?'tv':'movie'))
     if(!info)continue
     const pic=info.poster_path?.match(/^\/([a-zA-Z0-9]+\.jpg)$/)?.[1]||''
     results.push({...card,pic})
    }
    if(results.length)return results
   }catch{}finally{await page.close()}
  }
  throw Error('Search unavailable')
}
async function search(encoded){
 let q
 try{q=decodeURIComponent(encoded).trim()}catch{return {error:true}}
 if(!q||q.length>50)return {error:true}
 const key=q.toLowerCase(),hit=recent.get(key)
 if(hit&&Date.now()-hit.at<900000)return {items:hit.items}
 if(searches.has(key))return searches.get(key)
 if(searches.size>=2)return {error:true}
 const job=findTitles(q).then(items=>{
  for(const i of items)extra.set(i.path,i)
  recent.set(key,{items,at:Date.now()})
  if(recent.size>40)recent.delete(recent.keys().next().value)
  while(extra.size>1200)extra.delete(extra.keys().next().value)
  return {items}
 }).catch(()=>({error:true})).finally(()=>searches.delete(key))
 searches.set(key,job)
 return job
}

function known(includeExtra=true){
 const past=Object.values(history).map(h=>h.item)
 return [...new Map([...past,...list,...(includeExtra?extra.values():[])].map(i=>[i.path,i])).values()]
}
function savePlace({path:p,season:s,episode:e,watched,duration}){
 if(!valid(p)||!mainTwo(p,s,e))return false
 if(p.startsWith('/movies/')&&(s!==0||e!==0||watched===undefined))return false
 const id=historyKey(p),key='s'+s+'e'+e,item=known().find(i=>i.path===p)
 const old=history[id],times={...old?.times}
 if(watched!==undefined){
  if(!Number.isFinite(watched)||!Number.isFinite(duration)||watched<0||duration<=0||watched>duration+2||duration>86400)return false
  if(watched<3&&times[key]?.watched>10)return true
  times[key]={watched:Math.floor(watched),duration:Math.round(duration)}
 }
 const next={...history,[id]:{item,s,e,times,at:Date.now()}}
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(resumeFile+'.new',JSON.stringify(next));fs.renameSync(resumeFile+'.new',resumeFile)
 history=next;return true
}

function launchBrowser(args=[]){
 const roots=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
 const executablePath=['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe']
  .flatMap(relative=>roots.map(root=>path.join(root,relative))).find(file=>fs.existsSync(file))
 if(!executablePath)throw Error('Install Chrome or Edge to use Watch.')
 return require('playwright-core').chromium.launch({executablePath,headless:true,args})
}
async function refresh(){
 const cfg=providers(),site=cfg.catalogue
 if(!site&&(!cfg.backupCatalogue||!cfg.backupDb)&&!cfg.metadata)return
 let results=[]
 if(site||(cfg.backupCatalogue&&cfg.backupDb)){
  const browser=await launchBrowser()
  try{
   results=await Promise.all(['/','/tv'].map(async route=>{
    let items=[]
    if(site){
     const p=await browser.newPage({javaScriptEnabled:false,serviceWorkers:'block'})
     await p.route('**/*',r=>r.request().resourceType()==='document'&&r.request().url()===site+route?r.continue():r.abort())
     for(let i=0;i<2&&!items.length;i++){
      try{
       await p.goto(site+route,{timeout:8500,waitUntil:'domcontentloaded'})
       items=await p.evaluate(()=>Array.from(document.querySelectorAll('a#film-card')).map(a=>{
        const title=a.querySelector('h3')?.textContent.trim()
        const pic=decodeURIComponent(a.querySelector('img')?.getAttribute('src')||'').match(/image\.tmdb\.org\/t\/p\/w\d+\/([a-zA-Z0-9]+\.jpg)/)
        return {title,path:a.getAttribute('href'),pic:pic?.[1]||''}
       }))
      }catch{}
     }
     await p.close()
    }
    const prefix=route==='/'?'/movies/':'/tv/'
    let clean=items.filter(i=>i.title&&i.title.length<170&&valid(i.path)&&i.path.startsWith(prefix))
    if(!clean.length&&cfg.backupCatalogue&&cfg.backupDb)clean=await flow.read(browser,{site:cfg.backupCatalogue,db:cfg.backupDb,type:route==='/'?'movie':'tv'}).catch(()=>[])
    return clean
   }))
  }finally{await browser.close()}
 }
 if(cfg.metadata){
  const [m,s]=await Promise.all([
   results[0]?.length?results[0]:metaCatalog(cfg.metadata,'movie').catch(()=>[]),
   results[1]?.length?results[1]:metaCatalog(cfg.metadata,'series').catch(()=>[])
  ])
  results=[m.length?m:list.filter(i=>i.path.startsWith('/movies/')),s.length?s:list.filter(i=>i.path.startsWith('/tv/'))]
 }else{
  results=[results[0]?.length?results[0]:list.filter(i=>i.path.startsWith('/movies/')),results[1]?.length?results[1]:list.filter(i=>i.path.startsWith('/tv/'))]
 }
 const unique=[...new Map(results.flat().map(i=>[i.path,i])).values()]
 if(!unique.length)throw Error('Catalogue unavailable')
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(cache+'.new',JSON.stringify(unique));fs.renameSync(cache+'.new',cache)
 stamp=Date.now();list=unique
}
async function catalogue(){
 if(Date.now()-stamp>6*3600000&&!flight&&Date.now()>retry){
  retry=Date.now()+120000
  flight=refresh().catch(()=>{}).finally(()=>flight=null)
 }
 if(!list.length)await flight
 return {items:known(false),stamp,history:Object.fromEntries(Object.entries(history).map(([k,{s,e,times,at}])=>[k,{s,e,times,at}]))}
}
function imageMime(buf){
 if(!buf||buf.length<12)return ''
 if(buf[0]===255&&buf[1]===216)return 'image/jpeg'
 if(buf[0]===137&&buf[1]===80&&buf[2]===78&&buf[3]===71)return 'image/png'
 if(buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP')return 'image/webp'
 return ''
}
async function cover(res,name){
 if(!/^[a-zA-Z0-9]+\.jpg$/.test(name)||!known().some(i=>i.pic===name))return res.writeHead(404).end()
 try{
  const f=path.join(dir,name)
  let data
  if(fs.existsSync(f))data=fs.readFileSync(f)
  else{
   const src=/^tt\d+\.jpg$/.test(name)?'https://images.metahub.space/poster/small/'+name.slice(0,-4)+'/img':'https://image.tmdb.org/t/p/w300/'+name
   const r=await fetch(src,{redirect:'error',signal:AbortSignal.timeout(9000)})
   if(!r.ok)throw Error()
   data=Buffer.from(await r.arrayBuffer())
   if(data.length>750000||!imageMime(data))throw Error()
   fs.mkdirSync(dir,{recursive:true})
   fs.writeFileSync(f,data)
  }
  const mime=imageMime(data)||'image/jpeg'
  res.writeHead(200,{'Content-Type':mime,'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'});res.end(data)
 }catch{res.writeHead(404).end()}
}
const seasonCache=new Map(),requests=new Map()
function parseSeasons(html){
 const found=new Map()
 // Read only season numbers and counts from the public series page.
 const clean=html.replace(/<!--.*?-->/g,'').replace(/\\"/g,'"')
 for(const m of clean.matchAll(/"episode_count":(\d+)[^{}]{0,6000}?"season_number":(\d+)/g))found.set(+m[2],+m[1])
 for(const m of clean.matchAll(/<h3[^>]*>Season\s+(\d+)\s*\(\s*(\d+)\s+Episodes?\s*\)<\/h3>/gi))found.set(+m[1],+m[2])
 return [...found].filter(([n,count])=>n>0&&n<=999&&count>0&&count<=10000).sort((a,b)=>a[0]-b[0]).map(([number,count])=>({number,count}))
}
async function seasons(id){
 const title=known().find(i=>i.path.startsWith('/tv/'+id+'-')||i.path==='/tv/'+id)
 if(!/^\d+$/.test(id)||!title)return []
 const file=path.join(dir,'seasons-'+id+'.json')
 let saved=seasonCache.get(id)
 if(!saved)try{
  const data=JSON.parse(fs.readFileSync(file,'utf8'))
  if(data.rows.length&&data.rows.every(r=>Number.isInteger(r.number)&&r.number>0&&r.number<=999&&Number.isInteger(r.count)&&r.count>0&&r.count<=10000)){
   saved=data;seasonCache.set(id,saved)
  }
 }catch{}
 if(saved&&Date.now()-saved.at<21600000)return saved.rows
 if(requests.has(id))return requests.get(id)
 if(requests.size>=2)return saved?.rows||[]
 const job=(async()=>{
  const cfg=providers(),site=cfg.catalogue
  let rows=[]
  if(cfg.metadata){
   rows=await metaSeasons(cfg.metadata,title).catch(()=>[])
  }
  if(!rows.length&&(site||(cfg.backupCatalogue&&cfg.backupDb))){
   const browser=await launchBrowser()
   try{
    const p=await browser.newPage({javaScriptEnabled:false,serviceWorkers:'block'})
    const url=site?site+title.path:''
    if(url)await p.route('**/*',r=>r.request().resourceType()==='document'&&r.request().url()===url?r.continue():r.abort())
    async function fromWaves(){
    if(!url)return []
    for(let attempt=0;attempt<2;attempt++){
     try{
      const response=await p.goto(url,{waitUntil:'domcontentloaded',timeout:8500})
      if(!response?.ok())continue
      const parsed=parseSeasons(await response.text())
      if(parsed.length)return parsed
     }catch{}
    }
    return []
    }
    const fromFlow=()=>cfg.backupCatalogue&&cfg.backupDb?flow.read(browser,{site:cfg.backupCatalogue,db:cfg.backupDb,query:title.title,id}).catch(()=>[]):Promise.resolve([])
    rows=await (title.flow?fromFlow():fromWaves())
    if(!rows.length)rows=await (title.flow?fromWaves():fromFlow())
   }finally{await browser.close()}
  }
  if(rows.length){
   const data={at:Date.now(),rows}
   seasonCache.set(id,data)
   try{
    fs.mkdirSync(dir,{recursive:true})
    fs.writeFileSync(file+'.new',JSON.stringify(data));fs.renameSync(file+'.new',file)
   }catch{}
   return rows
  }
  return saved?.rows||[]
 })().catch(()=>saved?.rows||[]).finally(()=>requests.delete(id))
 requests.set(id,job)
 return job
}
function mainTwo(p,s,e){
 if(!valid(p)||!known().some(i=>i.path===p))return null
 const id=p.match(/\/(\d+)/)[1]
 const root=providers().pcFallback
 if(!root)return null
 if(p.startsWith('/movies/'))return root+'movie/'+id+'?color=0278fd'
 if(!Number.isInteger(s)||!Number.isInteger(e)||s<1||s>999||e<1||e>10000)return null
 return root+'tv/'+id+'/'+s+'/'+e+'?color=0278fd'
}

async function firefox(p,s=1,e=1){
 const dest=mainTwo(p,s,e);if(!dest)return false
 if(!valid(p)||!known().some(i=>i.path===p)||Date.now()-lastOpen<3500)return false
 const exe=path.join(process.env.ProgramFiles,'Mozilla Firefox','firefox.exe')
 if(!fs.existsSync(exe))return false
 lastOpen=Date.now()
 return new Promise(resolve=>{
  const proc=require('node:child_process').spawn(exe,['-new-tab',dest],{stdio:'ignore',windowsHide:false})
  proc.once('error',()=>resolve(false));proc.once('spawn',()=>{proc.unref();resolve(true)})
 })
}
module.exports={launchBrowser,providers,clientProviders,providerSummary,saveProviders,clearProviders,fetchProviders,refreshSavedProviders,exportProviders,normalizeProviders,metaSearch,metaCatalog,metaSeasons,search,savePlace,catalogue,cover,firefox,seasons,mainTwo,parseSeasons}

// Optional presentation data. Playback and season counts still come from the catalogue.
const detailsCache=new Map()
async function details(key){
 if(!/^m?\d+$/.test(key))return {}
 const metaOrigin=providers().metadata
 if(!metaOrigin)return {}
 const item=known().find(i=>historyKey(i.path)===key)
 if(!item)return {}
 if(detailsCache.has(key))return detailsCache.get(key)
 async function json(route){
  const response=await fetch(metaOrigin+'/'+route+'.json',{signal:AbortSignal.timeout(4500)})
  if(!response.ok)throw Error('Metadata unavailable')
  return response.json()
 }
 async function load(){
  const type=key.startsWith('m')?'movie':'series'
  const title=item.title.replace(/\s*\(\d{4}\)$/,'')
  const year=item.title.match(/\((\d{4})\)$/)?.[1]
  const clean=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
  const {metas}=await json('catalog/'+type+'/top/search='+encodeURIComponent(title))
  const match=metas.find(m=>clean(m.name)===clean(title)&&(!year||String(m.releaseInfo).startsWith(year)))
  if(!/^tt\d+$/.test(match?.id))return {}
  const result={imdb:match.id,year:String(match.releaseInfo||'').slice(0,4),episodes:{}}
  const {meta}=await json('meta/'+type+'/'+match.id).catch(()=>({}))
  result.description=meta?.description?.slice(0,450)
  result.genre=meta?.genres?.slice(0,2).join(' · ')
  if(type==='series')for(const v of meta?.videos||[]){
   if(v.season>0&&v.episode>0&&typeof v.name==='string')result.episodes[v.season+'-'+v.episode]=v.name.slice(0,160)
  }
  return result
 }
 const job=load().catch(()=>{detailsCache.delete(key);return {}})
 if(detailsCache.size>=400)detailsCache.delete(detailsCache.keys().next().value)
 detailsCache.set(key,job)
 return job
}
module.exports.details=details

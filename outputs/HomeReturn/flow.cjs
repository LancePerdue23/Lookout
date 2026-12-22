// Read catalogue responses from a user-configured backup catalogue origin.
// No external navigation, media, third-party scripts or persistent browser state.
function card(i,type){
 const title=(type==='tv'?i.name:i.title)?.trim()
 if(!['movie','tv'].includes(type)||!title||title.length>170||!Number.isSafeInteger(i.id)||i.id<=0||i.adult)return
 const pic=i.poster_path?.match(/^\/([a-zA-Z0-9]+\.jpg)$/)?.[1]||''
 const slug=title.toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
 return {path:'/'+(type==='tv'?'tv':'movies')+'/'+i.id+(slug?'-'+slug:''),title,pic,flow:true}
}
async function read(browser,{site,db,query,type,id}){
 if(!site||!db)throw Error('Backup catalogue not configured')
 const url=new URL(site+(query?'/search?q='+encodeURIComponent(query):type==='tv'?'/tv-shows':'/movies')).href
 const listings=type==='tv'?['/discover/tv','/tv/popular','/tv/top_rated','/trending/tv/day']:['/discover/movie','/movie/popular','/movie/top_rated','/trending/movie/day']
 const allowed=query?['/search/multi']:listings
 const result=new Map()
 for(let attempt=0;attempt<2;attempt++){
  const p=await browser.newPage({serviceWorkers:'block',acceptDownloads:false})
  try{
   let resolveDetail
   const detail=new Promise(resolve=>{resolveDetail=resolve})
   await p.context().route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url()),t=req.resourceType()
    if(id&&u.origin===db&&u.pathname==='/tv/'+id&&req.method()==='GET'&&req.frame()===p.mainFrame()){
     try{
      const response=await r.fetch({timeout:2300,maxRedirects:0})
      resolveDetail(response.ok()?await response.json():null)
      return r.fulfill({response})
     }catch{resolveDetail(null);return r.abort()}
    }
    if(req.method()==='GET'&&req.frame()===p.mainFrame()&&(
     (u.origin===site&&(t==='document'&&u.href===url||['script','stylesheet'].includes(t)&&u.pathname.startsWith('/_next/static/')))||
     (u.origin===db&&['xhr','fetch'].includes(t)&&allowed.includes(u.pathname))
    ))return r.continue()
    return r.abort()
   })
   function match(r){const u=new URL(r.url());return r.ok()&&u.origin===db&&allowed.includes(u.pathname)}
   function collect(data){
    if(!Array.isArray(data?.results))return
    for(const i of data.results){
     const item=card(i,type||i.media_type)
     if(item)result.set(item.path,item)
    }
   }
   if(!query)p.on('response',r=>{if(match(r))r.json().then(collect).catch(()=>{})})
   const first=p.waitForResponse(match,{timeout:4300}).then(r=>r.json()).catch(()=>null)
   await p.goto(url,{waitUntil:'domcontentloaded',timeout:4400})
   const data=await first
   if(!Array.isArray(data?.results))continue
   collect(data)
   if(id){
    const item=data.results.find(i=>i.media_type==='tv'&&String(i.id)===id)
    if(!item)continue
    const poster=p.getByAltText(item.name,{exact:true}).first()
    await poster.waitFor({state:'visible',timeout:1200})
    const box=await poster.boundingBox()
    if(!box)continue
    await p.mouse.click(box.x+box.width/2,box.y+box.height/2)
    const info=await Promise.race([detail,new Promise(resolve=>setTimeout(resolve,2700).unref())])
    if(info?.id!==+id||!Array.isArray(info.seasons))continue
    const rows=info.seasons.map(s=>({number:s.season_number,count:s.episode_count})).filter(r=>Number.isInteger(r.number)&&r.number>0&&r.number<=999&&Number.isInteger(r.count)&&r.count>0&&r.count<=10000)
    if(rows.length)return rows.sort((a,b)=>a.number-b.number)
   }else{
    if(!query)await p.waitForTimeout(550)
    return [...result.values()]
   }
  }catch{}finally{await p.close()}
 }
 if(id)return []
 if(result.size)return [...result.values()]
 throw Error('Backup catalogue unavailable')
}
module.exports={read}

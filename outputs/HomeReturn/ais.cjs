// AI screen (5): plan usage and live activity for Claude, Codex and Gemini. Threads come from T3 Code's database; sessions run outside T3
// come from the logs Claude Code and Codex keep (and every session if the database is missing).
// Read-only. No sign-in token is touched: Claude's own CLI answers /usage without a model call, Codex logs its limits.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFile}=require('node:child_process')
const claudeDir=path.join(os.homedir(),'.claude','projects'),codexDir=path.join(os.homedir(),'.codex')
const STALE=600000 // a turn with no log entry for this long is shown as idle
const t3File=path.join(os.homedir(),'.t3','userdata','statev2.sqlite'),T3_STALE=1800000,P='orchestration_v2_projection_'
const T3_NAME={claudeAgent:'claude',codex:'codex',antigravity:'gemini'} // antigravity is how T3 runs Gemini

// Commands can contain keys, and this goes to a TV over plain http
function redact(s){
 return s.replace(/\b(sk-|gh[pousr]_|github_pat_|xox[a-z]-|AKIA|AIza|eyJ)[\w.\/+=-]{8,}/g,'[hidden]')
  .replace(/\bBearer\s+\S+/gi,'Bearer [hidden]')
  .replace(/((?:token|passw(?:or)?d|secret|api[_-]?key|authorization)["']?\s*[=:]\s*)("[^"]*"|'[^']*'|\S+)/gi,'$1[hidden]')
  .replace(/:\/\/[^\s\/:@]+:[^\s\/@]+@/g,'://[hidden]@')
}
function clean(s,max){
 s=redact(String(s||'')).trim()
 return s.length>max?s.slice(0,max)+'…':s
}
const oneLine=s=>String(s||'').replace(/\s+/g,' ')

// Last complete entries of a log. Single entries can be megabytes, so look further back until there is something to show.
function tail(file,parse){
 const fd=fs.openSync(file,'r')
 try{
  const size=fs.fstatSync(fd).size
  for(let want=524288;;want*=4){
   const b=Buffer.alloc(Math.min(want,size));fs.readSync(fd,b,0,b.length,size-b.length)
   const rows=b.toString().split('\n');if(b.length<size)rows.shift()
   const out=parse(rows.flatMap(l=>{try{return [JSON.parse(l)]}catch{return []}}))
   if(out.lines.length>=12||b.length===size||want>=8388608)return out
  }
 }finally{fs.closeSync(fd)}
}
function session(lines,title,open,at){return {title:clean(oneLine(title),70),project:'outside T3',state:open&&Date.now()-at<STALE?'working':'done',at,lines:lines.slice(-30)}}

function parseClaude(rows,sub=false){
 const lines=[],tools={};let title='',open=false,at=0
 const add=(k,s,max)=>{s=clean(s,max);if(s)lines.push({k,s});return lines.at(-1)}
 for(const o of rows){
  if(o.type==='custom-title'||o.type==='ai-title')title=o.customTitle||o.aiTitle||title
  if((o.type!=='user'&&o.type!=='assistant')||!!o.isSidechain!==sub||o.isMeta||!o.message)continue
  at=Date.parse(o.timestamp)||at
  const c=o.message.content,parts=typeof c==='string'?[{type:'text',text:c}]:c||[]
  open=o.type==='user'||!['end_turn','stop_sequence','refusal'].includes(o.message.stop_reason)
  for(const p of parts){
   if(p.type==='text'){
    const text=p.text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g,'')
    if(/^\[Request interrupted/.test(text))open=false
    add(o.type==='user'?'you':'say',text,o.type==='user'?200:500)
   }else if(p.type==='tool_use'){
    const i=p.input||{},what=i.description||i.command||(i.file_path&&path.basename(i.file_path))||i.pattern||i.query||i.url||i.skill||''
    tools[p.id]=add('tool',p.name.replace(/^mcp__(.*?)__/,'$1: ')+(what?'('+oneLine(what)+')':''),150)
   }else if(p.type==='tool_result'&&p.is_error&&tools[p.tool_use_id])tools[p.tool_use_id].bad=true
  }
 }
 return {lines,title,open,at}
}
function parseCodex(rows){
 const lines=[];let open=true,at=0,limits=null
 const add=(k,s,max,bad)=>{s=clean(s,max);if(s)lines.push({k,s,...(bad?{bad}:{})})}
 for(const o of rows){
  at=Date.parse(o.timestamp)||at
  const p=o.payload;if(o.type!=='event_msg'||!p)continue
  if(p.type==='task_started')open=true
  if(p.type==='task_complete'||p.type==='turn_aborted')open=false
  if(p.type==='token_count'&&p.rate_limits?.limit_id==='codex')limits={at,...p.rate_limits}
  if(p.type!=='item_completed')continue
  const i=p.item,text=(i.content||[]).map(c=>c.text||'').join('\n')
  if(i.type==='AgentMessage')add('say',text,500)
  else if(i.type==='UserMessage')add('you',/^<send_user_message_question_reply>/.test(text)?(text.match(/"answer":"([^"]*)"/)||[])[1]:text,200)
  else if(i.type==='CommandExecution')add('tool','Shell('+oneLine((i.command||[]).at(-1))+')',150,i.status==='failed')
  else if(i.type==='Extension')add('tool',i.kind+(i.query?'('+oneLine(i.query)+')':''),150)
  else if(!['Reasoning','ContextCompaction'].includes(i.type))add('tool',i.type+(i.path?'('+path.basename(i.path)+')':''),150)
 }
 return {lines,open,at,limits}
}

// Two cards at most: needs-you first, then the newest working threads, else the latest one when idle. The start time decides, so they do not swap places.
// Every other live thread and subagent becomes one line.
const live=s=>s.state==='working'||s.state==='needs'
function arrange(list){
 const on=list.filter(live).sort((a,b)=>(b.state==='needs')-(a.state==='needs')||b.started-a.started),main=on.filter(s=>!s.sub).slice(0,2)
 const rest=on.filter(s=>!main.includes(s)).sort((a,b)=>a.sub-b.sub),latest=list.filter(s=>!s.sub).sort((a,b)=>b.at-a.at),top=on.filter(s=>!s.sub)
 return {sessions:main.length?main:latest.slice(0,1),n:{working:top.filter(s=>s.state==='working').length,needs:top.filter(s=>s.state==='needs').length},
  more:rest.slice(0,rest.length>3?2:3).map(s=>({title:s.title,project:s.project,sub:s.sub,state:s.state})),hidden:rest.length>3?rest.length-2:0}
}
function logs(dir,sub){
 try{return fs.readdirSync(dir).filter(f=>f.endsWith('.jsonl')).map(f=>{const file=path.join(dir,f),s=fs.statSync(file);return {file,sub,m:s.mtimeMs,started:s.birthtimeMs}})}catch{return []}
}
function claude(){
 const seen=new Set(),now=Date.now(),all=[]
 for(const d of fs.readdirSync(claudeDir)){
  for(const f of logs(path.join(claudeDir,d),false))all.push(f,...logs(path.join(f.file.slice(0,-6),'subagents'),true))
 }
 // a session that changes folder can leave its log in both places: keep the newer
 const files=all.sort((a,b)=>b.m-a.m).filter(f=>{const id=path.basename(f.file);return !seen.has(id)&&seen.add(id)})
 const latest=files.find(f=>!f.sub)
 return files.filter(f=>f===latest||now-f.m<STALE).flatMap(f=>{
  let meta={}
  if(f.sub){try{meta=JSON.parse(fs.readFileSync(f.file.slice(0,-6)+'.meta.json','utf8'))}catch{}if(meta.finished)return []}
  let r;try{r=tail(f.file,rows=>parseClaude(rows,f.sub))}catch{return []}
  return [{...session(r.lines,f.sub?meta.description||meta.agentType||'Agent':r.title||'Claude Code',r.open,r.at),id:path.basename(f.file,'.jsonl'),sub:f.sub,started:f.started}]
 })
}
let codexLimits=null
function codex(){
 // Windows does not refresh the date of a log Codex holds open, so ask Codex's own thread list what is recent
 const {DatabaseSync}=require('node:sqlite')
 const name=fs.readdirSync(codexDir).filter(f=>/^state_\d+\.sqlite$/.test(f)).sort((a,b)=>parseInt(b.slice(6))-parseInt(a.slice(6)))[0]
 if(!name)throw Error('No Codex history on this PC')
 const db=new DatabaseSync(path.join(codexDir,name),{readOnly:true});let rows
 // Guardian reviews are Codex's constant automatic approval checks, not work
 try{rows=db.prepare("SELECT id,rollout_path,name,title,source,agent_nickname,created_at FROM threads WHERE archived=0 AND source NOT LIKE '%\"guardian\"%' ORDER BY updated_at DESC LIMIT 16").all()}finally{db.close()}
 return rows.flatMap(t=>{
  let r;try{r=tail(t.rollout_path,parseCodex)}catch{return []}
  if(r.limits&&(!codexLimits||r.limits.at>codexLimits.at))codexLimits=r.limits
  const sub=t.source.startsWith('{"subagent"'),role=(t.source.match(/"agent_path":"[^"]*?([^"\/]+)"/)||[])[1]
  return [{...session(r.lines,t.name||t.title||[role,t.agent_nickname&&'('+t.agent_nickname+')'].filter(Boolean).join(' ')||'Agent',r.open,r.at),id:t.id,sub,started:t.created_at}]
 })
}

const windowName=m=>m===300?'5-hour':m===10080?'Weekly':Math.round(m/60)+'-hour'
function codexUsage(l,now=Date.now()){
 if(!l)return null
 const windows=[l.primary,l.secondary].filter(Boolean).map(w=>{
  const over=w.resets_at*1000<now
  return {name:windowName(w.window_minutes),used:over?0:w.used_percent,reset:over?'has reset':'resets '+new Date(w.resets_at*1000).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}
 })
 const credits=l.credits&&l.credits.has_credits&&!l.credits.unlimited?Math.floor(+l.credits.balance):null
 return {windows,at:l.at,note:credits===null?'':credits+' credits left'}
}
function parseUsage(text){
 return [...text.matchAll(/^Current (.+?): (\d+(?:\.\d+)?)% used(?:.*?(resets [^(\n]+))?/gm)].map(m=>({name:m[1]==='session'?'5-hour':m[1]==='week (all models)'?'Weekly':m[1],used:+m[2],reset:(m[3]||'').trim()}))
}
let claudeUse=null,asked=0
function claudeUsage(){
 if(Date.now()-asked<180000)return
 asked=Date.now()
 const env={...process.env};for(const k in env)if(/^(ANTHROPIC|CLAUDE)/i.test(k))delete env[k] // use the plan sign-in, never a stray API key
 const own=path.join(os.homedir(),'.local','bin','claude.exe')
 execFile(fs.existsSync(own)?own:'claude',['-p','/usage','--safe-mode','--no-session-persistence','--strict-mcp-config'],{cwd:os.tmpdir(),env,timeout:45000,windowsHide:true},(e,out)=>{
  const windows=e?[]:parseUsage(out)
  if(windows.length)claudeUse={windows,at:Date.now(),note:''}
 }).stdin?.end()
}

// T3 Code keeps every thread of all three providers in one database. Opened read-only for a moment, never written.
function t3(file=t3File){
 const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(file,{readOnly:true}),now=Date.now(),list=[]
 try{
  const q=(sql,...a)=>db.prepare(sql).all(...a),ms=t=>Date.parse(t)||now
  const ids=new Set(q(`SELECT json_extract(payload_json,'$.nativeThreadRef.nativeId') id FROM ${P}provider_threads LIMIT 500`).map(r=>r.id))
  const asking=new Set(q(`SELECT thread_id FROM ${P}runtime_requests WHERE status='pending' LIMIT 100`).map(r=>r.thread_id))
  const first={}
  for(const t of q(`SELECT t.thread_id id,t.title,coalesce(t.provider_instance_id,t.default_provider) inst,t.updated_at,p.title project FROM ${P}threads t
   LEFT JOIN projection_projects p ON p.project_id=t.project_id WHERE t.archived_at IS NULL AND t.deleted_at IS NULL
   AND json_extract(t.payload_json,'$.lineage.relationshipToParent') IS NOT 'subagent' ORDER BY t.updated_at DESC LIMIT 60`)){
   const p=T3_NAME[t.inst],r=q(`SELECT status,requested_at,completed_at,json_extract(payload_json,'$.startedAt') s,json_extract(payload_json,'$.modelSelection.model') model
    FROM ${P}runs WHERE thread_id=? ORDER BY ordinal DESC LIMIT 1`,t.id)[0]
   if(!p||!r)continue
   const run=['queued','preparing','starting','running'].includes(r.status),wait=r.status==='waiting',upd=ms(t.updated_at)
   const state=run||wait?wait||asking.has(t.id)?'needs':now-upd<T3_STALE?'working':'done':r.status==='failed'?'failed':'done'
   const s={p,id:t.id,title:clean(oneLine(t.title)||'Untitled',70),project:clean(oneLine(t.project),40),model:clean(r.model,30),state,started:ms(r.s||r.requested_at),at:live({state})?upd:ms(r.completed_at||t.updated_at),lines:[]}
   list.push(s)
   // the cards only need text for live threads and the newest one of each provider
   if(live(s)||!first[p]){
    first[p]=1
    s.lines=q(`SELECT type,status,substr(json_extract(payload_json,'$.text'),1,600) text,coalesce(json_extract(payload_json,'$.title'),json_extract(payload_json,'$.toolName'),json_extract(payload_json,'$.fileName')) what
     FROM ${P}turn_items WHERE thread_id=? AND type IN ('user_message','assistant_message','command_execution','dynamic_tool','file_change','file_search') ORDER BY ordinal DESC LIMIT 8`,t.id).reverse()
     .map(i=>i.type==='user_message'?{k:'you',s:clean(oneLine(i.text),200)}:i.type==='assistant_message'?{k:'say',s:clean(oneLine(i.text.replace(/\*\*|`/g,'').replace(/\[([^\]]*)\]\([^)]*\)/g,'$1')),500)}
      :{k:'tool',s:clean(oneLine(i.what&&i.type==='file_change'?path.basename(i.what):i.what||i.type.replace('_',' ')).replace(/\b[a-z]:[\\\/]\S*[\\\/]/gi,''),150),...(i.status==='failed'?{bad:true}:{})}).filter(l=>l.s)
   }
  }
  for(const a of q(`SELECT json_extract(payload_json,'$.title') title,provider_instance_id inst,started_at,updated_at FROM ${P}subagents WHERE status='running' ORDER BY started_at DESC LIMIT 20`)){
   if(T3_NAME[a.inst])list.push({p:T3_NAME[a.inst],sub:true,title:clean(oneLine(a.title)||'Agent',70),project:'',state:'working',started:ms(a.started_at),at:ms(a.updated_at),lines:[]})
  }
  return {list,ids}
 }finally{db.close()}
}

// d: T3 result or null, logs: sessions per provider from the logs, err: why something is missing
function build(d,logs,err={}){
 const col=p=>{
  const c=arrange([...(d?d.list.filter(s=>s.p===p):[]),...(logs[p]||[]).filter(s=>!d||s.state==='working'&&!s.sub&&!d.ids.has(s.id))])
  const e=!d&&(p==='gemini'?'No T3 Code data: '+err.t3:err[p])||d&&err[p]&&!c.sessions.length&&err[p]
  return e?{...c,error:e}:c
 }
 return {source:d?'t3':'logs',claude:col('claude'),codex:col('codex'),gemini:col('gemini')}
}

let cache=null,cacheAt=0
function read(){
 if(cache&&Date.now()-cacheAt<1500)return cache
 claudeUsage()
 const logs={},err={};let d=null
 for(const [p,f] of [['claude',claude],['codex',codex]]){try{logs[p]=f()}catch(e){logs[p]=[];err[p]=clean(e.message,90)}}
 try{d=t3()}catch(e){err.t3=clean(e.message,90)}
 const r=build(d,logs,err);cacheAt=Date.now()
 return cache={now:cacheAt,source:r.source,claude:{...r.claude,usage:claudeUse},codex:{...r.codex,usage:codexUsage(codexLimits)},gemini:{...r.gemini,usage:null}}
}
module.exports={read,t3,build,parseClaude,parseCodex,parseUsage,codexUsage,redact,arrange}

// node ais.test.cjs
const assert=require('node:assert/strict'),a=require('./ais.cjs')
const u=a.parseUsage('Current session: 59% used · 4h 17m of 5h · resets Dec 21, 12:20am (America/New_York)\nCurrent week (all models): 11% used · day 3 of 7 · resets Dec 25, 12pm (America/New_York)\nLast 24h: 5% x')
assert.deepEqual(u,[{name:'5-hour',used:59,reset:'resets Dec 21, 12:20am'},{name:'Weekly',used:11,reset:'resets Dec 25, 12pm'}])

const lim={at:1,primary:{used_percent:100,window_minutes:300,resets_at:100},secondary:{used_percent:31,window_minutes:10080,resets_at:9e9},credits:{has_credits:true,balance:'576.4'}}
const x=a.codexUsage(lim,200000)
assert.equal(x.windows[0].used,0) // a window past its reset is empty again
assert.equal(x.windows[1].used,31);assert.equal(x.note,'576 credits left')

for(const s of ['curl -H "Authorization: Bearer abc123def"','API_KEY=abc123def node x','git clone https://me:abc123def@host/x','echo sk-abc123defghijk'])assert(!a.redact(s).includes('abc123def'),s)
assert.equal(a.redact('node build.cjs --token-count'),'node build.cjs --token-count')

const T='2026-12-21T04:00:00Z',msg=(type,content,stop_reason)=>({type,timestamp:T,message:{content,stop_reason}})
const c=[msg('user',[{type:'text',text:'<system-reminder>hidden</system-reminder>fix it'}]),msg('assistant',[{type:'tool_use',id:'1',name:'Bash',input:{command:'npm test'}}],'tool_use')]
assert.deepEqual(a.parseClaude(c).lines,[{k:'you',s:'fix it'},{k:'tool',s:'Bash(npm test)'}]);assert.equal(a.parseClaude(c).open,true)
c.push(msg('user',[{type:'tool_result',tool_use_id:'1',is_error:true}]),msg('assistant',[{type:'text',text:'Done'}],'end_turn'))
assert.equal(a.parseClaude(c).lines[1].bad,true);assert.equal(a.parseClaude(c).open,false)

const ev=payload=>({type:'event_msg',timestamp:T,payload}),item=i=>ev({type:'item_completed',item:i})
const k=[ev({type:'task_started'}),item({type:'CommandExecution',command:['pwsh','-Command','dir'],status:'failed'}),item({type:'AgentMessage',content:[{type:'Text',text:'Hi'}]})]
assert.deepEqual(a.parseCodex(k).lines,[{k:'tool',s:'Shell(dir)',bad:true},{k:'say',s:'Hi'}]);assert.equal(a.parseCodex(k).open,true)
assert.equal(a.parseCodex([...k,ev({type:'task_complete'})]).open,false)

const s=(title,started,sub=false,state='working')=>({title,started,sub,state,at:started,lines:[{k:'say',s:title+' line'}]})
let r=a.arrange([s('a',1),s('b',2),s('c',3),s('h',9,true)])
assert.deepEqual(r.sessions.map(x=>x.title),['c','b']);assert.deepEqual(r.more.map(x=>x.title),['a','h']);assert.equal(r.hidden,0)
r=a.arrange([1,2,3,4,5,6,7].map(n=>s('s'+n,n)));assert.equal(r.more.length+r.hidden,5);assert.equal(r.hidden,3)
r=a.arrange([s('old',1,false,'done'),s('new',2,false,'done'),s('sub',3,true)])
assert.deepEqual(r.sessions.map(x=>x.title),['new']);assert.equal(r.more[0].title,'sub') // a helper still running after its session went idle
r=a.arrange([s('w1',5),s('w2',6),s('ask',1,false,'needs')]) // needs you comes first even when older
assert.deepEqual(r.sessions.map(x=>x.title),['ask','w2']);assert.deepEqual(r.n,{working:2,needs:1})

// A small T3 database with the tables ais.cjs reads
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ais-')),file=path.join(dir,'t.sqlite'),db=new DatabaseSync(file),P='orchestration_v2_projection_'
db.exec(`CREATE TABLE projection_projects(project_id,title);
 CREATE TABLE ${P}threads(thread_id,project_id,title,default_provider,provider_instance_id,updated_at,archived_at,deleted_at,payload_json);
 CREATE TABLE ${P}runs(run_id,thread_id,ordinal,status,requested_at,completed_at,payload_json);
 CREATE TABLE ${P}runtime_requests(thread_id,status);
 CREATE TABLE ${P}provider_threads(payload_json);
 CREATE TABLE ${P}turn_items(thread_id,ordinal,type,status,payload_json);
 CREATE TABLE ${P}subagents(status,provider_instance_id,started_at,updated_at,payload_json)`)
const now=new Date().toISOString(),old=new Date(Date.now()-3600000).toISOString(),j=JSON.stringify
db.prepare('INSERT INTO projection_projects VALUES(?,?)').run('p1','Lookout')
const thread=(id,inst,state,title,extra={})=>{
 db.prepare(`INSERT INTO ${P}threads VALUES(?,?,?,?,?,?,?,?,?)`).run(id,'p1',title,inst,inst,extra.updated||now,extra.archived||null,extra.deleted||null,j({lineage:{relationshipToParent:extra.sub?'subagent':null}}))
 db.prepare(`INSERT INTO ${P}runs VALUES(?,?,?,?,?,?,?)`).run('r'+id,id,1,state,old,state==='running'||state==='waiting'?null:now,j({startedAt:old,modelSelection:{model:'m-'+inst}}))
 db.prepare(`INSERT INTO ${P}provider_threads VALUES(?)`).run(j({nativeThreadRef:{nativeId:'native-'+id}}))
}
thread('c1','claudeAgent','running','Working claude')
thread('c2','claudeAgent','running','Asking claude');db.prepare(`INSERT INTO ${P}runtime_requests VALUES('c2','pending')`).run()
thread('x1','codex','completed','Done codex')
thread('x2','codex','failed','Failed codex',{updated:old})
thread('g1','antigravity','running','Gemini with key sk-abc123defghijk')
thread('g2','antigravity','running','Archived gemini',{archived:now})
thread('g3','antigravity','running','Deleted gemini',{deleted:now})
thread('g4','antigravity','running','Subagent thread',{sub:true})
thread('o1','somethingElse','running','Unknown provider')
db.prepare(`INSERT INTO ${P}turn_items VALUES('g1',1,'assistant_message','completed',?)`).run(j({text:'Use API_KEY=abc123def please'}))
db.prepare(`INSERT INTO ${P}turn_items VALUES('g1',2,'command_execution','failed',?)`).run(j({title:'npm test',output:'SECRET OUTPUT'}))
db.prepare(`INSERT INTO ${P}subagents VALUES('running','claudeAgent',?,?,?)`).run(now,now,j({title:'Helper agent'}))
db.prepare(`INSERT INTO ${P}subagents VALUES('idle','claudeAgent',?,?,?)`).run(now,now,j({title:'Finished helper'}))
db.close()

const d=a.t3(file),st=Object.fromEntries(d.list.filter(x=>!x.sub).map(x=>[x.id,x.p+':'+x.state]))
assert.deepEqual(st,{c1:'claude:working',c2:'claude:needs',x1:'codex:done',x2:'codex:failed',g1:'gemini:working'}) // archived, deleted, subagent and unknown threads left out
assert.equal(d.list.find(x=>x.id==='c1').project,'Lookout');assert.equal(d.list.find(x=>x.id==='c1').model,'m-claudeAgent')
assert.deepEqual(d.list.filter(x=>x.sub).map(x=>x.title),['Helper agent']);assert(d.ids.has('native-c1'))
const g=JSON.stringify(d.list.find(x=>x.id==='g1'))
assert(!g.includes('abc123def')&&!g.includes('SECRET OUTPUT'));assert(g.includes('[hidden]'))
const b=a.build(d,{claude:[{id:'native-c1',state:'working',title:'dupe'},{id:'cli',sub:false,state:'working',title:'cli session',started:1,lines:[]}],codex:[]})
assert.equal(b.source,'t3');assert.deepEqual(b.claude.sessions.map(x=>x.title),['Asking claude','Working claude']);assert.equal(b.claude.more[0].title,'cli session') // already in T3: not shown twice
assert.deepEqual([b.claude.n,b.codex.n,b.gemini.n],[{working:2,needs:1},{working:0,needs:0},{working:1,needs:0}]);assert.equal(b.codex.sessions[0].title,'Done codex') // newest idle
assert.throws(()=>a.t3(path.join(dir,'missing.sqlite')))
const f=a.build(null,{claude:[s('cli',1)],codex:[]},{codex:'No Codex history',t3:'unable to open'})
assert.equal(f.source,'logs');assert.equal(f.claude.sessions[0].title,'cli');assert(f.codex.error&&f.gemini.error.includes('unable to open'))
fs.rmSync(dir,{recursive:true})
console.log('ok')

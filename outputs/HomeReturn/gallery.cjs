const fs=require('fs'),path=require('path'),crypto=require('crypto')
const dir=path.join(process.env.LOCALAPPDATA,'SmartCastHomeReturn','gallery')
const pattern=/^(Photo|Desktop)[1-9]\d?-[a-f0-9]{12}$/
exports.list=()=>fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>f.endsWith('.jpg')&&pattern.test(f.slice(0,-4))).map(f=>f.slice(0,-4)).sort():[]
exports.file=n=>pattern.test(n)?path.join(dir,n+'.jpg'):null
// A wallpaper's loop sits beside its still as <name>.<Wallpaper Engine folder>.mp4.
const films=()=>fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>f.endsWith('.mp4')):[]
exports.moving=()=>{const have=new Set(exports.list());return [...new Set(films().map(f=>f.split('.')[0]).filter(n=>have.has(n)))]}
exports.film=n=>{if(!pattern.test(n))return null;const f=films().find(f=>f.startsWith(n+'.'));return f?path.join(dir,f):null}
exports.remove=n=>{
 const film=exports.film(n)
 if(film)fs.unlinkSync(film)
 fs.unlinkSync(exports.file(n))
 const all=saved();if(n in all){delete all[n];keep(all)}
}
// Wallpaper titles come from strangers. Ids stay the storage names; titles are only ever shown as text.
const clean=t=>typeof t==='string'?t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g,' ').replace(/\s+/g,' ').trim().slice(0,40):''
const nameFile=path.join(dir,'names.json')
const saved=()=>{try{const o=JSON.parse(fs.readFileSync(nameFile,'utf8')),r={};for(const k in o)if(pattern.test(k)&&clean(o[k]))r[k]=clean(o[k]);return r}catch{return {}}}
const keep=o=>{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(nameFile+'.new',JSON.stringify(o));fs.renameSync(nameFile+'.new',nameFile)}
// project.json of a Wallpaper Engine folder, found by name inside the same roots scene() uses.
function title(folder){
 if(!folder||folder==='.'||folder==='..'||/[\\/:]/.test(folder))return ''
 for(const root of roots()){
  try{
   const real=fs.realpathSync(path.join(root,folder))
   if(path.dirname(real)!==fs.realpathSync(root))continue
   const f=path.join(real,'project.json');if(fs.statSync(f).size>2000000)continue
   return clean(JSON.parse(fs.readFileSync(f,'utf8')).title)
  }catch{}
 }
 return ''
}
// id -> title for the saved desktop wallpapers. Older ones are looked up once from their loop's folder name, then kept.
exports.names=()=>{
 const all=saved(),out={};let more=false
 for(const n of exports.list()){
  if(!all[n]){
   const f=films().find(f=>f.startsWith(n+'.')),t=f&&title(f.slice(n.length+1,-4))
   if(t){all[n]=t;more=true}
  }
  if(all[n])out[n]=all[n]
 }
 if(more)try{keep({...saved(),...out})}catch{}
 return out
}
// Saves the wallpaper showing on the first monitor with its movement. Resolves to its name in the library.
exports.engine=async record=>{
 const folder=scene(),id=path.basename(folder),existing=exports.list()
 const old=films().find(f=>{const n=f.split('.')[0];return f===n+'.'+id+'.mp4'&&existing.includes(n)})
 if(old)return old.split('.')[0]
 if(existing.length>=12)throw Error('Library full. Remove a saved picture first.')
 const {still,film}=await record(folder)
 const name=exports.add(still,'desktop')
 const t=title(id);if(t)keep({...saved(),[name]:t})
 if(film){
  fs.mkdirSync(dir,{recursive:true})
  const file=path.join(dir,name+'.'+id+'.mp4')
  fs.writeFileSync(file+'.new',film);fs.renameSync(file+'.new',file)
 }
 return name
}
exports.add=(data,type)=>{
 if(typeof data!=='string'||!/^data:image\/jpeg;base64,\/9j\//.test(data))throw Error('Choose a photo.')
 const bytes=Buffer.from(data.split(',')[1],'base64')
 if(bytes.length>1150000||bytes.length<100||bytes.readUInt16BE(bytes.length-2)!==0xffd9)throw Error('Invalid or oversized JPEG.')
 const suffix='-'+crypto.createHash('sha256').update(bytes).digest('hex').slice(0,12)
 const all=exports.list(),exists=all.find(n=>n.endsWith(suffix))
 if(exists)return exists
 if(all.length>=12)throw Error('Library full. Remove a saved picture first.')
 let i=1,base=type==='desktop'?'Desktop':'Photo'
 while(all.some(n=>n.startsWith(base+i+'-')))i++
 const name=base+i+suffix
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(exports.file(name),bytes,{flag:'wx'})
 return name
}
const steam=path.join(process.env['ProgramFiles(x86)'],'Steam','steamapps')
// Folder of the wallpaper on the first monitor: a workshop download, one of the user's own imports or a bundled one.
const app=path.join(steam,'common','wallpaper_engine')
const roots=()=>[path.join(steam,'workshop','content','431960'),path.join(app,'projects','myprojects'),path.join(app,'projects','defaultprojects')].filter(p=>fs.existsSync(p))
function scene(){
 const cfg=JSON.parse(fs.readFileSync(path.join(app,'config.json'),'utf8'))
 const selected=Object.values(cfg).find(v=>v?.general?.wallpaperconfig?.selectedwallpapers)?.general.wallpaperconfig.selectedwallpapers
 const file=fs.realpathSync((selected.Monitor0||Object.values(selected)[0]).file)
 for(const p of roots()){
  const root=fs.realpathSync(p)
  if(file.startsWith(root+path.sep))return path.join(root,file.slice(root.length+1).split(path.sep)[0])
 }
 throw Error()
}
// Expose only the display title, never the installation path or project files.
exports.currentScene=()=>{
 try{
  const id=path.basename(scene())
  return title(id)||'First monitor'
 }catch{return ''}
}
// Only the selected Wallpaper Engine preview or Windows' wallpaper cache. Never read a path supplied by a remote.
exports.source=kind=>{
 if(kind==='windows')return [path.join(process.env.APPDATA,'Microsoft','Windows','Themes','TranscodedWallpaper'),'jpeg']
 if(kind!=='engine')throw Error()
 const folder=scene()
 const file=fs.readdirSync(folder).find(f=>/^preview\.(jpe?g|png|gif|webp)$/i.test(f))
 const target=fs.realpathSync(path.join(folder,file))
 if(path.dirname(target)!==folder)throw Error()
 return [target,path.extname(file).slice(1).toLowerCase().replace(/^jpg$/,'jpeg')]
}

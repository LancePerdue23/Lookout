// node gallery.test.cjs: which wallpaper is picked, naming, titles, and no double recording. Uses a pretend Steam folder and recorder.
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lookout-gallery-'))
process.env.LOCALAPPDATA=path.join(tmp,'data');process.env['ProgramFiles(x86)']=tmp
const steam=path.join(tmp,'Steam','steamapps'),app=path.join(steam,'common','wallpaper_engine'),shop=path.join(steam,'workshop','content','431960'),mine=path.join(app,'projects','myprojects')
const gallery=require('./gallery.cjs')
const select=file=>{
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'x')
 fs.writeFileSync(path.join(app,'config.json'),JSON.stringify({me:{general:{wallpaperconfig:{selectedwallpapers:{Monitor0:{file}}}}}}))
}
const project=(dir,title)=>{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'project.json'),JSON.stringify({title}))}
const lib=path.join(process.env.LOCALAPPDATA,'SmartCastHomeReturn','gallery'),saved=()=>JSON.parse(fs.readFileSync(path.join(lib,'names.json'),'utf8'))
let calls=[],n=0
const record=film=>async folder=>{calls.push(folder);const b=Buffer.alloc(200,++n);b.writeUInt32BE(0xffd8ffe0,0);b.writeUInt16BE(0xffd9,198);return {still:'data:image/jpeg;base64,'+b.toString('base64'),film}}
;(async()=>{
 fs.mkdirSync(app,{recursive:true})
 select(path.join(shop,'111','scene.pkg'));project(path.join(shop,'111'),'  Neon\u0007\u202e  <b>City</b>\n'+'x'.repeat(60)) // control characters, spaces, length
 assert.equal(gallery.currentScene(),('Neon <b>City</b> '+'x'.repeat(60)).slice(0,40))
 const a=await gallery.engine(record(Buffer.from('film')))
 assert.match(a,/^Desktop1-/);assert.equal(calls[0],fs.realpathSync(path.join(shop,'111')));assert.deepEqual(gallery.moving(),[a]);assert(fs.existsSync(gallery.film(a)))
 assert.equal(await gallery.engine(record(null)),a);assert.equal(calls.length,1) // saved already
 const neon=('Neon <b>City</b> '+'x'.repeat(60)).slice(0,40);assert.equal(gallery.names()[a],neon);assert.deepEqual(saved(),{[a]:neon})
 select(path.join(mine,'My import v1.2','web','index.html'));project(path.join(mine,'My import v1.2'),'Dots $& \'$1\' Dream')
 const b=await gallery.engine(record(Buffer.from('film')))
 assert.equal(gallery.names()[b],"Dots $& '$1' Dream")
 assert.equal(path.basename(calls[1]),'My import v1.2');assert.equal(await gallery.engine(record(null)),b)
 select(path.join(shop,'222','scene.pkg'))
 const still=await gallery.engine(record(null));assert(gallery.list().includes(still));assert(!gallery.moving().includes(still))
 assert(!(still in gallery.names())) // no project.json: the page falls back to "Desktop 3"
 // Older saves have no title yet: it is read from the folder named in the loop's file name, once, and kept after Steam forgets the folder.
 fs.rmSync(path.join(lib,'names.json'));assert.equal(gallery.names()[b],"Dots $& '$1' Dream");assert.equal(saved()[b],"Dots $& '$1' Dream")
 fs.rmSync(path.join(shop,'111'),{recursive:true});assert.equal(gallery.names()[a],neon)
 fs.rmSync(path.join(lib,'names.json'));assert(!(a in gallery.names())&&b in gallery.names())
 // A loop whose folder name is "." must not read project.json from the root above it.
 project(shop,'Escaped');fs.writeFileSync(path.join(lib,'Desktop8-0123456789ab.jpg'),'x');fs.writeFileSync(path.join(lib,'Desktop8-0123456789ab...mp4'),'x')
 assert(!('Desktop8-0123456789ab' in gallery.names()))
 // Stale or orphaned loops (e.g. a legacy built-in loop or an .mp4 whose .jpg is missing) must be ignored instead of short-circuiting engine().
 fs.writeFileSync(path.join(lib,'Orange.333.mp4'),'legacy')
 fs.writeFileSync(path.join(lib,'Desktop9-0123456789ab.333.mp4'),'orphan')
 assert(!gallery.moving().includes('Orange')&&!gallery.moving().includes('Desktop9-0123456789ab'))
 assert.equal(gallery.film('Orange'),null)
 select(path.join(shop,'333','scene.pkg'));project(path.join(shop,'333'),'BladeRunner Orange')
 const fresh=await gallery.engine(record(Buffer.from('fresh-film')))
 assert.match(fresh,/^Desktop\d+-/);assert(gallery.list().includes(fresh));assert(gallery.moving().includes(fresh))
 assert.equal(gallery.names()[fresh],'BladeRunner Orange')
 // A folder name that happens to match the dot-suffix of an existing loop must not match it.
 select(path.join(mine,'2','scene.pkg'))
 const sub=await gallery.engine(record(Buffer.from('sub-film')))
 assert.notEqual(sub,b);assert(gallery.list().includes(sub))
 gallery.remove(fresh);gallery.remove(sub)
 gallery.remove(b);assert(!(b in saved()));gallery.remove(a);assert(!gallery.list().includes(a)&&!gallery.moving().includes(a)&&gallery.film(a)===null)
 select(path.join(tmp,'elsewhere','secret.mp4'));await assert.rejects(gallery.engine(record(null)))
 fs.rmSync(tmp,{recursive:true});console.log('ok')
})()

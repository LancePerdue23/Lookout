const prefix='lookout:'+self.registration.scope+':'
const name=prefix+'3efd0c976e7f9bb8'
const files=["index.html","Lookout.jpg","Moonrise.jpg","companion.js"].map(f=>new URL(f,self.registration.scope).href)
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(files.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.indexOf(prefix)===0&&k!==name).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 let u=e.request.url
 if(u===self.registration.scope)u=files[0]
 if(e.request.method==='GET'&&files.indexOf(u)>=0)e.respondWith(caches.open(name).then(c=>c.match(u)).then(r=>r||fetch(e.request)))
})

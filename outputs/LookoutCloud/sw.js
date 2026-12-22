// Keeps a full copy of Lookout on the TV. A new build changes the version, and is used the next time Lookout opens.
const prefix='lookout-tv:',name=prefix+'/*VERSION*/',files=/*FILES*/
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(files.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith(prefix)&&k!==name).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)e.respondWith(caches.open(name).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))})

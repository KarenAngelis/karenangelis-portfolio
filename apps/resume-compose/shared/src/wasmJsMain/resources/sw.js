// Offline résumé. Keep the cache isolated from other apps on this origin.
const CACHE='resume-app-v2';
const scope=new URL(self.registration.scope);
const shell=['./','index.html','shell.js','shell.css','resume-app.js','manifest.json','icon-192.png','icon-512.png'];
const asset=path=>new URL(path,scope).href;
const wasm=path=>typeof path==='string' && path.startsWith(scope.pathname) && /^[a-f0-9]+\.wasm$/.test(path.slice(scope.pathname.length));

self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(shell.map(asset));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

async function serve(request,url){
  const key=asset(url.pathname);
  let cache,stored;
  try {
    cache=await caches.open(CACHE);
    stored=await cache.match(key);
  } catch { return fetch(request); }
  if(wasm(url.pathname) && stored) return stored;
  try {
    const response=await fetch(request);
    if(response.ok && response.status===200) {
      try { await cache.put(key,response.clone()); } catch { /* Keep serving when storage is full. */ }
    }
    return response;
  } catch {
    return stored || Response.error();
  }
}
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==scope.origin||request.headers.has('range'))return;
  if(!shell.some(path=>asset(path)===asset(url.pathname))&&!wasm(url.pathname))return;
  event.respondWith(serve(request,url));
});

// A first visit may have fetched WebAssembly before this worker took control.
self.addEventListener('message',event=>{
  const keep=event.data?.keep;
  if(!Array.isArray(keep)||!keep.length||!keep.every(wasm))return;
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    for(const path of keep){
      if(!await cache.match(asset(path)))await cache.add(asset(path));
    }
    await caches.delete('resume-app-v1');
    for(const request of await cache.keys()){
      const path=new URL(request.url).pathname;
      if(wasm(path)&&!keep.includes(path))await cache.delete(request);
    }
  })());
});

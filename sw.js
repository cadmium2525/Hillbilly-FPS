// Classic worker, scoped to this project so sibling Pages sites are unaffected.
importScripts('./precache.js');
const {version,files}=self.gameFiles;
const base=self.registration.scope;
const prefix='doinaka-fps:'+base+':';
const key=prefix+version;
const urls=new Set(files.map(name=>new URL(name,base).href));
const entry=new URL('index.html',base).href;

self.addEventListener('install',event=>{
  // Leave the current version running if any file in the new one is missing.
  event.waitUntil(caches.open(key).then(cache=>
    cache.addAll([...urls].map(url=>new Request(url,{cache:'reload'})))
  ));
});
self.addEventListener('message',event=>{
  if(event.data==='activate')event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const name of await caches.keys()){
      if(name.startsWith(prefix)&&name!==key)await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  url.search='';url.hash='';
  const target=url.href===base?entry:url.href;
  if(!urls.has(target))return;
  event.respondWith((async()=>{
    const response=await caches.match(target,{cacheName:key});
    return response || fetch(event.request);
  })());
});

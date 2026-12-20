// Build injects config. Cache only immutable public files and the public shell.
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(config.cache)
  await cache.addAll(config.assets.map(path=>new Request(path,{cache:'reload'})))
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('sheetlahar-')&&key!==config.cache)await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url)
  if(request.method!=='GET'||url.origin!==location.origin||request.headers.has('authorization'))return
  if(request.mode==='navigate'&&url.pathname==='/'){
    event.respondWith(fetch(request).catch(()=>caches.match('/')))
  }else if(config.assets.includes(url.pathname)&&!url.search){
    event.respondWith(caches.match(request).then(hit=>hit||fetch(request)))
  }
})

function transaction(op){
  return new Promise((resolve,reject)=>{
    const db=indexedDB.open('winter-pins',1)
    db.onupgradeneeded=()=>db.result.createObjectStore('pins',{keyPath:'id'})
    db.onerror=()=>reject(db.error)
    db.onsuccess=()=>{
      const tx=db.result.transaction('pins','readwrite')
      const result=op(tx.objectStore('pins'))
      tx.oncomplete=()=>{db.result.close();resolve(result.result)}
      tx.onabort=()=>{db.result.close();reject(tx.error)}
    }
  })
}
let running,requested=false
async function send(){
  let retry=false
  for(const row of await transaction(s=>s.getAll())){
    if(row.api!==config.api||Date.now()-row.time>6*3600000){
      await transaction(s=>s.delete(row.id))
      continue
    }
    try{
      const response=await fetch(config.api+'/citizen/pin',{
        method:'POST',credentials:'omit',headers:{'Content-Type':'application/json','x-area-id':row.city},
        body:JSON.stringify({...row.body,request_id:row.id}),signal:AbortSignal.timeout(12000)
      })
      if(response.ok&&(await response.json()).ticket){
        await transaction(s=>s.delete(row.id))
      }else if(response.status>=400&&response.status<500&&![408,409,425,429].includes(response.status)){
        await transaction(s=>s.delete(row.id))
      }else retry=true
    }catch{retry=true}
  }
  if(retry)throw Error('Pending pins')
}
function flush(){
  requested=true
  if(!running)running=(async()=>{
    // An online event can arrive while an earlier batch is reading IndexedDB.
    do{
      requested=false
      await send()
    }while(requested)
  })().finally(()=>{running=null})
  return running
}
self.addEventListener('sync',event=>{
  if(event.tag==='winter-pins')event.waitUntil(flush())
})
self.addEventListener('message',event=>{
  if(event.data?.type==='retry')event.waitUntil(flush().catch(()=>{}))
  if(event.data?.type==='queue')event.waitUntil((async()=>{
    try{
      const {city,body}=event.data
      await transaction(s=>s.add({city,body,id:crypto.randomUUID(),api:config.api,time:Date.now()}))
      event.ports[0].postMessage(true)
      await self.registration.sync?.register('winter-pins').catch(()=>{})
    }catch{event.ports[0].postMessage(false)}
  })())
})

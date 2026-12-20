export function install(){
  if(!import.meta.env.PROD||!('serviceWorker' in navigator))return
  navigator.serviceWorker.register('/sw.js').then(()=>{
    function retry(){
      if(navigator.onLine)navigator.serviceWorker.ready.then(r=>r.active?.postMessage({type:'retry'}))
    }
    retry()
    window.addEventListener('online',retry)
  }).catch(()=>{/* A disabled service worker leaves the online app usable. */})
}

export async function queuePin(city:string,body:object){
  const worker=navigator.serviceWorker?.controller
  if(!worker)throw Error('Offline storage unavailable')
  const channel=new MessageChannel()
  return new Promise<void>((resolve,reject)=>{
    channel.port1.onmessage=e=>{
      channel.port1.close()
      if(e.data)resolve()
      else reject(Error('Offline storage unavailable'))
    }
    worker.postMessage({type:'queue',city,body},[channel.port2])
  })
}

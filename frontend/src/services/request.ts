// Every attempt shares the original timeout. Reuse the exact body and ticket key.
export async function request(base:string, path:string, headers:Record<string,string>, body?:object){
  const pin = path==='/citizen/pin' && body && !('action' in body)
  const key = pin && globalThis.crypto?.randomUUID?.()
  const payload = key ? {...body,request_id:key} : body
  const safe = !body || !!key
  const signal = AbortSignal.timeout(path.startsWith('/areas') ? 15000 : 35000)
  const init = {headers,signal,method:body?'POST':'GET',body:JSON.stringify(payload)}
  for(let attempt=0;;attempt++){
    const response = await fetch(base+path,init)
    if(!safe || attempt>=4 || ![429,502,503,504].includes(response.status))return response
    // Spread simultaneous clients out instead of sending a second burst.
    const delay = 500 * 2**attempt * (0.5 + Math.random())
    const retryAfter = Number(response.headers.get('Retry-After'))*1000
    if(retryAfter>delay)return response
    await response.body?.cancel()
    await new Promise(resolve=>setTimeout(resolve,delay))
  }
}

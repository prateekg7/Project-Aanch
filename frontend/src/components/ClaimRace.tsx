import {useState} from 'react'
import {tr} from '../i18n'
import {useAction} from './forms'

// One unique key per round. Each runner submits an independent insert.
function claim(db:IDBDatabase,round:string,runner:number){
  return new Promise<boolean>((resolve,reject)=>{
    const tx=db.transaction('claims','readwrite')
    tx.objectStore('claims').add(runner,round)
    tx.oncomplete=()=>resolve(true)
    tx.onabort=()=>tx.error?.name==='ConstraintError'?resolve(false):reject(tx.error)
  })
}

export function ClaimRace(){
  const [outcomes,setOutcomes]=useState<boolean[]>([])
  const a=useAction()
  async function run(){
    setOutcomes([])
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open('relief-practice',1)
      req.onupgradeneeded=()=>req.result.createObjectStore('claims')
      req.onsuccess=()=>resolve(req.result)
      req.onerror=()=>reject(req.error)
    })
    const round=crypto.randomUUID()
    try{
      const ids=Array.from({length:20},(_,i)=>i)
      for(let i=ids.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1))
        ;[ids[i],ids[j]]=[ids[j],ids[i]]
      }
      const results=await Promise.all(ids.map(id=>claim(db,round,id)))
      setOutcomes(ids.map((_,id)=>results[ids.indexOf(id)]))
    }finally{
      db.transaction('claims','readwrite').objectStore('claims').delete(round)
      db.close()
    }
  }
  const accepted=outcomes.filter(Boolean).length
  return <section className="field-spread practice-race">
    <div>
      <h2>{tr("Twenty runners, one bundle")}</h2>
      <p>{tr("Test competing claims in this browser. Each runner tries to reserve the same sample kit in a local database.")}</p>
      <button className="small" onClick={()=>a.run(run)} disabled={a.busy}>{tr("Run claim race")}</button>{a.feedback}
    </div>
    <div>
      <div className="claim-grid" aria-hidden key={outcomes.length}>
        {Array.from({length:20},(_,i)=><b key={i} data-won={outcomes[i]} style={{animationDelay:i*30+'ms'}}>{i+1}</b>)}
      </div>
      <p aria-live="polite">{!!outcomes.length&&<>{accepted} {tr("Claimed")} · {outcomes.length-accepted} {tr("Conflicts")}</>}</p>
    </div>
  </section>
}

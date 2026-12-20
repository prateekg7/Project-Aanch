import {ClaimRace} from './ClaimRace'
import {useState} from 'react'
import {KeyRound,Gift} from 'lucide-react'
import {tr} from '../i18n'
import {useAction} from './forms'
import type {Client} from '../types'
import {FieldScene} from './FieldScenes'

export type Tickets={hubs:{id:string,label:string,hub:string}[],stops:{name:string,route:string,pin:string}[]}

export function TicketDesk({tickets,api,refresh}:{tickets:Tickets,api:Client,refresh:()=>void}){
  const a=useAction()
  if(!tickets.hubs.length&&!tickets.stops.length)return a.feedback
  return <section className="field-spread">
    <div><h2><KeyRound/> {tr("Hub check-in")}</h2>
      {tickets.hubs.map(h=><form key={h.id} onSubmit={e=>{
        e.preventDefault()
        const pin=new FormData(e.currentTarget).get('pin')
        a.run(async()=>{
          const result=await api<{invalid_pin?:boolean}>('/handoff',{assignment_id:h.id,pin})
          if(result.invalid_pin)throw Error(tr("Incorrect PIN"))
          refresh()
          return tr("Hub drop-off confirmed.")
        })
      }}>
        <label>#{h.label} · {h.hub}<input name="pin" placeholder={tr("Donor PIN")} inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} required/></label>
        <button className="small" disabled={a.busy}>{tr("Verify received kit")}</button>
      </form>)}{a.feedback}
    </div>
    <div><h2>{tr("Field handoffs")}</h2>
      <p>{tr("Share each PIN with the runner only after receiving the kits at that stop.")}</p>
      {tickets.stops.map(s=><p key={s.route+s.name}>#{s.route} · {s.name} · <b dir="ltr">{s.pin}</b></p>)}
    </div>
  </section>
}

export function Sandbox(){
  const [step,setStep]=useState(0)
  const [budget,setBudget]=useState(500)
  const [fallback,setFallback]=useState(false)
  const steps=fallback?[tr("Pledged"),tr("Pledge released"),tr("Standby matched"),tr("Replacement notified")]:
    [tr("Pledged"),tr("At the hub"),tr("Picked up"),tr("Delivered")]
  return <details className="try-kit">
    <summary><Gift/> {tr("Try a sample kit journey")}</summary>
    <div className="field-spread">
      <div><h2>{tr("Practice run")}</h2><p>{tr("This example stays on your device. No kits are reserved and no alerts are sent.")}</p>
        <div className="button-line">{[300,500,800].map(n=><button className={'small '+(budget===n?'selected':'')} aria-pressed={budget===n} key={n} onClick={()=>{setBudget(n);setStep(0)}}>₹{n}</button>)}</div>
        <FieldScene scene="gift" count={budget===300?1:budget===500?2:3}/>
      </div>
      <div><h3>{budget===300?tr("Fleece blanket"):budget===500?tr("Heavy blanket"):tr("Quilt")} · ₹{budget}</h3>
        <ol aria-live="polite">{steps.map((s,i)=><li key={s} aria-current={i===step?'step':undefined}>{i<=step?'✓':'○'} {s}</li>)}</ol>
        <div className="button-line">
          <button className="primary" onClick={()=>{if(step===3)setFallback(false);setStep((step+1)%4)}}>{step===3?tr("Start again"):steps[step+1]}</button>
          {!step&&<button className="small" onClick={()=>{setFallback(true);setStep(1)}}>{tr("Simulate a dropout")}</button>}
        </div>
      </div>
    </div>
    <ClaimRace/>
  </details>
}

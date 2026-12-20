import {tr} from '../i18n'
import {Check,Clock3} from 'lucide-react'
import type {Journey,Milestone} from '../types'
import {useClock} from './forms'

export const ist=(time:number)=>new Date(time*1000).toLocaleString('en-IN',{
  timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'
})+' IST'

export default function KitJourney({journey,reference}:{journey:Journey,reference:string}){
  const stages:Record<Milestone,[string,string]>={
    PLEDGED:[tr("Kit drawn"),tr("Pack your kit and confirm the handoff at your selected hub.")],
    AT_HUB:[tr("At the hub"),tr("Your kit is reserved. A volunteer can now claim it.")],
    CLAIMED:[tr("Runner assigned"),tr("The runner has reserved the bundle and needs to collect it.")],
    PICKED_UP:[tr("Picked up"),tr("Your kit is on the way. Your receipt will appear after the runner confirms this stop.")],
    UNCLAIMED:[tr("Runner withdrew"),tr("Your kit is still at the hub and ready for a new runner.")],
    RETURNED:[tr("Pickup expired"),tr("The kit is back at the hub, waiting for another runner.")],
    DELIVERED:[tr("Delivered"),tr("The runner confirmed delivery at your kit’s stop.")],
    RELEASED:[tr("Pledge released"),tr("Your pledge is closed. No further action is needed.")]
  }
  
  const {events,deadline}=journey
  const now=useClock()
  const stage=events[events.length-1].stage
  const overdue=deadline!=null&&now>=deadline
  return <section className="kit-journey" aria-label={tr("Private kit journey")}>
    <h2>{tr("Kit journey")} <small>#{reference}</small></h2>
    <ol className="milestones">
      {events.map(({stage,at},i)=><li key={i} aria-current={i===events.length-1?'step':undefined}>
        <Check size={17}/><strong>{stages[stage][0]}</strong>
        <small>{at==null?tr("Time unavailable"):ist(at)}</small>
      </li>)}
    </ol>
    <p role="status">{overdue?tr("The deadline has passed. Waiting for the next status update."):stages[stage][1]}</p>
    {stage==='DELIVERED'&&<a className="receipt-link" href="#receipt">{tr("View warmth receipt")}</a>}
    {deadline!=null&&<small><Clock3 size={14}/>{stage==='CLAIMED'?tr("Pickup"):tr("Drop-off")} {tr("by")} {ist(deadline)}</small>}
  </section>
}

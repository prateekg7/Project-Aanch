import {tr} from '../i18n'
import {ArrowUpRight,History} from 'lucide-react'
import {ist} from './KitJourney'
import {label,type State} from '../types'

export default function RecoveryTimeline({state,onJump}:{state:State,onJump:(id:string)=>void}){
  const outcomes={
    PENDING:tr("Awaiting the recovery worker"),
    RESERVED:tr("Replacement kit reserved from hub stock"),
    REPLACED:tr("A standby Santa has the pledge. Handoff pending."),
    UNFILLED:tr("No stock available. The request is open again.")
  }
  
  if(!state.scenarios?.length)return null
  return <section className="recovery-log">
    <h2><History size={21}/>{tr("Sample shift history")}</h2>
    <p>{tr("Area totals before and immediately after each run. Worker updates appear below each result.")}</p>
    <ol>{state.scenarios.map((run,index)=>{
      const hub=state.hubs.find(h=>h.id===run.hub)
      return <li key={run.at+'-'+index}>
        <strong>{label(run.action)}</strong> <small>{ist(run.at)}</small>
        <p>{run.message}</p>
        {run.outcome&&<div className="workflow-track"><span>{tr("Pledge released")}</span><span>{tr("Check standby")}</span><span>{outcomes[run.outcome]}</span></div>}
        <div className="snapshot">
          {(['available','reserved','pledged','zones','visibility'] as const).map(key=>
            <span key={key}>{label(key)} <b>{run.before[key]} → {run.after[key]}{key==='visibility'?' m':''}</b></span>)}
        </div>
        {run.cell_status&&<p>{label(run.cell_status)}</p>}
        {run.outcome&&<div role="status" className="resolution">
          {run.released_at&&<small>{tr("Pledge released ·")} {ist(run.released_at)}</small>}
          <strong>{outcomes[run.outcome]}</strong>
          {run.resolved_at&&<small>{ist(run.resolved_at)}</small>}
          {run.hub_after&&<span>{tr("Hub after recovery ·")} {run.hub_after.available} {tr("available ·")} {run.hub_after.reserved} reserved</span>}
          {hub&&<button className="text-button" onClick={()=>onJump(hub.id)}>{hub.name} {tr("· View inventory")} <ArrowUpRight size={16}/></button>}
        </div>}
      </li>
    })}</ol>
  </section>
}

export function WorkflowTrace({state}:{state:State}){
  if(!state.traces?.length)return null
  const names:Record<string,string>={
    expire:tr("Pledge released"),standby:tr("Check standby"),reserve:tr("Check hub stock"),
    notify_runner:tr("Dispatch alert published"),notify_coordinator:tr("Coordinator alert published"),
    notify_standby:tr("Standby alert published"),receipt:tr("Receipt published")
  }
  return <section className="recovery-log">
    <h2>{tr("Recent Step Functions activity")}</h2>
    {state.traces.map(row=><div className="workflow-track" key={row.id}>
      {Object.entries(names).filter(([step])=>row.steps[step]).map(([step,name])=>
        <span key={step}>{name}<small>{ist(row.steps[step])}</small></span>)}
    </div>)}
  </section>
}

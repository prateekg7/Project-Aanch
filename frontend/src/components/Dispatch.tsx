import {useState} from 'react'
import {Bell,Route as Road} from 'lucide-react'
import {tr} from '../i18n'
import {demo} from '../services/api'
import {useAction} from './forms'
import type {Client,Route,State} from '../types'

export function Alerts({api,audience}:{api:Client,audience:'runner'|'santa'}){
  const action=useAction()
  if(demo)return null
  return <div className="email-opt">
    <button className="small" disabled={action.busy} onClick={()=>action.run(async()=>{
      await api('/alerts',{audience,consent:true})
      return tr("Check your verified inbox for the confirmation link. Already confirmed? No further action is needed.")
    })}><Bell size={18}/>{audience==='runner'?tr("Email me fog and dispatch alerts"):tr("Email me kit receipts and standby alerts")}</button>
    <small>{tr("For this city only. Confirm by email and unsubscribe from any alert.")}</small>
    {action.feedback}
  </div>
}

function permutations(ids:number[]):number[][]{
  return ids.length?ids.flatMap(id=>permutations(ids.filter(i=>i!==id)).map(rest=>[id,...rest])):[[]]
}

type Matrix={durations:(number|null)[][],distances:(number|null)[][]}
export function routeOptions(data:Matrix,count:number){
  const orders=permutations(Array.from({length:count},(_,i)=>i+1))
  const options=orders.flatMap(ids=>ids.map((_,i)=>ids.slice(0,i+1))).map(order=>{
    let from=0,seconds=0,metres=0
    for(const to of order){
      const time=data.durations[from][to],length=data.distances[from][to]
      if(time==null||length==null||time<0||length<0)return null
      seconds+=time
      metres+=length
      from=to
    }
    return {order,seconds,metres}
  })
  return options.filter(o=>o!==null).sort((a,b)=>b.order.length-a.order.length||a.seconds-b.seconds)
}

export function WindowBar({state,route,choose,now}:{state:State,route:Route,choose:(r:Route)=>void,now:number}){
  const action=useAction()
  const [matrix,setMatrix]=useState<Matrix>()
  const [handling,setHandling]=useState(5)
  const [speed,setSpeed]=useState(18)
  const minutes=Math.ceil((route.road?.seconds??route.distance_km*1.4/speed*3600)/60)+handling*route.stops.length
  const left=Math.max(0,Math.floor((state.settings.cutoff_at-now)/60))
  const available=state.settings.visibility_m!=null&&state.settings.visibility_m>=state.settings.threshold_m
  const fits=available&&left>minutes
  const options=matrix?routeOptions(matrix,route.stops.length):[]
  const duration=(o:typeof options[number])=>Math.ceil(o.seconds/60)+handling*o.order.length
  const full=options.find(o=>o.order.length===route.stops.length)
  const shorter=available&&(!full||duration(full)>=left)?options.find(o=>duration(o)<left):undefined
  function select(option:typeof options[number]){
    const stops=option.order.map(i=>route.stops[i-1])
    const kit_ids=stops.flatMap(s=>s.kit_ids)
    choose({...route,road:option,stops,kit_ids,kit_count:kit_ids.length})
    setMatrix(undefined)
  }
  async function roads(){
    const points=[state.hubs.find(h=>h.id===route.hub_id),...route.stops.map(stop=>state.zones.find(z=>z.id===stop.zone_id))]
    if(points.some(p=>!p))throw Error(tr("Refresh the route before continuing."))
    const coords=points.map(p=>p!.lng.toFixed(3)+','+p!.lat.toFixed(3)).join(';')
    const response=await fetch('https://router.project-osrm.org/table/v1/driving/'+coords+'?annotations=duration,distance',{signal:AbortSignal.timeout(6000),referrerPolicy:'no-referrer'})
    if(!response.ok)throw Error(tr("Road estimate unavailable."))
    const data:Matrix=await response.json()
    if(!response.ok||!data.durations||!data.distances||!routeOptions(data,route.stops.length).length)throw Error(tr("Road estimate unavailable."))
    setMatrix(data)
  }
  return <section className="dispatch-window">
    <h3>{tr("Fog dispatch window")}</h3>
    <p>{tr("Estimated trip")} · {minutes} min / {left} min {tr("until cutoff")}</p>
    {available&&<p>{tr("Latest estimated departure")} · {new Date((state.settings.cutoff_at-minutes*60)*1000).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit',day:'numeric',month:'short'})} IST</p>}
    <meter min={0} max={Math.max(1,minutes,left)} value={minutes} aria-label={tr("Estimated trip")} />
    <strong className={fits?'':'warning'}>{!available?tr("Visibility below threshold or unknown"):fits?(left-minutes)+' min '+tr("spare before cutoff"):tr("Trip may exceed cutoff. Replan before leaving.")}</strong>
    <p>{route.road?(route.road.metres/1000).toFixed(1)+' km · OSRM / OpenStreetMap · '+tr("Driving estimate without traffic"):tr("Rough estimate using 1.4 times straight-line distance.")}</p>
    <div className="button-line">
      {!route.road&&<label>{tr("Speed")} (km/h)<select value={speed} onChange={e=>setSpeed(+e.target.value)}>{[10,18,25,35].map(n=><option key={n}>{n}</option>)}</select></label>}
      <label>{tr("Minutes per stop")}<select value={handling} onChange={e=>setHandling(+e.target.value)}>{[3,5,10,15].map(n=><option key={n}>{n}</option>)}</select></label>
    </div>
    {matrix&&<>{!full&&<p className="warning">{tr("Full road route unavailable.")}</p>}
      {full&&<button className="small" onClick={()=>select(full)}>{tr("Use fastest road order")} · {duration(full)} min</button>}
      {shorter&&<button className="primary" onClick={()=>select(shorter)}>{tr("Shorten to fit cutoff")} · {shorter.order.length} {tr("stops")} · {duration(shorter)} min</button>}
    </>}
    {!matrix&&<><small>{tr("Road routing shares rounded hub and stop coordinates with OSRM. It may reorder stops.")}</small>
    <button type="button" className="small" disabled={action.busy} onClick={()=>action.run(roads)}><Road size={18}/>{tr("Compare road routes")}</button></>}{action.feedback}
  </section>
}

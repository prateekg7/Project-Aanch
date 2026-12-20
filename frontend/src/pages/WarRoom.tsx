import {WorkflowTrace} from '../components/RecoveryTimeline'
import {TicketDesk} from '../components/Handoffs'
import {EntranceDesk} from '../components/Entrances'
import NightReplay from '../components/NightReplay'
import FairnessProof from '../components/FairnessProof'
import SurgeWatch from '../components/SurgeWatch'
import {VolunteerDesk} from '../components/Volunteers'
import {FieldScene} from '../components/FieldScenes'
import {tr} from '../i18n'
import {conditions} from '../types'
import HubEditor from '../components/HubEditor'
import RecoveryTimeline from '../components/RecoveryTimeline'
import {useRef,useState} from 'react'
import {Activity,ArrowUpRight,Box,ChevronDown,CloudFog,FlaskConical,Gift,MapPin,PackageCheck,RotateCcw,SlidersHorizontal,X,Truck,Warehouse,Wind} from 'lucide-react'
import ReliefBrief from '../components/ReliefBrief'
import HazardMap,{severity} from '../components/HazardMap'
import {useAction,useClock,secondsLeft} from '../components/forms'
import {label,type Client,type State,type Settings} from '../types'
import {demo} from '../services/api'
function Metrics({s}:{s:State}){
  const items = [
    {title:tr("Relief zones"),value:s.zones.length,note:s.zones.filter(z=>z.covered_kits<z.needed_kits).length+' '+tr("with unmet demand"),Icon:MapPin,color:'olive'},
    {title:tr("Available kits"),value:s.hubs.reduce((n,h)=>n+h.available_qty,0),note:tr("Across")+' '+s.hubs.length+' '+tr("relief hubs"),Icon:Box,color:'gold'},
    {title:tr("Active routes"),value:s.leases.filter(l=>['ACTIVE','PICKED_UP'].includes(l.status)).length,note:tr("Claimed or picked up"),Icon:Truck,color:'teal'}
  ]
  return <div className="metrics">{items.map(({title,value,note,Icon,color})=>
    <article key={title} className="metric">
      <div className={'iconbox '+color}><Icon size={19}/></div>
      <span className="metric-title">{title}</span>
      <strong>{value}</strong>
      <span className="muted">{note}</span>
    </article>
  )}</div>
}

function Policy({s,api,refresh}:{s:Settings,api:Client,refresh:()=>void}){
 const [policy,setPolicy]=useState(s.policy),[threshold,setThreshold]=useState(String(s.threshold_m)),a=useAction(),now=useClock()
 const [preview,setPreview]=useState<number|null>(null)
 const visibility=preview??s.visibility_m
 const tripped=visibility!=null&&(visibility<Number(threshold)||(now>=s.cutoff_at&&s.visibility_m!=null))
 return <section id="fog-policy" className="panel">
   <div className="section-head"><h2>{tr("Fog policy")}</h2><SlidersHorizontal size={19}/></div>
   <div className="fog-layout">
     <aside>
       <FieldScene scene="fog" mist={visibility==null ? .8 : Math.max(0,1-visibility/Math.max(100,Number(threshold)*2))}/>
       <p>{tr("Fog policy controls new route claims and pickups. Deliveries already in progress can still be recorded.")}</p>
       <p>{tr("Below the visibility threshold or after the cutoff, the selected rule applies.")}</p>
       <label>{tr("Preview visibility (m)")} · <b>{visibility??'—'}</b>
         <input type="range" min={0} max={Math.max(200,Math.min(10000,Number(threshold)*3),s.visibility_m??0)}
           value={visibility??0} onChange={e=>setPreview(Number(e.target.value))}/>
       </label>
       {preview!=null&&<><small>{tr("Preview only. This does not change the forecast.")}</small>
         <button className="small" onClick={()=>setPreview(null)}>{tr("Use current visibility")}</button></>}
     </aside>
     <div className="panel-body">
       <p>{s.visibility_m==null?tr("Visibility unavailable. Both policies pause new claims and pickups."):
         <>{tr("Visibility is")} {s.visibility_m} {tr("m. Dispatch window remaining")} {secondsLeft(Math.max(0,s.cutoff_at-now))}.</>}</p>
       <form onSubmit={e=>{
         e.preventDefault()
         a.run(async()=>{
           await api('/settings',{policy,threshold_m:Number(threshold)})
           setPreview(null)
           refresh()
           return tr("Fog policy saved.")
         })
       }}>
         <label>{tr("Visibility threshold (m)")}<input type="number" required min="1" max="10000" value={threshold} onChange={e=>setThreshold(e.target.value)}/></label>
         <fieldset><legend>{tr("Dispatch policy")}</legend>
           <div className="comparison">{(['HOLD','WARN'] as const).map(p=>
             <button key={p} type="button" aria-pressed={policy===p} onClick={()=>setPolicy(p)} className={policy===p?'chosen':''}>
               <b>{label(p)}</b>
               <small>{p==='HOLD'?tr("Block new claims and pickups at cutoff."):tr("Allow claims and pickups with a warning.")}</small>
               <span aria-live="polite">{visibility==null?tr("Paused"):tripped?(p==='HOLD'?tr("Would block"):tr("Would warn")):tr("Would allow")}</span>
             </button>)}</div>
         </fieldset>
         <button className="primary" disabled={a.busy}>{tr("Save policy")}</button>
       </form>{a.feedback}
     </div>
   </div>
 </section>
}
function Simulator({api,refresh,children,cutoff}:{api:Client,refresh:()=>void,children:React.ReactNode,cutoff:number}){
  const scenarioNotes:Record<string,string>={
   EVENING_REPORTS:tr("Add three sample reports for coordinator review."),
   CIRCLE_DRAW:tr("Match eight Santa budgets to winter kits."),
   CONCURRENT_CLAIMS:tr("See who gets the same pickup when 20 runners claim it."),
   PRE_FOG_DROPOUT:tr("Drop visibility to 40 m and recover a missed pledge."),
   CITIZEN_QUORUM:tr("Report one location twice from independent sources.")
  }
  const actions=[['EVENING_REPORTS',tr("Load evening reports"),PackageCheck],['CIRCLE_DRAW',tr("Run circle draw"),Gift],['CONCURRENT_CLAIMS',tr("Race 20 runner claims"),Truck],['PRE_FOG_DROPOUT',tr("Trigger fog + dropout"),CloudFog],['CITIZEN_QUORUM',tr("Drop two citizen pins"),MapPin]] as const
 const now=useClock()
 const a=useAction(),[result,setResult]=useState<Record<string,unknown>>({}),[reset,setReset]=useState(false)
 function trigger(action:string){a.run(async()=>{setResult({});const r=await api<Record<string,unknown>>('/simulator/trigger',{action});setResult(r);setReset(false);refresh();return typeof r.message==='string'?r.message:tr("Simulation submitted.")})}
 return <section className="panel"><div className="section-head"><div><h2>{tr("Run a relief scenario")}</h2></div><FlaskConical size={21}/></div><div className="panel-body"><p>{tr("Changes apply to this sample area. Run the claim race before triggering fog to see volunteers compete for an open route.")}</p>{now>=cutoff&&<div className="shift-start">
   <p>{tr("Start an 85-minute demo window with 800 m visibility. Keep stock, reports, and delivery history. Your fog policy still applies.")}</p>
   <button className="primary" disabled={a.busy} onClick={()=>trigger('NEXT_SHIFT')}>{tr("Start next shift")}</button>
 </div>}
 <div className="action-grid">{actions.map(([key,name,Icon])=><button key={key} disabled={a.busy} onClick={()=>trigger(key)}><Icon size={20}/><span><b>{name}</b><small>{scenarioNotes[key]}</small></span><ArrowUpRight size={14}/></button>)}</div>{a.feedback}<div className="results">{Object.entries(result).filter(([k,v])=>k!=='message'&&k!=='circle_id'&&['string','number','boolean'].includes(typeof v)).map(([k,v])=><span key={k}>{label(k)} <b>{String(v)}</b></span>)}</div><button className="text-button" disabled={a.busy} onClick={()=>reset?trigger('RESET_DEMO'):setReset(true)}><RotateCcw size={13}/>{reset?tr("Confirm reset for this area"):tr("Reset area demo")}</button>{reset&&<button className="text-button" onClick={()=>setReset(false)}>{tr("Cancel")}</button>}{children}</div></section>
}
export default function WarRoom({s,api,refresh,sample,onSelectCity}:{sample:boolean,s:State,api:Client,refresh:()=>void,onSelectCity?:(id:string)=>void}){
 const scenarios=useRef<HTMLDialogElement>(null)
 const [directoryHost,setDirectoryHost]=useState<HTMLDivElement|null>(null)
 const [sort,setSort]=useState<'urgency'|'need'|'temperature'>('urgency')
 const [pendingOnly,setPendingOnly]=useState(false)
 const [replayFog,setReplayFog]=useState<{visibility:number|null,blocked:boolean,label:string}|null>(null)
 const mapRegion=useRef<HTMLDivElement>(null)
 const [expanded,setExpanded]=useState(''),a=useAction()
 const zones=[...s.zones].sort((x,y)=>y.urgency_score-x.urgency_score)
 const ordered=[...zones].sort((a,b)=>sort==='need'?(b.needed_kits-b.covered_kits)-(a.needed_kits-a.covered_kits):
   sort==='temperature'?(a.temp_c??Infinity)-(b.temp_c??Infinity):b.urgency_score-a.urgency_score)
 const pending=s.cells.filter(c=>c.status==='WATCHLIST')
 return <>{s.tickets&&<TicketDesk api={api} refresh={refresh} tickets={s.tickets}/>}<SurgeWatch currentCity={s.area.id} onSelectCity={onSelectCity}/><ReliefBrief zones={zones} state={s} onLocate={id=>{setExpanded(id);mapRegion.current?.focus({preventScroll:true});mapRegion.current?.scrollIntoView({block:'start'})}} onScenarios={demo&&sample?()=>scenarios.current?.showModal():undefined}/><div ref={mapRegion} tabIndex={-1} aria-label={tr("Relief map and priority zones")} role="region" className="dashboard-grid map-region"><HazardMap directoryHost={directoryHost} area={s.area} zones={zones} hubs={s.hubs} cells={s.cells} stations={s.stations} replayFog={replayFog} selectedZone={expanded} onSelectZone={setExpanded}/><section className="panel priority"><div className="section-head"><div><h2>{tr("Priority zones")}</h2></div><Activity size={20}/></div><div className="priority-list">{!zones.length&&<p>{tr("Verified cold spots will appear here.")}</p>}{zones.map((z,i)=><div className="priority-entry" key={z.id}><button onClick={()=>setExpanded(expanded===z.id?'':z.id)} aria-expanded={expanded===z.id}><span className={'rank '+severity(z.urgency_score)}>{String(i+1).padStart(2,'0')}</span><span className="priority-name"><b>{z.name}</b><small>{label(z.exposure_type)} · {conditions(z)}</small></span><strong>{z.urgency_score}</strong><ChevronDown size={12}/></button>{expanded===z.id&&<p>{(sample||z.aqi_est!=null)&&z.confidence_pct+tr("% Data Confidence ·")+' '}{z.covered_kits}/{z.needed_kits} {tr("kits covered")}</p>}</div>)}</div><div className="list-footer"><Wind size={15}/> {tr("Ranked by exposure, cold and unmet need")}</div></section></div>
 <NightReplay state={s} sample={sample} onHourChange={setReplayFog}/>
 <FairnessProof zones={zones} hubs={s.hubs}/>
 <div ref={setDirectoryHost} className="directory-host"/>
 <Metrics s={s}/>{zones.length>0&&<section className="panel conditions-table"><div className="section-head"><div><h2>{tr("Zone conditions")}</h2></div><label className="zone-sort">{tr("Sort by")}
 <select value={sort} onChange={e=>setSort(e.target.value as typeof sort)}>
 <option value="urgency">{tr("Urgency")}</option><option value="need">{tr("Unmet demand")}</option>
 <option value="temperature">{tr("Temperature")}</option></select></label>
 <span className="tag">{label(s.settings.source)}</span></div><div className="table-wrap"><table><thead><tr><th>{tr("Drop zone")}</th><th>{tr("Temperature")}</th>{sample||ordered.some(z=>z.aqi_est!=null)?<><th>{sample?tr("AQI estimate"):tr("OpenAQ PM2.5 sub-index")}</th><th>{tr("Data confidence")}</th><th>{tr("Latest reading")}</th></>:<th>{tr("City PM2.5 (µg/m³) · No recent stations")}</th>}<th>{tr("Kit coverage")}</th></tr></thead><tbody>{ordered.map(z=><tr key={z.id}><td><button className="zone-jump" onClick={()=>{setExpanded(z.id);mapRegion.current?.scrollIntoView({block:'start'})}}>{z.name} <ArrowUpRight size={16}/></button></td><td>{z.temp_c==null?'—':z.temp_c+'°C'}</td>{sample||ordered.some(row=>row.aqi_est!=null)?<><td>{z.aqi_est??"—"}</td><td><span className="confidence"><i style={{width:z.confidence_pct+'%'}}/>{z.confidence_pct}%</span></td><td>{z.latest_station_at == null ? tr("Unavailable") : <>{new Date(z.latest_station_at * 1000).toLocaleString('en-IN', { timeZone:'Asia/Kolkata', day:'numeric', month:'short', hour:'numeric', minute:'2-digit' })} IST ({z.latest_station_km} km)</>}</td></>:<td>{z.pm25??"—"}</td>}<td><meter min="0" max={Math.max(1,z.needed_kits)} value={z.covered_kits} aria-label={z.name+' '+tr("kit coverage")}/> {z.covered_kits} / {z.needed_kits}</td></tr>)}</tbody></table></div></section>}
 <div className="equal-grid"><section id="hubs" className="panel"><div className="section-head"><div><h2>{tr("Hub inventory")}</h2></div><Warehouse size={20}/>{!!s.hubs.length&&<strong className="overview-number">{s.hubs.reduce((n,h)=>n+h.available_qty,0)} {tr('Available')}</strong>}</div>{!s.hubs.length&&<><FieldScene scene="hub"/><p>{tr("No verified hubs yet.")}</p></>}{!sample&&<HubEditor api={api} refresh={refresh}/>}{s.hubs.map(h=><div className="data-row" id={'hub-'+h.id} tabIndex={-1} key={h.id}><div><b>{h.name}</b>{!sample&&<HubEditor api={api} refresh={refresh} hub={h}/>}</div><div className="hub-counts"><div className="inventory-track" aria-hidden="true">
   <i style={{width:100*h.available_qty/Math.max(1,h.available_qty+h.reserved_qty)+'%'}}/>
   <i style={{width:100*h.reserved_qty/Math.max(1,h.available_qty+h.reserved_qty)+'%'}}/></div><small>{h.available_qty} {tr("available ·")} {h.reserved_qty} {tr('Reserved')}</small>
   {h.awaiting_runner!=null&&<span>{h.awaiting_runner} {tr("awaiting a runner ·")} {h.reserved_qty-h.awaiting_runner} {tr("claimed")}</span>}</div></div>)}</section><section id="reports" className="panel"><div className="section-head"><div><h2>{tr("Citizen verification")}</h2></div>{!!s.cells.length&&<button className="small" aria-pressed={pendingOnly} onClick={()=>setPendingOnly(!pendingOnly)}><PackageCheck size={18}/>{pending.length} {tr("awaiting verification")}</button>}</div>{s.cells.length===0?<><FieldScene scene="report" setting="TENT"/><p className="panel-body muted">{tr("No cold-spot reports in this area.")}</p></>:pendingOnly&&!pending.length?<p>{tr("No matching results")}</p>:(pendingOnly?pending:s.cells).map(c=><div className="data-row" data-pending={c.status==='WATCHLIST'} key={c.id}><b>{tr("Cell")} {c.id} · {c.est_people} {tr("people ·")} {label(c.exposure_type)}<small> {c.lat.toFixed(4)}, {c.lng.toFixed(4)}</small></b><small>{c.count} {tr("reports ·")} {label(c.status)}</small>{c.status==='WATCHLIST'&&<form onSubmit={e=>{
   e.preventDefault()
   const count=Number(new FormData(e.currentTarget).get("people"))
   a.run(async()=>{await api('/citizen/verify',{cell_id:c.id,...(!sample&&{est_people:count})});refresh();return tr("Report verified.")})
 }}>{!sample&&<label>{tr("Confirmed people")}<input type="number" min={1} max={1000} name="people" required/></label>}
 <button disabled={a.busy} className="small">{tr("Verify report")}</button></form>}</div>)}{a.feedback}</section></div>
 {s.field&&<VolunteerDesk field={s.field} api={api} refresh={refresh}/>}
 {s.field&&<EntranceDesk api={api} field={s.field} refresh={refresh}/>}
 <WorkflowTrace state={s}/>
 <div className="policy-section"><Policy key={s.settings.policy+s.settings.threshold_m} s={s.settings} api={api} refresh={refresh}/></div>{demo&&sample&&<dialog ref={scenarios} className="scenario-dialog" aria-label={tr("Demo scenarios")} onClick={e=>{if(e.target===e.currentTarget)scenarios.current?.close()}}><div className="scenario-inner"><button type="button" className="scenario-close" aria-label={tr("Close scenarios")} onClick={()=>scenarios.current?.close()}><X size={19}/></button><Simulator api={api} refresh={refresh} cutoff={s.settings.cutoff_at}>
   <RecoveryTimeline state={s} onJump={id=>{
     scenarios.current?.close()
     const row=document.getElementById('hub-'+id)
     row?.focus({preventScroll:true})
     row?.scrollIntoView({block:'center'})
   }}/>
 </Simulator></div></dialog>}</>
}

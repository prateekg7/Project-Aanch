import {Alerts,WindowBar} from '../components/Dispatch'
import {SuggestEntrance} from '../components/Entrances'
import {Safety} from '../components/Volunteers'
import {FieldScene} from '../components/FieldScenes'
import {tr} from '../i18n'
import RunnerManifest from '../components/RunnerManifest'
import {DepotSprite} from '../components/FieldSprites'
import RouteComparison from '../components/RouteComparison'
import runner from '../art/runner.svg'
import {useEffect,useState} from 'react'
import {Bike,CloudFog,Route as RouteIcon,Truck} from 'lucide-react'
import {Feedback,useClock,useAction,secondsLeft} from '../components/forms'
import {ProgressSteps,Reveal} from '../components/RolePanels'
import HazardMap from '../components/HazardMap'
import {type Client,type Lease,type Route,type State} from '../types'
export default function Runner({api,s,refresh}:{api:Client,s:State,refresh:()=>void}){
 const [vehicle,setVehicle]=useState('TWO_WHEELER'),[hub,setHub]=useState(s.hubs[0]?.id||''),[route,setRoute]=useState<Route|null>(null),[lease,setLease]=useState<Lease|null>(null),[error,setError]=useState(''),[loaded,setLoaded]=useState(false)
 const [releasing,setReleasing]=useState(false)
 const a=useAction(),now=useClock()
 useEffect(()=>{let active=true;async function read(){try{const r=await api<{lease:Lease|null}>('/runner/my-lease');if(active){setLease(r.lease);setLoaded(true);setError('')}}catch(e){if(active)setError((e as Error).message)}}read();const t=setInterval(read,10000);return()=>{active=false;clearInterval(t)}},[api])
 const live=lease&&['ACTIVE','PICKED_UP'].includes(lease.status)?lease:null
 useEffect(()=>{if(!hub&&s.hubs.length)setHub(s.hubs[0].id)},[hub,s.hubs])
 const fog=s.settings.visibility_m==null||s.settings.visibility_m<s.settings.threshold_m||now>=s.settings.cutoff_at,hold=s.settings.visibility_m==null||fog&&s.settings.policy==='HOLD'
 const expired=live?.status==='ACTIVE'&&live.ttl<=now
 async function next(action:'pickup'|'deliver'|'release',zoneId?:string,pin?:string){if(!live)return;await a.run(async()=>{const r=await api<{lease:Lease,invalid_pin?:boolean}>('/runner/'+action,{lease_id:live.id,zone_id:zoneId,pin});if(r.invalid_pin)throw Error(tr('Incorrect PIN'));setLease(r.lease);setRoute(null);setReleasing(false);refresh()
   if(action==='release')return tr("Route released. The kits are available for another runner.")
   return action==='pickup'?tr("Pickup confirmed."):r.lease.status==='DELIVERED'?tr("Route complete. All deliveries recorded."):tr("Stop delivery recorded.")})}
 const trip=live||route
 const stops=trip?.stops||[]
 const pickup=s.hubs.find(h=>h.id===(live?.hub_id||hub))
 const destinations=stops.flatMap(stop=>s.zones.filter(z=>z.id===stop.zone_id))
 const complete=!trip&&lease?.status==='DELIVERED'
 const stage=complete?4:live?.status==='PICKED_UP'?3:live?2:route?.kit_count?1:0

 return <div className="role-page runner-page">
   <Reveal className="panel progress-panel"><ProgressSteps steps={[tr("Plan"),tr("Review"),tr("Claimed"),tr("Picked up"),tr("Delivered")]} current={stage}/></Reveal>
   <Feedback error={error}/><Alerts api={api} audience="runner"/>
   <Reveal className={'role-alert '+(fog?'restricted':'')}>
     <CloudFog/><strong>{hold?tr("Dispatch on hold"):fog?tr("Fog warning"):tr("Dispatch open")}</strong>
     <span>{s.settings.visibility_m==null?tr("Visibility unavailable"):s.settings.visibility_m+' '+tr("m visibility")}</span>
     <span>{hold?tr("Claims and pickups are paused."):fog?tr("Check local visibility before dispatch."):secondsLeft(s.settings.cutoff_at-now)+' '+tr("until cutoff")}</span>
   </Reveal>
 {s.field&&<Safety field={s.field} api={api} refresh={refresh}/>}
   <div className="role-grid">
     {live?<Reveal className="pickup">
       <h3>{pickup?.name}</h3>
       <p>{live.vehicle_type==='HATCHBACK'?tr("Hatchback · 25 kit capacity"):tr("Two-wheeler · 6 kit capacity")} · {pickup?.available_qty} {tr("kits available")}</p>
       {live.status==='ACTIVE'?<DepotSprite/>:<img className="runner-art" src={runner} alt=""/>}
       <RunnerManifest key={live.id} lease={live} hub={pickup?.name||''}/>
     </Reveal>:<Reveal className="panel role-form">
       <div className="section-head"><h2>{tr("Plan a route")}</h2><Truck/></div>
       <div className="panel-body">
         <form onSubmit={e=>{
           e.preventDefault()
           a.run(async()=>{
             const r=await api<{route:Route}>('/runner/optimize',{hub_id:hub,vehicle_type:vehicle})
             setRoute(r.route)
             return r.route.kit_count?tr("Route calculated."):tr("No kits available. Try a different hub.")
           })
         }}>
           <FieldScene scene="runner" setting={vehicle}/>
           <fieldset><legend>{tr("Vehicle capacity")}</legend>
             <div className="role-options vehicles">
               {[['TWO_WHEELER',tr("Two-wheeler"),'6'],['HATCHBACK',tr("Hatchback"),'25']].map(([v,name,capacity])=>
                 <button type="button" disabled={a.busy} key={v} aria-pressed={v===vehicle} onClick={()=>{setVehicle(v);setRoute(null)}}>
                   {v==='TWO_WHEELER'?<Bike/>:<Truck/>}{name}<small>{capacity} {tr("kits")}</small>
                 </button>)}
             </div>
           </fieldset>
           {!s.hubs.length&&<p>{tr("No collection hubs registered in")} {s.area.name} {tr("yet.")}</p>}<label>{tr("Starting hub")}<select disabled={a.busy} value={hub} required onChange={e=>{setHub(e.target.value);setRoute(null)}}>
             {s.hubs.map(h=><option key={h.id} value={h.id}>{h.name} · {h.available_qty} {tr('Available')}{h.awaiting_runner?' + '+h.awaiting_runner+' ready':''}</option>)}
           </select></label>
           <button className="primary" disabled={!loaded||a.busy||!hub}><RouteIcon size={18}/>{tr("Optimize route")}</button>
         </form>
         <RouteComparison key={hub+':'+vehicle} api={api} hubs={s.hubs} hub={hub} vehicle={vehicle}
           disabled={!loaded||a.busy||!hub} onChoose={choice=>{
             setHub(choice.hub_id)
             setVehicle(choice.vehicle_type)
             setRoute(choice)
           }}/>
       </div>
     </Reveal>}
     <Reveal className="feature-panel route-panel" delay={.08}>
       {!live&&<img className="runner-art" src={runner} alt=""/>}<h2><RouteIcon/>{live?tr("My active route"):complete?tr("Route complete"):tr("Route preview")}</h2>
       <h3>{trip?trip.kit_count:pickup?.available_qty} {tr("kits")} {trip?tr("on route"):tr('Available')}</h3>
       {!live&&<p>{pickup?.name}</p>}
       {route&&!live&&route.kit_count>0&&<WindowBar key={route.hub_id+route.vehicle_type} state={s} route={route} now={now} choose={setRoute}/>}{route&&!route.road&&<p>{route.distance_km} {tr("km straight-line distance")}</p>}
       {live?.status==='PICKED_UP'&&<p>{stops.filter(stop=>stop.delivered_at).length} {tr("of")} {stops.length} {tr("stops delivered")}</p>}
       <div className="itinerary">{stops.map((stop,i)=><Reveal className="route-stop" key={stop.zone_id} delay={i*.08}>
         {i<stops.length-1&&<svg className="road" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
           <path d="M10 0 C10 65 90 35 90 100"/>
           <path d="M10 0 C10 65 90 35 90 100"/>
         </svg>}
         <b>{i+1}</b><div>{stop.name}<small>{stop.quantity} {tr("kits")}</small></div>
         {live?.status==='PICKED_UP'&&(stop.delivered_at?<span>{tr("Delivered")}</span>:<form onSubmit={e=>{e.preventDefault();next('deliver',stop.zone_id,String(new FormData(e.currentTarget).get('pin')))}}>{s.area.live&&<label>#{live.id.slice(-8).toUpperCase()} · {tr("Field lead PIN")}<input name="pin" autoComplete="off" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required/></label>}<button className="small" disabled={a.busy} aria-label={tr("Confirm delivery at")+' '+stop.name}>{tr("Confirm drop-off")}</button></form>)}
       </Reveal>)}</div>
       {!trip&&!!pickup?.awaiting_runner&&<strong>{pickup.awaiting_runner} {tr("reserved kits waiting for a runner")}</strong>}
       {!trip&&<p className="impact-note">{complete?tr("All stops delivered. You can plan another route."):tr("Optimize to see the recommended stops. Claiming reserves your bundle for 20 minutes.")}</p>}
       {live?.status==='ACTIVE'&&<>
         <p>{tr("Pickup lease ·")} {secondsLeft(live.ttl-now)} {tr("left")}</p>
         {!releasing?<><button disabled={a.busy||hold||expired} className="primary" onClick={()=>next('pickup')}>{tr("Confirm pickup")}</button>
           <button className="text-button release-route" disabled={a.busy||expired} onClick={()=>setReleasing(true)}>{tr("Can't collect? Release route")}</button></>:<>
           <p>{tr("Return all")} {live.kit_count} {tr("kits to this hub for another runner? Only release if you haven’t collected them.")}</p>
           <div className="button-line">
             <button className="small" disabled={a.busy} onClick={()=>setReleasing(false)}>{tr("Keep route")}</button>
             <button className="primary" disabled={a.busy} onClick={()=>next('release')}>{tr("Confirm release")}</button>
           </div>
         </>}
       </>}
       {route&&!live&&<button className="primary" disabled={hold||a.busy||!route.kit_count} onClick={()=>a.run(async()=>{
         const r=await api<{lease:Lease}>('/runner/claim',route)
         setReleasing(false);setLease(r.lease);setRoute(null);refresh()
         return tr("Route claimed. Pickup lease started.")
       })}>{tr("Claim route")}</button>}
     </Reveal>
   </div>
   {a.feedback}
   {pickup&&<Reveal><HazardMap route area={s.area} hubs={[pickup]} zones={destinations}/></Reveal>}
 <SuggestEntrance api={api} area={s.area}/></div>
}

import {tr} from '../i18n'
import {useRef,useState} from 'react'
import {ArrowLeftRight,X} from 'lucide-react'
import type {Client,Hub,Route} from '../types'
import {useAction} from './forms'
import {ist} from './KitJourney'

type Comparison={route:Route,alternative:Route,compared_at:number}
export default function RouteComparison({api,hubs,hub,vehicle,disabled,onChoose}:{
  api:Client,hubs:Hub[],hub:string,vehicle:string,disabled:boolean,onChoose:(r:Route)=>void
}){
  const vehicles:Record<string,string>={TWO_WHEELER:tr("Two-wheeler"),HATCHBACK:tr("Hatchback")}
  
  const dialog=useRef<HTMLDialogElement>(null)
  const [otherHub,setOtherHub]=useState(hub)
  const [otherVehicle,setOtherVehicle]=useState(vehicle==='HATCHBACK'?'TWO_WHEELER':'HATCHBACK')
  const [comparison,setComparison]=useState<Comparison>()
  const action=useAction()
  const name=(id:string)=>hubs.find(h=>h.id===id)?.name||id
  const same=hub===otherHub&&vehicle===otherVehicle
  function compare(){
    action.run(async()=>{
      setComparison(undefined)
      const data=await api<Comparison>('/runner/optimize',{
        hub_id:hub,vehicle_type:vehicle,
        compare_with:{hub_id:otherHub,vehicle_type:otherVehicle}
      })
      setComparison(data)
    })
  }
  return <>
    <button type="button" className="small compare-trigger" disabled={disabled}
      onClick={()=>dialog.current?.showModal()}><ArrowLeftRight size={18}/>{tr("Compare routes")}</button>
    <dialog ref={dialog} className="scenario-dialog route-comparison" aria-labelledby="compare-title">
      <div className="section-head">
        <h2 id="compare-title">{tr("Compare routes")}</h2>
        <button type="button" aria-label={tr("Close comparison")} onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <p>{tr("Current plan ·")} {name(hub)} · {vehicles[vehicle]}</p>
      <div className="fields">
        <label>{tr("Alternative hub")}<select disabled={action.busy} value={otherHub} onChange={e=>{setOtherHub(e.target.value);setComparison(undefined)}}>
          {hubs.map(h=><option value={h.id} key={h.id}>{h.name}</option>)}
        </select></label>
        <label>{tr("Alternative vehicle")}<select disabled={action.busy} value={otherVehicle} onChange={e=>{setOtherVehicle(e.target.value);setComparison(undefined)}}>
          {Object.entries(vehicles).map(([id,title])=><option key={id} value={id}>{title}</option>)}
        </select></label>
      </div>
      <button type="button" className="primary" disabled={same||action.busy} onClick={compare}>{tr("Preview both routes")}</button>
      {same&&<p>{tr("Change the hub or vehicle to compare.")}</p>}
      {action.feedback}
      {comparison&&<div aria-live="polite">
        <p>{tr("Inventory at")} {ist(comparison.compared_at)} {tr("· Straight-line distance only. Claiming rechecks stock.")}</p>
        <div className="route-options">
          {[comparison.route,comparison.alternative].map(r=>
            <section key={r.hub_id+r.vehicle_type}>
              <strong>{vehicles[r.vehicle_type]} · {name(r.hub_id)}</strong>
              <h3>{r.kit_count} {tr("kits")}</h3>
              <p>{r.stops.length} {tr("stops ·")} {r.distance_km} km</p>
              <ol>{r.stops.map(s=><li key={s.zone_id}>{s.name} · {s.quantity} {tr("kits")}</li>)}</ol>
              <button className="small" type="button" disabled={!r.kit_count}
                onClick={()=>{dialog.current?.close();onChoose(r)}}>{r.kit_count?tr("Use this route"):tr("No kits available")}</button>
            </section>)}
        </div>
      </div>}
    </dialog>
  </>
}

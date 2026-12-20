import {tr} from '../i18n'
import {conditions} from '../types'
import {useRef,useState} from 'react'
import {Scale,X} from 'lucide-react'
import {label,type Zone} from '../types'

function ZoneEvidence({zone,maximum}:{zone:Zone,maximum:number}){
  const accounted=Math.min(zone.needed_kits,zone.covered_kits+zone.allocated_kits)
  return <div className="evidence">
    <div><strong>{zone.name}</strong><b>{zone.urgency_score}</b></div>
    <div className="score-track"><i style={{width:100*zone.urgency_score/maximum+'%'}}/></div>
    <p>{label(zone.exposure_type)} · {conditions(zone)}</p>
    <p>{accounted} {tr("of")} {zone.needed_kits} {tr("kits delivered or committed")}</p>
    {zone.aqi_est!=null&&<small>{zone.confidence_pct}{tr("% data confidence ·")} {zone.latest_station_km==null?tr("No station reading"):tr("Latest station")+' '+zone.latest_station_km+' '+tr("km away")}</small>}
  </div>
}

export default function PriorityComparison({first,zones}:{first:Zone,zones:Zone[]}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [comparison,setComparison]=useState('')
  const others=zones.filter(z=>z.id!==first.id)
  const other=others.find(z=>z.id===comparison)??others.find(z=>z.exposure_type==='RAIN_BASERA')??others[0]
  const maximum=Math.max(1,...zones.map(z=>z.urgency_score))
  return <>
    <button className="why" onClick={()=>dialog.current?.showModal()}><Scale size={18}/>{tr("Why this stop?")}</button>
    <dialog ref={dialog} className="priority-dialog" aria-labelledby="why-heading">
      <div className="section-head">
        <h2 id="why-heading">{tr("Why this stop comes first")}</h2>
        <button aria-label={tr("Close comparison")} onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <p>{tr("Among stops still needing kits,")} {first.name} {tr("has the highest urgency score. Scores can exceed 100.")}</p>
      <ZoneEvidence zone={first} maximum={maximum}/>
      {other&&<>
        <label>{tr("Compare with")}
          <select value={other.id} onChange={e=>setComparison(e.target.value)}>
            {others.map(z=><option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </label>
        <ZoneEvidence zone={other} maximum={maximum}/>
      </>}
      {first.aqi_est==null?<p>{tr("Priority increases with outdoor exposure, cold and the share of kits still needed. City-wide air estimates cannot distinguish streets and are excluded from this ranking.")}</p>:<><p>{tr("Cold contributes 45% and air pollution 55% of the base score. Open air multiplies it by 1.8, a tent by 1.3 and a Rain Basera by 1. The score falls as kits are committed or delivered.")}</p>
      <small>{tr("Older or more distant readings shift the AQI estimate toward the fallback value of 310.")}</small></>}
    </dialog>
  </>
}

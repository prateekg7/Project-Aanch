import {useEffect,useState} from 'react'
import {AlertTriangle,CloudFog,Globe2,Warehouse} from 'lucide-react'
import {tr} from '../i18n'
import {client} from '../services/api'

type SurgeCity={
  id:string,name:string,state:string,sample:boolean,
  hubs:number,unmet_kits:number,pending_reports:number,
  visibility_m:number|null,threshold_m:number,temp_c:number|null,pm25:number|null,
  fog_risk:boolean,zero_hub_gap:boolean,surge:boolean
}

const fetcher=client('','CITIZEN')

export default function SurgeWatch({currentCity,onSelectCity}:{currentCity?:string,onSelectCity?:(id:string)=>void}){
  const [cities,setCities]=useState<SurgeCity[]>([])
  const [query,setQuery]=useState("")
  const [alertsOnly,setAlertsOnly]=useState(false)
  const [failed,setFailed]=useState(false)
  const [loaded,setLoaded]=useState(false)
  useEffect(()=>{
    let active=true
    async function load(){
      try{
        const res=await fetcher<{cities:SurgeCity[]}>('/areas?view=surge')
        if(active){setCities(res.cities||[]);setFailed(false);setLoaded(true)}
      }catch{if(active){setCities([]);setFailed(true);setLoaded(true)}}
    }
    load()
    const id=setInterval(load,60000)
    return ()=>{active=false;clearInterval(id)}
  },[])

  if(!loaded)return null
  const surges=cities.filter(c=>c.surge).length
  const visible=cities.filter(c=>(!alertsOnly||c.surge)&&
    (c.name+" "+c.state).toLowerCase().includes(query.trim().toLowerCase()))
  return <details className="panel surge-watch">
    <summary>
      <Globe2 size={18}/>
      <b>{tr("National cold-wave watch")}</b>
      {!cities.length?<span>{failed?tr("Watch unavailable. Retrying shortly."):tr("No active hubs, reported needs or fog alerts to display.")}</span>:<span>{cities.length} {tr("Cities covered")}</span>}
      {cities.length>0&&<span className="surge-badge"><AlertTriangle size={14}/> {surges} {tr("surge alerts")}</span>}
    </summary>
    {!!cities.length&&<div className="watch-filter">
      <input type="search" aria-label={tr("Search by city or state")} placeholder={tr("Search by city or state")}
        value={query} onChange={e=>setQuery(e.target.value)}/>
      <label><input type="checkbox" checked={alertsOnly} onChange={e=>setAlertsOnly(e.target.checked)}/> {tr("surge alerts")}</label>
      <output aria-live="polite">{visible.length ? visible.length+" / "+cities.length : tr("No matching results")}</output>
    </div>}
    <div className="surge-grid">
      {visible.map(c=><button type="button" key={c.id}
        className={'surge-card '+(c.surge?'alert':'')+(c.id===currentCity?' active':'')}
        onClick={()=>onSelectCity?.(c.id)}>
        <div>
          <strong>{c.name}</strong>
          <small>{c.state}{c.sample?' · '+tr("Demo"):''}</small>
        </div>
        <div className="surge-flags">
          <span className={c.fog_risk?"flag fog":"flag"}>{c.fog_risk&&<CloudFog size={14}/>}
            {c.visibility_m==null?tr("Visibility unavailable"):c.visibility_m+" m"}</span>
          {c.hubs>0&&<span>{c.hubs} {tr("Hubs")}</span>}
          {c.zero_hub_gap&&<span className="flag gap"><Warehouse size={13}/> {tr("0 hubs")}</span>}
          {c.temp_c!=null&&<span>{c.temp_c}°C</span>}
          {c.unmet_kits>0&&<span>{c.unmet_kits} {tr("needed")}</span>}
        </div>
      </button>)}
    </div>
  </details>
}

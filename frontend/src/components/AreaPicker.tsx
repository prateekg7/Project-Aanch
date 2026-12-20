import {tr} from '../i18n'
import {useRef,useState} from 'react'
import {Check,ChevronDown,LocateFixed,MapPin,X} from 'lucide-react'
import type {Area} from '../types'

function distance(area:Area,position:GeolocationCoordinates){
  const rad=Math.PI/180
  const a=Math.sin((area.lat-position.latitude)*rad/2)**2+
    Math.cos(area.lat*rad)*Math.cos(position.latitude*rad)*Math.sin((area.lng-position.longitude)*rad/2)**2
  return Math.round(12742*Math.asin(Math.sqrt(Math.min(1,a))))
}

export default function AreaPicker({areas,current,onChoose}:{areas:Area[],current:Area,onChoose:(id:string)=>void}){
  const modal=useRef<HTMLDialogElement>(null)
  const search=useRef<HTMLInputElement>(null)
  const [query,setQuery]=useState('')
  const [distances,setDistances]=useState<Record<string,number>>({})
  const [message,setMessage]=useState('')
  const request=useRef(0)
  const normalize=(text:string)=>text.toLowerCase().replaceAll('&',' and ').replaceAll(/[-,]/g,' ')
  const words=normalize(query).trim().split(/\s+/)
  const nearby=distances[current.id]!=null
  const results=areas.filter(a=>words.every(word=>
    normalize([a.name,a.state,a.aliases].join(' ')).includes(word)
  )).sort((a,b)=>(nearby?distances[a.id]-distances[b.id]:0)||a.name.localeCompare(b.name))
  function nearest(){
    const id=++request.current
    const fail=()=>{if(id===request.current)setMessage(tr("Location unavailable. Search for a city or state."))}
    if(!navigator.geolocation)return fail()
    setMessage(tr("Finding nearby cities…"))
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(id!==request.current)return
      const distances=Object.fromEntries(areas.map(a=>[a.id,distance(a,coords)]))
      setDistances(distances)
      setQuery('')
      setMessage(Math.min(...Object.values(distances))>100
        ?tr("No area within 100 km. Reports from your current location are outside coverage.")
        :tr("Approximate straight-line distances. Select a city to switch."))
    },fail,{timeout:10000})
  }
  function select(id:string){
    modal.current?.close()
    onChoose(id)
  }
  return <>
    <button className="area-select" aria-label={tr("Operating area ·")+' '+current.name} aria-haspopup="dialog"
      onClick={()=>{modal.current?.showModal();search.current?.focus()}}>
      <MapPin size={18}/><span>{current.name}</span><ChevronDown size={16}/>
    </button>
    <dialog ref={modal} className="scenario-dialog area-picker" aria-labelledby="choose-city"
      onClose={()=>{request.current++;setQuery('');setMessage('');setDistances({})}}>
      <div className="section-head">
        <h2 id="choose-city">{tr("Choose your city")}</h2>
        <button aria-label={tr("Close areas")} onClick={()=>modal.current?.close()}><X/></button>
      </div>
      <p>{areas.length} {tr("areas across")} {new Set(areas.map(a=>a.state)).size} {tr("states and union territories")}</p>
      {areas.some(a=>a.sample)&&<small>{tr("Demo locations and stock are simulated. They do not indicate staffed relief centres.")}</small>}
      <div className="area-search">
        <input ref={search} type="search" placeholder={tr("Search by city or state")} aria-label={tr("Search by city or state")}
          value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
            if(e.key==='Enter'&&results.length===1)select(results[0].id)
          }}/>
        <button className="small" onClick={nearest}><LocateFixed size={18}/>{tr("Find nearest")}</button>
      </div>
      <p role="status">{message}</p>
      <div className="city-results" key={query+nearby}>
        {!results.length&&<p>{tr("No matching area. Try a state name or find the nearest city.")}</p>}
        {results.map(a=><button key={a.id} aria-current={a.id===current.id?'true':undefined} onClick={()=>select(a.id)}>
          <span>{a.name}<small>{a.state}{a.sample?' '+tr("· Demo"):''}</small></span>
          {nearby&&<small>{distances[a.id]} km</small>}
          {a.id===current.id&&<Check size={18}/>}
        </button>)}
      </div>
    </dialog>
  </>
}

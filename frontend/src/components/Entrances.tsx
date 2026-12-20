import {DoorPosterButton} from './ShelterPoster'
import {useEffect,useState} from 'react'
import {DoorOpen,MapPin,Printer,Download} from 'lucide-react'
import {tr,useLanguage} from '../i18n'
import {client} from '../services/api'
import type {Area,Client} from '../types'
import {useAction,useClock} from './forms'
import {stamp,type Board,type Entrance} from './Volunteers'

type Shelter={id:string,name:string,address:string,city:string,state:string,category:string}
function details(e:Entrance){
  return <><strong>{e.landmark}</strong><p>{tr(e.service)} · {tr('Step-free access')} · {tr(e.stepFree)}</p>
    <p>{tr('Until')} {stamp(e.until)} · {e.lat.toFixed(5)}, {e.lng.toFixed(5)}</p></>
}

export function SuggestEntrance({area,api}:{area:Area,api:Client}){
  const [sites,setSites]=useState<Shelter[]>([])
  const [coords,setCoords]=useState(['',''])
  const a=useAction()
  useEffect(()=>{import('../shelters.json').then(d=>setSites(d.default.places.filter(p=>p.city===area.name&&p.state===area.state)))},[area.name,area.state])
  if(!sites.length)return null
  return <section className="field-spread">
    <div><h2><DoorOpen/> {tr('Check a shelter entrance')}</h2>
    <p>{tr('Stand at the public entrance and ask staff about this shift. Never include personal details.')}</p>
    <p>{tr('A coordinator must verify your suggestion before it appears in the directory.')}</p></div>
    <form onSubmit={e=>{
      e.preventDefault()
      const form=e.currentTarget,f=new FormData(form)
      a.run(async()=>{
        await api('/entrances/propose',{site:f.get('site'),landmark:f.get('landmark'),service:f.get('service'),stepFree:f.get('stepFree'),
          confirmed:f.has('confirmed'),lat:Number(coords[0]),lng:Number(coords[1]),until:Math.floor(Date.now()/1000)+Number(f.get('minutes'))*60})
        form.reset();setCoords(['','']);return tr('Sent for review')
      })
    }}>
      <label>{tr('Night shelters')}<select name="site" required defaultValue=""><option value="">—</option>
        {sites.map(p=><option key={p.id} value={p.id}>{p.name||p.address} · {p.category} · {p.id}</option>)}</select></label>
      <label>{tr('Public landmark')}<input required name="landmark" minLength={2} maxLength={100}/></label>
      <button type="button" className="small" onClick={()=>a.run(async()=>{
        const pos=await new Promise<GeolocationPosition>((ok,no)=>navigator.geolocation.getCurrentPosition(ok,no,{enableHighAccuracy:true,timeout:12000}))
        if(pos.coords.accuracy>35)throw Error(tr('Low GPS accuracy. Check the entrance manually.'))
        setCoords([pos.coords.latitude.toFixed(6),pos.coords.longitude.toFixed(6)])
      })}><MapPin/>{tr('Use current location')}</button>
      <div className="fields">{[tr('Latitude'),tr('Longitude')].map((key,i)=><label key={i}>{key}<input required type="number" step="any" value={coords[i]} onChange={e=>setCoords(coords.map((x,j)=>j===i?e.target.value:x))}/></label>)}</div>
      <label>{tr('Service')}<select name="service"><option value="Shelter">{tr('Shelter')}</option><option value="Blankets">{tr('Blankets')}</option><option value="Shelter and blankets">{tr('Shelter and blankets')}</option></select></label>
      <label>{tr('Step-free access')}<select name="stepFree"><option value="Unknown">{tr('Unknown')}</option><option value="Yes">{tr('Yes')}</option><option value="No">{tr('No')}</option></select></label>
      <label>{tr('Minutes until closing')}<input required type="number" name="minutes" min={2} max={720}/></label>
      <label><input required type="checkbox" name="confirmed"/> {tr('I checked the entrance and hours with staff.')}</label>
      <button className="primary" disabled={a.busy}>{tr('Send for review')}</button>{a.feedback}
    </form>
  </section>
}

export function EntranceDesk({api,field,refresh}:{api:Client,field:Board,refresh:()=>void}){
  const a=useAction()
  return <section className="field-spread">
    <div><h2><DoorOpen/> {tr('Entrance reviews')}</h2>
      <p>{tr('Check the entrance, service and hours with the operator. Reject personal information.')}</p>
      {field.disputes.map(e=><article className="late" key={e.id}>{tr('Reported closed')} · {e.name} · {e.landmark}<div className="button-line">{['dismiss','close'].map(action=><button key={action} className="small" disabled={a.busy} onClick={()=>{
        if(confirm(tr('Did you confirm these details with the operator?')))a.run(async()=>{await api('/entrances/review',{action,site:e.site,id:e.id,confirmed:true});refresh();return tr('Updated')})
      }}>{action==='close'?tr("Confirm closure"):tr("Keep open")}</button>)}</div></article>)}
    </div>
    <div>{!field.suggestions.length&&<p>{tr('No suggestions awaiting review.')}</p>}
      {field.suggestions.map(e=><article key={e.id}><h3>{e.name}</h3>{details(e)}
        <a target="_blank" rel="noreferrer" href={'https://www.openstreetmap.org/?mlat='+e.lat+'&mlon='+e.lng+'#map=19/'+e.lat+'/'+e.lng}>{tr('View on OpenStreetMap')}</a>
        {e.second&&<p>{tr('A different coordinator must confirm this change.')}</p>}
        <div className="button-line">{['verify','reject'].map(action=><button className="small" disabled={a.busy} key={action} onClick={()=>{
          if(action==='verify'&&!confirm(tr('Did you confirm these details with the operator?')))return
          a.run(async()=>{
            const r=await api<{second?:boolean}>('/entrances/review',{action,site:e.site,id:e.id,confirmed:action==='verify'})
            refresh();return r.second?tr('A different coordinator must confirm this change.'):tr('Updated')
          })
        }}>{action==='verify'?tr('Verify entrance'):tr('Reject')}</button>)}</div>
      </article>)}{a.feedback}</div>
  </section>
}

export function useEntrances(area:Area,route:boolean){
  const [rows,set]=useState<Entrance[]>([]),[tick,reload]=useState(0)
  const now=useClock()
  useEffect(()=>{
    if(route)return
    let active=true
    async function read(){
      try{
        const data=await client(area.id,'CITIZEN')<{entrances:Entrance[]}>('/entrances')
        if(active)set(data.entrances)
      }catch{if(active)set([])}
    }
    read()
    const timer=setInterval(read,60000)
    return ()=>{active=false;clearInterval(timer)}
  },[area.id,route,tick])
  return {rows:rows.filter(e=>e.until>now),refresh:()=>{set([]);reload(x=>x+1)}}
}

export function Referral({place:p,entry,area,refresh,locate}:{place:Shelter,entry?:Entrance,area:Area,refresh:()=>void,locate:()=>void}){
  const lang=useLanguage()
  const a=useAction()
  function referralLines(){
    const both=(key:string)=>lang==='en'||tr(key)===key?key:tr(key)+' / '+key
    return [both('Shelter referral'),p.name,p.address,[p.city,p.state].filter(Boolean).join(', '),p.category,
      entry?.disputed?both('Closure reported. Check before travelling.'):'',entry?entry.landmark+' · '+entry.lat+', '+entry.lng:both('Entrance unconfirmed'),
      entry?both(entry.service)+' · '+both('Step-free access')+' · '+both(entry.stepFree):'',
      entry?both('Verified')+' '+stamp(entry.verified)+' · '+both('Until')+' '+stamp(entry.until):'',
      both('Confirm services and opening hours before travelling.'),p.id].filter(Boolean)
  }
  function download(){
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([referralLines().join('\n')],{type:'text/plain;charset=utf-8'}))
    link.download='shelter-'+p.id.replace('/','-')+'.txt'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),10000)
  }
  function print(){
    const lines=referralLines()
    const slip=document.createElement('section')
    slip.className='print-slip';slip.lang=lang
    for(const line of lines.filter(Boolean)){
      const item=document.createElement('p');item.dir='auto';item.textContent=line;slip.append(item)
    }
    document.body.append(slip)
    try{window.print()}finally{slip.remove()}
  }
  return <div className="referral">
    {entry&&<>{entry.disputed&&<strong className="warning">{tr("Closure reported. Check before travelling.")}</strong>}<p>{tr('Verified entrance')} · {stamp(entry.verified)}</p>{details(entry)}
      <button onClick={locate} type="button"><DoorOpen size={17}/>{tr('Show entrance')}</button>
      <button type="button" disabled={a.busy||!!entry.disputed} onClick={()=>{
        if(!confirm(tr('Report this entrance as closed now?')))return
        a.run(async()=>{await client(area.id,'CITIZEN')('/entrances/closed',{site:p.id,id:entry.id});refresh()})
      }}>{tr('Report closed')}</button>{a.feedback}</>}
    <button type="button" onClick={download}><Download size={17}/>{tr('Download offline slip')}</button>
    {typeof navigator.share==='function'&&<button type="button" onClick={()=>a.run(async()=>{await navigator.share({text:referralLines().join('\n')})})}>{tr("Share referral")}</button>}
    <button type="button" onClick={print}><Printer size={17}/>{tr('Print or save referral')}</button>
    <DoorPosterButton place={p} entry={entry} stampFn={stamp}/>
  </div>
}

import {stamp} from './Volunteers'
import {useEntrances,Referral} from './Entrances'
import {useEffect,useMemo,useRef,useState} from 'react'
import {BookOpen,BedDouble,Building2,House,MapPin} from 'lucide-react'
import campuses from '../campuses.json'
import {Marker,Polygon,Popup,CircleMarker} from 'react-leaflet'
import L from 'leaflet'
import data from '../directory.json'
import {tr} from '../i18n'
import type {Area} from '../types'

type PublicData=typeof import('../shelters.json')
type Campus=typeof campuses[number]
function campusFor(p:Place){
  return campuses.find(site=>site.members.some(m=>m.id===p.id&&m.address===p.address&&m.category===p.category))
}
type Place={
  id:string,kind:Kind,name:string,address:string,city:string,state:string,
  category:string,hours:string,lat:number|null,lng:number|null,osmIds:string[],
  source:string,refs:string[],scheme?:string,reviewed?:boolean,institution?:boolean
}
const kinds=['night','rain','ngo'] as const
type Kind=typeof kinds[number]
const titles={night:'Night shelters',rain:'Rain baseras',ngo:'NGO offices'}
const pictograms={night:BedDouble,rain:House,ngo:Building2}
const shapes={
  night:'M3 5v15m0-4h18v4m0-4v-6H3m4-3h2',
  rain:'M2 11l10-8 10 8M5 10v11h14V10M10 21v-7h4v7',
  ngo:'M4 21V4h16v17M8 9h1m6 0h1m-8 4h1m6 0h1m-6 8v-4h4v4'
}
// Only constant paths enter Leaflet HTML. React escapes all listing content.
const icons=Object.fromEntries(kinds.map(kind=>[kind,L.divIcon({
  className:'directory-icon '+(kind==='night'?'night-place':kind),iconSize:[30,30],iconAnchor:[15,15],popupAnchor:[0,-16],
  html:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+shapes[kind]+'"/></svg>'
})]))

function directoryPlaces(gov?:PublicData):Place[]{
  const official=gov?.places??[]
  const linked=new Set(official.flatMap(p=>p.osmIds))
  const osm=data.places.filter(p=>!linked.has(p.id)).map(p=>({
    ...p,kind:p.kind as Kind,source:'osm',osmIds:[p.id],refs:[],city:'',state:'',category:''
  }))
  return [...osm,...official.map(p=>({...p,kind:p.kind as Kind,hours:''}))]
}

function sourceName(p:Place){
  if(p.source==='gcc')return 'Greater Chennai Corporation'
  if(p.source==='dusib')return 'DUSIB'
  return p.source==='osm'?'OpenStreetMap':'DAY-NULM'
}

function Sources({place:p,gov}:{place:Place,gov?:PublicData}){
  const links=p.source==='dusib'?p.refs.map(id=>gov!.sources.dusib+'ns-detail.php?nsid='+id)
    :p.source==='osm'?[]:[p.source==='gcc'?gov!.sources.gcc:gov!.sources.nulm]
  return <small className="listing-sources">
    {p.institution&&<span>{tr("Confirm admission requirements with the institution before visiting.")}</span>}
    {p.reviewed&&<span>{tr("Map location reviewed")}</span>}
    {links.map((url,i)=><a key={url} href={url} target="_blank" rel="noopener noreferrer">
      {sourceName(p)}{p.source==='dusib'&&' #'+p.refs[i]}
    </a>)}
    {p.osmIds.map(id=><a key={id} href={'https://www.openstreetmap.org/'+id} target="_blank" rel="noopener noreferrer">
      {tr('View on OpenStreetMap')}
    </a>)}
  </small>
}

const normalize=(s:string)=>s.toLowerCase().replace(/&/g,' and ').replace(/[.,()-]/g,' ').replace(/\s+/g,' ').trim()
function ReportTotals({gov,area,nationwide}:{gov:PublicData,area:Area,nationwide:boolean}){
  const [state,selectState]=useState(nationwide?'':gov.states.find(s=>normalize(s.state)===normalize(area.state))?.state||'')
  const [query,setQuery]=useState('')
  const rows=gov.reports.filter(r=>(!state||r.state===state)&&normalize([r.city,r.unit,r.state].join(' ')).includes(normalize(query)))
  const largest=Math.max(1,...rows.map(r=>r.count))
  const total=gov.states.filter(s=>!state||s.state===state).reduce((n,s)=>n+s.count,0)
  return <section className="government-totals">
    <h3>DAY-NULM · {tr('City reports')}</h3>
    <p>{tr('Includes shelters outside this directory. Counts are not available beds.')}</p>
    <div className="directory-search">
      <select value={state} aria-label={tr('State totals')} onChange={e=>{selectState(e.target.value);setQuery('')}}>
        <option value="">{tr('All states')}</option>
        {gov.states.map(s=><option key={s.state} value={s.state}>{s.state} ({s.count})</option>)}
      </select>
      <input type="search" value={query} placeholder={tr('Search by city or state')}
        aria-label={tr('Search by city or state')} onChange={e=>setQuery(e.target.value)}/>
    </div>
    <b>{tr('Published total')} · {state||tr('All India')} · {total}</b>
    <div className="directory-results" tabIndex={0}>
      {!rows.length&&<p>{tr('No matching results')}</p>}
      {rows.map((r,i)=><div key={r.state+r.unit+i} className="reported-city" style={{backgroundSize:(100*r.count/largest)+"% 2px"}}>
        <span>{r.city}{r.unit!==r.city?' ('+r.unit+')':''} · {r.state}</span><b>{r.count}</b>
      </div>)}
    </div>
    <a href={gov.sources.nulm} target="_blank" rel="noopener noreferrer">{tr('Government report')}</a>
  </section>
}

function distance(area:Area,place:Place){
  if(place.lat===null||place.lng===null)return null
  const r=Math.PI/180
  const h=Math.sin((area.lat-place.lat)*r/2)**2+
    Math.cos(area.lat*r)*Math.cos(place.lat*r)*Math.sin((area.lng-place.lng)*r/2)**2
  return 12742*Math.asin(Math.sqrt(Math.min(1,h)))
}

export function useDirectory(area:Area,route:boolean){
  const entrances=useEntrances(area,route)
  const [gov,setGov]=useState<PublicData>()
  const [failed,fail]=useState(false)
  const [mode,setMode]=useState('all')
  const [limit,setLimit]=useState(30)
  useEffect(()=>{
    if(route)return
    let active=true
    import('../shelters.json').then(module=>{if(active)setGov(module.default)}).catch(()=>{if(active)fail(true)})
    return ()=>{active=false}
  },[route])

  const [enabled,setEnabled]=useState<readonly Kind[]>(kinds)
  const [deepShelter]=useState(()=>{try{return new URLSearchParams(location.search).get('shelter')||''}catch{return ''}})
  const [query,setQuery]=useState(deepShelter)
  const [nationwide,setNationwide]=useState(Boolean(deepShelter))
  const deepFocused=useRef(false)
  const mapRef=useRef<L.Map>(null)
  const grounds=useRef(new Map<string,L.Polygon>())
  function showCampus(site:Campus){
    const polygon=grounds.current.get(site.osm)
    if(!polygon||!mapRef.current)return
    mapRef.current.getContainer().scrollIntoView({block:'center'})
    mapRef.current.fitBounds(polygon.getBounds(),{padding:[24,24],animate:false})
    polygon.openPopup()
  }
  const refs=useRef(new Map<string,L.Marker>())
  const places=useMemo(()=>(route?[]:directoryPlaces(gov)).map(p=>({...p,campus:campusFor(p),km:distance(area,p),
    search:normalize([p.name,p.address,p.city,p.state,p.category,p.scheme,sourceName(p),p.osmIds.length?'OpenStreetMap':'',p.kind==='rain'?'rain basera रैन बसेरा':'',p.kind==='ngo'?'NGO':'shelter'].join(' '))}))
    .sort((a,b)=>Number(a.kind==='ngo')-Number(b.kind==='ngo')||(a.km??Infinity)-(b.km??Infinity)||a.city.localeCompare(b.city)),[area.lat,area.lng,gov,route])
  const words=normalize(query).split(' ')
  const matches=places.filter(p=>(nationwide||(p.km!==null?p.km<=30:
    normalize(p.city)===normalize(area.name)&&normalize(p.state)===normalize(area.state)))&&
    (mode==='all'||(mode==='map'&&p.km!==null)||(mode==='campus'&&p.campus)||(mode==='address'&&p.km===null&&!p.campus)||
      (mode==='government'&&p.source!=='osm')||(mode==='osm'&&p.osmIds.length>0))&&
    (deepShelter&&query===deepShelter?p.id===deepShelter:words.every(word=>p.search.includes(word))))
  const visible=matches.filter(p=>enabled.includes(p.kind))
  const campusRows=visible.filter(p=>p.campus)
  const mapped=visible.filter(p=>p.km!==null)
  useEffect(()=>setLimit(30),[query,enabled,nationwide,mode])
  useEffect(()=>{
    if(!deepShelter||deepFocused.current||!gov)return
    const match=places.find(p=>p.id===deepShelter)
    if(!match)return
    deepFocused.current=true
    document.getElementById('directory')?.scrollIntoView({block:'start'})
    if(match.km!==null){
      const timer=setTimeout(()=>focus(match.id),250)
      return ()=>clearTimeout(timer)
    }
  },[deepShelter,gov,places])
  function focus(id:string){
    const marker=refs.current.get(id)
    if(!marker)return
    // The directory is a sibling of the map, never a report or a route stop.
    const map=mapRef.current
    if(!map)return
    map.getContainer().scrollIntoView({block:'center'})
    map.setView(marker.getLatLng(),16,{animate:false})
    marker.openPopup()
  }
  const filters=<div className="directory-switches" role="group" aria-label={tr('Community directory')}>
    {kinds.map(k=>{
      const Icon=pictograms[k]
      return <button key={k} type="button" className={k==='night'?'night-place':k} aria-pressed={enabled.includes(k)}
        onClick={()=>setEnabled(old=>old.includes(k)?old.filter(v=>v!==k):[...old,k])}>
        <Icon size={18}/>{tr(titles[k])} <b>{matches.filter(p=>p.kind===k).length}</b>
      </button>
    })}
  </div>
  const points=mapped.map(p=><Marker key={p.id} position={[p.lat!,p.lng!]} icon={icons[p.kind]}
    zIndexOffset={-500} alt={p.name||p.address} ref={m=>{if(m)refs.current.set(p.id,m);else refs.current.delete(p.id)}}>
    <Popup>
      <b dir="auto">{p.name||p.address}</b><br/>{p.institution?tr('Institutional care'):tr(titles[p.kind])} · {tr('Directory only')}
      {p.name&&p.address&&<p dir="auto">{p.address}</p>}
      {p.category&&<p>{p.category} · {p.city}</p>}
      {p.hours&&<p>{tr('Opening hours')} · {p.hours}</p>}
      <p>{tr('Confirm services and opening hours before travelling.')}</p>
      <Sources place={p} gov={gov}/>
    </Popup>
  </Marker>)
  const markers=<>{points}{entrances.rows.filter(e=>visible.some(p=>p.id===e.site)).map(e=>
    <CircleMarker key={e.id} center={[e.lat,e.lng]} radius={10} pathOptions={{color:'#fff',fillColor:'#6442a8',fillOpacity:1}}>
      <Popup>{e.disputed?tr('Closure reported. Check before travelling.'):tr('Verified entrance')} · {e.landmark}<br/>{tr('Until')} {stamp(e.until)}</Popup>
    </CircleMarker>)}{campuses.map(site=>{
    const members=campusRows.filter(p=>p.campus===site)
    if(!members.length)return null
    return <Polygon key={site.osm} positions={site.boundary as [number,number][]}
      ref={polygon=>{if(polygon)grounds.current.set(site.osm,polygon);else grounds.current.delete(site.osm)}}
      pathOptions={{color:'#623e91',weight:3,dashArray:'7 4',fillOpacity:.23}}>
      <Popup><b>{site.name}</b><p>{tr('Campus only. Confirm the shelter entrance with hospital staff.')}</p>
        {members.map(p=><p key={p.id}>{p.category} · GCC #{p.refs[0]}</p>)}
        <a href={'https://www.openstreetmap.org/'+site.osm} target="_blank" rel="noopener noreferrer">{tr('View on OpenStreetMap')}</a>
      </Popup>
    </Polygon>
  })}</>
  const list=<div id="directory" tabIndex={-1} className="directory">
    <strong>{tr('Community directory')} · {nationwide?tr('All India'):area.name+' · 30 km'}</strong>
    <small>{tr('Directory listings are not verified collection hubs.')} {tr('Confirm services and opening hours before travelling.')}</small>
    {filters}
    {failed&&<small role="alert">{tr('Government shelter lists')} · {tr('Directory unavailable')}</small>}
    <small>{mapped.length} {tr('Map locations')} · {campusRows.length} {tr('Campus listings')} · {visible.length-mapped.length-campusRows.length} {tr('Address only')}</small>
    {!nationwide&&!query&&mode==='all'&&!matches.length&&gov&&<small>{tr('No directory listings within 30 km. Search across India.')}</small>}
    <div className="directory-columns">
    <section className="local-search">
      <h3>{tr('Search directory')} ({visible.length})</h3>
      <div className="directory-search">
        <input type="search" value={query} onChange={e=>setQuery(e.target.value)}
          aria-label={tr('Search by city, state or address')} placeholder={tr('Search by city, state or address')}/>
        <select aria-label={tr('Directory sources')} value={mode} onChange={e=>setMode(e.target.value)}>
          <option value="all">{tr('All listings')}</option>
          <option value="government">{tr('Government shelter lists')}</option>
          <option value="osm">OpenStreetMap</option>
          <option value="map">{tr('Map locations')}</option>
          <option value="campus">{tr('Hospital campuses')}</option>
          <option value="address">{tr('Address only')}</option>
        </select>
        <label><input type="checkbox" checked={nationwide} onChange={e=>{
          setNationwide(e.target.checked)
          if(e.target.checked)mapRef.current?.fitBounds([[6,68],[38,98]],{animate:false})
          if(!e.target.checked)mapRef.current?.setView([area.lat,area.lng],12)
        }}/> {tr('All India')}</label>
      </div>
      {!nationwide&&<small>{tr('Distance from city centre')} · {area.name}. {tr('Locations without coordinates appear in the list only.')}</small>}
      <div className="directory-results">
        {!visible.length&&<p>{tr('No matching results')}</p>}
        {visible.slice(0,limit).map(p=><article className="directory-entry" key={p.id}>
          <b dir="auto">{p.name||p.address}</b>
          {p.address&&p.name&&<span dir="auto">{p.address}</span>}
          <small>{[p.institution?tr('Institutional care'):tr(titles[p.kind]),p.category,p.city,p.state,p.scheme].filter(Boolean).join(' · ')}</small>
          {p.km!==null?<button type="button" onClick={()=>focus(p.id)}>
            <MapPin size={16}/>{tr('Show on map')} · {p.km.toFixed(1)} km
          </button>:p.campus?<><small>{tr('Campus only. Confirm the shelter entrance with hospital staff.')}</small>
            <button type="button" onClick={()=>showCampus(p.campus!)}><Building2 size={16}/>{tr('Show campus')} · {p.campus.name}</button></>:<small><BookOpen size={15}/> {tr('Address only')}</small>}
          <Sources place={p} gov={gov}/>
          {p.kind!=='ngo'&&<Referral place={p} area={area} entry={entrances.rows.find(e=>e.site===p.id)}
            refresh={entrances.refresh} locate={()=>{
              const e=entrances.rows.find(e=>e.site===p.id)
              if(e&&mapRef.current){
                mapRef.current.setView([e.lat,e.lng],18)
                mapRef.current.getContainer().scrollIntoView({block:'center'})
              }
            }}/>}
        </article>)}
        {limit<visible.length&&<button type="button" onClick={()=>setLimit(n=>n+30)}>{tr('More results')}</button>}
      </div>
    </section>
    {gov&&<ReportTotals key={String(nationwide)} gov={gov} area={area} nationwide={nationwide}/>}
    </div>
    {gov&&<small className="attribution">{tr('Directory sources')} · <a href={gov.sources.nulm}>DAY-NULM</a>, <a href={gov.sources.dusib}>DUSIB</a> (<a href={gov.sources.map}>{tr('Map data')}</a>), <a href={gov.sources.gcc}>Greater Chennai Corporation</a> · {gov.date}</small>}
    <small><a href={data.license}>© {tr('OpenStreetMap contributors')} · ODbL</a> · {data.timestamp.slice(0,10)}</small>
  </div>
  return {markers,list,mapRef}
}

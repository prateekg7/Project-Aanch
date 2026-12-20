import {createPortal} from 'react-dom'
import {tr} from '../i18n'
import {useDirectory} from './Directory'
import {conditions,label} from '../types'
import {useEffect,useRef,useState} from 'react'
import L from 'leaflet'
import {MapContainer, TileLayer, Polyline, Circle, Marker, Popup, useMap, useMapEvents} from 'react-leaflet'
import {Layers, LocateFixed, MapPinned, Minus, Plus, Radar} from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import type {Area,Cell,Hub,StationRing,Zone} from '../types'
export const severity=(n:number)=>n>=85?'high':n>=45?'elevated':'low'
const symbol=(type:string,text:string)=>L.divIcon({className:'map-symbol',html:`<span class="marker ${type}">${text}</span>`,iconSize:[28,28],iconAnchor:[14,14]})
function Controls({positions,area,hindi}:{hindi:boolean,positions:[number,number][],area:Area}){
  const map=useMap()
  const controls=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(controls.current)L.DomEvent.disableClickPropagation(controls.current)},[])
  const key=JSON.stringify(positions)
  function reset(){if(positions.length>1)map.fitBounds(L.latLngBounds(positions),{padding:[35,35],maxZoom:13,animate:false});else map.setView([area.lat,area.lng],12,{animate:false})}
  useEffect(()=>{reset()},[key,area.id])
  return <div ref={controls} className="map-controls"><button title={hindi?"बड़ा करें":tr("Zoom in")} onClick={()=>map.zoomIn()}><Plus size={16}/></button><button title={hindi?"छोटा करें":tr("Zoom out")} onClick={()=>map.zoomOut()}><Minus size={16}/></button><button title={hindi?"पूरा क्षेत्र देखें":tr("Fit operating area")} onClick={reset}><LocateFixed size={16}/></button></div>
}
function FocusPin({pin}:{pin:[number,number]}) {
  const map=useMap()
  useEffect(()=>{if(!map.getBounds().contains(pin))map.panTo(pin,{animate:false})},[map,pin])
  return <Marker position={pin} icon={symbol('high','+')}/>
}
function ClickPin({onPin}:{onPin:(lat:number,lng:number)=>void}){useMapEvents({click:e=>onPin(e.latlng.lat,e.latlng.lng)});return null}
const tileUrl = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const tileAttribution = import.meta.env.VITE_MAP_TILE_ATTRIBUTION
  || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'

function Tiles({hindi}:{hindi:boolean}){
  const [failed,setFailed] = useState(false)
  return <>
    <TileLayer url={tileUrl} attribution={tileAttribution}
      eventHandlers={{tileerror:()=>setFailed(true),loading:()=>setFailed(false)}}/>
    {failed&&<div className="tile-note">{hindi?"नक्शे के कुछ हिस्से उपलब्ध नहीं हैं":tr("Some street tiles are unavailable")}</div>}
  </>
}

export default function HazardMap({directoryHost,area,hindi=false,route=false,zones=[],hubs=[],cells=[],stations=[],replayFog,onPin,pin,selectedZone,onSelectZone}:{directoryHost?:HTMLDivElement|null,area:Area,hindi?:boolean,route?:boolean,zones?:Zone[],hubs?:Hub[],cells?:Cell[],stations?:StationRing[],replayFog?:{visibility:number|null,blocked:boolean,label:string}|null,onPin?:(lat:number,lng:number)=>void,pin?:[number,number],selectedZone?:string,onSelectZone?:(id:string)=>void}){
  const directory=useDirectory(area,route)
  const [showHubs,setShowHubs]=useState(true)
  const [showRings,setShowRings]=useState(true)
  const markers = useRef<Record<string,L.Marker>>({})
  useEffect(() => {
    if (selectedZone) markers.current[selectedZone]?.openPopup()
  }, [selectedZone])

  const positions:[number,number][]=[...zones,...hubs,...cells].map(z=>[z.lat,z.lng])
  return <section className="panel map-panel"><div className="section-head"><div><h2>{route?tr("Route map"):onPin?(hindi?'सूचना का स्थान':tr("Report location")):tr("Relief map")}</h2></div>{!onPin&&!route&&<div className="button-line">{stations.length>0&&<button className={'small '+(showRings?'selected':'')} onClick={()=>setShowRings(!showRings)} aria-pressed={showRings}><Radar size={15}/> {tr("Confidence rings")}</button>}<button className={'small '+(showHubs?'selected':'')} onClick={()=>setShowHubs(!showHubs)} aria-pressed={showHubs}><Layers size={15}/> {tr("Verified hubs")}</button></div>}</div>
  <div className="map-stage">{replayFog&&<div className={'replay-map-pill '+(replayFog.blocked?'blocked':'')} role="status">{replayFog.label} · {replayFog.visibility==null?tr("Visibility unavailable"):replayFog.visibility+' m'}</div>}
  <MapContainer ref={directory.mapRef} center={[area.lat,area.lng]} zoom={12} zoomControl={false} scrollWheelZoom={false}><Tiles hindi={hindi}/><Controls hindi={hindi} positions={positions} area={area}/>
  {!route&&directory.markers}
  {!route&&showRings&&stations.map(st=>{
    const ratio=st.confidence_pct/100
    const color=st.confidence_pct>=65?'#1f9d8b':st.confidence_pct>=35?'#d99b26':'#8d96a6'
    return <Circle key={`${st.lat}-${st.lng}-${st.observed_at}`} center={[st.lat,st.lng]} radius={st.radius_m}
      pathOptions={{color,weight:st.confidence_pct<40?2:1.5,dashArray:st.confidence_pct<40?'6 6':undefined,fillColor:color,fillOpacity:Math.max(0.06,Math.min(0.24,ratio*0.26))}}>
      <Popup><b>{st.name}</b><br/>{st.provider} · {st.distance_km} km<br/>{tr("Confidence")} {st.confidence_pct}% · {st.age_min} min<br/>{st.pm25!=null?`PM2.5 ${st.pm25} µg/m³ · `:''}{tr("AQI estimate")} {st.aqi}</Popup>
    </Circle>
  })}
  {route && hubs.length>0 && zones.length>0 && <Polyline positions={[...hubs,...zones].map(point=>[point.lat,point.lng] as [number,number])} pathOptions={{color:'#a61c3b',weight:4,dashArray:'7 6'}}/>}
  {zones.map((z,i)=><Marker key={z.id} ref={marker=>{if(marker) markers.current[z.id]=marker;else delete markers.current[z.id]}} eventHandlers={{click:()=>onSelectZone?.(z.id)}} position={[z.lat,z.lng]} icon={symbol(severity(z.urgency_score),String(i+1))}><Popup><b>{z.name}</b><br/>{tr("Urgency")} {z.urgency_score}<br/>{conditions(z)}</Popup></Marker>)}
  {showHubs&&hubs.map(h=><Marker key={h.id} position={[h.lat,h.lng]} icon={symbol('hub','H')}><Popup><b>{h.name}</b><br/>{h.available_qty} {tr("kits available")}</Popup></Marker>)}
  {cells.map(c=><Marker key={c.id} position={[c.lat,c.lng]} icon={symbol('cell','P')}><Popup>{c.count} {tr("reports ·")} {label(c.status)}</Popup></Marker>)}
  {onPin&&<ClickPin onPin={onPin}/>} {pin&&<FocusPin pin={pin}/>}</MapContainer></div>
  <div className="legend">{route?<><MapPinned size={15}/>{tr("H marks pickup. Dashed lines show stop order, not road directions.")}</>:onPin?<><MapPinned size={15}/> {hindi?'जगह चुनने के लिए नक्शे पर टैप करें।':tr("Tap the map to place your report.")}</>:<><span><i className="dot high"/>{tr("High urgency")}</span><span><i className="dot elevated"/>{tr("Elevated")}</span><span><i className="dot low"/>{tr("Low")}</span><span><i className="dot hub"/>{tr('Verified hubs')}</span>{stations.length>0&&<span><i className="dot ring"/>{tr("Monitor confidence halo")}</span>}</>}</div>
  {!route&&(directoryHost?createPortal(directory.list,directoryHost):directory.list)}
  </section>
}

import {tr} from '../i18n'
import {useEffect,useState} from 'react'
import {ChevronDown,CloudSun} from 'lucide-react'
import type {Client} from '../types'

type Hour={time:number,visibility?:number,temperature_2m?:number,apparent_temperature?:number,pm2_5?:number}
type Station={station_id:number,name:string,provider:string,pm25:number,observed_at:number,distance_km:number}
type Outlook={stations?:Station[],hours:Hour[],threshold_m:number,weather_at:number|null,air_at:number|null}
const clock=(t:number)=>new Date(t*1000).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false})
const stamp=(t:number|null)=>t?new Date(t*1000).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})+' IST':tr("unavailable")

function readings(h?:Hour){
  return [h?.temperature_2m!=null?h.temperature_2m+'°C':tr("Temperature unavailable"),
    h?.visibility!=null?h.visibility.toLocaleString('en-IN')+' '+tr("m visibility"):tr("Visibility unavailable"),
    h?.pm2_5!=null?'PM2.5 '+h.pm2_5+' µg/m³':tr("PM2.5 unavailable")].join(' · ')
}

export default function CityForecast({api,city}:{api:Client,city:string}){
  const [data,setData]=useState<Outlook>()
  const [selected,select]=useState(0)
  const [error,setError]=useState(false)
  useEffect(()=>{
    let active=true
    async function load(){
      try{
        const {conditions}=await api<{conditions:Outlook}>('/areas')
        if(active){setData(conditions);setError(false)}
      }catch{if(active){setData(undefined);setError(true)}}
    }
    load()
    const id=setInterval(load,60000)
    return ()=>{active=false;clearInterval(id)}
  },[api])
  const stations=data?.stations??[]
  const hours=data?.hours||[]
  const focus=hours.find(h=>h.time===selected)||hours[0]
  const max=Math.max(1,...hours.map(h=>h.visibility??0))
  const dip=hours.find(h=>h.visibility!=null&&h.visibility<data!.threshold_m)
  const windows=hours.reduce<{start:number,end:number,pm?:number}[]>((groups,h)=>{
    if(h.visibility==null||h.visibility<data!.threshold_m)return groups
    const last=groups.at(-1)
    if(last?.end===h.time)last.end+=3600
    else groups.push({start:h.time,end:h.time+3600,pm:h.pm2_5})
    return groups
  },[])
  return <details className="city-weather">
    <summary><CloudSun aria-hidden/><b>{city} {tr("forecast")} <small>· Open-Meteo / CAMS</small></b>
      <span>{error?tr("Forecast connection lost"):data?readings(hours[0]):tr("Fetching city conditions…")}</span>
      {!!stations.length&&<span className="station-count">OpenAQ · {stations.length} {tr("nearby stations")}</span>}
      <strong>{tr("Hourly outlook")} <ChevronDown size={18}/></strong>
    </summary>
    {focus&&<>
      {!!windows.length&&<p>{tr("Forecast windows above the visibility threshold")} · {windows.map(w=>clock(w.start)+'–'+clock(w.end)+(w.pm==null?'':' · PM2.5 '+Math.round(w.pm)+' µg/m³')).join(' / ')} IST</p>}
      <p aria-live="polite"><b>{clock(focus.time)} IST</b> · {readings(focus)}
        {focus.apparent_temperature!=null&&' '+tr("· Feels like")+' '+focus.apparent_temperature+'°C'}</p>
      <div className="hour-bars" aria-label={tr("Hourly visibility in metres")}>
        {hours.map(h=><button key={h.time} aria-pressed={focus.time===h.time}
          aria-label={clock(h.time)+' IST, '+readings(h)} onClick={()=>select(h.time)}>
          <i style={{height:Math.max(2,68*(h.visibility??0)/max),background:h.visibility==null?'var(--line)':h.visibility<data!.threshold_m?'var(--red)':undefined}}/>
          {clock(h.time)}
        </button>)}
      </div>
      <p>{dip?tr("Visibility below")+' '+data!.threshold_m+' '+tr("m forecast from")+' '+clock(dip.time)+' IST. ':tr("Select a time to inspect the forecast.")+' '}{tr("Check conditions along your route.")}</p>
    </>}
    {data&&<section className="city-stations">
      <h3>{tr("Nearby air monitors")}</h3>
      {!stations.length?<p>{tr("No recent station readings. City forecasts are shown separately.")}</p>:<>
        <p>{tr("Measured PM2.5 within 25 km of the city centre. Zone scores give more weight to closer, newer readings.")}</p>
        <ul>{stations.map(station=><li key={station.station_id}>
          <div><a href={'https://explore.openaq.org/locations/'+station.station_id} target="_blank" rel="noreferrer">{station.name}</a>
            <small>{station.provider} · OpenAQ · {station.distance_km} km</small></div>
          <div><b>{station.pm25} µg/m³</b>
            <small>{stamp(station.observed_at)} · {Math.max(0,Math.floor((Date.now()/1000-station.observed_at)/60))} min</small></div>
        </li>)}</ul>
      </>}
    </section>}
    <small>{tr("City-centre model estimates · Weather fetched")} {stamp(data?.weather_at??null)} {tr("· Air fetched")} {stamp(data?.air_at??null)}.
      {' '}{tr("Data from")} <a href="https://open-meteo.com/">Open-Meteo</a> {tr("and")} <a href="https://atmosphere.copernicus.eu/">CAMS (Copernicus Atmosphere Monitoring Service, CAMS ENSEMBLE)</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. PM2.5 is a concentration, not an official AQI.</small>
  </details>
}

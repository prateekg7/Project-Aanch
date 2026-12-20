import {tr} from '../i18n'
import {conditions} from '../types'
import {useState} from 'react'
import HelpActions from './HelpActions'
import PriorityComparison from './PriorityComparison'
import SpotlightCard from './SpotlightCard'
import {ArrowUpRight,CloudFog,FlaskConical,MapPin} from 'lucide-react'
import city from '../art/city.svg'
import {label,type State,type Zone} from '../types'
import {secondsLeft,useClock} from './forms'

const need=(z:Zone)=>Math.max(0,z.needed_kits-z.covered_kits-z.allocated_kits)

export default function ReliefBrief({zones,state,onLocate,onScenarios}:{
  zones:Zone[]
  state:State
  onLocate:(id:string)=>void
  onScenarios?:()=>void
}){
  const {area,hubs,cells,settings}=state
  const [hovered,setHovered]=useState('')
  const highlight=zones.find(z=>z.id===hovered)
  const now=useClock()
  const cutoff=settings.cutoff_at-now
  const restricted=settings.visibility_m==null||settings.visibility_m<settings.threshold_m||cutoff<=0
  const held=settings.visibility_m==null||restricted&&settings.policy==='HOLD'
  const total=zones.reduce((n,z)=>n+z.needed_kits,0)
  const covered=zones.reduce((n,z)=>n+Math.min(z.covered_kits,z.needed_kits),0)
  const missing=zones.reduce((n,z)=>n+need(z),0)
  const committed=total-covered-missing
  const maximum=Math.max(1,...zones.map(need))
  const pct=(n:number)=>100*n/Math.max(total,1)+'%'
  const outstanding=zones.filter(need)
  const first=outstanding[0]
  const waiting=cells.filter(c=>c.status==='WATCHLIST').length
  return <>
    <section className="night" aria-label={tr("Relief priorities for")+' '+area.name}>
      <div className="decision">
        <strong className={restricted?'warning':'status'}><CloudFog/>
          {!hubs.length?tr("Awaiting a collection hub"):held?tr("Dispatch on hold"):restricted?tr("Dispatch with caution"):tr("Dispatch is open")}
        </strong>
        <h2 className={area.name.length>13?'long-city':undefined}>{area.name} {tr("tonight")}</h2>
        <p className="purpose">{!total?tr("Spot someone sleeping outdoors? Share the location and a headcount so a coordinator can follow up."):held?tr("New claims and pickups are paused. You can still report a cold spot."):first?tr("Help get blankets and warm clothing to people sleeping outdoors before the fog sets in."):tr("No unallocated requests right now. Help us find anyone we missed.")}</p>
        {!hubs.length&&<p><a href="#hubs">{tr("Register a collection hub")}</a></p>}
        <a className="find-shelters" href="#directory"><MapPin size={18}/>{tr('See nearby shelters and NGOs')}</a>
        <HelpActions hasHub={!!hubs.length} pledgesOpen={!!first&&cutoff>0} held={held}/>
        {total===0?<div className="first-shift">
          <strong>{waiting?waiting+' '+tr("cold spots awaiting review"):tr("No verified cold spots yet")}</strong>
          <p>{waiting?tr("Check the reported location and headcount before assigning kits."):tr("Reports appear here after a coordinator confirms the location and number of people.")}</p>
        </div>:<><div className="shortfall"><strong>{missing}</strong> {tr("kits still")}<br/>{tr("needed")}</div>
        <div className="meter" aria-hidden="true"><i style={{width:pct(covered)}}/><i style={{width:pct(committed)}}/></div>
        <p>{covered} {tr("of")} {total} {tr("delivered ·")} {committed} {tr("committed")}</p></>}
        <p className="conditions">{settings.visibility_m==null?tr("Waiting for visibility data"):settings.visibility_m+' '+tr("m visibility ·")+' '+(cutoff>0?secondsLeft(cutoff)+' '+tr("to cutoff"):tr("Cutoff reached"))}</p>
        {restricted&&!held&&<p role="status">{tr("Claims and pickups remain available with a fog warning.")}</p>}
        <div className="brief-actions">
          {!!zones.length&&<button className="dispatch-review" onClick={()=>onLocate(first?.id||'')}>{tr("Review dispatch")} <ArrowUpRight size={19}/></button>}
          <a href="#fog-policy">{tr("Fog policy ·")} {label(settings.policy)}</a>
        </div>
        <div className="brief-actions">
          <a href="#reports">{waiting?waiting+' '+tr("awaiting verification"):tr("Citizen reports")}</a>
          {onScenarios&&<button onClick={onScenarios}><FlaskConical size={17}/>{cutoff<=0?tr("Next shift & scenarios"):tr("Try a scenario")}</button>}
        </div>
      </div>
      <div className="town">
        <img src={city} alt=""/>
        {outstanding.slice(0,3).map((z,i)=>
          <button key={z.id} onMouseEnter={()=>setHovered(z.id)} onMouseLeave={()=>setHovered('')}
            onFocus={()=>setHovered(z.id)} onBlur={()=>setHovered('')} className={'town-pin zone-'+i} onClick={()=>onLocate(z.id)}>
            <span>{z.name}</span><MapPin fill="currentColor"/>
          </button>
        )}
        {hubs[0]&&<a href="#hubs" title={hubs[0].name} className="town-pin depot"><span>{hubs[0].name}</span><MapPin fill="currentColor"/></a>}
        <small className="pin-caption" key={hovered}>{highlight?
          highlight.name+' · '+need(highlight)+' '+tr("kits needed ·")+' '+conditions(highlight):
          hubs.length||outstanding.length?tr("Illustration · Select a pin for details"):tr("City illustration")}</small>
      </div>
    </section>
    <SpotlightCard label="Dispatch priorities">
      <div>
        <h2><MapPin size={18}/>{first?tr("Highest priority"):zones.length?tr("All current needs allocated"):tr("No verified requests yet")}</h2>
        {first&&<><h3>{first.name}</h3>
          <p>{need(first)} {tr("kits needed ·")} {label(first.exposure_type)} · {conditions(first)}</p>
          <div className="priority-actions">
            <button className="small" onClick={()=>onLocate(first.id)}>{tr("Locate stop")} <ArrowUpRight size={16}/></button>
            <PriorityComparison first={first} zones={zones}/>
          </div></>}
      </div>
      <div className="zone-bars">
        <h2>{zones.length?tr("Kits still needed by zone"):tr("Citizen reports")}</h2>
        {!zones.length&&<a href="#reports">{waiting?waiting+' '+tr("awaiting review"):tr("Review cold spots reported in")+' '+area.name} ↓</a>}
        {zones.map(z=><button key={z.id} onClick={()=>onLocate(z.id)} aria-label={z.name+', '+need(z)+' '+tr("kits short. Locate on map")}>
          {z.name}<span><i style={{width:100*need(z)/maximum+'%'}}/></span><b>{need(z)}</b>
        </button>)}
      </div>
    </SpotlightCard>
  </>
}

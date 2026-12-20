import {useEffect,useMemo,useState} from 'react'
import {CloudFog,Pause,Play,RotateCcw,ShieldAlert} from 'lucide-react'
import {tr} from '../i18n'
import type {ForecastHour,State} from '../types'

type Props={
  state:State
  sample:boolean
  onHourChange?:(hour:{time:number,visibility:number|null,temp_c:number|null,policy:'HOLD'|'WARN',blocked:boolean,label:string}|null)=>void
}

function simulatedWave(state:State):ForecastHour[]{
  const base=Math.floor(Date.now()/3600000)*3600
  const startVis=state.settings.visibility_m??800
  const startTemp=state.zones[0]?.temp_c??7
  const profile=[1.0,0.82,0.58,0.36,0.18,0.06,0.04,0.08,0.22,0.48,0.78,0.95]
  return profile.map((factor,i)=>({
    time:base+i*3600,
    visibility:Math.max(20,Math.round(startVis*factor)),
    temperature_2m:Math.round((startTemp-Math.sin((i/11)*Math.PI)*3.5)*10)/10,
    pm2_5:Math.round(145+(1-factor)*180),
  }))
}

const clock=(t:number)=>new Date(t*1000).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false})

export default function NightReplay({state,sample,onHourChange}:Props){
  const liveHours=state.forecast_hours??[]
  const usingSimulated=sample
  const hours=useMemo(()=>usingSimulated?simulatedWave(state):liveHours.slice(0,12),[usingSimulated,liveHours,state.settings.visibility_m,state.zones])
  const [index,setIndex]=useState(0)
  const [playing,setPlaying]=useState(false)
  const [comparePolicy,setComparePolicy]=useState<'HOLD'|'WARN'>(state.settings.policy)
  const [active,setActive]=useState(false)

  const threshold=state.settings.threshold_m
  const safeIdx=Math.min(index,Math.max(0,hours.length-1))
  const current=hours[safeIdx]
  const unknown=current?.visibility==null
  const vis=current?.visibility??0
  const below=vis<threshold
  const blocked=unknown||(below&&comparePolicy==='HOLD')
  const warned=!unknown&&below&&comparePolicy==='WARN'

  useEffect(()=>{
    if(!active)setComparePolicy(state.settings.policy)
  },[active,state.settings.policy])

  useEffect(()=>{
    if(!playing)return
    const timer=window.setInterval(()=>{
      setIndex(i=>{
        if(i+1>=hours.length){
          setPlaying(false)
          return i
        }
        return i+1
      })
    },950)
    return ()=>clearInterval(timer)
  },[playing,hours.length])

  useEffect(()=>{
    if(!active||!current){
      onHourChange?.(null)
      return
    }
    onHourChange?.({
      time:current.time,
      visibility:unknown?null:vis,
      temp_c:current.temperature_2m??null,
      policy:comparePolicy,
      blocked,
      label:clock(current.time)+' IST',
    })
  },[active,current,unknown,vis,comparePolicy,blocked,onHourChange])

  const maxVis=Math.max(100,threshold*2,...hours.map(h=>h.visibility??0))
  const firstDip=hours.findIndex(h=>(h.visibility??Infinity)<threshold)
  const holdOpenHours=hours.filter(h=>(h.visibility??0)>=threshold).length
  const knownHours=hours.filter(h=>h.visibility!=null).length
  const riskHours=knownHours-holdOpenHours
  const workflowStep=firstDip<0?-1:Math.min(3,safeIdx-firstDip)
  const stages=[
    tr("Pledge released"),
    tr("Check standby"),
    tr("Check hub stock"),
    tr("Dispatch alert published"),
  ]

  if(!hours.length)return <p>{tr("Forecast unavailable. Replay paused.")}</p>
  return <section className="panel night-replay" aria-label={tr("Night fog replay")}>
    <div className="section-head">
      <div>
        <h2><CloudFog size={19}/> {tr("Night fog replay")}</h2>
        <small>{usingSimulated?tr("Simulated night replay"):tr("Forecast replay")} · {tr("12-hour outlook")}</small>
      </div>
      <div className="button-line">
        <button type="button" className={'small '+(comparePolicy==='HOLD'?'chosen':'')} aria-pressed={comparePolicy==='HOLD'} onClick={()=>{setComparePolicy('HOLD');setActive(true)}}>HOLD</button>
        <button type="button" className={'small '+(comparePolicy==='WARN'?'chosen':'')} aria-pressed={comparePolicy==='WARN'} onClick={()=>{setComparePolicy('WARN');setActive(true)}}>WARN</button>
      </div>
    </div>
    <div className="panel-body">
      <div className="replay-controls">
        <button type="button" className="small primary" onClick={()=>{
          setActive(true)
          if(playing)setPlaying(false)
          else{
            if(safeIdx>=hours.length-1)setIndex(0)
            setPlaying(true)
          }
        }}>{playing?<Pause size={16}/>:<Play size={16}/>} {playing?tr("Pause"):tr("Play replay")}</button>
        <input type="range" min={0} max={hours.length-1} value={safeIdx} aria-label={tr("Scrub replay hour")}
          onChange={e=>{setActive(true);setPlaying(false);setIndex(Number(e.target.value))}}/>
        <button type="button" className="small" onClick={()=>{setPlaying(false);setActive(false);setIndex(0);setComparePolicy(state.settings.policy)}}>
          <RotateCcw size={15}/> {tr("Reset")}
        </button>
      </div>

      <div className="replay-bars">
        {hours.map((h,i)=>{
          const hv=h.visibility??0
          const isLow=hv<threshold
          return <button type="button" key={h.time} className={i===safeIdx?'current':''}
            onClick={()=>{setActive(true);setPlaying(false);setIndex(i)}}
            style={{height:Math.max(10,Math.round((hv/maxVis)*64))+'px',background:h.visibility==null?'var(--line)':isLow?'var(--red)':'var(--accent)'}}
            aria-pressed={i===safeIdx} title={clock(h.time)+' IST · '+(h.visibility==null?tr('Visibility unavailable'):hv+' m')}/>
        })}
      </div>

      <div className="replay-readout" aria-live="polite">
        <strong>{clock(current.time)} IST</strong>
        <span>{unknown?tr("Visibility unavailable"):vis.toLocaleString('en-IN')+' '+tr("m visibility")}</span>
        <span>{current.temperature_2m!=null?current.temperature_2m+'°C':'—'}</span>
        <span>{current.pm2_5!=null?'PM2.5 '+Math.round(current.pm2_5)+' µg/m³':'—'}</span>
        <span className={blocked||warned?'replay-badge warn':'replay-badge ok'}>
          {unknown?tr("Claims and pickups are paused."):blocked?tr("HOLD blocks pickups"):warned?tr("WARN allows with fog risk"):tr("Window open")}
        </span>
      </div>

      <div className="replay-policy-compare">
        <span><b>HOLD</b> · {holdOpenHours}/{hours.length} {tr("hours open")} · 0 {tr("fog-risk hours")}</span>
        <span><b>WARN</b> · {knownHours}/{hours.length} {tr("hours open")} · {riskHours} {tr("fog-risk hours")}</span>
      </div>

      {firstDip!==-1&&<div className="workflow-track replay-flow" aria-label={tr("Automated recovery sequence")}>
        <ShieldAlert size={15}/><small>{tr("Illustrative recovery only. Replay does not send alerts.")}</small>
        {stages.map((label,i)=><span key={label} data-active={active&&workflowStep>=i}>{label}</span>)}
      </div>}
    </div>
  </section>
}

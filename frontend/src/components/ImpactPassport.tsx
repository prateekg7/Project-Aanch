import {CheckCircle2,Download,Share2,ShieldCheck} from 'lucide-react'
import {tr} from '../i18n'
import {label,type Assignment,type CircleSummary} from '../types'
import {ist} from './KitJourney'

function passportText(a:Assignment){
  const r=a.receipt!
  const lines=[
    'Project Aanch · '+tr("Impact passport"),
    `${tr("Kit reference ·")} #${a.kit.id.slice(-8).toUpperCase()} · ₹${a.kit.cost_inr}`,
    `${label(r.exposure_type||a.kit.exposure_type)}${r.delivered_at?' · '+ist(r.delivered_at):''}`,
    r.minutes_before_cutoff!=null?`${Math.abs(r.minutes_before_cutoff)} min ${r.minutes_before_cutoff>=0?tr("before cutoff"):tr("after cutoff")}`:'',
    r.verified_pins?tr("Verified by hub and field PIN"):tr("PIN verification unavailable"),
    r.receipt_hash?`${tr("Receipt reference")} · ${r.receipt_hash}`:'',
    tr("This passport excludes names, photos and exact addresses."),
  ]
  return lines.filter(Boolean).join('\n')
}

export function ImpactPassport({assignment}:{assignment:Assignment}){
  const r=assignment.receipt
  if(!r)return null
  const text=passportText(assignment)
  function download(){
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
    link.download=`warmth-passport-${assignment.kit.id.slice(-8)}.txt`
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),10000)
  }
  return <section id="receipt" className="impact-passport" aria-label={tr("Impact passport")}>
    <div className="passport-head">
      <CheckCircle2 size={20}/>
      <div>
        <strong>{tr("Warmth receipt")} · {tr("Impact passport")}</strong>
        <small>#{assignment.kit.id.slice(-8).toUpperCase()} · ₹{assignment.kit.cost_inr}</small>
      </div>
    </div>
    <p>{r.message}</p>
    <dl className="passport-meta">
      <div><dt>{tr("Exposure")}</dt><dd>{label(r.exposure_type||assignment.kit.exposure_type)}</dd></div>
      {r.minutes_before_cutoff!=null&&<div><dt>{tr("Fog window")}</dt><dd>{Math.abs(r.minutes_before_cutoff)} min {r.minutes_before_cutoff>=0?tr("before cutoff"):tr("after cutoff")}</dd></div>}
      <div><dt>{tr("Verification")}</dt><dd>{r.verified_pins?tr("Hub and field PIN"):tr("PIN verification unavailable")}</dd></div>
      {r.receipt_hash&&<div><dt>{tr("Receipt hash")}</dt><dd><code dir="ltr">{r.receipt_hash}</code></dd></div>}
    </dl>
    <div className="button-line">
      <button type="button" className="small" onClick={download}><Download size={16}/>{tr("Download passport")}</button>
      {typeof navigator.share==='function'&&<button type="button" className="small" onClick={()=>{navigator.share({text}).catch(()=>{})}}><Share2 size={16}/>{tr("Share impact card")}</button>}
    </div>
    <small><ShieldCheck size={14}/> {tr("This passport excludes names, photos and exact addresses.")}</small>
  </section>
}

export function CircleImpactCard({summary}:{summary:CircleSummary|null}){
  if(!summary||summary.total<1)return null
  const openPct=summary.delivered>0?Math.round((summary.open_air/summary.delivered)*100):0
  return <section className="panel circle-impact" aria-label={tr("Giving circle impact")}>
    <div className="section-head">
      <h2>{tr("Giving circle impact")}</h2>
      <span className="tag">{summary.circle_id}</span>
    </div>
    <div className="circle-stats">
      <div><strong>{summary.delivered}/{summary.total}</strong><span>{tr("Kits delivered")}</span></div>
      <div><strong>{openPct}%</strong><span>{tr("Open-air kits")}</span></div>
      <div><strong>{summary.before_cutoff}</strong><span>{tr("Before cutoff")}</span></div>
      <div><strong>{summary.avg_minutes!=null?`${summary.avg_minutes}m`:'—'}</strong><span>{tr("Avg cutoff margin")}</span></div>
    </div>
  </section>
}

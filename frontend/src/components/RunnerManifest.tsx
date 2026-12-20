import {tr} from '../i18n'
import {useRef,useState} from 'react'
import {ClipboardCheck,Printer,X} from 'lucide-react'
import type {Lease} from '../types'

export default function RunnerManifest({lease,hub}:{lease:Lease,hub:string}){
  const dialog=useRef<HTMLDialogElement>(null)
  const key='pickup-check:'+lease.id
  const [checked,setChecked]=useState<string[]>(()=>{
    try{
      const saved=JSON.parse(sessionStorage.getItem(key)||'[]')
      return Array.isArray(saved)?saved.filter(id=>lease.kit_ids?.includes(id)):[]
    }catch{return []}
  })
  function toggle(id:string){
    const next=checked.includes(id)?checked.filter(x=>x!==id):[...checked,id]
    setChecked(next)
    try{sessionStorage.setItem(key,JSON.stringify(next))}catch{/* Keep checks in memory. */}
  }
  const stops=lease.stops??[]
  const pending=stops.filter(s=>!s.delivered_at).flatMap(s=>s.kit_ids)
  const count=pending.filter(id=>checked.includes(id)).length
  return <>
    <button className="small manifest-trigger" onClick={()=>dialog.current?.showModal()}>
      <ClipboardCheck size={22}/>{tr("Check bundles ·")} {count}/{pending.length}
    </button>
    <dialog className="scenario-dialog manifest" ref={dialog} aria-labelledby="manifest-title">
      <div className="section-head">
        <h2 id="manifest-title">{tr("Bundle checklist")}</h2>
        <button aria-label={tr("Close checklist")} onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <strong>{hub} · {pending.length} {tr("kits remaining")}</strong>
      <p>{tr("Match each label and its contents. These checks stay in this tab. Confirm pickup and delivery on the route.")}</p>
      {stops.map((stop,index)=><fieldset key={stop.zone_id}>
        <legend>{index+1}. {stop.name} · {stop.delivered_at?tr("Delivered"):stop.quantity+' '+tr('kits')}</legend>
        {!stop.delivered_at&&stop.kit_ids.map(id=><label key={id}>
          <input type="checkbox" checked={checked.includes(id)} onChange={()=>toggle(id)}/>
          <strong>#{id.slice(-8).toUpperCase()}</strong>
          <span>{lease.contents?.[id]?.map(tr).join(' · ')||tr("Check contents at the hub")}</span>
        </label>)}
      </fieldset>)}
      <div className="button-line">
        <button className="primary" onClick={()=>dialog.current?.close()}>{tr("Back to route")}</button>
        <button className="small" onClick={()=>window.print()}><Printer size={18}/>{tr("Print list")}</button>
      </div>
    </dialog>
  </>
}

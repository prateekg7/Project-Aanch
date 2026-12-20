import {tr} from '../i18n'
import {FieldScene} from './FieldScenes'
import {useRef,useState} from 'react'
import type {Client,Hub} from '../types'
import {useAction} from './forms'

export default function HubEditor({api,refresh,hub}:{api:Client,refresh:()=>void,hub?:Hub}){
  const a=useAction()
  const [quantity,setQuantity]=useState('')
  const version=useRef(hub?.version)
  return <details className="hub-editor" onToggle={e=>{if(e.currentTarget.open){version.current=hub?.version;setQuantity(String(hub?.available_qty??""))}}}>
    <summary>{hub?tr("Update count"):tr("Register a collection hub")}</summary>
    <form onSubmit={e=>{
      e.preventDefault()
      const form=e.currentTarget, fields=new FormData(form)
      const payload=hub?{action:'count_stock',hub_id:hub.id,version:version.current}:
        {action:'register_hub',name:fields.get('name'),lat:Number(fields.get('lat')),lng:Number(fields.get('lng')),verified:fields.has('verified')}
      a.run(async()=>{
        const result=await api<{hub:Hub}>('/settings',{...payload,available_qty:Number(fields.get('qty'))})
        version.current=result.hub.version
        form.reset()
        setQuantity(hub?String(result.hub.available_qty):"")
        refresh()
        return tr("Inventory saved for")+' '+result.hub.name
      })
    }}>
      {!hub&&<>
        <label>{tr("Hub name and public address")}<input required name="name" minLength={5} maxLength={150}/></label>
        <div className="fields">
          <label>{tr("Latitude")}<input required name="lat" type="number" step="any" min="-90" max="90"/></label>
          <label>{tr("Longitude")}<input required name="lng" type="number" step="any" min="-180" max="180"/></label>
        </div>
        <label><input required type="checkbox" name="verified"/> {tr("I confirmed the operator’s permission, pickup location and stock.")}</label>
      </>}
      <label>{tr("Available kits, excluding reservations")}<input required type="number" name="qty" value={quantity} onChange={e=>setQuantity(e.target.value)} min="0" max="100000"/></label>
      <FieldScene scene="hub" count={Number(quantity)}/>
      <div className="hub-adjust">
        <output>{tr("Kits in stock")} · {quantity||'—'}</output>
        {[-5,-1,1,5].map(n=><button className="small" type="button" key={n}
          disabled={a.busy||Number(quantity)+n<0||Number(quantity)+n>100000}
          onClick={()=>setQuantity(String(Number(quantity)+n))}>{n>0?'+':''}{n}</button>)}
      </div>
      <button className="primary" disabled={a.busy}>{tr("Save inventory")}</button>
      {a.feedback}
    </form>
  </details>
}

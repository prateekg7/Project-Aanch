import {useState} from 'react'
import {tr} from '../i18n'
import {useAction} from './forms'
import type {Client} from '../types'

export type Circle={code:string,budget:number,owner:boolean,name:string,wish:string,members:string[],skip:string[],revision:number,recipient:{name:string,wish:string}|null}

export function Exchange({api,circles,update}:{api:Client,circles:Circle[],update:(c:Circle[])=>void}){
  const [join,setJoin]=useState(false)
  const a=useAction()
  function send(action:string,body:object){
    a.run(async()=>{
      const r=await api<{circles:Circle[]}>('/santa/exchange',{action,...body})
      update(r.circles)
      return tr("Updated")
    })
  }
  return <section className="field-spread">
    <div><h2>{tr("Secret Santa with friends")}</h2>
      <p>{tr("Use nicknames. Share the invitation code privately with friends in the same selected city. Gifts are separate from relief kits.")}</p>
      <div className="button-line">
        <button className="small" aria-pressed={!join} onClick={()=>setJoin(false)}>{tr("Create a circle")}</button>
        <button className="small" aria-pressed={join} onClick={()=>setJoin(true)}>{tr("Join with code")}</button>
      </div>
      <form onSubmit={e=>{
        e.preventDefault()
        const f=new FormData(e.currentTarget)
        send(join?'join':'create',{name:f.get('name'),code:String(f.get('code')).trim(),budget:Number(f.get('budget'))})
      }}>
        <label>{tr("Nickname")}<input name="name" maxLength={30} required/></label>
        {join?<label>{tr("Invitation code")}<input name="code" required/></label>:<label>{tr("Budget cap")} ₹<input type="number" name="budget" defaultValue={500} min={1} max={100000} required/></label>}
        <button disabled={a.busy} className="primary">{join?tr("Join circle"):tr("Create invitation")}</button>
      </form>{a.feedback}
    </div>
    <div>{circles.map(c=>{
      const id={code:c.code,revision:c.revision}
      return <article key={c.code+c.revision}>
        <h3>{c.name} · ₹{c.budget}</h3>
        <p>{tr("Invitation code")} · <code>{c.code}</code></p>
        {c.recipient?<><p>{tr("Your recipient")} · <strong>{c.recipient.name}</strong></p><p>{c.recipient.wish}</p></>:
        <form onSubmit={e=>{
          e.preventDefault()
          const f=new FormData(e.currentTarget)
          send('save',{...id,wish:f.get('wish'),skip:f.getAll('skip')})
        }}>
          <label>{tr("Private wishlist for your Santa")}<input maxLength={240} name="wish" defaultValue={c.wish}/></label>
          <fieldset><legend>{tr("People to exclude in both directions")}</legend>
            {c.members.filter(m=>m!==c.name).map(m=><label className="draft" key={m}><input name="skip" type="checkbox" value={m} defaultChecked={c.skip.includes(m)}/>{m}</label>)}
          </fieldset>
          <button className="small" disabled={a.busy}>{tr("Save preferences")}</button>
          {c.owner&&<button type="button" className="primary" disabled={a.busy||c.members.length<3} onClick={()=>send('draw',id)}>{tr("Draw names")} · {c.members.length} · {tr('Minimum three')}</button>}
        </form>}
        <button className="text-button" disabled={a.busy} onClick={()=>{if(confirm(tr("Leave this circle? Assignments may change or reopen.")))send('leave',id)}}>{tr("Leave circle")}</button>
      </article>
    })}</div>
  </section>
}

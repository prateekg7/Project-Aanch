import {useEffect,useState} from 'react'
import {BadgeCheck,Clock3,HeartHandshake,ShieldCheck} from 'lucide-react'
import {tr} from '../i18n'
import type {Area,Client} from '../types'
import {auth} from '../services/api'
import {Feedback,useAction,useClock} from './forms'
import {FieldScene} from './FieldScenes'

export type Application={id:string,name:string,vehicle:string,availability:string,status:'approved'|'declined'|'revoked'|'pending',submitted:number}
type Totals={routes:number,stops:number,kits:number}
type Profile={application:Application|null,contributions:Totals}
type Duty={id:string,name:string,until:number}
type Check={id:string,runner:string,due:number,coordinator:string,contact:string}
export type Entrance={disputed?:number,id:string,site:string,name:string,landmark:string,service:string,stepFree:string,lat:number,lng:number,until:number,verified:number,second?:boolean}
export type Board=Profile & {applications:(Application&Totals)[],checks:Check[],duty:Duty|null,contacts:Duty[],checkin:Check|null,warning:boolean,suggestions:Entrance[],disputes:Entrance[]}
type Props={api:Client,refresh:()=>void,field:Board}
export const stamp=(seconds:number)=>new Date(seconds*1000).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' IST'
const vehicleName=(v:string)=>v==='HATCHBACK'?tr('Hatchback'):tr('Two-wheeler')
function status(row:Application){
  return {approved:tr('Approved'),declined:tr('Declined'),revoked:tr('Access revoked'),pending:tr('Awaiting coordinator review')}[row.status]
}
function TotalsLine({counts}:{counts:Totals}){
  return <p className="totals-line"><b>{counts.routes}</b> {tr('Completed routes')} · <b>{counts.stops}</b> {tr('Stops served')} · <b>{counts.kits}</b> {tr('Kits delivered')}</p>
}
export function VolunteerGate({area,api,signed,children}:{area:Area,api:Client,signed:boolean,children:React.ReactNode}){
  const [data,load]=useState<Profile>()
  const [error,fail]=useState('')
  const [tick,retry]=useState(0)
  const [vehicle,choose]=useState('TWO_WHEELER')
  const action=useAction()
  useEffect(()=>{
    if(!signed)return
    let active=true
    const read=()=>api<Profile>('/volunteer',{action:'status'}).then(p=>{if(active){load(p);fail('')}}).catch(e=>{if(active)fail(e.message)})
    read()
    const id=setInterval(read,20000)
    return ()=>{active=false;clearInterval(id)}
  },[api,signed,tick])
  const row=data?.application
  if(row?.status==='approved'&&!error)return <>{children}</>
  return <section className="field-spread">
    <div><FieldScene scene="runner" setting={vehicle}/>
      <h2>{tr('Volunteer in')} {area.name}</h2>
      <p>{tr('Pick up winter kits and deliver them to verified stops. A coordinator reviews each city application.')}</p>
      {data&&<TotalsLine counts={data.contributions}/>}
    </div>
    <div className="role-form">
      {!signed?<button className="primary" onClick={()=>action.run(async()=>{
        await auth!.signinRedirect({state:'volunteer'})
      })}><HeartHandshake/>{tr('Sign in to volunteer')}</button>:<>
        {row&&<p role="status"><strong>{status(row)}</strong> · {row.name} · {vehicleName(row.vehicle)} · {tr(row.availability)}</p>}
        {data&&(!row||row.status==='declined')&&<form onSubmit={e=>{
          e.preventDefault()
          const fields=new FormData(e.currentTarget)
          action.run(async()=>{load(await api<Profile>('/volunteer',{action:'apply',name:fields.get('name'),availability:fields.get('availability'),vehicle}));retry(n=>n+1)})
        }}>
          <label>{tr('Volunteer name')}<input name="name" required minLength={2} maxLength={50}/></label>
          <fieldset><legend>{tr('Vehicle capacity')}</legend><div className="role-options vehicles">
            {['TWO_WHEELER','HATCHBACK'].map(v=><button key={v} type="button" aria-pressed={v===vehicle} onClick={()=>choose(v)}>{vehicleName(v)} · {v==='HATCHBACK'?25:6} {tr('kits')}</button>)}
          </div></fieldset>
          <label>{tr('Availability')}<select name="availability"><option value="Morning">{tr('Morning')}</option><option value="Evening">{tr('Evening')}</option><option value="Overnight">{tr('Overnight')}</option></select></label>
          <button className="primary" disabled={action.busy}>{tr('Apply to volunteer')}</button>
        </form>}
        <Feedback error={error}/>
        {(row||error)&&<button className="small" onClick={()=>retry(n=>n+1)}>{tr('Refresh status')}</button>}
      </>}
      {action.feedback}
    </div>
  </section>
}

export function VolunteerDesk({field,api,refresh}:Props){
  const a=useAction(),now=useClock()
  const duty=field.duty
  const on=duty&&duty.until>now
  function send(path:string,body:object){a.run(async()=>{await api(path,body);refresh();return tr('Updated')})}
  return <section className="field-spread">
    <div>
      <h2><BadgeCheck/> {tr('Volunteer applications')}</h2>
      {!field.applications.length&&<p>{tr('No applications in this city yet.')}</p>}
      {field.applications.map(row=><article key={row.id}>
        <strong>{row.name} · {status(row)}</strong>
        <p>{vehicleName(row.vehicle)} · {tr(row.availability)} · {stamp(row.submitted)}</p>
        <TotalsLine counts={row}/>
        <div className="button-line">{(row.status==='pending'?['approved','declined']:row.status==='approved'?['revoked']:[]).map(d=>
          <button key={d} className={d==='approved'?'primary':'small'} disabled={a.busy} onClick={()=>{
            if(d==='revoked'&&!confirm(tr('Revoke runner access for this city?')))return
            send('/volunteer/review',{id:row.id,decision:d})
          }}>{d==='approved'?tr('Approve'):d==='declined'?tr('Decline'):tr('Revoke access')}</button>)}</div>
      </article>)}
      {a.feedback}
    </div>
    <div><h2><ShieldCheck/> {tr('Runner check-ins')}</h2>
      {on?<><p>{duty.name} · {tr('On duty until')} {stamp(duty.until)}</p>
        <button className="small" disabled={a.busy} onClick={()=>send('/duty',{action:'end'})}>{tr('End duty')}</button></>:
        <form onSubmit={e=>{e.preventDefault();send('/duty',{action:'start',name:new FormData(e.currentTarget).get('name')})}}>
          <label>{tr('Duty name and team call sign')}<input name="name" required minLength={2} maxLength={50}/></label>
          <button className="small" disabled={a.busy}>{tr('Start eight-hour duty')}</button>
        </form>}
      {!field.checks.length&&<p>{tr('No scheduled returns.')}</p>}
      {field.checks.map(c=><article className={now>=c.due?'late':''} key={c.id}>
        <strong>{c.runner} · {c.coordinator}</strong><p>{stamp(c.due)}</p>
        {now>=c.due&&<><p role="alert">{tr('Overdue. Contact the runner through your team channel.')}</p>
          <button className="small" disabled={a.busy} onClick={()=>send('/checkin/resolve',{id:c.id})}>{tr('I confirmed a safe return')}</button></>}
      </article>)}
    </div>
  </section>
}

export function Safety({field,api,refresh}:Props){
  const a=useAction(),now=useClock(),c=field.checkin
  const [queued,setQueued]=useState('')
  useEffect(()=>{
    if(!c)return
    const key='safe-return:'+c.id
    let pending=false
    async function retry(){
      if(!sessionStorage.getItem(key)||pending)return
      pending=true
      try{await api('/checkin',{action:'safe',id:c!.id});sessionStorage.removeItem(key);setQueued('');refresh()}
      catch{setQueued(c!.id)}finally{pending=false}
    }
    retry()
    window.addEventListener('online',retry)
    return ()=>window.removeEventListener('online',retry)
  },[api,c?.id])
  return <section className="field-spread safety">
    <div><h2><Clock3/> {tr('Return check-in')}</h2>
      <p>{tr('Optional. Your coordinator sees your return time in the War Room. Keep a separate way to contact your team.')}</p>
      <TotalsLine counts={field.contributions}/>
    </div>
    <div>
      {c?<article className={now>=c.due?'late':''}>
        <strong>{c.coordinator} · {stamp(c.due)}</strong>
        {(field.warning||now>=c.due)&&<p role="alert">{tr('Check in with your coordinator now.')}</p>}
        <button className="primary" disabled={a.busy} onClick={()=>a.run(async()=>{
          const key='safe-return:'+c.id
          try{await api('/checkin',{action:'safe',id:c.id});sessionStorage.removeItem(key);setQueued('');refresh()}
          catch{setQueued(c.id);sessionStorage.setItem(key,'1')}
        })}>{tr('I’m back safely')}</button>
        {queued===c.id&&<p role="alert">{tr('Not confirmed. Keep this tab open to retry when connected. Contact your coordinator.')}</p>}
      </article>:!field.contacts.length?<p>{tr('No coordinator on duty yet.')}</p>:
      <form onSubmit={e=>{
        e.preventDefault()
        const f=new FormData(e.currentTarget)
        a.run(async()=>{await api('/checkin',{action:'start',runner:f.get('runner'),contact:f.get('contact'),due:Math.floor(Date.now()/1000)+Number(f.get('minutes'))*60});refresh()})
      }}>
        <label>{tr('Team call sign')}<input name="runner" required minLength={2} maxLength={50} defaultValue={field.application?.name}/></label>
        <label>{tr('Coordinator')}<select name="contact">{field.contacts.map(d=><option key={d.id} value={d.id}>{d.name} · {stamp(d.until)}</option>)}</select></label>
        <label>{tr('Return in minutes')}<input type="number" name="minutes" min="2" max="480" defaultValue={45} required/></label>
        <button className="primary" disabled={a.busy}>{tr('Schedule check-in')}</button>
      </form>}
      {a.feedback}
    </div>
  </section>
}

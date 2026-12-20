import {CircleImpactCard,ImpactPassport} from '../components/ImpactPassport'
import {Exchange,type Circle} from '../components/Exchange'
import {Alerts} from '../components/Dispatch'
import {Sandbox} from '../components/Handoffs'
import {FieldScene} from '../components/FieldScenes'
import {tr} from '../i18n'
import {PackingSprite} from '../components/FieldSprites'
import KitJourney from '../components/KitJourney'
import parcel from '../art/parcel.svg'
import {Reveal, ProgressSteps} from '../components/RolePanels'
import {useEffect,useState} from 'react'
import {Gift,HandHeart,HeartHandshake,PackageCheck,ShieldCheck} from 'lucide-react'
import {Feedback,useAction} from '../components/forms'
import {conditions,label,type Assignment,type CircleSummary,type Client,type HubChoice} from '../types'
type Standby = {budget_cap:number} | null

export default function Santa({api}:{api:Client}){
 const [circles,setCircles]=useState<Circle[]>([])
 const [circleSummary,setCircleSummary]=useState<CircleSummary|null>(null)
 const [assignment,setAssignment]=useState<Assignment|null>(null),[hubs,setHubs]=useState<HubChoice[]>([]),[hub,setHub]=useState(''),[budget,setBudget]=useState(500),[circle,setCircle]=useState(''),[error,setError]=useState(''),[loaded,setLoaded]=useState(false),[cancel,setCancel]=useState(false)
 const a=useAction()
 const standbyAction=useAction()
 const [standby,setStandby]=useState<Standby>(null)
 async function updateStandby(enabled:boolean){
   await standbyAction.run(async()=>{
     const response=await api<{standby:Standby}>('/santa/standby',{enabled,budget_cap:budget})
     setStandby(response.standby)
     return enabled?tr("Standby availability saved."):tr("Standby availability removed.")
   })
 }

 useEffect(()=>{let active=true;async function read(){try{const [h,p]=await Promise.all([api<{hubs:HubChoice[]}>('/santa/hubs'),api<{assignment:Assignment|null,circle_summary?:CircleSummary|null,circles:Circle[],standby:Standby}>('/santa/my-assignment')]);if(active){setHubs(h.hubs);setCircles(p.circles||[]);setCircleSummary(p.circle_summary||null);setHub(old=>(p.assignment?.status!=='EXPIRED'&&p.assignment?.drop_hub_id)||old||h.hubs[0]?.id||'');setAssignment(p.assignment);setStandby(p.standby);setLoaded(true);setError('')}}catch(e){if(active)setError((e as Error).message)}}read();const t=setInterval(read,10000);return ()=>{active=false;clearInterval(t)}},[api])
 function update(path:string,body:object,message:string){a.run(async()=>{const r=await api<{assignment:Assignment|null,circle_summary?:CircleSummary|null}>(path,body);setAssignment(r.assignment);if(r.circle_summary!==undefined)setCircleSummary(r.circle_summary);setCancel(false);return message})}
 const current=assignment&&assignment.status!=='EXPIRED'?assignment:null
 const stage = !current ? 0 : current.status==='DELIVERED' ? 3 : current.status==='CONFIRMED' ? 2 : 1
 const budgetPicker=<fieldset><legend>{tr("Budget cap")}</legend>
             <div className="role-options">{[300,500,800].map(n=>
               <button key={n} type="button" aria-pressed={budget===n} onClick={()=>setBudget(n)}>₹{n}</button>
             )}</div>
           </fieldset>
 return <div className="role-page santa-page">
   {assignment?.journey?<KitJourney journey={assignment.journey} reference={assignment.kit.id.slice(-8).toUpperCase()}/>:<Reveal className="panel progress-panel"><ProgressSteps steps={[tr("Choose kit budget"),tr("Kit drawn"),tr("At the hub"),tr("Delivered")]} current={stage}/></Reveal>}
   <Feedback error={error}/><Alerts api={api} audience="santa"/>{loaded&&!current&&<Sandbox/>}
   <Reveal className={current?"assigned-kit":"role-grid"}>
     {!current&&<section className="panel role-form">
       <div className="section-head"><h2>{tr("Draw a warmth kit")}</h2><Gift/></div>
       <div className="panel-body">
         <form onSubmit={e=>{
           e.preventDefault()
           update('/santa/draw',{budget_cap:budget,drop_hub_id:hub,...(circle.trim()?{circle_id:circle.trim()}:{})},tr("Your private wish card is ready."))
         }}>
           <FieldScene scene="gift" count={budget===300?1:budget===500?2:3}/>
           {budgetPicker}
           {loaded&&!hubs.length&&<p>{tr("No collection hubs are registered here yet. You can join standby below.")}</p>}<label>{tr("Drop-off hub")}<select value={hub} onChange={e=>setHub(e.target.value)} required>
             {hubs.map(h=><option value={h.id} key={h.id}>{h.name}</option>)}
           </select></label>
           <label>{tr("Join a giving circle with a shared code (optional)")}<input maxLength={64} value={circle} onChange={e=>setCircle(e.target.value)} placeholder={tr("Enter your circle ID")}/></label>
           <button className="primary" disabled={!loaded||!hub||a.busy}><Gift size={18}/>{tr("Draw my kit")}</button>
         </form>
       </div>
     </section>}
     <section className="feature-panel gift-panel">
       <h2>{current?(current.status==='ACTIVE'?tr("Pack your kit"):tr("Your warmth kit")):<><HandHeart/>{tr("My wish card")}</>}</h2>
       {current?.status!=='ACTIVE'&&<img key={current?.assignment_id||budget} className="gift-art" src={parcel} alt=""/>}
       <Reveal key={current?.assignment_id||'waiting'} className="wish-content" delay={.09}>
         {!current?<div className="gift-preview">
           
           <h3 key={budget}>{tr("Up to ₹")}{budget}</h3>
           <p>{!loaded?tr("Loading your assignment…"):assignment?tr("Your previous pledge is closed."):tr("Your draw matches a kit to an exposed community with unmet needs.")}</p>
         </div>:<>
           
           <p><strong>₹{current.kit.cost_inr}</strong> · {label(current.kit.exposure_type)}</p>
           <p>{tr("Drop-off hub ·")} <strong>{hubs.find(h=>h.id===current.drop_hub_id)?.name||current.drop_hub_id}</strong></p>
           <PackingList key={current.assignment_id} assignment={current}/><p>{conditions(current.kit)}</p>
           {current.status==='ACTIVE'?<div className="kit-label">
             <strong>{tr("Write #")}{current.kit.id.slice(-8).toUpperCase()} {tr("on the bundle")}</strong>
             <p>{tr("The runner will match this code at pickup. Leave names and phone numbers off the label.")}</p>
           </div>:<small title={current.kit.id}>{tr("Kit reference ·")} {current.kit.id.slice(-8).toUpperCase()}</small>}
           {current.status==='ACTIVE'&&<div className="button-line">
             {current.pin?<div><p>{tr("Show this PIN to the coordinator only when handing over your kit.")}</p><b className="handoff-pin" dir="ltr">{current.pin}</b></div>:<button disabled={a.busy||!!current.journey?.deadline&&Date.now()/1000>=current.journey.deadline} className="primary" onClick={()=>update('/santa/confirm',{assignment_id:current.assignment_id},tr("Hub drop-off confirmed."))}><PackageCheck size={16}/>{tr("Confirm hub drop-off")}</button>}
             <button disabled={a.busy} className="small" onClick={()=>cancel?update('/santa/dropout',{assignment_id:current.assignment_id},tr("Pledge released for fallback.")):setCancel(true)}>{cancel?tr("Confirm release"):tr("Can’t make it")}</button>
             {cancel&&<button onClick={()=>setCancel(false)}>{tr("Keep pledge")}</button>}
           </div>}
           {current.receipt&&<ImpactPassport assignment={current}/>}
         </>}
       </Reveal>
       <div className="private-note"><ShieldCheck size={17}/>{tr("Only you can see this wish and receipt.")}</div>
     </section>
   </Reveal>
   {a.feedback}
   <Reveal className="panel standby-panel">
     <div><h2><HeartHandshake/>{tr("Standby Santa")}</h2>
       <p>{standby ? tr('Your standby budget')+' · ₹'+standby.budget_cap : tr("Be available to cover a missed pledge within your budget.")}</p>
     </div>
     {current&&budgetPicker}
     <div className="standby-summary">
       <button type="button" className="small" disabled={!loaded||standbyAction.busy} onClick={()=>updateStandby(!standby)}>
         {standby?tr("Leave standby"):tr('Join standby')+' · ₹'+budget}
       </button>
       {standby&&standby.budget_cap!==budget&&<button type="button" className="small" disabled={standbyAction.busy} onClick={()=>updateStandby(true)}>{tr("Update budget to ₹")}{budget}</button>}
     </div>
     {standbyAction.feedback}
   </Reveal>
   <CircleImpactCard summary={circleSummary}/>
   <Exchange api={api} circles={circles} update={setCircles}/>
 </div>
}

function PackingList({assignment}:{assignment:Assignment}){
 const storageKey='packed:'+assignment.assignment_id
 const [packed,setPacked]=useState<number[]>(()=>{
   try {
     const saved=JSON.parse(sessionStorage.getItem(storageKey)||'[]')
     return Array.isArray(saved)?saved.filter(i=>Number.isInteger(i)&&i>=0&&i<assignment.kit.items.length):[]
   } catch {return []}
 })
 useEffect(()=>{
   try {
     if(assignment.status==='ACTIVE')sessionStorage.setItem(storageKey,JSON.stringify(packed))
     else sessionStorage.removeItem(storageKey)
   } catch { /* Keep the checklist usable when browser storage is disabled. */ }
 },[packed,storageKey,assignment.status])
 if(assignment.status!=='ACTIVE')return <p>{assignment.kit.items.map(tr).join(' + ')}</p>
 return <>
   <PackingSprite count={packed.length} ready={packed.length===assignment.kit.items.length}/>
   <fieldset className="packing">
   <legend>{tr("Packed ·")} {packed.length} {tr("of")} {assignment.kit.items.length}</legend>
   {assignment.kit.items.map((item,index)=>
     <label key={index}><input type="checkbox" checked={packed.includes(index)}
       onChange={()=>setPacked(items=>items.includes(index)?items.filter(i=>i!==index):[...items,index])}/>{tr(item)}</label>
   )}
 </fieldset></>
}

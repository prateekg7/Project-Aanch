import {queuePin} from '../services/offline'
import {auth,demo} from '../services/api'
import {FieldScene} from '../components/FieldScenes'
import {tr,useLanguage} from '../i18n'
import {LocationSprite} from '../components/FieldSprites'
import {useState,useRef,useEffect} from 'react'
import {CheckCircle,LocateFixed,MapPin,Minus,Plus,ShieldCheck,Tent,Building2,Wind} from 'lucide-react'
import HazardMap from '../components/HazardMap'
import {useAction} from '../components/forms'
import {Reveal} from '../components/RolePanels'
import {landmarks,readDraft} from '../components/reportDraft'
import AwazPin from '../components/AwazPin'
import {label,type Area,type Client} from '../types'
import '@fontsource/tiro-devanagari-hindi/devanagari-400.css'

export default function Citizen({area,api,signedIn}:{area:Area,api:Client,signedIn:boolean}){
  const [track,setTrack]=useState(false)
  const [historyVersion,refreshHistory]=useState(0)
  const [directoryHost,setDirectoryHost]=useState<HTMLDivElement|null>(null)
  const exposures = [
    ['OPEN_AIR',tr("Open air"),'खुले में',Wind],
    ['TENT',tr("Tent or tin shed"),'तंबू या टिन शेड',Tent],
    ['RAIN_BASERA',tr("Rain Basera"),'रैन बसेरा',Building2]
  ] as const
  
  const key='report-draft:'+area.id
  const [saved]=useState(()=>readDraft(key))
  const offlineKey='device:'+key
  const [persistent,persist]=useState(()=>{try{return !!localStorage.getItem(offlineKey)}catch{return false}})
  const [remember,setRemember]=useState(()=>{try{return !!saved&&!!sessionStorage.getItem(key)}catch{return false}})
  const [storageError,setStorageError]=useState(false)
  const [pin,setPin]=useState(saved?.pin)
  const [count,setCount]=useState(saved?.count??'2')
  const [exposure,setExposure]=useState(saved?.exposure??'OPEN_AIR')
  const ticketKey='last-report:'+area.id
  const [ticket,setTicket]=useState(()=>{try{return area.live?sessionStorage.getItem(ticketKey):null}catch{return null}})
  const [progress,setProgress]=useState('')
  const [savedToAccount,setSavedToAccount]=useState(false)
  const [sent,setSent]=useState(false)
  const hi=useLanguage()==='hi'
  const [online,setOnline]=useState(navigator.onLine)
  const [query,setQuery]=useState('')
  const [showMap,setShowMap]=useState(navigator.onLine)
  const action=useAction()
  const report=useRef<HTMLDivElement>(null)
  const review=useRef<HTMLDialogElement>(null)
  const t=(en:string,hindi:string)=>hi?hindi:tr(en)
  const places=landmarks[area.id]??[]
  const results=places.filter(([en,hindi])=>(en+' '+hindi).toLowerCase().includes(query.toLowerCase().trim()))
  const selected=places.find(place=>pin&&place[2]===pin[0]&&place[3]===pin[1])
  const position=pin?(selected?.[hi?1:0]??pin[0].toFixed(4)+'°, '+pin[1].toFixed(4)+'°'):''
  useEffect(()=>{
    function connection(){setOnline(navigator.onLine)}
    window.addEventListener('online',connection)
    window.addEventListener('offline',connection)
    return ()=>{
      window.removeEventListener('online',connection)
      window.removeEventListener('offline',connection)
    }
  },[])
  useEffect(()=>{
    try{
      if(persistent)localStorage.setItem(offlineKey,JSON.stringify({pin,count,exposure}))
      else localStorage.removeItem(offlineKey)
      if(remember)sessionStorage.setItem(key,JSON.stringify({pin,count,exposure}))
      else sessionStorage.removeItem(key)
      setStorageError(false)
    }catch{setStorageError(remember||persistent)}
  },[key,remember,pin,count,exposure,persistent,offlineKey])

  function choose(lat:number,lng:number){
    action.clearFeedback()
    setPin([lat,lng])
    setQuery('')
    setSent(false)
  }
  async function locate(){
    try{
      const position=await new Promise<GeolocationPosition>((resolve,reject)=>
        navigator.geolocation.getCurrentPosition(resolve,reject,{timeout:10000}))
      choose(position.coords.latitude,position.coords.longitude)
    }catch{
      throw Error(t('Location unavailable. Choose a landmark or tap the map.','लोकेशन नहीं मिली। नज़दीकी जगह चुनें या नक्शे पर टैप करें।'))
    }
  }
  async function send(){
    if(!pin||!online)return
    review.current?.close()
    try{
      const result=await api<{ticket?:string,saved?:boolean}>(track?'/citizen/reports':'/citizen/pin',{...(track?{action:'save'}:{}),lat:pin[0],lng:pin[1],est_people:Number(count),exposure_type:exposure})
      setSavedToAccount(result.saved===true)
      if(result.saved)refreshHistory(n=>n+1)
      if(result.ticket){
        setProgress('')
        setTicket(result.ticket)
        try{sessionStorage.setItem(ticketKey,result.ticket)}catch{/* In-memory tracking remains available. */}
      }
    }catch(error){
      const message=(error as Error).message
      if(message.includes('outside the operating area'))throw Error(t(message,'यह जगह चुने हुए शहर से बाहर है।'))
      throw Error(t('Submission not confirmed. Check your connection and review before retrying.','पुष्टि नहीं मिली। इंटरनेट जाँचें और दोबारा भेजने से पहले विवरण देखें।'))
    }
    persist(false)
    setRemember(false)
    setPin(undefined)
    setSent(true)
  }
  function mapFocus(){
    setShowMap(true)
    requestAnimationFrame(()=>{
      const map=report.current?.querySelector<HTMLElement>('.leaflet-container')
      map?.focus({preventScroll:true})
      map?.scrollIntoView({block:'center'})
    })
  }
  return <div className="role-page citizen-page">
    <div className={'role-grid '+(!showMap?'mapless':'')} ref={report}>
      {showMap&&<Reveal className="location-panel">
        <HazardMap directoryHost={directoryHost} hindi={hi} area={area} pin={pin} onPin={(lat,lng)=>{if(!action.busy)choose(lat,lng)}}/>
      </Reveal>}
      <Reveal className="panel role-form" delay={.08}>
        <div className="section-head"><h2>{t('Report a cold spot','ठंड में मदद की सूचना दें')}</h2>

        </div>
        <div className="panel-body">
          <p>{t(tr("Seen people sleeping outdoors in")+' '+area.name+tr("? Choose a public landmark. Leave out names and photos."),'क्या आपने लोगों को बाहर सोते देखा है? कोई सार्वजनिक जगह चुनें। नाम या फ़ोटो न दें।')}</p>
          {!signedIn&&area.live&&auth&&!demo&&<button type="button" className="text-button" onClick={()=>action.run(async()=>{await auth!.signinRedirect({state:'report'})})}>{tr("Sign in to track your reports across devices.")}</button>}
          {!online&&<strong role="status">{t('Offline. You can prepare a draft. Reconnect to send.','इंटरनेट नहीं है। ड्राफ़्ट बना सकते हैं। भेजने के लिए दोबारा जुड़ें।')}</strong>}
          <AwazPin areaId={area.id} onApply={p=>{if(p.lat!=null&&p.lng!=null)choose(p.lat,p.lng);if(p.count)setCount(p.count);if(p.exposure)setExposure(p.exposure)}}/>
          {places.length>0&&<div className="landmarks">
            <label>{t('Find a nearby landmark','नज़दीकी जगह खोजें')}
              <input type="search" value={query} disabled={action.busy} placeholder={places[0][hi?1:0]} onChange={e=>setQuery(e.target.value)}/>
            </label>
            {query.trim()&&<div>{results.map(([en,hindi,lat,lng])=>
              <button key={en} className="text-button" disabled={action.busy} onClick={()=>choose(lat,lng)}><MapPin size={16}/>{t(en,hindi)}</button>)}
              {!results.length&&<p>{t('No match. Try the map or your location.','जगह नहीं मिली। नक्शा या अपनी लोकेशन चुनें।')}</p>}
            </div>}
            <small>{t('Approximate locations · Check the pin','अनुमानित लोकेशन · पिन जाँचें')}</small>
          </div>}
          <div className="location-tools">
            <button className="small" disabled={action.busy} onClick={mapFocus}><MapPin size={17}/>{t(pin?tr("Adjust pin"):tr("Choose on map"),'नक्शे पर चुनें')}</button>
            <button disabled={action.busy} className="small" onClick={()=>action.run(locate)}><LocateFixed size={17}/>{t('Use current location','मेरी लोकेशन लें')}</button>
            {showMap&&<button className="text-button" onClick={()=>setShowMap(false)}>{t('Hide map to save data','डेटा बचाने के लिए नक्शा छिपाएँ')}</button>}
          </div>
          <div className="pin-status" aria-live="polite">
            <LocationSprite key={position+sent} selected={!!pin} sent={sent}/>
            <span>{sent?t('Report sent','सूचना भेजी गई'):pin?t('Selected ·','चुनी गई जगह ·')+' '+position:t('No location selected yet.','अभी कोई जगह नहीं चुनी गई है।')}</span></div>
          <form onSubmit={e=>{e.preventDefault();review.current?.showModal()}}>
            <FieldScene scene="report" count={Number(count)} setting={exposure}/>
           <label htmlFor="people">{t('Estimated people','लोगों की अनुमानित संख्या')}</label>
            <div className="headcount">
              <button type="button" aria-label={t('Remove one person','एक घटाएँ')} disabled={Number(count)<=1} onClick={()=>setCount(String(Number(count)-1))}><Minus/></button>
              <input id="people" type="number" min="1" max="500" required value={count} onChange={e=>setCount(e.target.value)}/>
              <button type="button" aria-label={t('Add one person','एक जोड़ें')} disabled={Number(count)>=500} onClick={()=>setCount(String(Number(count)+1))}><Plus/></button>
            </div>
            <fieldset><legend>{t('Exposure','आश्रय')}</legend>
              <div className="role-options exposures">{exposures.map(([id,name,hindi,Icon])=>
                <button type="button" key={id} aria-pressed={exposure===id} onClick={()=>setExposure(id)}><Icon/>{t(name,hindi)}</button>
              )}</div>
            </fieldset>
            {signedIn&&area.live&&<label className="draft"><input type="checkbox" checked={track}
              onChange={e=>setTrack(e.target.checked)}/>{tr("Save this report to my account")}</label>}
            <label className="draft"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>
              {t('Keep my unsent location and answers in this tab until I send or uncheck.','भेजने या टिक हटाने तक मेरी लोकेशन और जवाब इस टैब में रखें।')}</label>
            {storageError&&<span role="alert">{t('Draft storage unavailable. Keep this page open.','ड्राफ़्ट नहीं सहेजा गया। पेज खुला रखें।')}</span>}
            <label className="draft"><input type="checkbox" checked={persistent} onChange={e=>persist(e.target.checked)}/>{tr("Keep this draft and location on this device across restarts until sent or unchecked.")}</label>
            <button className="primary" disabled={!pin||action.busy}><MapPin size={18}/>{t('Review report','विवरण जाँचें')}</button>
          </form>
          {action.feedback}
          {sent&&<Reveal className="feedback"><CheckCircle size={18}/><span role="status">{t('Report received. Thank you for sharing this location.','सूचना मिल गई है। आपका धन्यवाद।')}</span></Reveal>}
        </div>
      </Reveal>
    </div>
    {sent&&savedToAccount&&<p role="status">{tr("Saved to your account")}</p>}
    {signedIn&&area.live&&<ReportHistory api={api} version={historyVersion}/>}
    <div ref={setDirectoryHost} className="directory-host"/>
    {ticket&&<section className="panel panel-body">
      <h2>{t('Your latest report in','आपकी हाल की सूचना ·')} {area.name}</h2>
      <p>{t('Available in this tab only. Status applies to the reported area.','केवल इस टैब में उपलब्ध। स्थिति पूरे सूचित क्षेत्र की है।')}</p>
      <strong role="status">{progress==='REVIEW'?t('Awaiting coordinator review','समन्वयक की जाँच बाकी है'):
        progress==='VERIFIED'?t('Verified · awaiting delivery','पुष्टि हुई · वितरण बाकी है'):
        progress==='PARTIAL'?t('Some kits delivered','कुछ किट पहुँचीं'):
        progress==='DELIVERED'?t('All requested kits delivered','सभी ज़रूरी किट पहुँच गईं'):''}</strong>
      <div className="button-line">
        <button className="small" disabled={!online||action.busy} onClick={()=>action.run(async()=>{
          setProgress('')
          const result=await api<{status:string}>('/citizen/pin',{action:'status',ticket})
          setProgress(result.status)
        })}>{t('Check status','स्थिति देखें')}</button>
        <button className="small" onClick={()=>{setTicket(null);try{sessionStorage.removeItem(ticketKey)}catch{}}}>{t('Forget on this device','इस डिवाइस से हटाएँ')}</button>
      </div>
    </section>}
    <dialog className="scenario-dialog report-review" ref={review} aria-labelledby="review-title">
      <h2 id="review-title">{t('Review report','विवरण जाँचें')}</h2>
      <p>{area.name} · {position}</p>
      {track&&<p>{tr("Save this report to my account")}</p>}
      <p>{count} {t('people','लोग')} · {exposures.find(e=>e[0]===exposure)?.[hi?2:1]}</p>
      {!online&&!track&&area.live&&<><p>{tr("Store this anonymous pin on this device and retry for up to six hours. Reopen the app online if background sync is unavailable.")}</p>
      <button className="primary" disabled={action.busy} onClick={()=>action.run(async()=>{
        if(!pin)return
        await queuePin(area.id,{lat:pin[0],lng:pin[1],est_people:Number(count),exposure_type:exposure})
        review.current?.close();persist(false);setRemember(false);setPin(undefined)
        return tr("Queued on this device. Delivery is not confirmed.")
      })}>{tr("Queue anonymous report")}</button></>}
      {!online&&track&&<p>{t('Offline. Reconnect to send.','भेजने के लिए इंटरनेट से जुड़ें।')}</p>}
      <div className="button-line">
        <button className="primary" disabled={action.busy||!online} onClick={()=>action.run(send)}>{track?tr("Save this report to my account"):t('Submit anonymous pin','बिना नाम के भेजें')}</button>
        <button className="small" onClick={()=>review.current?.close()}>{t('Edit','बदलें')}</button>
      </div>
    </dialog>
    <Reveal className="role-alert"><ShieldCheck/><strong>{track?tr("Save this report to my account"):t('Anonymous reporting','बिना नाम के सूचना')}</strong><span>{area.live?t('A coordinator must verify your report before a delivery can be planned. Reporting does not guarantee help.','डिलीवरी से पहले समन्वयक आपकी सूचना की पुष्टि करेगा। सूचना देने से मदद की गारंटी नहीं है।'):t('A second independent report or coordinator verification puts a new cold spot on the dispatch map.','दूसरी स्वतंत्र सूचना या समन्वयक की पुष्टि के बाद जगह राहत नक्शे पर दिखेगी।')}</span></Reveal>
  </div>
}


type SavedReport={created:number,status:string,exposure:string}
function ReportHistory({api,version}:{api:Client,version:number}){
  const [items,setItems]=useState<SavedReport[]>([])
  const [attempt,retry]=useState(0)
  const [state,setState]=useState<'loading'|'loaded'|'error'>('loading')
  useEffect(()=>{
    let active=true
    setState('loading')
    api<{reports:SavedReport[]}>('/citizen/reports',{action:'history'}).then(result=>{
      if(active){setItems(result.reports);setState('loaded')}
    }).catch(()=>{if(active)setState('error')})
    return ()=>{active=false}
  },[api,attempt,version])
  const statuses:Record<string,string>={
    REVIEW:tr('Awaiting coordinator review'),VERIFIED:tr('Verified · awaiting delivery'),
    PARTIAL:tr('Some kits delivered'),DELIVERED:tr('All requested kits delivered')
  }
  return <section className="panel">
    <div className="section-head"><h2>{tr('My reports')}</h2>
      <button className="small" disabled={state==='loading'} onClick={()=>retry(n=>n+1)}>{tr('Refresh status')}</button>
    </div>
    {state==='error'?<p role="alert">{tr('Request failed. Try again.')}</p>:
      state==='loaded'&&!items.length?<p>{tr('No saved reports in this city.')}</p>:
      items.map((item,i)=><div className="data-row" key={item.created+'-'+i}>
        <span>{new Date(item.created*1000).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · {label(item.exposure)}</span>
        <strong>{statuses[item.status]}</strong>
      </div>)}
  </section>
}

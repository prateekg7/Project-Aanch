import {JudgeWelcome, JudgeLink, JudgeBanner} from './components/JudgeWelcome'
import {install} from './services/offline'
import {VolunteerGate} from './components/Volunteers'
import './components/operations.css'
import LanguagePicker from './components/LanguagePicker'
import {tr,useLanguage} from './i18n'
import CityForecast from './components/CityForecast'
import AreaPicker from './components/AreaPicker'
import {WorkspaceNavigation} from './components/HelpActions'
import {lazy,Suspense,useCallback,useEffect,useMemo,useState,useLayoutEffect} from 'react'
import {createRoot} from 'react-dom/client'
import type {User} from 'oidc-client-ts'
import {ArrowUp,Moon,Sun,Gift,LayoutDashboard,LogIn,LogOut,MapPin,RefreshCw,ShieldCheck,Snowflake,Truck} from 'lucide-react'
import {auth,client,demo,signOut} from './services/api'
import type {Area,Client,Role,State} from './types'
import {Feedback} from './components/forms'
const WarRoom = lazy(()=>import('./pages/WarRoom'))
import Home from './pages/Home'
import Santa from './pages/Santa'
const Runner = lazy(()=>import('./pages/Runner'))
const Citizen = lazy(()=>import('./pages/Citizen'))
import WinterScene from './components/WinterScene'
import WorkspaceDock from './components/WorkspaceDock'
import '@fontsource-variable/outfit'
import '@fontsource/noto-sans-meetei-mayek/meetei-mayek-400.css'
import '@fontsource/noto-sans-ol-chiki/ol-chiki-400.css'
import '@fontsource/noto-naskh-arabic/arabic-400.css'
import './style.css'
import './dispatch.css'
import './workspace.css'
import './components/journeys.css'
import './components/field.css'
import './components/directory.css'
import './components/scenes.css'
import './components/features.css'

function Operational({role,api,onSync,sample,onSelectCity}:{role:Role,api:Client,sample:boolean,onSync:(date:number)=>void,onSelectCity?:(id:string)=>void}){
 const [s,setState]=useState<State|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[tick,setTick]=useState(0)
 const refresh=()=>setTick(n=>n+1)
 useEffect(()=>{let active=true,reading=false
 async function read(){if(reading)return;reading=true;setBusy(true);try{const next=await api<State>('/warroom/state');if(active){setState(next);setError('');onSync(Date.now())}}catch(e){if(active)setError((e as Error).message)}finally{reading=false;if(active)setBusy(false)}}
 read();const id=setInterval(read,10000);return()=>{active=false;clearInterval(id)}},[api,tick,onSync])
 return <><div className="operations-tools"><span className={'sync-state '+(error?'offline':'')}><i/>{error?tr("Sync interrupted"):s?tr("Monitoring"):tr("Connecting")}</span><button aria-label={tr("Refresh operations")} title={tr("Refresh operations")} className="icon-button" disabled={busy} onClick={refresh}><RefreshCw size={16} className={busy?'spin':''}/></button></div><Feedback error={error}/>{s?(role==='COORDINATOR'?<WarRoom sample={sample} s={s} api={api} refresh={refresh} onSelectCity={onSelectCity}/>:<Runner s={s} api={api} refresh={refresh}/>):<div className="panel placeholder">{error?tr("Operations data is unavailable. Refresh to retry."):<InlineLoading label="Preparing area operations"/>}</div>}</>
}
function InlineLoading({label}:{label:string}){
 return <span className="inline-loading" role="status"><span className="loading-mark" aria-hidden="true"/>{label}</span>
}
function StartupScreen(){
 return <div className="startup-screen" role="status">
   <BrandMark size={56}/>
   <strong>Project Aanch</strong><span>{tr("Opening your relief workspace…")}</span>
 </div>
}

function BrandMark({size}:{size:number}){
 const small=size<=32?'-small':''
 return <span className="aanch-mark" aria-hidden="true">
   <img src={`/logo${small}.svg`} width={size} height={size} alt=""/>
   <img src={`/logo-dark${small}.svg`} width={size} height={size} alt=""/>
 </span>
}

function ThemeToggle({role}:{role:Role|'HOME'}){
 const [preference,setPreference]=useState(()=>{
   try {return localStorage.getItem('relief-theme')} catch {return null}
 })
 const dark=preference?preference==='dark':role!=='SANTA'&&role!=='HOME'
 useLayoutEffect(()=>{
   document.documentElement.dataset.theme=dark?'dark':'light'
 },[dark])
 function toggle(){
   const next=dark?'light':'dark'
   setPreference(next)
   try { localStorage.setItem('relief-theme',next) } catch { /* Storage can be disabled. */ }
 }
 return <button className="theme-toggle" type="button" aria-label={tr("Dark mode")} aria-pressed={dark} title={dark?tr("Use light mode"):tr("Use dark mode")} onClick={toggle}>{dark?<Sun size={19}/>:<Moon size={19}/>}</button>
}
function ScrollDock(props:Parameters<typeof WorkspaceDock>[0]){
 const [visible,setVisible]=useState(false)
 useEffect(()=>{
   const check=()=>setVisible(window.scrollY>120)
   check()
   window.addEventListener('scroll',check,{passive:true})
   return ()=>window.removeEventListener('scroll',check)
 },[])
 return visible?<WorkspaceDock {...props}/>:null
}
const shelterId=()=>new URLSearchParams(location.search).get('shelter')
function clearShelter(){
  if(shelterId())history.replaceState(null,'',location.pathname)
}
async function linkedArea(areas:Area[]){
  const id=shelterId()
  if(!id)return
  const {default:directory}=await import('./shelters.json')
  const place=directory.places.find(p=>p.id===id)
  return place&&areas.find(a=>a.name===place.city&&a.state===place.state)?.id
}
function App(){
 useLanguage()
  const roles=[
   {role:'COORDINATOR',title:tr("Coordinator war room"),nav:tr("War room"),over:tr("Coordinator workspace"),icon:LayoutDashboard,desc:tr("Track winter exposure, prioritize drop zones and coordinate relief.")},
   {role:'SANTA',title:tr("Be a Santa"),nav:tr("Be a Santa"),over:tr("Santa workspace"),icon:Gift,desc:tr("Match your circle’s winter giving to a warmth kit where it is needed.")},
   {role:'RUNNER',title:tr("Volunteer runner"),nav:tr("Volunteer runner"),over:tr("Runner workspace"),icon:Truck,desc:tr("Plan a pickup, reserve supplies and confirm delivery in the field.")},
   {role:'CITIZEN',title:tr("Report a cold spot"),nav:tr("Citizen pin"),over:tr("Community workspace"),icon:MapPin,desc:tr("Share a location where people may need winter relief.")}
  ] as const
 const [areas,setAreas]=useState<Area[]>([]),[areaId,setArea]=useState(()=>{
   try{return localStorage.getItem('relief-area')||''}catch{return ''}
 }),[role,setRole]=useState<Role>(demo?'COORDINATOR':'CITIZEN'),[user,setUser]=useState<User|null>(null),[error,setError]=useState(''),[authError,setAuthError]=useState(''),[attempt,setAttempt]=useState(0),[lastSync,setLastSync]=useState(0)
 const [home,setHome]=useState(()=>{try{return !new URLSearchParams(location.search).has('shelter')}catch{return true}})
 const [restricted,setRestricted]=useState(false)
 const [winter,setWinter]=useState(true)
 const synced=useCallback((n:number)=>setLastSync(n),[])
 useEffect(()=>{try{if(new URLSearchParams(location.search).has('shelter'))setRole('CITIZEN')}catch{}},[])
 useEffect(()=>{let live=true;client('','CITIZEN')<{areas:Area[]}>('/areas').then(response=>{
   try{localStorage.setItem('public-cities',JSON.stringify(response))}catch{}
   return response
 }).catch(error=>{
   const cached=localStorage.getItem('public-cities')
   if(!cached)throw error
   return JSON.parse(cached) as {areas:Area[]}
 }).then(async({areas:a})=>{
    const city=await linkedArea(a).catch(()=>undefined)
    if(live){setAreas(a);setArea(old=>city||a.find(x=>x.id===old)?.id||a[0]?.id||'');setError(a.length?'':tr("No operating areas configured."))}}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[attempt])
 useEffect(()=>{if(!auth||demo)return;const manager=auth
 function accept(u:User|null){const active=u&&!u.expired?u:null;setUser(active);const groups=active?.profile['cognito:groups'];setRole(shelterId()?'CITIZEN':roles.find(r=>Array.isArray(groups)&&groups.includes(r.role))?.role||'CITIZEN')}
 async function load(){try{let u:User|null;if(new URLSearchParams(location.search).has('state')){u=await manager.signinRedirectCallback();history.replaceState(null,'',location.pathname);accept(u)
   const memberships=u.profile['cognito:groups']
   const giving=u.state==='give'
   const denied=giving&&u.profile.email_verified!==true&&!(Array.isArray(memberships)&&memberships.includes('SANTA'))
   setHome(denied)
   setRestricted(denied)
   if(giving&&!denied)setRole('SANTA')
   if(u.state==='report')setRole('CITIZEN')
   if(u.state==='volunteer')setRole('RUNNER')
   return}else u=await manager.getUser();accept(u)}catch(e){setAuthError((e as Error).message)}}
 load();const unload=()=>accept(null);manager.events.addUserLoaded(accept);manager.events.addAccessTokenExpired(unload);return()=>{manager.events.removeUserLoaded(accept);manager.events.removeAccessTokenExpired(unload)}},[])
 const groups=user?.profile['cognito:groups']
 const allowed=roles.filter(r=>demo||r.role==='CITIZEN'||(r.role==='SANTA'&&user?.profile.email_verified===true)||(r.role==='RUNNER'&&!!auth)||(Array.isArray(groups)&&groups.includes(r.role)))
 const area=areas.find(a=>a.id===areaId),info=roles.find(r=>r.role===role)!,api=useMemo(()=>client(areaId,role,user?.id_token),[areaId,role,user])
 function showHome(){
   clearShelter()
   setHome(true)
   setRestricted(false)
   setLastSync(0)
   window.scrollTo({top:0,behavior:'instant'})
 }
 function give(){
   if(allowed.some(item=>item.role==='SANTA'))changeRole('SANTA')
   else if(!user&&auth)auth.signinRedirect({state:'give'}).catch(e=>setAuthError(e.message))
   else setRestricted(true)
 }
 function changeRole(next:Role){
   if(!allowed.some(item=>item.role===next))return
   if(next!=='CITIZEN')clearShelter()
   setHome(false)
   if(next!==role) {
     setRole(next)
     setLastSync(0)
   }
   window.scrollTo({top:0,behavior:'instant'})
 }
 if(!home&&!area&&!error)return <StartupScreen/>
 return <div className="app" data-role={home?'HOME':role} data-effects={winter}><JudgeWelcome/><JudgeBanner/><main><header className="masthead">
 <button className="masthead-brand" onClick={showHome} aria-label={tr("Home")}><BrandMark size={28}/><span>Project Aanch</span></button>
 {(demo||area?.sample)&&<small className="environment-note">{area?.sample?tr("Demo"):tr("Local access")}</small>}
 <nav className="workspaces" aria-label={tr("Workspaces")}>
   <button aria-current={home?'page':undefined} onClick={showHome}>{tr("Home")}</button>
   {allowed.map(item=><button key={item.role} aria-label={item.nav} aria-current={!home&&item.role===role?'page':undefined} onClick={()=>changeRole(item.role)}>
     <span className="full-nav">{item.nav}</span>
     <span className="short-nav">{{COORDINATOR:tr("War room"),SANTA:tr("Be a Santa"),RUNNER:tr("Runner"),CITIZEN:tr("Report")}[item.role]}</span>
   </button>)}
 </nav>
 {area&&<AreaPicker areas={areas} current={area} onChoose={id=>{
   if(id===area.id)return
   try{localStorage.setItem('relief-area',id)}catch{/* The selection still works in memory. */}
   clearShelter()
   setArea(id)
   setLastSync(0)
   window.scrollTo({top:0,behavior:'instant'})
 }}/>}
 <LanguagePicker/>
 <div className="appearance">
 <button className="icon-button" aria-label={tr("Winter effects")} aria-pressed={winter}
   title={winter?tr("Hide winter effects"):tr("Show winter effects")} onClick={()=>setWinter(!winter)}>
   <Snowflake size={19}/>
 </button>
 <ThemeToggle role={home?'HOME':role}/></div>
 {!demo&&auth&&<button className="small" onClick={()=>{(user?signOut():auth!.signinRedirect()).catch(e=>setAuthError(e.message))}}>{user?<LogOut size={16}/>:<LogIn size={16}/>} {user?tr("Sign out"):tr("Sign in")}</button>}</header>
 <WorkspaceNavigation.Provider value={{allowed:allowed.map(item=>item.role),open:changeRole}}>
 <div className="content"><Feedback error={authError}/>{home?<Home effects={winter} open={changeRole} give={give} restricted={restricted} runner={allowed.some(item=>item.role==='RUNNER')}/>:<><div className="sr-only"><h1 tabIndex={-1}>{info.title}</h1><p>{info.desc}</p></div>{error?<><Feedback error={error}/><button className="small" onClick={()=>setAttempt(attempt+1)}>{tr("Retry connection")}</button></>:area?<div key={areaId+role} className="view">{area.live&&<CityForecast api={api} city={area.name}/>}<Suspense fallback={<InlineLoading label="Opening workspace"/>}>{role==='CITIZEN'?<Citizen key={user?.profile.sub||"guest"} area={area} api={api} signedIn={!!user&&!demo}/>:role==='SANTA'?<Santa api={api}/>:role==='RUNNER'&&!demo&&!(Array.isArray(groups)&&groups.includes('RUNNER'))?
  <VolunteerGate key={user?.profile.sub||'guest'} area={area} signed={!!user} api={api}><Operational sample={area.sample===true} role={role} api={api} onSync={synced} onSelectCity={id=>{try{localStorage.setItem('relief-area',id)}catch{}setArea(id);setLastSync(0)}}/></VolunteerGate>:<Operational sample={area.sample===true} role={role} api={api} onSync={synced} onSelectCity={id=>{try{localStorage.setItem('relief-area',id)}catch{}setArea(id);setLastSync(0)}}/>}</Suspense></div>:<div className="panel placeholder">{tr("Connecting to relief service…")}</div>}
 </>} </div></WorkspaceNavigation.Provider></main>
 <footer className="site-footer">
   <div className="footer-brand">
     <strong><BrandMark size={24}/>Project Aanch</strong>
     <p>{tr("Winter relief coordination")}{area?' · '+area.name:''}</p>
   </div>
   <div className="footer-links" role="navigation" aria-label={tr("Footer workspaces")}>
     <JudgeLink/>
     <button onClick={showHome}>{tr("Home")}</button>
     {allowed.map(item=><button key={item.role} aria-current={!home&&item.role===role?'page':undefined}
       onClick={()=>changeRole(item.role)}>{item.nav}</button>)}
   </div>
   <button className="back-top" onClick={()=>{window.scrollTo(0,0);document.querySelector('h1')?.focus()}}>{tr("Back to top")} <ArrowUp size={16}/></button>
   <div className="footer-meta">
     <span><ShieldCheck size={16}/> {tr("Recipient identities stay private")}</span>
     {lastSync>0&&<span>{tr("Last sync")} {new Date(lastSync).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})} IST</span>}
   </div>
 </footer>{winter&&<WinterScene/>}<ScrollDock items={allowed} role={home?null:role} select={changeRole}/></div>
}
install()
createRoot(document.getElementById('root')!).render(<Suspense fallback={<StartupScreen/>}><App/></Suspense>)

import {tr} from '../i18n'
import {useEffect,useRef,useState} from 'react'
import {AlertCircle,CheckCircle2,LoaderCircle} from 'lucide-react'
export function useAction(){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
 const locked=useRef(false)
 async function run(fn:()=>Promise<string|void>){if(locked.current)return;locked.current=true;setBusy(true);setMessage('');setError('');try{const m=await fn();if(m)setMessage(m)}catch(e){setError(e instanceof Error?e.message:tr("Request failed. Try again."))}finally{locked.current=false;setBusy(false)}}
 function clearFeedback(){setError('');setMessage('')}
 return {run,busy,clearFeedback,feedback:<Feedback error={error} message={message} busy={busy}/>}
}
export function Feedback({error,message,busy}:{error?:string,message?:string,busy?:boolean}){
 if(!error&&!message&&!busy)return null
 return <div className={'feedback '+(error?'failure':'')} role={error?'alert':'status'}>{error?<AlertCircle size={16}/>:busy?<LoaderCircle className="spin" size={16}/>:<CheckCircle2 size={16}/>} {tr(error||message||"Updating…")}</div>
}
export function useClock(){const [now,setNow]=useState(Date.now()/1000);useEffect(()=>{const id=setInterval(()=>setNow(Date.now()/1000),1000);return ()=>clearInterval(id)},[]);return now}
export function secondsLeft(n:number){const secs=Math.max(0,Math.ceil(n));if(secs>=3600)return Math.floor(secs/3600)+'h '+Math.floor(secs%3600/60)+'m';return Math.floor(secs/60)+'m '+String(secs%60).padStart(2,'0')+'s'}

import {useEffect, useRef} from 'react'
import {ArrowRight, RotateCcw, X} from 'lucide-react'
import {demo, judgeMode} from '../services/api'
import parcel from '../art/parcel.svg'
import './judge.css'

const seenKey = 'aanch-judge-welcome-v1'
const host = 'd15vrqeui11i9.amplifyapp.com'
const liveUrl = 'https://main.' + host + '/'
const demoUrl = 'https://demo.' + host + '/'
export const offerDemo = !demo && location.origin + '/' === liveUrl

function remember(){
  try { localStorage.setItem(seenKey, 'seen') } catch { /* Storage may be disabled. */ }
}

export function JudgeLink(){
  return offerDemo ? <a lang="en" href={demoUrl} onClick={remember}>Judge demo <ArrowRight size={16}/></a> : null
}

export function JudgeWelcome(){
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const query = new URLSearchParams(location.search)
    if (!offerDemo || ['shelter','code','state','error'].some(key=>query.has(key))) return
    try { if (localStorage.getItem(seenKey)) return } catch { /* Allow a choice anyway. */ }
    dialog.current?.showModal()
  },[])
  function close(){
    remember()
    dialog.current?.close()
  }
  if (!offerDemo) return null
  return <dialog ref={dialog} lang="en" dir="ltr" className="judge-welcome"
    aria-labelledby="judge-title" aria-describedby="judge-info" onCancel={remember}>
    <button type="button" className="icon-button judge-close" aria-label="Close and stay on the live site" onClick={close}><X size={21}/></button>
    <img src={parcel} width="112" alt=""/>
    <h2 id="judge-title">Judging Project Aanch?</h2>
    <p id="judge-info">Explore all four roles without signing in. The demo uses sample data, so you can try a delivery without changing real supplies.</p>
    <a className="primary" href={demoUrl} onClick={close}>Open judge demo <ArrowRight size={20}/></a>
    <button type="button" className="small" onClick={close}>Stay on the live site</button>
    <p className="judge-note">Live donations, volunteer shifts and the War Room require sign-in. You can report a cold spot or find a shelter without an account.</p>
  </dialog>
}

export function JudgeBanner(){
  if (!judgeMode) return null
  function reset(){
    try { sessionStorage.removeItem('aanch-judge-session') } catch { /* In-memory session. */ }
    location.reload()
  }
  return <aside className="judge-banner" lang="en" dir="ltr">
    <strong>Judge demo</strong>
    <span>Switch roles in the menu. Use sample details only. No real deliveries or emails.</span>
    <button onClick={reset}><RotateCcw size={15}/> Restart demo</button>
    <a href={liveUrl}>Live site <ArrowRight size={16}/></a>
  </aside>
}

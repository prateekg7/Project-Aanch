import {Sandbox} from '../components/Handoffs'
import Impact from "../components/Impact"
import {ArrowRight, Gift, MapPin, Truck} from 'lucide-react'
import {tr,useLanguage} from '../i18n'
import type {Role} from '../types'
import winter from '../art/winter-giving.svg'
import parcel from '../art/parcel.svg'
import './home.css'

type Props = {
  open: (role:Role)=>void
  give: ()=>void
  restricted: boolean
  runner: boolean
  effects: boolean
}

export default function Home({open,give,restricted,runner,effects}:Props) {
  const language=useLanguage()
  return <div className="welcome view">
    <section className="winter-night">
      <img className="giving-scene" src={effects?winter:winter+'#still'} alt=""/>
      <div className="welcome-copy">
        <h1 tabIndex={-1}>{language==='en'
          ? <>Be a Santa<br/><em>for a stranger.</em></>
          : tr("Be a Santa for a stranger.")}</h1>
        <p>{tr("Help someone through a cold night. Give a winter kit, deliver supplies, or tell us where help is needed.")}</p>
        <div className="welcome-actions">
          <button onClick={give}><Gift/>{tr("Be a Santa")}</button>
          <button onClick={()=>open('CITIZEN')}><MapPin/>{tr("Report a cold spot")}</button>
        </div>
        {restricted && <p className="access-note" role="status">{tr("Verify your email and sign in again to give a kit. You can try the sample journey below.")}</p>}
      </div>
      <svg className="snowbank" viewBox="0 0 1440 84" preserveAspectRatio="none" aria-hidden="true">
        <path fill="currentColor" d="M0 10Q125 4 285 39T690 55Q824 40 950 52T1200 38Q1330 7 1440 17V85H0Z"/>
      </svg>
    </section>
    <Impact/><Sandbox/>
    <section className="warmth-story">
      <img src={parcel} alt=""/>
      <div>
        <h2>{tr("How warmth travels")}</h2>
        <p>{tr("Project Aanch connects neighbours, donors and volunteers across India. A report from a bus stop or a shelter helps local teams decide where blankets and warm clothes are needed most.")}</p>
        <p>{tr("Pledge a kit within your budget. A volunteer picks it up from a verified hub and confirms delivery without sharing anyone’s identity.")}</p>
        {runner && <button onClick={()=>open('RUNNER')}><Truck/>{tr("Volunteer for a delivery")}<ArrowRight size={19}/></button>}
      </div>
    </section>
  </div>
}

import {tr} from '../i18n'
import {createContext,useContext} from 'react'
import {Gift,MapPin,Truck} from 'lucide-react'
import type {Role} from '../types'

type Navigation = {allowed:readonly Role[], open:(role:Role)=>void}
export const WorkspaceNavigation=createContext<Navigation|null>(null)

export default function HelpActions({pledgesOpen,held,hasHub}:{hasHub:boolean,pledgesOpen:boolean,held:boolean}){
  const navigation=useContext(WorkspaceNavigation)
  if(!navigation)return null
  const {allowed,open}=navigation
  const donor=hasHub&&allowed.includes('SANTA')
  const runner=hasHub&&allowed.includes('RUNNER')
  return <div className="help-actions" role="group" aria-label={tr("Help tonight")}>
    {donor&&<button className="primary" onClick={()=>open('SANTA')}>
      <Gift size={20}/>{pledgesOpen?tr("Pledge a kit"):tr("View my pledge")}
    </button>}
    {runner&&<button className={donor?'small':'primary'} onClick={()=>open('RUNNER')}>
      <Truck size={20}/>{held?tr("Check my route"):tr("Plan a delivery")}
    </button>}
    <button className={runner||donor?'report-link':'primary'} onClick={()=>open('CITIZEN')}>
      <MapPin size={18}/>{tr("Report a cold spot")}
    </button>
  </div>
}

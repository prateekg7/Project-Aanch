import type {LucideIcon} from 'lucide-react'
import type {Role} from '../types'
import {FloatingDock} from './ui/floating-dock'

type Workspace = {role:Role, nav:string, icon:LucideIcon}

export default function WorkspaceDock({items, role, select}:{
  items:readonly Workspace[], role:Role|null, select:(role:Role)=>void
}) {
  const links = items.map(item=>({
    title:item.nav,
    icon:<item.icon aria-hidden="true" strokeWidth={1.8}/>,
    active:item.role===role,
    select:()=>select(item.role)
  }))
  return <FloatingDock items={links}/>
}

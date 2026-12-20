import {tr} from '../../i18n'
import {IconLayoutNavbarCollapse} from '@tabler/icons-react'
import {AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue} from 'motion/react'
import {useEffect, useRef, useState, type KeyboardEvent, type ReactNode} from 'react'
import './floating-dock.css'

export type DockItem = {
  title: string
  icon: ReactNode
  active: boolean
  select: () => void
}

const baseSize = 58

function IconContainer({item, mouseX}: {item: DockItem, mouseX: MotionValue<number>}) {
  const ref = useRef<HTMLButtonElement>(null)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const reduced = useReducedMotion()
  const distance = useTransform(mouseX, x => {
    const bounds = ref.current?.getBoundingClientRect()
    return bounds ? x - bounds.left - bounds.width / 2 : Infinity
  })
  const target = useTransform(distance, [-150, 0, 150], [baseSize, 86, baseSize])
  const size = useSpring(target, {mass: .1, stiffness: 150, damping: 12})
  return <motion.button
    type="button" ref={ref} className="dock-icon" aria-label={item.title}
    aria-current={item.active ? 'page' : undefined}
    style={{width: reduced ? baseSize : size, height: reduced ? baseSize : size}}
    onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)}
    onFocus={e=>setFocused(e.currentTarget.matches(':focus-visible'))}
    onBlur={()=>setFocused(false)} onClick={item.select}
  >
    <AnimatePresence>
      {(hovered || focused) && <motion.span className="dock-tooltip" aria-hidden="true"
        initial={{opacity:0, y:reduced ? 0 : 10}} animate={{opacity:1, y:0}}
        exit={{opacity:0}} transition={{duration:reduced ? 0 : .15}}>
        {item.title}
      </motion.span>}
    </AnimatePresence>
    {item.icon}
  </motion.button>
}

function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
  const current = buttons.indexOf(event.target as HTMLButtonElement)
  const destinations: Record<string,number> = {
    ArrowLeft:(current+buttons.length-1)%buttons.length,
    ArrowRight:(current+1)%buttons.length,
    Home:0,
    End:buttons.length-1
  }
  if (Object.hasOwn(destinations,event.key)) {
    event.preventDefault()
    buttons[destinations[event.key]].focus()
  }
}

function FloatingDockMobile({items}: {items: DockItem[]}) {
  const [open, setOpen] = useState(false)
  const reduced = useReducedMotion()
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(()=>{
    if (!open) return
    function dismiss(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return ()=>document.removeEventListener('pointerdown', dismiss)
  },[open])

  return <div ref={menu} className="mobile-dock"
    onBlur={e=>{if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)}}
    onKeyDown={e=>{
      if (e.key==='Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }}>
    <button ref={trigger} type="button" className="dock-icon dock-trigger"
      aria-label={open?tr("Close workspaces"):tr("Open workspaces")} aria-expanded={open}
      onClick={()=>setOpen(!open)}>
      <IconLayoutNavbarCollapse aria-hidden="true"/>
    </button>
    <AnimatePresence>
      {open && items.map((item,index)=>
        <motion.button type="button" key={item.title} className="dock-icon"
          aria-label={item.title} aria-current={item.active?'page':undefined}
          initial={{opacity:0,y:reduced?0:10}} animate={{opacity:1,y:0}}
          exit={{opacity:0,y:reduced?0:10,transition:{delay:reduced?0:index*.05}}}
          transition={{duration:reduced?0:.14,delay:reduced?0:(items.length-index-1)*.05}}
          onClick={()=>{setOpen(false);trigger.current?.focus();item.select()}}>
          {item.icon}<span className="dock-tooltip" aria-hidden="true">{item.title}</span>
        </motion.button>)}
    </AnimatePresence>
  </div>
}

export function FloatingDock({items}: {items: DockItem[]}) {
  const mouseX = useMotionValue(Infinity)
  return <nav className="workspace-dock" aria-label={tr("Workspaces")}>
    <div className="desktop-dock" onKeyDown={moveFocus}
      onMouseMove={e=>mouseX.set(e.clientX)} onMouseLeave={()=>mouseX.set(Infinity)}>
      {items.map(item=><IconContainer mouseX={mouseX} key={item.title} item={item}/>)}
    </div>
    <FloatingDockMobile items={items}/>
  </nav>
}

export default FloatingDock

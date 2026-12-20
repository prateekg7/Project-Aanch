import {tr} from '../i18n'
import {motion, useReducedMotion} from 'motion/react'
import {Check} from 'lucide-react'
import type {PropsWithChildren} from 'react'
import './roles.css'

export function Reveal({children, className='', delay=0}:PropsWithChildren<{className?:string, delay?:number}>) {
  const reduced = useReducedMotion()
  return <motion.div
    className={className}
    initial={reduced ? false : {opacity:0, y:18}}
    whileInView={{opacity:1, y:0}}
    viewport={{once:true, amount:'some'}}
    transition={{duration:reduced?0:.42, delay:reduced?0:delay, ease:[.22,1,.36,1]}}
  >{children}</motion.div>
}

export function ProgressSteps({steps, current}:{steps:string[], current:number}) {
  const reduced = useReducedMotion()
  return <ol className="role-steps" aria-label={tr("Progress")}>
    {steps.map((step,i)=><li key={step} aria-current={current===i?'step':undefined} data-reached={i<=current}>
      <span>{i<current?<Check size={15}/>:i+1}</span>
      {step}
      {i<steps.length-1&&<div><motion.i initial={false} animate={{scaleX:i<current?1:0}} transition={{duration:reduced?0:.4}}/></div>}
    </li>)}
  </ol>
}

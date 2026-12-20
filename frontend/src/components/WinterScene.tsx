import {useEffect,useRef} from 'react'
import {Snowflake} from 'lucide-react'

// Stable positions avoid restarting the snowfall during live updates.
const flakes = Array.from({length:84}, (_,i) => {
  const duration=10+i%14
  return {
    left: ((i*37)%103-3)+'%',
    width: (i%6===0?10+i%7:2+i%4)+'px',
    animationDuration: duration+'s',
    animationDelay: -(i*.618%1)*duration+'s',
    opacity: .4+(i%5)*.12
  }
})

export default function WinterScene(){
  const santa=useRef<HTMLImageElement>(null)
  useEffect(()=>{
    const image=santa.current!
    let frame=0
    function check(){
      frame=0
      const bounds=image.getBoundingClientRect()
      const controls='button,a,input,select,textarea,td,.map-controls'
      const obstructed=[.2,.5,.8].some(x=>[.25,.7].some(y=>
        document.elementFromPoint(bounds.left+bounds.width*x,bounds.top+bounds.height*y)?.closest(controls)
      ))
      image.classList.toggle('obstructed',obstructed)
    }
    function schedule(){
      if(!frame)frame=requestAnimationFrame(check)
    }
    const observer=new ResizeObserver(schedule)
    observer.observe(document.body)
    window.addEventListener('scroll',schedule,true)
    window.addEventListener('resize',schedule)
    return ()=>{
      observer.disconnect()
      window.removeEventListener('scroll',schedule,true)
      window.removeEventListener('resize',schedule)
      cancelAnimationFrame(frame)
    }
  },[])
  return <div className="winter-scene" aria-hidden="true">
    <div className="snowfall">
      {flakes.map((style,i)=><i key={i} style={style}>{i%6===0&&<Snowflake/>}</i>)}
    </div>
    <img ref={santa} className="campfire" src="/santa-fire.svg" alt="" width="260" height="176"/>
  </div>
}

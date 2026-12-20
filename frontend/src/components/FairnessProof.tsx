import {useMemo} from 'react'
import {Scale} from 'lucide-react'
import {tr} from '../i18n'
import type {Hub,Zone} from '../types'

const EXPOSURE_WEIGHT:Record<string,number>={OPEN_AIR:1.8,TENT:1.3,RAIN_BASERA:1.0}

function kmBetween(a:{lat:number,lng:number},b:{lat:number,lng:number}){
  const r=Math.PI/180
  const h=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lng-a.lng)*r/2)**2
  return 12742*Math.asin(Math.sqrt(Math.min(1,h)))
}

type Plan={
  total:number
  openAir:number
  indoor:number
  exposurePrevented:number
  byZone:Record<string,number>
}

function allocate(zones:Zone[],hubs:Hub[],mode:'naive'|'fair'):Plan{
  const budget=hubs.reduce((sum,h)=>sum+h.available_qty,0)
  const unmet=zones.map(z=>({z,need:Math.max(0,z.needed_kits-z.covered_kits-z.allocated_kits)}))
    .filter(item=>item.need>0)
  const byZone:Record<string,number>={}
  let remaining=budget
  let indoorAllocated=0
  let totalAllocated=0
  let openNeed=unmet.reduce((n,item)=>n+(item.z.exposure_type==='OPEN_AIR'?item.need:0),0)

  const available=hubs.filter(h=>h.available_qty>0)
  const ordered=[...unmet].sort((a,b)=>{
    return b.z.urgency_score-a.z.urgency_score
  })

  if(mode==='naive'){
    const stock=new Map(available.map(h=>[h.id,h.available_qty]))
    const pairs=available.flatMap(h=>unmet.map(item=>({h,item,km:kmBetween(h,item.z)})))
    for(const {h,item} of pairs.sort((a,b)=>a.km-b.km)){
      const left=stock.get(h.id)!
      const take=Math.min(left,item.need)
      if(!take)continue
      stock.set(h.id,left-take)
      byZone[item.z.id]=(byZone[item.z.id]||0)+take
      item.need-=take
      totalAllocated+=take
    }
  }else{
    // Round-robin pass prioritizing open-air exposure with 30% indoor cap when open-air demand exists.
    while(remaining>0){
      const before=remaining
      for(const item of ordered){
        if(remaining<=0||!item.need)continue
        if(openNeed>0&&item.z.exposure_type==='RAIN_BASERA'&&(indoorAllocated+1)*10>3*(totalAllocated+1))continue
        byZone[item.z.id]=(byZone[item.z.id]||0)+1
        item.need-=1
        if(item.z.exposure_type==='OPEN_AIR')openNeed-=1
        remaining-=1
        totalAllocated+=1
        if(item.z.exposure_type==='RAIN_BASERA')indoorAllocated+=1
      }
      if(before===remaining)break
    }
  }

  let openAir=0,indoor=0,exposurePrevented=0
  for(const item of unmet){
    const got=byZone[item.z.id]||0
    if(item.z.exposure_type==='OPEN_AIR')openAir+=got
    if(item.z.exposure_type==='RAIN_BASERA')indoor+=got
    const cold=item.z.temp_c==null?0.5:Math.max(0.1,(20-item.z.temp_c)/20)
    exposurePrevented+=got*(EXPOSURE_WEIGHT[item.z.exposure_type]??1)*(1+cold)
  }
  return {total:totalAllocated,openAir,indoor,exposurePrevented:Math.round(exposurePrevented*10)/10,byZone}
}

export default function FairnessProof({zones,hubs}:{zones:Zone[],hubs:Hub[]}){
  const result=useMemo(()=>{
    const unmetCount=zones.reduce((n,z)=>n+Math.max(0,z.needed_kits-z.covered_kits-z.allocated_kits),0)
    const stock=hubs.reduce((n,h)=>n+h.available_qty,0)
    if(!unmetCount||!stock)return null
    const naive=allocate(zones,hubs,'naive')
    const fair=allocate(zones,hubs,'fair')
    const lift=naive.exposurePrevented>0?Math.round((fair.exposurePrevented/naive.exposurePrevented)*100)/100:1
    const topOpen=zones.filter(z=>z.exposure_type==='OPEN_AIR'&&z.needed_kits>z.covered_kits+z.allocated_kits)
      .sort((a,b)=>b.urgency_score-a.urgency_score)[0]
    return {naive,fair,lift,topOpen}
  },[zones,hubs])

  if(!result)return null
  const {naive,fair,lift,topOpen}=result
  const openShift=fair.openAir-naive.openAir
  return <section className="panel fairness-proof" aria-label={tr("Fairness comparison")}>
    <div className="section-head">
      <div>
        <h2><Scale size={19}/> {tr("Fairness comparison")}</h2>
        <small>{tr("Estimated counterfactual on current demand and hub stock")}</small>
      </div>
      <span className="tag">{lift.toFixed(2)}× {tr("exposure priority")}</span>
    </div>
    <div className="fairness-grid">
      <article>
        <h3>{tr("Naive nearest-first")}</h3>
        <dl>
          <div><dt>{tr("Open-air kits")}</dt><dd>{naive.openAir}</dd></div>
          <div><dt>{tr("Indoor shelter kits")}</dt><dd>{naive.indoor}</dd></div>
          <div><dt>{tr("Weighted exposure score")}</dt><dd>{naive.exposurePrevented}</dd></div>
        </dl>
        {topOpen&&<p>{topOpen.name}: <b>{naive.byZone[topOpen.id]||0}</b> {tr("kits")}</p>}
      </article>
      <article className="fair-chosen">
        <h3>Project Aanch</h3>
        <dl>
          <div><dt>{tr("Open-air kits")}</dt><dd>{fair.openAir}</dd></div>
          <div><dt>{tr("Indoor shelter kits")}</dt><dd>{fair.indoor}</dd></div>
          <div><dt>{tr("Weighted exposure score")}</dt><dd>{fair.exposurePrevented}</dd></div>
        </dl>
        {topOpen&&<p>{topOpen.name}: <b>{fair.byZone[topOpen.id]||0}</b> {tr("kits")}</p>}
      </article>
    </div>
    <p className="fairness-note">
      {openShift>0
        ? <><b>+{openShift}</b> {tr("more kits directed to open-air stops with the same stock.")}</>
        : openShift<0?<>{Math.abs(openShift)} {tr("fewer kits directed to open-air stops.")}</>:tr("Current hub stock covers open-air demand equally under both plans.")}
      {' '}{tr("Applies exposure weights and the 30% indoor cap when open-air demand exists.")}
    </p>
  </section>
}

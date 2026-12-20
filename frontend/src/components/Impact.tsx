import {useEffect,useState} from 'react'
import {MapPinned,PackageCheck,UsersRound} from 'lucide-react'
import {tr,useLanguage} from '../i18n'
import {client} from '../services/api'

type Totals = {kits:number, volunteers:number, cities:number}
const sample:Totals = {kits:2840,volunteers:186,cities:42}
const fetchCounts = client('','CITIZEN')

export default function Impact(){
  const language=useLanguage()
  const [live,setLive]=useState<Totals>()
  const [failed,setFailed]=useState(false)
  const [showZeros,setShowZeros]=useState(false)
  useEffect(()=>{
    let disposed=false, busy=false
    async function refresh(){
      if(document.hidden||busy)return
      busy=true
      try {
        const counts=await fetchCounts<Totals>('/areas?view=impact')
        if(![counts.kits,counts.volunteers,counts.cities].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error()
        if(!disposed){setLive(counts);setFailed(false)}
      }catch{if(!disposed)setFailed(true)}
      finally{busy=false}
    }
    refresh()
    const timer=setInterval(refresh,60_000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[])
  const empty=live?.kits===0&&live.volunteers===0
  const preview=empty&&!showZeros&&!failed
  const values=preview?sample:live
  const format=new Intl.NumberFormat(language+'-IN')
  const metrics=[
    {label:tr("Kits delivered"),value:values?.kits,Icon:PackageCheck},
    {label:tr("Active volunteers"),value:values?.volunteers,Icon:UsersRound},
    {label:tr("Cities covered"),value:live?.cities||values?.cities,Icon:MapPinned},
  ]
  return <section className="impact">
    <div className="impact-heading">
      <h2>{preview?tr("Impact preview"):failed?tr("Community impact"):tr("Live impact")}</h2>
      <p role="status">{failed?tr("Live updates unavailable"):preview
        ?live?.cities?tr("Sample kit and volunteer counts. City coverage is real."):tr("Sample figures")
        :tr("Volunteers on open routes and cities in our directory.")}</p>
      {empty&&!failed&&<button onClick={()=>setShowZeros(!showZeros)}>{preview?tr("Show live counts"):tr("Show sample counts")}</button>}
    </div>
    <dl>{metrics.map(({label,value,Icon})=><div key={label}>
      <dt><Icon aria-hidden="true"/>{label}</dt>
      <dd key={value}>{value===undefined?'—':format.format(value)}</dd>
    </div>)}</dl>
  </section>
}

/**
 * OPTIONAL & EASILY REMOVABLE FEATURE: Awaz Pin (Voice-to-Draft Cold-Spot Reporting)
 *
 * To disable without deleting code:
 *   Set VITE_ENABLE_AWAZ_PIN=false in your build environment.
 *
 * To remove completely from the project:
 *   1. Delete frontend/src/components/AwazPin.tsx
 *   2. Remove the single `import AwazPin` line and `<AwazPin .../>` line in frontend/src/pages/Citizen.tsx
 *   (Zero backend endpoints, zero audio storage, zero shared state changes.)
 */
import {useEffect,useMemo,useRef,useState} from 'react'
import {Check,Mic,MicOff} from 'lucide-react'
import {tr,useLanguage} from '../i18n'
import {landmarks} from './reportDraft'

export const AWAZ_ENABLED = import.meta.env.VITE_ENABLE_AWAZ_PIN !== 'false'

type ParsedDraft={
  text:string
  count?:number
  exposure?:'OPEN_AIR'|'TENT'|'RAIN_BASERA'
  landmark?:[string,string,number,number]
}

type SpeechRecEvent={results:ArrayLike<ArrayLike<{transcript:string}>>}
type SpeechRec={
  lang:string
  interimResults:boolean
  maxAlternatives:number
  onresult:((e:SpeechRecEvent)=>void)|null
  onerror:((e:{error?:string})=>void)|null
  onend:(()=>void)|null
  start:()=>void
  abort?:()=>void
  stop:()=>void
}

const SPEECH_LOCALES:Record<string,string>={
  en:'en-IN',hi:'hi-IN',bn:'bn-IN',ta:'ta-IN',te:'te-IN',mr:'mr-IN',
  gu:'gu-IN',pa:'pa-IN',ur:'ur-IN',kn:'kn-IN',ml:'ml-IN',or:'or-IN',as:'as-IN',ne:'ne-NP',
}

const NUMBER_WORDS:[string,number][]=[
  ['एक',1],['ek',1],['one',1],['single',1],
  ['दो',2],['do',2],['two',2],['couple',2],
  ['तीन',3],['teen',3],['three',3],
  ['चार',4],['char',4],['chaar',4],['four',4],
  ['पाँच',5],['पांच',5],['paanch',5],['panch',5],['five',5],
  ['छह',6],['छः',6],['chhe',6],['six',6],
  ['सात',7],['saat',7],['seven',7],
  ['आठ',8],['aath',8],['eight',8],
  ['नौ',9],['nau',9],['nine',9],
  ['दस',10],['das',10],['ten',10],
  ['बारह',12],['barah',12],['twelve',12],
  ['पंद्रह',15],['pandrah',15],['fifteen',15],
  ['बीस',20],['bees',20],['twenty',20],
]

export function parseTranscript(raw:string,areaId:string):ParsedDraft{
  const lower=raw.toLowerCase().replace(/[०-९]/g,d=>String(d.charCodeAt(0)-0x966))
  const words=lower.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
  const numbers=new Map(NUMBER_WORDS)
  const counts=words.flatMap((word,i)=>{
    const value=/^\d{1,3}$/.test(word)?Number(word):numbers.get(word)
    if(!value||value>500)return []
    const context=words[i+1]||''
    const explicit=/^(people|persons?|men|women|children|families|log|logon|लोग|लोगों|व्यक्ति|बच्चे|आदमी)$/.test(context)
    if(!explicit&&(word==='do'||/^(gate|गेट|platform|sector|road|number|no)$/.test(words[i-1]||'')))return []
    return [{value,explicit}]
  })
  const people=counts.filter(c=>c.explicit)
  const count=people.length===1?people[0].value:counts.length===1?counts[0].value:undefined
  const has=(list:string)=>list.split(' ').some(word=>words.includes(word))
  let exposure:ParsedDraft['exposure']
  if(has('बाहर bahar outside खुले open footpath फुटपाथ'))exposure='OPEN_AIR'
  else if(has('basera बसेरा shelter आश्रय'))exposure='RAIN_BASERA'
  else if(has('tent तंबू तम्बू shed शेड tarp तिरपाल tin'))exposure='TENT'
  else if(has('flyover फ़्लाईओवर gate गेट road सड़क stand स्टैंड'))exposure='OPEN_AIR'

  const matches=(landmarks[areaId]??[]).filter(place=>[place[0],place[1]].some(name=>{
    const tokens=name.toLowerCase().split(/\s+/)
    return tokens.every(t=>words.includes(t))
  }))
  return {text:raw.trim(),count,exposure,landmark:matches.length===1?matches[0]:undefined}
}

export default function AwazPin({areaId,onApply}:{
  areaId:string
  onApply:(patch:{lat?:number,lng?:number,count?:string,exposure?:'OPEN_AIR'|'TENT'|'RAIN_BASERA'})=>void
}){
  const lang=useLanguage()
  const [listening,setListening]=useState(false)
  const [draft,setDraft]=useState<ParsedDraft|null>(null)
  const [note,setNote]=useState('')
  const recRef=useRef<SpeechRec|null>(null)

  const Ctor=useMemo(()=>{
    const w=window as unknown as {SpeechRecognition?:new()=>SpeechRec,webkitSpeechRecognition?:new()=>SpeechRec}
    return w.SpeechRecognition||w.webkitSpeechRecognition||null
  },[])

  useEffect(()=>()=>{
    const rec=recRef.current
    if(!rec)return
    rec.onresult=rec.onerror=rec.onend=null
    if(rec.abort)rec.abort()
    else rec.stop()
  },[])

  if(!AWAZ_ENABLED)return null

  function start(){
    if(!Ctor){
      setNote(tr("Voice input is unavailable in this browser. Type or tap the map instead."))
      return
    }
    setNote('')
    setDraft(null)
    const rec=new Ctor()
    rec.lang=SPEECH_LOCALES[lang]||'hi-IN'
    rec.interimResults=false
    rec.maxAlternatives=1
    rec.onresult=e=>{
      const transcript=e.results?.[0]?.[0]?.transcript||''
      if(transcript)setDraft(parseTranscript(transcript,areaId))
      else setNote(tr("No speech detected. Try again or enter details manually."))
    }
    rec.onerror=()=>{
      setNote(tr("Could not capture voice clearly. Try again or enter details manually."))
      setListening(false)
    }
    rec.onend=()=>setListening(false)
    recRef.current=rec
    try{
      setListening(true)
      rec.start()
    }catch{
      setListening(false)
      setNote(tr("Voice input is unavailable in this browser. Type or tap the map instead."))
    }
  }

  function stop(){
    recRef.current?.stop()
    setListening(false)
  }

  return <div style={{border:'1px dashed var(--line,rgba(255,255,255,.22))',padding:'10px 12px',margin:'10px 0',display:'grid',gap:8}}>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
      <button type="button" className={'small '+(listening?'primary':'')} onClick={listening?stop:start}>
        {listening?<MicOff size={16}/>:<Mic size={16}/>}
        {listening?tr("Stop listening"):tr("Speak report draft")}
      </button>
      <small style={{opacity:.8}}>{tr("Your browser may send audio to its speech service. Project Aanch does not save recordings.")}</small>
    </div>
    {note&&<small role="status">{note}</small>}
    {draft&&<div style={{display:'grid',gap:6,fontSize:'.9rem'}} role="status">
      <p style={{margin:0}} dir="auto">“{draft.text}”</p>
      <small>
        {[
          draft.landmark?draft.landmark[lang==='hi'?1:0]:tr("No landmark matched"),
          draft.count?draft.count+' '+tr("people"):'',
          draft.exposure?tr(draft.exposure==='OPEN_AIR'?'Open air':draft.exposure==='TENT'?'Tent or tin shed':'Rain Basera'):'',
        ].filter(Boolean).join(' · ')}
      </small>
      <div className="button-line">
        <button type="button" className="small primary" disabled={!draft.landmark&&!draft.count&&!draft.exposure} onClick={()=>{
          onApply({
            ...(draft.landmark?{lat:draft.landmark[2],lng:draft.landmark[3]}:{}),
            ...(draft.count?{count:String(draft.count)}:{}),
            ...(draft.exposure?{exposure:draft.exposure}:{}),
          })
          setDraft(null)
          setNote(tr("Draft updated. Verify the location before submitting."))
        }}><Check size={15}/> {tr("Apply to draft")}</button>
        <button type="button" className="small" onClick={()=>setDraft(null)}>{tr("Cancel")}</button>
      </div>
    </div>}
  </div>
}

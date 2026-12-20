import {Languages,ChevronDown} from 'lucide-react'
import {useState} from 'react'
import {changeLanguage,languages,tr,useLanguage,type Language} from '../i18n'

export default function LanguagePicker(){
  const active=useLanguage()
  const [failed,setFailed]=useState(false)
  return <label className="language-picker">
    <Languages size={19} aria-hidden/>{languages[active]}<ChevronDown size={15} aria-hidden/>
    <select aria-label={tr('Choose a language')} value={active} onChange={e=>{
      setFailed(false)
      changeLanguage(e.target.value as Language).catch(()=>setFailed(true))
    }}>
      {Object.entries(languages).map(([code,name])=>
        <option key={code} value={code} lang={code} dir="auto">{name}</option>)}
    </select>
    {failed&&<small role="alert">{tr('Retry connection')}</small>}
  </label>
}

import {useSyncExternalStore} from 'react'

export const languages = {
  en:'English',as:'অসমীয়া',bn:'বাংলা',brx:'बड़ो',doi:'डोगरी',gu:'ગુજરાતી',hi:'हिन्दी',
  kn:'ಕನ್ನಡ',ks:'کٲشُر',kok:'कोंकणी',mai:'मैथिली',ml:'മലയാളം',mni:'ꯃꯤꯇꯩꯂꯣꯟ',
  mr:'मराठी',ne:'नेपाली',or:'ଓଡ଼ିଆ',pa:'ਪੰਜਾਬੀ',sa:'संस्कृतम्',sat:'ᱥᱟᱱᱛᱟᱲᱤ',
  sd:'سنڌي',ta:'தமிழ்',te:'తెలుగు',ur:'اردو'
}
export type Language=keyof typeof languages
const packs=import.meta.glob<Record<string,string>>('./locales/*.json',{import:'default'})
const subscribers=new Set<()=>void>()
let current:Language='en'
let messages:Record<string,string>={}
let request=0
function subscribe(fn:()=>void){
  subscribers.add(fn)
  return ()=>{subscribers.delete(fn)}
}
export const useLanguage=()=>useSyncExternalStore(subscribe,()=>current)
export function tr(key:string){
  return Object.hasOwn(messages,key)?messages[key]:key
}
export async function changeLanguage(code:Language){
  const id=++request
  const next=code==='en'?{}:await packs['./locales/'+code+'.json']()
  if(request!==id)return
  messages=next
  current=code
  document.documentElement.lang=code
  document.documentElement.dir=['ur','ks','sd'].includes(code)?'rtl':'ltr'
  try{localStorage.setItem('relief-language',code)}catch{/* Session only */}
  subscribers.forEach(refresh=>refresh())
}
try{
  const saved=localStorage.getItem('relief-language')
  if(saved&&Object.hasOwn(languages,saved))void changeLanguage(saved as Language).catch(()=>{})
}catch{/* Keep English when storage is unavailable. */}

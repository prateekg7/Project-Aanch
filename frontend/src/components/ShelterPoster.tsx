import qrcode from 'qrcode-generator'
import {QrCode} from 'lucide-react'
import {tr,useLanguage} from '../i18n'
import type {Entrance} from './Volunteers'

type PosterPlace={id:string,name:string,address:string,city:string,state:string,category:string}

function qrSvgElement(url:string):SVGSVGElement{
  const qr=qrcode(0,'M')
  qr.addData(url)
  qr.make()
  const count=qr.getModuleCount()
  const margin=4
  const size=count+margin*2
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox',`0 0 ${size} ${size}`)
  svg.setAttribute('width','220')
  svg.setAttribute('height','220')
  svg.setAttribute('role','img')
  svg.setAttribute('aria-label',url)
  const bg=document.createElementNS(ns,'rect')
  bg.setAttribute('width',String(size))
  bg.setAttribute('height',String(size))
  bg.setAttribute('fill','#ffffff')
  svg.append(bg)
  const path=document.createElementNS(ns,'path')
  let d=''
  for(let r=0;r<count;r++){
    for(let c=0;c<count;c++){
      if(qr.isDark(r,c))d+=`M${c+margin},${r+margin}h1v1h-1z`
    }
  }
  path.setAttribute('d',d)
  path.setAttribute('fill','#111111')
  svg.append(path)
  return svg
}

export function printDoorPoster(place:PosterPlace,entry:Entrance|undefined,lang:string,stampFn:(t:number)=>string){
  const url=`${location.origin}/?shelter=${encodeURIComponent(place.id)}`
  const both=(key:string)=>lang==='en'||tr(key)===key?key:`${tr(key)} / ${key}`
  const poster=document.createElement('section')
  poster.className='print-slip door-poster'
  poster.lang=lang

  const add=(tag:string,text:string,cls?:string)=>{
    const el=document.createElement(tag)
    el.textContent=text
    if(cls)el.className=cls
    el.dir='auto'
    poster.append(el)
    return el
  }

  const logo=document.createElement('img')
  logo.src='/logo.svg'
  logo.width=64
  logo.height=64
  logo.alt=''
  logo.style.margin='0 auto'
  poster.append(logo)
  add('small','Project Aanch · '+both('Shelter door poster'),'poster-kicker')
  add('h1',place.name||place.address)
  if(place.name&&place.address)add('p',place.address)
  add('p',[place.category,place.city,place.state].filter(Boolean).join(' · '))
  if(entry){
    if(entry.disputed)add('p',both('Closure reported. Check before travelling.'),'poster-warn')
    add('h2',both('Verified entrance')+' · '+entry.landmark)
    add('p',`${both(entry.service)} · ${both('Step-free access')}: ${both(entry.stepFree)}`)
    add('p',`${both('Verified')} ${stampFn(entry.verified)} · ${both('Until')} ${stampFn(entry.until)}`)
  }else{
    add('p',both('Entrance unconfirmed'))
  }

  const qrWrap=document.createElement('div')
  qrWrap.className='poster-qr'
  qrWrap.append(qrSvgElement(url))
  const caption=document.createElement('p')
  caption.textContent=both('Scan to check door status or report a closure')
  qrWrap.append(caption)
  const linkText=document.createElement('small')
  linkText.textContent=url
  qrWrap.append(linkText)
  poster.append(qrWrap)

  add('small',both('Confirm services and opening hours before travelling.')+' · '+place.id)
  document.body.append(poster)
  try{window.print()}finally{poster.remove()}
}

export function DoorPosterButton({place,entry,stampFn}:{place:PosterPlace,entry?:Entrance,stampFn:(t:number)=>string}){
  const lang=useLanguage()
  return <button type="button" onClick={()=>printDoorPoster(place,entry,lang,stampFn)}>
    <QrCode size={17}/>{tr("Print door poster (QR)")}
  </button>
}

const ink='#102e2d', pine='#22765b', snow='#fff4d8', berry='#db354b', light='#ffce68'

function Pine({x,y,size=1}:{x:number,y:number,size?:number}){
  return <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path stroke={ink} strokeWidth="5" d="M0 0v-19"/>
    <path fill={pine} d="M0-82l-17 34h7l-14 24h9L-30-8h60L15-24h9L10-48h7Z"/>
    <path fill={snow} d="M0-82l-13 26 13-6 13 6zM-14-41l-6 11 19-7 20 7-5-11-15-4z"/>
  </g>
}

function Parcel({x,y,index}:{x:number,y:number,index:number}){
  return <g transform={`translate(${x} ${y})`}>
    <g className="unload" style={{animationDelay:index*28+'ms'}}>
      <path fill={index%2?pine:berry} stroke={ink} strokeWidth="2" d="M0 0h34v24H0z"/>
      <path stroke={snow} strokeWidth="4" d="M16 1v22M1 8h32"/>
      <path stroke={light} strokeWidth="3" fill="none" d="M16 0Q0-15 8-6L16 0Q33-15 25-6Z"/>
    </g>
  </g>
}

type Scene='hub'|'report'|'runner'|'gift'|'fog'
export function FieldScene({scene,count=0,setting='',mist=0}:{scene:Scene,count?:number,setting?:string,mist?:number}){
  const report=scene==='report', road=scene==='runner'||scene==='fog'
  const car=scene==='fog'||setting==='HATCHBACK'
  return <svg className={'field-scene '+scene} viewBox="0 0 520 154" aria-hidden="true">
    <path fill="#86c6b7" opacity=".23" d="M0 130Q48 24 103 66T245 38Q330-17 418 59T520 120V142H0Z"/>
    <circle cx="414" cy="44" r="30" fill={light}/>
    <path fill="#539e88" opacity=".45" d="M0 127L110 49l72 53 79-55 54 46 54-32 151 73z"/>
    <path fill={snow} d="M83 68l27-19 25 19-18-5-6 8-10-9zM235 65l26-18 25 22-22-8-6 6-8-7z"/>
    <Pine x={53} y={132} size={1.18}/><Pine x={93} y={132} size={.72}/>
    <Pine x={469} y={127} size={1.1}/><Pine x={437} y={130} size={.64}/>
    <path fill={snow} d="M0 124q103 6 169-3t156-1q80 9 195 2v16H0Z"/>
    <path fill="var(--accent)" d="M0 136h520l-56 4H92zM192 145h137l-20 3H215z"/>
    {road?<g>
      {[125,368].map(x=><g key={x} transform={`translate(${x} 0)`}>
        <path fill="none" stroke={ink} strokeWidth="5" d="M0 133V45Q0 29 20 32"/>
        <path fill={light} opacity=".42" d="M20 34l-26 96h87z"/>
        <path fill={ink} d="M8 36q9-17 25 0z"/>
      </g>)}
      <g key={setting} className="arrive">
        {car?<><path fill={berry} stroke={ink} strokeWidth="4" d="M172 124V78h87l28 23 25 4 5 19Z"/>
          <path fill={snow} d="M244 84h13l20 17h-33Z"/><path stroke={snow} strokeWidth="5" d="M179 101h54"/>
          <Parcel x={186} y={52} index={0}/><Parcel x={222} y={52} index={1}/></>
        :<><path fill={berry} stroke={ink} strokeWidth="6" d="M206 121l-18-28h42l11 18h15l10-33h-12m12 0 20 43H206Z"/>
          <Parcel x={184} y={66} index={0}/></>}
        {(car?[198,289]:[206,286]).map(x=><circle key={x} cx={x} cy="123" r="11" fill={snow} stroke={ink} strokeWidth="7"/>)}
        <path fill={light} opacity=".8" d={car?'M312 109l93-16v38z':'M273 85l110-12v52z'}/>
      </g>
      <g opacity={mist*.88} className="mist" stroke="#e4f2ea" strokeWidth="21" strokeLinecap="round">
        <path d="M44 59h281m-177 21h343M65 102h198m-69 19h273"/>
      </g>
    </g>:<>
      {setting==='TENT'?<path fill={berry} stroke={ink} strokeWidth="4" d="M118 134L186 47l75 87h-54l-21-53-19 53Z"/>:
       setting!=='OPEN_AIR'&&<g>
        <path fill={pine} stroke={ink} strokeWidth="3" d="M132 133V72l66-41 65 41v61Z"/>
        <path fill={berry} stroke={ink} strokeWidth="3" d="M112 80l86-58 85 58-18 2-67-42-67 42Z"/>
        <path fill={snow} d="M111 78l87-62 86 62-86-50z"/>
        <path fill={ink} d="M177 134V83h42v51Z"/><path fill={light} d="M140 86h25v24h-25zM231 86h23v24h-23z"/>
        <path stroke={ink} strokeWidth="3" d="M152 86v24m90-24v24M140 98h114"/>
        <circle cx="198" cy="61" r="10" fill={snow}/><path stroke={berry} strokeWidth="4" d="M198 54v14m-7-7h14"/>
       </g>}
      {report?<>
        <g key={setting} className="unload"><path fill={berry} d="M331 78Q285 30 331 19Q377 30 331 78"/><circle fill={snow} cx="331" cy="42" r="10"/></g>
        {Array.from({length:Math.min(6,count)},(_,i)=><g key={i} transform={`translate(${272+i*24} 132)`}>
          <g className="unload"><path stroke={ink} strokeWidth="5" d="M-5 0v-16M5 0v-16"/>
          <path fill={i%2?berry:pine} d="M-11-10q2-35 11-31 9-4 11 31Z"/>
          <circle cy="-39" r="8" fill={ink}/><path fill={light} d="M-10-39q9-21 20 0zM-9-33H9v5H-9z"/></g>
        </g>)}
      </>:Array.from({length:Math.min(12,count)},(_,i)=><Parcel key={i} x={276+i%4*36} y={108-Math.floor(i/4)*28} index={i}/>)}
    </>}
  </svg>
}

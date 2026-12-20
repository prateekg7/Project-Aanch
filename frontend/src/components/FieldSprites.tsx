const ink='#101e1c', cream='#fff3d7', mint='#8ce0b3', red='#fa5062'

function Sparkles(){
  return <path className="sparkles" fill="none" stroke="var(--accent)" strokeWidth="3" d="M42 61v25m-12-12h24M297 22v18m-9-9h18M321 87v29m-14-14h28"/>
}

export function PackingSprite({count,ready}:{count:number,ready:boolean}){
  return <svg className="packing-art field-sprite" viewBox="0 0 360 221" aria-hidden="true">
    <Sparkles/>
    <g stroke={ink} strokeWidth="3" strokeLinejoin="round">
      <path fill="#c03244" d="M72 102l91-33 126 26-83 54z"/>
      <path fill={cream} d="M72 102l91-33-21-26-89 28zM163 69l126 26 17-29-120-27z"/>
      {Array.from({length:count},(_,i)=><g key={i} transform={'translate(0 '+(-i*19)+')'}>
        <g className="fold">
          <path fill={[mint,cream,red,'#4abc93'][i%4]} d="M104 112q-7-7 1-17l55-22 96 16q10 9 0 21l-56 23z"/>
          <path d="M105 97l94 20 58-24m-58 24v16" fill="none"/>
          <path d="M136 84l91 20m-80-25 91 21" fill="none" strokeWidth="5" stroke="#1a6a53"/>
        </g>
      </g>)}
      <path fill={red} d="M72 102l128 29v80L72 177z"/>
      <path fill="#ad2943" d="M200 131l89-36v77l-89 39z"/>
      <path fill={cream} d="M72 102l128 29-26 30-128-33zm128 29 89-36 24 25-87 45z"/>
      <path fill="#185e48" d="M117 112l27 6-26 29-27-7zM117 147l27 7v42l-27-7z"/>
      <path fill="#f6ca94" d="M229 174l43-19v17l-43 19z"/>
      {ready&&<g className="seal"><circle cx="193" cy="125" r="26" fill={mint}/><path d="M181 124l9 10 17-20" fill="none" strokeWidth="6"/></g>}
    </g>
  </svg>
}

export function LocationSprite({selected,sent}:{selected:boolean,sent:boolean}){
  return <svg className="location-art field-sprite" viewBox="0 0 110 94" aria-hidden="true">
    <g stroke={ink} strokeWidth="2.5" strokeLinejoin="round">
      <path fill={mint} d="M5 79l10-41 27-10 28 11 24-10 11 43-32 12-33-11z"/>
      <path stroke={cream} strokeWidth="6" fill="none" d="M12 57l28-10 32 17 25-11M27 72l13-25"/>
      <path fill="none" d="M42 28l-2 45m30-34 3 45"/>
      <ellipse className="signal" cx="56" cy="58" rx="17" ry="7" stroke="var(--red)" fill="none"/>
      <g className="beacon">
        <path fill={sent?mint:selected?red:cream} d="M56 59Q16 14 56 6Q96 14 56 59Z"/>
        {sent?<path d="M47 25l7 6 12-14" strokeWidth="4" fill="none"/>:<circle cx="56" cy="25" r="7" fill={selected?cream:red}/>}
      </g>
    </g>
  </svg>
}

export function DepotSprite({loaded=false}:{loaded?:boolean}){
  return <svg className="depot-art field-sprite" viewBox="0 0 360 214" aria-hidden="true">
    <Sparkles/>
    <g stroke={ink} strokeWidth="3" strokeLinejoin="round">
      <path d="M13 191h334m-282 11h131m35 0h44" stroke="#5b9985"/>
      <path fill="#18604c" d="M30 189V78l88-56 88 56v111z"/>
      <path fill={cream} d="M20 77l98-61 98 61-8 12-90-54-90 54z"/>
      <path fill={mint} d="M47 91h142v98H47z"/>
      <path fill="#102c26" d="M61 104h114v85H61z"/>
      <path fill="none" stroke={mint} d="M62 115h112m-112 10h112"/>
      <circle cx="118" cy="68" r="15" fill={red}/>
      <path d="M118 58v20m-10-10h20" stroke={cream} strokeWidth="5"/>
      {[0,1,2].map(i=><g key={i} transform={'translate('+(i===1?109:70)+' '+(i===2?131:160)+')'}>
        <path fill={i===2?red:cream} d="M0 0h38v29H0z"/><path fill={mint} d="M15 0h8v29h-8z"/>
      </g>)}
      <g className="porter">
        <path d="M256 132l-6 45-11 5v7h26l8-42 12 31-6 5v6h27l-13-57z" fill="#23544a"/>
        <path fill={red} d="M245 77q49-18 52 26l6 40h-62z"/>
        <path fill="#edaf83" d="M242 49h36v21q-21 21-36-1z"/>
        <path d="M234 53q1-28 25-28t25 28z" fill={red}/>
        <path fill={cream} d="M231 47h55v10h-55z"/>
        <circle cx="257" cy="23" r="7" fill={cream}/>
        <circle cx="250" cy="63" r="1.6"/>
        <path fill={mint} d="M242 72l41 4-4 14-39-6z"/>
        <path fill="none" stroke={cream} strokeWidth="6" d="M246 125h52"/>
        <g className={loaded?'':'load-bundle'}>
          <path fill={cream} d="M198 90h57v43h-57z"/>
          <path fill="#247556" d="M218 90h12v43h-12z"/>
          <path d="M277 99l-7 19h-27" fill="none" strokeWidth="20" strokeLinecap="round"/>
          <path d="M277 99l-7 19h-27" fill="none" stroke={red} strokeWidth="14" strokeLinecap="round"/>
          <path fill={mint} d="M248 109v18h-12q-14-10 1-18z"/>
        </g>
      </g>
    </g>
  </svg>
}

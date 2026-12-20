// Public sample landmarks only. Never derive this index from private dispatch data.
type Landmark=[string,string,number,number]
export const landmarks:Record<string,Landmark[]>={
  delhi:[
    ['Connaught Place','कनॉट प्लेस',28.6328,77.2197],
    ['India Gate','इंडिया गेट',28.6129,77.2295],
    ['New Delhi Railway Station','नई दिल्ली रेलवे स्टेशन',28.6425,77.2195],
    ['AIIMS Metro','एम्स मेट्रो',28.5689,77.2077]
  ],
  lucknow:[
    ['Charbagh Railway Station','चारबाग रेलवे स्टेशन',26.8317,80.9195],
    ['Hazratganj','हज़रतगंज',26.8492,80.9466],
    ['Rumi Darwaza','रूमी दरवाज़ा',26.8692,80.9127]
  ],
  patna:[
    ['Patna Junction','पटना जंक्शन',25.6026,85.1373],
    ['Gandhi Maidan','गांधी मैदान',25.6173,85.1454],
    ['Patna Museum','पटना संग्रहालय',25.6121,85.1314]
  ]
}

export type Draft={pin?:[number,number],count:string,exposure:string}

export function readDraft(key:string):Draft|null{
  try{
    const saved=JSON.parse(sessionStorage.getItem(key)||localStorage.getItem('device:'+key)||'null')
    if(!saved||typeof saved.count!=='string'||!['OPEN_AIR','TENT','RAIN_BASERA'].includes(saved.exposure))return null
    if(saved.pin&&(!Array.isArray(saved.pin)||saved.pin.length!==2||!saved.pin.every(Number.isFinite)))return null
    return saved
  }catch{return null}
}

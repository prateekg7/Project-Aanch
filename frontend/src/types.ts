import {tr} from './i18n'
export type Role='COORDINATOR'|'RUNNER'|'SANTA'|'CITIZEN'
export type Area={live?:boolean,aliases?:string,id:string,name:string,state:string,sample?:boolean,lat:number,lng:number}
export type HubChoice={id:string,name:string}
export type Hub=HubChoice & {version:number,counted_at?:number,lat:number,lng:number,available_qty:number,reserved_qty:number,awaiting_runner?:number}
export type Zone={id:string,name:string,lat:number,lng:number,exposure_type:string,urgency_score:number,aqi_est:number|null,pm25?:number|null,temp_c:number|null,confidence_pct:number,latest_station_at?:number|null,latest_station_km?:number|null,needed_kits:number,covered_kits:number,allocated_kits:number,status:string}
export type Settings={policy:'HOLD'|'WARN',threshold_m:number,visibility_m:number|null,cutoff_at:number,source:string}
export type Cell={est_people:number,exposure_type:string,id:string,lat:number,lng:number,status:string,count:number}
export type Stop={zone_id:string,name:string,kit_ids:string[],quantity:number,delivered_at?:number}
export type Route={road?:{seconds:number,metres:number},hub_id:string,vehicle_type:string,kit_ids:string[],versions:Record<string,number>,stops:Stop[],distance_km:number,kit_count:number}
export type Lease={contents?:Record<string,string[]>,id:string,status:string,vehicle_type?:string,hub_id:string,ttl:number,kit_count?:number,kit_ids?:string[],stops?:Stop[]}
export type StationRing={lat:number,lng:number,aqi:number,pm25?:number|null,observed_at:number,age_min:number,distance_km:number,confidence_pct:number,radius_m:number,name:string,provider:string}
export type ForecastHour={time:number,visibility?:number,temperature_2m?:number,apparent_temperature?:number,pm2_5?:number}
export type CircleSummary={circle_id:string,total:number,delivered:number,active:number,open_air:number,before_cutoff:number,avg_minutes:number|null}
export type Receipt={message:string,delivered_at?:number,kit_id?:string,exposure_type?:string,minutes_before_cutoff?:number,verified_pins?:boolean,receipt_hash?:string}
export type State={stations?:StationRing[],forecast_hours?:ForecastHour[],traces?:{id:string,steps:Record<string,number>}[],tickets?:import('./components/Handoffs').Tickets,field:import("./components/Volunteers").Board,scenarios?:ScenarioRun[],area:Area,hubs:Hub[],zones:Zone[],cells:Cell[],leases:Lease[],settings:Settings}
export type Assignment={circle_id?:string,pin?:string,journey?:Journey,assignment_id:string,status:string,budget_cap:number,drop_hub_id:string,kit:{id:string,items:string[],cost_inr:number,exposure_type:string,temp_c:number|null,aqi_est:number|null,pm25?:number|null,confidence_pct:number},receipt:null|Receipt}
export type Client=<T>(path:string,body?:object)=>Promise<T>
export const label=(value:string)=>tr(value.toLowerCase().replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()))
export type Milestone='PLEDGED'|'AT_HUB'|'CLAIMED'|'PICKED_UP'|'RETURNED'|'UNCLAIMED'|'DELIVERED'|'RELEASED'
export type Journey={events:{stage:Milestone,at:number|null}[],deadline?:number}
type ShiftCounts={available:number,reserved:number,pledged:number,zones:number,visibility:number}
export type ScenarioRun={
  at:number,action:string,message:string,before:ShiftCounts,after:ShiftCounts,
  hub_after?:{available:number,reserved:number},released_at?:number,resolved_at?:number,hub?:string,cell_status?:string,
  outcome?:'PENDING'|'RESERVED'|'REPLACED'|'UNFILLED'
}

export function conditions(z:Pick<Zone,'temp_c'|'pm25'|'aqi_est'>){
  const temp=z.temp_c==null?tr("Temperature unavailable"):z.temp_c+'°C'
  const air=z.aqi_est!=null?tr("Estimated AQI")+' '+z.aqi_est:z.pm25!=null?'PM2.5 '+z.pm25+' µg/m³':tr("Air data unavailable")
  return temp+' · '+air
}

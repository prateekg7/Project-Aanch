import {UserManager,WebStorageStateStore} from 'oidc-client-ts'
import type {Client,Role} from '../types'
const env=import.meta.env
const authority=env.VITE_COGNITO_AUTHORITY?.replace(/\/$/,'')
const domain=env.VITE_COGNITO_DOMAIN?.replace(/\/$/,'')
const clientId=env.VITE_COGNITO_CLIENT_ID
export const demo=env.VITE_ENABLE_DEMO_AUTH==='true'||(env.DEV&&env.VITE_ENABLE_DEMO_AUTH!=='false'&&!authority&&!domain&&!clientId)
export const auth=authority&&domain&&clientId ? new UserManager({
  authority,client_id:clientId,redirect_uri:location.origin+location.pathname,
  response_type:'code',scope:'openid email',userStore:new WebStorageStateStore({store:sessionStorage}),
  metadata:{issuer:authority,authorization_endpoint:domain+'/oauth2/authorize',token_endpoint:domain+'/oauth2/token',jwks_uri:authority+'/.well-known/jwks.json'}
}):null
export async function signOut(){
  await auth?.removeUser()
  if(domain&&clientId)location.assign(domain+'/logout?'+new URLSearchParams({client_id:clientId,logout_uri:location.origin+location.pathname}))
}
const base=(env.VITE_API_URL||'/api').replace(/\/$/,'')
export function client(area:string,role:Role,token?:string):Client{
  return async <T,>(path:string,body?:object):Promise<T>=>{
    const headers:Record<string,string>={}
    if(area)headers['x-area-id']=area
    if(body)headers['Content-Type']='application/json'
    if(path==='/volunteer'&&demo){
      headers['x-demo-role']='APPLICANT'
      headers['x-demo-user-id']='demo-RUNNER'
    }else if(path==='/citizen/reports'||path==='/volunteer'){
      if(!token||demo)throw new Error('Sign in to save reports.')
      headers.Authorization='Bearer '+token
    }else if(role!=='CITIZEN'&&path!=='/areas'){
      if(demo){headers['x-demo-role']=role; headers['x-demo-user-id']='demo-'+role.toLowerCase()}
      else if(token) headers.Authorization='Bearer '+token
    }
    const response=await fetch(base+path,{headers,signal:AbortSignal.timeout(path.startsWith('/areas')?15000:35000),method:body?'POST':'GET',body:body?JSON.stringify(body):undefined})
    const result=await response.json().catch(()=>({message:'The relief service returned an unreadable response.'}))
    if(!response.ok)throw new Error([result.message||result.error||('Request failed ('+response.status+')'),result.alternative_stop?'Suggested stop: '+(typeof result.alternative_stop==='string'?result.alternative_stop:result.alternative_stop.name):''].filter(Boolean).join(' · '))
    return result
  }
}

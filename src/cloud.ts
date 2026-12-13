import { db, startPair, type Role, type Job } from './model.ts'

type CloudConfig={origin:string,key:string,code:string,role:Role}
type Snapshot={revision:number,jobs:Job[]|null,online:boolean,present:boolean}
let connection:CloudConfig|undefined
let revision=-1,connectedTimer=0,cloudQueue=Promise.resolve()
export const inCloud=()=>!!connection
// Client-visible Data API configuration only. Both private role codes are issued outside the app.
const testProject={origin:'https://dznpdggejkekwlmmibtc.supabase.co',key:'sb_publishable_LblUmeyXWkvSf0dkg8tPOg_2uO3LAtu'}
export function cloudSettings(){
  try{
    const origin=localStorage.getItem('helpaura.endpoint'),key=localStorage.getItem('helpaura.public')
    if(origin&&origin!==testProject.origin&&key)return {origin,key}
  }catch{}
  return testProject
}
export function cloudStatus(label?:string){
  const worker=db.users.find(a=>a.role==='provider')
  const status=document.querySelector<HTMLElement>('[data-cloud-state]')
  if(status)status.textContent=label||('Supabase · '+(db.session==='provider'?'Worker':'Worker '+(worker?.online?'online':'offline')))
}
async function cloudRequest(config:CloudConfig,action:string,payload:object,last:number){
  const controller=new AbortController()
  const timeout=window.setTimeout(()=>controller.abort(),12000)
  try{
    const res=await fetch(config.origin+'/rest/v1/rpc/helpaura_test',{
      method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},
      body:JSON.stringify({p_code:config.code,p_role:config.role,p_action:action,p_payload:payload,p_revision:last}),
      signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'
    })
    if(res.status===404)throw Error('Run the HelpAura setup SQL in this project first.')
    if(res.status===401||res.status===403)throw Error('Check the publishable key and your role’s test code. Codes expire after 7 days.')
    if(!res.ok)throw Error('Change not confirmed. Check job status and try again.')
    const data:Snapshot=await res.json()
    if(!Number.isSafeInteger(data.revision)||!(data.jobs===null||Array.isArray(data.jobs)))throw Error('Unexpected response from database.')
    return data
  }catch(e){
    if(e instanceof TypeError||controller.signal.aborted)throw Error('Connection interrupted. Check your network and project URL.')
    throw e
  }finally{clearTimeout(timeout)}
}
function applySnapshot(data:Snapshot){
  const worker=db.users.find(a=>a.role==='provider')!
  const online=data.online&&(db.session==='provider'||data.present)
  const changed=worker.online!==online||data.revision!==revision
  worker.online=online
  if(data.jobs){
    db.jobs=data.jobs
    revision=data.revision
    for(const job of db.jobs){
      if(job.delivery&&job.delivery!=='received'&&!worker.alerted?.includes(job.id))(worker.alerted??=[]).push(job.id)
    }
  }
  cloudStatus()
  return changed
}
// Serialize writes with refreshes. A slow poll must never overwrite a newer change.
export function cloudAction(action:string,payload:object={}){
  const config=connection
  const op=cloudQueue.then(async()=>{
    if(!config||config!==connection)throw Error('Reconnect to Supabase.')
    const snapshot=await cloudRequest(config,action,payload,revision)
    if(config!==connection)throw Error('Test disconnected.')
    return applySnapshot(snapshot)
  })
  cloudQueue=op.then(()=>{},()=>{})
  return op
}
export async function connectCloud(form:HTMLFormElement,role:Role,refresh:()=>void){
  const data=new FormData(form)
  const origin=String(data.get('origin')).trim().replace(/\/$/,'').toLowerCase()
  const key=String(data.get('publicKey')).trim()
  const code=String(data.get('access')).trim()
  if(!/^https:\/\/[a-z0-9]{3,64}\.supabase\.co$/.test(origin)||!/^sb_publishable_[\w-]+$/.test(key))
    throw Error('Use the project URL and sb_publishable_ key only.')
  if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(code))throw Error('Use the role code returned by the setup SQL.')
  const config={origin,key,role,code}
  const initial=await cloudRequest(config,'sync',{},-1)
  if(!form.isConnected||connection)return
  connection=config
  try{
    localStorage.setItem('helpaura.endpoint',origin)
    localStorage.setItem('helpaura.public',key)
  }catch{}
  const user=startPair(role)
  applySnapshot(initial)
  async function poll(){
    if(config!==connection)return
    if(!document.hidden){
      try{if(await cloudAction('sync'))refresh()}
      catch{cloudStatus('Sync paused · Retrying…')}
    }
    if(config===connection)connectedTimer=window.setTimeout(poll,2500)
  }
  connectedTimer=window.setTimeout(poll,2500)
  return user
}
export function leaveCloud(){
  const config=connection
  if(!config)return
  connection=undefined
  clearTimeout(connectedTimer)
  if(config.role==='provider')void cloudRequest(config,'presence',{online:false},revision).catch(()=>{})
}
export function cloudReceipt(id:string,status:'shown'|'opened'){
  if(connection)void cloudAction('alert',{id,status}).catch(()=>cloudStatus('Alert update failed'))
}

import { activePlace } from './model.ts'
import { phoneAlerts, syncNotices } from './notices.ts'
import { workSession, refreshBearer } from './otp.ts'
import { receiveSignal, type Signal } from './calls.ts'
import { asUnit } from './pricing.ts'
import { providers, categories } from './data.ts'
import { db, sharedWork, useSharedWork, current, startPair, type Role, type Job } from './model.ts'

type CloudConfig={device?:string,lastDeviceAt?:number,signalSeq?:number,origin:string,key:string,code?:string,bearer?:string,role:Role,sentPortrait?:string}
let serverOffset=0
export function workNow(){return Date.now()+(connection?serverOffset:0)}
type Snapshot={signals?:{seq:number,job:string,signal:Signal}[],verifyError?:string,serverNow?:number,media?:string,workers?:{rating?:number,reviewCount?:number,nearbyKm?:number,id:string,name:string,trade:string,available:boolean,trades?:string[],rate?:number,unit?:string,portrait?:string,hourly?:number,about?:string,city?:string,hours?:string}[],revision:number,jobs:Job[]|null,online:boolean,present:boolean}
const examples=providers.slice()
let syncNotice='',availableNow=false
export const workerPresent=()=>sharedWork?availableNow:!!db.users.find(a=>a.role==='provider')?.online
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
  const status=document.querySelector<HTMLElement>('[data-cloud-state]')
  if(sharedWork){
    if(label)syncNotice=label
    if(status)status.textContent=syncNotice||('Connected · '+(current()?.role==='provider'?
      (availableNow?'Online':'Offline'):(availableNow?'Worker online':'No workers online')))
  }else if(status)status.textContent=label||('Supabase · '+(db.session==='provider'?'Worker':'Worker '+(workerPresent()?'online':'offline')))
}
async function cloudRequest(config:CloudConfig,action:string,payload:object,last:number,retry=true):Promise<Snapshot>{
  if(config.bearer&&config===connection)config.bearer=await refreshBearer(config.bearer)
  const bearer=config.bearer
  const controller=new AbortController()
  const timeout=window.setTimeout(()=>controller.abort(),12000)
  try{
    const res=await fetch(config.origin+'/rest/v1/rpc/'+(config.bearer?'helpaura_work':'helpaura_test'),{
      method:'POST',headers:{apikey:config.key,...(config.bearer?{Authorization:'Bearer '+config.bearer}:{}),'Content-Type':'application/json'},
      body:JSON.stringify({p_code:config.code,p_role:config.role,p_action:action,p_payload:payload,p_revision:last}),
      signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'
    })
    if(config.bearer&&res.status===403)throw Error('This account needs pilot access.')
    if(bearer&&res.status===401&&retry&&config===connection){
      config.bearer=await refreshBearer(bearer,true)
      if(config!==connection)throw Error('Disconnected.')
      return cloudRequest(config,action,payload,last,false)
    }
    if(config.bearer&&res.status===401)throw Error('Session expired. Log in again.')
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
  if(data.serverNow)serverOffset=data.serverNow-Date.now()
  if(data.verifyError)throw Error(data.verifyError==='locked'?'Too many attempts. Wait a minute before trying again.':'Incorrect code. Ask the customer to check the four digits.')
  if(sharedWork){
    const user=current()
    const changed=availableNow!==data.online||data.revision!==revision
    availableNow=data.online
    syncNotice=''
    if(user.role==='provider')user.online=data.online
    if(data.jobs){
      revision=data.revision
      // The server projects one participant's jobs. Keep device-local profile IDs off the wire.
      for(const j of data.jobs){
        if(user.role==='customer')j.owner=user.id
        else {
          if(j.assigned)j.assigned=user.id
          for(const q of j.quotes||[])q.provider=user.id
          if(j.delivery&&!user.alerted?.includes(j.id))(user.alerted??=[]).push(j.id)
        }
        for(const m of j.messages||[])if(m.sender===user.role)m.sender=user.id
      }
      db.jobs=data.jobs
      if(data.workers){
        providers.splice(0,providers.length,...data.workers.map(w=>({
          id:w.id,name:w.name,category:w.trade,job:categories.find(c=>c.id===w.trade)?.label||'Service provider',
          trades:w.trades,price:w.rate??(w.hourly===350?undefined:w.hourly),priceUnit:asUnit(w.unit),portrait:w.portrait,hours:w.hours,location:w.city||'HelpAura pilot',distanceKm:w.nearbyKm||0,available:w.available,
          experienceYears:0,jobsDone:0,verified:false,rating:w.rating||0,reviewCount:w.reviewCount||0,skills:(w.trades||[]).map(t=>categories.find(c=>c.id===t)?.label||'Other'),reviews:[],
          description:w.about||'Book this worker directly or post a request to compare quotes.'
        })))
      }
    }
    cloudStatus()
    return changed
  }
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
const sharedFiles=new Map<string,Promise<string>>()
export function sharedFile(file:string){
  const config=connection
  if(!config?.bearer)throw Error('Disconnected')
  if(!sharedFiles.has(file)){
    if(sharedFiles.size>=16)sharedFiles.delete(sharedFiles.keys().next().value!)
    const fetchFile=cloudRequest(config,'media',{file},-1).then(data=>{
      if(config!==connection||!data.media||!/^data:(image\/jpeg|audio\/(webm|ogg|mp4))(;codecs=[a-z0-9."_-]+)?;base64,/.test(data.media))throw Error('Attachment unavailable')
      return data.media
    }).catch(e=>{sharedFiles.delete(file);throw e})
    sharedFiles.set(file,fetchFile)
  }
  return sharedFiles.get(file)!
}
// Serialize writes with refreshes. A slow poll must never overwrite a newer change.
export function cloudAction(action:string,payload:object={}){
  const config=connection
  const op=cloudQueue.then(async()=>{
    if(!config||config!==connection)throw Error('Reconnect to Supabase.')
    const u=current()
    const portrait=u.sharePortrait&&u.portrait?u.portrait:''
    const sendPortrait=config.bearer&&config.role==='provider'&&u.registered&&action==='sync'&&config.sentPortrait!==portrait
    const pin=activePlace(u)?.pin
    const area=pin?{lat:Math.round(pin.lat*50)/50,lon:Math.round(pin.lon*50)/50}:null
    const sub=config.bearer&&config.origin===testProject.origin&&action==='sync'&&phoneAlerts?.allowed()?phoneAlerts.subscription?.():''
    const sendDevice=sub&&(sub!==config.device||Date.now()-(config.lastDeviceAt||0)>3600000)
    const [token,binding]=(sub||'').split('|')
    const device=sendDevice&&binding?{token,binding}:undefined
    const profile=config.bearer?{name:u.name,trade:u.trade,device,area,...(u.registered&&action==='sync'?{
      trades:u.trades,city:u.city,about:u.about,rate:u.rate,unit:asUnit(u.rateUnit),
      ...(sendPortrait?{portrait}:{}),hours:u.days?.join(', ')+' · '+u.from+'–'+u.to
    }:{})}:undefined
    const afterSignal=config.bearer&&action==='sync'?config.signalSeq:undefined
    const snapshot=await cloudRequest(config,action,{...payload,...profile,afterSignal},revision)
    if(config!==connection)throw Error('Test disconnected.')
    if(device){config.device=sub;config.lastDeviceAt=Date.now()}
    if(sendPortrait)config.sentPortrait=portrait
    if(action==='signal')return false
    const changed=applySnapshot(snapshot)
    if(changed)syncNotices()
    for(const item of snapshot.signals||[]){
      if(config!==connection)break
      config.signalSeq=item.seq
      const j=db.jobs.find(job=>job.id===item.job)
      if(j?.testPaid&&j.assigned)await receiveSignal({...item.signal,job:j.id,to:db.session,
        from:j.owner===db.session?j.assigned:j.owner})
    }
    return changed
  })
  cloudQueue=op.then(()=>{},()=>{})
  return op
}
export function connectWork(refresh:()=>void){
  const session=workSession()
  if(!session)return
  const user=current(),config={...session,role:user.role}
  connection=config
  revision=-1
  syncNotice='Connecting…'
  availableNow=false
  useSharedWork(true)
  providers.splice(0)
  if(user.role==='provider')user.online=false
  async function poll(){
    if(config!==connection)return
    if(!document.hidden||phoneAlerts?.allowed()){
      try{
        if(await cloudAction('sync'))refresh()
      }catch(e){
        if(config!==connection)return
        const message=(e as Error).message
        cloudStatus(/pilot access|Session expired/.test(message)?message:'Sync paused · Retrying…')
      }
    }
    if(config===connection)connectedTimer=window.setTimeout(poll,2000)
  }
  void poll()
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
    if(!document.hidden||phoneAlerts?.allowed()){
      try{if(await cloudAction('sync'))refresh()}
      catch{cloudStatus('Sync paused · Retrying…')}
    }
    if(config===connection)connectedTimer=window.setTimeout(poll,2500)
  }
  connectedTimer=window.setTimeout(poll,2500)
  return user
}
export function leaveCloud(reportOffline=true){
  const config=connection
  if(!config)return
  connection=undefined
  sharedFiles.clear()
  clearTimeout(connectedTimer)
  revision=-1
  if(sharedWork){
    useSharedWork(false)
    providers.splice(0,providers.length,...examples)
  }
  if(reportOffline&&config.role==='provider')void cloudRequest(config,'presence',{online:false},revision).catch(()=>{})
}
export function cloudReceipt(id:string,status:'shown'|'opened'){
  if(connection)void cloudAction('alert',{id,status}).catch(()=>cloudStatus('Alert update failed'))
}

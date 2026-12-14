import { openMedia, mediaTransaction } from './media.ts'
import { account, db, type Role, type Account } from './model.ts'

// Only the public project settings from build.mjs belong in the client.
const project=document.querySelector<HTMLMetaElement>('meta[name="otp-origin"]')?.content||''
const publicKey=document.querySelector<HTMLMetaElement>('meta[name="otp-key"]')?.content||''
export const otpEnabled=!!project&&!!publicKey
export const emailLinks=otpEnabled&&document.querySelector<HTMLMetaElement>('meta[name="email-links"]')?.content==='team'
const redirectURL='in.helpaura.mobile://auth/finish'
const pendingKey='helpaura.login.'+project
type LinkRequest={google?:boolean,role:Role,contact:string,verifier:string,until:number}
function base64url(bytes:Uint8Array){
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
export function loadLink():LinkRequest|undefined{
  if(!emailLinks)return
  try{
    const row=JSON.parse(localStorage.getItem(pendingKey)||'null')
    if(row&&row.until>Date.now()&&['customer','provider'].includes(row.role)&&
       typeof row.contact==='string'&&/^[A-Za-z0-9_-]{43}$/.test(row.verifier))return row
    localStorage.removeItem(pendingKey)
  }catch{}
}
export type Method='email'|'phone'
export type Challenge={method:Method,contact:string,role:Role}
export let challenge:Challenge|undefined
let generation=0,token='',expiryTimer=0
// Only the signed-in mobile build shares work. Never use the demo endpoint override for a bearer.
export function workSession(){
  return emailLinks&&token?{origin:project,key:publicKey,bearer:token}:undefined
}
const cooldowns=new Map<string,number>()
export function resetCode(){
  generation++
  challenge=undefined
  if(emailLinks)try{localStorage.removeItem(pendingKey)}catch{}
}
export function remaining(){
  return challenge?Math.max(0,Math.ceil(((cooldowns.get(challenge.contact)||0)-Date.now())/1000)):0
}
export function destination(method:Method,input:string){
  const value=input.trim()
  if(method==='email'){
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error('Enter a valid email address.')
    return value.toLowerCase()
  }
  const digits=value.replace(/[\s().-]/g,'')
  if(/^[6-9]\d{9}$/.test(digits))return '+91'+digits
  if(/^91[6-9]\d{9}$/.test(digits))return '+'+digits
  if(!/^\+[1-9]\d{7,14}$/.test(digits))throw Error('Enter an Indian mobile number or include the country code.')
  return digits
}
async function authRequest(path:string,body:object,bearer=''){
  if(!otpEnabled)throw Error('Code delivery is not connected in this preview.')
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),15000)
  const headers:Record<string,string>={apikey:publicKey,'Content-Type':'application/json'}
  if(bearer)headers.Authorization='Bearer '+bearer
  try{
    const res=await fetch(project+'/auth/v1/'+path,{method:'POST',body:JSON.stringify(body),
      headers,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal})
    if(path==='token?grant_type=refresh_token'&&[400,401,403].includes(res.status))throw new InvalidSession()
    if(res.status===429)throw Error(path.startsWith('otp')&&emailLinks?'Email limit reached. Continue with Google or try again later.':'Too many attempts. Please wait before trying again.')
    if(!res.ok&&emailLinks){
      if(path.startsWith('token'))throw Error('Sign-in expired or was already used. Please sign in again.')
      throw Error('Email could not be sent. Use a Supabase team email or try again later.')
    }
    if(!res.ok)throw Error(path==='verify'?'The code is invalid or expired. Try again.':'Could not send the code. Check your details or try later.')
    return res.status===204?{}:await res.json()
  }catch(e){
    if(e instanceof TypeError||(e instanceof Error&&e.name==='AbortError'))throw Error('Connection failed. Check your internet and try again.')
    throw e
  }finally{clearTimeout(timeout)}
}
type MobileAuth = Window & {
  HelpAuraGoogle?:{open:(challenge:string)=>void}
  Capacitor?:{Plugins?:{Browser?:{open:(options:{url:string})=>Promise<void>,close:()=>Promise<void>}}}
}
export async function startGoogle(role:Role){
  if(!emailLinks||exchanging||token)return
  resetCode()
  const attempt=generation
  const verifier=base64url(crypto.getRandomValues(new Uint8Array(32)))
  const digest=base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))))
  if(attempt!==generation)return
  const host=window as MobileAuth
  try{
    localStorage.setItem(pendingKey,JSON.stringify({role,contact:'',google:true,verifier,until:Date.now()+600000}))
    if(host.HelpAuraGoogle)return host.HelpAuraGoogle.open(digest)
    const browser=host.Capacitor?.Plugins?.Browser
    if(!browser)throw Error('Open the installed HelpAura app to use Google sign-in.')
    const params=new URLSearchParams({provider:'google',prompt:'select_account',redirect_to:redirectURL,
      code_challenge:digest,code_challenge_method:'s256'})
    await browser.open({url:project+'/auth/v1/authorize?'+params})
  }catch(e){
    if(attempt===generation)resetCode()
    throw e
  }
}
export async function requestCode(method:Method,input:string,role:Role){
  const contact=destination(method,input)
  const wait=Math.ceil(((cooldowns.get(contact)||0)-Date.now())/1000)
  if(wait>0)throw Error('Try again in '+wait+' seconds.')
  const attempt=++generation
  if(emailLinks){
    if(method!=='email')throw Error('Use your email address.')
    const verifier=base64url(crypto.getRandomValues(new Uint8Array(32)))
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))
    if(attempt!==generation)return false
    try{
      localStorage.setItem(pendingKey,JSON.stringify({contact,role,verifier,until:Date.now()+3600000}))
    }catch{throw Error('Allow device storage to sign in with a link.')}
    try{
      await authRequest('otp?redirect_to='+encodeURIComponent(redirectURL),{
        email:contact,create_user:true,code_challenge:base64url(new Uint8Array(digest)),code_challenge_method:'s256'
      })
    }catch(e){
      if(attempt===generation)localStorage.removeItem(pendingKey)
      throw e
    }
  }else await authRequest('otp',method==='phone'?{phone:contact,channel:'sms',create_user:true}:{email:contact,create_user:true})
  cooldowns.set(contact,Date.now()+60000)
  if(generation!==attempt)return false
  challenge={method,contact,role}
  return true
}
export function forgetLogin(){
  resetCode()
  clearTimeout(expiryTimer)
  session=undefined
  token=''
  return otpEnabled?remember():Promise.resolve()
}
export function signOutCode(){
  const bearer=token
  void forgetLogin().catch(()=>{})
  if(bearer)void authRequest('logout?scope=local',{},bearer).catch(()=>{})
}
export async function verifyCode(code:string,expire:()=>void):Promise<Account|undefined>{
  const pending=challenge
  if(emailLinks||!pending||!/^\d{6,10}$/.test(code))throw Error('Enter the numeric code you received.')
  const {method,contact}=pending
  const attempt=++generation
  const result=await authRequest('verify',{[method]:contact,token:code,type:method==='email'?'email':'sms'})
  if(generation!==attempt)return
  return finishLogin(result,pending,expire)
}
// Android WebView can treat an unregistered scheme as an opaque path.
// Compare the complete registered URI literally before parsing only the query.
export function isAuthReturn(link:string){
  return typeof link==='string'&&(link===redirectURL||link.startsWith(redirectURL+'?')||link.startsWith(redirectURL+'#'))
}
let exchanging=false
export async function openEmailLink(url:string,expire:()=>void){
  if(!emailLinks||exchanging||token)return
  if(!isAuthReturn(url))return
  const query=url.slice(redirectURL.length).split('#',1)[0]
  const codes=new URLSearchParams(query).getAll('code')
  const flow=loadLink(),code=codes.length===1?codes[0]:null
  if(!flow)throw Error('Start sign-in again on this phone.')
  if(flow.google)void (window as MobileAuth).Capacitor?.Plugins?.Browser?.close().catch(()=>{})
  if(!code||!/^[A-Za-z0-9._~-]{16,512}$/.test(code))throw Error(flow.google?'Google sign-in was cancelled or expired. Try again.':'Link expired or invalid. Request a new email.')
  const attempt=++generation
  exchanging=true
  try{
    const result=await authRequest('token?grant_type=pkce',{auth_code:code,code_verifier:flow.verifier})
    if(attempt!==generation||loadLink()?.verifier!==flow.verifier)return
    if(flow.google){
      const user=result?.user
      if(!user?.email_confirmed_at||typeof user.email!=='string'||
        !Array.isArray(user.identities)||!user.identities.some((id:{provider:string})=>id.provider==='google')){
        resetCode()
        throw Error('Google could not verify this account. Choose another account.')
      }
      return finishLogin(result,{method:'email',role:flow.role,contact:destination('email',user.email)},expire)
    }
    return finishLogin(result,{method:'email',role:flow.role,contact:flow.contact},expire)
  }finally{exchanging=false}
}
type SessionReply={user?:{id?:string,email?:string,phone?:string},access_token?:string,refresh_token?:string,expires_in:number}
async function finishLogin(result:SessionReply,pending:Challenge,expire:()=>void){
  const {method,contact,role}=pending
  const user=result?.user
  const match=method==='email'?user?.email?.toLowerCase()===contact:
    typeof user?.phone==='string'&&user.phone.replace(/^\+/,'')===contact.slice(1)
  if(!match||typeof user?.id!=='string'||!user.id||typeof result?.access_token!=='string'||!result.access_token||
      !Number.isFinite(result.expires_in)||result.expires_in<=0)throw Error('Could not verify your identity. Try signing in again.')
  const identity=project+'|'+user.id
  let profile=db.users.find(a=>a.verifiedId===identity&&a.role===role)
  if(!profile){
    profile=account(role,role==='provider'?'Service provider':'Customer',contact)
    profile.verifiedId=identity
    db.users.push(profile)
  }
  token=result.access_token
  resetCode()
  const active=session={...pending,identity,refresh:result.refresh_token||'',expire}
  scheduleRefresh(result.expires_in)
  if(active.refresh){
    try{await remember(active);delete profile.temporarySession}
    catch{profile.temporarySession=true}
  }
  if(session!==active)return
  return profile
}

class InvalidSession extends Error {}
type SavedLogin=Challenge & {identity:string,refresh:string}
type ActiveLogin=SavedLogin & {expire:()=>void}
const sessionKey='refresh:'+project
let session:ActiveLogin|undefined, refreshAt=0
let refreshing:Promise<Account|undefined>|undefined

// A device profile alone never grants access. Redeem the rotating refresh
// credential with the configured Auth server before restoring its role.
async function remember(active?:ActiveLogin){
  await mediaTransaction(store=>{
    if(!active)store.delete(sessionKey)
    else if(session===active){
      const {identity,refresh,method,role,contact}=active
      store.put({identity,refresh,method,role,contact},sessionKey)
    }
  })
}
async function savedLogin(){
  const db=await openMedia()
  return new Promise<SavedLogin|undefined>((resolve,reject)=>{
    const read=db.transaction('files').objectStore('files').get(sessionKey)
    read.onsuccess=()=>resolve(read.result)
    read.onerror=()=>reject(read.error)
  })
}
function scheduleRefresh(seconds:number){
  clearTimeout(expiryTimer)
  const delay=1000*Math.min(86400,seconds-(session?.refresh?Math.min(60,seconds/4):0))
  refreshAt=Date.now()+delay
  expiryTimer=window.setTimeout(()=>void renew().catch(()=>{}),delay)
}
async function renewOnce(active:ActiveLogin){
  if(active!==session)return
  if(!active.refresh){active.expire();return}
  try{
    const saved=await savedLogin().catch(()=>undefined)
    if(active!==session)return
    if(saved&&saved.identity!==active.identity)throw new InvalidSession()
    const result:SessionReply=await authRequest('token?grant_type=refresh_token',{refresh_token:saved?.refresh||active.refresh})
    if(active!==session)return
    if(!result.refresh_token||!result.access_token||!result.user?.id)throw Error('Incomplete session')
    if(project+'|'+result.user.id!==active.identity)throw new InvalidSession()
    return await finishLogin(result,active,active.expire)
  }catch(e){
    if(active!==session)return
    if(e instanceof InvalidSession){active.expire();return}
    // Offline, rate-limited or temporarily unavailable. Keep the session and retry.
    clearTimeout(expiryTimer)
    refreshAt=Date.now()+15000
    expiryTimer=window.setTimeout(()=>void renew().catch(()=>{}),15000)
    throw e
  }
}
function renew():Promise<Account|undefined>{
  const active=session
  if(!active)return Promise.resolve(undefined)
  if(!refreshing){
    const run=()=>renewOnce(active)
    refreshing=(navigator.locks?navigator.locks.request(sessionKey,run).then(value=>value):run()).finally(()=>{refreshing=undefined})
  }
  return refreshing
}
export async function refreshBearer(previous:string,force=false){
  if(previous===token&&(force||Date.now()>=refreshAt))await renew()
  if(!token)throw Error('Session expired. Log in again.')
  return token
}
export async function restoreLogin(expire:()=>void){
  const saved=await savedLogin().catch(()=>undefined)
  if(!saved?.refresh||!['customer','provider'].includes(saved.role)||!saved.identity.startsWith(project+'|'))return
  session={...saved,expire}
  try{return await renew()}
  catch{
    clearTimeout(expiryTimer)
    session=undefined
    throw Error('Connect to the internet to resume your session.')
  }
}
function resumeLogin(){
  if(!document.hidden&&token&&Date.now()>=refreshAt)void renew().catch(()=>{})
}
window.addEventListener('focus',resumeLogin)
window.addEventListener('online',resumeLogin)
document.addEventListener('visibilitychange',resumeLogin)

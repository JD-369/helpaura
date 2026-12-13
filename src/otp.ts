import { account, db, type Role, type Account } from './model.ts'

// Only the public project settings from build.mjs belong in the client.
const project=document.querySelector<HTMLMetaElement>('meta[name="otp-origin"]')?.content||''
const publicKey=document.querySelector<HTMLMetaElement>('meta[name="otp-key"]')?.content||''
export const otpEnabled=!!project&&!!publicKey
export type Method='email'|'phone'
export type Challenge={method:Method,contact:string,role:Role}
export let challenge:Challenge|undefined
let generation=0,token='',expiryTimer=0
const cooldowns=new Map<string,number>()
export function resetCode(){
  generation++
  challenge=undefined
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
    if(res.status===429)throw Error('Too many attempts. Please wait before trying again.')
    if(!res.ok)throw Error(path==='verify'?'The code is invalid or expired. Try again.':'Could not send the code. Check your details or try later.')
    return res.status===204?{}:await res.json()
  }catch(e){
    if(e instanceof TypeError||(e instanceof Error&&e.name==='AbortError'))throw Error('Connection failed. Check your internet and try again.')
    throw e
  }finally{clearTimeout(timeout)}
}
export async function requestCode(method:Method,input:string,role:Role){
  const contact=destination(method,input)
  const wait=Math.ceil(((cooldowns.get(contact)||0)-Date.now())/1000)
  if(wait>0)throw Error('Try again in '+wait+' seconds.')
  const attempt=++generation
  await authRequest('otp',method==='phone'?{phone:contact,channel:'sms',create_user:true}:{email:contact,create_user:true})
  cooldowns.set(contact,Date.now()+60000)
  if(generation!==attempt)return false
  challenge={method,contact,role}
  return true
}
export function signOutCode(){
  resetCode()
  clearTimeout(expiryTimer)
  if(token)void authRequest('logout?scope=local',{},token).catch(()=>{})
  token=''
}
export async function verifyCode(code:string,expire:()=>void):Promise<Account|undefined>{
  const pending=challenge
  if(!pending||!/^\d{6,10}$/.test(code))throw Error('Enter the numeric code you received.')
  const {method,contact,role}=pending
  const attempt=++generation
  const result=await authRequest('verify',{[method]:contact,token:code,type:method==='email'?'email':'sms'})
  if(generation!==attempt)return
  const user=result?.user
  const match=method==='email'?user?.email?.toLowerCase()===contact:
    typeof user?.phone==='string'&&user.phone.replace(/^\+/,'')===contact.slice(1)
  if(!match||typeof user?.id!=='string'||!user.id||typeof result?.access_token!=='string'||!result.access_token||
      !Number.isFinite(result.expires_in)||result.expires_in<=0)throw Error('Could not verify your identity. Request a new code.')
  const identity=project+'|'+user.id
  let profile=db.users.find(a=>a.verifiedId===identity&&a.role===role)
  if(!profile){
    profile=account(role,role==='provider'?'Service provider':'Customer',contact)
    profile.verifiedId=identity
    db.users.push(profile)
  }
  token=result.access_token
  clearTimeout(expiryTimer)
  expiryTimer=window.setTimeout(expire,Math.min(86400,result.expires_in)*1000)
  resetCode()
  return profile
}

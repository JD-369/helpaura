// The database creates short-lived tickets. No recipient, notification text
// or token is accepted from the HTTP caller. Only the server can claim them.
import {SignJWT, importPKCS8} from 'npm:jose@5.10.0'

type Sender = {client_email:string,private_key:string,project_id:string}
type Device = {token:string,binding:string}
type Batch = {sender:Sender,devices:Device[],title:string,key:string}
const url='https://oauth2.googleapis.com/token'
let access='',until=0
async function authorize(sender:Sender){
  if(access&&Date.now()<until)return access
  const key=await importPKCS8(sender.private_key,'RS256')
  const assertion=await new SignJWT({scope:'https://www.googleapis.com/auth/firebase.messaging'})
    .setProtectedHeader({alg:'RS256',typ:'JWT'}).setIssuedAt().setExpirationTime('10m')
    .setIssuer(sender.client_email).setAudience(url).sign(key)
  const resp=await fetch(url,{method:'POST',body:new URLSearchParams({
    grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})})
  if(!resp.ok)throw Error('Sender unavailable')
  const {access_token,expires_in}=await resp.json()
  until=Date.now()+Math.max(0,expires_in-120)*1000
  return access=access_token
}
Deno.serve(async request=>{
  if(request.method!=='POST'||Number(request.headers.get('content-length'))>256)return new Response(null,{status:400})
  const {ticket}=await request.json().catch(()=>({}))||{}
  if(typeof ticket!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.test(ticket))return new Response(null,{status:400})
  try{
    const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const res=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/helpaura_claim_push',{
      method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({p_ticket:ticket})})
    if(!res.ok)return new Response(null,{status:502})
    const batch:Batch=await res.json()
    if(!batch)return new Response(null,{status:403})
    if(batch.sender.project_id!=='helpaura-5eab2')throw Error('Invalid sender')
    const token=await authorize(batch.sender)
    const validate=batch.key==='validate'
    const messages=validate?[{topic:'helpaura-dry-run',data:{event:'post'}}]:
      batch.devices.map(d=>({token:d.token,android:{priority:'HIGH',ttl:'300s'},
        data:{key:batch.key,title:batch.title,binding:d.binding}}))
    const results=await Promise.all(messages.map(async message=>{
      const fcm=await fetch('https://fcm.googleapis.com/v1/projects/helpaura-5eab2/messages:send',{
        method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({validate_only:validate,message})})
      await fcm.body?.cancel()
      return fcm.ok
    }))
    return new Response(null,{status:results.every(Boolean)?204:502})
  }catch{return new Response(null,{status:503})}
})

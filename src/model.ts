import { type Pin, type Trip } from './routing.ts'
import { type Journey } from './journey.ts'
import { bookings, notifications, locations, providers, type Booking } from './data.ts'
import { rateTotal, type RateUnit, refundFor, type Schedule, type Cancellation } from './pricing.ts'
export type Role = 'customer' | 'provider'
export type Bid={id:string,provider:string,name:string,rate:number,total:number,sample?:boolean}
export type Job = Journey & {
  pin?:Pin,trip?:Trip,nearbyKm?:number,
  delivery?:'received'|'shown'|'opened', postedAt?:number, completedAt?:number, quotes?:Bid[],selectedQuote?:string,
  id:string, owner:string, title:string, details:string, category:string, address:string,
  date:string, budget:number, urgent:boolean, phone:string, assigned?:string, completed?:string,
  customer?:string, providerId?:string, schedule?:Schedule, displayTime?:string,
  expiresAt?:number, departed?:number, started?:boolean, cancelled?:Cancellation,
  photo?:string, extraPhotos?:string[], testPaid?:boolean, voice?:string, messages?:{sender:string,text:string,voice?:string}[]
}
export type Account = {
  registered?:boolean,trades?:string[],days?:string[],from?:string,to?:string,rate?:number,rateUnit?:RateUnit,sharePortrait?:boolean,idType?:string,
  about?:string,documents?:{id:string,kind:string,name:string}[],alerted?:string[],
  temporarySession?:boolean, verifiedId?:string, id:string, name:string, role:Role, contact:string, salt:string, hash:string, trade:string,
  ratingReminded?:string[],addresses?:{city:string,address:string,pin?:Pin,nickname?:string}[], city:string, portrait?:string, address?:string, phone?:string, email?:string, favorites:string[], bookings:Booking[], notices:typeof notifications,
  activity?:Record<string,string[]>, unread:number, online:boolean, chats:Record<string,{mine:boolean,text:string}[]>
}
export function savedPlaces(u:Account){
  const places=u.addresses||[]
  return u.address&&!places.some(p=>p.city===u.city&&p.address===u.address)?
    [...places,{address:u.address,city:u.city}]:places
}
export function activePlace(u:Account){
  return savedPlaces(u).find(p=>p.city===u.city&&p.address===u.address)
}
export function choosePlace(u:Account,city:string,address:string,pin?:Pin,nickname?:string){
  const places=savedPlaces(u)
  nickname??=places.find(p=>p.address===address&&p.city===city)?.nickname
  u.addresses=address?[{city,address,pin,nickname},...places.filter(p=>p.city!==city||p.address!==address)]:places
  u.city=city
  u.address=address
}
type Database = { users:Account[], session:string, jobs:Job[] }
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
export function account(role:Role,name:string,contact:string,demo=false):Account {
  const sample=demo && role==='customer'
  return {id:demo?role:uid(),role,name,contact,salt:'',hash:'',trade:'plumber',
    city:locations[0],email:contact.includes('@')?contact:'',phone:contact.includes('@')?'':contact,address:'',favorites:sample?['p2']:[],bookings:sample?structuredClone(bookings):[],
    notices:sample?structuredClone(notifications):[],unread:sample?notifications.length:0,
    online:role!=='provider'||demo,chats:{}}
}
function init():Database {
  const jobs:Job[] = [
    ['Anjali K.','Kitchen tap leaking','Kakkanad · 1.1 km',400],
    ['Vivek S.','Pipe burst in bathroom','Edappally · 2.3 km',900],
    ['Meera P.','Install water heater','Vyttila · 3.8 km',700]
  ].map(([customer,title,address,budget],i)=>({id:'q'+i,owner:'sample',customer:String(customer),
    title:String(title),address:String(address),budget:Number(budget),category:'plumber',
    details:'',phone:'',date:'',urgent:i===1}))
  return {users:[],session:'',jobs}
}
// Keep the OTP workspace separate from demo accounts. A stored ID is never OTP proof.
const authOrigin=document.querySelector<HTMLMetaElement>('meta[name="otp-origin"]')?.content||''
export const storageKey=authOrigin?'helpaura.otp.'+authOrigin:'hepaura.v1'
const key=storageKey
function load():Database {
  try {const raw=localStorage.getItem(key); if(raw)return JSON.parse(raw)} catch {}
  return init()
}
export const db=load()
if(authOrigin)db.session=''
else try {db.session=sessionStorage.getItem(key)??db.session} catch {}
// Upgrade existing local bookings without changing their originally agreed prices.
export function migrate(){
  for(const u of db.users){
    for(const b of u.bookings){
      const provider=providers.find(p=>p.id===b.providerId)
      if(!provider)continue
      db.jobs.push({id:uid(),owner:u.id,providerId:b.providerId,title:b.service,details:'',
        category:provider.category,address:b.address,phone:'',date:b.date,displayTime:b.time,budget:b.amount,
        assigned:'provider',urgent:false,started:b.status==='in-progress',
        departed:b.status==='in-progress'?Date.now():undefined,
        completed:b.status==='completed'?b.date:undefined,
        cancelled:b.status==='cancelled'?{reason:'Previously cancelled',at:0,...refundFor(b.amount,false)}:undefined})
    }
    u.bookings=[]
  }
  for(const j of db.jobs)if(j.urgent&&!j.expiresAt)j.expiresAt=Date.now()+3600000
}
migrate()
let lastSnapshot=''
export let sharedWork=false
export function useSharedWork(enabled:boolean){
  sharedWork=enabled
  db.jobs=[]
}
export let paired=false
export let solo=false
export function startPair(role:Role,onePhone=false){
  solo=onePhone
  paired=true
  db.users=[account('customer','Demo Customer','',true),account('provider','Demo Provider','',true)]
  for(const user of db.users){user.bookings=[];user.notices=[];user.unread=0}
  db.jobs=[]
  db.session=role
  return current()
}
export function save(){
  if(paired)return true
  try {
    if(!authOrigin)sessionStorage.setItem(key,db.session)
    const raw=JSON.stringify(authOrigin?{...db,jobs:sharedWork?[]:db.jobs,session:''}:db)
    if(lastSnapshot!==raw)localStorage.setItem(key,raw)
    lastSnapshot=raw
    return true
  } catch {return false}
}
export function reloadStore(raw:string){
  const incoming:Database=JSON.parse(raw)
  db.users=incoming.users
  db.jobs=incoming.jobs
  if(!current())db.session=''
  lastSnapshot=JSON.stringify(authOrigin?{...db,session:''}:db)
}
export function expired(j:Job,now=Date.now()){
  return !!(j.urgent&&!j.assigned&&!j.cancelled&&j.expiresAt&&j.expiresAt<=now)
}
export function archived(j:Job){return !!(j.completed||j.cancelled)}
export function providerName(j:Job){
  return j.quotes?.find(b=>b.id===j.selectedQuote)?.name||providers.find(p=>p.id===j.providerId)?.name||db.users.find(a=>a.id===j.assigned)?.name||'Service request'
}
export function canContact(j:Job|undefined){
  return !!(j&&(current()?.role!=='provider'||current().online)&&j.assigned&&!archived(j)&&j.owner!=='sample'&&
    (j.owner===db.session||j.assigned===db.session))
}
export function canAccept(j:Job,u:Account){
  return u.role==='provider'&&!archived(j)&&!expired(j)&&!j.assigned&&
    (sharedWork||u.id==='provider'||(!j.providerId&&(u.trades||[u.trade]).includes(j.category)))
}
export function canQuote(j:Job){
  return !j.providerId&&j.owner!=='sample'&&!j.assigned&&!archived(j)&&!expired(j)
}
export function addBid(job:Job,user:Account,rate:number,id=uid(),sample=''){
  if(!canQuote(job)||!canAccept(job,user)||!user.online||!Number.isFinite(rate)||rate<=0||rate>9999999)return
  const quotes=job.quotes??=[]
  if(!sample&&quotes.some(b=>!b.sample&&b.provider===user.id))return
  const total=rateTotal(rate,job.schedule)
  if(total<=0||!Number.isSafeInteger(Math.round(total*100)))return
  const bid:Bid={id,provider:user.id,name:sample||user.name,rate,total,sample:!!sample}
  quotes.push(bid)
  return bid
}
export function selectBid(job:Job,id:string){
  if(!canQuote(job))return false
  const bid=job.quotes?.find(b=>b.id===id)
  if(!bid)return false
  job.selectedQuote=bid.id
  job.assigned=bid.provider
  job.budget=bid.total
  if(job.schedule)job.schedule.rate=bid.rate
  return true
}
export function cancelJob(j:Job,reason:string){
  if(archived(j)||expired(j)||!reason.trim()||j.verifiedAt)return false
  const byWorker=j.assigned===db.session&&current().role==='provider'
  if(byWorker?!!j.departed:j.owner!==db.session)return false
  delete j.arrivalCode
  j.cancelled={reason:reason.trim(),at:Date.now(),...refundFor(j.budget,!!j.departed)}
  settleRefund(j)
  return true
}
export function settleRefund(j:Job){
  if(j.cancelled){delete j.trip;delete j.pin}
  if(j.testPaid&&j.cancelled)j.wallet={...j.wallet,state:'refunded',amount:j.budget,refundedAt:j.cancelled.at,
    refund:j.cancelled.refund,deduction:j.cancelled.deduction}
}
export const current=()=>db.users.find(u=>u.id===db.session)!
export function preview(role:Role){
  let u=db.users.find(x=>x.id===role)
  if(!u){
    u=role==='customer'?account(role,'Aisha Varghese','aisha@example.com',true):account(role,providers[0].name,'rahul@example.com',true)
    db.users.push(u)
  }
  return u
}
export function removeDeviceProfile(u:Account){
  db.users=db.users.filter(x=>x!==u)
  db.jobs=db.jobs.filter(j=>j.owner!==u.id && !(j.assigned===u.id && j.completed))
  for(const j of db.jobs){
    if(j.quotes)j.quotes=j.quotes.filter(q=>q.provider!==u.id)
    if(j.assigned===u.id&&!j.cancelled){
      delete j.trip;delete j.wallet;delete j.testPaid;delete j.selectedQuote;delete j.assigned;delete j.departed;delete j.started;delete j.messages
      delete j.arrivedAt;delete j.arrivalCode;delete j.attempts;delete j.retryAt
      delete j.verifiedAt;delete j.workStartedAt;delete j.workEndedAt
    }
  }
  db.session=''
}
export function today(date=new Date()){
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}
export function displayDate(iso:string){
  return new Date(iso+'T12:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
}
export function normalize(value:string){
  return value.includes('@')?value.toLowerCase():value.replace(/[\s()-]/g,'')
}
export async function derive(password:string,salt:string){
  const enc=new TextEncoder()
  const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits'])
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:600000,hash:'SHA-256'},material,256)
  return btoa(String.fromCharCode(...new Uint8Array(bits)))
}
export function jobStatus(job:Job){
  if(job.cancelled)return 'Cancelled'
  if(job.completed)return 'Completed'
  if(job.workEndedAt)return 'Awaiting confirmation'
  if(job.workStartedAt)return 'In progress'
  if(job.verifiedAt)return 'Verified'
  if(job.arrivedAt)return 'At site'
  if(job.departed)return 'On the way'
  if(job.assigned)return 'Accepted'
  return job.providerId?'Pending':job.quotes?.length?'Quoted':'Open'
}

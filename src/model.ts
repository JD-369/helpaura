import { bookings, notifications, locations, providers, type Booking } from './data.ts'
export type Role = 'customer' | 'provider'
export type Job = {
  id:string, owner:string, title:string, details:string, category:string, address:string,
  date:string, budget:number, urgent:boolean, phone:string, assigned?:string, completed?:string,
  customer?:string
}
export type Account = {
  id:string, name:string, role:Role, contact:string, salt:string, hash:string, trade:string,
  city:string, favorites:string[], bookings:Booking[], notices:typeof notifications,
  unread:number, online:boolean, chats:Record<string,{mine:boolean,text:string}[]>
}
type Database = { users:Account[], session:string, jobs:Job[] }
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
export function account(role:Role,name:string,contact:string,demo=false):Account {
  const sample=demo && role==='customer'
  return {id:demo?role:uid(),role,name,contact,salt:'',hash:'',trade:'plumber',
    city:locations[0],favorites:sample?['p2']:[],bookings:sample?structuredClone(bookings):[],
    notices:sample?structuredClone(notifications):[],unread:sample?notifications.length:0,
    online:true,chats:{}}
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
const key='hepaura.v1'
function load():Database {
  try {const raw=localStorage.getItem(key); if(raw)return JSON.parse(raw)} catch {}
  return init()
}
export const db=load()
export function save(){
  try {localStorage.setItem(key,JSON.stringify(db));return true} catch {return false}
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
export function removeAccount(u:Account){
  db.users=db.users.filter(x=>x!==u)
  db.jobs=db.jobs.filter(j=>j.owner!==u.id && !(j.assigned===u.id && j.completed))
  for(const j of db.jobs) if(j.assigned===u.id) delete j.assigned
  db.session=''
}
export function notify(user:Account,title:string,body:string){
  user.notices.unshift({id:uid(),title,body,time:new Date().toLocaleDateString('en-IN')})
  user.unread++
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
  return job.completed?'Completed':job.assigned?'Accepted':'Open'
}

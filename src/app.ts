import { paired, startPair, type Job } from './model.ts'
import { leavePair, pairing, sendPair } from './pair.ts'
import { receiveMedia } from './media.ts'
import { receiveSignal, type Signal } from './calls.ts'
import { locations, categories, formatPrice } from './data.ts'
import { current, migrate, reloadStore, expired, archived, canContact, canAccept, cancelJob, save, notify, db, account, uid, derive, normalize, preview, today, displayDate, removeAccount, type Account, type Role } from './model.ts'
import { ui, selected, view, results, sheetView, getJob, categoryRow, rateFor } from './views.ts'

import { quote, durationText, expiration, refundFor } from './pricing.ts'
import { refreshMedia, draft, addPhoto, persistDraft, deleteMedia, mediaPending, record, stopRecording, discard } from './media.ts'
import { callJob, validateCall, endCall } from './calls.ts'
const root=document.querySelector<HTMLElement>('#app')!
const sheet=document.querySelector<HTMLDialogElement>('#sheet')!
const toast=document.querySelector<HTMLElement>('#toast')!
let hideToast=0
function flash(message:string){
  clearTimeout(hideToast)
  toast.textContent=message
  hideToast=window.setTimeout(()=>toast.textContent='',2700)
}
function closeSheet(){
  if(ui.modal==='pair'&&!paired)leavePair()
  if(sheet.open){if(sheet.querySelector('[data-busy]'))stopRecording();sheet.close()}
  ui.modal=''
  sheet.innerHTML=''
  refreshMedia()
}
function render(preserve=false,message=''){
  const scroll=preserve?root.querySelector('main')?.scrollTop:0
  const horizontal=preserve?root.querySelector('.rail')?.scrollLeft:0
  closeSheet()
  stopRecording()
  pruneExpired()
  root.innerHTML=view()
  refreshMedia()
  updateClock()
  updatePrice(root.querySelector('#post'))
  validateCall()
  root.querySelector('main')!.scrollTop=scroll||0
  const rail=root.querySelector('.rail')
  if(rail)rail.scrollLeft=horizontal||0
  if(!save())flash('Storage unavailable. Changes are temporary.')
  else if(message)flash(message)
}
function modal(name:string){
  ui.modal=name
  if(name==='alerts'){ current().unread=0;save();root.querySelector('.round i')?.remove()
    root.querySelector('[data-act="modal:alerts"]')?.setAttribute('aria-label','Notifications, 0 new') }
  sheet.innerHTML=sheetView()
  if(!sheet.open)sheet.showModal()
  sheet.scrollTop=0
  if(name==='pair')pairing(ui.role,()=>start(startPair(ui.role)),receivePacket,disconnectPair)
  refreshMedia()
  updatePrice(sheet.querySelector('#book'))
  const list=sheet.querySelector('.messages')
  if(list)list.scrollTop=list.scrollHeight
}
function disconnectPair(){
  endCall()
  leavePair()
  location.reload()
}
function start(user?:Account){
  if(!user&&paired)return disconnectPair()
  endCall()
  db.session=user?.id||''
  migrate()
  Object.assign(ui,{page:user?'home':'intro',step:2,signup:false,query:'',category:'',offer:0,posted:'',dashboardTab:'nearby',past:false,trade:'plumber'})
  render()
}
function back(){
  if(document.querySelector('#call[open]')){endCall();return true}
  if(ui.modal){closeSheet();return true}
  if(ui.page==='intro'){
    if(ui.step===0)return false
    ui.step--
  }else if(ui.page==='login'){ui.page='intro';ui.signup=false}
  else if(ui.page==='detail'){
    ui.page=ui.origin;render()
    root.querySelector('main')!.scrollTop=ui.offset
    const rail=root.querySelector('.rail')
    if(rail)rail.scrollLeft=ui.horizontal
    return true
  }else if(ui.page==='home')return false
  else if(['favorites','transactions','privacy','terms','delete'].includes(ui.page)&&current().role==='customer')ui.page='profile'
  else ui.page='home'
  render()
  return true
}
function handle(action:string,el:HTMLElement){
  const [cmd,value]=action.split(':')
  const u=current()
  switch(cmd){
    case 'step':ui.step=Number(value);break
    case 'role':ui.role=value as Role;ui.page='login';break
    case 'toggle-auth':ui.signup=!ui.signup;break
    case 'demo':return start(preview(ui.role))
    case 'logout':return start()
    case 'erase':{
      const old=db.jobs.slice()
      removeAccount(u)
      deleteMedia(old.filter(j=>!db.jobs.includes(j)))
      return start()
    }
    case 'back':return back()
    case 'close':return closeSheet()
    case 'tab':case 'page':
      if(ui.page!==value){ui.trade='plumber';ui.posted='';ui.past=false}
      ui.page=value;break
    case 'modal':if(!activeAuth)modal(value);return
    case 'city':u.city=locations[Number(value)];ui.category='';ui.query='';break
    case 'offer':ui.offer=Number(value);return render(true)
    case 'request':ui.page='post';ui.posted='';ui.trade=ui.category||'plumber';break
    case 'category':ui.category=ui.category===value?'':value;return render(true)
    case 'clear':ui.query='';ui.category='';return render(true)
    case 'provider':
      ui.offset=root.querySelector('main')!.scrollTop
      ui.horizontal=root.querySelector('.rail')?.scrollLeft||0
      ui.origin=ui.page;ui.page='detail';ui.provider=value;break
    case 'favorite':
      if(u.favorites.includes(ui.provider))u.favorites=u.favorites.filter(x=>x!==ui.provider)
      else u.favorites.push(ui.provider)
      return render(true)
    case 'current':case 'past':ui.past=cmd==='past';break
    case 'cancel':{
      const j=db.jobs.find(x=>x.id===value)
      if(!j||j.owner!==u.id||archived(j)||expired(j))return render(true)
      ui.target=value
      return modal('cancel')
    }
    case 'thread':{
      ui.target=value
      if(canContact(getJob()))modal('thread')
      return
    }
    case 'call':return callJob(value)
    case 'record':return record(el.closest('form')!,el)
    case 'discard':return discard(el.closest('form')!,value)
    case 'trade':{
      ui.trade=value
      closeSheet()
      const form=root.querySelector<HTMLFormElement>('#post')!
      form.querySelector('.category-picker')!.outerHTML=categoryRow(true)
      const rate=form.querySelector<HTMLInputElement>('[name=budget]')
      if(rate&&!rate.dataset.edited)rate.value=String(rateFor(value))
      updatePrice(form)
      return
    }
    case 'again':ui.posted='';break
    case 'nearby':case 'mine':ui.dashboardTab=cmd;break
    case 'online':u.online=!u.online;return render(true)
    case 'accept':case 'depart':case 'complete':{
      const job=db.jobs.find(j=>j.id===value)
      if(!job||archived(job)||expired(job))return render(true,'Request no longer available')
      if(cmd==='accept'){
        if(!canAccept(job,u)||!u.online)return
        job.assigned=u.id
        ui.dashboardTab='mine'
      }else{
        if(job.assigned!==u.id)return
        if(cmd==='depart'&&!job.departed)job.departed=Date.now()
        else if(cmd==='complete'&&job.departed)job.completed=today()
        else return
      }
      sendPair(cmd,job.id)
      const owner=db.users.find(a=>a.id===job.owner)
      const title=job.completed?'Job completed':job.departed?'Journey started':'Job accepted'
      if(owner)notify(owner,title,u.name+' · '+job.title)
      return render(false,title)
    }
    default:return
  }
  render()
}
document.addEventListener('click',e=>{
  const target=e.target as HTMLElement
  if(target===sheet){
    const box=sheet.getBoundingClientRect()
    if(e.clientY<box.top||e.clientX<box.left||e.clientX>box.right||e.clientY>box.bottom)closeSheet()
    return
  }
  const button=target.closest<HTMLElement>('[data-act]')
  if(button)handle(button.dataset.act!,button)
})
sheet.addEventListener('cancel',e=>{e.preventDefault();closeSheet()})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!sheet.open&&!document.querySelector('#call[open]'))back()})
root.addEventListener('input',e=>{
  const input=e.target as HTMLInputElement
  if(input.type==='search'&&input.id!=='filter-categories'){
    ui.query=input.value
    document.getElementById('results')!.innerHTML=results()
  }
})
const phoneValid=(s:string)=>/^\+?\d{7,15}$/.test(normalize(s))
async function authenticate(data:FormData){
  const role=ui.role, creating=ui.signup
  const contact=normalize(String(data.get('contact')).trim())
  const password=String(data.get('password'))
  if(!phoneValid(contact)&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact))return 'Enter a phone number or email.'
  const found=db.users.find(a=>a.role===role&&a.hash&&a.contact===contact)
  if(!crypto.subtle)return 'Local sign-in is unavailable here. Try the demo instead.'
  if(creating){
    if(found)return 'This profile already exists. Log in instead.'
    if(password.length<8)return 'Use at least 8 characters for your password.'
    const user=account(role,String(data.get('name')).trim(),contact)
    user.trade=String(data.get('trade')||'plumber')
    user.salt=uid()
    user.hash=await derive(password,user.salt)
    if(document.getElementById('auth')!==activeAuth)return
    db.users.push(user);start(user)
  }else{
    if(!found||await derive(password,found.salt)!==found.hash)return 'Check your local account details or try the demo.'
    if(document.getElementById('auth')===activeAuth)start(found)
  }
}
let activeAuth:HTMLFormElement|null=null
document.addEventListener('submit',async e=>{
  e.preventDefault()
  const form=e.target as HTMLFormElement
  const data=new FormData(form)
  const value=(key:string)=>String(data.get(key)||'').trim()
  const error=(text:string)=>{const box=form.querySelector('.error');if(box)box.textContent=text}
  for(const input of form.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('[required]')){
    if(!input.value.trim()){input.focus();return error('Fill in all required fields.')}
  }
  if(form.dataset.pending)return
  if(mediaPending(form))return error('Finish recording or preparing the photo first.')
  if(form.id==='auth'){
    if(activeAuth||paired)return
    activeAuth=form
    const send=form.querySelector('button')!
    send.disabled=true
    try{error(await authenticate(data)||'')}catch{error('Could not open this profile. Try the demo.')}
    finally{activeAuth=null;send.disabled=false}
    return
  }
  const u=current(), p=selected()
  if(form.id==='chat'){
    const messages=u.chats[p.id]??=[]
    messages.push({mine:true,text:value('message')},{mine:false,text:messages.length?'Please pick an available date and time using the booking button.':'Thanks! I can check that for you. When would you like me to come?'})
    if(!save())flash('Unable to save chat')
    modal('chat');sheet.querySelector('input')?.focus()
  }
  if(form.id==='edit'){
    if(value('phone')&&!phoneValid(value('phone')))return error('Enter a valid phone number.')
    if(!locations.includes(value('city')))return error('Choose your location.')
    Object.assign(u,{name:value('name'),phone:value('phone'),email:value('email'),address:value('address'),city:value('city')})
    return render(false,'Profile updated')
  }
  if(form.id==='cancel-job'){
    const j=getJob()
    if(!j||archived(j)||expired(j))return render(true,'This booking is no longer active.')
    if(String(j.departed||0)!==value('travel')){
      modal('cancel')
      sheet.querySelector<HTMLTextAreaElement>('textarea')!.value=value('reason')
      sheet.querySelector('.error')!.textContent='Travel status changed. Review the new refund before confirming.'
      return
    }
    if(!cancelJob(j,value('reason')))return error('Enter a cancellation reason.')
    sendPair('cancel',j.id,value('reason'))
    notify(u,'Booking cancelled',j.title+' · Estimated refund '+formatPrice(j.cancelled!.refund))
    return render(false,'Cancelled · Refund '+formatPrice(j.cancelled!.refund))
  }
  if(form.id==='thread'){
    const j=getJob(),text=value('message')
    if(!canContact(j)||!j)return render(true,'This chat has closed.')
    if(!text&&!draft(form).voice)return error('Type a message or record a voice note.')
    form.dataset.pending='yes'
    try{
      const ids=await persistDraft(form)
      if(!form.isConnected||!canContact(getJob()))return
      const live=getJob()!
      ;(live.messages??=[]).push({sender:u.id,text,voice:ids.voice})
      if(!save()){live.messages.pop();return error('Cannot save this message. Check storage.')}
      sendPair('message',live.id,{text,voice:ids.voice})
      modal('thread')
    }catch{error('Could not save your voice note. Check storage.')}
    finally{delete form.dataset.pending}
    return
  }
  if(form.id==='book'||form.id==='post'){
    const direct=form.id==='book', urgent=!direct&&ui.page==='emergency'
    if(urgent&&!phoneValid(value('phone')))return error('Enter a valid contact number.')
    if(direct&&!p.available)return error('Provider unavailable.')
    try{
      const cost=urgent?undefined:formPrice(form)
      const expiresAt=urgent?expiration(Number(value('expiry'))):undefined
      if(direct&&cost&&db.jobs.some(j=>j.owner===u.id&&j.providerId===p.id&&!archived(j)&&j.schedule&&
          j.schedule.start<cost.schedule.end&&j.schedule.end>cost.schedule.start))return error('This overlaps your existing booking.')
      form.dataset.pending='yes'
      const files=await persistDraft(form)
      if(!form.isConnected)return
      const id=uid()
      const title=direct?p.job+' service':value('title')||value('details')
      db.jobs.unshift({id,owner:u.id,providerId:direct?p.id:undefined,title,details:value('details'),category:direct?p.category:ui.trade,
        address:value('address'),budget:cost?.total||0,date:value('date'),schedule:cost?.schedule,
        phone:value('phone'),urgent,expiresAt,...files})
      if(!save()){const removed=db.jobs.shift()!;deleteMedia([removed]);return error('Not enough storage to save the booking.')}
      sendPair('post',id,db.jobs[0])
      if(direct){
        notify(u,'Booking requested',p.name+' · '+displayDate(value('date'))+' at '+value('time'))
        ui.page='bookings';ui.past=false;render(false,'Waiting for provider acceptance')
      }else{ui.posted=id;render()}
    }catch(e){error(e instanceof Error?e.message:'Could not save your request.')}
    finally{delete form.dataset.pending}
  }
})

function formPrice(form:HTMLFormElement){
  const f=new FormData(form)
  return quote(f.get('date')+'T'+f.get('time'),f.get('endDate')+'T'+f.get('endTime'),Number(f.get('budget')))
}
function updatePrice(form:HTMLFormElement|null){
  const output=form?.querySelector('output')
  if(!output||!form)return
  try{
    const {schedule,total}=formPrice(form)
    output.innerHTML=`<span>${durationText(schedule.minutes)} × ${formatPrice(schedule.rate)}/hr</span><span class="row">Total to pay <strong>${formatPrice(total)}</strong></span>`
    output.classList.remove('invalid')
  }catch(e){output.textContent=(e as Error).message;output.classList.add('invalid')}
}
document.addEventListener('input',e=>{
  const input=e.target as HTMLInputElement
  if(input.id==='filter-categories'){
    const items=Array.from(sheet.querySelectorAll<HTMLElement>('.extra-tile'))
    for(const option of items)option.hidden=!option.textContent!.toLowerCase().includes(input.value.trim().toLowerCase())
    sheet.querySelector<HTMLElement>('#no-service')!.hidden=items.some(o=>!o.hidden)
  }
  const form=input.form
  if(!form||!['post','book'].includes(form.id))return
  if(input.name==='budget')input.dataset.edited='yes'
  if(input.name==='date'){
    const end=form.querySelector<HTMLInputElement>('[name=endDate]')!
    if(input.value&&end.value<input.value)end.value=input.value
    end.min=input.value||today()
  }
  if(['date','time','endDate','endTime','budget'].includes(input.name))updatePrice(form)
})
document.addEventListener('change',e=>{
  const input=e.target as HTMLInputElement
  if(input.name==='photo'&&input.files?.length)void addPhoto(input)
})
function pruneExpired(){
  const old=db.jobs.filter(j=>expired(j))
  if(!old.length)return false
  db.jobs=db.jobs.filter(j=>!old.includes(j))
  deleteMedia(old)
  save()
  return true
}
function updateClock(){
  for(const el of root.querySelectorAll<HTMLElement>('[data-expiry]')){
    const sec=Math.max(0,Math.ceil((Number(el.dataset.expiry)-Date.now())/1000))
    el.textContent='Expires in '+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')
  }
}
function checkExpiry(){
  if(pruneExpired()&&(root.querySelector('[data-expiry]')||ui.posted&&!db.jobs.some(j=>j.id===ui.posted)))render(true,'Emergency post expired')
  updateClock()
}
window.setInterval(checkExpiry,1000)
document.addEventListener('visibilitychange',checkExpiry)

// The Capacitor bridge is injected by the installed native runtime.
type Bridge={Plugins?:{App?:{addListener:(event:string,listener:()=>void)=>void,minimizeApp:()=>void}}}
const nativeApp=(window as Window & {Capacitor?:Bridge}).Capacitor?.Plugins?.App
nativeApp?.addListener('backButton',()=>{if(!back())nativeApp.minimizeApp()})
render()

;(window as Window & {hepBack?:()=>boolean}).hepBack=back

window.addEventListener('storage',e=>{
  if(paired||e.key!=='hepaura.v1'||!e.newValue)return
  reloadStore(e.newValue)
  updateSession()
})
function updateSession(){
  validateCall()
  if(!current()){
    if(!['intro','login'].includes(ui.page))start()
    return
  }
  if(ui.modal==='thread'){
    if(!canContact(getJob()))return render(true,'Chat closed')
    const messages=sheet.querySelector('.messages')!
    const updated=document.createElement('div')
    updated.innerHTML=sheetView()
    messages.replaceChildren(...updated.querySelector('.messages')!.childNodes)
    refreshMedia()
    messages.scrollTop=messages.scrollHeight
    return
  }
  if(ui.modal||root.querySelector('form'))return
  if(ui.page==='bookings'||ui.page==='detail'||current().role==='provider')render(true)
}
let touch:{x:number,y:number,area:string}|undefined
document.addEventListener('touchstart',e=>{
  touch=undefined
  if(e.touches.length!==1)return
  const target=e.target as Element, t=e.touches[0]
  if(target.closest('input,textarea,select,audio,.rail,#call,form'))return
  const area=sheet.open?(target.closest('.sheet-head')?'sheet':''):
    target.closest('.offer')?'offer':ui.page==='intro'?'intro':ui.page==='bookings'?'bookings':
    current()?.role==='provider'&&ui.page==='home'?'jobs':ui.page==='detail'?'detail':''
  if(area)touch={x:t.clientX,y:t.clientY,area}
},{passive:true})
document.addEventListener('touchcancel',()=>touch=undefined)
document.addEventListener('touchend',e=>{
  if(!touch||!e.changedTouches.length)return
  const {x,y,area}=touch
  touch=undefined
  const dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y
  if(area==='sheet'&&dy>65&&Math.abs(dx)<dy/2)return closeSheet()
  if(Math.abs(dx)<44||Math.abs(dx)<Math.abs(dy)*1.6)return
  if(area==='offer')ui.offer=1-ui.offer
  else if(area==='intro')ui.step=Math.max(0,Math.min(2,ui.step+(dx<0?1:-1)))
  else if(area==='bookings')ui.past=dx<0
  else if(area==='jobs')ui.dashboardTab=dx<0?'mine':'nearby'
  else if(area==='detail'&&dx>0)return back()
  else return
  render(area==='offer')
},{passive:true})

// Apply only the other role's actions. The paired demo never imports another device's account data.
function receivePacket({kind,id,data}:{kind:string,id:string,data:unknown}){
  if(!/^[a-f0-9]{32}$/.test(id))return
  const user=current(),pro=user.role==='provider'
  const job=db.jobs.find(j=>j.id===id)
  const clean=(text:unknown,max=600)=>typeof text==='string'?text.slice(0,max):''
  const mediaId=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value)?value:undefined
  if(kind==='file')return receiveMedia(id,data)
  if(kind==='post'&&pro&&!job){
    const j=data as Job
    const item:Job={id,owner:'customer',title:clean(j.title),details:clean(j.details),category:clean(j.category,32),
      address:clean(j.address,200),phone:clean(j.phone,20),date:'',budget:0,urgent:!!j.urgent,
      photo:mediaId(j.photo),voice:mediaId(j.voice),providerId:clean(j.providerId,12)||undefined}
    if(!categories.some(c=>c.id===item.category))return
    if(item.urgent){
      if(!Number.isFinite(j.expiresAt))return
      item.expiresAt=Math.min(j.expiresAt!,Date.now()+3600000)
      if(expired(item))return
    }else{
      const s=j.schedule
      if(!s||![s.start,s.end].every(v=>/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v)))return
      item.schedule=quote(s.start,s.end,s.rate,0).schedule
      if(!Number.isFinite(j.budget)||j.budget<0)return
      item.budget=j.budget
      item.date=s.start.slice(0,10)
    }
    db.jobs.unshift(item)
  }else{
    if(!job||expired(job)||archived(job))return
    if(kind==='accept'&&!pro&&!job.assigned)job.assigned='provider'
    else if(kind==='depart'&&!pro&&job.assigned&&!job.departed)job.departed=Date.now()
    else if(kind==='complete'&&!pro&&job.departed)job.completed=today()
    else if(kind==='cancel'&&pro&&clean(data)){
      job.cancelled={reason:clean(data,240),at:Date.now(),...refundFor(job.budget,!!job.departed)}
    }else if(kind==='message'&&canContact(job)){
      const m=data as {text:string,voice?:string}
      ;(job.messages??=[]).push({sender:pro?'customer':'provider',text:clean(m.text),voice:mediaId(m.voice)})
    }else if(kind==='call'&&canContact(job)){
      void receiveSignal(data as Signal)
      return
    }else return
    if(!pro&&kind!=='message')notify(user,job.completed?'Job completed':job.departed?'Journey started':'Job accepted',job.title)
  }
  updateSession()
}

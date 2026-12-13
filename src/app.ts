import { locations } from './data.ts'
import { current, save, notify, db, account, uid, derive, normalize, preview, today, displayDate, removeAccount, type Account, type Role } from './model.ts'
import { ui, selected, view, results, sheetView } from './views.ts'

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
  if(sheet.open)sheet.close()
  ui.modal=''
  sheet.innerHTML=''
}
function render(preserve=false,message=''){
  const scroll=preserve?root.querySelector('main')?.scrollTop:0
  const horizontal=preserve?root.querySelector('.rail')?.scrollLeft:0
  closeSheet()
  root.innerHTML=view()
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
  const list=sheet.querySelector('.messages')
  if(list)list.scrollTop=list.scrollHeight
}
function start(user?:Account){
  db.session=user?.id||''
  Object.assign(ui,{page:user?'home':'intro',step:2,signup:false,query:'',category:'',offer:0,posted:'',dashboardTab:'nearby',past:false,trade:'plumber'})
  render()
}
function back(){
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
    case 'erase':removeAccount(u);return start()
    case 'back':return back()
    case 'close':return closeSheet()
    case 'tab':case 'page':
      if(ui.page!==value){ui.trade='plumber';ui.posted='';ui.past=false}
      ui.page=value;break
    case 'modal':return modal(value)
    case 'city':u.city=locations[Number(value)];ui.category='';ui.query='';break
    case 'offer':ui.offer=Number(value);return render(true)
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
    case 'cancel':case 'withdraw':ui.target=value;return modal(cmd)
    case 'confirm':
      if(ui.modal==='cancel'){
        const b=u.bookings.find(x=>x.id===ui.target&&x.status==='upcoming')
        if(!b)return closeSheet()
        b.status='cancelled'
        notify(u,'Booking cancelled',b.service+' · '+b.date)
        return render(false,'Booking cancelled')
      }
      db.jobs=db.jobs.filter(j=>!(j.id===ui.target&&j.owner===u.id&&!j.assigned))
      return render(false,'Request withdrawn')
    case 'trade':
      ui.trade=value
      el.parentElement!.querySelectorAll('button').forEach(b=>{
        b.classList.toggle('chosen',b===el);b.setAttribute('aria-pressed',String(b===el))
      })
      return
    case 'again':ui.posted='';break
    case 'nearby':case 'mine':ui.dashboardTab=cmd;break
    case 'online':u.online=!u.online;return render(true)
    case 'accept':case 'complete':{
      const job=db.jobs.find(j=>j.id===value)
      if(!job||job.completed)return
      if(cmd==='accept'){
        if(!u.online||job.assigned)return
        job.assigned=u.id
      }else{
        if(job.assigned!==u.id)return
        job.completed=today()
      }
      const owner=db.users.find(a=>a.id===job.owner)
      const title=job.completed?'Job completed':'Job accepted'
      if(owner)notify(owner,title,u.name+' · '+job.title)
      return render(true,title+(job.completed?'':' · View in My jobs'))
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
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!sheet.open)back()})
root.addEventListener('input',e=>{
  const input=e.target as HTMLInputElement
  if(input.type==='search'){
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
  if(form.id==='auth'){
    if(activeAuth)return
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
  if(form.id==='book'){
    const date=value('date'),time=value('time')
    const when=new Date(date+'T'+time)
    if(!p.available||!(when.getTime()>Date.now()))return error('Choose a future date and time.')
    const localTime=when.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'})
    if(u.bookings.some(b=>b.providerId===p.id&&b.date===displayDate(date)&&b.time===localTime&&b.status==='upcoming'))return error('You have already booked this time.')
    u.bookings.unshift({id:uid(),providerId:p.id,service:p.job+' service',date:displayDate(date),time:localTime,address:value('address'),amount:p.price,status:'upcoming'})
    notify(u,'Booking confirmed',p.name+' · '+displayDate(date)+' at '+localTime)
    ui.page='bookings';ui.past=false;render(false,'Booked '+p.name)
  }
  if(form.id==='post'){
    const urgent=ui.page==='emergency'
    if(urgent&&!phoneValid(value('phone')))return error('Enter a valid contact number.')
    if(!urgent&&value('date')<today())return error('Choose today or a future date.')
    ui.posted=uid()
    db.jobs.unshift({id:ui.posted,owner:u.id,title:value('title')||value('details'),details:value('details'),
      category:ui.trade,address:value('address'),budget:Number(value('budget')),date:value('date'),phone:value('phone'),urgent})
    render()
  }
})

// The Capacitor bridge is injected by the installed native runtime.
type Bridge={Plugins?:{App?:{addListener:(event:string,listener:()=>void)=>void,minimizeApp:()=>void}}}
const nativeApp=(window as Window & {Capacitor?:Bridge}).Capacitor?.Plugins?.App
nativeApp?.addListener('backButton',()=>{if(!back())nativeApp.minimizeApp()})
render()

;(window as Window & {hepBack?:()=>boolean}).hepBack=back

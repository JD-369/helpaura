import { db, current, archived, expired, canAccept, save, providerName, type Account, type Job } from './model.ts'
import { formatPrice } from './data.ts'
import { bookingRef, ui, sheetView } from './views.ts'

type AlertsBridge={
  enable:()=>void,clear:()=>void,allowed:()=>boolean,
  show:(key:string,title:string,body:string,ring:boolean)=>void,
  stopRing:()=>void,pending:()=>boolean,destination?:()=>string,unbind?:()=>void,subscription?:()=>string
}
export const phoneAlerts=(window as Window & {HelpAuraAlerts?:AlertsBridge}).HelpAuraAlerts
let bannerTimer=0
function popupNotice(key:string,title:string,body:string,ring=false){
  if(phoneAlerts?.allowed()){
    phoneAlerts.show(key,title,body,ring)
    return
  }
  if(document.hidden||ring||ui.modal==='alerts')return
  let banner=document.querySelector<HTMLElement>('#activity-banner')
  if(!banner){
    banner=document.createElement('button')
    banner.dataset.act='banner'
    banner.id='activity-banner'
    banner.setAttribute('role','status')
    document.body.append(banner)
  }
  const message=title+' · '+body
  banner.dataset.key=key
  banner.dataset.message=message
  banner.setAttribute('aria-label',message)
  banner.hidden=false
  if('showPopover' in banner){
    banner.popover='manual'
    if(!banner.matches(':popover-open'))banner.showPopover()
  }
  clearTimeout(bannerTimer)
  bannerTimer=window.setTimeout(()=>banner?.remove(),3400)
}
function refreshBell(u:Account){
  const bell=document.querySelector('[data-act="modal:alerts"]')
  if(bell){
    bell.setAttribute('aria-label','Notifications, '+u.unread+' new')
    if(!u.unread)bell.querySelector('i')?.remove()
    else if(!bell.querySelector('i'))bell.append(document.createElement('i'))
  }
}
export function readNotices(){
  const u=current()
  if(!u)return
  u.unread=0
  refreshBell(u)
  document.querySelector('#activity-banner')?.remove()
  phoneAlerts?.clear()
  save()
}
function postNotice(u:Account,id:string,title:string,body:string,ring=false){
  const time=new Date().toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})
  u.notices.unshift({id,title,body,time})
  u.notices.length=Math.min(u.notices.length,150)
  u.unread=Math.min(u.unread+1,u.notices.length)
  popupNotice(id,title,body,ring)
}
function displayChanges(u:Account){
  if(ui.modal==='alerts'&&!document.hidden){
    const sheet=document.querySelector<HTMLElement>('#sheet')!
    sheet.innerHTML=sheetView()
    readNotices()
  }else{
    refreshBell(u)
    save()
  }
}
export function callNotice(j:Job,id:string,title:string,ring=false){
  const u=current()
  id=j.id+':call:'+id
  if(!u||u.notices.some(n=>n.id===id))return
  postNotice(u,id,title,bookingRef(j.id)+' · '+j.title,ring)
  displayChanges(u)
}
// Use booking IDs and immutable milestone keys so polling, reconnects and role switches
// can catch up without repeating an alert or losing a transition between two polls.
export function syncNotices(){
  const u=current()
  if(!u)return
  const pro=u.role==='provider'
  const history=u.activity??={}
  let changed=false
  for(const j of db.jobs.slice().reverse()){
    if(j.owner==='sample'||!j.postedAt||!pro&&j.owner!==u.id)continue
    const mine=j.assigned===u.id
    if(pro&&!mine&&!history[j.id]&&!(canAccept(j,u)&&(u.online||j.providerId)))continue
    const first=!history[j.id]
    const seen=history[j.id]??=[]
    const body=bookingRef(j.id)+' · '+j.title.slice(0,100)
    const amount=formatPrice(j.budget)
    function event(key:string,title:string,detail=''){
      if(seen.includes(key))return
      seen.push(key)
      changed=true
      if(first&&archived(j))return
      postNotice(u,j.id+':'+key,title,body+(detail?' · '+detail:''))
    }
    if(!j.assigned&&!archived(j)&&!expired(j)){
      event('post',pro?(j.urgent?'Emergency request':j.providerId?'New direct booking':'New job request'):
        (j.urgent?'Emergency posted':j.providerId?'Booking requested':'Job posted'))
      if(!pro&&j.delivery==='opened')event('opened','A worker opened your emergency')
    }
    for(const q of j.quotes||[]){
      if(!pro||q.provider===u.id)event('bid-'+q.id,pro?'Quote sent':'New quote',(pro?'':q.name+' · ')+formatPrice(q.total))
    }
    if(j.assigned&&(mine||!pro)){
      event('accepted',pro?(j.selectedQuote?'Your quote was accepted':'Booking accepted'):
        (j.selectedQuote?'Worker confirmed':'Your booking was accepted'),pro?amount:providerName(j))
      if(j.testPaid)event('payment',pro?'Payment received · Journey unlocked':'Test payment successful',amount+' held in HelpAura’s test wallet')
      if(j.departed)event('depart',pro?'You started the journey':'Worker is on the way')
      if(j.arrivedAt)event('arrive',pro?'Arrival recorded':'Worker arrived',pro?'Ask for the arrival code':'Open the booking for your code')
      if(j.verifiedAt)event('verified','Arrival verified')
      if(j.workStartedAt)event('started','Work started')
      if(j.workEndedAt)event('finished',pro?'Waiting for customer confirmation':'Work finished · Please confirm')
      if(j.completed){
        event('confirmed','Work confirmed')
        event('credit',pro?'Earnings credited':'Worker credited',amount+(j.testPaid?' released from the test wallet':''))
      }
      if(j.review)event('rating',pro?'New rating':'Rating submitted',j.review.rating+' / 5 stars')
      j.messages?.forEach((m,i)=>{
        if(m.sender!==u.id)event('message-'+i,m.voice?'New voice note':'New chat message')
      })
    }
    if(pro&&!mine&&j.assigned&&j.quotes?.some(q=>q.provider===u.id&&!q.sample))event('closed','Request assigned to another worker')
    if(j.cancelled){
      event('cancel','Booking cancelled')
      if(j.testPaid)event('refund','Test wallet refund',formatPrice(j.cancelled.refund)+' returned'+
        (j.cancelled.deduction?' · '+formatPrice(j.cancelled.deduction)+' travel deduction':''))
    }else if(expired(j))event('expiry','Emergency expired')
  }
  if(changed)displayChanges(u)
  else refreshBell(u)
}

import { cloudReceipt } from './cloud.ts'
import { sendPair } from './pair.ts'
import { canAccept, db, current, notify, save, type Job } from './model.ts'
import { button, icon, esc } from './views.ts'

// Keep the alert outside #app so a job update cannot interrupt the countdown.
let activeId='',alertTimer=0
let chime:AudioContext|undefined
export function enableChime(){
  if(!window.AudioContext)return
  try{
    chime??=new AudioContext()
    if(chime.state==='suspended')void chime.resume().catch(()=>{})
  }catch{}
}
function signalEmergency(){
  try{
    const native=(window as Window & {HelpAuraPulse?:{alertWorker:()=>void}}).HelpAuraPulse
    if(native)native.alertWorker()
    else navigator.vibrate?.([130,80,160])
  }catch{}
  if(!chime||chime.state!=='running')return
  for(const [i,hz] of [659,880,988].entries()){
    const start=chime.currentTime+i*0.17
    const tone=chime.createOscillator(),volume=chime.createGain()
    tone.frequency.value=hz
    volume.gain.setValueAtTime(0,start)
    volume.gain.linearRampToValueAtTime(.07,start+.025)
    volume.gain.exponentialRampToValueAtTime(.0001,start+.28)
    tone.connect(volume).connect(chime.destination)
    tone.start(start);tone.stop(start+.3)
  }
}
export function hideUrgent(){
  clearTimeout(alertTimer)
  document.getElementById('urgent-popup')?.remove()
  activeId=''
}
export function checkUrgent(){
  const u=current(),now=Date.now()
  if(!u||u.role!=='provider'||!u.online||document.hidden)return hideUrgent()
  const eligible=(j:Job)=>j.urgent&&!!j.postedAt&&now>=j.postedAt&&now-j.postedAt<=1800000&&
    canAccept(j,u)&&!j.quotes?.some(q=>q.provider===u.id&&!q.sample)
  if(activeId){
    if(db.jobs.some(j=>j.id===activeId&&eligible(j)))return
    hideUrgent()
  }
  if(document.querySelector('dialog[open]'))return
  const job=db.jobs.find(j=>eligible(j)&&!u.alerted?.includes(j.id))
  if(!job)return
  activeId=job.id
  u.alerted=[job.id,...(u.alerted||[]).filter(id=>db.jobs.some(j=>j.id===id&&eligible(j)))]
  notify(u,'Emergency request',job.title)
  save()
  const bell=document.querySelector('[data-act="modal:alerts"]')
  if(bell){
    bell.setAttribute('aria-label','Notifications, '+u.unread+' new')
    if(!bell.querySelector('i'))bell.append(document.createElement('i'))
  }
  const el=document.createElement('aside')
  el.id='urgent-popup'
  el.setAttribute('role','alert')
  el.innerHTML=`<div class="row"><strong class="line">${icon('Siren')} Emergency request</strong>
    ${button('dismiss-urgent',icon('X',19),'round','Dismiss emergency')}</div>
    ${button('open-urgent:'+job.id,`<span><b>${esc(job.title)}</b><small>View request</small></span>${icon('ChevronRight')}`,'row wide')}`
  document.getElementById('phone')!.append(el)
  job.delivery='shown'
  sendPair('alert',job.id,'shown')
  cloudReceipt(job.id,'shown')
  alertTimer=window.setTimeout(hideUrgent,10000)
  signalEmergency()
}

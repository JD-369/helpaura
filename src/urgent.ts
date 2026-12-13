import { cloudReceipt } from './cloud.ts'
import { sendPair } from './pair.ts'
import { canAccept, db, current, notify, save, type Job } from './model.ts'
import { button, icon, esc, categoryName } from './views.ts'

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
const popupMs=10000
let countdownTimer=0
let activeTones:OscillatorNode[]=[]
function signalEmergency(){
  try{
    const native=(window as Window & {HelpAuraPulse?:{alertWorker:()=>void}}).HelpAuraPulse
    if(native)native.alertWorker()
    else navigator.vibrate?.([220,100,220,100,320])
  }catch{}
  enableChime()
  if(!chime)return
  // Alternate two pitches in short bursts with a pause between them. Keep device volume unchanged.
  const start=chime.currentTime
  for(let ms=0;ms<popupMs;ms+=2000){
    for(const [i,hz] of [880,1175,880,1175].entries()){
      const at=start+ms/1000+i*.23
      const tone=chime.createOscillator(),volume=chime.createGain()
      tone.frequency.value=hz
      volume.gain.setValueAtTime(0,at)
      volume.gain.linearRampToValueAtTime(.14,at+.018)
      volume.gain.setValueAtTime(.14,at+.11)
      volume.gain.exponentialRampToValueAtTime(.0001,at+.21)
      tone.connect(volume).connect(chime.destination)
      tone.onended=()=>{tone.disconnect();volume.disconnect()}
      tone.start(at);tone.stop(at+.22)
      activeTones.push(tone)
    }
  }
}
export function hideUrgent(){
  if(!activeId)return
  clearTimeout(alertTimer)
  clearInterval(countdownTimer)
  for(const tone of activeTones){tone.disconnect();tone.stop()}
  activeTones=[]
  try{
    const native=(window as Window & {HelpAuraPulse?:{stopAlert?:()=>void}}).HelpAuraPulse
    if(native)native.stopAlert?.()
    else navigator.vibrate?.(0)
  }catch{}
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
  el.innerHTML=`<div class="row urgent-head">
    <strong class="line">${icon('Siren',20)} Emergency request</strong>
    <span class="urgent-seconds" aria-hidden="true">10s</span>
    ${button('dismiss-urgent',icon('X',20),'round','Dismiss emergency')}</div>
    ${button('open-urgent:'+job.id,`<span class="urgent-body">
      <span class="urgent-symbol">${icon('Siren',38)}</span>
      <small>${esc(categoryName(job.category))}</small>
      <b>${esc(job.title)}</b></span>
      <span class="primary red wide">View request ${icon('ChevronRight',20)}</span>`,'urgent-open wide')}`
  document.getElementById('phone')!.append(el)
  const counter=el.querySelector<HTMLElement>('.urgent-seconds')!
  const deadline=performance.now()+popupMs
  countdownTimer=window.setInterval(()=>{
    counter.textContent=Math.max(0,Math.ceil((deadline-performance.now())/1000))+'s'
  },250)
  job.delivery='shown'
  sendPair('alert',job.id,'shown')
  cloudReceipt(job.id,'shown')
  alertTimer=window.setTimeout(hideUrgent,popupMs)
  signalEmergency()
}

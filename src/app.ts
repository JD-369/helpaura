import { validPin, validUpdate, tripSummary } from './routing.ts'
import { closeMap, pickDestination, expandRoute } from './maps.ts'
import { tickTravel, paintTravel, startNavigation, stopNavigation } from './tracking.ts'
import { syncNotices, readNotices, phoneAlerts } from './notices.ts'
import { holdPayment, rateJob, advanceJob, nextStep, elapsedWork, acknowledge, needsReview, stepNotice, type WorkerStep, type Review } from './journey.ts'
import { workNow, connectWork, inCloud, cloudAction, connectCloud, leaveCloud, cloudStatus, cloudReceipt } from './cloud.ts'
import { mountOffers, changeStep, reduced, spring, enterView, lensPosition, moveLens } from './motion.ts'
import { restoreLogin, loadLink, isAuthReturn, startGoogle, openEmailLink, emailLinks, challenge, remaining, otpEnabled, requestCode, verifyCode, resetCode, forgetLogin, signOutCode } from './otp.ts'
import { locate, selectedPin, setPin } from './location.ts'
import { mountPager } from './bookings.ts'
import { containsPhone, contactWarning } from './contact.ts'
import { sharedWork, solo, paired, canQuote, addBid, selectBid, startPair, type Job } from './model.ts'
import { leavePair, pairing, sendPair } from './pair.ts'
import { checkUrgent, hideUrgent, enableChime } from './urgent.ts'
import { idTypes, weekdays, proofTypes } from './views.ts'
import { storeProofs, removeProofs, receiveMedia } from './media.ts'
import { receiveSignal, type Signal } from './calls.ts'
import { locations, categories, formatPrice } from './data.ts'
import { settleRefund, savedPlaces, choosePlace, storageKey, current, migrate, reloadStore, expired, archived, canContact, canAccept, cancelJob, save, db, account, uid, derive, normalize, preview, today, displayDate, removeDeviceProfile, type Account, type Role } from './model.ts'
import { categoryName, jobDetails, postForm, requestList, refreshQuoteCounts, deliveryText, ui, selected, view, results, sheetView, getJob, categoryRow } from './views.ts'

import { quote, asUnit, billableText, rateTotal, expiration, refundFor } from './pricing.ts'
import { sharedDraft, askCamera, closeCamera, startCamera, capturePhoto, usePhoto, refreshMedia, draft, addPhoto, removePhoto, maxPhotos, persistDraft, deleteMedia, mediaPending, record, stopRecording, discard } from './media.ts'
import { callJob, validateCall, endCall } from './calls.ts'
try{if(localStorage.getItem('helpaura.theme')==='dark')document.documentElement.dataset.theme='dark'}catch{}
const root=document.querySelector<HTMLElement>('#app')!
const sheet=document.querySelector<HTMLDialogElement>('#sheet')!
const toast=document.querySelector<HTMLElement>('#toast')!
// Keep booking details open underneath confirmation, chat and review dialogs.
const jobPopup=document.querySelector<HTMLDialogElement>('#job-popup')!
let jobMarkup=''
let jobExit:Animation|undefined
function closeJob(){
  if(jobExit){jobExit.onfinish=null;jobExit.cancel();jobExit=undefined}
  jobPopup.style.transform=''
  if(!jobPopup.open)return
  jobPopup.close()
  jobPopup.replaceChildren()
  delete jobPopup.dataset.id
  jobMarkup=''
  paintTravel()
  refreshMedia()
}
function dismissJob(){
  if(reduced()||!jobPopup.open)return closeJob()
  if(jobExit)return
  jobExit=jobPopup.animate([{transform:jobPopup.style.transform||'none',opacity:1},
    {transform:'translateY(75px)',opacity:0}],{duration:160,easing:'ease-in'})
  jobExit.onfinish=closeJob
}
function refreshJob(id=jobPopup.dataset.id){
  if(!id||jobExit)return
  const j=db.jobs.find(item=>item.id===id)
  const user=current()
  if(!j||!user||expired(j)||root.dataset.page!==ui.page||
     !Array.from(root.querySelectorAll<HTMLElement>('[data-job]')).some(card=>card.dataset.job===id&&!card.inert))return closeJob()
  const html=jobDetails(j,user.role==='provider')
  if(!html)return closeJob()
  if(jobMarkup===html)return paintTravel()
  const top=jobPopup.open?jobPopup.scrollTop:0
  jobPopup.dataset.id=id
  jobMarkup=html
  jobPopup.innerHTML=html
  attachWorkSlides(jobPopup)
  if(!jobPopup.open)jobPopup.showModal()
  jobPopup.scrollTop=top
  paintTravel()
  refreshMedia()
  updateClock()
}
jobPopup.addEventListener('cancel',e=>{e.preventDefault();dismissJob()})

let hideToast=0
let pendingRequestRefresh=false
let bookingPager:ReturnType<typeof mountPager>
let offers:ReturnType<typeof mountOffers>
function switchRequest(show:boolean){
  const form=root.querySelector<HTMLFormElement>('#post')!
  closeCamera()
  if(form.dataset.pending||mediaPending(form)){
    flash('Finish recording or preparing your request first.')
    return false
  }
  const previous=root.querySelector(show?'.composer':'.submissions')
  previous?.querySelectorAll('audio').forEach(el=>el.pause())
  if(!show&&ui.posted){
    ui.posted=''
    root.querySelector('.sent')?.remove()
    form.outerHTML=postForm(ui.page==='emergency')
    updatePrice(root.querySelector('#post'))
    root.querySelector('.composer')!.scrollTop=0
    refreshMedia()
  }
  return true
}
function updateRequests(){
  const list=root.querySelector<HTMLElement>('.submissions')
  if(!list)return
  list.innerHTML=requestList(ui.page==='emergency')
  refreshJob()
  refreshQuoteCounts()
  refreshMedia()
  updateClock()
}
function requestTab(show:boolean,page=ui.page==='emergency'?'emergency':'post'){
  if(ui.page===page)return bookingPager?.select(show)
  ui.requests=show
  ui.page=page
  ui.posted=''
  render()
}
function showPosted(id:string){
  ui.posted=id
  syncNotices()
  const form=root.querySelector<HTMLFormElement>('#post')!
  delete form.dataset.pending
  updateRequests()
  root.querySelector('.submissions')!.scrollTop=0
  bookingPager?.select(true)
  if(!save())flash('Storage unavailable. Changes are temporary.')
}
function flash(message:string){
  clearTimeout(hideToast)
  toast.textContent=message
  hideToast=window.setTimeout(()=>toast.textContent='',2700)
}
let dismissal:Animation|undefined
function dismissSheet(){
  if(document.hidden||reduced()||!sheet.open)return closeSheet()
  if(dismissal||sheet.querySelector('form[data-pending]'))return
  const y=sheet.style.transform||'none'
  dismissal=sheet.animate([{transform:y,opacity:1},{transform:'translateY('+(y==='none'?42:185)+'px)',opacity:0}],{duration:145,easing:'ease-in'})
  dismissal.onfinish=()=>closeSheet()
}
function stopDismissal(){
  if(dismissal){dismissal.onfinish=null;dismissal.cancel();dismissal=undefined}
  sheet.style.transform=''
}
function closeSheet(){
  stopDismissal()
  if(sheet.querySelector('#remove-profile[data-pending]')&&current())return
  if(['pair','manual-pair'].includes(ui.modal)&&!paired)leavePair()
  if(sheet.open){closeCamera();if(sheet.querySelector('[data-busy]'))stopRecording();sheet.close()}
  ui.modal=''
  sheet.innerHTML=''
  refreshMedia()
  if(pendingRequestRefresh){pendingRequestRefresh=false;queueMicrotask(updateSession)}
}
function render(preserve=false,message=''){
  syncNotices()
  pendingRequestRefresh=false
  if(preserve&&root.dataset.page===ui.page&&root.querySelector('.request-pager')){
    closeSheet()
    updateRequests()
    if(!save())flash('Storage unavailable. Changes are temporary.')
    else if(message)flash(message)
    return
  }
  const positions=preserve?bookingPager?.positions():undefined
  const scroll=preserve?root.querySelector('main')?.scrollTop:0
  const horizontal=preserve?root.querySelector('.rail')?.scrollLeft:0
  closeSheet()
  stopRecording()
  closeCamera()
  pruneExpired()
  const fromIntro=!!root.querySelector('.intro')
  const fromLogin=!!root.querySelector('.login')
  offers?.destroy()
  const oldTab=root.dataset.page===ui.page?undefined:lensPosition(root)
  const oldPage=root.dataset.page
  if(oldPage!==ui.page)closeJob()
  root.dataset.page=ui.page
  root.innerHTML=view()
  moveLens(root,oldTab)
  if(inCloud())cloudStatus()
  if(oldPage&&oldPage!==ui.page&&!fromIntro&&!fromLogin&&!preserve)enterView(root.querySelector('.booking-window')||root.querySelector('main'))
  if(!reduced()&&((fromIntro&&ui.page==='login')||(fromLogin&&ui.page!=='login'))){
    const back=ui.page==='intro'
    root.querySelector('main')?.animate([{opacity:0.24,transform:'translateX('+(back?-18:18)+'px)'},{opacity:1,transform:'none'}],
      {duration:320,easing:spring})
  }
  refreshJob()
  bookingPager=mountPager(root,positions,switchRequest)
  offers=mountOffers(root)
  refreshCodeTimer()
  refreshMedia()
  updateClock()
  updatePrice(root.querySelector('#post'))
  validateCall()
  root.querySelector('main')!.scrollTop=scroll||0
  const rail=root.querySelector('.rail')
  if(rail)rail.scrollLeft=horizontal||0
  if(!save())flash('Storage unavailable. Changes are temporary.')
  else if(message)flash(message)
  checkUrgent()
  queueMicrotask(promptCustomer)
}
function modal(name:string){
  if(emailLinks&&['cloud','pair','manual-pair'].includes(name)){
    if(current()||root.querySelector('form[data-pending]'))return
    resetCode()
  }
  if(name==='pair'||name==='manual-pair'){
    if(paired||(otpEnabled&&(!emailLinks||current())))return
    ui.role=current()?.role||ui.role
  }
  ui.modal=name
  if(name==='alerts')readNotices()
  stopDismissal()
  sheet.classList.toggle('worker-preview',name==='choose')
  sheet.innerHTML=sheetView()
  if(!sheet.open)sheet.showModal()
  sheet.scrollTop=0
  if(name==='pair'||name==='manual-pair')pairing(ui.role,()=>{
    start(startPair(ui.role))
    if(ui.role==='provider')sendPresence()
  },receivePacket,disconnectPair)
  refreshMedia()
  updatePrice(sheet.querySelector('#book'))
  const list=sheet.querySelector('.messages')
  if(list)list.scrollTop=list.scrollHeight
}
function disconnectPair(){
  leaveCloud()
  endCall()
  leavePair()
  location.reload()
}
function start(user?:Account){
  if(!user&&sharedWork)leaveCloud()
  if(!user)signOutCode()
  else resetCode()
  if(!user&&paired)return disconnectPair()
  showStart(user)
}
function showStart(user?:Account){
  closeMap()
  stopNavigation()

  closeJob()
  endCall()
  clearTimeout(hideToast)
  toast.textContent=''
  shownMilestones.clear()
  queuedNotice=''
  document.querySelector('#activity-banner')?.remove()
  if(user)phoneAlerts?.enable()
  else {phoneAlerts?.clear();phoneAlerts?.unbind?.()}
  db.session=user?.id||''
  migrate()
  const register=user?.role==='provider'&&!paired&&user.id!=='provider'&&!user.registered
  if(user?.verifiedId&&emailLinks&&!register)connectWork(refreshWork)
  Object.assign(ui,{page:register?'register':user?'home':'intro',step:2,signup:false,localLogin:false,authMethod:'email',query:'',category:'',offer:0,requests:false,posted:'',past:false,trade:'plumber'})
  render()
  if(user?.temporarySession)flash('Device storage unavailable. Sign in again after closing.')
}
function back(){
  if(finishingLogin)return true
  if(document.querySelector('#call[open]')){endCall();return true}
  if(document.querySelector('.camera-view:not([hidden]),.camera-consent:not([hidden])')){closeCamera();return true}
  if(closeMap())return true
  if(ui.modal){dismissSheet();return true}
  if(jobPopup.open){dismissJob();return true}
  if(ui.page==='register'){registrationBack();return true}
  if(ui.page==='intro'){
    if(ui.step===0)return false
    changeStep(ui.step-1);return true
  }else if(ui.page==='login'){resetCode();ui.page='intro';ui.signup=false;ui.localLogin=false}
  else if(ui.page==='detail'){
    ui.page=ui.origin;render()
    root.querySelector('main')!.scrollTop=ui.offset
    const rail=root.querySelector('.rail')
    if(rail)rail.scrollLeft=ui.horizontal
    return true
  }else if(ui.page==='home')return false
  else if(['favorites','transactions','privacy','terms','performance'].includes(ui.page))ui.page='profile'
  else ui.page='home'
  render()
  return true
}
const shownMilestones=new Set<string>()
function promptCustomer(){
  const u=current()
  if(!u||u.role!=='customer'||document.hidden||ui.modal||document.querySelector('dialog[open]:not(#job-popup),form[data-pending],.camera-view:not([hidden]),[data-busy]'))return
  for(const j of db.jobs){
    if(j.owner!==u.id||archived(j))continue
    const name=needsReview(j)?'review':j.arrivalCode?'arrival':j.postedAt&&j.assigned&&!j.departed&&!j.testPaid&&j.budget>0?'payment':''
    const key=name+':'+j.id
    if(!name||shownMilestones.has(key))continue
    shownMilestones.add(key)
    ui.target=j.id
    modal(name)
    return
  }
  if(ui.page!=='home'||queuedNotice||shownMilestones.has('feedback')||document.querySelector('dialog[open]'))return
  const pending=db.jobs.find(j=>j.owner===u.id&&j.completed&&j.workEndedAt&&!j.cancelled&&!j.review&&!u.ratingReminded?.includes(j.id))
  if(!pending)return
  shownMilestones.add('feedback')
  ;(u.ratingReminded??=[]).push(pending.id)
  save()
  ui.target=pending.id
  modal('rating')
}
const busyJobs=new Set<string>()
async function workerStep(j:Job,step:WorkerStep,code=''){
  const u=current()
  if(u.role!=='provider'||!u.online||j.assigned!==u.id||nextStep(j)!==step||busyJobs.has(j.id))
    throw Error('Check the latest booking status and try again.')
  if(step==='start_work'&&db.jobs.some(x=>x.assigned===u.id&&nextStep(x)==='finish_work'))
    throw Error('Finish the active job before starting another.')
  busyJobs.add(j.id)
  try{
    if(inCloud())await cloudAction(step,{id:j.id,...(step==='verify'?{code}:{})})
    else if(paired&&!solo&&step==='verify'){
      // In the private two-device demo the customer phone validates the challenge.
      sendPair('verify',j.id,code)
      sheet.querySelector('.error')!.textContent='Checking with customer…'
      return
    }else{
      try{advanceJob(j,step,code,!paired||solo)}
      catch(e){save();throw e}
      sendPair(step,j.id,step==='start_work'?j.workStartedAt:step==='finish_work'?j.workEndedAt:null)

    }
    if(current()!==u)return
    if(step==='depart')startNavigation(j.id)
    if(step==='arrive')tickTravel()
    render(true,stepNotice[step])
    if(step==='arrive'){
      ui.target=j.id
      modal('verify')
    }
  }finally{busyJobs.delete(j.id)}
}
async function submitMilestone(form:HTMLFormElement,value:(key:string)=>string){
  const j=getJob(),u=current()
  if(!j||expired(j))throw Error('This job is no longer active.')
  if(form.id==='review-work'){
    if(j.owner!==u.id||!j.completed||!j.workEndedAt||j.review)throw Error('Feedback unavailable.')
    const rating=Number(value('rating')),comment=value('comment')
    if(!Number.isInteger(rating)||rating<1||rating>5)throw Error('Choose a star rating or skip feedback.')
    const files=inCloud()?await sharedDraft(form):await persistDraft(form)
    if(!form.isConnected||getJob()?.id!==j.id||current()!==u)return
    const review={rating,comment,photo:files.photo}
    if(inCloud())await cloudAction('review',{id:j.id,...review})
    else{rateJob(getJob()!,review);sendPair('review',j.id,review)}
    return render(true,'Thanks for your feedback')
  }
  if(archived(j))throw Error('This job is no longer active.')
  if(form.id==='test-payment'){
    if(j.owner!==u.id||!canContact(j)||j.testPaid)throw Error('Test payment unavailable.')
    if(inCloud())await cloudAction('test_payment',{id:j.id})
    else{
      holdPayment(j)
      sendPair('test_payment',j.id)
    }
    return render(true,'Test payment confirmed')
  }
  if(form.id==='start-journey')return workerStep(j,'depart')
  if(form.id==='verify-arrival')return workerStep(j,'verify',value('arrival'))
  if(form.id==='worker-cancel'){
    if(!u.online||u.role!=='provider'||j.assigned!==u.id||nextStep(j)!=='depart')throw Error('Cancellation is no longer available.')
    const reason=value('reason')||'Cancelled by the worker'
    if(inCloud())await cloudAction('worker_cancel',{id:j.id,reason})
    else{
      if(!cancelJob(j,reason))throw Error('This booking changed.')
      sendPair('worker_cancel',j.id,reason)
    }
    return render(true,'Job cancelled')
  }
  if(form.id!=='confirm-work'||j.owner!==u.id||!needsReview(j))throw Error('Only the customer can confirm finished work.')
  if(inCloud())await cloudAction('confirm_work',{id:j.id})
  else{acknowledge(j);sendPair('confirm_work',j.id)}
  if(current()!==u)return
  render(true,'Work confirmed · Earnings credited')
  ui.target=j.id
  shownMilestones.add('feedback')
  modal('rating')
}

// The thumb must travel from the left edge. A tap on the track cannot end a job.
function attachWorkSlides(container:HTMLElement){
  for(const input of container.querySelectorAll<HTMLInputElement>('input[data-work]')){
    const track=input.parentElement!
    let pointer:number|undefined
    function progress(n:number){
      input.value=String(Math.max(0,Math.min(100,n)))
      track.style.setProperty('--slide',String(Number(input.value)/100))
    }
    async function commit(){
      const j=db.jobs.find(x=>x.id===input.dataset.id)
      if(input.disabled||!j||Number(input.value)<95)return progress(0)
      input.disabled=true
      progress(100)
      try{await workerStep(j,input.dataset.work as WorkerStep)}
      catch(e){flash((e as Error).message);progress(0);input.disabled=false}
    }
    input.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return
      e.preventDefault()
      if(e.clientX-input.getBoundingClientRect().left>58)return
      input.setPointerCapture(e.pointerId)
      pointer=e.pointerId
      track.classList.add('moving')
    })
    input.addEventListener('pointermove',e=>{
      if(pointer!==e.pointerId)return
      const rect=input.getBoundingClientRect()
      progress((e.clientX-rect.left-29)*100/(rect.width-58))
    })
    input.addEventListener('pointerup',e=>{
      if(pointer!==e.pointerId)return
      pointer=undefined
      track.classList.remove('moving')
      void commit()
    })
    input.addEventListener('lostpointercapture',()=>{
      if(pointer===undefined)return
      pointer=undefined
      track.classList.remove('moving')
      progress(0)
    })
    input.addEventListener('input',()=>progress(Number(input.value)))
    input.addEventListener('change',()=>{if(pointer===undefined&&Number(input.value)===100)void commit()})
  }
}
async function runWorkerAction(cmd:string,id:string,button:HTMLElement){
  if(button.dataset.pending)return
  button.dataset.pending='yes'
  const online=!current().online
  if(cmd==='online'&&online)enableChime()
  try{
    await cloudAction(cmd==='online'?'presence':cmd,cmd==='online'?{online}:{id})
    if(cmd==='accept'){ui.page='bookings';ui.past=false}
    render(cmd==='online')
  }catch(e){flash((e as Error).message)}
  finally{delete button.dataset.pending}
}
function handle(action:string,el:HTMLElement){
  if(finishingLogin)return
  const [cmd,value]=action.split(':')
  const u=current()
  if(inCloud()&&['online','accept'].includes(cmd))return runWorkerAction(cmd,value,el)
  switch(cmd){
    case 'notice':return followNotice(u.notices[Number(value)]?.id)
    case 'banner':return followNotice(el.dataset.key||'')
    case 'rate':{
      const j=db.jobs.find(row=>row.id===value)
      if(!j||j.owner!==u.id||!j.completed||!j.workEndedAt||j.review||j.cancelled)return
      ui.target=j.id
      modal('rating')
      return
    }
    case 'open-job':return refreshJob(el.closest<HTMLElement>('[data-job]')?.dataset.job)
    case 'close-job':return dismissJob()
    case 'restore':return resumeSession()
    case 'forget-session':start();return
    case 'registration-back':registrationBack();return
    case 'step':return changeStep(Number(value))
    case 'google':{
      if(!emailLinks||current()||paired||ui.page!=='login'||root.querySelector('form[data-pending]'))return
      const error=root.querySelector<HTMLElement>('[data-auth-status]')
      if(error){error.textContent='';error.classList.remove('auth-failed')}
      const googleButton=el as HTMLButtonElement
      googleButton.disabled=true
      void startGoogle(ui.role).catch(e=>{
        if(error)error.textContent=e instanceof Error?e.message:'Could not open Google. Try again.'
      }).finally(()=>{googleButton.disabled=false})
      return
    }
    case 'method':
      if(value==='email'||value==='phone'){resetCode();ui.authMethod=value}
      break
    case 'resend':
      if(challenge&&!remaining())return submitCode(el.closest('form')!,true)
      return
    case 'edit-contact':resetCode();break
    case 'local-login':
      if(otpEnabled)return
      resetCode();ui.localLogin=!ui.localLogin;ui.signup=false;break
    case 'role':ui.role=value as Role;ui.page='login';break
    case 'toggle-auth':ui.signup=!ui.signup;break
    case 'demo':if(!otpEnabled)start(preview(ui.role));return
    case 'solo':{
      if(paired||(otpEnabled&&(!emailLinks||current())))return
      const role=current()?.role||ui.role
      start(startPair(role,true))
      if(role==='customer'){ui.page='emergency';render()}
      return
    }
    case 'sample-issue':{
      setPin(el.closest('form')!)
      if(!(paired||sharedWork)||ui.page!=='emergency')return
      for(const [key,sample] of Object.entries({title:'Burst pipe under the sink',address:'Test flat 4, Kochi',phone:'0000000000'})){
        const field=root.querySelector<HTMLInputElement>('#post [name="'+key+'"]')
        if(field&&!field.value.trim())field.value=sample
      }
      return
    }
    case 'swap':{
      if(!solo||root.querySelector('form[data-pending]'))return
      const next=u.role==='customer'?'provider':'customer'
      if(next==='provider')enableChime()

      start(db.users.find(user=>user.role===next)!)
      if(next==='provider'&&db.jobs.some(j=>j.assigned===db.session&&!archived(j))){ui.page='bookings';render()}
      if(next==='customer'){
        const latest=db.jobs.find(j=>!j.providerId&&!expired(j))
        if(latest)requestTab(true,latest.urgent?'emergency':'post')
      }
      return
    }
    case 'logout':return modal('logout')
    case 'confirm-logout':if(ui.modal==='logout')start();return
    case 'clear-pin':return setPin(el.closest('form')!)
    case 'pick-pin':return pickDestination(el.closest('form'),undefined,updateSession)
    case 'job-pin':return pickDestination(null,db.jobs.find(x=>x.id===value),updateSession)
    case 'expand-route':{
      const j=db.jobs.find(x=>x.id===jobPopup.dataset.id)
      if(j&&j.assigned===u.id){expandRoute(j.address);paintTravel()}
      return
    }
    case 'gps':return startNavigation(value)
    case 'locate':return locate(el as HTMLButtonElement)
    case 'new-request':return requestTab(false)
    case 'requests':return requestTab(true)
    case 'bid':case 'choose':{
      ui.target=value
      const j=getJob()
      if(!j||!canQuote(j))return render(true,'Request no longer available')
      if(cmd==='bid'&&canAccept(j,u)&&u.online)return modal('bid')
      ui.bid=action.split(':')[2]
      if(cmd==='choose'&&j.owner===u.id&&j.quotes?.some(b=>b.id===ui.bid))return modal('choose')
      return
    }
    case 'back':return back()
    case 'close':return dismissSheet()
    case 'tab':case 'page':
      if(ui.page===value)return
      ui.trade='plumber';ui.posted='';ui.past=false;ui.requests=false
      ui.page=value;break
    case 'modal':
      if(activeAuth)return
      if(value==='book'&&!u.address)return modal('manage-places')
      modal(value)
      return
    case 'pick-address':case 'forget-address':{
      const places=savedPlaces(u),place=places[Number(value)]
      if(!place||!['location','manage-places'].includes(ui.modal))return
      if(cmd==='forget-address'){
        u.addresses=places.filter(p=>p!==place)
        if(place.address===u.address&&place.city===u.city){
          const next=u.addresses[0]
          u.address=next?.address||''
          u.city=next?.city||u.city
        }
        render()
        return modal('manage-places')
      }
      choosePlace(u,place.city,place.address,place.pin)
      ui.category='';ui.query=''
      break
    }
    case 'offer':return offers?.go(Number(value))
    case 'pause-offers':return offers?.toggle()
    case 'request':ui.page='post';ui.requests=false;ui.posted='';ui.trade=ui.category||'plumber';break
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
    case 'current':case 'past':return bookingPager?.select(cmd==='past')
    case 'worker-cancel':case 'depart':case 'arrive':case 'verify':case 'review':{
      const job=db.jobs.find(x=>x.id===value)
      if(!job||archived(job))return render(true,'Job status changed')
      ui.target=job.id
      if(cmd==='review'){
        if(job.owner===u.id&&needsReview(job))modal('review')
        return
      }
      if(job.assigned!==u.id||!u.online||nextStep(job)!==(cmd==='worker-cancel'?'depart':cmd))return
      if(cmd==='depart'&&!job.testPaid)return flash('Waiting for test payment')
      if(cmd==='arrive')return void workerStep(job,'arrive').catch(e=>flash(e.message))
      return modal(cmd)
    }
    case 'cancel':{
      const j=db.jobs.find(x=>x.id===value)
      if(!j||j.owner!==u.id||archived(j)||j.verifiedAt||expired(j))return render(true)
      ui.target=value
      return modal('cancel')
    }
    case 'thread':{
      ui.target=value
      if(canContact(getJob()))modal('thread')
      return
    }
    case 'payment':{
      ui.target=value
      const j=getJob()
      if(j&&j.owner===db.session&&canContact(j)&&!j.testPaid)modal('payment')
      return
    }
    case 'call':return callJob(value)
    case 'theme':{
      const theme=document.documentElement.dataset.theme==='dark'?'light':'dark'
      document.documentElement.dataset.theme=theme
      el.setAttribute('aria-checked',String(theme==='dark'))
      try{localStorage.setItem('helpaura.theme',theme)}catch{flash('Theme changed for this session only.')}
      return
    }
    case 'camera':return askCamera(el)
    case 'camera-allow':case 'camera-retake':return startCamera()
    case 'camera-flip':return startCamera(true)
    case 'camera-use':return usePhoto()
    case 'camera-close':return closeCamera()
    case 'capture':return capturePhoto()
    case 'record':return record(el.closest('form')!,el)
    case 'drop-photo':return removePhoto(el.closest('form')!,Number(value))
    case 'discard':return discard(el.closest('form')!,value)
    case 'trade':{
      ui.trade=value
      closeSheet()
      const form=root.querySelector<HTMLFormElement>('#post')!
      form.querySelector('.category-picker')!.outerHTML=categoryRow(true)
      updatePrice(form)
      return
    }
    case 'dismiss-urgent':hideUrgent();return
    case 'open-urgent':{
      hideUrgent()
      if(!u.online||!db.jobs.some(j=>j.id===value&&canAccept(j,u)))return flash('Request no longer available')
      const request=db.jobs.find(j=>j.id===value)!
      request.delivery='opened'
      sendPair('alert',value,'opened')
      cloudReceipt(value,'opened')
      ui.page='requests'
      render()
      refreshJob(value)
      return
    }
    case 'nearby':ui.page='requests';break
    case 'mine':ui.page='bookings';ui.past=false;break
    case 'online':{
      if(u.role!=='provider')return
      u.online=!u.online
      sendPresence()
      if(u.online)enableChime()
      render(true)
      const slider=root.querySelector('.slider span')
      if(slider&&!reduced())slider.animate([
        {transform:'translateX('+(u.online?0:26)+'px)'},{transform:'translateX('+(u.online?26:0)+'px)'}
      ],{duration:320,easing:spring})
      root.querySelector<HTMLElement>('.availability,.offline-note')?.focus({preventScroll:true})
      return
    }
    case 'accept':{
      const job=db.jobs.find(j=>j.id===value)
      if(!job||!canAccept(job,u)||!u.online||canQuote(job))return
      if(job.owner==='sample')job.owner='customer'
      job.assigned=u.id
      ui.page='bookings';ui.past=false
      sendPair('accept',job.id)

      return render(false,'Job accepted')
    }
    default:return
  }
  render()
}
document.addEventListener('click',e=>{
  const target=e.target as HTMLElement
  enableChime()
  if(target===sheet||target===jobPopup){
    const box=target.getBoundingClientRect()
    if(e.clientY<box.top||e.clientX<box.left||e.clientX>box.right||e.clientY>box.bottom){
      if(target===jobPopup)dismissJob()
      else dismissSheet()
    }
    return
  }
  const button=target.closest<HTMLElement>('[data-act]')
  if(button)handle(button.dataset.act!,button)
})
sheet.addEventListener('cancel',e=>{e.preventDefault();dismissSheet()})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))back()})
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
function refreshCodeTimer(){
  const button=root.querySelector<HTMLButtonElement>('[data-act=resend]')
  if(!button)return
  const secs=remaining()
  button.disabled=secs>0||!!button.form?.dataset.pending
  const label=secs?'Resend in '+secs+'s':emailLinks?'Resend link':'Resend code'
  if(button.textContent!==label)button.textContent=label
}
async function submitCode(form:HTMLFormElement,resend=false){
  if(form.dataset.pending)return
  const data=new FormData(form)
  const submit=form.querySelector<HTMLButtonElement>('button[type=submit], [data-act=resend]')!
  const error=form.querySelector<HTMLElement>('.error')!
  const old=submit.textContent
  form.dataset.pending='true'
  error.textContent=''
  submit.disabled=true
  const verifying=form.id==='verify-code'&&!resend
  submit.textContent=emailLinks?'Sending link…':verifying?'Checking code…':'Sending code…'
  refreshCodeTimer()
  try{
    if(verifying){
      const profile=await verifyCode(String(data.get('code')).trim(),()=>{
        start()
        flash('Your session expired. Sign in again.')
      })
      if(profile&&form.isConnected)start(profile)
    }else{
      const target=resend?challenge!.contact:String(data.get('identifier'))
      if(await requestCode(ui.authMethod,target,ui.role)&&form.isConnected){
        render(false,resend?(emailLinks?'New link sent':'New code sent'):'')
        root.querySelector<HTMLInputElement>('[name=code]')?.focus()
      }
    }
  }catch(e){
    if(form.isConnected)error.textContent=e instanceof Error?e.message:'Please try again.'
  }finally{
    delete form.dataset.pending
    submit.disabled=false
    submit.textContent=old
    refreshCodeTimer()
  }
}
function refreshWork(){
  openInbox()
  refreshDelivery()
  updateSession()
  checkUrgent()
}
async function cloudSubmit(form:HTMLFormElement,value:(name:string)=>string){
  const j=getJob()
  if(form.id==='cloud-login'){
    const role=current()?.role||ui.role
    const user=await connectCloud(form,role,refreshWork)
    if(user)start(user)
    return
  }
  if(form.id==='book'||form.id==='post'){
    const direct=form.id==='book',urgent=!direct&&ui.page==='emergency'
    const p=selected(),id=uid()
    if(direct&&!p)throw Error('Provider unavailable.')
    if(urgent&&sharedWork&&!phoneValid(value('phone')))throw Error('Enter a valid contact number.')
    if(urgent)expiration(Number(value('expiry')))
    const schedule=urgent?undefined:formPrice(form).schedule
    if(direct&&schedule&&db.jobs.some(job=>job.providerId===p.id&&!archived(job)&&job.schedule&&
      job.schedule.start<schedule.end&&job.schedule.end>schedule.start))throw Error('This overlaps your existing booking.')
    const files=sharedWork?await sharedDraft(form):{}
    if(!form.isConnected)return
    await cloudAction('post',{...files,pin:selectedPin(form),id,urgent,schedule,minutes:urgent?Number(value('expiry')):undefined,
      providerId:direct?p.id:undefined,title:direct?(value('service')?categoryName(value('service')):p.job)+' service':value('title'),
      details:value('details'),category:direct?(value('service')||p.category):ui.trade,address:value('address')})
    if(!form.isConnected)return
    if(direct){ui.page='bookings';ui.past=false}
    else return showPosted(id)
    render(false,'Saved to Supabase')
    return
  }
  if(!j||expired(j)||archived(j))throw Error('This request is no longer active.')
  const id=j.id
  if(form.id==='thread'){
    const message=value('message')
    const files=sharedWork?await sharedDraft(form):{}
    if(!form.isConnected)return
    if(!canContact(j)||(!message&&!files.voice))throw Error('Enter a message in an active job.')
    if(containsPhone(message,(j.messages||[]).filter(m=>m.sender===db.session).map(m=>m.text)))throw Error(contactWarning)
    await cloudAction('message',{id,text:message,...files})
    if(form.isConnected)modal('thread')
    return
  }
  if(form.id==='bid'){
    await cloudAction('bid',{id,bid:uid(),rate:Number(value('rate'))})
    render(true,'Quote sent')
  }else if(form.id==='choose'){
    await cloudAction('choose',{id,bid:ui.bid})
    render(true,'Provider confirmed')
  }else if(form.id==='cancel-job'){
    if(String(j.departed||0)!==value('travel')){
      modal('cancel')
      sheet.querySelector<HTMLTextAreaElement>('textarea')!.value=value('reason')
      sheet.querySelector('.error')!.textContent='Travel status changed. Review the new refund before confirming.'
      return
    }
    await cloudAction('cancel',{id,travel:value('travel'),reason:value('reason')})
    render(true,'Job cancelled')
  }
}
function registrationStep(form:HTMLFormElement,index:number){
  closeCamera()
  const steps=form.querySelectorAll<HTMLElement>(':scope > section')
  steps.forEach((step,i)=>step.hidden=i!==index)
  form.querySelector('progress')!.value=index+1
  form.querySelector('.error')!.textContent=''
  form.querySelector('button[type=submit]')!.textContent=index===steps.length-1?'Finish registration':'Continue'
  enterView(steps[index])
  steps[index].querySelector('h2')!.focus({preventScroll:true})
  root.querySelector('main')!.scrollTop=0
}
function registrationBack(){
  const form=root.querySelector<HTMLFormElement>('#register')
  if(!form||form.dataset.pending)return
  const index=form.querySelector('progress')!.value-1
  if(index)registrationStep(form,index-1)
  else modal('logout')
}
const validProof=(file:File)=>['image/png','image/jpeg','application/pdf'].includes(file.type)&&file.size>0&&file.size<=5242880
function advanceRegistration(form:HTMLFormElement){
  const step=form.querySelector<HTMLElement>(':scope > section:not([hidden])')!
  function invalid(message:string){
    form.querySelector('.error')!.textContent=message
    return false
  }
  for(const field of step.querySelectorAll<HTMLInputElement>('input,textarea,select')){
    if(field.type==='file'&&field.files?.[0]&&!validProof(field.files[0]))return invalid('Choose a PDF, JPG or PNG file up to 5 MB.')
    if(field.required&&!field.value.trim())return invalid(field.name==='proof0'?'Attach a government ID to continue.':'Fill in all required fields.')
    if(field.name==='phone'&&!phoneValid(field.value))return invalid('Enter a valid phone number.')
    if(!field.reportValidity())return false
  }
  if(step.querySelector('[name=trades]')&&!step.querySelector('[name=trades]:checked'))return invalid('Choose at least one service.')
  const index=form.querySelector('progress')!.value-1
  if(index===3)return true
  registrationStep(form,index+1)
  return false
}
document.addEventListener('submit',async e=>{
  e.preventDefault()
  if(finishingLogin)return
  const form=e.target as HTMLFormElement
  const data=new FormData(form)
  const value=(key:string)=>String(data.get(key)||'').trim()
  const error=(text:string)=>{const box=form.querySelector('.error');if(box)box.textContent=text}
  if(form.querySelector('.camera-view:not([hidden])'))return error('Capture the photo or cancel the camera first.')
  if(form.id==='book'&&(!current()?.address||value('address')!==current().address))return error('Choose your address on Home and reopen the booking.')
  const registering=form.id==='register'
  if(registering&&!advanceRegistration(form))return
  for(const input of form.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('[required]')){
    if(!input.disabled&&!input.value.trim()){input.focus();return error('Fill in all required fields.')}
  }
  if(form.dataset.pending)return
  if(mediaPending(form))return error('Finish recording or preparing the photo first.')
  if(['confirm-work','test-payment','start-journey','verify-arrival','worker-cancel','review-work'].includes(form.id)){
    const submit=form.querySelector<HTMLButtonElement>('button[type=submit]')!
    form.dataset.pending='yes'
    submit.disabled=true
    try{await submitMilestone(form,value)}
    catch(e){error((e as Error).message)}
    finally{delete form.dataset.pending;submit.disabled=false}
    return
  }
  if(form.id==='request-code'||form.id==='verify-code')return submitCode(form)
  if(form.id==='cloud-login'||(inCloud()&&['book','post','thread','bid','choose','cancel-job'].includes(form.id))){
    const submit=form.querySelector<HTMLButtonElement>('button[type=submit]')!
    form.dataset.pending='yes'
    submit.disabled=true
    try{await cloudSubmit(form,value)}
    catch(e){error((e as Error).message)}
    finally{delete form.dataset.pending;submit.disabled=false}
    return
  }
  if(form.id==='auth'){
    if(otpEnabled||activeAuth||paired)return
    activeAuth=form
    const send=form.querySelector('button')!
    send.disabled=true
    try{error(await authenticate(data)||'')}catch{error('Could not open this profile. Try the demo.')}
    finally{activeAuth=null;send.disabled=false}
    return
  }
  const u=current(), p=selected()
  if(form.id==='remove-profile'){
    if(ui.modal!=='remove'||!sheet.open||data.get('confirmation')!=='remove')return error('Type remove exactly to continue.')
    if(paired)return disconnectPair()
    const profiles=u.verifiedId?db.users.filter(a=>a.verifiedId===u.verifiedId):[u]
    const localJobs=sharedWork?[]:db.jobs.slice()
    form.dataset.pending='yes'
    const buttons=sheet.querySelectorAll('button')
    buttons.forEach(b=>b.disabled=true)
    const submit=form.querySelector('button[type=submit]')!
    submit.textContent='Removing…'
    try{
      await removeProofs(profiles.flatMap(a=>a.documents||[]))
      // Drop shared snapshots and the saved credential without posting presence or revoking the session.
      if(sharedWork)leaveCloud(false)
      await forgetLogin()
      for(const profile of profiles)removeDeviceProfile(profile)
      deleteMedia(localJobs.filter(j=>!db.jobs.includes(j)))
      delete form.dataset.pending
      showStart()
      flash(save()?'Removed from this device':'Could not clear stored profiles. Check your device storage.')
    }catch{
      error('Could not clear local files. Check your device storage and try again.')
    }finally{
      delete form.dataset.pending
      buttons.forEach(b=>b.disabled=false)
      submit.textContent='Delete account'
    }
    return
  }
  if(form.id==='bid'){
    const j=getJob()
    if(!j)return render(true,'Request no longer available')
    const bid=addBid(j,u,Number(value('rate')))
    if(!bid)return error('Check your price. This request may already have a quote from you or be closed.')
    sendPair('bid',j.id,{id:bid.id,rate:bid.rate})

    return render(true,'Quote sent')
  }
  if(form.id==='choose'){
    const j=getJob()
    if(!j||j.owner!==u.id||!selectBid(j,ui.bid))return render(true,'This quote is no longer available.')
    sendPair('choose',j.id,ui.bid)
    if(j.pin)sendPair('pin',j.id,j.pin)

    return render(true,'Provider confirmed')
  }
  if(form.id==='chat'){
    const messages=u.chats[p.id]??=[]
    if(containsPhone(value('message'),messages.filter(m=>m.mine).map(m=>m.text)))return error(contactWarning)
    messages.push({mine:true,text:value('message')},{mine:false,text:messages.length?'Please pick an available date and time using the booking button.':'Thanks! I can check that for you. When would you like me to come?'})
    if(!save())flash('Unable to save chat')
    modal('chat');sheet.querySelector('input')?.focus()
  }
  if(form.id==='set-location'){
    const label=value('nickname')
    if(!label)return error('Give this address a nickname.')
    if(!selectedPin(form))return error('Set a map pin or use current location before saving.')
    if(savedPlaces(u).some(p=>p.nickname?.toLowerCase()===label.toLowerCase()&&(p.city!==value('city')||p.address!==value('address'))))return error('Choose a different nickname for this address.')
    choosePlace(u,value('city'),value('address'),selectedPin(form),label)
    ui.query='';ui.category=''
    return render(false,'Location updated')
  }
  if(form.id==='edit'||registering){
    const existing=savedPlaces(u),mapPin=selectedPin(form)
    const details={portrait:value('portrait')||u.portrait,name:value('name'),phone:value('phone'),email:value('email'),address:value('address'),city:value('city')}
    if(value('phone')&&!phoneValid(value('phone')))return error('Enter a valid phone number.')
    if(u.role==='provider'){
      const removed=(u.documents||[]).filter(d=>data.getAll('remove').includes(d.id))
      const keep=(u.documents||[]).filter(d=>!removed.includes(d))
      const additions=proofTypes.flatMap((kind,i)=>{
        const file=data.get('proof'+i)
        return file instanceof File&&file.name?[{id:uid(),kind,file,name:file.name}]:[]
      })
      const updates:Partial<Account>={...details,sharePortrait:data.has('sharePortrait'),about:value('about'),idType:value('idType')}
      if(registering||u.registered){
        if(!details.email||!details.phone)return error('Enter both a phone number and an email address.')
        if(!idTypes.includes(value('idType'))||![...keep,...additions].some(d=>d.kind===proofTypes[0]))return error('A government ID is required. Attach a replacement before removing it.')
        if(u.idType&&value('idType')!==u.idType&&!additions.some(d=>d.kind===proofTypes[0]))return error('Attach the new government ID when changing its type.')
        const trades=categories.filter(c=>data.getAll('trades').includes(c.id)).map(c=>c.id)
        const days=weekdays.filter(day=>data.getAll('days').includes(day))
        if(!trades.length||!days.length)return error('Choose at least one job category and one available day.')
        if(value('from')>=value('to'))return error('End time must be later than start time.')
        Object.assign(updates,{registered:true,trades,trade:trades[0],days,from:value('from'),to:value('to'),rate:Number(value('rate'))||undefined,rateUnit:asUnit(value('unit'))})
      }
      if(additions.some(d=>!validProof(d.file)))
        return error('Choose a PDF, JPG or PNG file up to 5 MB.')
      if(keep.length+additions.length>16)return error('Remove a file first. You can keep up to 16 documents.')
      form.dataset.pending='yes'
      try{
        await storeProofs(additions)
        if(!form.isConnected||current()!==u){
          await removeProofs(additions)
          return error('Profile changed. Reopen Edit and try again.')
        }
        const previous={...u}
        Object.assign(u,updates)
        u.documents=keep.concat(additions.map(({id,kind,name})=>({id,kind,name})))
        if(!save()){
          db.users[db.users.indexOf(u)]=previous
          await removeProofs(additions)
          return error('Not enough space to save documents.')
        }
        await removeProofs(removed)
        if(registering){start(u);flash('Registration complete');return}
      }catch{return error('Could not save documents. Check available storage.')}
      finally{delete form.dataset.pending}
    }
    Object.assign(u,details,{addresses:existing})
    choosePlace(u,details.city,details.address,mapPin)
    return render(false,'Profile updated')
  }
  if(form.id==='cancel-job'){
    const j=getJob()
    if(!j||archived(j)||j.verifiedAt||expired(j))return render(true,'Cancellation is no longer available.')
    if(String(j.departed||0)!==value('travel')){
      modal('cancel')
      sheet.querySelector<HTMLTextAreaElement>('textarea')!.value=value('reason')
      sheet.querySelector('.error')!.textContent='Travel status changed. Review the new refund before confirming.'
      return
    }
    if(!cancelJob(j,value('reason')))return error('Enter a cancellation reason.')
    sendPair('cancel',j.id,value('reason'))
    return render(true,'Cancelled · Refund '+formatPrice(j.cancelled!.refund))
  }
  if(form.id==='thread'){
    const j=getJob(),text=value('message')
    if(!canContact(j)||!j)return render(true,'This chat has closed.')
    if(containsPhone(text,(j.messages||[]).filter(m=>m.sender===u.id).map(m=>m.text)))return error(contactWarning)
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
    if(direct&&!p)return error('Provider unavailable.')
    try{
      const cost=urgent?undefined:formPrice(form)
      const expiresAt=urgent?expiration(Number(value('expiry'))):undefined
      if(direct&&cost&&db.jobs.some(j=>j.owner===u.id&&j.providerId===p.id&&!archived(j)&&j.schedule&&
          j.schedule.start<cost.schedule.end&&j.schedule.end>cost.schedule.start))return error('This overlaps your existing booking.')
      form.dataset.pending='yes'
      const files=await persistDraft(form)
      if(!form.isConnected)return
      const id=uid()
      const title=direct?(value('service')?categoryName(value('service')):p.job)+' service':value('title')
      db.jobs.unshift({id,postedAt:Date.now(),owner:u.id,providerId:direct?p.id:undefined,title,details:value('details'),category:direct?(value('service')||p.category):ui.trade,
        address:value('address'),pin:selectedPin(form),budget:cost?.total||0,date:value('date'),schedule:cost?.schedule,
        phone:value('phone'),urgent,expiresAt,...files})
      if(!save()){const removed=db.jobs.shift()!;deleteMedia([removed]);return error('Not enough storage to save the booking.')}
      const job=db.jobs[0]
      if(!direct&&!paired&&u.id==='customer'){
        const tester=account('provider','Demo provider','',true)
        const rate=job.schedule?.rate||500
        addBid(job,tester,rate,uid(),'Anil K.')
        addBid(job,tester,Math.ceil(rate*1.1),uid(),job.category==='cleaning'?'Divya Thomas':'Sara M.')
      }
      sendPair('post',id,{...job,pin:undefined,phone:'',ttl:expiresAt?expiresAt-job.postedAt!:undefined})
      if(direct){
        ui.page='bookings';ui.past=false;render(false,'Waiting for provider acceptance')
      }else showPosted(id)
    }catch(e){error(e instanceof Error?e.message:'Could not save your request.')}
    finally{delete form.dataset.pending}
  }
})

function formPrice(form:HTMLFormElement){
  const f=new FormData(form)
  return quote(f.get('date')+'T'+f.get('time'),f.get('endDate')+'T'+f.get('endTime'),Number(f.get('budget')),Date.now(),asUnit(f.get('unit')))
}
function updatePrice(form:HTMLFormElement|null){
  const output=form?.querySelector('output')
  if(!output||!form)return
  const unit=asUnit(form.querySelector<HTMLInputElement>('[name=unit]')!.value)
  const amount=form.querySelector<HTMLInputElement>('[name=budget]')!
  const label=form.id==='book'&&amount.type==='hidden'?'Total to pay':'Proposed total'
  form.querySelector('.billing-note')!.textContent=unit==='day'?'Each started 24-hour period counts as one day.':unit==='month'?'Each started month counts in full, measured from your start date.':'Charged by the minute, including overnight hours.'
  if(!amount.value){output.classList.remove('invalid');output.textContent='Enter a rate to see your total.';return}
  try{
    const {schedule,total}=formPrice(form)
    output.innerHTML=`<span>${billableText(schedule)} × ${formatPrice(schedule.rate)}/${schedule.unit}</span><span class="row">${label} <strong>${formatPrice(total)}</strong></span>`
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
  if(form?.id==='bid'){
    const price=Number(input.value),schedule=getJob()?.schedule
    form.querySelector('output')!.textContent=input.validity.valid&&price>0?
      'Total quote · '+formatPrice(rateTotal(price,schedule)):'Enter a valid price.'
    return
  }
  if(!form||!['post','book'].includes(form.id))return
  if(input.name==='date'){
    const end=form.querySelector<HTMLInputElement>('[name=endDate]')!
    if(input.value&&end.value<input.value)end.value=input.value
    end.min=input.value||today()
  }
  if(['date','time','endDate','endTime','budget','unit'].includes(input.name))updatePrice(form)
})
document.addEventListener('change',e=>{
  const input=e.target as HTMLInputElement
  if(input.name==='idType'){
    closeCamera()
    const box=input.form!.querySelector<HTMLElement>('.id-expand')!
    box.inert=!input.value
    const proof=box.querySelector<HTMLInputElement>('[name=proof0]')!
    proof.disabled=!input.value
    proof.value=''
    box.querySelector('.file-name')!.textContent=''
    input.form!.querySelector('.error')!.textContent=''
  }
  if(input.name.startsWith('proof')&&input.closest('.proof')){
    const proof=input.closest('.proof')!
    const label=proof.querySelector('.file-name')||proof.querySelector(':scope > small:last-child')
    if(label)label.textContent=input.files?.[0]?.name||''
  }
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
  for(const el of jobPopup.querySelectorAll<HTMLElement>('[data-elapsed]')){
    const j=db.jobs.find(x=>x.id===el.dataset.elapsed)
    if(j&&!j.workEndedAt)el.textContent=elapsedWork(j,workNow())
  }
  for(const el of jobPopup.querySelectorAll<HTMLElement>('[data-expiry]')){
    const sec=Math.max(0,Math.ceil((Number(el.dataset.expiry)-Date.now())/1000))
    el.textContent='Expires in '+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')
  }
}
let queuedNotice='',queuedUntil=0
function followNotice(key:string){
  const u=current()
  if(!u||!key||ui.page==='register')return
  const [id,event]=key.split(':')
  const pro=u.role==='provider'
  const j=db.jobs.find(row=>row.id===id&&(pro?row.assigned===u.id||canAccept(row,u):row.owner===u.id))
  if(!j||expired(j)){
    const old=u.notices.find(n=>n.id===key)
    if(old){ui.target=key;modal('notice-info')}
    else modal('alerts')
    return
  }
  closeMap()
  hideUrgent()
  closeJob()
  readNotices()
  ui.target=id
  ui.posted=''
  ui.past=archived(j)
  ui.requests=!pro&&!j.providerId
  ui.page=pro?(j.assigned?'bookings':'requests'):j.providerId?'bookings':j.urgent?'emergency':'post'
  render()
  if(pro&&!u.online)return flash('Go online to open this job')
  if(pro&&j.urgent&&!j.assigned){
    j.delivery='opened'
    sendPair('alert',id,'opened')
    cloudReceipt(id,'opened')
  }
  refreshJob(id)
  if((event?.startsWith('message')||event==='call')&&canContact(j))modal('thread')
}
function openInbox(){
  if(document.hidden||!current()||ui.page==='register')return
  if(phoneAlerts?.pending()){
    queuedNotice=phoneAlerts.destination?.()||'inbox'
    queuedUntil=Date.now()+12000
  }
  if(!queuedNotice||document.querySelector('form[data-pending],#call[open],#trip-map[open],.camera-view:not([hidden]),[data-busy]'))return
  if(queuedNotice!=='inbox'&&sharedWork&&!db.jobs.some(j=>j.id===queuedNotice.split(':')[0])&&Date.now()<queuedUntil)return
  const key=queuedNotice
  queuedNotice=''
  if(key==='inbox')modal('alerts')
  else followNotice(key)
}
window.addEventListener('helpaura-inbox',openInbox)
function checkExpiry(){
  tickTravel()
  openInbox()
  if(db.jobs.some(j=>expired(j)))syncNotices()
  checkUrgent()
  if(pruneExpired()){
    refreshQuoteCounts()
    if(root.querySelector('.job.urgent')||ui.posted&&!db.jobs.some(j=>j.id===ui.posted))render(true,'Emergency post expired')
  }
  updateClock()
  promptCustomer()
}
window.setInterval(()=>{checkExpiry();if(challenge)refreshCodeTimer()},1000)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)shownMilestones.delete('feedback')
  checkExpiry()
})

// The Capacitor bridge is injected by the installed native runtime.
type Bridge={Plugins?:{App?:{
  addListener:(event:string,listener:(data:{url:string})=>void)=>void
  getLaunchUrl?:()=>Promise<{url:string}|undefined>
  minimizeApp:()=>void
}}}
const nativeApp=(window as Window & {Capacitor?:Bridge}).Capacitor?.Plugins?.App
nativeApp?.addListener('backButton',()=>{if(!back())nativeApp.minimizeApp()})
if(!otpEnabled&&current()?.role==='provider'&&current().id!=='provider'&&!current().registered)ui.page='register'
if(!otpEnabled||loadLink())render()

;(window as Window & {hepBack?:()=>boolean}).hepBack=back

let finishingLogin=false
async function resumeSession(){
  finishingLogin=true
  root.innerHTML='<main class="stack inset"><p role="status">Restoring your session…</p></main>'
  try{
    const profile=await restoreLogin(()=>{start();flash('Sign in again to continue.')})
    if(profile){ui.role=profile.role;start(profile)}
    else render()
  }catch{
    root.innerHTML='<main class="stack inset"><h2>Waiting for a connection</h2><p>Your login is saved. Reconnect to resume.</p><button class="primary yellow" data-act="restore">Try again</button><button class="link" data-act="forget-session">Log out</button></main>'
  }finally{finishingLogin=false}
}
if(otpEnabled&&!loadLink())void resumeSession()
window.addEventListener('online',()=>{if(root.querySelector('[data-act=restore]'))void resumeSession()})
type AuthInbox={pending:()=>string,handled:(url:string)=>void}
const authInbox=(window as Window & {HelpAuraGoogle?:Partial<AuthInbox>}).HelpAuraGoogle
async function receiveLink(url:string){
  if(!emailLinks||finishingLogin||current()||paired||ui.modal)return
  if(!isAuthReturn(url))return
  finishingLogin=true
  const flow=loadLink()
  ui.role=flow?.role||ui.role
  ui.page='login'
  ui.step=2
  render()
  const panel=root.querySelector<HTMLElement>('.login')!
  const status=panel.querySelector<HTMLElement>('[data-auth-status]')!
  status.textContent='Finishing sign-in…'
  panel.setAttribute('aria-busy','true')
  try{
    const profile=await openEmailLink(url,()=>{
      start()
      flash('Your session expired. Sign in again.')
    })
    if(profile&&!paired&&!current()){
      ui.role=profile.role
      start(profile)
    }else if(!current())throw Error('Sign-in was interrupted. Please try again.')
  }catch(e){
    const message=e instanceof Error?e.message:'Could not sign in. Please try again.'
    status.textContent=message
    status.classList.add('auth-failed')
    status.scrollIntoView({block:'nearest'})
  }finally{
    panel.removeAttribute('aria-busy')
    finishingLogin=false
  }
}
async function readAuthInbox(){
  if(finishingLogin||ui.modal||!authInbox?.pending)return
  const url=authInbox.pending()
  if(!url)return
  try{await receiveLink(url)}finally{authInbox.handled?.(url)}
}
if(emailLinks){
  ;(window as Window & {helpAuraEmail?:(url:string)=>void}).helpAuraEmail=receiveLink
  nativeApp?.addListener('appUrlOpen',event=>void receiveLink(event.url))
  nativeApp?.getLaunchUrl?.().then(event=>{if(event?.url)void receiveLink(event.url)}).catch(()=>{})
  if(authInbox?.pending){
    window.addEventListener('helpaura-auth',readAuthInbox)
    window.addEventListener('focus',readAuthInbox)
    window.addEventListener('pageshow',readAuthInbox)
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void readAuthInbox()})
    void readAuthInbox()
    // Some WebViews resume before their first visible frame or suppress focus events.
    window.setInterval(()=>{
      if(!document.hidden&&!current()&&!paired&&(ui.page==='intro'||ui.page==='login')&&loadLink())void readAuthInbox()
    },1000)
  }
}

window.addEventListener('storage',e=>{
  if(sharedWork||paired||e.key!==storageKey||!e.newValue)return
  reloadStore(e.newValue)
  updateSession()
})
function updateSession(){
  tickTravel()
  syncNotices()
  validateCall()
  const active=getJob()
  // A second device may have already advanced the job while a dialog was open.
  const obsolete=ui.modal==='arrival'?!active?.arrivalCode:
    ui.modal==='payment'?!canContact(active)||active?.testPaid:
    ui.modal==='rating'?!active?.completed||!!active.review:
    ui.modal==='review'?!active||!needsReview(active):
    ui.modal==='cancel'?!active||archived(active)||active.verifiedAt:
    ui.modal==='verify'?!active||nextStep(active)!=='verify':
    ['depart','worker-cancel'].includes(ui.modal)&&(!active||nextStep(active)!=='depart')
  if(obsolete)closeSheet()
  if(ui.modal&&current())refreshJob()
  queueMicrotask(promptCustomer)
  if(!current()){
    if(!['intro','login'].includes(ui.page))start()
    return
  }
  if(current().role==='customer'){
    refreshQuoteCounts()
    if(ui.modal&&root.querySelector('.request-pager'))pendingRequestRefresh=true
  }
  if(ui.modal==='thread'){
    if(!canContact(getJob()))return render(true,'Chat closed')
    const messages=sheet.querySelector('.messages')!
    const updated=document.createElement('div')
    updated.innerHTML=sheetView()
    messages.replaceChildren(...updated.querySelector('.messages')!.childNodes)
    const call=updated.querySelector('[data-act^="call:"]')
    if(call&&!sheet.querySelector('[data-act^="call:"]'))sheet.querySelector('#thread')!.after(call)
    refreshMedia()
    messages.scrollTop=messages.scrollHeight
    return
  }
  if(ui.modal&&current().role==='provider'&&!current().online&&['bid','thread','depart','worker-cancel','verify'].includes(ui.modal))return render(true)
  if(!ui.modal&&root.querySelector('.request-pager'))return updateRequests()
  if(ui.modal||root.querySelector('form'))return
  if(sharedWork&&ui.page==='detail'&&!selected())ui.page='home'
  if(ui.page==='bookings'||ui.page==='detail'||ui.requests||ui.posted||current().role==='provider'||
     sharedWork&&['home','favorites','emergency'].includes(ui.page))render(true)
}
type Drag={x:number,y:number,start:number,area:string,panel:HTMLElement,offset:number}
let touch:Drag|undefined
function settle(t:Drag){
  if(t.area==='intro'){changeStep(ui.step);return}
  const from=t.panel.style.transform
  t.panel.style.transform=''
  if(t.offset&&!reduced())t.panel.animate([{transform:from},{transform:'none'}],{duration:320,easing:spring})
}
document.addEventListener('touchstart',e=>{
  if(touch)settle(touch)
  touch=undefined
  if(e.touches.length!==1)return
  const target=e.target as Element,t=e.touches[0]
  if(target.closest('input,textarea,select,audio,.rail,.promo,#trip-map,.street-map,#call,#urgent-popup,.upload,nav'))return
  const dialog=sheet.open?sheet:jobPopup.open?jobPopup:null
  const area=dialog?(target.closest('.sheet-head')?'sheet':''):
    ui.page==='intro'?'intro':
    current()?.role==='provider'&&ui.page==='home'?'jobs':ui.page==='detail'?'detail':''
  const panel=dialog||root.querySelector<HTMLElement>('main')!
  if(area)touch={x:t.clientX,y:t.clientY,start:e.timeStamp,area,panel,offset:0}
},{passive:true})
document.addEventListener('touchmove',e=>{
  if(!touch||!e.touches.length)return
  const t=touch,dx=e.touches[0].clientX-t.x,dy=e.touches[0].clientY-t.y
  if(reduced())return
  if(t.area==='sheet'){
    if(t.offset||dy>0&&Math.abs(dx)<dy){
      t.offset=Math.max(0,Math.min(145,dy*.76))
      t.panel.style.transform='translateY('+t.offset+'px)'
    }
    return
  }
  if(Math.abs(dy)>Math.abs(dx)&&Math.abs(dy)>8){settle(t);touch=undefined;return}
  if(Math.abs(dx)<8&&!t.offset)return
  if(t.area==='intro'){
    const track=t.panel.querySelector<HTMLElement>('.intro-track')!
    track.classList.add('following')
    track.style.setProperty('--step',String(Math.max(0,Math.min(2,ui.step-dx/track.clientWidth))))
    return
  }
  t.offset=Math.min(70,Math.max(-70,dx*0.38))
  t.panel.style.transform='translate3d('+t.offset+'px,0,0)'
},{passive:true})
document.addEventListener('touchcancel',()=>{if(touch)settle(touch);touch=undefined})
document.addEventListener('touchend',e=>{
  if(!touch||!e.changedTouches.length)return
  const t=touch,{x,y,area}=t
  touch=undefined
  if(!t.panel.isConnected)return
  const dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y
  if(area==='sheet'){
    if(dy<=60||Math.abs(dx)>=dy/2)return settle(t)
    return t.panel===jobPopup?dismissJob():dismissSheet()
  }
  if(Math.abs(dx)<(e.timeStamp-t.start<240?30:52)||Math.abs(dx)<Math.abs(dy)*1.3)return settle(t)
  if(area==='intro')return changeStep(ui.step+(dx<0?1:-1))
  else if(area==='jobs')ui.page=dx<0?'bookings':'requests'
  else if(!(area==='detail'&&dx>0))return settle(t)
  else if(area==='detail')back()
  else render()
  if(t.panel.isConnected)return settle(t)
  root.querySelector('main')?.getAnimations().forEach(a=>a.cancel())
  if(!reduced())root.querySelector('main')?.animate([
    {transform:'translateX('+(dx<0?13:-13)+'%)',opacity:0.72},{transform:'none',opacity:1}
  ],{duration:320,easing:spring})
},{passive:true})

function sendPresence(){
  if(paired&&!solo&&current().role==='provider')sendPair('presence',uid(),current().online)
}
function refreshDelivery(){
  const status=root.querySelector('.connected-bar span')
  if(!inCloud()&&status?.lastChild?.nodeType===Node.TEXT_NODE)status.lastChild.textContent=
    db.users.find(u=>u.role==='provider')?.online?' Worker online':' Worker offline'
  for(const el of jobPopup.querySelectorAll<HTMLElement>('[data-delivery]')){
    const job=db.jobs.find(j=>j.id===el.dataset.delivery)
    if(job)el.textContent=deliveryText(job)
  }
}
// Apply only the other role's actions. The paired demo never imports another device's account data.
function receivePacket({kind,id,data}:{kind:string,id:string,data:unknown}){
  if(!/^[a-f0-9]{32}$/.test(id))return
  const user=current(),pro=user.role==='provider'
  const job=db.jobs.find(j=>j.id===id)
  const clean=(text:unknown,max=600)=>typeof text==='string'?text.slice(0,max):''
  const mediaId=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value)?value:undefined
  if(kind==='presence'&&!pro&&typeof data==='boolean'){
    db.users.find(u=>u.role==='provider')!.online=data
    return refreshDelivery()
  }
  if(kind==='alert'&&!pro&&job?.urgent&&job.owner===user.id&&!expired(job)&&!archived(job)){
    if(data==='received'||data==='shown'||data==='opened'){
      job.delivery=data
      refreshDelivery()
    }
    return
  }
  if(kind==='file')return receiveMedia(id,data)
  if(kind==='post'&&pro&&!job){
    const j=data as Job
    const item:Job={id,postedAt:Date.now(),owner:'customer',title:clean(j.title),details:clean(j.details),category:clean(j.category,32),
      address:clean(j.address,200),phone:clean(j.phone,20),date:'',budget:0,urgent:!!j.urgent,
      photo:mediaId(j.photo),extraPhotos:Array.isArray(j.extraPhotos)?j.extraPhotos.slice(0,maxPhotos-1).map(mediaId).filter((v):v is string=>!!v):undefined,
      voice:mediaId(j.voice),providerId:clean(j.providerId,12)||undefined}
    if(!categories.some(c=>c.id===item.category))return
    if(item.urgent){
      if(!Number.isFinite(j.expiresAt))return
      // The two test phones may have different clocks. Paired posts are sent live.
      const ttl=(j as Job & {ttl?:number}).ttl
      item.postedAt=Date.now()
      item.expiresAt=ttl&&Number.isFinite(ttl)?item.postedAt+Math.min(ttl,3600000):Math.min(j.expiresAt!,item.postedAt+3600000)
      if(expired(item))return
    }else{
      const s=j.schedule
      if(!s||![s.start,s.end].every(v=>/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v)))return
      item.schedule=quote(s.start,s.end,s.rate,0,asUnit(s.unit)).schedule
      if(!Number.isFinite(j.budget)||j.budget<0)return
      item.budget=j.budget
      item.date=s.start.slice(0,10)
    }
    db.jobs.unshift(item)
    if(item.urgent)sendPair('alert',item.id,'received')
  }else{
    if(!job||expired(job))return
    if(pro&&kind==='review'&&job.completed&&!job.review){
      const r=data as Review
      if(!r||!Number.isInteger(r.rating)||r.rating<1||r.rating>5)return
      rateJob(job,{rating:r.rating,comment:clean(r.comment),photo:mediaId(r.photo)})
      return updateSession()
    }
    if(archived(job))return
    if(kind==='bid'&&!pro&&canQuote(job)){
      const b=data as {id:string,rate:number}
      const partner=db.users.find(u=>u.id==='provider')!
      if(!mediaId(b.id)||!addBid(job,partner,b.rate,b.id))return
      return updateSession()
    }
    if(kind==='choose'&&pro&&typeof data==='string'&&selectBid(job,data)){
      flash('Quote selected · See Bookings')
      ui.page='bookings';ui.past=false
    }
    else if(kind==='accept'&&!pro&&job.providerId&&!job.assigned){
      job.assigned='provider'
      if(job.pin)sendPair('pin',id,job.pin)
    }else if(kind==='pin'&&pro&&job.assigned===user.id&&!job.arrivedAt&&(!job.departed||!job.pin)&&validPin(data)){
      job.pin={lat:data.lat,lon:data.lon}
    }else if(kind==='travel_update'&&!pro&&job.pin&&job.testPaid&&nextStep(job)==='arrive'&&validUpdate(data)){
      job.trip=tripSummary(job.trip,data,Date.now())
      return paintTravel()
    }
    else if(kind==='test_payment'&&pro&&job.assigned===db.session&&!job.testPaid&&!job.departed)holdPayment(job)
    else if(kind==='worker_cancel'&&!pro&&nextStep(job)==='depart'&&clean(data)){
      job.cancelled={reason:clean(data,240),at:Date.now(),...refundFor(job.budget,false)}
    }else if(kind==='cancel'&&pro&&!job.verifiedAt&&clean(data)){
      job.cancelled={reason:clean(data,240),at:Date.now(),...refundFor(job.budget,!!job.departed)}
    }else if(!pro&&kind===nextStep(job)){
      const step=kind as WorkerStep
      try{
        const at=(step==='start_work'||step==='finish_work')&&typeof data==='number'&&Number.isSafeInteger(data)?data:Date.now()
        advanceJob(job,step,clean(data,4),true,at)
        if(step==='verify')sendPair('verified',id)
      }catch(e){
        if(step==='verify')sendPair('wrong_code',id,(e as Error).message)
        return
      }
    }else if(pro&&nextStep(job)==='verify'&&kind==='verified'){
      job.verifiedAt=Date.now()
      flash(stepNotice.verify)
    }else if(pro&&nextStep(job)==='verify'&&kind==='wrong_code'){
      if(ui.modal==='verify'&&ui.target===id)sheet.querySelector('.error')!.textContent=clean(data,120)
      return
    }else if(pro&&kind==='confirm_work'&&needsReview(job)){
      acknowledge(job)
    }else if(kind==='message'&&canContact(job)){
      const m=data as {text:string,voice?:string}
      const sender=pro?'customer':'provider', text=clean(m.text)
      if(containsPhone(text,(job.messages||[]).filter(t=>t.sender===sender).map(t=>t.text)))return
      ;(job.messages??=[]).push({sender,text,voice:mediaId(m.voice)})
    }else if(kind==='call'&&canContact(job)){
      void receiveSignal(data as Signal)
      return
    }else return
    settleRefund(job)
  }
  updateSession()
}

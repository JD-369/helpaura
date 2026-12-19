import { travelPanel } from './tracking.ts'
import { nextStep, needsReview, elapsedWork } from './journey.ts'
import { workNow, workerPresent, inCloud, cloudSettings } from './cloud.ts'
import { emailLinks, otpEnabled, challenge, type Method } from './otp.ts'
import { androidPreview } from './location.ts'
import { maxPhotos, voicePlayer } from './media.ts'
import { canQuote, activePlace, savedPlaces } from './model.ts'
import { categories, providers, locations, transactions, getInitials, formatPrice, type Provider } from './data.ts'
import { icons } from './icons.ts'
import { billableText, rateUnits, type RateUnit, refundFor, travelDeduction, durationText } from './pricing.ts'
import { wifiAvailable } from './pair.ts'
import { sharedWork, solo, paired, current, db, displayDate, today, jobStatus, archived, expired, providerName, canContact, canAccept, type Role, type Bid, type Job } from './model.ts'

export const ui = {
  page:db.session && current()?'home':'intro', step:0, role:'customer' as Role, signup:false, localLogin:false, authMethod:'email' as Method,
  provider:'p1', origin:'home', past:false, offer:0, category:'', query:'', modal:'', target:'',
  requests:false, bid:'', posted:'', trade:'plumber', offset:0, horizontal:0
}
export const selected=()=>providers.find(p=>p.id===ui.provider)!
export const esc=(v:string)=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
export const icon=(name:string,size=20,cls='')=>`<svg aria-hidden="true" class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">${icons[name]}</svg>`
export const button=(action:string,content:string,cls='',label='',attr='')=>`<button type="button" data-act="${action}" class="${cls}" ${label?`aria-label="${label}"`:''} ${attr}>${content}</button>`
const circle=(action:string,name:string,label:string)=>button(action,icon(name),'round',label)
const header=(title:string,back='',right='')=>`<header>${back?circle(back,'ArrowLeft','Go back'):''}<h1>${title}</h1>${right}</header>`
const avatar=(name:string,cls='')=>`<span class="avatar tone${name.length%3} ${cls}">${esc(getInitials(name))}</span>`
const rating=(p:Provider)=>sharedWork&&!p.reviewCount?'<small>No ratings yet</small>':`<span class="line">${icon('Star',16,'gold fill')} ${p.rating.toFixed(1)} <span class="muted">/5</span></span>`
const verified=(p:Provider)=>p.verified?`<span aria-label="Verified">${icon('BadgeCheck',17,'gold')}</span>`:''
const rateLabel=(amount?:number,unit:RateUnit='hour')=>amount?formatPrice(amount)+'/'+unit:'Rate on request'
const price=(p:Provider)=>p.price?`<strong>${formatPrice(p.price)}</strong><span class="muted">/${p.priceUnit}</span>`:'<strong class="unpriced">Rate on request</strong>'
function workerAvatar(name:string,photo?:string,id?:string,cls=''){
  if(photo?.startsWith('data:image/jpeg;base64,'))return `<span class="avatar ${cls}"><img alt="${esc(name)}" src="${esc(photo)}"></span>`
  if(id==='p4')return `<span class="avatar divya ${cls}" role="img" aria-label="Divya Thomas"></span>`
  return avatar(name,cls)
}
function unitPicker(unit:RateUnit='hour'){
  if(inCloud()&&!sharedWork)return '<input name="unit" type="hidden" value="hour">'
  return `<label>Pricing<select name="unit">${Object.entries(rateUnits).map(([key,label])=>`<option value="${key}" ${unit===key?'selected':''}>${label}</option>`).join('')}</select></label>`
}
function photoField(){
  const u=current()
  return `<div class="line photo-input">${portrait()}<label class="upload link">${u.portrait?'Change photo':'Add photo'}<input type="file" name="photo" accept="image/*" aria-label="Change photo"></label><small class="media-status"></small></div>
    <input type="hidden" name="portrait" value="${esc(u.portrait||'')}">
    ${u.role==='provider'?`<label class="line share-photo"><input type="checkbox" name="sharePortrait" ${u.sharePortrait?'checked':''}>Show profile photo to customers</label>`:''}`
}
const empty=(text:string)=>`<p class="empty">${text}</p>`
const field=(name:string,title:string,hint='',type='text',more='',required=true)=>`<label>${title}<input name="${name}" type="${type}" placeholder="${hint}" ${required?'required':''} ${more}></label>`
const submit=(label:string,cls='')=>`<div class="error" role="alert"></div><button class="primary ${cls}" type="submit">${label}</button>`
const tabs=[['home','House','Home'],['bookings','CalendarDays','Bookings'],['post','CirclePlus','Post'],['emergency','Siren','Emergency'],['profile','UserRound','Profile']]
const workerTabs=[['home','House','Home'],['bookings','CalendarDays','Bookings'],['earnings','Receipt','Earnings'],['requests','ClipboardList','Requests'],['profile','UserRound','Profile']]
function openEmergencyQuotes(){
  return db.jobs.reduce((sum,j)=>sum+(j.urgent&&j.owner===db.session&&canQuote(j)?j.quotes?.length||0:0),0)
}
function quoteCount(){
  const n=openEmergencyQuotes()
  return `<i data-quote-count ${n?'':'hidden'} aria-label="${n} open quotes">${n}</i>`
}
// Update badges without replacing a form, its recording or the active input.
export function refreshQuoteCounts(){
  const n=openEmergencyQuotes()
  for(const el of document.querySelectorAll<HTMLElement>('[data-quote-count]')){
    el.hidden=!n
    el.textContent=String(n)
    el.setAttribute('aria-label',n+' open quotes')
  }
}
function nav(){
  const items=current().role==='provider'?workerTabs:tabs
  const page=['favorites','transactions','privacy','terms','performance'].includes(ui.page)?'profile':ui.page
  const index=items.findIndex(([id])=>id===page)
  return `<nav aria-label="Main" data-index="${index}">
    <div class="nav-lens ${page==='emergency'?'alert-lens':''}" style="--index:${index}" aria-hidden="true"></div>
    ${items.map(([id,symbol,text])=>button('tab:'+id,`<span>${icon(symbol,19)}${id==='emergency'?quoteCount():''}</span>${text}`,
      (page===id?'active ':'')+(id==='emergency'?'danger':''),'',page===id?'aria-current="page"':'')).join('')}
  </nav>`
}
const introSlides=[
  ['Every service, one app','Plumbers, electricians, drivers, cleaners and more — verified and ready near you.'],
  ['Book in a few taps','Compare ratings and prices, chat with providers, and book the right person instantly.'],
  ['Help in an emergency','Burst pipe at midnight? Try a priority request for urgent home repairs.']
]
export function introActions(){
  return ui.step<2?`<div class="row">${button('step:2','Skip','skip')}${button('step:'+(ui.step+1),'Next '+icon('ArrowRight',17),'primary yellow pill')}</div>`:
    `<div class="stack">${button('role:customer',icon('Search')+'<span>I need a service<small>Continue as customer</small></span>'+icon('ArrowRight'),'role yellow')}
    ${button('role:provider',icon('BriefcaseBusiness',20,'gold')+'<span>I provide a service<small>Continue as service provider</small></span>'+icon('ArrowRight'),'role')}</div>`
}
function intro(){
  return `<main class="intro"><div class="hero" role="img" aria-label="HelpAura service professionals"><strong>Help<b>Aura</b></strong></div>
  <section>
    <div class="dots">${introSlides.map((_,i)=>button('step:'+i,'',ui.step===i?'on':'','Step '+(i+1),`aria-current="${ui.step===i}"`)).join('')}</div>
    <div class="intro-window"><div class="intro-track" style="--step:${ui.step}" aria-live="polite">
      ${introSlides.map(([title,copy],i)=>`<div aria-hidden="${i!==ui.step}"><h1>${title}</h1><p>${copy}</p></div>`).join('')}
    </div></div>
    <div class="intro-actions">${introActions()}</div>
  </section></main>`
}
function testOptions(){
  return `<section class="test-options stack"><strong>Test emergency alerts</strong>
    ${button('modal:cloud',icon('Zap',17)+' Connect to Supabase','line mediaBtn cloud-btn')}
    ${button('modal:pair',icon('Phone',17)+' Pair two devices','line mediaBtn')}
    ${button('solo',icon('Siren',17)+' Test on one phone','line mediaBtn')}
    <small>Starts a temporary session. Use sample details only.</small></section>`
}
function login(){
  const pro=ui.role==='provider',create=ui.signup
  const head=`${button('back',icon('ArrowLeft',16)+' Change role','line muted')}
    <div class="badge">${pro?'Service provider':'Customer'}</div>`
  if(emailLinks){
    if(challenge)return `<main class="login code-entry email-login">${head}
      <h1>Check your inbox</h1>
      <div role="status" data-auth-status></div>
      <p>Open the link sent to <strong>${esc(challenge.contact)}</strong> on this phone to sign in to HelpAura.</p>
      <form id="verify-code">
        <div class="error" role="alert"></div>
        <button type="button" class="primary yellow" data-act="resend" disabled>Resend link</button>
        ${button('edit-contact','Change email','line link center')}
      </form></main>`
    return `<main class="login email-login">${head}
      <h1>Sign in to HelpAura</h1>
      <p>Choose your Google account to continue.</p>
      <div role="status" data-auth-status></div>
      <button type="button" class="primary google-signin" data-act="google">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 18 18">
          <path fill="#4285F4" d="M17.64 9.205c0-.638-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.717v2.258h2.909c1.702-1.567 2.683-3.874 2.683-6.615Z"/>
          <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.957-2.18l-2.91-2.258c-.805.54-1.836.859-3.047.859-2.344 0-4.328-1.583-5.036-3.71H.957v2.332A9 9 0 0 0 9 18Z"/>
          <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.18.282-1.71V4.957H.957A9 9 0 0 0 0 9c0 1.452.348 2.827.957 4.043l3.007-2.333Z"/>
          <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.465.89 11.43 0 9 0A9 9 0 0 0 .957 4.957L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58Z"/>
        </svg>Continue with Google
      </button>
      <div class="signin-divider">or use an email link</div>
      <form id="request-code">
        ${field('identifier','Email address','you@example.com','email','autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254"')}
        <small class="line muted">${icon('Mail',17)} Email links are for Supabase team members only.</small>
        ${submit('Send sign-in link','yellow')}
      </form>
      <div class="demo-options">${testOptions()}</div>
      <p class="note">HelpAura 1.25</p></main>`
  }
  if(challenge){
    const phone=challenge.method==='phone'
    return `<main class="login code-entry">${head}
      <h1>Enter your code</h1><p>Check ${phone?'your text messages':'your inbox'} for a code sent to <strong>${esc(challenge.contact)}</strong>.</p>
      <form id="verify-code">
        ${field('code','One-time code','Enter code','text','inputmode="numeric" autocomplete="one-time-code" maxlength="10"')}
        ${submit('Verify and continue','yellow')}
        ${button('resend','Resend code','link center','','disabled')}
        ${button('edit-contact',phone?'Change phone number':'Change email','line link center')}
      </form></main>`
  }
  const phone=ui.authMethod==='phone'
  const otp=`<h1>Sign in to HelpAura</h1><p>Choose one way to receive your code.</p>
    <div class="segments auth-tabs">
      ${button('method:email',icon('Mail',17)+' Email',phone?'line':'chosen line','',`aria-pressed="${!phone}"`)}
      ${button('method:phone',icon('Phone',16)+' Phone',phone?'chosen line':'line','',`aria-pressed="${phone}"`)}
    </div>
    <form id="request-code">
      ${phone?field('identifier','Mobile number','+91 98765 43210','tel','autocomplete="tel" maxlength="28"'):
        field('identifier','Email address','you@example.com','email','autocomplete="email" autocapitalize="none" maxlength="254"')}
      ${otpEnabled?'':`<small class="delivery-note">Email and SMS delivery aren’t connected in this preview. You can use the demo below.</small>`}
      ${otpEnabled?submit(phone?'Send SMS code':'Send email code','yellow'):'<button type="submit" class="primary yellow" disabled>Send code</button><div class="error" role="alert"></div>'}
    </form>`
  const local=`<h1>${create?'Create local profile':'Local sign-in'}</h1><p>Use your on-device test profile.</p>
  <form id="auth">${create?field('name','Full name','Your name','text','maxlength="60" autocomplete="name"'):''}
  ${field('contact','Phone or email','+91 98765 43210','text','autocomplete="username" maxlength="100" autocapitalize="none"')}
  ${field('password','Password',create?'At least 8 characters':'••••••••','password',`autocomplete="${create?'new':'current'}-password" maxlength="128"`)}
  ${submit(create?'Sign up':'Log in')}</form>
  <div class="center">${create?'Already have an account?':'New to HelpAura?'} ${button('toggle-auth',create?'Log in':'Create account','link')}</div>`
  return `<main class="login">${head}${ui.localLogin?local:otp}
  ${otpEnabled?'':`<div class="demo-options">
    ${button('local-login',ui.localLogin?'Use a one-time code':'Use a local password','link center wide')}
    ${button('demo','Try the '+(pro?'provider':'customer')+' demo','primary outline wide')}
    ${testOptions()}</div>`}</main>`
}
function card(p:Provider){
  return button('provider:'+p.id,`<span class="row provider-head">
    ${workerAvatar(p.name,p.portrait,p.id)}
    <span class="availability-label ${p.available?'ready':''}">${p.available?'Available':'Busy'}</span></span>
    <span class="provider-name"><strong class="line">${esc(p.name)} ${verified(p)}</strong><small>${esc(p.job)}</small></span>
    <span class="line tiny muted">${icon('MapPin',14)} ${sharedWork?esc(p.location)+(p.distanceKm?' · ~'+p.distanceKm+' km':''):p.location+' · '+p.distanceKm+' km'}</span>
    <span class="row border">${rating(p)} <span>${price(p)}</span></span>`,'provider card')
}
export function results(){
  const u=current(), filtered=providers.filter(p=>(sharedWork||u.city===locations[0]) && (!ui.category||p.category===ui.category||p.trades?.includes(ui.category)) &&
    [p.name,p.job,p.location,...p.skills].join(' ').toLowerCase().includes(ui.query.trim().toLowerCase()))
  if(sharedWork)filtered.sort((a,b)=>distanceRank(a)-distanceRank(b))
  function distanceRank(p:Provider){
    if(p.distanceKm>0)return p.distanceKm
    return u.city.split(',')[0].trim().toLowerCase()===p.location.split(',')[0].trim().toLowerCase()?5000:10000
  }
  const title=categories.find(c=>c.id===ui.category)?.label
  const nearby=sharedWork&&activePlace(u)?.pin&&filtered.some(p=>p.distanceKm>0)
  return `<div class="row"><h2>${title?title+' services':nearby?'Nearest providers':sharedWork?'Service providers':'Top providers near you'}</h2>${ui.category||ui.query?button('clear','Clear','muted'):''}</div>
  ${filtered.length?`<div class="rail">${filtered.map(card).join('')}</div>`:empty(sharedWork?'No matching workers yet. Post a request or ask a tester to sign in as a provider.':u.city!==locations[0]?'Sample providers are available in Kochi. Change your location or post a job.':'No matches. Try another search or post a job.')+button('request','Post a job'+icon('ArrowRight',16),'link line center wide')}`
}

export const categoryName=(id:string)=>categories.find(c=>c.id===id)?.label||'Service'
const categoryIcon=(c:typeof categories[number])=>icon(c.icon[0].toUpperCase()+c.icon.slice(1),21)
export function categoryRow(form=false){
  const selectedId=form?ui.trade:ui.category
  const extra=categories.slice(5).find(c=>c.id===selectedId)
  const popular=categories.slice(0,5).map(c=>{
    const active=selectedId===c.id
    return button((form?'trade:':'category:')+c.id,`<span>${categoryIcon(c)}</span>${c.label}`,active?'chosen':'','',`aria-pressed="${active}"`)
  }).join('')
  return `<div class="category-picker"><div class="categories">${popular}${button('modal:categories','<span>'+icon('Plus',21)+'</span>Others',extra?'chosen more':'more','Other categories')}</div>
    ${extra?button('modal:categories',categoryIcon(extra)+esc(extra.label)+icon('ChevronDown',15),'extra-choice line'):''}</div>`
}
function extras(){
  return `<label class="search">${icon('Search')}<input id="filter-categories" placeholder="Find a service" type="search" aria-label="Search categories"></label>
  <div class="other-grid">${categories.slice(5).map(c=>button((ui.page==='home'?'category:':'trade:')+c.id,categoryIcon(c)+c.label,'extra-tile')).join('')}</div><p id="no-service" hidden>No match. Choose “Other service” for a custom job.</p>`
}
const policy=`Full refund before the provider starts travelling. Once the journey starts, ${travelDeduction}% is deducted and you receive ${100-travelDeduction}% back. Cancellation closes when arrival is verified.`
const scheduleFields=(p?:Provider)=>{
  const minimum=today()
  const start=new Date(Date.now()+3600000)
  start.setMinutes(0,0,0)
  const end=new Date(start.getTime()+3600000)
  const clock=(d:Date)=>d.toTimeString().slice(0,5)
  const attrs=(date:Date)=>`min="${minimum}" value="${today(date)}"`
  return `<section class="stack schedule">
    <h3 class="line">${icon('CalendarClock',18)} Schedule</h3>
    <div class="pair">${field('date','Start date','','date',attrs(start))}${field('time','Start time','','time',`value="${clock(start)}"`)}</div>
    <div class="pair">${field('endDate','End date','','date',attrs(end))}${field('endTime','End time','','time',`value="${clock(end)}"`)}</div>
    ${p?.price?`<input type="hidden" name="budget" value="${p.price}"><input type="hidden" name="unit" value="${p.priceUnit}">`:
      `<div class="pair">${unitPicker()}${field('budget',p?'Your offer (₹)':'Your rate (₹)','Enter amount','number','step="0.01" min="0.01" max="9999999" inputmode="decimal"')}</div>`}
    ${p&&!p.price?'<small>Rate on request. Propose a rate for the worker to accept.</small>':''}
    <output class="quote" aria-live="polite"></output>
    <small class="billing-note"></small></section>`
}
function voiceInput(){
  return `<section class="voice-input"><div class="row"><strong>Voice note</strong>
    ${button('record',icon('Mic',17)+' Record','line mediaBtn')}</div>
    <div class="preview"></div><small class="media-status" role="status"></small></section>`
}
function cameraControls(id=false){
  return `<div class="camera-consent stack" hidden>
    <strong>Allow camera access?</strong>
    <p>${id?'Take a photo of your sample ID. It stays on this device.':'Take a photo of the work. You can review it before sending.'}</p>
    <div class="row">${button('camera-close','Not now','link')}${button('camera-allow','Allow camera','primary yellow')}</div>
  </div>
  <div class="camera-view" hidden>
    <div class="row camera-top"><strong>${id?'Document camera':'Camera'}</strong>${button('camera-close',icon('X',18),'camera-close','Close camera')}</div>
    <div class="viewfinder"><video autoplay muted playsinline></video></div>
    <div class="camera-live">
      <small>${id?'Fit all four corners in the frame.':'Keep the work area in focus.'}</small>
      ${button('capture','<span></span>','shutter','Capture','disabled')}
      ${button('camera-flip',icon('Camera',20)+' Switch','camera-flip','Switch camera','hidden')}
    </div>
    <div class="camera-review" hidden>
      ${button('camera-retake','Retake','link')}${button('camera-use',icon('Check',17)+' Use photo','primary')}
    </div>
  </div>
  <small class="media-status" role="status"></small>`
}
function photoInput(label="Issue photo",multiple=false){
  return `<section class="photo-input camera-input"><div class="row"><strong>${label}</strong>${multiple?`<small class="photo-count" aria-live="polite">0 / ${maxPhotos}</small>`:''}</div><div class="photo-actions">
    ${button('camera',icon('Camera',18)+' Take photo','line mediaBtn')}
    <label class="upload mediaBtn">${icon('ImagePlus',18)}Gallery
    <input type="file" name="photo" accept="image/*" ${multiple?'multiple':''} aria-label="${label}"></label></div>
    ${cameraControls()}<div class="preview"></div></section>`
}
function descriptionFields(urgent:boolean,book=false){
  const summary=urgent?field('title','What happened?','e.g. Burst pipe under the sink','text','maxlength="80"'):''
  return `${summary}<label>${urgent?'More details (optional)':'Job description'}<textarea name="details" rows="${urgent?2:3}" ${book||urgent?'':'required'} maxlength="600" placeholder="${urgent?'Anything the worker should know?':'What do you need help with?'}"></textarea></label>
${inCloud()&&!sharedWork?'<small>Supabase test · Text only. Use a fictional address.</small>':photoInput(book?'Issue photo':'Issue photos',!book)+voiceInput()}`
}
function geoAction(){
  return `<div class="geo">${button('locate',icon('MapPin',16)+' Use current location','line link')}
    <small class="geo-status" role="status"></small>
    <small>${androidPreview?'Uses Android location and address lookup.':'Shares coordinates with Photon for address lookup. © OpenStreetMap contributors.'}</small></div>`
}
const cityInput=(blank=false)=>`<label>City and state<input required name="city" list="city-options" maxlength="100" placeholder="Enter your city and state" value="${blank?'':esc(current().city)}"></label>
  <datalist id="city-options">${locations.map(city=>`<option value="${esc(city)}"></option>`).join('')}</datalist>`
function pinAction(fresh=false){
  const u=current()
  if(u.role!=='customer'&&!fresh)return ''
  const pin=!fresh&&savedPlaces(u).find(p=>p.address===u.address&&p.city===u.city)?.pin
  return `<div class="pin-action"><div class="line">${button('pick-pin',icon('MapPin',17)+'<span data-pin-label>'+(pin?'Pin set · Adjust on map':'Set map pin')+'</span>','line link')}<button type="button" data-act="clear-pin" class="link" ${pin?'':'hidden'}>Clear pin</button></div><small>${u.role==='provider'?'Used to sort nearby jobs. Your exact pin stays on this device.':'For directions and live ETA. Only the assigned worker sees the job pin.'}</small></div>`
}
const addressField=(urgent=false)=>geoAction()+field('address',urgent?'Exact address':'Service address','House / flat, street, area','text',`maxlength="200" value="${esc(current().address||'')}"`)+pinAction()
const cancelInfo=`<div class="policy">${icon('CircleAlert',17)}<span>${policy}</span></div>`
export const getJob=()=>db.jobs.find(j=>j.id===ui.target)
function cancellation(j:Job){
  const {deduction,refund}=refundFor(j.budget,!!j.departed)
  return `<form id="cancel-job"><h3>${esc(j.title)}</h3><p>Are you sure you want to cancel?</p>${cancelInfo}
    <section class="quote"><strong>${j.departed?'Journey started':'Journey not started'}</strong>
    <div class="row">Booking total <span>${formatPrice(j.budget)}</span></div>
    <div class="row">Deduction <span>${formatPrice(deduction)}</span></div>
    <div class="row">Estimated refund <strong>${formatPrice(refund)}</strong></div>
    <small>Preview only. No payment was taken.</small></section>
    <label>Why are you cancelling?<textarea required name="reason" rows="2" maxlength="240" placeholder="Tell us what changed"></textarea></label>
    <input type="hidden" name="travel" value="${j.departed||0}">
    ${submit('Confirm cancellation','red')}${button('close','Keep booking','link center')}</form>`
}
function portrait(){
  const u=current()
  return u.portrait?`<span class="avatar"><img alt="Profile photo" src="${esc(u.portrait)}"></span>`:avatar(u.name)
}
export const proofTypes=['Government ID','Police clearance certificate (PCC)','Work experience','Achievements','Diploma or course certificate']
export const idTypes=['Aadhaar','Driving licence','Voter ID','PAN card','Passport']
export const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const proofHelp='<small>Use sample documents only. Files stay on this device and are marked unverified. PDF, JPG or PNG up to 5 MB each.</small>'
function proofField(i:number){
  const label=proofTypes[i]
  return `<div class="proof stack">
    <label class="upload">${icon('FileText',18)}<span>${label} (optional)</span>${icon('Plus',18)}
    <input type="file" name="proof${i}" aria-label="${label}" accept="image/jpeg,image/png,application/pdf"></label>
    ${(current().documents||[]).filter(d=>d.kind===label).map(d=>`<label class="line"><input type="checkbox" name="remove" value="${esc(d.id)}"><span>Remove ${esc(d.name)}<small>Unverified</small></span></label>`).join('')}
    <small aria-live="polite"></small></div>`
}
function identityFields(register=false){
  const u=current(),type=u.idType||''
  const existing=(u.documents||[]).filter(d=>d.kind===proofTypes[0])
  return `${proofHelp}<div class="id-field">
    <label>Government ID type<select name="idType" ${register||u.registered?'required':''} aria-controls="id-attachment">
    <option value="">Choose ID type</option>${idTypes.map(t=>`<option ${t===type?'selected':''}>${t}</option>`).join('')}</select></label>
    <div class="id-expand" id="id-attachment" ${type?'':'inert'}>
      <div><div class="camera-input proof stack">
        <div class="photo-actions">
          <label class="upload mediaBtn">${icon('FileText',17)}Attach file
            <input type="file" name="proof0" aria-label="Attach ID file" accept="image/jpeg,image/png,application/pdf" ${register?'required':''} ${type?'':'disabled'}>
          </label>
          ${button('camera',icon('Camera',17)+' Take photo','line mediaBtn')}
        </div>
        <small class="file-name" aria-live="polite"></small>${cameraControls(true)}
      </div></div>
    </div>
    ${existing.map(d=>`<label class="line proof-remove"><input type="checkbox" name="remove" value="${esc(d.id)}"><span>Remove ${esc(d.name)}<small>Unverified</small></span></label>`).join('')}
  </div>${proofField(1)}`
}
function choices(name:string,items:{id:string,label:string}[],checked:string[]){
  return `<div class="choices ${name}">${items.map(c=>`<label><input type="checkbox" name="${name}" value="${c.id}" ${checked.includes(c.id)?'checked':''}>${c.label}</label>`).join('')}</div>`
}
function servicesFields(){
  const u=current()
  return `<strong>Job categories</strong><small>Select all services you offer. Customers can see your name, shared profile photo, city, services, introduction, working hours and rate.</small>
  ${choices('trades',categories,u.trades||[])}
  <label>About your work<textarea required name="about" rows="3" maxlength="600" placeholder="Describe your skills and experience">${esc(u.about||'')}</textarea></label>
  ${proofField(4)}`
}
function hoursFields(){
  const u=current()
  return `<strong>Available days</strong>${choices('days',weekdays.map(id=>({id,label:id})),u.days||[])}
    <div class="pair">${field('from','Start time','','time','value="'+esc(u.from||'09:00')+'"')}${field('to','End time','','time','value="'+esc(u.to||'18:00')+'"')}</div>
    <div class="pair">${unitPicker(u.rateUnit)}${field('rate','Rate (optional)','₹ amount','number',`min="0.01" max="9999999" step="0.01" value="${u.rate||''}" inputmode="decimal"`,false)}</div>
    <small>Leave blank to display “Rate on request”. Customers can propose a rate for you to accept.</small>`
}
function registration(){
  const u=current()
  const steps=[
    ['Personal details',`${photoField()}${field('name','Full name','Your name','text',`maxlength="48" autocomplete="name" value="${esc(u.name==='Service provider'?'':u.name)}"`)}
      ${field('phone','Phone number','+91 98765 43210','tel',`maxlength="20" autocomplete="tel" value="${esc(u.phone||'')}"`)}
      ${field('email','Email address','you@example.com','email',`maxlength="100" autocomplete="email" value="${esc(u.email||'')}"`)}
      ${geoAction()}${cityInput(true)}
      ${field('address','Locality (optional)','Area or neighbourhood','text','maxlength="200"',false)}`],
    ['Document verification',identityFields(true)],
    ['Work details',servicesFields()],
    ['Weekly availability',hoursFields()]
  ]
  return `<main class="registration">${header('Provider registration','registration-back',button('logout','Log out','link push'))}
    <form class="inset" id="register" novalidate>
    <progress value="1" max="4" aria-label="Registration progress"></progress>
    ${steps.map(([title,body],i)=>`<section class="stack" ${i?'hidden':''}><small>Step ${i+1} of 4</small><h2 tabindex="-1">${title}</h2>${body}</section>`).join('')}
    ${submit('Continue','yellow')}</form></main>`
}
function workFields(){
  const u=current()
  const about=`<label>About<textarea name="about" rows="3" maxlength="600" placeholder="Your skills and experience">${esc(u.about||'')}</textarea></label>`
  return `<section class="stack"><h3>Work details</h3>${u.registered?servicesFields():about}</section>
    ${u.registered?`<section class="stack"><h3>Weekly availability</h3>${hoursFields()}</section>`:''}
    <section class="stack"><h3>Work documents</h3>${identityFields()}${proofField(2)}${proofField(3)}</section>`
}
function editProfile(){
  const u=current()
  return `<form id="edit"><section class="stack"><h3>Personal details</h3>${photoField()}
    ${field('name','Full name','','text',`maxlength="60" value="${esc(u.name)}"`)}
    ${field('phone','Phone number','+91 98765 43210','tel',`maxlength="20" value="${esc(u.phone??(u.contact.includes('@')?'':u.contact))}"`,false)}
    ${field('email','Email','you@example.com','email',`maxlength="100" value="${esc(u.email??(u.contact.includes('@')?u.contact:''))}"`,false)}
    ${geoAction()}${cityInput()}
    ${field('address','Default address','House / flat, street, area','text',`maxlength="200" value="${esc(u.address||'')}"`,false)}
    ${pinAction()}<small>Changes to your contact details won’t change your sign-in ID.</small></section>
    ${u.role==='provider'?workFields():''}
    ${submit('Save changes','yellow')}</form>`
}
const mediaTag=(id?:string,photo=false)=>!id?'':photo?
  `<img class="attached" alt="Issue photo" data-media="${esc(id)}">`:
  voicePlayer(esc(id))
function contactButtons(j:Job){
  const textOnly=inCloud()&&!sharedWork
  const call=j.testPaid
    ?textOnly?'':solo?'<small>Test paid · Calls need two devices</small>':button('call:'+j.id,icon('Phone',17)+' Call in app','line')
    :j.departed?'':j.owner===db.session?button('payment:'+j.id,'Test payment','line'):'<small>Awaiting test payment</small>'
  return `<div class="pair contact">${button('thread:'+j.id,icon('MessageCircle',17)+(textOnly?' Chat':' Chat & voice'),'line')}${call}</div>`
}
function thread(j:Job){
  return `<small>${esc(j.title)} · ${jobStatus(j)}</small>
    <div class="messages">${(j.messages||[]).map(m=>`<span class="${m.sender===db.session?'mine':''}">${esc(m.text)}${mediaTag(m.voice)}</span>`).join('')||'<small>Send a message.</small>'}</div>
    <form id="thread">${inCloud()&&!sharedWork?'':voiceInput()}<div class="line"><input name="message" placeholder="Message" aria-label="Message" maxlength="600" autocomplete="off"><button type="submit" aria-label="Send message" class="round yellow">${icon('Send',18)}</button></div>
    <div class="error" role="alert"></div></form>
    ${!j.testPaid||solo||inCloud()&&!sharedWork?'':button('call:'+j.id,icon('Phone',17)+' Call in app','line center link')}`
}
function homeTop(){
  const u=current()
  return `<div class="row masthead">
  <span class="wordmark">Help<span>Aura</span></span>
  ${button('modal:location',`<span class="pin">${icon('MapPin',17)}</span><span><strong class="line"><span class="location-text">${esc(activePlace(u)?.nickname||u.address||u.city)}</span> ${icon('ChevronDown',14)}</strong></span>`,'location')}
  ${button('modal:alerts',icon('Bell')+(u.unread?'<i></i>':''),'round','Notifications, '+u.unread+' new')}</div>
  <div class="promo" role="region" aria-label="Service offers">
    ${button('pause-offers','<span></span>','offer-pause','Pause offers','aria-pressed="false"')}
    <div class="slides" aria-label="Offers">
      <section class="offer offer0"><div><span class="badge yellow">Limited offer</span><h2>20% off plumbing</h2><p>On your first booking this week</p></div></section>
      <section class="offer offer1"><div><span class="badge yellow">New</span><h2>Deep cleaning from ₹599</h2><p>Eco-friendly supplies included</p></div></section>
    </div>
    <div class="dots">${[0,1].map(i=>button('offer:'+i,'',ui.offer===i?'on':'','Show offer '+(i+1))).join('')}</div>
  </div>
  `
}
function home(){
  return `<div class="stack spaced discovery">${homeTop()}
  <label class="search">${icon('Search',20)}<input type="search" aria-label="Search service providers" placeholder="Search plumber, electrician, driver..." value="${esc(ui.query)}"></label>
  <section id="results">${results()}</section><section><h2>Popular categories</h2>${categoryRow()}</section></div>`
}
const stats=(entries:string[][])=>`<div class="stats border">${entries.map(([a,b])=>`<div><small>${a}</small><strong>${b}</strong></div>`).join('')}</div>`
function detail(){
  const active=db.jobs.find(j=>j.providerId===ui.provider&&j.owner===db.session&&canContact(j))
  const p=selected(), fav=current().favorites.includes(p.id)
  return `<main>${header('Provider profile','back',button('favorite',icon('Heart',20,fav?'fill danger':''),'round',fav?'Remove from favourites':'Add to favourites',`aria-pressed="${fav}"`))}
  <div class="stack spaced inset"><section class="dark profileHero">${workerAvatar(p.name,p.portrait,p.id,'large')}<div class="score-pill">${rating(p)}${p.reviewCount?' · '+p.reviewCount+(p.reviewCount===1?' rating':' ratings'):''}</div><h2 class="line">${esc(p.name)} ${verified(p)}</h2>
  <p class="line">${p.job} <span class="badge ${p.available?'':'grey'}">${p.available?'Available':'Busy'}</span></p><p class="line">${icon('MapPin',15)} ${sharedWork?esc(p.location)+(p.distanceKm?' · ~'+p.distanceKm+' km':''):p.location+' · '+p.distanceKm+' km away'}</p>
  ${p.pcc?`<div class="pcc line">${icon('ShieldCheck',16)} Police clearance certificate (PCC)</div>`:''}
  ${sharedWork?'':stats([['Rating',p.rating+'/5'],['Experience',p.experienceYears+' yrs'],['Jobs done',p.jobsDone+'+']])}</section>
  <section><h3>About the work</h3><p>${esc(p.description)}</p>${p.hours?`<p>${esc(p.hours)}</p>`:''}<div class="chips">${p.skills.map(s=>`<span>${esc(s)}</span>`).join('')}</div></section>
  ${active?contactButtons(active):`<div class="card row"><div><small>Starting price</small>${price(p)}</div>${sharedWork?'<small>Chat opens after acceptance</small>':button('modal:chat',icon('MessageCircle',17)+' Chat','outline pill line')}</div>`}
  <section class="stack"><div class="row"><h3>Ratings &amp; reviews</h3><span class="line">${rating(p)} (${p.reviewCount})</span></div>
  ${p.reviews.map(r=>`<article class="card"><div class="row"><strong>${r.author}</strong><small>${r.date}</small></div><div class="line stars">${[1,2,3,4,5].map(n=>icon('Star',14,n<=r.rating?'gold fill':'muted')).join('')}</div><p>${r.text}</p></article>`).join('')}</section></div></main>
  <footer class="row"><div><small>Pricing</small><h2>${rateLabel(p.price,p.priceUnit)}</h2></div>${button('modal:book',icon('CalendarCheck',18)+(p.price?' Book '+esc(p.name.split(' ')[0]):' Make an offer'),'primary yellow')}</footer>`
}
function bookingsPage(pro=false){
  const jobs=db.jobs.filter(j=>pro?j.assigned===db.session:j.owner===db.session&&j.providerId)
  const tabs=['Current','Previous']
  return header('My bookings','',pro?button('nearby','Requests '+icon('ChevronRight',16),'line link push'):'')+(pro&&!current().online?offlineNote():'')+`<div class="booking-pager" style="--page:${Number(ui.past)}">
    <div class="segments booking-tabs" role="tablist" aria-label="Bookings">
      ${tabs.map((label,i)=>button(i?'past':'current',label,'','',
        `role="tab" id="booking-tab-${i}" aria-controls="booking-page-${i}"`)).join('')}
      <div aria-hidden="true" class="booking-selection"><span>Current</span><span>Previous</span></div>
    </div>
    <div class="booking-window"><div class="booking-track">
      ${tabs.map((_,i)=>`<section id="booking-page-${i}" role="tabpanel" aria-labelledby="booking-tab-${i}"
        class="booking-page inset stack" tabindex="0">
        ${jobs.filter(j=>archived(j)===Boolean(i)).map(j=>jobCard(j,pro)).join('')||empty('No bookings here yet.')}
      </section>`).join('')}
    </div></div>
  </div>`
}
export function deliveryText(j:Job){
  if(j.delivery==='opened')return 'Worker opened your request'
  if(j.delivery==='shown')return 'Alert displayed on the worker’s screen'
  if(!workerPresent())return 'Worker offline · Waiting for them to go online'
  if(inCloud()&&!j.delivery)return 'Saved to Supabase · Waiting for the worker'
  if(solo)return 'Switch to the worker to see the alert'
  return j.delivery==='received'?'Delivered · Waiting for the worker’s screen':'Waiting for delivery confirmation…'
}
function receipt(j:Job){
  return (paired||sharedWork)&&j.urgent&&!archived(j)&&!j.assigned?
    `<div class="receipt" role="status" data-delivery="${esc(j.id)}">${deliveryText(j)}</div>`:''
}
function testBar(){
  if(sharedWork)return '<div class="connected-bar row"><span role="status" data-cloud-state>Connecting…</span><small>HelpAura 1.25</small></div>'
  if(inCloud())return `<div class="connected-bar row"><span data-cloud-state>Supabase test</span>${button('logout','Disconnect','disconnect')}</div>`
  if(!paired)return ''
  const worker=current().role==='provider'
  const state=db.users.find(u=>u.role==='provider')?.online?'online':'offline'
  return `<div class="connected-bar row">
    ${solo?button('swap',worker?'Switch to customer':'Switch to worker','swap'):
      `<span class="line">${icon('CheckCheck',16)} ${worker?'Customer connected':'Worker '+state}</span>`}
    ${button('logout',solo?'End test':'Disconnect','disconnect')}
  </div>`
}
function requestPager(urgent:boolean){
  const tabs=urgent?['Post emergency','My emergencies']:['New request','My requests']
  const prefix=urgent?'urgent':'post'
  const title=urgent?'Emergency service':'Job requests'
  return header(title)+`<div class="booking-pager request-pager" style="--page:${Number(ui.requests)}">
    <div class="segments post-tabs ${urgent?'urgent-tabs':''}" role="tablist" aria-label="${title}">
      ${tabs.map((label,i)=>button(i?'requests':'new-request',label+(urgent&&i?quoteCount():''),'','',
        `role="tab" id="${prefix}-tab-${i}" aria-controls="${prefix}-panel-${i}"`)).join('')}
    </div>
    <div class="booking-window"><div class="booking-track">
      <section class="booking-page composer" id="${prefix}-panel-0" role="tabpanel" aria-labelledby="${prefix}-tab-0">${postForm(urgent)}</section>
      <section class="booking-page submissions" id="${prefix}-panel-1" role="tabpanel" aria-labelledby="${prefix}-tab-1">${requestList(urgent)}</section>
    </div></div>
  </div>`
}

export function requestList(urgent:boolean){
  const jobs=db.jobs.filter(j=>j.owner===db.session&&!j.providerId&&!!j.urgent===urgent&&!expired(j))
  if(urgent)jobs.sort((a,b)=>Number(archived(a))-Number(archived(b))||(b.postedAt||0)-(a.postedAt||0))
  return `<div class="stack inset request-list">
    ${jobs.some(j=>j.id===ui.posted)?`<div class="success sent row"><strong class="line" role="status">${icon('CircleCheck',18)} ${urgent?'Priority request saved':'Job posted'}</strong>${solo?button('swap','Open worker screen','link'):''}</div>`:''}
    ${jobs.map(j=>jobCard(j,false)).join('')||
    empty(urgent?'Your emergency posts and worker quotes will appear here.':'Your job requests and provider quotes will appear here.')+
    button('new-request',urgent?'Post an emergency':'Post a request',urgent?'primary red':'primary yellow')}</div>`
}

export function postForm(urgent:boolean){
  return `<form id="post" class="inset">${urgent?`<div class="warning">${icon('Siren',20)}<div><h3>Needs fixing right now?</h3><p>This won’t contact emergency services.</p></div></div>`:paired?'<p>This job will be shared with your paired provider.</p>':'<p>Describe the work and compare provider quotes in My requests.</p>'}
  ${urgent&&(paired||sharedWork)?button('sample-issue','Fill sample emergency','mediaBtn center wide'):''}
  <div><strong>Service type</strong>${categoryRow(true)}</div>
  ${urgent?'':field('title','Job title','e.g. Fix leaking bathroom tap','text','maxlength="80"')}
  ${descriptionFields(urgent)}
  ${urgent?`<section class="stack expiry">${field('expiry','Remove unaccepted post after (minutes)','','number','value="60" min="1" max="60" step="1" inputmode="numeric"')}<small>Choose 1–60 minutes. Accepted jobs stay in My emergencies.</small></section>`:scheduleFields()}
  ${addressField(urgent)}
  ${urgent&&sharedWork?'<small>Your number stays on this device. Pilot workers can see request attachments. Use sample data only.</small>':''}
  ${urgent&&(sharedWork||!inCloud())?field('phone','Contact number','+91 98765 43210','tel',`maxlength="20" value="${esc(current().phone||'')}"`):''}
  ${cancelInfo}${submit(urgent?icon('Siren')+' Send emergency request':'Post job',urgent?'red':'')}</form>`
}

function themeSwitch(){
  const dark=document.documentElement.dataset.theme==='dark'
  return button('theme','<strong>Dark mode</strong><span class="slider"><span></span></span>','card row wide','Dark mode','role="switch" aria-checked="'+dark+'"')
}
function performancePage(){
  const jobs=db.jobs.filter(j=>j.assigned===db.session&&j.completed&&!j.cancelled&&j.owner!=='sample')
    .sort((a,b)=>(b.completedAt||0)-(a.completedAt||0))
  const reviews=jobs.filter(j=>j.review)
  const average=reviews.length?(reviews.reduce((n,j)=>n+j.review!.rating,0)/reviews.length).toFixed(1):'—'
  return header('My performance','back')+`<div class="inset stack">
    <section class="dark performance"><small>Overall rating</small><h1>${icon('Star',24,'gold fill')} ${average} <small>/ 5</small></h1>
    <p>${reviews.length} ${reviews.length===1?'rating':'ratings'} · ${jobs.length} completed ${jobs.length===1?'job':'jobs'}</p></section>
    <h2>Customer reviews</h2>
    ${reviews.map(j=>`<article class="card stack"><div class="row"><strong>${esc(j.title)}</strong><span class="line">${icon('Star',17,'gold fill')} ${j.review!.rating}/5</span></div>
      <small>${bookingRef(j.id)} · ${esc(/^\d{4}-\d\d-\d\d$/.test(j.completed!)?displayDate(j.completed!):j.completed!)}</small>
      ${j.review!.comment?`<p>${esc(j.review!.comment)}</p>`:''}
      ${j.review!.photo?mediaTag(j.review!.photo,true):''}</article>`).join('')||empty('Ratings from completed jobs will appear here.')}
    </div>`
}
function bookingAddress(){
  const u=current()
  const place=activePlace(u)
  return `<div class="fixed-place"><span class="line">${icon('MapPin',18)} <strong>${esc(place?.nickname||'Service address')}</strong></span>
    <input name="address" readonly aria-label="Selected address" value="${esc(u.address||'')}" hidden>
    <p>${esc(u.address||'Choose a saved address to book this worker.')}</p>
    <small>${esc(u.city)} · Selected on Home</small></div>`
}
function profile(){
  const u=current()
  const links=[['favorites','Heart','Favourite workers'],['transactions','Receipt','Transactions'],['privacy','ShieldCheck','Privacy policy'],['terms','FileText','Terms & conditions']]
  if(ui.page==='profile'){
    const worker=u.role==='provider'
    const identity=portrait()+`<span class="profile-name"><strong>${esc(u.name)}</strong><small>${worker?'Service provider':'Customer'}</small></span>`
    const edit='<span class="line badge">'+icon('Pencil',15)+' Edit</span>'
    const menu=(worker?button('page:performance',icon('Star')+'<span>My performance</span>'+icon('ChevronRight',17)):'')+links.slice(worker?2:0).map(([id,s,label])=>button('page:'+id,icon(s)+`<span>${label}</span>${id==='favorites'?u.favorites.length:''}`+icon('ChevronRight',17))).join('')
    const temporary=inCloud()&&!sharedWork
    return header('My profile')+`<div class="stack inset">
      ${button('modal:edit',identity+edit,'card line profile-link','Edit profile','aria-haspopup="dialog"')}
      ${themeSwitch()}<div class="card menu">${button('modal:manage-places',icon('MapPin')+'<span>Saved addresses</span>'+savedPlaces(u).length+icon('ChevronRight',17))}${menu}</div>
      ${!otpEnabled&&!paired?testOptions():''}
      ${button('logout',icon('LogOut',18)+(worker&&temporary?' Disconnect':' Log out'),'primary wide outline')}
      ${temporary?'':button('modal:remove',icon('Trash2',17)+' Delete account','line danger center')}</div>`
  }
  const title=links.find(([id])=>id===ui.page)![2]
  let content=''
  if(ui.page==='favorites')content=providers.filter(p=>u.favorites.includes(p.id)).map(p=>button('provider:'+p.id,workerAvatar(p.name,p.portrait,p.id)+`<span><strong>${esc(p.name)}</strong><small>${p.job}</small></span>`+icon('ChevronRight'),'card line who')).join('')||empty('Tap the heart on a provider profile to save them here.')
  if(ui.page==='transactions')content=u.id==='customer'?transactions.map(t=>`<div class="row card"><span><strong>${t.title}</strong><small>${t.date} · ${t.method}</small></span><strong>−${formatPrice(t.amount)}</strong></div>`).join(''):empty('No transactions yet. Payments are disabled in this demo.')
  if(ui.page==='privacy')content='<p>HelpAura stores demo profiles, messages, bookings and requests on this device. Local provider profiles can view job details and the service address. Use fictional information only.</p><p>You can remove your local profile from this device. Clearing app storage removes all profiles.</p>'
  if(ui.page==='privacy'&&paired)content='<p>Jobs, attachments and messages are shared with the paired device. Logging out ends this temporary demo on both devices.</p>'
  if(ui.page==='privacy'&&sharedWork)content='<p>Use test data only. Pilot workers can see open requests and attachments. Addresses and chat are shared with the accepted worker. Customers can see provider names, cities, descriptions, services, rates and working hours. Shared profile photos are visible to customers. Identity and training documents stay on this device. Removing this login clears both local profiles and documents on this device. Shared records and other devices are unaffected.</p>'
  else if(ui.page==='privacy'&&inCloud())content='<p>Test jobs and text messages are saved in Supabase. Only use sample details. Profile edits stay on this device during the session. Test access expires after seven days. The database owner controls removal of test records.</p>'
  if(ui.page==='privacy')content+='<p>Location is optional. Address lookup uses Android’s geocoder in the preview APK and shares coordinates with Photon in other builds. Place searches go to Photon. Saved pins are rounded to an approximate area to sort nearby results. Google Maps receives the destination when you open directions. OpenStreetMap provides map tiles. During a journey, OSRM receives the worker and work site coordinates for driving directions. The customer receives distance and estimated time. Map data © OpenStreetMap contributors.</p>'
  if(ui.page==='terms')content='<p>This is a demonstration. Provider listings, reviews and payment history are examples. No real appointments, payments or emergency calls are made.</p><p>Only use test data. Do not rely on this app for urgent assistance.</p>'
  return header(title,'back')+`<div class="stack inset">${content}</div>`
}
function bidder(b:Bid,j:Job){
  const p=providers.find(p=>b.sample?p.name===b.name:p.id===b.provider)
  const local=!sharedWork&&!b.sample?db.users.find(u=>u.role==='provider'&&u.id===b.provider):undefined
  const name=p?.name||local?.name||b.name
  const photo=p?.portrait||(local?.sharePortrait?local.portrait:undefined)
  const hours=p?.hours||(local?.days?.length?local.days.join(', ')+' · '+local.from+'–'+local.to:'')
  const skills=p?.skills.length?p.skills:(local?.trades||[j.category]).map(categoryName)
  const about=p?.description||local?.about
  const city=p?.location||local?.city
  const pricing=p?rateLabel(p.price,p.priceUnit):rateLabel(local?.rate,local?.rateUnit)
  return {name,photo,hours,skills,about,city,pricing,id:p?.id,score:p?rating(p):''}
}
function quoteCard(j:Job,b:Bid,pro:boolean){
  const w=bidder(b,j)
  return `<div class="bid">
    <div class="line bid-person">${workerAvatar(w.name,w.photo,w.id,'small')}
      <div><strong>${esc(w.name)}</strong><small>${b.sample?'Demo quote · ':''}${j.schedule?rateLabel(b.rate,j.schedule.unit)+' · '+billableText(j.schedule):'Flat amount'}</small></div>
      <strong class="push">${formatPrice(b.total)}</strong>
    </div>
    ${j.selectedQuote===b.id?'<span class="badge">Selected</span>':!pro&&canQuote(j)?
      button('choose:'+j.id+':'+b.id,'View '+esc(w.name)+icon('ChevronRight',16),'primary wide yellow','','aria-haspopup="dialog"'):''}
  </div>`
}
function workerPreview(j:Job,b:Bid){
  const w=bidder(b,j)
  return `<form id="choose">
    <div class="preview-body stack">
      <div class="line">${workerAvatar(w.name,w.photo,w.id)}
        <div><h3>${esc(w.name)}</h3>${w.score}${w.city?`<small class="line">${icon('MapPin',14)}${esc(w.city)}</small>`:''}</div>
      </div>
      <div class="chips">${w.skills.map(skill=>`<span>${esc(skill)}</span>`).join('')}</div>
      ${w.about?`<p>${esc(w.about)}</p>`:''}
      ${w.hours?`<span class="line">${icon('CalendarDays',16)} ${esc(w.hours)}</span>`:''}
      <div class="row bid-summary">
        <div><small>Usual rate</small><strong>${w.pricing}</strong></div>
        <div><small>Quoted total</small><strong>${formatPrice(b.total)}</strong></div>
      </div>
      <details><summary>Booking and cancellation details</summary>
        <p>${esc(j.title)}</p>
        ${j.schedule?`<small>${billableText(j.schedule)} × ${rateLabel(b.rate,j.schedule.unit)}</small>`:''}
        <p>Confirming this worker closes the other quotes.</p>${cancelInfo}
      </details>
    </div>
    ${submit('Confirm worker · '+formatPrice(b.total),'yellow')}
  </form>`
}
function quoteList(j:Job,pro:boolean){
  if(j.providerId||j.owner==='sample'||(pro&&j.assigned))return ''
  const list=(j.quotes||[]).filter(b=>j.selectedQuote?j.selectedQuote===b.id:!pro||b.provider===db.session&&!b.sample)
  if(!pro&&j.urgent&&canQuote(j)&&!list.length)return '<div class="bids"><small>Waiting for worker quotes. New quotes will appear here automatically.</small></div>'
  if(!list.length)return canQuote(j)&&!pro?'<small>Waiting for provider quotes</small>':''
  return `<section class="bids"><h3>${pro?'Your quote':(j.urgent&&canQuote(j)?'Open quotes':'Provider quotes')+' ('+list.length+')'}</h3>
    ${list.map(b=>quoteCard(j,b,pro)).join('')}</section>`
}
function workSlide(j:Job,finish:boolean){
  const label=finish?'Slide to finish work':'Slide to start work'
  return `<label class="work-slide ${finish?'finish':''}">
    <span>${label}</span>
    <input type="range" min="0" max="100" step="1" value="0" aria-label="${label}"
      data-work="${finish?'finish_work':'start_work'}" data-id="${esc(j.id)}">
    <b>${icon(finish?'Check':'ArrowRight',22)}</b>
  </label>`
}
function workDuration(j:Job){
  return `<div class="row work-duration">${icon('Timer',18)}
    <span>${j.workEndedAt?'Time worked':'Working time'}</span>
    <strong data-elapsed="${esc(j.id)}">${elapsedWork(j,workNow())}</strong>
  </div>`
}
function customerCode(j:Job){
  return `<section class="arrival-code"><small>Arrival code</small><strong data-code>${esc(j.arrivalCode!)}</strong>
    <p>Share this code in person only after you see the worker at the address.</p></section>`
}
function workPanel(j:Job,pro:boolean){
  if(!j.assigned||j.cancelled)return ''
  if(j.completed){
    if(!j.review)return j.workEndedAt?`<section class="stack job-progress">${workDuration(j)}<strong>Customer confirmed completion</strong>${pro?'':button('rate:'+j.id,icon('Star',17)+' Rate service','primary yellow line')}</section>`:''
    return `<section class="stack job-progress">${workDuration(j)}
      <strong class="line">${icon('Star',18,'gold fill')} ${j.review.rating} / 5 · Customer confirmed</strong>
      ${j.review.comment?`<p>${esc(j.review.comment)}</p>`:''}
      ${j.review.photo?`<img class="attached" alt="Review photo" data-media="${esc(j.review.photo)}">`:''}</section>`
  }
  let content=''
  if(needsReview(j))content=workDuration(j)+(pro?
    '<small>Earnings are pending until the customer confirms the work.</small>':
    button('review:'+j.id,'Confirm work','primary yellow wide'))
  else switch(nextStep(j)){
    case 'depart':
      if(pro)content=`<div class="journey-actions">${button('worker-cancel:'+j.id,'Cancel','primary outline danger')}
        ${button('depart:'+j.id,icon('MapPin',17)+' Start journey','primary yellow','',j.testPaid?'':'disabled')}</div>
        ${j.testPaid?'':'<small>The customer must complete test payment before you can leave.</small>'}`
      break
    case 'arrive':
      content=pro?button('arrive:'+j.id,'I’ve arrived','primary yellow wide'):'<small>Your arrival code will appear here when the worker arrives.</small>'
      break
    case 'verify':
      content=pro?button('verify:'+j.id,icon('ShieldCheck',18)+' Verify arrival','primary yellow wide'):j.arrivalCode?customerCode(j):''
      break
    case 'start_work':
      content=`<strong class="line">${icon('ShieldCheck',18)} Arrival verified</strong>`+(pro?
        '<small>Start the timer when you begin the work.</small>'+workSlide(j,false):
        '<p>The worker is ready to start. The timer will appear here.</p>')
      break
    case 'finish_work':
      content=workDuration(j)+(pro?workSlide(j,true):'')
      break
  }
  return content?`<section class="stack job-progress">${content}</section>`:''
}
function reviewForm(j:Job){
  return `<form id="review-work">
    <div><h3>${esc(j.title)}</h3><small>${esc(providerName(j))} · ${formatPrice(j.budget)}</small></div>
    ${workDuration(j)}
    <fieldset class="review-stars"><legend>Rate the work</legend>
      <div>${[1,2,3,4,5].map(n=>`<label><input type="radio" name="rating" required value="${n}" aria-label="${n} ${n===1?'star':'stars'}">${icon('Star',29)}</label>`).join('')}</div>
    </fieldset>
    <label>Comment (optional)<textarea rows="2" name="comment" maxlength="600" placeholder="How did the work go?"></textarea></label>
    ${inCloud()&&!sharedWork?'':photoInput('Review photo (optional)')}
    <small>The worker has already been credited. You can rate later from this job.</small>
    ${submit('Send rating','yellow')}${button('close','Rate later','link center')}</form>`
}
// A stable display reference for both participants. All operations still use the full ID.
export function bookingRef(id:string){
  let hash=2166136261
  for(const c of id)hash=Math.imul(hash^c.charCodeAt(0),16777619)
  return 'HA-'+String((hash>>>0)%1000000).padStart(6,'0')
}
function statusLabel(job:Job){
  const status=jobStatus(job)
  return `<span class="job-status" data-status="${status}">${status}</span>`
}
function jobTime(j:Job){
  const start=j.schedule?.start
  return start?displayDate(start.slice(0,10))+' · '+start.slice(11):
    j.displayTime?j.date+' · '+j.displayTime:j.date?displayDate(j.date):
    j.postedAt?new Date(j.postedAt).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'}):'Time to be arranged'
}
function jobCard(j:Job,pro:boolean){
  const locked=pro&&!current().online
  const worker=!j.assigned&&!j.providerId?'Awaiting provider':
    pro&&sharedWork?current().name:providerName(j)
  const kind=(j.urgent?'Emergency · ':'')+categoryName(j.category)+(pro&&j.nearbyKm?' · ~'+j.nearbyKm+' km':'')
  const title=j.urgent&&j.title===j.details?j.title.split(/[\n.!?]/)[0].trim().slice(0,72):j.title
  const summary=`<span class="row job-meta"><span class="job-type">${esc(kind)}</span>${statusLabel(j)}</span>
    <strong>${esc(title||kind)}</strong>
    <span class="line">${icon('UserRound',15)} ${esc(worker)}</span>
    <span class="line">${icon('CalendarDays',15)} ${esc(jobTime(j))}</span>
    <span class="job-ref">${bookingRef(j.id)}</span>
    ${icon('ChevronRight',18,'expand-icon')}`
  return `<article class="card job ${j.urgent?'urgent':''} ${locked?'locked':''}" data-job="${esc(j.id)}" ${locked?'inert':''}>
    ${button('open-job',summary,'job-summary','',`aria-haspopup="dialog" aria-controls="job-popup" ${locked?'disabled':''}`)}
    </article>`
}
export function jobDetails(j:Job,pro:boolean){
  const u=current(),owner=db.users.find(a=>a.id===j.owner)
  if(pro&&!u.online)return ''
  const direct=!!j.providerId
  const participant=pro?esc(owner?.name||j.customer||'Customer'):esc(providerName(j))
  const title=pro&&direct&&!sharedWork?'For '+providerName(j):categoryName(j.category)
  const s=j.schedule
  const date=jobTime(j)
  const end=s?`${displayDate(s.end.slice(0,10))} · ${s.end.slice(11)}`:''
  let action=''
  if(!archived(j)){
    if(!pro){if(!j.verifiedAt)action=button('cancel:'+j.id,'Cancel','danger link')}
    else if(canQuote(j)){
      if(!j.quotes?.some(b=>b.provider===u.id&&!b.sample))action=button('bid:'+j.id,'Send quote','primary yellow wide','',u.online?'':'disabled')
    }else if(!j.assigned)action=button('accept:'+j.id,direct?'Accept booking':'Accept job','primary yellow wide','',u.online?'':'disabled')
  }else if(!pro&&j.providerId&&providers.some(p=>p.id===j.providerId))action=button('provider:'+j.providerId,'Book again','link')
  return `<div class="row sheet-head">
    <span class="job-ref">${bookingRef(j.id)}</span>${statusLabel(j)}
    ${circle('close-job','X','Close booking details')}
  </div>
  <div class="stack job-content">
  <div><h2 id="job-title">${esc(j.title)}</h2><small>${participant} · ${esc(title)}</small></div>
  ${j.urgent?`<div class="row"><span class="badge red line">${icon('Siren',13)} Emergency</span>${!j.assigned&&!j.cancelled?`<small data-expiry="${j.expiresAt}"></small>`:''}</div>`:''}
  ${travelPanel(j,pro)}
  ${workPanel(j,pro)}
  ${!pro&&j.urgent?quoteList(j,false):''}
  ${pro?'':receipt(j)}
  ${j.details&&j.details!==j.title?`<p>${esc(j.details)}</p>`:''}
  ${[j.photo,...(j.extraPhotos||[])].map(id=>mediaTag(id,true)).join('')}${mediaTag(j.voice)}
  <div class="info">${j.urgent?'Posted':'Start'} <span>${esc(date)}</span>
  ${s?`End <span>${end}</span>Duration <span>${durationText(s.minutes)} · ${rateLabel(s.rate,s.unit)}</span>`:''}
  Address <span>${esc(j.address)}</span></div>
  ${j.cancelled?`<div class="policy stack"><strong>${esc(j.cancelled.reason)}</strong>Estimated refund ${formatPrice(j.cancelled.refund)} · Deduction ${formatPrice(j.cancelled.deduction)}</div>`:''}
  ${pro||!j.urgent?quoteList(j,pro):''}
  ${j.testPaid?`<small class="wallet-note">${icon('CircleCheck',16)} Test wallet · ${j.cancelled?formatPrice(j.cancelled.refund)+' refunded':formatPrice(j.budget)+(j.completed?' released to worker':' held by HelpAura')}</small>`:''}
  ${canContact(j)?contactButtons(j):''}
  <div class="row border"><strong>${j.assigned&&!j.cancelled?'Agreed price · ':!direct&&!j.assigned&&j.budget?'Budget · ':''}${j.budget?formatPrice(j.budget):j.cancelled?'Cancelled':j.quotes?.length?(pro?'Quote sent':'Awaiting selection'):'Quote pending'}</strong>${action}</div></div>`
}
function ledger(){
  const u=current()
  const entries=db.jobs.filter(j=>j.assigned===u.id&&j.completed&&!j.cancelled)
    .map(j=>({title:j.title,date:/^\d{4}-/.test(j.completed!)?j.completed!:today(new Date(j.completed!)),at:j.completedAt||0,amount:j.budget,rating:j.review?.rating,sample:j.owner==='sample'||(j.owner==='customer'&&!j.postedAt&&!paired)}))
    .sort((a,b)=>b.date.localeCompare(a.date)||b.at-a.at)
  const sum=(list:typeof entries)=>Math.round(list.reduce((n,e)=>n+e.amount,0)*100)/100
  const daily=entries.filter(e=>e.date===today())
  return {entries,total:sum(entries),daily:sum(daily),count:daily.length}
}
function earnings(){
  const {entries,total,daily,count}=ledger()
  const pending=db.jobs.filter(j=>j.assigned===db.session&&needsReview(j)).length
  return header('Earnings','back',button('page:performance','My performance','link push'))+`<div class="inset stack">
    <section class="dark income"><small>Total earnings</small><strong>${formatPrice(total)}</strong>
    ${stats([['Today',formatPrice(daily)],['Jobs today',String(count)],['All jobs',String(entries.length)]])}</section>
    ${pending?button('mine',icon('Clock',17)+pending+' awaiting customer confirmation '+icon('ChevronRight',16),'card line link'):''}
    <h2>Recent earnings</h2>
    ${entries.map(e=>`<article class="row card paid"><span class="pin">${icon('Check',17)}</span><div>${esc(e.title)}
      <small>${displayDate(e.date)}${e.at?' · '+new Date(e.at).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}):''}${e.sample?' · Sample':''}</small>${e.rating?`<small class="line">${icon('Star',14,'gold fill')} ${e.rating}/5 · Confirmed</small>`:''}</div>
      <strong>+${formatPrice(e.amount)}</strong></article>`).join('')||empty('Your first completed job will appear here.')}
    <small>Credited after customer confirmation. No payments are processed in this preview.</small>
  </div>`
}
function offlineNote(){
  return button('online',icon('EyeOff',17)+' Offline · Go online to access jobs','line offline-note')
}
function dashboard(){
  const u=current(),home=ui.page==='home'
  const {daily,count}=ledger()
  const jobs=db.jobs.filter(j=>canAccept(j,u)).sort((a,b)=>Number(b.urgent)-Number(a.urgent)||(a.nearbyKm??Infinity)-(b.nearbyKm??Infinity)||(b.postedAt||0)-(a.postedAt||0))
  const active=db.jobs.filter(j=>j.assigned===u.id&&!archived(j)).length
  const toggle=button('online',`<span><strong>${u.online?'You’re online':'Go online'}</strong>
    <small>${u.online?'Available for new jobs':'Offline · Switch on to work'}</small></span>
    <span class="slider"><span></span></span>`,'row availability','Available for jobs',`role="switch" aria-checked="${u.online}"`)
  return (home?'':header('Job requests','back'))+`<div class="stack ${home?'spaced':'inset'} provider-feed">
    ${home?homeTop():''}${toggle}
    ${home?`<section class="dark work-pay"><div class="row"><div><small>Today’s earnings</small><strong>${formatPrice(daily)}</strong></div>
      ${button('page:earnings','View earnings '+icon('ChevronRight',15),'line')}</div>
      <div class="border row"><span class="line">${icon('CircleCheck',16)} ${count} completed</span>
      ${button('mine',active+' active '+(active===1?'booking':'bookings')+icon('ChevronRight',14),'line')}</div></section>`:''}
    <div class="row"><h2>Nearby requests</h2>${home?button('nearby','See all '+icon('ChevronRight',16),'line link'):`<span class="badge">${jobs.length}</span>`}</div>
    ${(home?jobs.slice(0,4):jobs).map(j=>jobCard(j,true)).join('')||empty('No new requests for your service.')}
  </div>`
}
export function view(){
  if(ui.page==='register')return registration()
  if(ui.page==='intro')return intro()
  if(ui.page==='login')return login()
  if(ui.page==='detail')return detail()
  const pro=current().role==='provider'
  const banner=testBar()
  if(pro){
    const body=ui.page==='home'||ui.page==='requests'?dashboard():ui.page==='bookings'?bookingsPage(true):
      ui.page==='earnings'?earnings():ui.page==='performance'?performancePage():profile()
    return `<main class="worker ${ui.page==='bookings'?'bookings':''}" data-page="${ui.page}">${banner}${body}</main>${nav()}`
  }
  let body:string
  switch(ui.page){
    case 'home':body=home();break
    case 'bookings':return `<main class="bookings">${banner}${bookingsPage()}</main>${nav()}`
    case 'post':return '<main class="bookings">'+banner+requestPager(false)+'</main>'+nav()
    case 'emergency':return '<main class="bookings emergency">'+banner+requestPager(true)+'</main>'+nav()
    default:body=profile()
  }
  return `<main>${banner}${body}</main>${nav()}`
}
export function sheetView(){
  const u=current(), p=selected()
  let title='',body=''
  switch(ui.modal){
    case 'remove':{
      title='Delete account from this device?'
      const explanation=sharedWork?'You’ll be signed out. This removes both local profiles and documents for this login from this device. Your HelpAura account, bookings, messages and attachments stay on the server. You can sign in again. Providers will need to register again here.':paired?'This ends the temporary test and clears the test profiles and files on this device.':
        'This removes your profile, documents, requests and messages from this device.'
      body=`<form id="remove-profile">
        <p>${explanation}</p>
        <label><span>Type <strong>remove</strong> to confirm</span>
          <input name="confirmation" autocomplete="off" autocapitalize="none" spellcheck="false" required>
        </label>
        ${submit('Delete account','red')}
        ${button('close','Keep on this device','primary outline wide','','autofocus')}
      </form>`
      break
    }
    case 'logout':{
      title=inCloud()&&!sharedWork?'Disconnect from Supabase?':solo?'End this test?':paired?'Disconnect both devices?':'Log out of HelpAura?'
      body=`<div class="stack logout-check">
        <p>${sharedWork?'Your jobs will be here when you sign in again.':inCloud()?'Your test jobs remain in Supabase. Reconnect with your private code to resume.':solo?'The temporary jobs, attachments and messages will be cleared.':paired?'This ends the paired demo on both devices and clears the temporary jobs and messages.':'You’ll need to sign in again to access your profile and jobs.'}</p>
        ${button('confirm-logout',icon('LogOut',18)+(solo?' End test':paired?' Disconnect':' Log out'),'primary red wide')}
        ${button('close',solo?'Continue test':paired?'Stay connected':'Stay signed in','primary outline wide','','autofocus')}
      </div>`
      break
    }
    case 'cloud':{
      const settings=cloudSettings()
      const role=current()?.role||ui.role
      title='Supabase test'
      body=`<form id="cloud-login" autocomplete="off">
        <div><span class="badge">${role==='customer'?'Customer':'Worker'}</span></div>
        <p>Enter your private ${role==='customer'?'customer':'worker'} code. Both phones can use different networks. Keep the worker app open to receive alerts.</p>
        <details class="cloud-project"><summary>Project settings</summary>
        ${field('origin','Project URL','https://project.supabase.co','url',`value="${esc(settings.origin)}" autocapitalize="none"`)}
        ${field('publicKey','Publishable key','sb_publishable_…','text',`value="${esc(settings.key)}" autocapitalize="none" spellcheck="false"`)}
        </details>
        ${field('access',role==='customer'?'Customer code':'Worker code','Paste your private code','password','autocomplete="off" autocapitalize="none" spellcheck="false"')}
        <small>Use fictional details. Jobs and text messages sync with your tester. Never enter a secret key or database password.</small>
        ${submit('Connect','yellow')}
      </form>`
      break
    }
    case 'manual-pair':case 'pair':{
      const customer=ui.role==='customer'
      title='Pair two devices'
      if(wifiAvailable&&ui.modal==='pair'){
        body=`<div id="pairing" class="stack" data-mode="wifi">
          <div class="line"><span class="badge">${customer?'Customer':'Worker'}</span> Same Wi-Fi</div>
          <p>${customer?'Create a private invite. On the other phone, choose I provide a service → Pair two devices and enter this code.':'Ask the customer to choose I need a service → Pair two devices → Create invite. Paste their code below.'}</p>
          <section class="stack" hidden><label>Private invite<textarea name="outgoing" readonly rows="2"></textarea></label>
          <button class="copy mediaBtn">Copy code</button></section>
          <label ${customer?'hidden':''}>Customer’s code<textarea rows="2" name="incoming" maxlength="40" placeholder="Paste invite here" autocapitalize="off" spellcheck="false"></textarea></label>
          <small role="status">Invite valid for 3 minutes. Only pair with a trusted tester. New jobs, attachments and messages are shared until disconnect.</small>
          <button class="primary yellow">${customer?'Create invite':'Connect to customer'}</button>
          ${button('modal:manual-pair','Use manual pairing instead','link center')}
        </div>`
        break
      }
      body=`<div id="pairing" class="stack">
        <p>On the same Wi-Fi, choose Customer on one device and Provider on the other. Tap Pair two devices on both.</p>
        <p>Use test details only. This temporary session shares new jobs, attachments and messages directly with your partner. Disconnecting clears the session.</p>
        <section class="stack" hidden>
          <label>${customer?'Your invite':'Your reply'}<textarea name="outgoing" rows="2" readonly></textarea></label>
          <button class="copy mediaBtn">Copy code</button>
        </section>
        <label ${customer?'hidden':''}>${customer?'Provider’s reply':'Customer’s invite'}<textarea rows="2" maxlength="12000" name="incoming" placeholder="Paste code here"></textarea></label>
        <small role="status">${customer?'Create an invite to share privately with your provider.':'Ask the customer for their invite code.'} Codes expire in 3 minutes.</small>
        <button class="primary yellow">${customer?'Create invite':'Create reply'}</button>
      </div>`
      break
    }
    case 'location':case 'manage-places':{
      const manage=ui.modal==='manage-places'
      title=manage?'Saved addresses':'Choose an address'
      const places=savedPlaces(u)
      body=`<div class="saved-places">${places.map((place,i)=>{
        const active=place.address===u.address&&place.city===u.city
        return `<div class="row place">
          ${button('pick-address:'+i,icon('MapPin',18)+`<span><strong>${esc(place.nickname||place.address)}</strong><small>${esc(place.nickname?place.address+' · '+place.city:place.city)}</small></span>`+(active?icon('Check',17):''),'line','','aria-pressed="'+active+'"')}
          ${manage?button('forget-address:'+i,icon('Trash2',16),'round','Remove saved address '+(i+1)):''}
        </div>`
      }).join('')||empty('No saved addresses yet.')}</div>`
      body+=manage?`<form id="set-location"><h3>Add an address</h3>
        ${field('nickname','Nickname','Home, Work or another name','text','maxlength="32"')}
        ${pinAction(true)}${geoAction()}${cityInput()}
        ${field('address','Address','House / flat, street, area','text','maxlength="200"')}
        ${submit('Save and use address','yellow')}</form>`:
        button('modal:manage-places',icon('Plus',17)+(places.length?' Manage addresses':' Add an address'),'primary yellow line wide')
      break
    }
    case 'notice-info':{
      const n=u.notices.find(n=>n.id===ui.target)
      title=esc(n?.title||'Notification')
      body=`<p>${esc(n?.body||'')}</p><small>${esc(n?.time||'')}</small><p>This item is no longer available.</p>${button('modal:alerts','All notifications','link')}`
      break
    }
    case 'alerts':
      title='Notifications'
      body=u.notices.map((n,i)=>`<button type="button" class="notice" data-act="notice:${i}"><div class="row"><strong>${esc(n.title)}</strong><small>${esc(n.time)}</small></div><span class="row"><span>${esc(n.body)}</span>${icon('ChevronRight',16)}</span></button>`).join('')||empty('You’re all caught up.')
      break
    case 'categories':title='Other categories';body=extras();break
    case 'edit':title='Edit profile';body=editProfile();break
    case 'thread':{
      const j=getJob()!
      title=esc(j.owner===db.session?providerName(j):db.users.find(a=>a.id===j.owner)?.name||j.customer||'Customer')
      body=thread(j)
      break
    }
    case 'book':
      title=(p.price?'Book ':'Make an offer to ')+esc(p.name)
      body=`<form id="book">${p.trades&&p.trades.length>1?`<label>Service<select name="service">${p.trades.map(t=>`<option value="${esc(t)}" ${t===(ui.category||p.category)?'selected':''}>${esc(categoryName(t))}</option>`).join('')}</select></label>`:''}${scheduleFields(p)}${descriptionFields(false,true)}${bookingAddress()}
      ${cancelInfo}<small>${inCloud()||solo?'Chat and voice notes open after acceptance.':'Demo only. The provider must accept before you can call or send voice messages.'}</small>${submit(p.price?'Confirm booking':'Send offer','yellow')}</form>`
      break
    case 'chat':{
      const active=db.jobs.find(j=>j.providerId===p.id&&j.owner===u.id&&canContact(j))
      if(active){ui.target=active.id;ui.modal='thread';return sheetView()}
      title=esc(p.name)
      body=`<small>Demo chat · Calls and voice messages unlock after acceptance.</small><div class="messages"><span>Hi! I’m ${esc(p.name.split(' ')[0])}. How can I help you today?</span>
      ${(u.chats[p.id]||[]).map(m=>`<span class="${m.mine?'mine':''}">${esc(m.text)}</span>`).join('')}</div>
      <form id="chat"><div class="line"><input name="message" placeholder="Message" aria-label="Message" required maxlength="600" autocomplete="off"><button aria-label="Send message" class="round yellow">${icon('Send',18)}</button></div><div class="error" role="alert"></div></form>`
      break
    }
    case 'bid':{
      const j=getJob()!
      title='Send a quote'
      body=`<form id="bid"><h3>${esc(j.title)}</h3>
        ${field('rate',j.schedule?'Your '+rateUnits[j.schedule.unit||'hour'].toLowerCase()+' rate (₹)':'Total price (₹)','Enter your price','number','min="0.01" max="9999999" step="0.01" inputmode="decimal"')}
        <output class="quote">${j.schedule?billableText(j.schedule)+' · ':''}Enter your price to see the total.</output>
        <small>The customer can select one provider. You’ll see the job in My jobs if chosen.</small>
        ${submit('Send quote','yellow')}</form>`
      break
    }
    case 'choose':{
      const j=getJob()!,b=j.quotes!.find(b=>b.id===ui.bid)!
      title='Worker profile'
      body=workerPreview(j,b)
      break
    }
    case 'payment':{
      const j=getJob()!
      title='Test payment'
      body=`<form id="test-payment"><h3>${esc(j.title)}</h3>
        <small>${bookingRef(j.id)} · ${esc(providerName(j))}</small>
        <div class="test-balance"><small>Amount to pay</small><strong>${formatPrice(j.budget)}</strong><span>Simulation only. No money will be charged.</span></div>
        <p>HelpAura holds your test payment in the company wallet. The worker can then start the journey. Confirm the finished work to release the amount to the worker.</p>
        ${submit('Confirm test payment','yellow')}${button('close','Go back','link center')}</form>`
      break
    }
    case 'depart':
      title='Start your journey?'
      body=`<form id="start-journey"><h3>${esc(getJob()!.title)}</h3>
        <p>Are you sure you’re ready to leave? You cannot cancel once you start the journey. The customer will see you’re on the way.</p>
        <small>When the customer pins the site, GPS uses OpenStreetMap and OSRM for directions. The customer sees only distance and ETA. Keep HelpAura open while travelling. Tracking stops at arrival or cancellation.</small>
        ${submit('Yes, start journey','yellow')}${button('close','Go back','link center')}</form>`
      break
    case 'worker-cancel':
      title='Cancel this job?'
      body=`<form id="worker-cancel"><h3>${esc(getJob()!.title)}</h3>
        <p>Are you sure? This ends the booking for both of you. The customer receives a full refund and you earn nothing for this job.</p>
        <label>Reason (optional)<textarea name="reason" rows="2" maxlength="240" placeholder="Let the customer know why"></textarea></label>
        ${submit('Yes, cancel job','red')}${button('close','Keep job','link center')}</form>`
      break
    case 'arrival':
      title='Your worker has arrived'
      body=`<div class="stack"><h3>${esc(getJob()!.title)}</h3><p>${esc(providerName(getJob()!))}</p>
        ${customerCode(getJob()!)}${button('close','Got it','primary yellow')}${solo?button('swap','Switch to worker','link center'):''}</div>`
      break
    case 'verify':
      title='Verify arrival'
      body=`<form id="verify-arrival"><h3>${esc(getJob()!.title)}</h3>
        <p>Ask the customer for the code in their HelpAura booking. The timer starts only when you slide to begin work.</p>
        ${field('arrival','Four-digit code','0000','text','pattern="[0-9]{4}" maxlength="4" autocomplete="off" inputmode="numeric"')}
        ${submit('Verify code','yellow')}${button('close','Enter later','link center')}${solo?button('swap','Switch to customer for code','link center'):''}</form>`
      break
    case 'review':
      title='Is the work complete?'
      body=`<form id="confirm-work"><h3>${esc(getJob()!.title)}</h3>
        ${workDuration(getJob()!)}
        <p>Confirm only when the work is finished. This credits ${formatPrice(getJob()!.budget)} to the worker’s test earnings.</p>
        ${submit('Confirm completion','yellow')}${button('close','Not finished yet','link center')}</form>`
      break
    case 'rating':
      title='How was the work?'
      body=reviewForm(getJob()!)
      break
    case 'cancel':
      title=getJob()?.providerId?'Cancel booking?':'Cancel request?'
      body=cancellation(getJob()!)
      break
  }
  return `<div class="row sheet-head"><h2 id="sheet-title">${title}</h2>${circle('close','X','Close')}</div>${body}`
}

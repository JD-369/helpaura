import { categories, providers, locations, transactions, getInitials, formatPrice, type Provider } from './data.ts'
import { icons } from './icons.ts'
import { current, db, displayDate, today, jobStatus, type Role, type Job } from './model.ts'

export const ui = {
  page:db.session && current()?'home':'intro', step:0, role:'customer' as Role, signup:false,
  provider:'p1', origin:'home', past:false, offer:0, category:'', query:'', modal:'', target:'',
  posted:'', trade:'plumber', dashboardTab:'nearby', offset:0, horizontal:0
}
export const selected=()=>providers.find(p=>p.id===ui.provider)!
export const esc=(v:string)=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const icon=(name:string,size=20,cls='')=>`<svg aria-hidden="true" class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">${icons[name]}</svg>`
const button=(action:string,content:string,cls='',label='',attr='')=>`<button type="button" data-act="${action}" class="${cls}" ${label?`aria-label="${label}"`:''} ${attr}>${content}</button>`
const circle=(action:string,name:string,label:string)=>button(action,icon(name),'round',label)
const header=(title:string,back='',right='')=>`<header>${back?circle(back,'ArrowLeft','Go back'):''}<h1>${title}</h1>${right}</header>`
const avatar=(name:string,cls='')=>`<span class="avatar tone${name.length%3} ${cls}">${esc(getInitials(name))}</span>`
const rating=(p:Provider)=>`<span class="line">${icon('Star',16,'gold fill')} ${p.rating.toFixed(1)} <span class="muted">/5</span></span>`
const verified=(p:Provider)=>p.verified?`<span aria-label="Verified">${icon('BadgeCheck',17,'gold')}</span>`:''
const price=(p:Provider)=>`<strong>${formatPrice(p.price)}</strong><span class="muted">/${p.priceUnit}</span>`
const empty=(text:string)=>`<p class="empty">${text}</p>`
const field=(name:string,title:string,hint='',type='text',more='',required=true)=>`<label>${title}<input name="${name}" type="${type}" placeholder="${hint}" ${required?'required':''} ${more}></label>`
const submit=(label:string,cls='')=>`<div class="error" role="alert"></div><button class="primary ${cls}" type="submit">${label}</button>`
const tabs=[['home','House','Home'],['bookings','CalendarDays','Bookings'],['post','CirclePlus','Post'],['emergency','Siren','Emergency'],['profile','UserRound','Profile']]
const nav=()=>`<nav aria-label="Main">${tabs.map(([id,symbol,text])=>button('tab:'+id,`<span>${icon(symbol,19)}</span>${text}`,(ui.page===id||(['favorites','transactions','privacy','terms','delete'].includes(ui.page)&&id==='profile')?'active ':'')+(id==='emergency'?'danger':''))).join('')}</nav>`
const introSlides=[
  ['Every service, one app','Plumbers, electricians, drivers, cleaners and more — verified and ready near you.'],
  ['Book in a few taps','Compare ratings and prices, chat with providers, and book the right person instantly.'],
  ['Help in an emergency','Burst pipe at midnight? Try a priority request for urgent home repairs.']
]
function intro(){
  const [title,copy]=introSlides[ui.step]
  return `<main class="intro"><div class="hero" role="img" aria-label="HepAura service professionals"><strong>Hep<b>Aura</b></strong></div>
  <section><div class="dots">${introSlides.map((_,i)=>button('step:'+i,'',ui.step===i?'on':'','Step '+(i+1))).join('')}</div>
  <div><h1>${title}</h1><p>${copy}</p></div>
  ${ui.step<2?`<div class="row end">${button('step:2','Skip','skip')}${button('step:'+(ui.step+1),'Next '+icon('ArrowRight',17),'primary yellow pill')}</div>`:
  `<div class="stack end">${button('role:customer',icon('Search')+'<span>I need a service<small>Continue as customer</small></span>'+icon('ArrowRight'),'role yellow')}
  ${button('role:provider',icon('BriefcaseBusiness',20,'gold')+'<span>I provide a service<small>Continue as service provider</small></span>'+icon('ArrowRight'),'role')}</div>`}</section></main>`
}
function login(){
  const pro=ui.role==='provider', create=ui.signup
  return `<main class="login">${button('back',icon('ArrowLeft',16)+' Change role','line muted')}
  <div class="badge">${pro?'Service provider':'Customer'}</div><h1>${create?'Create account':'Welcome back'}</h1>
  <p>${pro?'Manage your jobs, requests and earnings.':'Find and book trusted help near you.'}</p>
  <form id="auth">${create?field('name','Full name','Your name','text','maxlength="60" autocomplete="name"'):''}
  ${create&&pro?`<label>Service you provide<select name="trade">${categories.map(c=>`<option value="${c.id}">${c.label}</option>`).join('')}</select></label>`:''}
  ${field('contact','Phone or email','+91 98765 43210','text','autocomplete="username" maxlength="100" autocapitalize="none"')}
  ${field('password','Password',create?'At least 8 characters':'••••••••','password',`autocomplete="${create?'new':'current'}-password" maxlength="128"`)}
  ${submit(create?'Sign up':'Log in')}</form>
  <div class="center">${create?'Already have an account?':'New to HepAura?'} ${button('toggle-auth',create?'Log in':'Create account','link')}</div>
  ${button('demo','Try the '+(pro?'provider':'customer')+' demo','primary outline wide')}
  <p class="note">Local demo only. Use sample details and a unique test password. Data stays on this device.</p></main>`
}
function card(p:Provider){
  return button('provider:'+p.id,`<span class="row top">${avatar(p.name)}<span class="badge ${p.available?'':'grey'}">${p.available?'Available':'Busy'}</span></span>
  <span><strong class="line">${p.name} ${verified(p)}</strong><small>${p.job}</small></span>
  <span class="line tiny muted">${icon('MapPin',14)} ${p.location} · ${p.distanceKm} km</span>
  <span class="row border">${rating(p)} <span>${price(p)}</span></span>`,'provider card')
}
export function results(){
  const u=current(), filtered=providers.filter(p=>u.city===locations[0] && (!ui.category||p.category===ui.category) &&
    [p.name,p.job,p.location,...p.skills].join(' ').toLowerCase().includes(ui.query.trim().toLowerCase()))
  const title=categories.find(c=>c.id===ui.category)?.label
  return `<div class="row"><h2>${title?title+' services':'Top providers near you'}</h2>${ui.category||ui.query?button('clear','Clear','muted'):''}</div>
  ${filtered.length?`<div class="rail">${filtered.map(card).join('')}</div>`:empty(u.city!==locations[0]?'Sample providers are available in Kochi. Change your location or post a job.':'No matches. Try another search or post a job.')}`
}
const categoryRow=(form=false)=>`<div class="categories">${categories.map(c=>{
  const active=(form?ui.trade:ui.category)===c.id
  return button((form?'trade:':'category:')+c.id,`<span>${icon(c.icon[0].toUpperCase()+c.icon.slice(1),21)}</span>${c.label}`,active?'chosen':'','',`aria-pressed="${active}"`)
}).join('')}</div>`
function home(){
  const u=current()
  return `<div class="stack spaced"><div class="row">
  ${button('modal:location',`<span class="pin">${icon('MapPin',17)}</span><span><small>Your location</small><strong class="line">${u.city} ${icon('ChevronDown',14)}</strong></span>`,'location')}
  ${button('modal:alerts',icon('Bell')+(u.unread?'<i></i>':''),'round','Notifications, '+u.unread+' new')}</div>
  <section class="offer offer${ui.offer}"><div><span class="badge yellow">${ui.offer?'New':'Limited offer'}</span><h2>${ui.offer?'Deep cleaning from ₹599':'20% off plumbing'}</h2>
  <p>${ui.offer?'Eco-friendly supplies included':'On your first booking this week'}</p></div>
  <div class="dots">${[0,1].map(i=>button('offer:'+i,'',ui.offer===i?'on':'','Show offer '+(i+1))).join('')}</div></section>
  <label class="search">${icon('Search',20)}<input type="search" aria-label="Search service providers" placeholder="Search plumber, electrician, driver..." value="${esc(ui.query)}"></label>
  <section id="results">${results()}</section><section><h2>Popular categories</h2>${categoryRow()}</section></div>`
}
const stats=(entries:string[][])=>`<div class="stats border">${entries.map(([a,b])=>`<div><small>${a}</small><strong>${b}</strong></div>`).join('')}</div>`
function detail(){
  const p=selected(), fav=current().favorites.includes(p.id)
  return `<main>${header('Provider profile','back',button('favorite',icon('Heart',20,fav?'fill danger':''),'round',fav?'Remove from favourites':'Add to favourites',`aria-pressed="${fav}"`))}
  <div class="stack spaced inset"><section class="dark profileHero">${avatar(p.name,'large')}<h2 class="line">${p.name} ${verified(p)}</h2>
  <p>${p.job}</p><p class="line">${icon('MapPin',15)} ${p.location} · ${p.distanceKm} km away</p>
  ${stats([['Rating',p.rating+'/5'],['Experience',p.experienceYears+' yrs'],['Jobs done',p.jobsDone+'+']])}</section>
  <section><h3>About the work</h3><p>${p.description}</p><div class="chips">${p.skills.map(s=>`<span>${s}</span>`).join('')}</div></section>
  <div class="card row"><div><small>Starting price</small>${price(p)}</div>${button('modal:chat',icon('MessageCircle',17)+' Chat','outline pill line')}</div>
  <section class="stack"><div class="row"><h3>Ratings &amp; reviews</h3><span class="line">${rating(p)} (${p.reviewCount})</span></div>
  ${p.reviews.map(r=>`<article class="card"><div class="row"><strong>${r.author}</strong><small>${r.date}</small></div><div class="line stars">${[1,2,3,4,5].map(n=>icon('Star',14,n<=r.rating?'gold fill':'muted')).join('')}</div><p>${r.text}</p></article>`).join('')}</section></div></main>
  <footer class="row"><div><small>Total from</small><h2>${formatPrice(p.price)}</h2></div>${button('modal:book',icon('CalendarCheck',18)+(p.available?' Book '+p.name.split(' ')[0]:'Currently busy'),'primary yellow','',p.available?'':'disabled')}</footer>`
}
function bookingsPage(){
  const u=current()
  const list=u.bookings.filter(b=>['completed','cancelled'].includes(b.status)===ui.past)
  const jobs=db.jobs.filter(j=>j.owner===u.id && !!j.completed===ui.past)
  return header('My bookings')+`<div class="stack inset">
  <div class="segments">${button('current','Current',!ui.past?'chosen':'')}${button('past','Previous',ui.past?'chosen':'')}</div>
  ${jobs.map(j=>jobCard(j,false)).join('')}
  ${list.map(b=>{
    const p=providers.find(v=>v.id===b.providerId)!
    const status={upcoming:'Upcoming','in-progress':'In progress',completed:'Completed',cancelled:'Cancelled'}[b.status]
    return `<article class="card stack"><div class="row top"><div><h3>${esc(b.service)}</h3><small>${p.name} · ${p.job}</small></div><span class="badge ${ui.past?'grey':''}">${status}</span></div>
    <div class="info">Date <span>${b.date}</span>Time <span>${b.time}</span>Address <span>${esc(b.address)}</span></div>
    <div class="row border"><strong>${formatPrice(b.amount)}</strong>${b.status==='upcoming'?button('cancel:'+b.id,'Cancel','danger link'):b.status==='completed'?button('provider:'+p.id,'Book again','link'):''}</div></article>`
  }).join('')||(!jobs.length?empty('No bookings here yet.'):'')}</div>`
}
function post(urgent:boolean){
  const title=header(urgent?'Emergency service':'Post a service need')
  if(ui.posted) return title+`<div class="success">${icon('CircleCheck',56,'gold')}<h2>${urgent?'Priority request saved':'Job posted'}</h2>
  <p>Saved to the local provider dashboard. No external provider has been contacted.</p>${button('tab:bookings','View my bookings','primary wide')}${button('again','Post another','link')}</div>`
  return title+`<form id="post" class="inset">${urgent?`<div class="warning">${icon('Siren',28)}<h3>Needs fixing right now?</h3><p>Demo only. This request stays on this device. It won’t alert providers or emergency services.</p></div>`:'<p>Describe the job for nearby providers. This demo shares it only with local provider profiles.</p>'}
  <div><strong>Service type</strong>${categoryRow(true)}</div>
  ${urgent?'':field('title','Job title','e.g. Fix leaking bathroom tap','text','maxlength="80"')}
  <label>${urgent?'What happened?':'Details'}<textarea name="details" rows="3" required maxlength="600" placeholder="${urgent?'e.g. A pipe burst under the kitchen sink':'Describe the problem, size of work, materials needed…'}"></textarea></label>
  ${urgent?'':`<div class="pair">${field('date','Preferred date','','date',`min="${today()}"`)}${field('budget','Budget (₹)','500','number','min="0" max="9999999" inputmode="numeric"',false)}</div>`}
  ${field('address',urgent?'Exact address':'Address','House / flat, street, area','text','maxlength="200"')}
  ${urgent?field('phone','Contact number','+91 98765 43210','tel','maxlength="20"'):''}
  ${submit(urgent?icon('Siren')+' Send emergency request':'Post job',urgent?'red':'')}</form>`
}

function profile(){
  const u=current()
  const links=[['favorites','Heart','Favourite workers'],['transactions','Receipt','Transactions'],['privacy','ShieldCheck','Privacy policy'],['terms','FileText','Terms & conditions']]
  if(ui.page==='profile')return header('My profile')+`<div class="stack inset">
  <div class="card line who">${avatar(u.name)}<div><h2>${esc(u.name)}</h2><p>${esc(u.contact)}</p></div></div>
  <div class="card menu">${links.map(([id,s,label])=>button('page:'+id,icon(s)+`<span>${label}</span>${id==='favorites'?u.favorites.length:''}`+icon('ChevronRight',17))).join('')}</div>
  ${button('logout',icon('LogOut',18)+' Log out','primary wide outline')}${button('page:delete',icon('Trash2',17)+' Delete account','line danger center')}</div>`
  if(ui.page==='delete')return header('Delete account','back')+`<div class="inset stack"><h2>This cannot be undone</h2><p>This removes your local profile, messages and activity. Sample data resets when you reopen a demo profile.</p>${button('erase','Delete my account','primary red')}${button('back','Keep my account','link center')}</div>`
  const title=links.find(([id])=>id===ui.page)![2]
  let content=''
  if(ui.page==='favorites')content=providers.filter(p=>u.favorites.includes(p.id)).map(p=>button('provider:'+p.id,avatar(p.name)+`<span><strong>${p.name}</strong><small>${p.job}</small></span>`+icon('ChevronRight'),'card line who')).join('')||empty('Tap the heart on a provider profile to save them here.')
  if(ui.page==='transactions')content=u.id==='customer'?transactions.map(t=>`<div class="row card"><span><strong>${t.title}</strong><small>${t.date} · ${t.method}</small></span><strong>−${formatPrice(t.amount)}</strong></div>`).join(''):empty('No transactions yet. Payments are disabled in this demo.')
  if(ui.page==='privacy')content='<p>HepAura stores demo profiles, messages, bookings and requests on this device. Local provider profiles can view posted jobs and contact details. Use fictional information only.</p><p>Use Delete account to remove your local profile. Clearing app storage removes all profiles.</p>'
  if(ui.page==='terms')content='<p>This is an offline demonstration. Provider listings, reviews and payment history are examples. No real appointments, payments or emergency calls are made.</p><p>Only use test data. Do not rely on this app for urgent assistance.</p>'
  return header(title,'back')+`<div class="stack inset">${content}</div>`
}
function jobCard(j:Job,pro:boolean){
  const u=current(), owner=db.users.find(a=>a.id===j.owner), agent=db.users.find(a=>a.id===j.assigned)
  const action=pro?(j.completed?'':j.assigned?button('complete:'+j.id,'Mark complete','primary wide'):button('accept:'+j.id,'Accept job','primary yellow wide','',u.online?'':'disabled')):(!j.assigned?button('withdraw:'+j.id,'Withdraw request','danger link'):'')
  return `<article class="card stack ${j.urgent?'urgent':''}"><div class="row top"><div><h3>${esc(j.title)}</h3>
  <small>${pro?esc(owner?.name||j.customer||'Customer'):esc(agent?.name||'Service request')} · ${categories.find(c=>c.id===j.category)?.label}</small></div>
  ${j.urgent?`<span class="badge red line">${icon('Siren',13)} Emergency</span>`:''}</div>
  ${j.details&&j.title!==j.details?`<p>${esc(j.details)}</p>`:''}
  <div class="row"><span class="line muted">${icon('MapPin',16)} ${esc(j.address)}</span><strong>${j.budget?formatPrice(j.budget):'Quote'}</strong></div>
  ${j.phone?`<span class="line">${icon('Phone',15)}${esc(j.phone)}</span>`:''}
  <div class="row"><span class="badge">${jobStatus(j)}</span><small>${j.date?displayDate(j.date):j.urgent?'As soon as possible':''}</small></div>${action}</article>`
}
function dashboard(){
  const u=current(), demo=u.id==='provider'
  const done=db.jobs.filter(j=>j.assigned===u.id&&j.completed===today())
  const nearby=ui.dashboardTab==='nearby'
  const jobs=db.jobs.filter(j=>nearby?!j.assigned&&(demo||j.category===u.trade):j.assigned===u.id)
    .sort((a,b)=>Number(!!a.completed)-Number(!!b.completed)||Number(b.urgent)-Number(a.urgent))
  return `<div class="stack spaced">
  <div class="line who">${avatar(u.name,'small')}<div><small>Service provider</small><h3>${esc(u.name)}</h3></div>${circle('logout','LogOut','Log out')}</div>
  <section class="dark"><div class="row"><h2>You are ${u.online?'online':'offline'}</h2>${button('online','<span></span>','switch','Availability',`role="switch" aria-checked="${u.online}"`)}</div>
  ${stats([['Today',formatPrice(done.reduce((s,j)=>s+j.budget,demo?1250:0))],['Jobs',String(done.length+(demo?3:0))],['Rating',demo?'4.8/5':'—']])}</section>
  <div class="segments">${button('nearby','Nearby requests',nearby?'chosen':'')}${button('mine','My jobs',!nearby?'chosen':'')}</div>
  <section class="stack"><h2>${nearby?'Nearby job requests':'My jobs'}</h2>
  ${jobs.map(j=>jobCard(j,true)).join('')||empty(nearby?'No new requests for your service.':'Accept a request to see it here.')}</section>
  ${button('page:delete','Delete account','danger center')}</div>`
}
export function view(){
  if(ui.page==='intro')return intro()
  if(ui.page==='login')return login()
  if(ui.page==='detail')return detail()
  const pro=current().role==='provider'
  if(pro)return `<main>${ui.page==='delete'?profile():dashboard()}</main>`
  let body:string
  switch(ui.page){
    case 'home':body=home();break
    case 'bookings':body=bookingsPage();break
    case 'post':case 'emergency':body=post(ui.page==='emergency');break
    default:body=profile()
  }
  return `<main>${body}</main>${nav()}`
}
export function sheetView(){
  const u=current(), p=selected()
  let title='',body=''
  switch(ui.modal){
    case 'location':
      title='Your location'
      body=locations.map((city,i)=>button('city:'+i,esc(city)+(city===u.city?icon('Check'):''),'row option')).join('')
      break
    case 'alerts':
      title='Notifications'
      body=u.notices.map(n=>`<article class="notice"><div class="row"><strong>${esc(n.title)}</strong><small>${n.time}</small></div><p>${esc(n.body)}</p></article>`).join('')||empty('You’re all caught up.')
      break
    case 'book':
      title='Book '+p.name
      body=`<form id="book"><div class="pair">${field('date','Date','','date',`min="${today()}"`)}${field('time','Time','','time')}</div>
      ${field('address','Address','House / flat, street, area','text','maxlength="200"')}
      <div class="row"><span>Estimated cost</span><h2>${formatPrice(p.price)}</h2></div>
      <small>Demo booking only. No payment or visit will take place.</small>${submit('Confirm booking','yellow')}</form>`
      break
    case 'chat':
      title=p.name
      body=`<small>Demo chat · Automated replies</small><div class="messages"><span>Hi! I’m ${p.name.split(' ')[0]}. How can I help you today?</span>
      ${(u.chats[p.id]||[]).map(m=>`<span class="${m.mine?'mine':''}">${esc(m.text)}</span>`).join('')}</div>
      <form class="line" id="chat"><input name="message" placeholder="Message" aria-label="Message" required maxlength="600" autocomplete="off"><button aria-label="Send message" class="round yellow">${icon('Send',18)}</button></form>`
      break
    case 'cancel':case 'withdraw':
      title=ui.modal==='cancel'?'Cancel booking?':'Withdraw request?'
      body=`<p>This will remove the ${ui.modal==='cancel'?'appointment':'request'} from your current bookings.</p><div class="stack confirm">${button('confirm','Yes, '+(ui.modal==='cancel'?'cancel booking':'withdraw'),'primary red')}${button('close','Keep it','link')}</div>`
  }
  return `<div class="row sheet-head"><h2 id="sheet-title">${title}</h2>${circle('close','X','Close')}</div>${body}`
}

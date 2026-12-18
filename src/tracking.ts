import { db, current, archived, save, type Job } from './model.ts'
import { cloudAction, inCloud, workNow } from './cloud.ts'
import { sendPair } from './pair.ts'
import { validPin, roundedPin, metresBetween, parseRoad, roadPosition, tripFraction, tripSummary, validUpdate, type Road, type Pin, type TravelUpdate } from './routing.ts'
import { mapCanvas, paintRoad, checkPinDialog } from './maps.ts'
import { button, icon, esc } from './views.ts'

type Navigation={
  id:string,goal:Pin,watch?:number,point?:Pin,fixAt:number,road?:Road,request?:AbortController,
  fetched:number,sent:number,sending?:boolean,last?:TravelUpdate,warning?:string,locating?:boolean
}
let navigation:Navigation|undefined
let activeJourney=''
let lastRouteRequest=0
function isTravelling(j?:Job){
  return !!(j?.assigned&&j.testPaid&&j.departed&&!j.arrivedAt&&!archived(j))
}
function workerTrip(id:string){
  const u=current(),j=db.jobs.find(row=>row.id===id)
  return u?.role==='provider'&&u.online&&j?.assigned===u.id&&isTravelling(j)?j:undefined
}
function endGPS(){
  const n=navigation
  navigation=undefined
  if(n?.watch!==undefined)navigator.geolocation?.clearWatch(n.watch)
  n?.request?.abort()
}
export function stopNavigation(){
  activeJourney=''
  endGPS()
  paintRoad(undefined)
}
export function startNavigation(id:string){
  if(!workerTrip(id))return
  endGPS()
  activeJourney=id
  tickTravel()
}
function gpsError(n:Navigation,denied:boolean){
  if(navigation!==n)return
  n.warning=denied?'Location blocked. Allow precise location and retry.':'Waiting for a reliable GPS signal.'
  if(denied&&n.watch!==undefined){
    navigator.geolocation.clearWatch(n.watch)
    n.watch=undefined
  }
  paintTravel()
}
function startGPS(id:string,goal:Pin){
  const n:Navigation={id,goal,fixAt:0,fetched:0,sent:0}
  navigation=n
  if(!navigator.geolocation?.watchPosition){gpsError(n,true);return}
  try{
    n.watch=navigator.geolocation.watchPosition(p=>positionChanged(n,p),e=>gpsError(n,e.code===1),
      {enableHighAccuracy:true,maximumAge:3000,timeout:18000})
  }catch{gpsError(n,true)}
}
function positionChanged(n:Navigation,fix:GeolocationPosition){
  if(navigation!==n||!workerTrip(n.id)||document.hidden)return
  const point=roundedPin(fix.coords.latitude,fix.coords.longitude)
  if(!validPin(point)||fix.coords.accuracy>120||Date.now()-fix.timestamp>20000){gpsError(n,false);return}
  n.point=point
  n.fixAt=fix.timestamp
  n.warning=''
  refreshRoute(n)
}
async function directions(n:Navigation,point:Pin){
  const controller=n.request=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),10000)
  lastRouteRequest=n.fetched=Date.now()
  try{
    const path=[point,n.goal].map(p=>p.lon+','+p.lat).join(';')
    const result=await fetch('https://routing.openstreetmap.de/routed-car/route/v1/driving/'+path+
      '?overview=full&geometries=geojson&annotations=distance,duration',{signal:controller.signal,credentials:'omit'})
    if(!result.ok)throw Error()
    const road=parseRoad(await result.json())
    if(metresBetween(point,road.path[0])>250||metresBetween(n.goal,road.path.at(-1)!)>250)throw Error()
    n.road=road
  }catch{
    // Keep a usable previous road. If none is available, show direct distance only.
  }finally{
    clearTimeout(timeout)
    n.request=undefined
    if(navigation===n)refreshRoute(n)
  }
}
function refreshRoute(n:Navigation){
  if(!n.point||navigation!==n||!workerTrip(n.id)||document.hidden||Date.now()-n.fixAt>20000)return
  const now=Date.now(),point=n.point
  const direct=Math.round(metresBetween(point,n.goal))
  const projected=n.road&&roadPosition(n.road,point)
  const onRoad=projected&&projected.offRoute<90
  if(!onRoad)n.road=undefined
  if(!n.request&&direct>25&&now-lastRouteRequest>=1500&&now-n.fetched>(onRoad?90000:12000)){
    void directions(n,point)
  }
  if(!onRoad&&n.request){paintTravel();return}
  const update:TravelUpdate=direct<=25?{metres:0,seconds:0}:onRoad&&projected.metres>0?
    {metres:projected.metres,seconds:projected.seconds}:{metres:direct}
  n.last=update
  paintTravel()
  if(!n.sending&&now-n.sent>=4000)void publishTravel(n,update)
}
async function publishTravel(n:Navigation,update:TravelUpdate){
  const j=workerTrip(n.id)
  if(!j||navigation!==n||!validUpdate(update))return
  n.sending=true
  n.sent=Date.now()
  try{
    if(inCloud())await cloudAction('travel_update',{id:j.id,...update})
    else{
      j.trip=tripSummary(j.trip,update,Date.now())
      sendPair('travel_update',j.id,update)
      save()
    }
    if(navigation===n&&n.warning==='Retrying connection…')n.warning=''
  }catch{n.warning='Retrying connection…'}
  finally{n.sending=false}
}
export function tickTravel(){
  checkPinDialog()
  const j=workerTrip(activeJourney)
  if(!j||!j.pin||document.hidden){
    if(navigation)endGPS()
    if(!j)activeJourney=''
  }else if(!navigation)startGPS(j.id,j.pin)
  const n=navigation
  if(n&&n.watch!==undefined&&!n.locating&&n.fixAt&&Date.now()-n.fixAt>20000){
    n.locating=true
    navigator.geolocation.getCurrentPosition(p=>{n.locating=false;positionChanged(n,p)},e=>{
      gpsError(n,e.code===1)
      setTimeout(()=>n.locating=false,10000)
    },{enableHighAccuracy:true,timeout:12000,maximumAge:0})
  }
  if(n?.point&&Date.now()-n.sent>=4000&&(Date.now()-n.sent>21500||!n.road||n.last?.metres!==workerTrip(n.id)?.trip?.metres))refreshRoute(n)
  paintTravel()
}
export function travelPanel(j:Job,pro:boolean){
  if(archived(j)||j.arrivedAt)return ''
  if(!pro&&(!j.pin||!j.departed))return `<div class="trip-prompt"><div>${icon('MapPin',18)}<strong>${j.pin?'Work location pinned':'Add a work location'}</strong></div>
    <small>${j.pin?'The assigned worker can route here once the journey starts.':'Pin the entrance so your worker can navigate and you can follow the trip.'}</small>
    ${button('job-pin:'+j.id,j.pin?'Adjust pin':'Set map pin','link')}</div>`
  if(!isTravelling(j))return ''
  if(!j.pin)return '<small>Waiting for the customer to pin the work location. You can still use the written address.</small>'
  const metrics=`<div class="trip-metrics"><div><small>Estimated arrival</small><strong data-eta>—</strong></div>
    <div><small>Distance left</small><strong data-distance>—</strong></div></div>`
  return `<section class="travel" data-travel="${esc(j.id)}">${metrics}
    ${pro?`<div class="route-box">${mapCanvas()}${button('expand-route',icon('MapPin',15)+' Full map','full-map line')}</div>`:
    `<div class="trip-rail" role="progressbar" aria-label="Journey progress" aria-valuemin="0" aria-valuemax="100">
      <div class="travel-fill"></div><div class="travel-goal">${icon('House',16)}</div>
      <div class="travel-worker">${icon('Car',20)}</div></div>
      <div class="trip-ends"><small>Start</small><small>Work location</small></div>`}
    <small class="trip-note" role="status"></small>
    ${pro?`<div class="row"><small>Driving · OSRM</small>${button('gps:'+j.id,'Resume GPS','link')}</div>`:''}
  </section>`
}
function distanceLabel(metres:number){
  return metres<1000?Math.round(metres)+' m':(metres/1000).toFixed(1)+' km'
}
function etaLabel(seconds?:number){
  if(seconds===undefined)return '—'
  if(seconds===0)return 'Near site'
  const mins=Math.ceil(seconds/60)
  return mins>=60?Math.floor(mins/60)+' h '+(mins%60)+' min':mins+' min'
}
export function paintTravel(){
  const panel=document.querySelector<HTMLElement>('#job-popup [data-travel]')
  const j=db.jobs.find(row=>row.id===panel?.dataset.travel)
  if(!panel||!isTravelling(j)||!j?.pin){paintRoad(undefined);return}
  const pro=current()?.role==='provider'
  const n=navigation?.id===j.id?navigation:undefined
  const t=pro?n?.last:j.trip
  const age=pro?Date.now()-(n?.fixAt||0):workNow()-(j.trip?.at||0)
  const stale=age>45000
  const eta=etaLabel(!stale?t?.seconds:undefined),distance=t?distanceLabel(t.metres):'—'
  const status=pro&&!n?'Tap Resume GPS to share distance and ETA.':n?.warning||
    (t&&stale?'Last known distance · Waiting for GPS':n?.request&&!n.road?'Finding the driving route…':
    !t?pro?'Locating you…':'Waiting for the worker’s location…':
    t.seconds===undefined?'Direct distance · Driving route unavailable':
    'Live GPS · Driving estimate without traffic')
  const write=(selector:string,text:string)=>{
    const node=panel.querySelector(selector)!
    if(node.textContent!==text)node.textContent=text
  }
  write('[data-eta]',eta)
  write('[data-distance]',distance)
  write('.trip-note',status)
  if(pro){
    const resume=panel.querySelector<HTMLButtonElement>('[data-act^="gps:"]')!
    resume.hidden=!!n&&!n.warning&&(!n.fixAt||!stale)
    paintRoad(panel,j.pin,n?.point,n?.road,eta+' · '+distance+' · '+status)
  }else{
    const rail=panel.querySelector<HTMLElement>('.trip-rail')!
    const percent=j.trip?Math.round(tripFraction(j.trip)*100):0
    rail.classList.toggle('pending',!t||stale)
    rail.style.setProperty('--travel',percent+'%')
    rail.setAttribute('aria-valuenow',String(percent))
  }
}

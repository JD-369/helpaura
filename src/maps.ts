import { fillPinnedAddress, selectedPin, setPin } from './location.ts'
import { roundedPin, validPin, type Pin, type Road } from './routing.ts'
import { current, db, archived, save, type Job } from './model.ts'
import { cloudAction, inCloud } from './cloud.ts'
import { sendPair } from './pair.ts'
import { esc, icon } from './views.ts'
import { mapsKey, mapsOrigin, findPlaces } from './google.ts'

const mapDialog=document.querySelector<HTMLDialogElement>('#trip-map')!
const mapHeader=(title:string)=>`<div class="row"><h2 id="map-title">${title}</h2><button type="button" class="round" aria-label="Close map" data-map-close>${icon('X',20)}</button></div>`
export const mapCanvas=()=>`<div class="map-frame"><iframe class="street-map" title="Google Maps" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="origin"></iframe><small class="tile-error" hidden></small></div>`
let disposeMap:(()=>void)|undefined
let pinJob:string|undefined
export function closeMap(){
  if(!mapDialog.open)return false
  disposeMap?.()
  disposeMap=undefined
  pinJob=undefined
  mapDialog.close()
  mapDialog.replaceChildren()
  return true
}
mapDialog.addEventListener('cancel',e=>{e.preventDefault();closeMap()})
function showMap(html:string){
  closeMap()
  mapDialog.innerHTML=html
  mapDialog.querySelector<HTMLButtonElement>('[data-map-close]')!.onclick=closeMap
  mapDialog.showModal()
}
type MapEvent={type:string,pin?:Pin,zoom?:number}
type MapCommand={type:'move',pin:Pin}|{type:'trip',point?:Pin,path?:Pin[],fit:boolean}
function streetMap(frame:HTMLElement,center:Pin,zoom:number,onEvent?:(event:MapEvent)=>void){
  const iframe=frame.querySelector<HTMLIFrameElement>('.street-map')!
  const warning=frame.querySelector<HTMLElement>('.tile-error')!
  const origin=mapsOrigin(),key=mapsKey()
  const channel=new MessageChannel()
  let loaded=false,closed=false
  const queue:MapCommand[]=[]
  function post(data:MapCommand){
    if(closed)return
    if(loaded)channel.port1.postMessage(data)
    else queue.push(data)
  }
  function dispose(){
    closed=true
    clearTimeout(timer)
    channel.port1.close()
    iframe.remove()
  }
  function fail(){
    if(closed)return
    dispose()
    frame.querySelector('.center-pin')?.remove()
    warning.hidden=false
    warning.textContent=onEvent?'Google Maps unavailable. Use GPS or enter latitude, longitude in the search box.':
      'Map unavailable. Use the Google Maps navigation link below the full map.'
  }
  const timer=setTimeout(fail,18000)
  channel.port1.onmessage=({data})=>{
    if(closed||!data)return
    if(data.type==='failed')return fail()
    if(data.type==='loaded'){
      clearTimeout(timer)
      loaded=true
      for(const item of queue)post(item)
      queue.length=0
      return
    }
    onEvent?.(data)
  }
  if(!key||!origin||location.origin===origin)fail()
  else{
    iframe.onload=()=>{
      iframe.onload=null
      if(!closed)iframe.contentWindow?.postMessage({type:'init',center,zoom,key,pick:!!onEvent},origin,[channel.port2])
    }
    iframe.src=origin+'/map.html'
  }
  return {post,dispose}
}
const towns:Record<string,Pin>={kochi:{lat:9.972,lon:76.284},bengaluru:{lat:12.972,lon:77.594},chennai:{lat:13.083,lon:80.271},mumbai:{lat:19.076,lon:72.878}}
let searchTime=0
export function pickDestination(form:HTMLFormElement|null,job:Job|undefined,refresh:()=>void){
  const u=current()
  if(!u||u.role!=='customer'&&form?.id!=='set-location'||!form&&(!job||job.owner!==u.id||archived(job)||job.arrivedAt||job.pin&&job.departed))return
  const pin=form?selectedPin(form):job?.pin
  const city=form?.querySelector<HTMLInputElement>('[name=city]')?.value||u.city
  const center=towns[city.split(',')[0].trim().toLowerCase()]
  showMap(mapHeader(form?.id==='set-location'?'Pin your address':'Pin the work location')+`
    <small>Drag the map or tap the entrance. ${u.role==='customer'?'The assigned worker will see the job pin.':'Only your approximate service area is shared.'}</small>
    <div class="line place-find"><input type="search" maxlength="120" aria-label="Search for a landmark" placeholder="Street, landmark or town"><button type="button" class="round" data-find aria-label="Find place">${icon('Search',18)}</button></div>
    <div class="place-matches"></div>
    ${mapCanvas()}
    <div class="row"><small role="status" class="pin-status"></small><button type="button" class="line link" data-gps>${icon('MapPin',16)} Use GPS</button></div>
    <button type="button" class="primary yellow wide" data-save-pin disabled>Use this pin</button>
    <small>Google Maps receives searches and map locations. Leave out private details.</small>`)
  pinJob=job?.id
  const frame=mapDialog.querySelector<HTMLElement>('.map-frame')!
  frame.insertAdjacentHTML('beforeend',`<div class="center-pin">${icon('MapPin',36)}</div>`)
  const input=mapDialog.querySelector<HTMLInputElement>('input')!
  const matches=mapDialog.querySelector<HTMLElement>('.place-matches')!
  const status=mapDialog.querySelector<HTMLElement>('.pin-status')!
  const confirm=mapDialog.querySelector<HTMLButtonElement>('[data-save-pin]')!
  const controller=new AbortController()
  let selection=0
  let currentPin=pin
  let precise=!!pin
  let moving=false
  function checkPin(){
    confirm.disabled=moving||!currentPin||!precise
    status.textContent=moving?'Positioning…':!currentPin?'Choose a location':!precise?'Zoom in to place the pin':
      currentPin.lat.toFixed(5)+', '+currentPin.lon.toFixed(5)
  }
  function go(p:Pin){
    if(!frame.isConnected||!validPin(p))return
    selection++
    currentPin=p
    precise=true
    moving=false
    map.post({type:'move',pin:p})
    matches.replaceChildren()
    checkPin()
  }
  const map=streetMap(frame,pin||center||{lat:21,lon:78},pin?17:center?12:5,event=>{
    if(event.type==='tap'&&validPin(event.pin))go(event.pin)
    if(event.type==='drag'){selection++;moving=true;checkPin()}
    if(event.type==='position'&&validPin(event.pin)&&(currentPin||moving)){
      currentPin=event.pin
      moving=false
      precise=Number(event.zoom)>=15
      checkPin()
    }
  })
  disposeMap=()=>{controller.abort();map.dispose()}
  checkPin()
  async function search(){
    const q=input.value.trim()
    if(q.length<3){status.textContent='Enter a street or landmark';return}
    if(/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(q)){
      const [lat,lon]=q.split(',').map(Number)
      if(validPin({lat,lon}))go({lat,lon})
      else status.textContent='Check the coordinates'
      return
    }
    if(Date.now()-searchTime<1200)return
    searchTime=Date.now()
    matches.replaceChildren()
    const attempt=++selection
    status.textContent='Searching…'
    try{
      const places=await findPlaces(q,controller.signal,center)
      if(attempt!==selection||!frame.isConnected||input.value.trim()!==q)return
      matches.replaceChildren()
      for(const place of places){
        const b=document.createElement('button')
        b.type='button'
        b.textContent=place.label
        b.onclick=()=>go(place.pin)
        matches.append(b)
      }
      status.textContent=matches.childElementCount?'Select a result':'No matches. Try a nearby landmark.'
    }catch{if(attempt===selection)status.textContent='Search unavailable. Use GPS or enter coordinates.'}
  }
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void search()}}
  mapDialog.querySelector<HTMLButtonElement>('[data-find]')!.onclick=search
  mapDialog.querySelector<HTMLButtonElement>('[data-gps]')!.onclick=()=>{
    const attempt=++selection
    status.textContent='Finding your position…'
    const failed=()=>{if(attempt===selection)status.textContent='GPS unavailable. Tap the map or enter coordinates.'}
    if(!navigator.geolocation){failed();return}
    navigator.geolocation.getCurrentPosition(p=>{if(attempt===selection)go(roundedPin(p.coords.latitude,p.coords.longitude))},failed,{enableHighAccuracy:true,timeout:15000})
  }
  confirm.onclick=async()=>{
    if(!currentPin||!precise||moving||!validPin(currentPin))return
    const dest=roundedPin(currentPin.lat,currentPin.lon)
    if(form){
      if(form.isConnected){
        setPin(form,dest)
        if(form.id==='set-location')void fillPinnedAddress(form,dest)
      }
    }else if(job){
      const live=db.jobs.find(j=>j.id===job.id)
      if(!live||live.owner!==u.id||archived(live)||live.arrivedAt||live.pin&&live.departed)return
      confirm.disabled=true
      try{
        if(inCloud())await cloudAction('pin',{id:job.id,pin:dest})
        else{
          live.pin=dest
          if(live.assigned)sendPair('pin',job.id,dest)
          save()
        }
      }catch{checkPin();status.textContent='Pin not saved. Check the booking and retry.';return}
      refresh()
    }
    if(frame.isConnected)closeMap()
  }
}
export function checkPinDialog(){
  if(!pinJob)return
  const j=db.jobs.find(j=>j.id===pinJob)
  if(!j||archived(j)||j.arrivedAt||j.departed&&j.pin)closeMap()
}

type RoadMap={frame:HTMLElement,map:ReturnType<typeof streetMap>,point?:Pin,route?:Road,goal:Pin}
let inlineRoad:RoadMap|undefined,fullRoad:RoadMap|undefined
function newRoadMap(host:HTMLElement,goal:Pin):RoadMap{
  const frame=host.querySelector<HTMLElement>('.map-frame')!
  return {map:streetMap(frame,goal,16),frame,goal}
}
function drawRoute(view:RoadMap,point:Pin,road?:Road,fit=false){
  const changed=road!==view.route
  if(!fit&&!changed&&view.point===point)return
  view.map.post({type:'trip',point,path:changed?road?.path||[]:undefined,fit:fit||!view.point||changed})
  view.point=point
  view.route=road
}
export function paintRoad(host:HTMLElement|undefined,goal?:Pin,point?:Pin,road?:Road,summary=''){
  if(inlineRoad&&(!inlineRoad.frame.isConnected||!host||!goal||inlineRoad.goal.lat!==goal.lat||inlineRoad.goal.lon!==goal.lon)){
    inlineRoad.map.dispose()
    inlineRoad=undefined
  }
  if(!goal||!host){
    if(fullRoad)closeMap()
    return
  }
  if(!inlineRoad)inlineRoad=newRoadMap(host,goal)
  if(point)drawRoute(inlineRoad,point,road)
  if(fullRoad){
    if(point)drawRoute(fullRoad,point,road)
    mapDialog.querySelector('.route-summary')!.textContent=summary
  }
}
export function expandRoute(address:string){
  if(!inlineRoad)return
  showMap(mapHeader('Route to work')+`<div class="route-summary"></div>${mapCanvas()}
    <div class="row"><div><small>Work location</small><strong>${esc(address)}</strong></div>
    <button class="link" data-fit type="button">Fit route</button></div>
    <a class="primary yellow line maps-link" href="https://www.google.com/maps/dir/?api=1&amp;destination=${inlineRoad.goal.lat}%2C${inlineRoad.goal.lon}&amp;travelmode=driving&amp;dir_action=navigate">Open in Google Maps ${icon('ArrowRight',17)}</a>
    <small>Live updates pause while HelpAura is in the background.</small>`)
  fullRoad=newRoadMap(mapDialog,inlineRoad.goal)
  if(inlineRoad.point)drawRoute(fullRoad,inlineRoad.point,inlineRoad.route,true)
  disposeMap=()=>{fullRoad?.map.dispose();fullRoad=undefined}
  mapDialog.querySelector<HTMLButtonElement>('[data-fit]')!.onclick=()=>{
    if(fullRoad?.point)drawRoute(fullRoad,fullRoad.point,fullRoad.route,true)
  }
}

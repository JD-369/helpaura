import { fillPinnedAddress, androidPreview, selectedPin, setPin } from './location.ts'
import { roundedPin, validPin, type Pin, type Road } from './routing.ts'
import { current, db, archived, save, type Job } from './model.ts'
import { cloudAction, inCloud } from './cloud.ts'
import { sendPair } from './pair.ts'
import { esc, icon } from './views.ts'

type LatLng=[number,number]
type MapLayer={addTo:(m:MapView)=>MapLayer,remove:()=>void,setLatLng:(p:LatLng)=>void,
  setLatLngs:(p:LatLng[])=>void,on:(event:string,fn:()=>void)=>MapLayer}
type MapView={
  remove:()=>void,getCenter:()=>{lat:number,lng:number},getZoom:()=>number,
  on:(event:string,fn:(e:{latlng:{lat:number,lng:number}})=>void)=>MapView,
  setView:(point:LatLng,zoom:number,opts?:object)=>MapView,
  fitBounds:(bounds:LatLng[],opts:object)=>void,invalidateSize:()=>void
}
type Leaflet={
  map:(host:HTMLElement,opts:object)=>MapView,tileLayer:(url:string,opts:object)=>MapLayer,
  polyline:(path:LatLng[],opts:object)=>MapLayer,divIcon:(opts:object)=>object,
  marker:(p:LatLng,opts:object)=>MapLayer
}
const leaflet=(window as Window & {L?:Leaflet}).L!
const coords=(p:Pin):LatLng=>[p.lat,p.lon]
const mapDialog=document.querySelector<HTMLDialogElement>('#trip-map')!
const mapCredit='<div class="map-credit">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Fix the map</a></div>'
const mapHeader=(title:string)=>`<div class="row"><h2 id="map-title">${title}</h2><button type="button" class="round" aria-label="Close map" data-map-close>${icon('X',20)}</button></div>`
export const mapCanvas=()=>`<div class="map-frame"><div class="street-map" aria-label="Interactive map"></div><small class="tile-error" hidden>Street map unavailable</small>${mapCredit}</div>`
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
function streetMap(frame:HTMLElement){
  const map=leaflet.map(frame.querySelector('.street-map')!,{attributionControl:false,zoomControl:true,maxZoom:19,minZoom:3,worldCopyJump:true})
  const warning=frame.querySelector<HTMLElement>('.tile-error')!
  leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,referrerPolicy:androidPreview?'no-referrer':'strict-origin-when-cross-origin',updateWhenIdle:true,keepBuffer:1
  }).on('tileerror',()=>warning.hidden=false).on('tileload',()=>warning.hidden=true).addTo(map)
  return map
}
const towns:Record<string,LatLng>={kochi:[9.972,76.284],bengaluru:[12.972,77.594],chennai:[13.083,80.271],mumbai:[19.076,72.878]}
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
    <small>Search uses Photon. Map tiles use OpenStreetMap. Avoid private details in searches.</small>`)
  pinJob=job?.id
  const frame=mapDialog.querySelector<HTMLElement>('.map-frame')!
  frame.insertAdjacentHTML('beforeend',`<div class="center-pin">${icon('MapPin',36)}</div>`)
  const map=streetMap(frame)
  const input=mapDialog.querySelector<HTMLInputElement>('input')!
  const matches=mapDialog.querySelector<HTMLElement>('.place-matches')!
  const status=mapDialog.querySelector<HTMLElement>('.pin-status')!
  const confirm=mapDialog.querySelector<HTMLButtonElement>('[data-save-pin]')!
  const request=new AbortController()
  disposeMap=()=>{request.abort();map.remove()}
  let chosen=!!pin
  function checkPin(){
    const precise=map.getZoom()>=15
    const c=map.getCenter()
    confirm.disabled=!chosen||!precise||!validPin({lat:c.lat,lon:c.lng})
    status.textContent=!chosen?'Choose a location':!precise?'Zoom in to place the pin':c.lat.toFixed(5)+', '+c.lng.toFixed(5)
  }
  function go(p:LatLng){
    if(!frame.isConnected)return
    chosen=true
    map.setView(p,17,{animate:false})
    matches.replaceChildren()
    checkPin()
  }
  map.setView(pin?coords(pin):center||[21,78],pin?17:center?12:5)
  checkPin()
  map.on('click',e=>go([e.latlng.lat,e.latlng.lng]))
  map.on('dragstart',()=>{chosen=true})
  map.on('moveend',checkPin)
  async function search(){
    const q=input.value.trim()
    if(q.length<3){status.textContent='Enter a street or landmark';return}
    if(Date.now()-searchTime<1200)return
    searchTime=Date.now()
    matches.replaceChildren()
    status.textContent='Searching…'
    try{
      const query=new URLSearchParams({q,limit:'4'})
      const resp=await fetch('https://photon.komoot.io/api/?'+query,{signal:request.signal,credentials:'omit'})
      if(!resp.ok)throw Error()
      const result=await resp.json()
      if(!frame.isConnected||input.value.trim()!==q)return
      for(const place of result.features){
        const [lon,lat]=place.geometry.coordinates,p=place.properties
        if(!validPin({lat,lon}))continue
        const b=document.createElement('button')
        b.type='button'
        b.textContent=[...new Set([p.name,p.street,p.city,p.state,p.country].filter(Boolean))].join(', ')
        b.onclick=()=>go([lat,lon])
        matches.append(b)
      }
      status.textContent=matches.childElementCount?'Select a result':'No matches. Try a nearby landmark.'
    }catch{status.textContent='Search unavailable. Tap the map or use GPS.'}
  }
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void search()}}
  mapDialog.querySelector<HTMLButtonElement>('[data-find]')!.onclick=search
  mapDialog.querySelector<HTMLButtonElement>('[data-gps]')!.onclick=()=>{
    status.textContent='Finding your position…'
    const failed=()=>status.textContent='GPS unavailable. Tap the map instead.'
    if(!navigator.geolocation){failed();return}
    navigator.geolocation.getCurrentPosition(p=>go([p.coords.latitude,p.coords.longitude]),failed,{enableHighAccuracy:true,timeout:15000})
  }
  confirm.onclick=async()=>{
    const c=map.getCenter(),dest=roundedPin(c.lat,c.lng)
    if(!validPin(dest)||!chosen||map.getZoom()<15)return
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

type RoadMap={frame:HTMLElement,map:MapView,marker?:MapLayer,track?:MapLayer,route?:Road,goal:Pin}
let inlineRoad:RoadMap|undefined,fullRoad:RoadMap|undefined
function routeMarker(map:MapView,p:Pin,work:boolean){
  const mark=leaflet.divIcon({className:'route-marker '+(work?'work-site':'worker-dot'),
    iconSize:[30,30],iconAnchor:[15,15],html:icon(work?'House':'Car',17)})
  return leaflet.marker(coords(p),{icon:mark,title:work?'Work location':'You',keyboard:false}).addTo(map)
}
function newRoadMap(host:HTMLElement,goal:Pin){
  const frame=host.querySelector<HTMLElement>('.map-frame')!
  const map=streetMap(frame).setView(coords(goal),16)
  routeMarker(map,goal,true)
  return {map,frame,goal}
}
function drawRoute(view:RoadMap,point:Pin,road?:Road,fit=false){
  const {map}=view
  if(!view.marker){
    view.marker=routeMarker(map,point,false)
    fit=true
  }else view.marker.setLatLng(coords(point))
  if(road!==view.route){
    view.route=road
    view.track?.remove()
    if(road){
      view.track=leaflet.polyline(road.path.map(coords),{color:'#2563eb',weight:5,opacity:.94,lineJoin:'round'}).addTo(map)
      fit=true
    }
  }
  if(fit)map.fitBounds([coords(point),coords(view.goal),...(road?.path.map(coords)||[])],{padding:[36,44],maxZoom:17,animate:false})
}
export function paintRoad(host:HTMLElement|undefined,goal?:Pin,point?:Pin,road?:Road,summary=''){
  if(inlineRoad&&(!inlineRoad.frame.isConnected||!host||!goal||inlineRoad.goal.lat!==goal.lat||inlineRoad.goal.lon!==goal.lon)){
    inlineRoad.map.remove()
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
    <small>Live updates pause while HelpAura is in the background.</small>
    <small>Driving route by OSRM · No live traffic</small>`)
  fullRoad=newRoadMap(mapDialog,inlineRoad.goal)
  disposeMap=()=>{fullRoad?.map.remove();fullRoad=undefined}
  mapDialog.querySelector<HTMLButtonElement>('[data-fit]')!.onclick=()=>{
    if(fullRoad){fullRoad.marker?.remove();fullRoad.marker=undefined}
  }
}

import { validPin, parseRoad, type Pin } from './routing.ts'

// The client key is for a private demo build. Never use a server or Firebase key here.
const mapConfig=(name:string)=>document.querySelector<HTMLMetaElement>('meta[name="'+name+'"]')?.content||''
export const mapsKey=()=>mapConfig('maps-key')
export const mapsOrigin=()=>mapConfig('maps-origin')

type MapService='places'|'geocode'|'routes'
const suspended=new Map<MapService,number>()
async function googleRequest(service:MapService,path:string,mask:string,signal:AbortSignal,body?:object){
  const key=mapsKey()
  if(!key||Date.now()<(suspended.get(service)||0))throw Error('Maps service unavailable')
  const response=await fetch('https://'+service+'.googleapis.com/'+path,{
    method:body?'POST':'GET',signal,credentials:'omit',cache:'no-store',referrerPolicy:'origin',
    headers:{'X-Goog-Api-Key':key,'X-Goog-FieldMask':mask,...(body?{'Content-Type':'application/json'}:{})},
    body:JSON.stringify(body)
  })
  if([403,429].includes(response.status))suspended.set(service,Date.now()+300000)
  if(!response.ok)throw Error('Google Maps unavailable')
  return response.json()
}
type GooglePlace={location?:{latitude:number,longitude:number},displayName?:{text:string},formattedAddress?:string}
export async function findPlaces(textQuery:string,signal:AbortSignal,near?:Pin){
  const bias=near?{locationBias:{circle:{center:{latitude:near.lat,longitude:near.lon},radius:30000}}}:{}
  const data=await googleRequest('places','v1/places:searchText','places.displayName,places.formattedAddress,places.location',
    signal,{textQuery,pageSize:4,regionCode:'IN',...bias})
  const matches:{label:string,pin:Pin}[]=[]
  for(const place of (data.places||[]) as GooglePlace[]){
    if(!place.location)continue
    const pin={lat:place.location.latitude,lon:place.location.longitude}
    const label=[place.displayName?.text,place.formattedAddress].filter(Boolean).join(' · ')
    if(label&&validPin(pin))matches.push({label,pin})
  }
  return matches
}
type AddressPart={longText:string,types:string[]}
export async function reversePin(pin:Pin,signal:AbortSignal){
  if(!validPin(pin))throw Error('Invalid location')
  const data=await googleRequest('geocode','v4/geocode/location/'+pin.lat+','+pin.lon,
    'results.formattedAddress,results.addressComponents',signal)
  const results=data.results||[]
  const parts:AddressPart[]=results.flatMap((r:{addressComponents?:AddressPart[]})=>r.addressComponents||[])
  const part=(type:string)=>parts.find(p=>p.types.includes(type))?.longText
  return {address:results[0]?.formattedAddress as string|undefined,state:part('administrative_area_level_1'),
    city:part('locality')||part('postal_town')||part('administrative_area_level_3')||part('administrative_area_level_2')}
}
export async function drivingRoute(from:Pin,to:Pin,signal:AbortSignal){
  if(!validPin(from)||!validPin(to))throw Error('Invalid location')
  const waypoint=(p:Pin)=>({location:{latLng:{latitude:p.lat,longitude:p.lon}}})
  return parseRoad(await googleRequest('routes','directions/v2:computeRoutes',
    'routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration,routes.legs.steps.polyline.geoJsonLinestring',
    signal,{origin:waypoint(from),destination:waypoint(to),travelMode:'DRIVE',routingPreference:'TRAFFIC_UNAWARE',
      polylineEncoding:'GEO_JSON_LINESTRING',polylineQuality:'HIGH_QUALITY'}))
}

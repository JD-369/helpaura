export type Pin={lat:number,lon:number}
export type TravelUpdate={metres:number,seconds?:number}
export type Trip=TravelUpdate & {initial:number,at:number}

export function validPin(value:unknown):value is Pin{
  const p=value as Pin
  return !!p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=85&&Math.abs(p.lon)<=180
}
export function roundedPin(lat:number,lon:number){
  return {lat:Number(lat.toFixed(5)),lon:Number(lon.toFixed(5))}
}
export function validUpdate(value:unknown):value is TravelUpdate{
  const p=value as TravelUpdate
  return !!p&&Number.isInteger(p.metres)&&p.metres>=0&&p.metres<=40000000&&
    (p.seconds===undefined||Number.isInteger(p.seconds)&&p.seconds>=0&&p.seconds<=2592000)
}
export function tripSummary(previous:Trip|undefined,update:TravelUpdate,at:number):Trip{
  // Keep the first distance fixed. Never mix the road and direct distance scales.
  const same=previous&&(previous.seconds===undefined)===(update.seconds===undefined)
  return {metres:update.metres,seconds:update.seconds,at,initial:same?previous!.initial:update.metres}
}
export function tripFraction(t:Trip){
  return t.metres===0?1:Math.max(0,1-t.metres/Math.max(1,t.initial))
}
const radians=Math.PI/180
export function metresBetween(a:Pin,b:Pin){
  const h=Math.sin((b.lat-a.lat)*radians/2)**2+Math.cos(a.lat*radians)*Math.cos(b.lat*radians)*Math.sin((b.lon-a.lon)*radians/2)**2
  return 12742000*Math.asin(Math.min(1,Math.sqrt(h)))
}
export type Road={path:Pin[],metres:number[],seconds:number[]}
type RoutingResponse={routes?:{geometry:{coordinates:number[][]},legs:{annotation:{distance:number[],duration:number[]}}[]}[]}
export function parseRoad(json:RoutingResponse):Road{
  const route=json.routes?.[0]
  if(!route)throw Error('No driving route found')
  const path=route.geometry.coordinates.map(([lon,lat])=>({lat,lon}))
  const {distance,duration}=route.legs[0].annotation
  if(path.length<2||path.length>150000||!path.every(validPin)||distance.length!==path.length-1||
    duration.length!==distance.length||![distance,duration].every(list=>list.every(n=>Number.isFinite(n)&&n>=0)))throw Error('Incomplete route')
  const metres=[...distance,0],seconds=[...duration,0]
  for(let i=path.length-2;i>=0;i--){
    metres[i]+=metres[i+1]
    seconds[i]+=seconds[i+1]
  }
  return {path,metres,seconds}
}
// Interpolate the remaining distance and travel time on the nearest road segment.
// The OSRM duration for each segment accounts for different driving speeds.
export function roadPosition(road:Road,point:Pin){
  const {path,metres,seconds}=road
  let best=Infinity,index=0,fraction=0
  const scale=Math.cos(point.lat*radians)
  for(let i=0;i<path.length-1;i++){
    const a=path[i],b=path[i+1],x=(a.lon-point.lon)*scale,y=a.lat-point.lat
    const dx=(b.lon-a.lon)*scale,dy=b.lat-a.lat
    const t=Math.min(1,Math.max(0,-(x*dx+y*dy)/(dx*dx+dy*dy||1)))
    const dist=(x+t*dx)**2+(y+t*dy)**2
    if(dist<best){best=dist;index=i;fraction=t}
  }
  const left=(list:number[])=>Math.round(list[index]*(1-fraction)+list[index+1]*fraction)
  return {index,offRoute:Math.sqrt(best)*111195,metres:left(metres),seconds:left(seconds)}
}

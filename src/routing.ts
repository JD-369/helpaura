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
type DriveStep={distanceMeters?:number,staticDuration?:string,polyline?:{geoJsonLinestring?:{coordinates:number[][]}}}
type RoutingResponse={routes?:{legs?:{steps?:DriveStep[]}[]}[]}
export function parseRoad(json:RoutingResponse):Road{
  const steps=json.routes?.[0]?.legs?.[0]?.steps
  if(!steps?.length)throw Error('No driving route found')
  const path:Pin[]=[],metres:number[]=[],seconds:number[]=[]
  let distance=0,duration=0
  // Google supplies time and distance per manoeuvre. Interpolate within each
  // step by actual segment length, then convert to remaining totals.
  for(const step of steps){
    const points=step.polyline?.geoJsonLinestring?.coordinates
    const m=step.distanceMeters??0
    const s=step.staticDuration&&/^\d+(?:\.\d+)?s$/.test(step.staticDuration)?Number(step.staticDuration.slice(0,-1)):NaN
    if(!points?.length||points.length+path.length>150000||!Number.isFinite(s)||!Number.isFinite(m)||m<0)throw Error('Incomplete driving step')
    const pins=points.map(([lon,lat])=>({lat,lon}))
    if(!pins.every(validPin))throw Error('Invalid route coordinates')
    const lengths=[0]
    for(let i=1;i<pins.length;i++)lengths.push(lengths[i-1]+metresBetween(pins[i-1],pins[i]))
    const length=lengths.at(-1)!
    for(let i=0;i<pins.length;i++){
      if(path.length&&metresBetween(path.at(-1)!,pins[i])<.01)continue
      const fraction=length?lengths[i]/length:0
      path.push(pins[i])
      metres.push(distance+m*fraction)
      seconds.push(duration+s*fraction)
    }
    distance+=m
    duration+=s
  }
  if(path.length<2||!validUpdate({metres:distance,seconds:Math.ceil(duration)})||distance<=0||duration<=0)throw Error('Incomplete route')
  return {path,metres:metres.map(m=>distance-m),seconds:seconds.map(s=>duration-s)}
}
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

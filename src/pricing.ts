export type RateUnit='hour'|'day'|'month'
export const rateUnits={hour:'Hourly',day:'Daily',month:'Monthly'}
export function asUnit(value:unknown):RateUnit{
  return value==='day'||value==='month'?value:'hour'
}
export type Schedule = { start:string, end:string, minutes:number, rate:number, unit?:RateUnit }
export type Cancellation = {reason:string, at:number, deduction:number, refund:number}
export const travelDeduction=75
// Bill calendar months from the start date, clamping anniversaries like Jan 31 to Feb 28.
function units(s:Schedule){
  if(s.unit==='day')return Math.ceil(s.minutes/1440)
  if(s.unit!=='month')return s.minutes/60
  const a=new Date(s.start+'Z'), b=new Date(s.end+'Z')
  const months=12*(b.getUTCFullYear()-a.getUTCFullYear())+b.getUTCMonth()-a.getUTCMonth()
  const day=a.getUTCDate()
  a.setUTCMonth(a.getUTCMonth()+months+1,0)
  a.setUTCDate(Math.min(day,a.getUTCDate()))
  return months+Number(b>a)
}
export function billableText(s:Schedule){
  if(!s.unit||s.unit==='hour')return durationText(s.minutes)
  const n=units(s)
  return n+' '+s.unit+(n===1?'':'s')
}
export function rateTotal(rate:number,s?:Schedule){
  const cents=Math.round(rate*100)
  if(!s)return cents/100
  return (s.unit==='day'||s.unit==='month'?cents*units(s):Math.round(cents*s.minutes/60))/100
}
export function quote(start:string,end:string,rate:number,now=Date.now(),unit:RateUnit='hour'){
  const from=new Date(start).getTime(), to=new Date(end).getTime()
  if(!Number.isFinite(from)||!Number.isFinite(to))throw Error('Choose both dates and times.')
  if(from<=now)throw Error('Choose a start time in the future.')
  if(to<=from)throw Error('End must be after the start, even for overnight work.')
  if(!Number.isFinite(rate)||rate<=0||rate>9999999)throw Error('Enter a positive rate.')
  const minutes=Math.round((Date.parse(end+'Z')-Date.parse(start+'Z'))/60000)
  if(!Number.isInteger(minutes)||minutes<1||minutes>525600)throw Error('Choose a duration of up to 365 days.')
  const schedule={start,end,minutes,rate,unit}
  const total=rateTotal(rate,schedule)
  if(total<=0||!Number.isSafeInteger(Math.round(total*100)))throw Error('Check the rate and dates.')
  return {schedule, total}
}
export function durationText(minutes:number){
  const h=Math.floor(minutes/60),m=minutes%60
  return [h?h+' hr':'',m?m+' min':''].filter(Boolean).join(' ')
}
export function refundFor(amount:number,departed:boolean){
  const paid=Math.round(amount*100)
  const fee=departed?Math.round(paid*travelDeduction/100):0
  return {deduction:fee/100,refund:(paid-fee)/100}
}
export function expiration(minutes:number,now=Date.now()){
  if(!Number.isInteger(minutes)||minutes<1||minutes>60)throw Error('Choose 1 to 60 minutes.')
  return now+minutes*60000
}

export type Schedule = { start:string, end:string, minutes:number, rate:number }
export type Cancellation = {reason:string, at:number, deduction:number, refund:number}
export const travelDeduction=75
export function quote(start:string,end:string,rate:number,now=Date.now()){
  const from=new Date(start).getTime(), to=new Date(end).getTime()
  if(!Number.isFinite(from)||!Number.isFinite(to))throw Error('Choose both dates and times.')
  if(from<=now)throw Error('Choose a start time in the future.')
  if(to<=from)throw Error('End must be after the start, even for overnight work.')
  if(!Number.isFinite(rate)||rate<=0||rate>9999999)throw Error('Enter a positive hourly rate.')
  const minutes=Math.round((to-from)/60000)
  const total=Math.round(minutes*Math.round(rate*100)/60)/100
  if(total<=0||!Number.isSafeInteger(Math.round(total*100)))throw Error('Check the rate and dates.')
  return {schedule:{start,end,minutes,rate}, total}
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

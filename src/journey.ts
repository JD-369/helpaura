import { archived, db, today, type Job } from './model.ts'

export type Review={rating:number,comment:string,photo?:string}
export type Journey={
  arrivedAt?:number,arrivalCode?:string,attempts?:number,retryAt?:number,
  verifiedAt?:number,workStartedAt?:number,workEndedAt?:number,review?:Review
}
export type WorkerStep='depart'|'arrive'|'verify'|'start_work'|'finish_work'
export function nextStep(j:Job):WorkerStep|undefined{
  if(!j.assigned||archived(j)||j.workEndedAt)return
  if(j.workStartedAt)return 'finish_work'
  if(j.verifiedAt)return 'start_work'
  if(j.arrivedAt)return 'verify'
  return j.departed?'arrive':'depart'
}
export function needsReview(j:Job){
  return !!(j.assigned&&j.workEndedAt&&!archived(j))
}
export function elapsedWork(j:Job,now=Date.now()){
  const seconds=j.workStartedAt?Math.max(0,Math.floor(((j.workEndedAt||now)-j.workStartedAt)/1000)):0
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
export const stepNotice:Record<WorkerStep,string>={
  depart:'Journey started',arrive:'Worker arrived',verify:'Arrival verified',
  start_work:'Work started',finish_work:'Waiting for customer confirmation'
}
// Used only by the local demos. The signed-in and role-code pilots validate in PostgreSQL.
export function advanceJob(j:Job,step:WorkerStep,code='',issueCode=true,now=Date.now()){
  if(step!==nextStep(j))throw Error('The job status changed. Check the booking again.')
  if(step==='depart')j.departed=now
  if(step==='arrive'){
    j.arrivedAt=now
    if(issueCode)j.arrivalCode=String(crypto.getRandomValues(new Uint32Array(1))[0]%10000).padStart(4,'0')
  }
  if(step==='verify'){
    if(j.retryAt&&j.retryAt>now)throw Error('Too many attempts. Wait a minute before trying again.')
    if(!j.arrivalCode||j.arrivalCode!==code){
      j.attempts=(j.attempts||0)+1
      if(j.attempts>=5){j.attempts=0;j.retryAt=now+60000}
      throw Error(j.retryAt&&j.retryAt>now?'Too many attempts. Wait a minute before trying again.':'Incorrect code. Ask the customer to check the four digits.')
    }
    delete j.attempts;delete j.retryAt;delete j.arrivalCode
    j.verifiedAt=now
  }
  if(step==='start_work'){
    if(db.jobs.some(x=>x.assigned===j.assigned&&nextStep(x)==='finish_work'))throw Error('Finish the active job before starting another.')
    j.workStartedAt=now
  }
  if(step==='finish_work')j.workEndedAt=Math.max(now,j.workStartedAt!)
}
export function acknowledge(j:Job,review:Review){
  if(!needsReview(j)||!Number.isInteger(review.rating)||review.rating<1||review.rating>5||review.comment.length>600)
    throw Error('A rating from 1 to 5 is required to confirm finished work.')
  j.review=review
  j.completedAt=Date.now()
  j.completed=today()
}

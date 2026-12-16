import { phoneAlerts, callNotice } from './notices.ts'
import { sendPair } from './pair.ts'
import { cloudAction } from './cloud.ts'
import { db, sharedWork, paired, uid, canContact, providerName, type Job } from './model.ts'
import { esc, icon } from './views.ts'
import { stopRecording } from './media.ts'

export type Signal={type:'ring'|'accept'|'sdp'|'ice'|'end',id:string,job:string,from:string,to:string,
  description?:RTCSessionDescriptionInit,candidate?:RTCIceCandidateInit}
type Session={id:string,job:string,from:string,to:string,pc?:RTCPeerConnection,
  audio?:MediaStream,ice:RTCIceCandidateInit[],silence?:()=>void,timer:number,connected?:number,phase:string}
const callBox=document.querySelector<HTMLDialogElement>('#call')!
const localLine=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('hepaura-calls'):null
let line:Session|undefined
function signal(c:Session,type:Signal['type'],payload:Partial<Signal>={}){
  const message:Signal={job:c.job,id:c.id,from:c.from,to:c.to,type,...payload}
  if(sharedWork){
    void cloudAction('signal',{id:c.job,signal:{id:c.id,type,...payload}}).catch(()=>{
      if(line===c)endCall('Could not connect. Check your network and booking status.',true)
    })
  }else if(paired)sendPair('call',c.job,message)
  else localLine?.postMessage(message)
}
function callLabel(job:Job){
  return job.owner===db.session?providerName(job):job.customer||db.users.find(u=>u.id===job.owner)?.name||'Customer'
}
function statusText(text:string){
  const status=callBox.querySelector('.call-status')
  if(status)status.textContent=text
}
// A short rising phrase for incoming calls and a double ringback for the caller.
function startRinging(incoming:boolean){
  try{
    const ctx=new AudioContext()
    void ctx.resume().catch(()=>{})
    const play=(at:number,hz:number,duration:number)=>{
      const tone=ctx.createOscillator(),gain=ctx.createGain()
      tone.frequency.value=hz
      gain.gain.setValueAtTime(0,at)
      gain.gain.linearRampToValueAtTime(incoming ? .115 : .055,at+.025)
      gain.gain.setValueAtTime(incoming ? .115 : .055,at+duration*.62)
      gain.gain.exponentialRampToValueAtTime(.0001,at+duration)
      tone.connect(gain).connect(ctx.destination)
      tone.start(at);tone.stop(at+duration)
    }
    for(let t=ctx.currentTime,end=t+30;t<end;t+=incoming?2.8:3.6){
      if(incoming)[523,659,784,1047,784].forEach((hz,i)=>play(t+i*.18,hz,.32))
      else for(const hz of [425,450]){play(t,hz,.36);play(t+.58,hz,.36)}
    }
    return ()=>{void ctx.close().catch(()=>{})}
  }catch{return undefined}
}
function silenceRing(c:Session){
  c.silence?.()
  c.silence=undefined
  phoneAlerts?.stopRing()
}
function dispose(c:Session){
  silenceRing(c)
  clearTimeout(c.timer)
  c.audio?.getTracks().forEach(t=>t.stop())
  c.pc?.close()
  callBox.querySelector('audio')?.pause()
}
export function endCall(reason='',remote=false){
  const c=line
  line=undefined
  if(c){
    if(!remote)signal(c,'end')
    const j=db.jobs.find(x=>x.id===c.job)
    if(j&&db.session===c.from&&c.phase==='incoming'&&(remote||reason))callNotice(j,c.id+'-missed','Missed call')
    dispose(c)
  }
  if(reason&&callBox.open){
    statusText(reason)
    callBox.querySelector('.call-actions')!.innerHTML='<button class="primary yellow" data-phone="end">Close</button>'
  }else{callBox.close();callBox.innerHTML=''}
}
export function validateCall(){
  if(!line)return
  const job=db.jobs.find(j=>j.id===line?.job)
  if(!job?.testPaid||!canContact(job))endCall()
}
function openLine(j:Job,incoming?:Signal){
  stopRecording()
  const c:Session={job:j.id,id:incoming?.id||uid(),from:db.session,to:j.owner===db.session?j.assigned!:j.owner,
    ice:[],timer:0,phase:incoming?'incoming':'ringing'}
  line=c
  c.silence=startRinging(!!incoming)
  if(incoming)callNotice(j,c.id,'Incoming call',true)
  callBox.innerHTML=`<div class="call-icon">${icon('Phone',32)}</div><h2>${esc(callLabel(j))}</h2>
    <p class="call-status" role="status">${incoming?'Incoming audio call':'Calling…'}</p>
    <audio autoplay playsinline></audio>
    <div class="call-actions">
    ${incoming?'<button class="primary yellow" data-phone="answer">Answer</button>':''}
    <button class="primary red" data-phone="end">${icon('PhoneOff',18)} ${incoming?'Decline':'Hang up'}</button></div>`
  if(!callBox.open)callBox.showModal()
  c.timer=window.setTimeout(()=>{if(line===c)endCall('No answer. Both people need to have HelpAura open.')},30000)
  return c
}
export function callJob(id:string){
  const job=db.jobs.find(j=>j.id===id)
  if(!job?.testPaid||!canContact(job)||line)return
  const c=openLine(job)
  if((!paired&&!sharedWork&&!localLine)||!window.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia){
    endCall('Audio calling is unavailable in this browser.');return
  }
  signal(c,'ring')
}
async function connect(c:Session,caller:boolean){
  if(line!==c||c.pc||c.phase==='connecting')return
  silenceRing(c)
  c.phase='connecting'
  statusText('Connecting audio…')
  try{
    const mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
    if(line!==c){mic.getTracks().forEach(t=>t.stop());return}
    c.audio=mic
    const pc=c.pc=new RTCPeerConnection(sharedWork?{iceServers:[{urls:'stun:stun.l.google.com:19302'}]}:{})
    const remote=callBox.querySelector('audio')!
    pc.ontrack=e=>{
      remote.srcObject=e.streams[0]||new MediaStream([e.track])
      void remote.play().catch(()=>{remote.controls=true})
    }
    pc.onicecandidate=e=>{if(line===c&&e.candidate)signal(c,'ice',{candidate:e.candidate.toJSON()})}
    pc.onconnectionstatechange=()=>{
      if(line!==c)return
      if(pc.connectionState==='connected'&&!c.connected){
        clearTimeout(c.timer)
        c.connected=Date.now()
        const tick=()=>{
          const t=Math.floor((Date.now()-c.connected!)/1000)
          statusText('Connected · '+Math.floor(t/60)+':'+String(t%60).padStart(2,'0'))
        }
        tick()
        c.timer=window.setInterval(tick,1000)
      }
      if(['failed','closed','disconnected'].includes(pc.connectionState))endCall('Call ended')
    }
    mic.getTracks().forEach(t=>pc.addTrack(t,mic))
    callBox.querySelector('.call-actions')!.innerHTML=`<button class="primary yellow" data-phone="mute">${icon('MicOff',17)} Mute</button><button class="primary red" data-phone="end">${icon('PhoneOff',18)} Hang up</button>`
    if(!caller){signal(c,'accept');return}
    await pc.setLocalDescription(await pc.createOffer())
    if(line===c)signal(c,'sdp',{description:pc.localDescription!.toJSON()})
  }catch{if(line===c)endCall('Could not start audio. Check microphone permission.')}
}
export async function receiveSignal(m:Signal){
  if(m.to!==db.session)return
  const job=db.jobs.find(j=>j.id===m.job)
  if(!job?.testPaid||!canContact(job)||m.from!==(db.session===job.owner?job.assigned:job.owner))return
  if(m.type==='ring'){
    if(!line)openLine(job,m)
    return
  }
  const c=line
  if(!c||m.id!==c.id||c.job!==m.job)return
  if(m.type==='end')return endCall('Call ended',true)
  if(m.type==='accept'&&c.phase==='ringing')return connect(c,true)
  const pc=c.pc
  if(!pc)return
  try{
    if(m.type==='ice'&&m.candidate){
      if(pc.remoteDescription)await pc.addIceCandidate(m.candidate)
      else c.ice.push(m.candidate)
    }else if(m.type==='sdp'&&m.description){
      await pc.setRemoteDescription(m.description)
      for(const candidate of c.ice.splice(0))await pc.addIceCandidate(candidate)
      if(m.description.type==='offer'){
        await pc.setLocalDescription(await pc.createAnswer())
        if(line===c)signal(c,'sdp',{description:pc.localDescription!.toJSON()})
      }
    }
  }catch{if(line===c)endCall('Audio connection failed. Try calling again.')}
}
if(localLine)localLine.onmessage=e=>{if(!paired&&!sharedWork)void receiveSignal(e.data)}
callBox.addEventListener('cancel',e=>{e.preventDefault();endCall()})
callBox.addEventListener('click',e=>{
  const btn=(e.target as Element).closest<HTMLElement>('[data-phone]')
  if(!btn)return
  if(btn.dataset.phone==='answer'&&line)void connect(line,false)
  if(btn.dataset.phone==='end')endCall()
  if(btn.dataset.phone==='mute'&&line?.audio){
    const track=line.audio.getAudioTracks()[0]
    track.enabled=!track.enabled
    btn.innerHTML=track.enabled?icon('MicOff',17)+' Mute':icon('Mic',17)+' Unmute'
  }
})
window.addEventListener('pagehide',()=>endCall())

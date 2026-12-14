import { paired, uid, type Role } from './model.ts'

// Android can relay the initial descriptions over local Wi-Fi. Other builds use manual codes.
type PairWindow=Window & {
  HelpAuraWifi?:{command:(op:string,id:string,value:string)=>void},
  helpAuraPair?:(id:string,event:string,data:string)=>void
}
const pairWindow=window as PairWindow
export const wifiAvailable=!!pairWindow.HelpAuraWifi
let stopWifi:(()=>void)|undefined
type Packet={kind:string,id:string,data:unknown}
let peer:RTCPeerConnection|undefined, pipe:RTCDataChannel|undefined
let timeout=0
export function leavePair(){
  stopWifi?.()
  clearTimeout(timeout)
  const old=peer
  peer=undefined
  pipe=undefined
  old?.close()
}
// Leave headroom for the next photo, voice note and job packet on a slow link.
export async function waitForMediaBuffer(){
  const link=pipe,until=Date.now()+20000
  while(link?.readyState==='open'&&link.bufferedAmount>4000000&&Date.now()<until){
    await new Promise(resolve=>setTimeout(resolve,80))
  }
  if(!link||link!==pipe||link.readyState!=='open'||link.bufferedAmount>4000000)
    throw Error('Photo transfer paused. Check the paired device and try again.')
}
export function sendPair(kind:string,id:string,data:unknown=null){
  if(!paired)return
  if(!pipe||pipe.readyState!=='open')return
  try{
    const json=JSON.stringify({kind,id,data})
    if(json.length>5000000||pipe.bufferedAmount>12000000)throw Error()
    for(let i=0;i<json.length;){
      let end=Math.min(json.length,i+8000)
      if(/[\uD800-\uDBFF]/.test(json[end-1]))end--
      pipe.send(json.slice(i,end))
      i=end
    }
    pipe.send('')
  }catch{pipe.close()}
}
export function pairing(role:Role,connected:()=>void,receive:(p:Packet)=>void,disconnected:()=>void){
  leavePair()
  const form=document.querySelector<HTMLElement>('#pairing')!
  const note=form.querySelector<HTMLElement>('small')!
  const code=form.querySelector<HTMLTextAreaElement>('[name=outgoing]')!
  const input=form.querySelector<HTMLTextAreaElement>('[name=incoming]')!
  const go=form.querySelector<HTMLButtonElement>('.primary')!
  const customer=role==='customer'
  const wifi=wifiAvailable&&form.dataset.mode==='wifi'
  const session=uid()
  const command=(op:string,value='')=>pairWindow.HelpAuraWifi!.command(op,session,value)
  if(wifi){
    stopWifi=()=>{
      command('stop')
      delete pairWindow.helpAuraPair
      stopWifi=undefined
    }
    pairWindow.helpAuraPair=async(id,event,data)=>{
      const pc=peer
      if(id!==session||!pc||!form.isConnected)return
      try{
        if(event==='invite'&&customer){
          code.value=data
          code.closest('section')!.hidden=false
          note.textContent='Share this code privately with the worker. Leave this window open.'
          go.hidden=true
        }else if(event==='offer'&&!customer){
          await pc.setRemoteDescription({type:'offer',sdp:atob(data)})
          await createCode(pc)
        }else if(event==='answer'&&customer){
          note.textContent='Worker joined. Connecting…'
          await pc.setRemoteDescription({type:'answer',sdp:atob(data)})
        }else failure()
      }catch{if(peer===pc)failure()}
    }
  }
  function failure(){
    leavePair()
    if(paired)return disconnected()
    note.textContent='Unable to pair. Check Wi-Fi and reopen this sheet for new codes.'
    go.disabled=true
  }
  function acceptChannel(pc:RTCPeerConnection,dc:RTCDataChannel){
    if(peer!==pc||pipe||dc.label!=='hepaura'){dc.close();return}
    pipe=dc
    let buffer=''
    dc.onopen=()=>{
      if(peer!==pc||!form.isConnected)return
      clearTimeout(timeout)
      stopWifi?.()
      connected()
    }
    dc.onmessage=e=>{
      if(!paired||peer!==pc)return
      try{
        if(typeof e.data!=='string'||buffer.length+e.data.length>5000000)throw Error()
        if(e.data){buffer+=e.data;return}
        const packet=JSON.parse(buffer)
        buffer=''
        receive(packet)
      }catch{failure()}
    }
    dc.onclose=()=>{if(peer===pc)failure()}
  }
  form.querySelector('button.copy')!.addEventListener('click',async()=>{
    code.select()
    try{await navigator.clipboard.writeText(code.value);note.textContent='Code copied. Share it privately with the other device.'}
    catch{note.textContent='Select the code and use Copy.'}
  })
  async function createCode(pc:RTCPeerConnection){
    const ready=new Promise<void>(resolve=>{
      pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')resolve()}
      window.setTimeout(resolve,4500)
    })
    await pc.setLocalDescription(customer?await pc.createOffer():await pc.createAnswer())
    await ready
    if(peer!==pc)return
    const sdp=pc.localDescription!.sdp
    if(!sdp.includes('a=candidate:'))throw Error()
    if(wifi){
      command(customer?'host':'reply',btoa(sdp))
      return
    }
    code.value=btoa(sdp)
    code.closest('section')!.hidden=false
    note.textContent=customer?'Send your invite, then paste the reply below.':'Send your reply to the customer. Keep this sheet open.'
    if(customer){input.closest('label')!.hidden=false;go.textContent='Connect';go.disabled=false}
    else{input.closest('label')!.hidden=true;go.hidden=true}
  }
  go.onclick=async()=>{
    go.disabled=true
    note.textContent='Connecting…'
    try{
      if(!peer){
        const pc=peer=new RTCPeerConnection()
        pc.onconnectionstatechange=()=>{
          if(peer===pc&&['closed','failed'].includes(pc.connectionState))failure()
        }
        timeout=window.setTimeout(failure,180000)
        if(customer)acceptChannel(pc,pc.createDataChannel('hepaura'))
        else{
          pc.ondatachannel=e=>acceptChannel(pc,e.channel)
          if(wifi){
            const token=input.value.trim()
            if(!/^[A-Za-z0-9_-]{30}$/.test(token))throw Error()
            command('join',token)
            return
          }
          await pc.setRemoteDescription({type:'offer',sdp:atob(input.value.trim())})
        }
        await createCode(pc)
      }else if(customer)await peer.setRemoteDescription({type:'answer',sdp:atob(input.value.trim())})
    }catch{if(form.isConnected)failure()}
  }
}

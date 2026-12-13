import { paired, type Role } from './model.ts'

// A private, temporary demo between two devices. No discovery or remote signalling service.
type Packet={kind:string,id:string,data:unknown}
let peer:RTCPeerConnection|undefined, pipe:RTCDataChannel|undefined
let timeout=0
export function leavePair(){
  clearTimeout(timeout)
  const old=peer
  peer=undefined
  pipe=undefined
  old?.close()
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
          await pc.setRemoteDescription({type:'offer',sdp:atob(input.value.trim())})
        }
        await createCode(pc)
      }else if(customer)await peer.setRemoteDescription({type:'answer',sdp:atob(input.value.trim())})
    }catch{if(form.isConnected)failure()}
  }
}

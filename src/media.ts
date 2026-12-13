import { sendPair } from './pair.ts'
import { paired, uid, type Job } from './model.ts'
import { icon, button } from './views.ts'

const temporary=new Map<string,Blob>()
export function receiveMedia(id:string,data:unknown){
  if(temporary.has(id)||!/^[a-f0-9]{32}$/.test(id)||typeof data!=='string'||temporary.size>=80)return
  const parts=data.split(',')
  if(!/^data:(image\/jpeg|audio\/(webm|mp4|ogg))(;codecs=[a-z0-9.\-"]+)?;base64$/i.test(parts[0]))return
  const bytes=Uint8Array.from(atob(parts[1]),x=>x.charCodeAt(0))
  temporary.set(id,new Blob([bytes],{type:parts[0].slice(5).split(';')[0]}))
}
let mediaDB:Promise<IDBDatabase>|undefined
function openMedia(){
  if(!mediaDB)mediaDB=new Promise((resolve,reject)=>{
    const r=indexedDB.open('hepaura-media',1)
    r.onupgradeneeded=()=>r.result.createObjectStore('files')
    r.onsuccess=()=>resolve(r.result)
    r.onerror=()=>reject(r.error)
  })
  return mediaDB
}
type Drafts={voice?:Blob,photo?:Blob}
const drafts=new WeakMap<HTMLFormElement,Drafts>()
export function draft(form:HTMLFormElement){
  if(!drafts.has(form))drafts.set(form,{})
  return drafts.get(form)!
}
async function mediaTransaction(fn:(store:IDBObjectStore)=>void){
  const db=await openMedia()
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('files','readwrite')
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error)
    fn(tx.objectStore('files'))
  })
}
export async function persistDraft(form:HTMLFormElement){
  const media=draft(form)
  const ids:{voice?:string,photo?:string}={}
  if(paired){
    for(const kind of ['photo','voice'] as const){
      const blob=media[kind]
      if(!blob)continue
      if(temporary.size>=80||blob.size>3500000)throw Error('Media limit reached for this session.')
      const data=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(String(reader.result))
        reader.onerror=()=>reject(reader.error)
        reader.readAsDataURL(blob)
      })
      const id=ids[kind]=uid()
      temporary.set(id,blob)
      sendPair('file',id,data)
    }
    return ids
  }
  if(media.voice||media.photo)await mediaTransaction(store=>{
    if(media.voice){ids.voice=uid();store.put(media.voice,ids.voice)}
    if(media.photo){ids.photo=uid();store.put(media.photo,ids.photo)}
  })
  return ids
}
export function deleteMedia(jobs:Job[]){
  const ids=jobs.flatMap(j=>[j.voice,j.photo,...(j.messages||[]).map(m=>m.voice)]).filter(Boolean)
  if(paired){ids.forEach(id=>temporary.delete(id!));return}
  if(ids.length)void mediaTransaction(store=>ids.forEach(id=>store.delete(id!))).catch(()=>{})
}
const urls=new Map<Element,string>()
function attach(el:HTMLMediaElement|HTMLImageElement,blob:Blob){
  if(!el.isConnected)return
  const url=URL.createObjectURL(blob)
  urls.set(el,url)
  el.src=url
}
export function refreshMedia(){
  for(const [el,url] of urls)if(!el.isConnected){URL.revokeObjectURL(url);urls.delete(el)}
  document.querySelectorAll<HTMLMediaElement|HTMLImageElement>('[data-media]:not([data-ready])').forEach(async el=>{
    el.dataset.ready='yes'
    try{
      if(paired){
        const blob=temporary.get(el.dataset.media!)
        if(blob)attach(el,blob)
        else el.replaceWith('Attachment unavailable')
        return
      }
      const db=await openMedia()
      const req=db.transaction('files').objectStore('files').get(el.dataset.media!)
      req.onsuccess=()=>{
        if(req.result)attach(el,req.result)
        else el.replaceWith('Attachment unavailable')
      }
    }catch{el.replaceWith('Media storage unavailable')}
  })
}
export function previewDraft(form:HTMLFormElement,kind:'photo'|'voice'){
  const section=form.querySelector('.'+kind+'-input')!
  const area=section.querySelector('.preview')!
  const file=draft(form)[kind]
  area.innerHTML=''
  section.querySelector('.media-status')!.textContent=''
  const upload=section.querySelector<HTMLElement>('.upload')
  if(upload)upload.hidden=!!file
  if(file){
    area.innerHTML=(kind==='photo'?'<img alt="Issue preview" class="attached">':'<audio controls aria-label="Review recording"></audio>')+
      button('discard:'+kind,icon('Trash2',15)+' Remove','line danger')
    attach(area.querySelector<HTMLMediaElement|HTMLImageElement>('img,audio')!,file)
  }
  refreshMedia()
}
export function discard(form:HTMLFormElement,kind:string){
  if(kind==='photo'||kind==='voice'){
    delete draft(form)[kind]
    previewDraft(form,kind)
  }
}
export async function addPhoto(input:HTMLInputElement){
  const file=input.files?.[0],form=input.form!
  if(!file)return
  input.value=''
  const status=form.querySelector('.photo-input .media-status')!
  status.textContent='Preparing image…'
  input.disabled=true
  try{
    if(!file.type.startsWith('image/')||file.size>20*1024*1024)throw Error()
    const img=new Image(),url=URL.createObjectURL(file)
    try{img.src=url;await img.decode()}finally{URL.revokeObjectURL(url)}
    const factor=Math.min(1,(form.id==='edit'?320:1440)/Math.max(img.naturalWidth,img.naturalHeight))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(img.naturalWidth*factor))
    canvas.height=Math.max(1,Math.round(img.naturalHeight*factor))
    canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height)
    if(form.id==='edit'){
      const photo=canvas.toDataURL('image/jpeg',0.8)
      form.querySelector<HTMLInputElement>('[name=portrait]')!.value=photo
      const avatar=form.querySelector<HTMLElement>('.avatar')!
      const img=new Image()
      img.alt='Profile photo';img.src=photo
      avatar.replaceChildren(img)
      return
    }
    draft(form).photo=await new Promise<Blob>((ok,no)=>canvas.toBlob(b=>b?ok(b):no(),'image/jpeg',0.84))
    previewDraft(form,'photo')
  }catch{status.textContent='Choose a supported image up to 20 MB.'}
  finally{input.disabled=false}
}
let recording:{form:HTMLFormElement,stop:()=>void}|undefined
export function stopRecording(){recording?.stop()}
export function mediaPending(form:HTMLFormElement){
  return !!form.querySelector('[data-busy],input[type=file]:disabled')
}
export async function record(form:HTMLFormElement,btn:HTMLElement){
  if(recording){stopRecording();return}
  if(btn.dataset.busy)return
  const status=form.querySelector('.voice-input .media-status')!
  let stream:MediaStream|undefined, timer=0
  function cleanup(){
    stream?.getTracks().forEach(t=>t.stop())
    clearInterval(timer)
    recording=undefined
    delete btn.dataset.busy
    btn.innerHTML=icon('Mic',17)+' Record'
    btn.classList.remove('red')
  }
  btn.dataset.busy='yes'
  status.textContent='Waiting for microphone…'
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:true})
    if(!form.isConnected){cleanup();return}
    const recorder=new MediaRecorder(stream,{audioBitsPerSecond:48000})
    const pieces:Blob[]=[]
    recorder.ondataavailable=e=>{if(e.data.size)pieces.push(e.data)}
    recorder.onstop=()=>{
      cleanup()
      if(!form.isConnected)return
      if(!pieces.length){status.textContent='No audio captured. Try again.';return}
      draft(form).voice=new Blob(pieces,{type:recorder.mimeType||pieces[0].type})
      previewDraft(form,'voice')
    }
    recorder.onerror=()=>{cleanup();status.textContent='Could not record. Please try again.'}
    recorder.start()
    recording={form,stop:()=>{if(recorder.state==='recording')recorder.stop()}}
    btn.classList.add('red')
    btn.innerHTML=icon('Square',15,'fill')+' Stop'
    const start=Date.now()
    const tick=()=>{
      const sec=Math.floor((Date.now()-start)/1000)
      status.textContent='Recording · '+sec+'s / 60s'
      if(sec>=60)stopRecording()
    }
    tick();timer=window.setInterval(tick,250)
  }catch{cleanup();status.textContent='Microphone unavailable. Allow microphone access in a supported app or secure browser.'}
}
window.addEventListener('pagehide',stopRecording)
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopRecording()})

export async function storeProofs(files:{id:string,file:File}[]){
  if(paired){for(const entry of files)temporary.set(entry.id,entry.file);return}
  if(files.length)await mediaTransaction(store=>{
    for(const entry of files)store.put(entry.file,'proof:'+entry.id)
  })
}
export async function removeProofs(files:{id:string}[]){
  if(paired){for(const entry of files)temporary.delete(entry.id);return}
  if(files.length)await mediaTransaction(store=>{
    for(const entry of files)store.delete('proof:'+entry.id)
  })
}

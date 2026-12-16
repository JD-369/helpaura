import { sendPair, waitForMediaBuffer } from './pair.ts'
import { sharedFile } from './cloud.ts'
import { sharedWork, solo, paired, uid, type Job } from './model.ts'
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
export function openMedia(){
  if(!mediaDB)mediaDB=new Promise((resolve,reject)=>{
    const r=indexedDB.open('hepaura-media',1)
    r.onupgradeneeded=()=>r.result.createObjectStore('files')
    r.onsuccess=()=>resolve(r.result)
    r.onerror=()=>reject(r.error)
  })
  return mediaDB
}
type Drafts={voice?:Blob,photo?:Blob,extraPhotos?:Blob[]}
const drafts=new WeakMap<HTMLFormElement,Drafts>()
export function draft(form:HTMLFormElement){
  if(!drafts.has(form))drafts.set(form,{})
  return drafts.get(form)!
}
export async function mediaTransaction(fn:(store:IDBObjectStore)=>void){
  const db=await openMedia()
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('files','readwrite')
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error)
    fn(tx.objectStore('files'))
  })
}
type Attachments={voice?:string,photo?:string,extraPhotos?:string[]}
export const maxPhotos=6
function photoList(media:Drafts){
  return media.photo?[media.photo,...(media.extraPhotos||[])]:[]
}
function setPhotos(form:HTMLFormElement,photos:Blob[]){
  const media=draft(form)
  media.photo=photos[0]
  media.extraPhotos=photos.slice(1)
  previewDraft(form,'photo')
}
function appendPhoto(form:HTMLFormElement,blob:Blob){
  const photos=photoList(draft(form))
  if(photos.length<maxPhotos)setPhotos(form,[...photos,blob])
}
function encodeFile(file:Blob){
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(Error('Could not read the attachment.'))
    reader.readAsDataURL(file)
  })
}
async function prepareFiles(form:HTMLFormElement,store:(file:Blob)=>Promise<string>){
  const media=draft(form),files:Attachments={}
  if(media.voice)files.voice=await store(media.voice)
  if(media.photo)files.photo=await store(media.photo)
  if(media.extraPhotos?.length){
    files.extraPhotos=[]
    for(const file of media.extraPhotos)files.extraPhotos.push(await store(file))
  }
  return files
}
export function sharedDraft(form:HTMLFormElement){
  return prepareFiles(form,file=>{
    if(file.size>1799900)throw Error('Attachment too large. Try a smaller photo or shorter recording.')
    return encodeFile(file)
  })
}
export async function persistDraft(form:HTMLFormElement){
  const pending=new Map<string,Blob>()
  const ids=await prepareFiles(form,async file=>{
    const id=uid()
    pending.set(id,file)
    return id
  })
  if(paired){
    if(temporary.size+pending.size>80||Array.from(pending.values()).some(b=>b.size>3500000))
      throw Error('Media limit reached for this session.')
    for(const [id,blob] of pending){
      const data=await encodeFile(blob)
      if(!solo)await waitForMediaBuffer()
      temporary.set(id,blob)
      sendPair('file',id,data)
    }
  }else if(pending.size)await mediaTransaction(store=>pending.forEach((blob,id)=>store.put(blob,id)))
  return ids
}
export function deleteMedia(jobs:Job[]){
  if(sharedWork)return
  const ids=jobs.flatMap(j=>[j.voice,j.photo,...(j.extraPhotos||[]),j.review?.photo,...(j.messages||[]).map(m=>m.voice)]).filter(Boolean)
  if(paired){ids.forEach(id=>temporary.delete(id!));return}
  if(ids.length)void mediaTransaction(store=>ids.forEach(id=>store.delete(id!))).catch(()=>{})
}
export function voicePlayer(id=''){
  return `<span class="note-player"><button type="button" aria-label="Play voice note">▶</button>
    <progress value="0" max="1" aria-label="Voice note progress"></progress><time>0:00</time>
    <audio preload="auto" hidden controlslist="nodownload noplaybackrate noremoteplayback" ${id?'data-media="'+id+'"':''}></audio></span>`
}
function bindVoice(audio:HTMLAudioElement,blob:Blob){
  const player=audio.closest('.note-player')!
  const clock=player.querySelector('time')!,progress=player.querySelector('progress')!
  const toggle=player.querySelector('button')!
  let seconds=0
  const valid=(v:number)=>Number.isFinite(v)&&v>0&&v<=65
  function update(){
    const position=valid(audio.currentTime)?audio.currentTime:0
    const total=seconds||(valid(audio.duration)?audio.duration:0)
    const time=audio.paused&&!position||audio.ended?Math.ceil(total):Math.floor(position)
    clock.textContent=Math.floor(time/60)+':'+String(time%60).padStart(2,'0')
    progress.value=total&&!audio.ended?Math.min(1,position/total):0
    toggle.textContent=audio.paused?'▶':'Ⅱ'
    toggle.setAttribute('aria-label',audio.paused?'Play voice note':'Pause voice note')
  }
  for(const event of ['play','pause','timeupdate','durationchange','ended'])audio.addEventListener(event,update)
  toggle.onclick=()=>{
    if(!audio.paused)return audio.pause()
    for(const other of document.querySelectorAll<HTMLAudioElement>('.note-player audio'))if(other!==audio)other.pause()
    void audio.play().catch(()=>{clock.textContent='Unavailable'})
  }
  audio.oncontextmenu=e=>e.preventDefault()
  // MediaRecorder WebM streams often have no reliable duration in their container.
  // Decode a bounded voice note and use the actual sample count instead.
  void blob.arrayBuffer().then(bytes=>new OfflineAudioContext(1,1,16000).decodeAudioData(bytes))
    .then(decoded=>{if(valid(decoded.duration)){seconds=decoded.duration;update()}}).catch(()=>update())
}
const urls=new Map<Element,string>()
function attach(el:HTMLMediaElement|HTMLImageElement,blob:Blob){
  if(!el.isConnected)return
  const url=URL.createObjectURL(blob)
  urls.set(el,url)
  if(el instanceof HTMLAudioElement)bindVoice(el,blob)
  el.src=url
}
export function refreshMedia(){
  for(const [el,url] of urls)if(!el.isConnected){if(el instanceof HTMLAudioElement)el.pause();URL.revokeObjectURL(url);urls.delete(el)}
  document.querySelectorAll<HTMLMediaElement|HTMLImageElement>('[data-media]:not([data-ready])').forEach(async el=>{
    el.dataset.ready='yes'
    try{
      if(sharedWork){
        const data=await sharedFile(el.dataset.media!)
        if(!el.isConnected)return
        const [header,base64]=data.split(',')
        attach(el,new Blob([Uint8Array.from(atob(base64),x=>x.charCodeAt(0))],{type:header.slice(5).split(';')[0]}))
        return
      }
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
  const upload=section.querySelector<HTMLElement>('.photo-actions')
  if(kind==='photo'&&section.querySelector('input[multiple]')){
    const photos=photoList(draft(form))
    if(upload)upload.hidden=photos.length>=maxPhotos
    section.querySelector('.photo-count')!.textContent=photos.length+' / '+maxPhotos
    photos.forEach((blob,i)=>{
      const tile=document.createElement('div')
      tile.className='photo-tile'
      tile.innerHTML='<img alt="Photo '+(i+1)+'">'+button('drop-photo:'+i,icon('X',15),'drop-photo','Remove photo '+(i+1))
      area.append(tile)
      attach(tile.querySelector('img')!,blob)
    })
    refreshMedia()
    return
  }
  if(upload)upload.hidden=!!file
  if(file){
    area.innerHTML=(kind==='photo'?'<img alt="Issue preview" class="attached">':voicePlayer())+
      button('discard:'+kind,icon('Trash2',15)+' Remove','line danger')
    attach(area.querySelector<HTMLMediaElement|HTMLImageElement>('img,audio')!,file)
  }
  refreshMedia()
}
export function removePhoto(form:HTMLFormElement,index:number){
  setPhotos(form,photoList(draft(form)).filter((_,i)=>i!==index))
}
export function discard(form:HTMLFormElement,kind:string){
  if(kind==='photo'||kind==='voice'){
    delete draft(form)[kind]
    previewDraft(form,kind)
  }
}
export async function addPhoto(input:HTMLInputElement){
  const multiple=input.multiple
  const selected=Array.from(input.files||[]),form=input.form!
  if(!selected.length)return
  input.value=''
  const status=form.querySelector('.photo-input .media-status')!
  const remaining=multiple?maxPhotos-photoList(draft(form)).length:1
  if(selected.length>remaining){
    status.textContent='Choose up to '+remaining+' more '+(remaining===1?'photo.':'photos.')
    return
  }
  status.textContent='Preparing photos…'
  input.disabled=true
  const cameraBtn=form.querySelector<HTMLButtonElement>('.photo-actions [data-act=camera]')
  if(cameraBtn)cameraBtn.disabled=true
  let errors=0
  for(const file of selected)try{
    if(!form.isConnected)break
    if(!file.type.startsWith('image/')||file.size>20*1024*1024)throw Error()
    const img=new Image(),url=URL.createObjectURL(file)
    try{img.src=url;await img.decode()}finally{URL.revokeObjectURL(url)}
    const profile=form.id==='edit'||form.id==='register'
    const factor=Math.min(1,(profile?192:1440)/Math.max(img.naturalWidth,img.naturalHeight))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(img.naturalWidth*factor))
    canvas.height=Math.max(1,Math.round(img.naturalHeight*factor))
    canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height)
    if(profile){
      const photo=canvas.toDataURL('image/jpeg',0.8)
      form.querySelector<HTMLInputElement>('[name=portrait]')!.value=photo
      const avatar=form.querySelector<HTMLElement>('.avatar')!
      const portrait=new Image()
      portrait.alt='Profile photo';portrait.src=photo
      avatar.replaceChildren(portrait)
      const share=form.querySelector<HTMLInputElement>('[name=sharePortrait]')
      if(share)share.checked=true
    }else appendPhoto(form,await new Promise<Blob>((ok,no)=>canvas.toBlob(b=>b?ok(b):no(),'image/jpeg',0.84)))
  }catch{errors++}
  input.disabled=false
  if(cameraBtn)cameraBtn.disabled=false
  status.textContent=errors?'Some images could not be added. Choose supported images up to 20 MB each.':''
}
let recording:{form:HTMLFormElement,stop:()=>void}|undefined
export function stopRecording(){recording?.stop()}
export function mediaPending(form:HTMLFormElement){
  return !!form.querySelector('[data-busy],input[name=photo]:disabled')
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

type CameraSession={form:HTMLFormElement,section:HTMLElement,stream?:MediaStream,front?:boolean,photo?:Blob}
let camera:CameraSession|undefined
export function closeCamera(){
  if(!camera)return
  const {section,stream}=camera
  camera=undefined
  stream?.getTracks().forEach(track=>track.stop())
  section.querySelector('video')!.srcObject=null
  const image=section.querySelector<HTMLImageElement>('.viewfinder img')
  if(image){URL.revokeObjectURL(image.src);image.remove()}
  section.querySelector<HTMLElement>('.camera-view')!.hidden=true
  section.querySelector<HTMLElement>('.camera-consent')!.hidden=true
  section.querySelector<HTMLElement>('.photo-actions')!.hidden=false
  section.querySelector('.media-status')!.textContent=''
  delete section.dataset.busy
}
export function askCamera(el:HTMLElement){
  closeCamera()
  const section=el.closest<HTMLElement>('.camera-input')!
  camera={form:el.closest('form')!,section}
  section.querySelector<HTMLElement>('.photo-actions')!.hidden=true
  section.querySelector('.media-status')!.textContent=''
  const prompt=section.querySelector<HTMLElement>('.camera-consent')!
  prompt.hidden=false
  prompt.querySelector<HTMLButtonElement>('[data-act=camera-allow]')!.focus({preventScroll:true})
  prompt.scrollIntoView({block:'nearest'})
}
export async function startCamera(flip=false){
  if(!camera)return
  const {form,section}=camera
  const front=flip?!camera.front:camera.front
  // Release the existing lens before asking Android for the other one.
  closeCamera()
  const active:CameraSession={form,section,front}
  camera=active
  const panel=section.querySelector<HTMLElement>('.camera-view')!
  const video=panel.querySelector('video')!
  const status=section.querySelector('.media-status')!
  const capture=panel.querySelector<HTMLButtonElement>('[data-act=capture]')!
  const swap=panel.querySelector<HTMLButtonElement>('[data-act=camera-flip]')!
  capture.disabled=true
  swap.hidden=true
  section.querySelector<HTMLElement>('.photo-actions')!.hidden=true
  panel.querySelector<HTMLElement>('.camera-review')!.hidden=true
  panel.querySelector<HTMLElement>('.camera-live')!.hidden=false
  video.hidden=false
  panel.hidden=false
  section.dataset.busy='yes'
  status.textContent='Opening camera…'
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:front?'user':'environment'},width:{ideal:1600},height:{ideal:1200}},audio:false})
    if(camera!==active||!form.isConnected){stream.getTracks().forEach(t=>t.stop());return}
    active.stream=stream
    video.srcObject=stream
    video.style.transform=front?'scaleX(-1)':''
    await video.play()
    if(camera!==active)return
    capture.disabled=false
    status.textContent=''
    panel.scrollIntoView({block:'nearest'})
    const devices=await navigator.mediaDevices.enumerateDevices().catch(()=>[])
    if(camera===active)swap.hidden=devices.filter(d=>d.kind==='videoinput').length<2
  }catch(err){
    if(camera!==active)return
    closeCamera()
    status.textContent=err instanceof DOMException&&err.name==='NotAllowedError'?
      'Camera access is off. Allow it in settings or choose a file.':
      'Could not open the camera. Close other camera apps and try again, or choose a file.'
  }
}
export async function capturePhoto(){
  const active=camera
  if(!active?.stream)return
  const {section}=active
  const video=section.querySelector('video')!
  if(!video.videoWidth)return
  const shutter=section.querySelector<HTMLButtonElement>('.shutter')!
  shutter.disabled=true
  const canvas=document.createElement('canvas')
  const factor=Math.min(1,1440/Math.max(video.videoWidth,video.videoHeight))
  canvas.width=Math.round(video.videoWidth*factor)
  canvas.height=Math.round(video.videoHeight*factor)
  canvas.getContext('2d')!.drawImage(video,0,0,canvas.width,canvas.height)
  const blob=await new Promise<Blob|null>(ok=>canvas.toBlob(ok,'image/jpeg',0.86))
  if(camera!==active)return
  if(!blob){closeCamera();section.querySelector('.media-status')!.textContent='Could not capture the photo. Try again.';return}
  active.stream.getTracks().forEach(track=>track.stop())
  video.srcObject=null
  video.hidden=true
  active.photo=blob
  const image=new Image()
  image.alt='Captured photo for review'
  image.src=URL.createObjectURL(blob)
  video.after(image)
  section.querySelector<HTMLElement>('.camera-live')!.hidden=true
  section.querySelector<HTMLElement>('.camera-review')!.hidden=false
  section.querySelector<HTMLElement>('[data-act=camera-use]')!.focus({preventScroll:true})
}
export function usePhoto(){
  if(!camera?.photo)return
  const {section,form,photo:blob}=camera
  closeCamera()
  const proof=section.querySelector<HTMLInputElement>('[name=proof0]')
  if(proof){
    // Use the same validation and device-only storage as a selected file.
    try{
      const transfer=new DataTransfer()
      transfer.items.add(new File([blob],'ID-photo.jpg',{type:'image/jpeg'}))
      proof.files=transfer.files
      proof.dispatchEvent(new Event('change',{bubbles:true}))
    }catch{section.querySelector('.media-status')!.textContent='Could not attach this photo. Choose a file instead.'}
    return
  }
  appendPhoto(form,blob)
}
window.addEventListener('pagehide',closeCamera)
document.addEventListener('visibilitychange',()=>{if(document.hidden)closeCamera()})

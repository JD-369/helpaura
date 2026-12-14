import { ui } from './views.ts'

type BookingDrag={
  id:number, startX:number, startY:number, width:number, startPage:number,
  lastX:number, lastTime:number, velocity:number, horizontal:boolean
}

// Share the same interruptible, finger-tracked slide between bookings and emergencies.
export function mountPager(root:HTMLElement,positions:number[]=[],onEmergency?:(show:boolean)=>boolean){
  const pager=root.querySelector<HTMLElement>('.booking-pager')
  if(!pager)return
  const emergency=pager.classList.contains('request-pager')
  const track=pager.querySelector<HTMLElement>('.booking-track')!
  const tabs=Array.from(pager.querySelectorAll<HTMLButtonElement>('[role=tab]'))
  const panels=Array.from(pager.querySelectorAll<HTMLElement>('[role=tabpanel]'))
  let drag:BookingDrag|undefined
  const clamp=(n:number)=>Math.max(0,Math.min(1,n))

  function move(page:number){
    pager!.style.setProperty('--page',String(clamp(page)))
  }
  function selectedPage(){return emergency?ui.requests:ui.past}
  function select(past:boolean){
    if(emergency){
      if(past!==ui.requests&&onEmergency&&!onEmergency(past))past=ui.requests
      ui.requests=past
    }else ui.past=past
    pager!.classList.remove('dragging')
    move(Number(past))
    tabs.forEach((tab,i)=>{
      const active=Boolean(i)===past
      tab.setAttribute('aria-selected',String(active))
      if(emergency){
        tab.classList.toggle('chosen',active)
        tab.setAttribute('aria-pressed',String(active))
      }
      tab.tabIndex=active?0:-1
      panels[i].inert=!active
    })
  }
  select(selectedPage())
  panels.forEach((panel,i)=>panel.scrollTop=positions[i]||0)

  pager.addEventListener('keydown',e=>{
    if(!(e.target as Element).matches('[role=tab]'))return
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    e.preventDefault()
    select(e.key==='ArrowRight'||e.key==='End')
    tabs[Number(selectedPage())].focus({preventScroll:true})
  })

  pager.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||(e.target as Element).closest('audio,video,input,textarea,select,.upload'))return
    // Read the position on screen so a second drag can interrupt a running slide.
    const width=pager.clientWidth
    const offset=pager.getBoundingClientRect().left-track.getBoundingClientRect().left
    drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,width,startPage:clamp(offset/width),
      lastX:e.clientX,lastTime:e.timeStamp,velocity:0,horizontal:false}
  })
  pager.addEventListener('pointermove',e=>{
    const d=drag
    if(!d||e.pointerId!==d.id)return
    const dx=e.clientX-d.startX,dy=e.clientY-d.startY
    if(!d.horizontal){
      if(Math.max(Math.abs(dx),Math.abs(dy))<6)return
      // The browser keeps vertical scrolling and taps on the cards.
      if(Math.abs(dx)<Math.abs(dy)*1.15){drag=undefined;return}
      d.horizontal=true
      pager.setPointerCapture(e.pointerId)
      pager.classList.add('dragging')
    }
    const elapsed=e.timeStamp-d.lastTime
    if(elapsed>0){
      const speed=(e.clientX-d.lastX)/elapsed
      d.velocity=elapsed>75||speed*d.velocity<0?speed:0.6*speed+0.4*d.velocity
      d.lastX=e.clientX
      d.lastTime=e.timeStamp
    }
    move(d.startPage-dx/d.width)
  })
  function finish(e:PointerEvent){
    // A touched card loses its implicit capture when the pager takes over.
    if(e.type==='lostpointercapture'&&e.target!==pager)return
    const d=drag
    if(!d||e.pointerId!==d.id)return
    drag=undefined
    if(!d.horizontal)return
    if(e.type!=='pointerup'){select(selectedPage());return}
    const dx=e.clientX-d.startX
    const page=clamp(d.startPage-dx/d.width)
    const recent=e.timeStamp-d.lastTime<80&&Math.abs(dx)>16
    // A short flick can advance. A held drag settles to the nearest list.
    const flick=recent&&Math.abs(d.velocity)>0.5
    select(flick?d.velocity<0:page>=0.5)
  }
  pager.addEventListener('pointerup',finish)
  pager.addEventListener('pointercancel',finish)
  pager.addEventListener('lostpointercapture',finish)
  return {select,positions:()=>panels.map(panel=>panel.scrollTop)}
}

import { ui, introActions } from './views.ts'

export const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches

export const spring='cubic-bezier(.2,.88,.28,1.13)'
export function enterView(panel:Element|null){
  if(!panel||reduced())return
  panel.animate([{transform:'translate3d(0,12px,0)',opacity:.55},{transform:'none',opacity:1}],{duration:325,easing:spring})
}

// Keep the lens under the finger when a second tap interrupts a spring.
// Only sample layout for a running animation, never during regular refreshes.
export function lensPosition(root:Element){
  const nav=root.querySelector('nav')
  if(!nav)return
  const index=Number(nav.dataset.index)
  const lens=nav.querySelector<HTMLElement>('.nav-lens')
  if(!lens?.getAnimations().length)return index
  const active=nav.querySelector('.active')!.getBoundingClientRect()
  const bounds=lens.getBoundingClientRect()
  return index+(bounds.left+bounds.width/2-active.left)/active.width-.5
}

export function moveLens(root:Element,previous?:number){
  const nav=root.querySelector('nav')
  const lens=nav?.querySelector('.nav-lens')
  if(!nav||!lens||previous===undefined||reduced())return
  const distance=previous-Number(nav.dataset.index)
  if(Math.abs(distance)<.01)return
  const stretch=1.16+Math.abs(distance)*.055
  lens.animate([
    {transform:`translateX(${distance*100}%) scale(1,1)`},
    {transform:`translateX(${distance*46}%) scale(${stretch},.88)`,offset:.32},
    {transform:`translateX(${-Math.sign(distance)*3}%) scale(.96,1.035)`,offset:.73},
    {transform:'translateX(0) scale(1,1)'}
  ],{duration:390,easing:'cubic-bezier(.2,.65,.28,1)'})
}

export function changeStep(step:number){
  const intro=document.querySelector<HTMLElement>('.intro')
  if(!intro)return
  const track=intro.querySelector<HTMLElement>('.intro-track')!
  const old=ui.step
  ui.step=Math.min(track.children.length-1,Math.max(0,step))
  track.classList.remove('following')
  track.style.setProperty('--step',String(ui.step))
  if(old===ui.step)return
  Array.from(track.children).forEach((card,i)=>card.setAttribute('aria-hidden',String(i!==ui.step)))
  intro.querySelectorAll('.dots button').forEach((dot,i)=>{
    dot.setAttribute('aria-current',String(i===ui.step))
    dot.classList.toggle('on',i===ui.step)
  })
  const actions=intro.querySelector<HTMLElement>('.intro-actions')!
  const hadFocus=actions.contains(document.activeElement)
  actions.innerHTML=introActions()
  if(hadFocus)actions.querySelector<HTMLElement>('.primary,.role')?.focus({preventScroll:true})
  if(!reduced()&&(old===2||ui.step===2)){
    actions.getAnimations().forEach(a=>a.cancel())
    actions.animate([{transform:'translateY(14px)',opacity:0},{transform:'none',opacity:1}],
      {duration:325,easing:spring})
  }
}

// Start a fresh three-second hold only once the previous movement has settled.
export function mountOffers(root:HTMLElement){
  const slides=root.querySelector<HTMLElement>('.slides')
  if(!slides)return
  const promo=slides.closest<HTMLElement>('.promo')!
  const pause=promo.querySelector<HTMLButtonElement>('.offer-pause')!
  const dots=promo.querySelectorAll('.dots button')
  const life=new AbortController()
  const opts={signal:life.signal,passive:true}
  let timer=0,held=false,visible=true,paused=reduced()
  function schedule(){
    clearTimeout(timer)
    if(paused||held||!visible||document.hidden||life.signal.aborted)return
    timer=window.setTimeout(()=>{
      if(document.querySelector('dialog[open]')){schedule();return}
      go((ui.offer+1)%dots.length)
    },3000)
  }
  function go(index:number){
    slides!.scrollTo({left:index*slides!.clientWidth,behavior:reduced()?'instant':'smooth'})
    schedule()
  }
  function updatePause(){
    pause.setAttribute('aria-pressed',String(paused))
    pause.setAttribute('aria-label',paused?'Play offers':'Pause offers')
    schedule()
  }
  slides.scrollLeft=ui.offer*slides.clientWidth
  slides.addEventListener('scroll',()=>{
    const next=Math.max(0,Math.min(dots.length-1,Math.round(slides.scrollLeft/slides.clientWidth)))
    if(next!==ui.offer){
      ui.offer=next
      dots.forEach((dot,i)=>dot.classList.toggle('on',i===next))
    }
    schedule()
  },opts)
  const release=()=>{if(held){held=false;schedule()}}
  promo.addEventListener('pointerdown',()=>{held=true;clearTimeout(timer)},opts)
  window.addEventListener('pointerup',release,opts)
  window.addEventListener('pointercancel',release,opts)
  document.addEventListener('visibilitychange',schedule,opts)
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting
    schedule()
  })
  observer.observe(slides)
  updatePause()
  return {go,toggle(){paused=!paused;updatePause()},destroy(){
    life.abort()
    clearTimeout(timer)
    observer.disconnect()
  }}
}

import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--disable-gpu']})
const errors=[]
try{
  const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,isMobile:true})
  p.setDefaultTimeout(9000)
  p.on('pageerror',e=>errors.push(String(e)))
  const act=name=>p.locator('[data-act="'+name+'"]').first().click()
  const fill=(key,value)=>p.locator('#edit [name="'+key+'"]').fill(value)
  const save=async()=>{
    await p.locator('#edit button[type=submit]').click()
    await p.locator('#edit').waitFor({state:'detached'})
  }
  await p.goto(new URL('../www/index.html',import.meta.url).href)
  await act('step:2');await act('role:provider');await act('demo')
  assert.deepEqual(await p.locator('nav button').allTextContents(),['Home','Bookings','Earnings','Requests','Profile'])
  await p.locator('.slides').waitFor()
  await act('modal:location');await act('city:1')
  await act('modal:alerts');await act('close')
  await act('online')
  assert.equal(await p.locator('.availability').getAttribute('aria-checked'),'false')
  assert.ok(await p.locator('.locked[inert]').count())
  await act('tab:requests')
  assert.equal(await p.locator('.job [data-act^="accept:"]').count(),0)
  await act('online')
  await act('accept:q0')
  await act('tab:home');await act('online');await act('tab:bookings')
  assert.equal(await p.locator('.job [data-act^="depart:"]').count(),0)
  await act('online');await act('depart:q0');await act('complete:q0')
  await act('tab:home');await act('page:earnings')
  assert.equal(await p.locator('.income>strong').innerText(),'₹400')
  assert.match(await p.locator('.paid').innerText(),/Kitchen tap leaking/)
  await act('tab:profile');await act('modal:edit')
  await fill('name','Maya K');await fill('about','Local technician');await fill('address','Kochi')
  await fill('phone','9898989898');await fill('email','maya@example.org')
  await p.locator('#edit [name=photo]').setInputFiles(fileURLToPath(new URL('../android-preview/src/main/res/drawable-nodpi/launcher.png',import.meta.url)))
  await p.locator('#edit img').waitFor()
  await p.locator('#edit [name=idType]').selectOption('Aadhaar')
  for(let i=0;i<4;i++)await p.locator('[name=proof'+i+']').setInputFiles({name:'test'+i+'.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n%%EOF')})
  await save();await p.reload();await act('tab:profile')
  await p.locator('.worker-id img').waitFor()
  assert.match(await p.locator('main').innerText(),/Local technician/)
  assert.equal(await p.getByText(/Unverified/).count(),4)
  await act('modal:edit');await p.locator('[name=remove]').first().check();await save()
  assert.equal(await p.getByText(/Unverified/).count(),3)
  console.log('PASS worker navigation, offline restrictions, completed earnings, profile and documents')
  await act('tab:home');await act('online')
  await p.evaluate(()=>{
    const data=JSON.parse(localStorage.getItem('hepaura.v1'))
    const job={...data.jobs.find(j=>j.id==='q1'),postedAt:Date.now(),expiresAt:Date.now()+3600000,owner:'customer'}
    data.jobs.unshift({...job,id:'old',title:'Old emergency',postedAt:Date.now()-1900000},{...job,id:'fresh',title:'Fresh emergency'})
    localStorage.setItem('hepaura.v1',JSON.stringify(data))
  })
  await p.addInitScript(()=>{
    window.tones=[]
    const start=OscillatorNode.prototype.start
    OscillatorNode.prototype.start=function(at){
      window.tones.push({pitch:this.frequency.value,at})
      return start.call(this,at)
    }
  })
  await p.reload()
  assert.equal(await p.locator('#urgent-popup').count(),0)
  await act('online')
  const popup=p.locator('#urgent-popup')
  await popup.waitFor()
  assert.match(await popup.innerText(),/Fresh emergency/)
  const ratio=(await popup.boundingBox()).height/(await p.locator('#phone').boundingBox()).height
  assert.ok(Math.abs(ratio-.5)<.01)
  const tones=await p.evaluate(()=>window.tones)
  assert.equal(new Set(tones.map(t=>t.pitch)).size,2)
  assert.ok(tones.at(-1).at-tones[0].at>=8)
  await p.waitForTimeout(9000)
  assert.ok(await popup.isVisible())
  await popup.waitFor({state:'detached',timeout:2500})
  await p.reload();await p.waitForTimeout(1200)
  assert.equal(await popup.count(),0)
  await act('modal:alerts');await p.locator('.notice').filter({hasText:'Fresh emergency'}).waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS online-only 30-minute emergency window, ten-second timeout, notices and deduplication')
}finally{await browser.close()}

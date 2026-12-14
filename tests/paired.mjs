import {finishJob} from './journey.mjs'
import {communication} from './communication.mjs'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:[
  '--disable-backgrounding-occluded-windows','--disable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding',
  '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'
]})
const errors=[]
const c=await browser.newPage({viewport:{width:390,height:844}}),p=await browser.newPage({viewport:{width:360,height:740}})
const body=readFileSync(new URL('../www/index.html',import.meta.url))
const act=(page,name)=>page.locator('[data-act="'+name+'"]').last().click()
const fill=(key,value)=>c.locator('[name="'+key+'"]').fill(value)
const submit=id=>c.locator('#'+id+' button[type=submit]').click()
const job=page=>page.locator('#job-popup').filter({hasText:'Garden shed'})
const recording=async()=>{
  await act(c,'record')
  await c.locator('[data-act="record"]').filter({hasText:'Stop'}).waitFor()
  await c.waitForTimeout(650)
  await act(c,'record')
  await c.waitForFunction(()=>document.querySelector('.preview audio')?.readyState>=1)
}
try{
  for(const page of [c,p]){
    page.setDefaultTimeout(16000)
    await page.route('https://hepaura.test/**',route=>route.fulfill({body,contentType:'text/html'}))
    page.on('pageerror',err=>{console.error(err);errors.push(String(err))})
    await page.goto('https://hepaura.test/')
    await act(page,'step:2')
  }
  await act(c,'role:customer');await act(p,'role:provider')
  await act(c,'modal:pair');await act(p,'modal:pair')
  await c.locator('#pairing .primary').click()
  const outgoing='[name=outgoing]'
  await c.locator(outgoing).waitFor()
  await p.locator('[name=incoming]').fill(await c.locator(outgoing).inputValue())
  await p.locator('#pairing .primary').click()
  await p.locator(outgoing).waitFor()
  await fill('incoming',await p.locator(outgoing).inputValue())
  await c.locator('#pairing .primary').click()
  await p.locator('.connected-bar').waitFor()
  await c.locator('.connected-bar').waitFor()
  console.log('PASS paired customer and provider in separate browser contexts')
  await act(c,'provider:p1');await act(c,'modal:book')
  await fill('date','2099-09-15');await fill('time','09:30')
  await fill('endDate','2099-09-16');await fill('endTime','21:30')
  await fill('address','Garden shed')
  await c.locator('[name=photo]').setInputFiles(fileURLToPath(new URL('../android-preview/src/main/res/drawable-nodpi/launcher.png',import.meta.url)))
  await c.locator('.preview img').waitFor()
  await recording()
  await submit('book')
  for(const page of [p,c])await page.locator('.job').filter({hasText:'Plumber service'}).locator('.job-summary').click()
  await job(p).locator('img[src]').waitFor()
  await job(p).locator('audio[src]').waitFor()
  assert.equal(await job(c).locator('.contact').count(),0)
  await job(p).getByText('Accept booking').click()
  await c.locator('#job-popup').filter({hasText:'Garden shed'}).getByText('Chat & voice').waitFor()
  await act(c,'close-job');await act(c,'tab:home');await act(c,'provider:p1')
  await c.getByText('Test payment').waitFor()
  await act(c,'back');await act(c,'tab:bookings')
  await communication(c,p)
  await act(p,'nearby');await act(c,'tab:emergency')
  await fill('title','Blocked sink');await fill('address','House 2');await fill('phone','1234567890')
  await fill('expiry','1');await submit('post');await act(c,'requests')
  const urgent=side=>side.locator('#job-popup').filter({hasText:'Blocked sink'})
  await p.locator('#urgent-popup').filter({hasText:'Blocked sink'}).waitFor()
  await c.locator('.urgent .job-summary').click()
  await c.locator('[data-delivery]').filter({hasText:'Alert displayed'}).waitFor()
  await p.locator('[data-act^="open-urgent:"]').click()
  await c.locator('[data-delivery]').filter({hasText:'Worker opened'}).waitFor()
  await urgent(p).getByText('Send quote').click()
  await p.locator('[name=rate]').fill('450')
  await p.locator('#bid button[type=submit]').click()
  await urgent(c).getByText('View Demo Provider').click();await submit('choose')
  await p.locator('#booking-page-0 .job-summary').filter({hasText:'Blocked sink'}).click()
  await urgent(p).getByText('Start journey').waitFor()
  await c.clock.setFixedTime(new Date(Date.now()+62000))
  await urgent(c).getByText('Chat & voice').waitFor()
  await finishJob(c,p,'Blocked sink',true)
  assert.deepEqual(errors,[])
  for(const page of [c,p]){
    assert.equal(await page.evaluate(()=>localStorage.getItem('hepaura.v1').includes('Garden shed')),false)
  }
  console.log('PASS paired acceptance, travel, cancellation and temporary storage')
}finally{await browser.close()}

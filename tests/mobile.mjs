import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({args:['--disable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding'],channel:process.env.BROWSER_CHANNEL||undefined})
const errors=[]
async function test(width,height,full){
  const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true})
  page.setDefaultTimeout(20000)
  page.on('pageerror',err=>errors.push(String(err)))
  await page.goto(new URL('../www/index.html',import.meta.url).href)
  const loc=a=>page.locator(`[data-act="${a}"]`)
  const click=async a=>{await loc(a).last().click();await check()}
  const fill=(name,v)=>page.locator(`[name="${name}"]`).fill(v)
  const send=()=>page.locator('form button[type="submit"]').click()
  const contains=async text=>assert.ok((await page.locator('body').innerText()).includes(text),text)
  const check=async()=>{
    assert.deepEqual(errors,[])
    const overflow=await page.locator('main, dialog[open], nav, footer').evaluateAll(els=>els.filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.tagName))
    assert.deepEqual(overflow,[],`Overflow at ${width}x${height}`)
  }
  await check()
  await click('step:1');await contains('Book in a few taps')
  await click('step:2');await click('role:customer');await click('demo')
  await click('offer:1');await contains('Deep cleaning')
  await click('modal:location');await click('city:2');await contains('Sample providers')
  await click('modal:location');await click('city:0');await click('modal:alerts');await click('close')
  await click('category:driver');await click('provider:p3')
  assert.ok(await loc('modal:book').isDisabled())
  await click('back');await click('clear')
  await page.getByRole('searchbox').fill('pipe fitting')
  assert.equal(await page.locator('.provider').count(),1)
  await click('provider:p1');await click('favorite')
  await click('modal:chat');await fill('message','<b>test</b>');await page.getByLabel('Send message').click()
  await contains('<b>test</b>');await click('close');await click('modal:book')
  await fill('date','2099-09-15');await fill('time','13:15');await fill('endDate','2099-09-15');await fill('endTime','14:45');await contains('₹525');await fill('address','Flat 4 test')
  await send();await contains('Flat 4 test');await page.reload();await click('tab:bookings');await contains('Flat 4 test')
  await page.locator('.card').filter({hasText:'Flat 4 test'}).getByText('Cancel').click()
  await fill('reason','Schedule changed');await send();await click('past');await contains('Flat 4 test')
  await click('tab:profile');await click('page:favorites');await click('provider:p1')
  await click('modal:chat');await contains('<b>test</b>');await click('close');await click('back');await click('back')
  for(const section of ['transactions','privacy','terms','delete']){await click('page:'+section);await click('back')}
  await click('tab:post');await fill('title','Replace light');await click('trade:electrician')
  await fill('details','LED bulb');await fill('date','2099-09-20');await fill('time','10:00');await fill('endDate','2099-09-20');await fill('endTime','11:00');await fill('budget','425');await fill('address','Test street');await send()
  await contains('Job posted');await click('tab:emergency');await fill('details','Sample leak')
  await fill('address','Test street');await fill('phone','1234567890');await send();await contains('Priority request saved')
  await click('tab:profile');await click('logout');await click('role:provider');await click('demo')
  await click('online');assert.ok(await page.getByText('Accept job').first().isDisabled());await click('online')
  const job=page.locator('.card').filter({hasText:'Replace light'})
  await job.getByText('Accept job').click();await click('mine');await job.getByText('Start journey').click();await job.getByText('Mark complete').click()
  await contains('₹1,675');await page.reload();await contains('₹1,675')
  await click('logout');await click('role:customer');await click('demo')
  await click('tab:bookings');await contains('Sample leak');await click('past');await contains('Replace light')
  if(full){
    await click('tab:profile');await click('logout');await click('role:customer');await click('toggle-auth')
    await fill('name','Sample User');await fill('contact','user@example.org');await fill('password','Example-1234');await send()
    await click('tab:profile');await contains('Sample User');await click('logout');await click('role:customer')
    await fill('contact','user@example.org');await fill('password','wrong');await send()
    await page.getByText(/Check your local/).waitFor()
    await fill('password','Example-1234');await send();await click('tab:profile')
    await click('page:delete');await click('erase');await contains('I need a service')
  }
  await check();await page.close()
  console.log('PASS',width,height)
}
try{
  await test(390,844,true)
  await Promise.all([[320,568],[430,932],[768,1024]].map(([w,h])=>test(w,h,false)))
}finally{await browser.close()}

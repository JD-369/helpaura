import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
const page=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true})
page.setDefaultTimeout(8000)
const errors=[]
page.on('pageerror',err=>errors.push(String(err)))
const click=a=>page.locator('[data-act="'+a+'"]').first().click()
const body=readFileSync('www/index.html','utf8')
await page.route('https://demo.invalid/**',route=>route.fulfill({body,contentType:'text/html'}))
try{
  await page.goto('https://demo.invalid/')
  for(const a of ['step:2','role:customer','solo','sample-issue','camera'])await click(a)
  assert.equal(await page.locator('video').evaluate(v=>v.srcObject),null)
  await click('camera-close')
  await click('camera')
  await click('camera-allow')
  await click('capture')
  await page.locator('#post img[src]').waitFor()
  const original=await page.locator('#post').elementHandle()
  const cdp=await page.context().newCDPSession(page)
  const touch=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x===undefined?[]:[{x,y:110}]})
  async function swipe(xs,cancel=false){
    await touch('touchStart',xs[0])
    for(const x of xs.slice(1))await touch('touchMove',x)
    await touch(cancel?'touchCancel':'touchEnd')
  }
  async function settle(n){
    await page.waitForFunction(i=>{
      const tab=document.querySelector('.urgent-tabs [aria-selected=true]')
      return tab.id==='urgent-tab-'+i&&Math.abs(document.querySelector('#urgent-panel-'+i).getBoundingClientRect().x)<1
    },n)
    assert.ok(await original.evaluate(el=>el.isConnected))
  }
  const scroll=await page.locator('#urgent-panel-0').evaluate(el=>el.scrollTop=230)
  await swipe([320,260,90,220,325]);await settle(0)
  await swipe([320,260,110,30]);await settle(1)
  await swipe([30,90,240],true);await settle(1)
  await swipe([30,90,235,320]);await settle(0)
  assert.equal(await page.locator('#urgent-panel-0').evaluate(el=>el.scrollTop),scroll)
  assert.equal(await page.locator('[name=details]').inputValue(),'Burst pipe under the sink')
  assert.ok(await page.locator('#post img').evaluate(el=>el.naturalWidth>0))
  await click('requests');await click('new-request');await settle(0)
  await page.locator('#post [type=submit]').click()
  await settle(1)
  await page.locator('.urgent img[src]').waitFor()
  await click('new-request')
  assert.equal(await page.locator('[name=details]').inputValue(),'')
  await page.locator('[name=details]').fill('Keep this for later')
  await click('requests')
  await page.locator('.urgent [data-act^="cancel:"]').click()
  await page.locator('#cancel-job [name=reason]').fill('Testing a new draft')
  await page.locator('#cancel-job button[type=submit]').click()
  await click('new-request')
  assert.equal(await page.locator('[name=details]').inputValue(),'Keep this for later')
  await click('tab:profile')
  await page.locator('.profile-link .badge').click()
  await page.locator('#edit').waitFor()
  await click('close')
  for(const role of ['customer','provider']){
    if(role==='provider'){await click('swap');await click('tab:profile')}
    await click('modal:remove')
    await page.locator('#sheet[open] #remove-profile').waitFor()
    await page.getByText('Keep on this device').click()
  }
  assert.deepEqual(errors,[])
  console.log('PASS camera consent, swipes, draft retention, emergency submission, profile edit and both device removal dialogs')
}finally{await browser.close()}
